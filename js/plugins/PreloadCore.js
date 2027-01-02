/*:
 * @plugindesc v1.1 PreloadCore: priority-lane idle queues, epoch cancellation, probe/decode/load/GPU-upload stage budgets, memory budget + LRU eviction, percentile telemetry, context-restore re-upload, database/plugin manifest generation, and map-idle/encounter-approach battle preload. Load after DoctrineCore, before BattleTransition and PartyMenuPrewarm.
 * @author
 *
 * @help
 * PreloadCore.js
 * ==============
 * Standalone shared preloading layer extracted from
 * PartyMenuPrewarm and BattleTransition, extended with a
 * self-driving battle preload scheduler.
 *
 * Ownership split (C8):
 *  - PreloadCore owns generic mechanics only: budgeted
 *    priority-lane job queues with epoch cancellation,
 *    missing-asset probing before ImageManager is touched,
 *    separately budgeted probe / decode / load / GPU-upload
 *    stages, shared-cache asset loading, bitmap collection,
 *    pixel-budgeted GPU upload, offscreen warm renders,
 *    idle-map gating, WebGL context lost/restore handling
 *    (tracked textures are re-uploaded after a restore),
 *    a decoded-memory budget with LRU eviction, percentile
 *    telemetry, manifest generation from database rows,
 *    note tags and plugin declarations, battle-asset
 *    preload during map idle / encounter approach, and
 *    readiness/waiting diagnostics.
 *  - Consumers own domain state and policy: PartyMenuPrewarm
 *    owns the persistent menu, signature, build steps, and
 *    failure recovery; BattleTransition owns warp phases,
 *    settle timing, and which readiness checks gate reveal.
 *
 * Priority lanes: 'critical' (0) > 'high' (1) > 'normal'
 * (2, default) > 'low' (3). Within a lane order is FIFO,
 * exactly as the former single queue. A job that returns
 * false (waiting) blocks only its own lane for that slice;
 * lower lanes may still run. Aged lane heads are promoted
 * one lane so low work cannot starve.
 *
 * Epoch cancellation: queue.bumpEpoch() drops every queued
 * job from earlier epochs; jobs also re-check their epoch
 * before running, and asset stages abort if the queue or
 * loader epoch moved. Battle preload bumps its epoch when
 * the map/party/encounter signature changes, so stale
 * battle work never loads.
 *
 * Memory budget: tracked bitmaps are charged width*height*4
 * decoded bytes against CONFIG.memoryBudgetBytes (entry cap
 * CONFIG.memoryMaxEntries). Over budget, least-recently-used
 * unpinned entries are evicted lowest-priority first.
 * Eviction only unloads the GPU texture and deregisters the
 * ImageManager cache entry; the bitmap canvas is never
 * destroyed, so a sprite still holding the bitmap simply
 * re-uploads on next render. Pinned entries (current battle
 * set) are never evicted; if everything is pinned the
 * over-budget state is reported, not forced.
 *
 * Manifest generation: buildManifest({scope}) reads
 * $dataActors/$dataEnemies/$dataTroops/$dataSkills/
 * $dataAnimations/$dataMap/$dataSystem, <Preload: img/...>
 * note tags, BattleBack presets, and plugin declarations
 * made through registerAssets(owner, specs) or
 * registerManifestProvider(name, fn). Output is deduped,
 * priority-sorted, capped, and signed; the signature drives
 * epoch invalidation.
 *
 * Battle preload: a Scene_Map.update wrapper (chained,
 * exception-isolated) polls a cheap map/party/encounter
 * signature, builds the battle manifest on change, and runs
 * probe/decode/load/upload slices only while the idle-map
 * gate passes. When $gamePlayer._encounterCount falls to
 * CONFIG.battleApproachSteps, queued battle jobs are
 * promoted to the high lane and the slice budget grows.
 * Missing optional art is skipped per-spec (probe-first, so
 * ImageManager is never poisoned). Disable with
 * CONFIG.battleEnabled = false or setBattlePreloadEnabled().
 *
 * Runtime API (v1.0 API preserved, additions marked +):
 *   PreloadCore.nowMs()
 *   PreloadCore.createQueue(options)
 *     queue.push(key, label, fn, wait, priority?)
 *     queue.unshift(job) / queue.pushJob(job)
 *   + queue.promote(prefix, priority)
 *   + queue.epoch() / queue.bumpEpoch(reason)
 *   + queue.cancelEpoch(epoch) / queue.telemetry()
 *   PreloadCore.createAssetLoader(options)
 *     loader.ensure(queue, specs, hooks)
 *       hooks: onMissing, onLoadBatch, onDone, skipMissing,
 *              priority, epoch, decode, pin, owner
 *   + loader.invalidate() / loader.state()
 *   + PreloadCore.decodeSpecs(queue, specs, options)
 *   PreloadCore.collectBitmaps(root, extras, loadedSpecs)
 *   PreloadCore.uploadBitmap(bitmap, diag)
 *   PreloadCore.queueUploadJobs(queue, collect, options)
 *   PreloadCore.warmRender(scene, options)
 *   PreloadCore.idleMapGate(scene, updateMs, options)
 *   PreloadCore.hookContextRestored(callback)
 *   + PreloadCore.pumpRestore(budgetMs)
 *   + PreloadCore.trackBitmap(bitmap, options)
 *   + PreloadCore.setPinned(bitmapOrPath, pinned)
 *   + PreloadCore.setMemoryBudget(bytes)
 *   + PreloadCore.enforceMemoryBudget()
 *   + PreloadCore.memoryState()
 *   + PreloadCore.telemetry(category?)
 *   + PreloadCore.registerAssets(owner, specs)
 *   + PreloadCore.registerManifestProvider(name, fn)
 *   + PreloadCore.buildManifest(options)
 *   + PreloadCore.queueBattlePreload(reason)
 *   + PreloadCore.setBattlePreloadEnabled(enabled)
 *   + PreloadCore.battleState()
 *   PreloadCore.imagesReady()
 *   PreloadCore.bitmapReady(bitmap)
 *   PreloadCore.spritesReady(sprites, minOpacity)
 *   PreloadCore.layersReady(layers)
 *   PreloadCore.waitingFor(readiness)
 *   PreloadCore.warnIfStalled(owner, frame, threshold, label)
 *   PreloadCore.state()
 *
 * ES5 only. Doctrine Part III (S24, C1-C10): queues are
 * slice-budgeted, asset/upload work is bounded and dirty-
 * checked, settled consumers perform no preload work, and
 * every cache/queue here has an explicit owner and cap.
 */
(function() {
    'use strict';

    var CONFIG = {
        // GPU upload stage.
        uploadPixelBudget: 360000,
        uploadBatchCap: 32,
        // Probe/load stage.
        loadBatch: 3,
        assetWaitFrames: 1200,
        // Decode stage (separate from load and GPU budgets).
        decodeBatchCap: 2,
        decodePixelBudget: 1048576,
        decodeWaitFrames: 600,
        collectDepthCap: 28,
        // Priority lanes: slices before an aged lane head is
        // promoted one lane (starvation guard).
        laneAgingSlices: 240,
        // Decoded-memory budget + tracked-entry cap (C5).
        memoryBudgetBytes: 128 * 1024 * 1024,
        memoryMaxEntries: 256,
        // Percentile telemetry ring size per category.
        telemetryRing: 128,
        // Manifest generation cap.
        manifestMaxEntries: 512,
        // Battle preload scheduler.
        battleEnabled: true,
        battleIdleBudgetMs: 2,
        battleApproachBudgetMs: 4,
        battleApproachSteps: 12,
        battlePollFrames: 30,
        battleRebuildFrames: 1800,
        battleStartDelayFrames: 30,
        battleMaxSpecs: 96,
        // Context-restore re-upload slice.
        restoreBudgetMs: 3,
        restorePixelBudget: 720000
    };

    var LANES = { critical: 0, high: 1, normal: 2, low: 3 };
    var LANE_COUNT = 4;

    var _diag = {
        queuesCreated: 0,
        assetLoadersCreated: 0,
        probesStarted: 0,
        probesOk: 0,
        probesError: 0,
        decodesStarted: 0,
        decodesOk: 0,
        decodesError: 0,
        decodesSkipped: 0,
        uploads: 0,
        renders: 0,
        contextLost: 0,
        contextRestores: 0,
        reuploadsQueued: 0,
        evictions: 0,
        cancelledJobs: 0,
        manifestsBuilt: 0,
        manifestTruncated: 0,
        invalidDeclarations: 0,
        battleBuilds: 0,
        battleErrors: 0,
        lastBattleError: ''
    };
    var _collectStamp = 0;
    var _renderTexture = null;
    var _contextHooked = false;
    var _contextLost = false;
    var _contextCallbacks = [];
    var _seq = 0;

    function nowMs() {
        if (typeof performance !== 'undefined' && performance.now) {
            return performance.now();
        }
        return Date.now();
    }
    function laneOf(priority) {
        if (typeof priority === 'number' && isFinite(priority)) {
            return Math.max(0, Math.min(LANE_COUNT - 1,
                Math.round(priority)));
        }
        if (typeof priority === 'string' &&
                LANES.hasOwnProperty(priority)) {
            return LANES[priority];
        }
        return LANES.normal;
    }

    // -----------------------------------------------------------
    // Percentile telemetry (bounded rings, summary on demand)
    // -----------------------------------------------------------
    var _telemetry = {};
    function recordTelemetry(category, ms) {
        if (!(ms >= 0) || !isFinite(ms)) return;
        var slot = _telemetry[category];
        if (!slot) {
            slot = _telemetry[category] = {
                ring: [], idx: 0, count: 0, sum: 0, max: 0
            };
        }
        var cap = Math.max(8, CONFIG.telemetryRing | 0);
        if (slot.ring.length < cap) slot.ring.push(ms);
        else slot.ring[slot.idx % cap] = ms;
        slot.idx++;
        slot.count++;
        slot.sum += ms;
        if (ms > slot.max) slot.max = ms;
    }
    function telemetrySummary(category) {
        var slot = _telemetry[category];
        if (!slot || !slot.count) {
            return { count: 0, p50: 0, p95: 0, max: 0, mean: 0 };
        }
        // Sort a copy; diagnostic path only, never per frame.
        var values = slot.ring.slice(0);
        values.sort(function(a, b) { return a - b; });
        function pct(p) {
            var i = Math.ceil(p / 100 * values.length) - 1;
            return values[Math.max(0,
                Math.min(values.length - 1, i))];
        }
        return {
            count: slot.count,
            sampled: values.length,
            p50: pct(50),
            p95: pct(95),
            max: slot.max,
            mean: slot.sum / slot.count
        };
    }
    function telemetry(category) {
        if (category) return telemetrySummary(category);
        var out = {};
        for (var key in _telemetry) {
            if (_telemetry.hasOwnProperty(key)) {
                out[key] = telemetrySummary(key);
            }
        }
        return out;
    }

    // -----------------------------------------------------------
    // Decoded-memory budget + LRU eviction (C5)
    // -----------------------------------------------------------
    var _memEntries = [];
    var _memByPath = {};
    function estimateBytes(bmp) {
        if (!bmp || (bmp._isLoading && !(bmp.width > 1))) return 0;
        var w = bmp.width || 0;
        var h = bmp.height || 0;
        return (w > 0 && h > 0) ? w * h * 4 : 0;
    }
    function refreshMemoryBytes() {
        var total = 0;
        for (var i = 0; i < _memEntries.length; i++) {
            var entry = _memEntries[i];
            var bytes = estimateBytes(entry.bmp);
            if (bytes) entry.bytes = bytes;
            total += entry.bytes;
        }
        return total;
    }
    function evictEntry(entry) {
        var bmp = entry.bmp;
        // Deregister the shared cache entry only when it still
        // points at this bitmap (a reload may have replaced it).
        if (typeof ImageManager !== 'undefined' &&
                ImageManager._cache && entry.path) {
            var key = entry.path + ':' + (entry.hue || 0);
            if (ImageManager._cache[key] === bmp) {
                delete ImageManager._cache[key];
            }
        }
        // GPU unload only; canvas/bitmap stay valid for any
        // sprite still holding the reference.
        var tex = bmp && bmp._baseTexture;
        if (tex && tex.unloadFromGPU) {
            try { tex.unloadFromGPU(); } catch (e) {}
        }
        if (bmp && bmp._preloadCoreMemEntry === entry) {
            bmp._preloadCoreMemEntry = null;
        }
        if (entry.path && _memByPath[entry.path] === entry) {
            delete _memByPath[entry.path];
        }
        var idx = _memEntries.indexOf(entry);
        if (idx >= 0) _memEntries.splice(idx, 1);
        _diag.evictions++;
    }
    function enforceMemoryBudget() {
        var total = refreshMemoryBytes();
        var budget = Math.max(0, CONFIG.memoryBudgetBytes || 0);
        var cap = Math.max(1, CONFIG.memoryMaxEntries | 0);
        var evicted = 0;
        while (total > budget || _memEntries.length > cap) {
            // Victim: unpinned + evictable, lowest priority
            // (highest lane number), then least recently used.
            var victim = null;
            for (var i = 0; i < _memEntries.length; i++) {
                var entry = _memEntries[i];
                if (entry.pinned || entry.evictable === false) {
                    continue;
                }
                if (!victim ||
                        entry.priority > victim.priority ||
                        (entry.priority === victim.priority &&
                            entry.lastUsed < victim.lastUsed)) {
                    victim = entry;
                }
            }
            if (!victim) break; // all pinned: report, not force
            total -= victim.bytes;
            evictEntry(victim);
            evicted++;
        }
        return evicted;
    }
    function trackBitmap(bmp, options) {
        if (!bmp || typeof bmp !== 'object') return null;
        options = options || {};
        var entry = bmp._preloadCoreMemEntry;
        var chargeChanged = false;
        if (!entry || entry.bmp !== bmp) {
            entry = {
                bmp: bmp,
                path: options.path || bmp._url || '',
                hue: options.hue || 0,
                bytes: estimateBytes(bmp),
                pinned: !!options.pinned,
                priority: laneOf(options.priority),
                owner: options.owner || '',
                evictable: options.evictable !== false,
                lastUsed: ++_seq
            };
            bmp._preloadCoreMemEntry = entry;
            _memEntries.push(entry);
            if (entry.path) _memByPath[entry.path] = entry;
            chargeChanged = true;
        } else {
            if (options.path && !entry.path) {
                entry.path = options.path;
                _memByPath[entry.path] = entry;
            }
            if (options.pinned) entry.pinned = true;
            if (options.priority != null) {
                entry.priority = Math.min(entry.priority,
                    laneOf(options.priority));
            }
            if (options.owner && !entry.owner) {
                entry.owner = options.owner;
            }
            if (options.evictable === false) {
                entry.evictable = false;
            }
            var bytes = estimateBytes(bmp);
            if (bytes && bytes !== entry.bytes) {
                entry.bytes = bytes;
                chargeChanged = true;
            }
            if (options.touch !== false) entry.lastUsed = ++_seq;
        }
        // S24: budget scan only when the charge actually grew.
        if (chargeChanged) enforceMemoryBudget();
        return entry;
    }
    function setPinned(bitmapOrPath, pinned) {
        var entry = null;
        if (typeof bitmapOrPath === 'string') {
            entry = _memByPath[bitmapOrPath] || null;
        } else if (bitmapOrPath) {
            entry = bitmapOrPath._preloadCoreMemEntry || null;
        }
        if (!entry) return false;
        entry.pinned = !!pinned;
        if (pinned) entry.lastUsed = ++_seq;
        return true;
    }
    function memoryState() {
        var total = refreshMemoryBytes();
        var pinnedBytes = 0;
        var pinned = 0;
        for (var i = 0; i < _memEntries.length; i++) {
            if (_memEntries[i].pinned) {
                pinned++;
                pinnedBytes += _memEntries[i].bytes;
            }
        }
        return {
            bytes: total,
            budgetBytes: CONFIG.memoryBudgetBytes,
            entries: _memEntries.length,
            maxEntries: CONFIG.memoryMaxEntries,
            pinnedEntries: pinned,
            pinnedBytes: pinnedBytes,
            evictions: _diag.evictions,
            overBudget: total > CONFIG.memoryBudgetBytes
        };
    }

    // -----------------------------------------------------------
    // Budgeted priority-lane job queue with epoch cancellation
    // -----------------------------------------------------------
    // Job: {key, label, fn, wait, priority, epoch}. fn returns
    // true when done; false requeues at the head of its lane
    // and waits `wait` frames (async mode). Jobs may unshift
    // follow-up steps through queue.unshift(job) while running.
    function createQueue(options) {
        options = options || {};
        var diag = options.diag || {
            jobsRun: 0, slices: 0, maxSliceMs: 0,
            maxSliceLabel: '', lastSliceMs: 0
        };
        if (diag.cancelled == null) diag.cancelled = 0;
        var lanes = [[], [], [], []];
        var queuedKeys = {};
        var epoch = 0;
        var sliceSeq = 0;
        _diag.queuesCreated++;

        function frame() {
            return options.frame ? options.frame() : 0;
        }
        function budgetMs() {
            var v = options.budgetMs;
            return typeof v === 'function' ? v() :
                (v == null ? 2.5 : v);
        }
        function totalLength() {
            var n = 0;
            for (var i = 0; i < LANE_COUNT; i++) {
                n += lanes[i].length;
            }
            return n;
        }
        function normalize(job, atHead) {
            job.label = job.label || job.key;
            job.wait = job.wait || 0;
            job.priority = laneOf(job.priority);
            if (job.epoch == null) job.epoch = epoch;
            job.enqueuedSlice = sliceSeq;
            if (job.key) queuedKeys[job.key] = true;
            if (atHead) lanes[job.priority].unshift(job);
            else lanes[job.priority].push(job);
            return job;
        }
        function dropWhere(predicate) {
            var dropped = 0;
            for (var lane = 0; lane < LANE_COUNT; lane++) {
                var kept = [];
                for (var i = 0; i < lanes[lane].length; i++) {
                    var job = lanes[lane][i];
                    if (predicate(job)) {
                        if (job.key) delete queuedKeys[job.key];
                        dropped++;
                    } else {
                        kept.push(job);
                    }
                }
                lanes[lane] = kept;
            }
            return dropped;
        }
        function ageHeads() {
            var limit = Math.max(1, CONFIG.laneAgingSlices | 0);
            for (var lane = LANE_COUNT - 1; lane >= 1; lane--) {
                var head = lanes[lane][0];
                if (head &&
                        sliceSeq - head.enqueuedSlice >= limit) {
                    lanes[lane].shift();
                    head.priority = lane - 1;
                    head.enqueuedSlice = sliceSeq;
                    lanes[lane - 1].push(head);
                }
            }
        }

        var api = {
            diag: diag,
            length: totalLength,
            has: function(key) { return !!queuedKeys[key]; },
            labels: function() {
                var out = [];
                for (var lane = 0; lane < LANE_COUNT; lane++) {
                    for (var i = 0; i < lanes[lane].length; i++) {
                        out.push(lanes[lane][i].label);
                    }
                }
                return out;
            },
            laneLengths: function() {
                return [lanes[0].length, lanes[1].length,
                    lanes[2].length, lanes[3].length];
            },
            epoch: function() { return epoch; },
            push: function(key, label, fn, wait, priority) {
                if (key && queuedKeys[key]) return false;
                normalize({ key: key, label: label, fn: fn,
                    wait: wait, priority: priority }, false);
                return true;
            },
            pushJob: function(job) {
                if (!job || !job.fn) return false;
                if (job.key && queuedKeys[job.key]) return false;
                normalize(job, false);
                return true;
            },
            unshift: function(job) {
                normalize(job, true);
            },
            // Move queued jobs whose key starts with prefix to
            // another lane (encounter-approach promotion).
            promote: function(prefix, priority) {
                var target = laneOf(priority);
                var moved = [];
                for (var lane = 0; lane < LANE_COUNT; lane++) {
                    if (lane === target) continue;
                    var kept = [];
                    for (var i = 0; i < lanes[lane].length; i++) {
                        var job = lanes[lane][i];
                        if (job.key &&
                                job.key.indexOf(prefix) === 0) {
                            job.priority = target;
                            job.enqueuedSlice = sliceSeq;
                            moved.push(job);
                        } else {
                            kept.push(job);
                        }
                    }
                    lanes[lane] = kept;
                }
                for (var m = 0; m < moved.length; m++) {
                    lanes[target].push(moved[m]);
                }
                return moved.length;
            },
            dropByPrefix: function(prefix) {
                return dropWhere(function(job) {
                    return job.key &&
                        job.key.indexOf(prefix) === 0;
                });
            },
            cancelEpoch: function(targetEpoch) {
                var dropped = dropWhere(function(job) {
                    return job.epoch === targetEpoch;
                });
                diag.cancelled += dropped;
                _diag.cancelledJobs += dropped;
                return dropped;
            },
            // Advance the epoch and drop all queued work from
            // earlier epochs. A job already running cannot be
            // interrupted; stage functions re-check the epoch.
            bumpEpoch: function() {
                epoch++;
                var dropped = dropWhere(function(job) {
                    return job.epoch < epoch;
                });
                diag.cancelled += dropped;
                _diag.cancelledJobs += dropped;
                return { epoch: epoch, dropped: dropped };
            },
            clear: function() {
                lanes = [[], [], [], []];
                queuedKeys = {};
            },
            telemetry: function() {
                return {
                    job: telemetrySummary('job'),
                    slice: telemetrySummary('slice')
                };
            },
            run: function(runBudgetMs, sync) {
                if (runBudgetMs == null) runBudgetMs = budgetMs();
                sliceSeq++;
                ageHeads();
                var start = nowMs();
                var ran = 0;
                var blocked = [false, false, false, false];
                while (true) {
                    var lane = -1;
                    for (var l = 0; l < LANE_COUNT; l++) {
                        if (!blocked[l] && lanes[l].length) {
                            lane = l;
                            break;
                        }
                    }
                    if (lane < 0) break;
                    // Shift before running: jobs may unshift
                    // follow-up steps at the head of their lane.
                    var job = lanes[lane].shift();
                    if (job.key) delete queuedKeys[job.key];
                    if (job.epoch < epoch) {
                        diag.cancelled++;
                        _diag.cancelledJobs++;
                        continue;
                    }
                    var t0 = nowMs();
                    var done;
                    try {
                        done = job.fn();
                    } catch (err) {
                        recordTelemetry('job', nowMs() - t0);
                        if (options.onError) {
                            options.onError(job, err);
                        }
                        if (options.isActive &&
                                !options.isActive()) break;
                        continue;
                    }
                    var dt = nowMs() - t0;
                    recordTelemetry('job', dt);
                    diag.jobsRun = (diag.jobsRun || 0) + 1;
                    diag.lastSliceMs = dt;
                    if (dt > (diag.maxSliceMs || 0)) {
                        diag.maxSliceMs = dt;
                        diag.maxSliceLabel = job.label;
                    }
                    ran++;
                    if (!done) {
                        lanes[lane].unshift(job);
                        if (job.key) queuedKeys[job.key] = true;
                        if (sync) break;
                        blocked[lane] = true;
                        if (options.setNextEligible) {
                            options.setNextEligible(frame() +
                                Math.max(1, job.wait || 4));
                        }
                        // Lower lanes may still run this slice;
                        // same/higher lanes stay ordered behind
                        // the waiting job.
                        if (nowMs() - start >= runBudgetMs) break;
                        continue;
                    }
                    if (!sync &&
                            nowMs() - start >= runBudgetMs) break;
                    if (sync && options.shouldStopSync &&
                            options.shouldStopSync(job)) break;
                }
                var total = nowMs() - start;
                if (ran) {
                    diag.slices = (diag.slices || 0) + 1;
                    recordTelemetry('slice', total);
                }
                var budget = budgetMs();
                if (!sync && budget > 0 &&
                        total > budget * 2.5 &&
                        options.setNextEligible) {
                    // One coarse slice overran: spread following
                    // slices over extra idle frames.
                    var cool = Math.min(12,
                        Math.ceil(total / budget));
                    options.setNextEligible(frame() + cool, true);
                }
                return ran;
            }
        };
        return api;
    }

    // -----------------------------------------------------------
    // Asset stages: probe -> decode -> load -> wait
    // -----------------------------------------------------------
    // Probing with a plain Image first means a missing asset
    // aborts before ImageManager sees it, so stock failure
    // behavior is preserved (an error bitmap in the shared
    // cache would poison Scene_Base.isReady for later scenes).
    // Each stage has its own budget: probe/load start at most
    // `batch` assets per slice, decode starts at most
    // CONFIG.decodeBatchCap decodes / decodePixelBudget pixels
    // per slice, and GPU upload is pixel-budgeted separately
    // by queueUploadJobs.
    function defaultLoad(dir, name, spec) {
        if (typeof ImageManager === 'undefined' ||
                !ImageManager.loadBitmap) return null;
        return ImageManager.loadBitmap(dir, name,
            (spec && spec.hue) || 0,
            !spec || spec.smooth !== false);
    }
    function createAssetLoader(options) {
        options = options || {};
        var probeState = {};   // path -> pending|ok|error
        var probeImages = {};  // path -> Image (until load)
        var decodeState = {};  // path -> pending|ok|error|skipped
        var loadedSpecs = {};  // path:hue -> bitmap (shared)
        var loaderEpoch = 0;
        var ensureSeq = 0;
        _diag.assetLoadersCreated++;

        function batch() {
            var v = options.batch;
            var n = typeof v === 'function' ? v() :
                (v == null ? CONFIG.loadBatch : v);
            return Math.max(1, Math.round(n) || 1);
        }
        function isSync() {
            return options.isSync ? !!options.isSync() : false;
        }
        function probeSpec(spec) {
            if (probeState[spec.path]) return;
            if (typeof Image === 'undefined') {
                probeState[spec.path] = 'ok';
                return;
            }
            probeState[spec.path] = 'pending';
            _diag.probesStarted++;
            var started = nowMs();
            var img = new Image();
            img.onload = function() {
                probeState[spec.path] = 'ok';
                probeImages[spec.path] = img;
                _diag.probesOk++;
                recordTelemetry('probe', nowMs() - started);
                img.onload = null; img.onerror = null;
            };
            img.onerror = function() {
                probeState[spec.path] = 'error';
                _diag.probesError++;
                recordTelemetry('probe', nowMs() - started);
                img.onload = null; img.onerror = null;
            };
            img.src = spec.path;
        }
        function decodeSpec(spec) {
            var img = probeImages[spec.path];
            if (!img || typeof img.decode !== 'function') {
                decodeState[spec.path] = 'skipped';
                _diag.decodesSkipped++;
                return 0;
            }
            decodeState[spec.path] = 'pending';
            _diag.decodesStarted++;
            var started = nowMs();
            var pixels = (img.naturalWidth || img.width || 0) *
                (img.naturalHeight || img.height || 0);
            try {
                var promise = img.decode();
                if (promise && promise.then) {
                    promise.then(function() {
                        decodeState[spec.path] = 'ok';
                        _diag.decodesOk++;
                        recordTelemetry('decode',
                            nowMs() - started);
                    }, function() {
                        decodeState[spec.path] = 'error';
                        _diag.decodesError++;
                        recordTelemetry('decode',
                            nowMs() - started);
                    });
                } else {
                    decodeState[spec.path] = 'ok';
                    _diag.decodesOk++;
                }
            } catch (e) {
                decodeState[spec.path] = 'error';
                _diag.decodesError++;
            }
            return pixels;
        }

        return {
            loadedSpecs: loadedSpecs,
            probeState: probeState,
            decodeState: decodeState,
            epoch: function() { return loaderEpoch; },
            // Cancel in-flight stage work from earlier ensures.
            invalidate: function() {
                probeImages = {};
                return ++loaderEpoch;
            },
            state: function() {
                var loaded = 0;
                for (var key in loadedSpecs) {
                    if (loadedSpecs.hasOwnProperty(key)) loaded++;
                }
                return { epoch: loaderEpoch, loaded: loaded };
            },
            // Queue stage jobs ensuring specs are probed,
            // decoded and loaded. hooks.onMissing(paths) runs
            // on probe failure: by default remaining stages of
            // this ensure are dropped (v1.0 behavior); with
            // hooks.skipMissing only the missing specs are
            // dropped and the rest continue. hooks.onLoadBatch
            // runs once per load slice; hooks.onDone(count)
            // runs after the load wait. hooks.load === false
            // stops after decode (decode-only scheduling).
            ensure: function(queue, specs, hooks) {
                hooks = hooks || {};
                var fresh = [];
                var seen = {};
                for (var i = 0; i < specs.length; i++) {
                    var specKey = specs[i].path + ':' +
                        (specs[i].hue || 0);
                    if (!loadedSpecs[specKey] && !seen[specKey]) {
                        seen[specKey] = true;
                        fresh.push(specs[i]);
                    }
                }
                var id = ++ensureSeq;
                var prefix = 'asset-' + id + '-';
                var priority = hooks.priority;
                var queueEpoch = hooks.epoch != null ? hooks.epoch :
                    (queue.epoch ? queue.epoch() : 0);
                var myLoaderEpoch = loaderEpoch;
                function stale() {
                    return loaderEpoch !== myLoaderEpoch ||
                        (queue.epoch &&
                            queue.epoch() !== queueEpoch);
                }
                if (!fresh.length) {
                    if (hooks.onDone) {
                        queue.push(prefix + 'done', 'asset-done',
                            function() {
                                if (!stale()) hooks.onDone(0);
                                return true;
                            }, 0, priority);
                    }
                    return id;
                }
                var idx = 0;
                queue.push(prefix + 'probe', 'asset-probe',
                    function() {
                        if (stale()) return true;
                        var n = 0;
                        var cap = batch();
                        while (idx < fresh.length && n < cap) {
                            probeSpec(fresh[idx]);
                            idx++; n++;
                        }
                        return idx >= fresh.length;
                    }, 1, priority);
                var waitFrames = 0;
                var missingReported = false;
                queue.push(prefix + 'probe-wait',
                    'asset-probe-wait', function() {
                        if (stale() || isSync()) return true;
                        var pending = 0;
                        var missing = [];
                        for (var j = 0; j < fresh.length; j++) {
                            var st = probeState[fresh[j].path];
                            if (st === 'error') {
                                missing.push(fresh[j].path);
                            } else if (st !== 'ok') pending++;
                        }
                        if (missing.length && !pending) {
                            if (!hooks.skipMissing) {
                                queue.dropByPrefix(prefix);
                                if (hooks.onMissing &&
                                        !missingReported) {
                                    missingReported = true;
                                    hooks.onMissing(missing);
                                }
                                return true;
                            }
                            // Skip only the missing specs.
                            for (var k = fresh.length - 1;
                                    k >= 0; k--) {
                                if (probeState[fresh[k].path] ===
                                        'error') {
                                    fresh.splice(k, 1);
                                }
                            }
                            idx = Math.min(idx, fresh.length);
                            if (hooks.onMissing &&
                                    !missingReported) {
                                missingReported = true;
                                hooks.onMissing(missing);
                            }
                            return true;
                        }
                        if (!pending) return true;
                        waitFrames += 4;
                        return waitFrames > CONFIG.assetWaitFrames;
                    }, 4, priority);
                if (hooks.decode !== false) {
                    var decodeIdx = 0;
                    queue.push(prefix + 'decode', 'asset-decode',
                        function() {
                            if (stale() || isSync()) return true;
                            var startedCount = 0;
                            var pixels = 0;
                            while (decodeIdx < fresh.length) {
                                var spec = fresh[decodeIdx];
                                if (decodeState[spec.path]) {
                                    decodeIdx++;
                                    continue;
                                }
                                if (startedCount >=
                                        CONFIG.decodeBatchCap) {
                                    break;
                                }
                                var px = decodeSpec(spec);
                                startedCount++;
                                pixels += px;
                                decodeIdx++;
                                if (pixels >=
                                        CONFIG.decodePixelBudget) {
                                    break;
                                }
                            }
                            return decodeIdx >= fresh.length;
                        }, 1, priority);
                    var decodeWait = 0;
                    queue.push(prefix + 'decode-wait',
                        'asset-decode-wait', function() {
                            if (stale() || isSync()) return true;
                            for (var j = 0; j < fresh.length; j++) {
                                if (decodeState[fresh[j].path] ===
                                        'pending') {
                                    decodeWait += 4;
                                    return decodeWait >
                                        CONFIG.decodeWaitFrames;
                                }
                            }
                            return true;
                        }, 4, priority);
                }
                if (hooks.load === false) {
                    if (hooks.onDone) {
                        queue.push(prefix + 'done', 'asset-done',
                            function() {
                                if (!stale()) {
                                    hooks.onDone(fresh.length);
                                }
                                return true;
                            }, 0, priority);
                    }
                    return id;
                }
                var loadIdx = 0;
                queue.push(prefix + 'load', 'asset-load',
                    function() {
                        if (stale()) return true;
                        var n = 0;
                        var cap = batch();
                        while (loadIdx < fresh.length && n < cap) {
                            var spec = fresh[loadIdx];
                            if (probeState[spec.path] !== 'error') {
                                var loadFn = options.load ||
                                    defaultLoad;
                                var bmp = loadFn(spec.dir,
                                    spec.name, spec);
                                if (bmp) {
                                    loadedSpecs[spec.path + ':' +
                                        (spec.hue || 0)] = bmp;
                                    trackBitmap(bmp, {
                                        path: spec.path,
                                        hue: spec.hue || 0,
                                        pinned: spec.pin != null ?
                                            spec.pin : hooks.pin,
                                        priority: spec.priority !=
                                                null ? spec.priority :
                                            priority,
                                        owner: spec.owner ||
                                            hooks.owner || ''
                                    });
                                }
                            }
                            delete probeImages[spec.path];
                            loadIdx++; n++;
                        }
                        if (hooks.onLoadBatch) hooks.onLoadBatch();
                        return loadIdx >= fresh.length;
                    }, 1, priority);
                var loadWait = 0;
                queue.push(prefix + 'load-wait', 'asset-load-wait',
                    function() {
                        if (stale() || isSync()) return true;
                        for (var j = 0; j < fresh.length; j++) {
                            var bmp = loadedSpecs[fresh[j].path +
                                ':' + (fresh[j].hue || 0)];
                            if (bmp && bmp.isReady &&
                                    !bmp.isReady() &&
                                    !(bmp.isError && bmp.isError())) {
                                // Refresh the memory charge now
                                // that dimensions may be known.
                                trackBitmap(bmp, { touch: false });
                                loadWait += 4;
                                return loadWait >
                                    CONFIG.assetWaitFrames;
                            }
                        }
                        return true;
                    }, 4, priority);
                if (hooks.onDone) {
                    queue.push(prefix + 'done', 'asset-done',
                        function() {
                            if (!stale()) {
                                hooks.onDone(fresh.length);
                            }
                            return true;
                        }, 0, priority);
                }
                return id;
            }
        };
    }
    var _decodeLoader = null;
    function decodeSpecs(queue, specs, options) {
        options = options || {};
        if (!_decodeLoader) _decodeLoader = createAssetLoader({});
        var hooks = {
            load: false,
            skipMissing: options.skipMissing !== false,
            priority: options.priority,
            epoch: options.epoch,
            onMissing: options.onMissing,
            onDone: options.onDone
        };
        return _decodeLoader.ensure(queue, specs, hooks);
    }

    // -----------------------------------------------------------
    // Bitmap collection + GPU upload + warm render
    // -----------------------------------------------------------
    function collectBitmaps(root, extras, loadedSpecs) {
        var list = [];
        var stamp = ++_collectStamp;
        function addBmp(bmp) {
            if (bmp && bmp._preloadCoreStamp !== stamp) {
                bmp._preloadCoreStamp = stamp;
                list.push(bmp);
            }
        }
        function walk(node, depth) {
            if (!node || depth > CONFIG.collectDepthCap) return;
            addBmp(node.bitmap);
            addBmp(node._srcBmp);
            addBmp(node._innerBmp);
            addBmp(node._sheet);
            var kids = node.children;
            if (kids) {
                for (var i = 0; i < kids.length; i++) {
                    walk(kids[i], depth + 1);
                }
            }
        }
        if (root) walk(root, 0);
        if (extras) {
            for (var e = 0; e < extras.length; e++) {
                addBmp(extras[e]);
            }
        }
        if (loadedSpecs) {
            for (var path in loadedSpecs) {
                if (loadedSpecs.hasOwnProperty(path)) {
                    addBmp(loadedSpecs[path]);
                }
            }
        }
        return list;
    }
    function uploadBitmap(bmp, diag) {
        if (!_contextHooked) hookContextRestored();
        if (_contextLost) return false;
        if (typeof Graphics === 'undefined' || !Graphics._renderer ||
                !Graphics.isWebGL || !Graphics.isWebGL()) return false;
        var renderer = Graphics._renderer;
        if (!renderer.updateTexture || !renderer.gl) return false;
        if (!bmp || !bmp._baseTexture) return false;
        if (bmp.isReady && !bmp.isReady()) return false;
        if (!(bmp.width > 0 && bmp.height > 0)) return false;
        var tex = bmp._baseTexture;
        if (!tex.hasLoaded) return false;
        var glId = renderer.gl.id;
        var needs = !(tex._glTextures && tex._glTextures[glId]) ||
            (tex._dirty && tex._dirty[glId]);
        // Track even when already uploaded so a context restore
        // knows to re-upload this texture.
        trackBitmap(bmp, {});
        if (!needs) return false;
        var started = nowMs();
        renderer.updateTexture(tex);
        recordTelemetry('upload', nowMs() - started);
        _diag.uploads++;
        if (diag) diag.uploads = (diag.uploads || 0) + 1;
        return true;
    }
    // collect() returns the bitmap list at job-run time, so
    // cursor state survives bitmaps finishing load between
    // slices. Each slice uploads a pixel-budgeted batch.
    // options: diag, disabled, priority, pixelBudget, batchCap.
    function queueUploadJobs(queue, collect, options) {
        options = options || {};
        if (options.disabled && options.disabled()) return;
        var pixelBudget = options.pixelBudget ||
            CONFIG.uploadPixelBudget;
        var batchCap = options.batchCap || CONFIG.uploadBatchCap;
        queue.push('upload-collect', 'upload-collect', function() {
            var list = collect ? collect() : [];
            var idx = 0;
            queue.unshift({
                key: 'upload',
                label: 'upload',
                wait: 1,
                priority: options.priority,
                fn: function() {
                    var pixels = 0;
                    var startIdx = idx;
                    while (idx < list.length) {
                        var bmp = list[idx];
                        var px = (bmp.width || 0) *
                            (bmp.height || 0);
                        if (idx > startIdx &&
                                pixels + px > pixelBudget) break;
                        uploadBitmap(bmp, options.diag);
                        pixels += px;
                        idx++;
                        if (idx - startIdx >= batchCap) break;
                    }
                    return idx >= list.length;
                }
            });
            return true;
        }, 0, options.priority);
    }
    function warmRender(scene, options) {
        options = options || {};
        if (options.enabled === false) return false;
        if (options.disabled && options.disabled()) return false;
        if (_contextLost) return false;
        if (typeof PIXI === 'undefined' || !PIXI.RenderTexture) {
            return false;
        }
        if (typeof Graphics === 'undefined' || !Graphics._renderer) {
            return false;
        }
        var w = Graphics.width || 960;
        var h = Graphics.height || 540;
        if (!_renderTexture) {
            _renderTexture = new PIXI.RenderTexture(w, h,
                Graphics._renderer);
        } else if (_renderTexture.width !== w ||
                _renderTexture.height !== h) {
            if (_renderTexture.resize) {
                _renderTexture.resize(w, h, true);
            }
        }
        var started = nowMs();
        _renderTexture.render(scene, null, true);
        recordTelemetry('render', nowMs() - started);
        // Bitmap.snap precedent: render() flips worldTransform.
        if (scene.worldTransform && scene.worldTransform.identity) {
            scene.worldTransform.identity();
        }
        scene.worldAlpha = 1;
        _diag.renders++;
        if (options.diag) {
            options.diag.renders =
                (options.diag.renders || 0) + 1;
        }
        return true;
    }

    // -----------------------------------------------------------
    // Idle-map gate + context lost/restore
    // -----------------------------------------------------------
    function idleMapGate(mapScene, mapUpdateMs, options) {
        options = options || {};
        if (options.enabled === false) return false;
        if (options.active) return false;
        if (typeof SceneManager === 'undefined') return false;
        if (SceneManager._scene !== mapScene) return false;
        if (!SceneManager.isCurrentSceneStarted ||
                !SceneManager.isCurrentSceneStarted()) return false;
        if (SceneManager.isSceneChanging &&
                SceneManager.isSceneChanging()) return false;
        if (SceneManager._nextScene) return false;
        if (mapScene.menuCalling) return false;
        if (mapScene.isBusy && mapScene.isBusy()) return false;
        if (mapScene._encounterEffectDuration > 0) return false;
        if (typeof Graphics !== 'undefined' &&
                Graphics._skipCount > 0) {
            return false;
        }
        if (mapUpdateMs > 9) return false;
        if (typeof $gameMessage !== 'undefined' && $gameMessage &&
                $gameMessage.isBusy && $gameMessage.isBusy()) {
            return false;
        }
        if (typeof $gameMap !== 'undefined' && $gameMap &&
                $gameMap.isEventRunning &&
                $gameMap.isEventRunning()) return false;
        if (typeof $gamePlayer !== 'undefined' && $gamePlayer &&
                $gamePlayer.isTransferring &&
                $gamePlayer.isTransferring()) return false;
        if (typeof $gameParty !== 'undefined' && $gameParty &&
                $gameParty.inBattle && $gameParty.inBattle()) {
            return false;
        }
        return true;
    }

    // Restore re-upload queue: critical lane, pixel-budgeted,
    // pumped after SceneManager.update (any scene) and from
    // the map scheduler. Settled cost is one length check.
    var _restoreDiag = { jobsRun: 0, slices: 0, maxSliceMs: 0,
        maxSliceLabel: '', lastSliceMs: 0, uploads: 0 };
    var _restoreQueue = null;
    function restoreQueue() {
        if (!_restoreQueue) {
            _restoreQueue = createQueue({
                diag: _restoreDiag,
                budgetMs: function() {
                    return CONFIG.restoreBudgetMs;
                }
            });
        }
        return _restoreQueue;
    }
    function queueContextReupload() {
        // PIXI's restore handler only clears textures in its
        // TextureCache; MV Bitmap base textures keep stale GL
        // handles, so clear them here and re-upload tracked
        // bitmaps, pinned/high-priority/recent first.
        var entries = _memEntries.slice(0);
        entries.sort(function(a, b) {
            if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
            if (a.priority !== b.priority) {
                return a.priority - b.priority;
            }
            return b.lastUsed - a.lastUsed;
        });
        var bitmaps = [];
        for (var i = 0; i < entries.length; i++) {
            var bmp = entries[i].bmp;
            var tex = bmp && bmp._baseTexture;
            if (!tex) continue;
            tex._glTextures = [];
            tex._dirty = [];
            bitmaps.push(bmp);
        }
        _diag.reuploadsQueued += bitmaps.length;
        if (!bitmaps.length) return 0;
        var queue = restoreQueue();
        queue.clear();
        queueUploadJobs(queue, function() { return bitmaps; }, {
            diag: _restoreDiag,
            priority: 'critical',
            pixelBudget: CONFIG.restorePixelBudget
        });
        return bitmaps.length;
    }
    function pumpRestore(budgetMs) {
        if (!_restoreQueue || !_restoreQueue.length()) return 0;
        if (_contextLost) return 0;
        return _restoreQueue.run(
            budgetMs == null ? CONFIG.restoreBudgetMs : budgetMs,
            false);
    }
    function hookContextRestored(callback) {
        if (callback &&
                _contextCallbacks.indexOf(callback) < 0) {
            _contextCallbacks.push(callback);
        }
        if (_contextHooked) return true;
        if (typeof Graphics === 'undefined' || !Graphics._renderer ||
                !Graphics._renderer.view ||
                !Graphics._renderer.view.addEventListener) {
            return false;
        }
        _contextHooked = true;
        Graphics._renderer.view.addEventListener(
            'webglcontextlost', function() {
                _contextLost = true;
                _diag.contextLost++;
            });
        Graphics._renderer.view.addEventListener(
            'webglcontextrestored', function() {
                _contextLost = false;
                _diag.contextRestores++;
                _renderTexture = null;
                queueContextReupload();
                for (var i = 0; i < _contextCallbacks.length; i++) {
                    _contextCallbacks[i]();
                }
            });
        return true;
    }

    // -----------------------------------------------------------
    // Manifest generation: database + note tags + declarations
    // -----------------------------------------------------------
    var _declaredAssets = [];       // {owner, specs}
    var _manifestProviders = [];    // {name, fn}
    var SMOOTH_DIRS = {
        'img/animations/': true, 'img/battlebacks/': true,
        'img/battlebacks1/': true, 'img/battlebacks2/': true,
        'img/enemies/': true, 'img/faces/': true,
        'img/parallaxes/': true, 'img/pictures/': true,
        'img/sv_enemies/': true, 'img/titles1/': true,
        'img/titles2/': true, 'img/menu/': true,
        'img/shared/': true, 'img/battleui/': true,
        'img/particles/': true, 'img/dialogue/': true
    };
    function normalizeSpec(raw, defaults) {
        defaults = defaults || {};
        var dir = defaults.dir || '';
        var name = '';
        var spec = {};
        if (typeof raw === 'string') {
            var clean = raw.replace(/^\s+|\s+$/g, '')
                .replace(/\.png$/i, '');
            var slash = clean.lastIndexOf('/');
            if (slash < 0) {
                name = clean;
            } else {
                dir = clean.substring(0, slash + 1);
                name = clean.substring(slash + 1);
            }
        } else if (raw && typeof raw === 'object') {
            spec = raw;
            dir = raw.dir || dir;
            name = raw.name || '';
            if (!name && raw.path) {
                return normalizeSpec(raw.path, defaults);
            }
            name = String(name).replace(/\.png$/i, '');
        }
        if (!dir || !name) return null;
        if (dir.charAt(dir.length - 1) !== '/') dir += '/';
        // Declarations must stay inside img/ (fail closed).
        if (dir.indexOf('img/') !== 0 ||
                dir.indexOf('..') >= 0 || name.indexOf('..') >= 0) {
            _diag.invalidDeclarations++;
            return null;
        }
        return {
            dir: dir,
            name: name,
            path: dir + encodeURIComponent(name) + '.png',
            hue: spec.hue != null ? spec.hue :
                (defaults.hue || 0),
            smooth: spec.smooth != null ? !!spec.smooth :
                (defaults.smooth != null ? !!defaults.smooth :
                    !!SMOOTH_DIRS[dir]),
            priority: laneOf(spec.priority != null ?
                spec.priority : defaults.priority),
            pin: spec.pin != null ? !!spec.pin :
                !!defaults.pin,
            kind: spec.kind || defaults.kind || '',
            owner: spec.owner || defaults.owner || '',
            scope: spec.scope || defaults.scope || ''
        };
    }
    function registerAssets(owner, specs) {
        if (!owner || !specs || !specs.length) return false;
        _declaredAssets.push({ owner: String(owner),
            specs: specs.slice(0, 256) });
        if (_declaredAssets.length > 64) _declaredAssets.shift();
        return true;
    }
    function registerManifestProvider(name, fn) {
        if (!name || typeof fn !== 'function') return false;
        for (var i = 0; i < _manifestProviders.length; i++) {
            if (_manifestProviders[i].name === name) {
                _manifestProviders[i].fn = fn;
                return true;
            }
        }
        _manifestProviders.push({ name: String(name), fn: fn });
        if (_manifestProviders.length > 64) {
            _manifestProviders.shift();
        }
        return true;
    }
    function notePreloadSpecs(note, add, defaults) {
        if (!note) return;
        var text = String(note);
        var re = /<Preload(?:Core)?\s*:\s*([^>]+)>/gi;
        var m;
        var guard = 0;
        while ((m = re.exec(text)) !== null && guard++ < 32) {
            var parts = m[1].split(',');
            for (var i = 0; i < parts.length && i < 16; i++) {
                add(parts[i], defaults);
            }
        }
    }
    function dataArray(name) {
        var value = (typeof window !== 'undefined') ?
            window[name] : null;
        return (value && value.length != null) ? value : null;
    }
    function buildManifest(options) {
        options = options || {};
        var scope = options.scope || 'battle';
        var cap = Math.max(1, Math.min(
            options.maxEntries || CONFIG.manifestMaxEntries,
            CONFIG.manifestMaxEntries));
        var byKey = {};
        var specs = [];
        var sources = { database: 0, notes: 0, declarations: 0,
            providers: 0, battleback: 0 };
        function add(raw, defaults, source) {
            var spec = normalizeSpec(raw, defaults);
            if (!spec) return;
            if (spec.scope && spec.scope !== scope &&
                    scope !== 'all') return;
            var key = spec.path + ':' + spec.hue;
            var existing = byKey[key];
            if (existing) {
                if (spec.priority < existing.priority) {
                    existing.priority = spec.priority;
                }
                if (spec.pin) existing.pin = true;
                return;
            }
            byKey[key] = spec;
            specs.push(spec);
            if (source && sources[source] != null) {
                sources[source]++;
            }
        }
        function addNamed(dir, name, defaults, source) {
            if (!name) return;
            var d = {};
            var key;
            for (key in defaults) {
                if (defaults.hasOwnProperty(key)) d[key] = defaults[key];
            }
            d.dir = dir;
            add(String(name), d, source);
        }

        var actors = dataArray('$dataActors');
        var enemies = dataArray('$dataEnemies');
        var troops = dataArray('$dataTroops');
        var skills = dataArray('$dataSkills');
        var animations = dataArray('$dataAnimations');
        var system = (typeof window !== 'undefined') ?
            window.$dataSystem : null;
        var map = (typeof window !== 'undefined') ?
            window.$dataMap : null;
        var sideView = !system || system.optSideView !== false;

        // Resolve actor ids in scope.
        var actorIds = [];
        if (options.actorIds) {
            actorIds = options.actorIds.slice(0, 16);
        } else if (scope === 'all' && actors) {
            for (var a = 1; a < actors.length && a <= 64; a++) {
                if (actors[a]) actorIds.push(a);
            }
        } else if (typeof $gameParty !== 'undefined' &&
                $gameParty && $gameParty.allMembers) {
            var members = $gameParty.allMembers() || [];
            for (var mi = 0; mi < members.length && mi < 8; mi++) {
                if (members[mi] && members[mi].actorId) {
                    actorIds.push(members[mi].actorId());
                }
            }
        } else if (system && system.partyMembers) {
            actorIds = system.partyMembers.slice(0, 8);
        }

        var skillIds = {};
        var skillCount = 0;
        function noteSkill(id) {
            if (id > 0 && !skillIds[id] && skillCount < 128) {
                skillIds[id] = true;
                skillCount++;
            }
        }
        var i, j;
        for (i = 0; i < actorIds.length; i++) {
            var actor = actors && actors[actorIds[i]];
            if (!actor) continue;
            addNamed('img/sv_actors/', actor.battlerName,
                { priority: 'high', pin: true, kind: 'actor' },
                'database');
            addNamed('img/faces/', actor.faceName,
                { priority: 'normal', kind: 'face' }, 'database');
            addNamed('img/characters/', actor.characterName,
                { priority: 'low', kind: 'character' },
                'database');
            var portrait = String(actor.note || '')
                .match(/\$portrait\s*:\s*([^\s\r\n<>,]+)/i);
            if (portrait) {
                var base = portrait[1].replace(/\.png$/i, '');
                addNamed('img/faces/', base,
                    { priority: 'high', pin: true,
                        kind: 'portrait' }, 'database');
                addNamed('img/faces/', base + '_hurt',
                    { priority: 'normal', kind: 'portrait' },
                    'database');
            }
            notePreloadSpecs(actor.note, function(raw, d) {
                add(raw, d, 'notes');
            }, { priority: 'normal', kind: 'note' });
            // Live actor skills drive animation preload.
            if (typeof $gameActors !== 'undefined' && $gameActors &&
                    $gameActors.actor) {
                var live = $gameActors.actor(actorIds[i]);
                if (live && live.skills) {
                    var learned = live.skills() || [];
                    for (j = 0; j < learned.length && j < 64; j++) {
                        if (learned[j]) noteSkill(learned[j].id);
                    }
                }
            }
        }

        // Resolve troop ids in scope.
        var troopIds = [];
        if (options.troopIds) {
            troopIds = options.troopIds.slice(0, 32);
        } else if (scope === 'all' && troops) {
            for (i = 1; i < troops.length && i <= 64; i++) {
                if (troops[i]) troopIds.push(i);
            }
        } else if (map && map.encounterList) {
            var seenTroop = {};
            for (i = 0; i < map.encounterList.length &&
                    troopIds.length < 16; i++) {
                var tid = map.encounterList[i] &&
                    map.encounterList[i].troopId;
                if (tid > 0 && !seenTroop[tid]) {
                    seenTroop[tid] = true;
                    troopIds.push(tid);
                }
            }
        }
        var enemyIds = {};
        for (i = 0; i < troopIds.length; i++) {
            var troop = troops && troops[troopIds[i]];
            if (!troop) continue;
            notePreloadSpecs(troop.note, function(raw, d) {
                add(raw, d, 'notes');
            }, { priority: 'normal', kind: 'note' });
            var troopMembers = troop.members || [];
            for (j = 0; j < troopMembers.length && j < 16; j++) {
                if (troopMembers[j]) {
                    enemyIds[troopMembers[j].enemyId] = true;
                }
            }
        }
        if (scope === 'all' && enemies) {
            for (i = 1; i < enemies.length && i <= 128; i++) {
                if (enemies[i]) enemyIds[i] = true;
            }
        }
        for (var enemyKey in enemyIds) {
            if (!enemyIds.hasOwnProperty(enemyKey)) continue;
            var enemy = enemies && enemies[Number(enemyKey)];
            if (!enemy) continue;
            addNamed(sideView ? 'img/sv_enemies/' : 'img/enemies/',
                enemy.battlerName,
                { priority: 'high', pin: true, kind: 'enemy',
                    hue: enemy.battlerHue || 0 }, 'database');
            notePreloadSpecs(enemy.note, function(raw, d) {
                add(raw, d, 'notes');
            }, { priority: 'normal', kind: 'note' });
            var actions = enemy.actions || [];
            for (j = 0; j < actions.length && j < 32; j++) {
                if (actions[j]) noteSkill(actions[j].skillId);
            }
        }

        // Skill animations (party + in-scope enemies).
        for (var skillKey in skillIds) {
            if (!skillIds.hasOwnProperty(skillKey)) continue;
            var skill = skills && skills[Number(skillKey)];
            if (!skill) continue;
            notePreloadSpecs(skill.note, function(raw, d) {
                add(raw, d, 'notes');
            }, { priority: 'low', kind: 'note' });
            var anim = animations && skill.animationId > 0 ?
                animations[skill.animationId] : null;
            if (anim) {
                addNamed('img/animations/', anim.animation1Name,
                    { priority: 'low', kind: 'animation' },
                    'database');
                addNamed('img/animations/', anim.animation2Name,
                    { priority: 'low', kind: 'animation' },
                    'database');
            }
        }

        // Battlebacks: stock names + BattleBack preset layers.
        var bb1 = '', bb2 = '';
        if (typeof $gameMap !== 'undefined' && $gameMap &&
                $gameMap.battleback1Name) {
            bb1 = $gameMap.battleback1Name() || '';
            bb2 = $gameMap.battleback2Name() || '';
        }
        if (!bb1 && map) bb1 = map.battleback1Name || '';
        if (!bb2 && map) bb2 = map.battleback2Name || '';
        if (!bb1 && system) bb1 = system.battleback1Name || '';
        if (!bb2 && system) bb2 = system.battleback2Name || '';
        addNamed('img/battlebacks1/', bb1,
            { priority: 'high', pin: true, kind: 'battleback' },
            'battleback');
        addNamed('img/battlebacks2/', bb2,
            { priority: 'high', pin: true, kind: 'battleback' },
            'battleback');
        if (map) {
            notePreloadSpecs(map.note, function(raw, d) {
                add(raw, d, 'notes');
            }, { priority: 'normal', kind: 'note' });
        }
        var battleBack = (typeof window !== 'undefined') ?
            window.BattleBack : null;
        if (battleBack && battleBack.presets) {
            var presetName = '';
            var notes = [map ? map.note : ''];
            for (i = 0; i < troopIds.length; i++) {
                var t = troops && troops[troopIds[i]];
                if (t) notes.push(t.note || '');
            }
            for (i = 0; i < notes.length && !presetName; i++) {
                var pm = String(notes[i] || '').match(
                    /<BattleBack:\s*([A-Za-z0-9_-]+)\s*>/i);
                if (pm) presetName = pm[1];
            }
            var presetNames = presetName ? [presetName] :
                Object.keys(battleBack.presets).slice(0, 8);
            for (i = 0; i < presetNames.length; i++) {
                var preset = battleBack.presets[presetNames[i]];
                if (!preset) continue;
                var layers = ['far', 'back', 'mid', 'near'];
                for (j = 0; j < layers.length; j++) {
                    var layer = preset[layers[j]];
                    if (layer && layer.image) {
                        addNamed('img/battlebacks/', layer.image,
                            { priority: presetName ? 'high' :
                                    'low',
                                pin: !!presetName,
                                kind: 'battleback' },
                            'battleback');
                    }
                }
            }
        }

        addNamed('img/system/', 'IconSet',
            { priority: 'normal', kind: 'system' }, 'database');
        addNamed('img/system/', 'Window',
            { priority: 'normal', kind: 'system' }, 'database');

        // Plugin declarations + providers.
        for (i = 0; i < _declaredAssets.length; i++) {
            var declared = _declaredAssets[i];
            for (j = 0; j < declared.specs.length; j++) {
                add(declared.specs[j],
                    { priority: 'normal', owner: declared.owner },
                    'declarations');
            }
        }
        for (i = 0; i < _manifestProviders.length; i++) {
            var provided = null;
            try {
                provided = _manifestProviders[i].fn(
                    { scope: scope, actorIds: actorIds,
                        troopIds: troopIds });
            } catch (e) {
                provided = null;
            }
            if (!provided) continue;
            var list = provided.specs || provided;
            if (!list || list.length == null) continue;
            for (j = 0; j < list.length && j < 256; j++) {
                add(list[j],
                    { priority: 'normal',
                        owner: _manifestProviders[i].name },
                    'providers');
            }
        }

        specs.sort(function(a, b) {
            if (a.priority !== b.priority) {
                return a.priority - b.priority;
            }
            return a.path < b.path ? -1 :
                (a.path > b.path ? 1 : a.hue - b.hue);
        });
        var truncated = 0;
        if (specs.length > cap) {
            truncated = specs.length - cap;
            specs.length = cap;
            _diag.manifestTruncated += truncated;
        }
        var h = 2166136261 | 0;
        for (i = 0; i < specs.length; i++) {
            var text = specs[i].path + ':' + specs[i].hue + ':' +
                specs[i].priority + (specs[i].pin ? 'p' : '');
            for (j = 0; j < text.length; j++) {
                h = ((h << 5) - h + text.charCodeAt(j)) | 0;
            }
        }
        _diag.manifestsBuilt++;
        return {
            scope: scope,
            specs: specs,
            count: specs.length,
            truncated: truncated,
            signature: h,
            sources: sources,
            actorIds: actorIds,
            troopIds: troopIds
        };
    }

    // -----------------------------------------------------------
    // Battle preload: map idle + encounter approach
    // -----------------------------------------------------------
    var _battleDiag = { jobsRun: 0, slices: 0, maxSliceMs: 0,
        maxSliceLabel: '', lastSliceMs: 0, uploads: 0 };
    var _battle = {
        queue: null,
        loader: null,
        scene: null,
        frames: 0,
        lastPollFrame: -100000,
        lastBuildFrame: -100000,
        cheapSignature: null,
        manifestSignature: null,
        loadedSignature: null,
        pendingBuild: true,
        approach: false,
        state: 'idle',
        specCount: 0,
        missing: [],
        pinnedPaths: []
    };
    function battleQueue() {
        if (!_battle.queue) {
            _battle.queue = createQueue({
                diag: _battleDiag,
                budgetMs: function() {
                    return _battle.approach ?
                        CONFIG.battleApproachBudgetMs :
                        CONFIG.battleIdleBudgetMs;
                }
            });
            _battle.loader = createAssetLoader({});
        }
        return _battle.queue;
    }
    function battleCheapSignature() {
        var h = 2166136261 | 0;
        function mix(n) {
            h = ((h << 5) - h + (n | 0)) | 0;
            h = (h ^ (h >>> 13)) | 0;
        }
        function mixStr(s) {
            s = String(s || '');
            mix(s.length);
            var len = Math.min(s.length, 48);
            for (var i = 0; i < len; i++) mix(s.charCodeAt(i));
        }
        if (typeof $gameMap !== 'undefined' && $gameMap) {
            mix($gameMap.mapId ? $gameMap.mapId() : 0);
            mixStr($gameMap.battleback1Name ?
                $gameMap.battleback1Name() : '');
            mixStr($gameMap.battleback2Name ?
                $gameMap.battleback2Name() : '');
        }
        var map = (typeof window !== 'undefined') ?
            window.$dataMap : null;
        if (map && map.encounterList) {
            mix(map.encounterList.length);
            for (var i = 0; i < map.encounterList.length &&
                    i < 32; i++) {
                mix(map.encounterList[i] ?
                    map.encounterList[i].troopId : 0);
            }
            mixStr(map.note);
        }
        if (typeof $gameParty !== 'undefined' && $gameParty &&
                $gameParty.allMembers) {
            var members = $gameParty.allMembers() || [];
            mix(members.length);
            for (var j = 0; j < members.length && j < 8; j++) {
                mix(members[j] && members[j].actorId ?
                    members[j].actorId() : 0);
                mix(members[j] && members[j].level || 0);
            }
        }
        return h;
    }
    function queueBattlePreload(reason) {
        var queue = battleQueue();
        var manifest = buildManifest({ scope: 'battle',
            maxEntries: CONFIG.battleMaxSpecs });
        _diag.battleBuilds++;
        _battle.lastBuildFrame = _battle.frames;
        _battle.pendingBuild = false;
        if (manifest.signature === _battle.loadedSignature &&
                !queue.length() && reason !== 'force') {
            _battle.state = 'ready';
            return manifest;
        }
        // Signature moved: cancel stale battle work and unpin
        // the previous battle set before pinning the new one.
        queue.bumpEpoch();
        _battle.loader.invalidate();
        var i;
        for (i = 0; i < _battle.pinnedPaths.length; i++) {
            setPinned(_battle.pinnedPaths[i], false);
        }
        _battle.pinnedPaths = [];
        for (i = 0; i < manifest.specs.length; i++) {
            if (manifest.specs[i].pin) {
                _battle.pinnedPaths.push(manifest.specs[i].path);
                setPinned(manifest.specs[i].path, true);
            }
        }
        _battle.manifestSignature = manifest.signature;
        _battle.specCount = manifest.count;
        _battle.missing = [];
        _battle.state = 'warming';
        _battle.loader.ensure(queue, manifest.specs, {
            skipMissing: true,
            priority: _battle.approach ? 'high' : 'normal',
            owner: 'battle',
            onMissing: function(missing) {
                _battle.missing = missing.slice(0, 32);
            },
            onDone: function() {
                _battle.loadedSignature = manifest.signature;
                // GPU-upload stage, low lane, pixel-budgeted;
                // dirty-checked so rewarms are near-free.
                queueUploadJobs(queue, function() {
                    return collectBitmaps(null, null,
                        _battle.loader.loadedSpecs);
                }, { diag: _battleDiag, priority: 'low' });
                queue.push('battle-ready', 'battle-ready',
                    function() {
                        _battle.state = 'ready';
                        return true;
                    }, 0, 'low');
            }
        });
        return manifest;
    }
    function encounterSteps() {
        if (typeof $gamePlayer === 'undefined' || !$gamePlayer) {
            return -1;
        }
        var count = $gamePlayer._encounterCount;
        return typeof count === 'number' ? count : -1;
    }
    function battleTick(mapScene, mapUpdateMs) {
        if (!CONFIG.battleEnabled) return;
        if (_battle.scene !== mapScene) {
            _battle.scene = mapScene;
            _battle.frames = 0;
            _battle.pendingBuild = true;
        }
        _battle.frames++;
        hookContextRestored();
        pumpRestore();
        var queue = battleQueue();
        // Encounter approach: promote queued battle work and
        // widen the slice budget before the encounter fires.
        var steps = encounterSteps();
        var approaching = steps > 0 &&
            steps <= CONFIG.battleApproachSteps;
        if (approaching && !_battle.approach) {
            _battle.approach = true;
            queue.promote('asset-', 'high');
            queue.promote('upload', 'normal');
        } else if (!approaching &&
                steps > CONFIG.battleApproachSteps * 2) {
            _battle.approach = false;
        }
        // Cheap signature poll (C2); manifest rebuild is the
        // expensive step and only runs behind the idle gate.
        if (_battle.frames - _battle.lastPollFrame >=
                CONFIG.battlePollFrames) {
            _battle.lastPollFrame = _battle.frames;
            var sig = battleCheapSignature();
            if (sig !== _battle.cheapSignature) {
                var firstPoll = _battle.cheapSignature === null;
                _battle.cheapSignature = sig;
                _battle.pendingBuild = true;
                if (!firstPoll && queue.length()) {
                    // Cancel stale battle work immediately; the
                    // rebuild itself waits for the idle gate.
                    queue.bumpEpoch();
                    _battle.loader.invalidate();
                    _battle.state = 'idle';
                }
            } else if (_battle.frames - _battle.lastBuildFrame >=
                    CONFIG.battleRebuildFrames) {
                _battle.pendingBuild = true;
            }
        }
        var gateMs = _battle.approach ?
            Math.min(mapUpdateMs, 9) : mapUpdateMs;
        if (_battle.approach && mapUpdateMs > 12) return;
        if (!idleMapGate(mapScene, gateMs, {})) return;
        if (_battle.pendingBuild &&
                _battle.frames >= CONFIG.battleStartDelayFrames &&
                !queue.length()) {
            queueBattlePreload('signature');
        }
        if (queue.length()) {
            queue.run(_battle.approach ?
                CONFIG.battleApproachBudgetMs :
                CONFIG.battleIdleBudgetMs, false);
            if (!queue.length() && _battle.state === 'warming') {
                _battle.state = 'ready';
            }
        }
    }
    function battleState() {
        return {
            enabled: !!CONFIG.battleEnabled,
            state: _battle.state,
            approach: _battle.approach,
            encounterSteps: encounterSteps(),
            queued: _battle.queue ? _battle.queue.length() : 0,
            laneLengths: _battle.queue ?
                _battle.queue.laneLengths() : [0, 0, 0, 0],
            epoch: _battle.queue ? _battle.queue.epoch() : 0,
            specCount: _battle.specCount,
            missing: _battle.missing.slice(0),
            manifestSignature: _battle.manifestSignature,
            diag: _battleDiag
        };
    }

    // -----------------------------------------------------------
    // Readiness primitives (BattleTransition settle gates)
    // -----------------------------------------------------------
    function imagesReady() {
        return typeof ImageManager === 'undefined' ||
            !window.ImageManager || ImageManager.isReady();
    }
    function bitmapReady(bmp) {
        return !bmp || !bmp.isReady || bmp.isReady();
    }
    // Every sprite's bitmap ready; optionally also opacity
    // settled (battler slide-in complete).
    function spritesReady(sprites, minOpacity) {
        if (!sprites || !sprites.length) return false;
        for (var i = 0; i < sprites.length; i++) {
            var sprite = sprites[i];
            if (!sprite) continue;
            if (!bitmapReady(sprite.bitmap)) return false;
            if (minOpacity != null &&
                    sprite.opacity < minOpacity) return false;
        }
        return true;
    }
    function layersReady(layers) {
        if (!layers) return true;
        for (var i = 0; i < layers.length; i++) {
            var layer = layers[i];
            if (layer && !bitmapReady(layer.bitmap)) return false;
        }
        return true;
    }
    function waitingFor(readiness) {
        var waiting = [];
        if (!readiness) return waiting;
        for (var key in readiness) {
            if (key !== 'ready' &&
                    Object.prototype.hasOwnProperty.call(
                        readiness, key) &&
                    !readiness[key]) {
                waiting.push(key);
            }
        }
        return waiting;
    }
    // Diagnostic only: log unmet checks once after threshold.
    // Never advances the consumer's state machine.
    function warnIfStalled(owner, frame, threshold, label) {
        if (!owner || owner.readinessWarningLogged ||
                frame < threshold ||
                !owner.readiness || owner.readiness.ready) {
            return;
        }
        owner.readinessWarningLogged = true;
        if (window.console && console.warn) {
            console.warn(
                label + ' still waiting for: ' +
                waitingFor(owner.readiness).join(', ')
            );
        }
    }

    window.PreloadCore = {
        CONFIG: CONFIG,
        LANES: LANES,
        nowMs: nowMs,
        createQueue: createQueue,
        createAssetLoader: createAssetLoader,
        decodeSpecs: decodeSpecs,
        collectBitmaps: collectBitmaps,
        uploadBitmap: uploadBitmap,
        queueUploadJobs: queueUploadJobs,
        warmRender: warmRender,
        idleMapGate: idleMapGate,
        hookContextRestored: hookContextRestored,
        pumpRestore: pumpRestore,
        trackBitmap: trackBitmap,
        setPinned: setPinned,
        setMemoryBudget: function(bytes) {
            CONFIG.memoryBudgetBytes = Math.max(0,
                Number(bytes) || 0);
            return enforceMemoryBudget();
        },
        enforceMemoryBudget: enforceMemoryBudget,
        memoryState: memoryState,
        telemetry: telemetry,
        registerAssets: registerAssets,
        registerManifestProvider: registerManifestProvider,
        buildManifest: buildManifest,
        queueBattlePreload: queueBattlePreload,
        setBattlePreloadEnabled: function(enabled) {
            CONFIG.battleEnabled = !!enabled;
            if (!enabled && _battle.queue) {
                _battle.queue.bumpEpoch();
                _battle.state = 'disabled';
            }
        },
        battleState: battleState,
        imagesReady: imagesReady,
        bitmapReady: bitmapReady,
        spritesReady: spritesReady,
        layersReady: layersReady,
        waitingFor: waitingFor,
        warnIfStalled: warnIfStalled,
        state: function() {
            return {
                queuesCreated: _diag.queuesCreated,
                assetLoadersCreated: _diag.assetLoadersCreated,
                probesStarted: _diag.probesStarted,
                probesOk: _diag.probesOk,
                probesError: _diag.probesError,
                decodesStarted: _diag.decodesStarted,
                decodesOk: _diag.decodesOk,
                decodesError: _diag.decodesError,
                decodesSkipped: _diag.decodesSkipped,
                uploads: _diag.uploads,
                renders: _diag.renders,
                contextLost: _diag.contextLost,
                contextRestores: _diag.contextRestores,
                reuploadsQueued: _diag.reuploadsQueued,
                evictions: _diag.evictions,
                cancelledJobs: _diag.cancelledJobs,
                manifestsBuilt: _diag.manifestsBuilt,
                manifestTruncated: _diag.manifestTruncated,
                invalidDeclarations: _diag.invalidDeclarations,
                battleBuilds: _diag.battleBuilds,
                battleErrors: _diag.battleErrors,
                lastBattleError: _diag.lastBattleError,
                contextHooked: _contextHooked,
                contextLostNow: _contextLost,
                memory: memoryState(),
                battle: battleState(),
                telemetry: telemetry()
            };
        }
    };

    // -----------------------------------------------------------
    // Scheduler installation (chained wrappers, settled-cheap)
    // -----------------------------------------------------------
    hookContextRestored();
    if (typeof Scene_Map !== 'undefined' &&
            Scene_Map.prototype &&
            Scene_Map.prototype.update &&
            !Scene_Map.prototype._preloadCoreWrapped) {
        var _origMapUpdate = Scene_Map.prototype.update;
        Scene_Map.prototype._preloadCoreWrapped = true;
        Scene_Map.prototype.update = function() {
            var started = nowMs();
            _origMapUpdate.call(this);
            try {
                battleTick(this, nowMs() - started);
            } catch (err) {
                _diag.battleErrors++;
                _diag.lastBattleError =
                    String(err && err.stack || err);
            }
        };
    }
    if (typeof SceneManager !== 'undefined' &&
            SceneManager.update &&
            !SceneManager._preloadCoreWrapped) {
        var _origSceneManagerUpdate = SceneManager.update;
        SceneManager._preloadCoreWrapped = true;
        SceneManager.update = function() {
            var result = _origSceneManagerUpdate.apply(this,
                arguments);
            if (_restoreQueue && _restoreQueue.length()) {
                try { pumpRestore(); } catch (e) {}
            }
            return result;
        };
    }
})();
