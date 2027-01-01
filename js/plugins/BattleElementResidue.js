/*:
 * @plugindesc v1.1 Elemental hit residue on battlers (fire: localized scorch + smoke wisps).
 * @author Ozma
 *
 * @help
 * BattleElementResidue.js
 * Load after BattleStagger. When a battler takes HP damage from an
 * elemental hit, a single residue is left on the sprite. Residue
 * never stacks: a same-element hit refreshes it, a different
 * elemental hit overwrites it, death removes it.
 *
 * Implemented element: fire.
 *   2-4 burn marks drawn from the authored scorch pool sheet
 *   (img/particles/scorch_pool.png, 4x3 cells of 32x32; the
 *   procedural chalk scratch mark is the fallback when the
 *   sheet is absent), clipped to the battler's visible alpha
 *   silhouette, plus smoke puffs outside it. Each puff stays
 *   visible 4 seconds, then fades out over 1 second.
 *   Marks are embedded per animation frame (idle/graze/hit/crit
 *   and any other row encountered): each distinct frame gets a
 *   cached clipped bitmap with anchors tracked onto that frame
 *   by visible-alpha centroid shift, bounds scale, local
 *   alpha-mass matching, and color+alpha template matching,
 *   swapped on frame change.
 *   Marks decay: 5 seconds full visibility, then 1 second
 *   fade-out. If the burnt battler's turn starts, marks and
 *   puffs jump straight to the 1 second fade-out.
 *
 * Element source matches BattleStagger: per-hit $multihit element,
 * then $element:<name> / $fire / $water / $earth skill/item note,
 * then Pixie element. Physical hits leave residue untouched.
 * Skills/items with more than one element are ignored entirely:
 * they neither apply, refresh, overwrite, nor clear residue
 * (death still removes it). This includes multiple base element
 * tags, distinct per-hit $multihit elements, and Pixie prismatic
 * barrage. Water/earth hits currently only clear an existing
 * residue (their own residue visuals are not implemented yet).
 *
 * Script API:
 *   BattleElementResidue.apply(scene, battler, 'fire')
 *   BattleElementResidue.clear(scene, battler)
 *   BattleElementResidue.state(scene, battler)
 * Edit CONFIG at the top of this file to tune.
 */
(function() {
    'use strict';

    // ============================================================
    // CONFIG: edit residue tuning here.
    // ============================================================
    var CONFIG = {
        fullFrames: 300,           // 5 seconds full visibility
        fadeFrames: 60,            // then 1 second fade-out
        fadeInFrames: 12,
        scorchPatchMinCount: 2,    // 2-4 marks, never stacks
        scorchPatchMaxCount: 4,
        scorchPatchMinRadius: 6,
        scorchPatchMaxRadius: 10,
        scorchPeakOpacity: 190,    // filled ash chalk scratch texture
        scorchColor: '38,43,68',   // palette navy #262b44, never black
        ashColor: '148,176,194',   // palette #94b0c2 ash-gray flecks
        scorchPoolFile: 'scorch_pool', // img/particles/, 4x3 x 32px
        scorchPoolCols: 4,
        scorchPoolRows: 3,
        scorchPoolCell: 32,
        smokePoolSize: 24,         // 300f life / 16f interval ~ 19 live
        smokeSpawnInterval: 16,    // frames between puffs
        smokeVisibleFrames: 240,   // 4 seconds visible
        smokeFadeFrames: 60,       // then 1 second fade-out
        smokeRisePixels: 48,
        smokeStartScale: 0.35,
        smokeEndScale: 0.95,
        smokePeakOpacity: 86,
        smokeTint: 0x94b0c2,       // palette gray-blue
        frameCacheLimit: 64,       // rendered mark bitmaps per record (LRU)
        frameDataCacheLimit: 32    // shared alpha/integral frames (LRU)
    };
    // ============================================================

    var ELEMENTS = { fire: true, water: true, earth: true };

    function noteOf(obj) { return obj && obj.note ? String(obj.note) : ''; }

    function parseElementNote(note) {
        note = String(note || '');
        var m = note.match(/\$element:\s*(fire|water|earth|physical)\b/i);
        if (m) return m[1].toLowerCase();
        var names = ['fire', 'water', 'earth', 'physical'];
        for (var i = 0; i < names.length; i++) {
            if (new RegExp('\\$' + names[i] + '(?![\\w:])', 'i').test(note)) {
                return names[i];
            }
        }
        return '';
    }

    function actionObject(action) {
        if (!action) return null;
        if (action.type === 'skill' && action.skillId &&
                typeof $dataSkills !== 'undefined') {
            return $dataSkills[action.skillId] || null;
        }
        if (action.type === 'item' && action.itemId &&
                typeof $dataItems !== 'undefined') {
            return $dataItems[action.itemId] || null;
        }
        return null;
    }

    var KNOWN_ELEMENTS = {
        fire: true, water: true, earth: true,
        air: true, physical: true
    };

    function addKnownElement(set, element) {
        if (KNOWN_ELEMENTS[element]) set[element] = true;
    }

    function knownElementCount(set) {
        var count = 0;
        for (var element in set) {
            if (Object.prototype.hasOwnProperty.call(set, element)) {
                count++;
            }
        }
        return count;
    }

    // Mirrors BattleEngine.parseBaseElements: every $element tag
    // counts; shorthand flags count only when no $element tag is
    // present; an unknown $element name normalizes to physical.
    function parseBaseElements(note) {
        note = String(note || '').replace(/\r\n/g, '\n');
        var out = [];
        var re = /\$element:\s*([a-z]+)/gi;
        var m;
        while ((m = re.exec(note)) !== null) {
            var e = m[1].toLowerCase();
            if (!KNOWN_ELEMENTS[e]) e = 'physical';
            if (out.indexOf(e) < 0) out.push(e);
        }
        if (!out.length) {
            var names = ['fire', 'water', 'earth', 'air', 'physical'];
            for (var i = 0; i < names.length; i++) {
                if (new RegExp('\\$' + names[i] + '(?![\\w:])', 'i')
                        .test(note)) {
                    out.push(names[i]);
                }
            }
        }
        return out.length ? out : ['physical'];
    }

    // A skill/item has more than one element when its authored
    // base tags name distinct elements, its valid $multihit hits
    // resolve to distinct elements (unspecified hits inherit the
    // base tags in hit order, as in BattleEngine), or it is the
    // three-element Pixie prismatic barrage. An invalid $multihit
    // tag is ignored whole, matching BattleEngine. The result is
    // stamped on the action so multihit actions parse once.
    function actionHasMultipleElements(action) {
        if (!action) return false;
        var note = noteOf(actionObject(action));
        var barrage = Array.isArray(action._pixieBarrageElements)
            ? action._pixieBarrageElements.join(',') : '';
        var signature = [action.type || '', action.skillId || '',
            action.itemId || '', note, barrage].join('|');
        if (action._elementResidueMultiSignature === signature) {
            return !!action._elementResidueMultiElement;
        }

        var set = {};
        var base = parseBaseElements(note);
        for (var i = 0; i < base.length; i++) {
            addKnownElement(set, base[i]);
        }

        var mh = note.replace(/\r\n/g, '\n')
            .match(/\$multihit:\s*\[([\s\S]*?)\]/i);
        if (mh) {
            var parts = mh[1].split(',');
            var entries = [];
            var valid = true;
            for (var p = 0; p < parts.length; p++) {
                var token = parts[p].trim();
                if (!token) continue;
                var segs = token.split(':');
                var frameText = segs[0].trim();
                var animFrame = Number(frameText);
                if (segs.length > 3 || frameText === '' ||
                        !isFinite(animFrame) || animFrame < 0) {
                    valid = false;
                    break;
                }
                if (segs.length > 1 && segs[1].trim() !== '') {
                    var mult = Number(segs[1].trim());
                    if (!isFinite(mult) || mult < 0) {
                        valid = false;
                        break;
                    }
                }
                var hitElement = '';
                if (segs.length > 2 && segs[2].trim() !== '') {
                    hitElement = segs[2].trim().toLowerCase();
                    if (!KNOWN_ELEMENTS[hitElement]) {
                        valid = false;
                        break;
                    }
                }
                entries.push(hitElement);
            }
            if (valid && entries.length) {
                var hitCount = Math.min(entries.length, 20);
                for (var h = 0; h < hitCount; h++) {
                    addKnownElement(set, entries[h] ||
                        base[h % base.length]);
                }
                // The default physical base is only inheritance
                // for unspecified hits, not an authored element
                // beside explicit non-physical hits.
                var authoredBase =
                    /\$element:|\$(?:fire|water|earth|air|physical)(?![\w:])/i
                        .test(note);
                var allExplicitNonPhysical = true;
                for (var e = 0; e < hitCount; e++) {
                    if (!entries[e] || entries[e] === 'physical') {
                        allExplicitNonPhysical = false;
                        break;
                    }
                }
                if (!authoredBase && allExplicitNonPhysical) {
                    delete set.physical;
                }
            }
        }

        if (/\$pixie_prismatic_barrage(?![\w:])/i.test(note)) {
            addKnownElement(set, 'fire');
            addKnownElement(set, 'water');
            addKnownElement(set, 'earth');
        }
        if (Array.isArray(action._pixieBarrageElements)) {
            for (var b = 0;
                    b < action._pixieBarrageElements.length; b++) {
                addKnownElement(set, String(
                    action._pixieBarrageElements[b]).toLowerCase());
            }
        }

        var multi = knownElementCount(set) > 1;
        action._elementResidueMultiSignature = signature;
        action._elementResidueMultiElement = multi;
        return multi;
    }

    function hitElementOf(action, hitElement) {
        if (hitElement) {
            var h = String(hitElement).toLowerCase();
            if (ELEMENTS[h] || h === 'physical') return h;
        }
        var e = parseElementNote(noteOf(actionObject(action)));
        if (e) return e;
        if (action && action.element) {
            var ae = String(action.element).toLowerCase();
            if (ELEMENTS[ae] || ae === 'physical') return ae;
        }
        if (action && ELEMENTS[action._pixieElement]) {
            return action._pixieElement;
        }
        return 'physical';
    }

    function damageTypeOf(action) {
        var obj = actionObject(action);
        return obj && obj.damage ? obj.damage.type : 1;
    }

    function spriteFor(scene, battler) {
        if (!scene || !battler) return null;
        if (typeof scene._spriteFor === 'function') {
            try { return scene._spriteFor(battler); } catch (e) { return null; }
        }
        return null;
    }

    function isDead(battler) {
        if (!battler) return true;
        if (battler.isDead) return !!battler.isDead();
        return (battler.hp || 0) <= 0;
    }

    // ---- Shared smoke texture (generated once, pooled sprites) ----
    var _smokeBitmap = null;
    function smokeBitmap() {
        if (_smokeBitmap) return _smokeBitmap;
        var size = 48;
        var bmp = new Bitmap(size, size);
        var ctx = bmp._context;
        if (ctx) {
            var g = ctx.createRadialGradient(
                size / 2, size / 2, 2, size / 2, size / 2, size / 2);
            g.addColorStop(0, 'rgba(244,244,244,0.85)');
            g.addColorStop(0.55, 'rgba(244,244,244,0.38)');
            g.addColorStop(1, 'rgba(244,244,244,0)');
            ctx.fillStyle = g;
            ctx.fillRect(0, 0, size, size);
        }
        if (bmp._setDirty) bmp._setDirty();
        _smokeBitmap = bmp;
        return bmp;
    }

    // ---- Authored scorch pool sheet (loaded once) ----
    var _poolBitmap = null;
    var _poolReady = false;
    function poolBitmap() {
        if (_poolBitmap) return _poolBitmap;
        if (typeof ImageManager === 'undefined') return null;
        try {
            _poolBitmap = ImageManager.loadBitmap(
                'img/particles/', CONFIG.scorchPoolFile);
        } catch (e) { return null; }
        if (_poolBitmap && _poolBitmap.addLoadListener) {
            _poolBitmap.addLoadListener(function() {
                _poolReady = !!(_poolBitmap && _poolBitmap.isReady &&
                    _poolBitmap.isReady() && _poolBitmap._canvas);
            });
        }
        return _poolBitmap;
    }
    function poolCanvas() {
        var bmp = poolBitmap();
        if (bmp && bmp.isReady && bmp.isReady() && bmp._canvas) {
            _poolReady = true;
            return bmp._canvas;
        }
        return null;
    }

    // ---- Scorch marks embedded per animation frame ----
    // Patch anchors/shapes are defined once on the frame the hit
    // landed on. For every distinct battler frame encountered
    // (idle, graze, hit, crit, any row) a clipped bitmap is
    // rendered once and cached. Anchors are TRACKED onto the new
    // frame, not merely snapped to the nearest opaque pixel: a
    // normalized anchor usually stays opaque while the body
    // moves under it, which left marks floating in frame space.
    // Tracking = visible-alpha centroid shift + bounds scale
    // prediction, refined by matching the local alpha mass
    // (opaque fraction + centroid in a window around the anchor)
    // recorded on the source frame. Marks clip to the frame
    // silhouette and scale with its bounds, so burns move and
    // deform with the animation. Frame changes only swap the
    // cached bitmap (no redraw).
    function frameAlpha(sprite, frame) {
        var src = sprite && sprite.bitmap;
        if (!src || !src.isReady || !src.isReady() || !src._context) {
            return null;
        }
        try {
            return src._context.getImageData(
                Math.floor(frame.x), Math.floor(frame.y),
                Math.floor(frame.width), Math.floor(frame.height)).data;
        } catch (e) { return null; }
    }

    // Shared per-frame analysis: RGBA pixels, visible bounds,
    // alpha integral images (count, sumX, sumY; any window's
    // opaque fraction + centroid is O(1)), and centroid, built
    // in ONE pass over the frame. Cached globally by bitmap
    // identity + frame rect with LRU eviction, so the initial
    // patch definition and first render share one analysis
    // (formerly two), and every battler/record showing the same
    // sheet frame reuses it. Integral sums fit Uint32 at battler
    // frame sizes (half the former Float64 footprint); oversized
    // frames fall back to Float64 to stay exact.
    var _frameDataCache = {};
    var _frameDataOrder = [];
    var _bitmapIdSeq = 0;

    function bitmapId(bitmap) {
        if (!bitmap) return 0;
        if (!bitmap._residueDataId) {
            bitmap._residueDataId = ++_bitmapIdSeq;
        }
        return bitmap._residueDataId;
    }

    function touchLru(order, key) {
        var idx = order.indexOf(key);
        if (idx >= 0) order.splice(idx, 1);
        order.push(key);
    }

    function buildFrameData(sprite, frame) {
        var fw = frame.width, fh = frame.height;
        var alpha = frameAlpha(sprite, frame);
        var bounds = { left: fw * 0.25, right: fw * 0.75,
            top: fh * 0.15, bottom: fh * 0.95 };
        if (!alpha) {
            return { alpha: null, bounds: bounds, integral: null,
                centroid: { x: (bounds.left + bounds.right) / 2,
                    y: (bounds.top + bounds.bottom) / 2 } };
        }
        var w = fw + 1;
        var cells = w * (fh + 1);
        var IntegralArray = fw * fh <= 262144
            ? Uint32Array : Float64Array;
        var count = new IntegralArray(cells);
        var sumX = new IntegralArray(cells);
        var sumY = new IntegralArray(cells);
        var left = fw, right = -1, top = fh, bottom = -1;
        for (var y = 0; y < fh; y++) {
            var rowCount = 0, rowX = 0;
            var rowBase = y * fw * 4;
            for (var x = 0; x < fw; x++) {
                if (alpha[rowBase + x * 4 + 3] > 24) {
                    rowCount++;
                    rowX += x;
                    if (x < left) left = x;
                    if (x > right) right = x;
                    if (y < top) top = y;
                    if (y > bottom) bottom = y;
                }
                var i = (y + 1) * w + x + 1;
                var above = y * w + x + 1;
                count[i] = count[above] + rowCount;
                sumX[i] = sumX[above] + rowX;
                sumY[i] = sumY[above] + rowCount * y;
            }
        }
        if (right >= left) {
            bounds = { left: left, right: right,
                top: top, bottom: bottom };
        }
        var total = count[fh * w + fw];
        var centroid = total > 0
            ? { x: sumX[fh * w + fw] / total,
                y: sumY[fh * w + fw] / total }
            : { x: (bounds.left + bounds.right) / 2,
                y: (bounds.top + bounds.bottom) / 2 };
        return { alpha: alpha, bounds: bounds,
            integral: { w: w, count: count, sumX: sumX, sumY: sumY },
            centroid: centroid };
    }

    function frameData(sprite, frame) {
        var key = frameKey(sprite, frame);
        var cached = _frameDataCache[key];
        if (cached) {
            touchLru(_frameDataOrder, key);
            return cached;
        }
        var data = buildFrameData(sprite, frame);
        // Unready bitmap: do not cache the empty analysis, the
        // next attempt must re-read once pixels exist.
        if (!data.alpha) return data;
        _frameDataCache[key] = data;
        _frameDataOrder.push(key);
        while (_frameDataOrder.length > CONFIG.frameDataCacheLimit) {
            delete _frameDataCache[_frameDataOrder.shift()];
        }
        return data;
    }

    function integralRect(integral, x0, y0, x1, y1) {
        // Inclusive rect, already clamped to the frame.
        var w = integral.w;
        function at(arr, x, y) { return arr[y * w + x]; }
        return {
            count: at(integral.count, x1 + 1, y1 + 1) -
                at(integral.count, x0, y1 + 1) -
                at(integral.count, x1 + 1, y0) +
                at(integral.count, x0, y0),
            sumX: at(integral.sumX, x1 + 1, y1 + 1) -
                at(integral.sumX, x0, y1 + 1) -
                at(integral.sumX, x1 + 1, y0) +
                at(integral.sumX, x0, y0),
            sumY: at(integral.sumY, x1 + 1, y1 + 1) -
                at(integral.sumY, x0, y1 + 1) -
                at(integral.sumY, x1 + 1, y0) +
                at(integral.sumY, x0, y0)
        };
    }

    // Opaque fraction + centroid offset of the alpha mass in a
    // square window around (cx, cy). This is the local signature
    // an anchor is matched by on other frames.
    function windowStats(integral, fw, fh, cx, cy, r) {
        if (!integral) return { fraction: 0.5, dx: 0, dy: 0 };
        var x0 = Math.max(0, cx - r), x1 = Math.min(fw - 1, cx + r);
        var y0 = Math.max(0, cy - r), y1 = Math.min(fh - 1, cy + r);
        var rect = integralRect(integral, x0, y0, x1, y1);
        var area = Math.max(1, (x1 - x0 + 1) * (y1 - y0 + 1));
        if (rect.count <= 0) return { fraction: 0, dx: 0, dy: 0 };
        return {
            fraction: rect.count / area,
            dx: rect.sumX / rect.count - cx,
            dy: rect.sumY / rect.count - cy
        };
    }

    function makePatchDef(u, v, r) {
        // Short spikes only: outer/inner radii stay close, so the
        // silhouette reads as a rough scratch blotch, not a star.
        var spikes = 7 + Math.floor(Math.random() * 4);
        var radii = [];
        for (var k = 0; k <= spikes * 2; k++) {
            radii.push(k % 2 === 0
                ? 0.82 + Math.random() * 0.18
                : 0.62 + Math.random() * 0.16);
        }
        // Chalk scratch streaks filling the whole mark, roughly
        // parallel with jitter, broken into short segments.
        var scratchAng = Math.random() * Math.PI;
        var scratches = [];
        var scratchCount = 7 + Math.floor(Math.random() * 4);
        for (var a = 0; a < scratchCount; a++) {
            scratches.push({
                off: -0.72 + (a / Math.max(1, scratchCount - 1)) * 1.44 +
                    (Math.random() - 0.5) * 0.10,
                start: -0.85 + Math.random() * 0.35,
                end: 0.55 + Math.random() * 0.4,
                wobble: (Math.random() - 0.5) * 0.22,
                dark: Math.random() < 0.38,
                alpha: 0.35 + Math.random() * 0.5,
                width: Math.random() < 0.3 ? 2 : 1
            });
        }
        var flecks = [];
        var fleckCount = 4 + Math.floor(Math.random() * 4);
        for (var f = 0; f < fleckCount; f++) {
            flecks.push({
                ang: Math.random() * Math.PI * 2,
                dist: 0.85 + Math.random() * 0.4,
                size: Math.random() < 0.3 ? 2 : 1
            });
        }
        return {
            u: u, v: v, r: r, spikes: spikes, radii: radii,
            poolIndex: Math.floor(Math.random() *
                CONFIG.scorchPoolCols * CONFIG.scorchPoolRows),
            poolRot: (Math.random() - 0.5) * 1.2,
            poolFlip: Math.random() < 0.5,
            rot: Math.random() * Math.PI * 2,
            scratchAng: scratchAng, scratches: scratches,
            flecks: flecks
        };
    }

    // Sparse color+alpha template around an anchor. Alpha mass
    // alone cannot distinguish a solid interior whose clothing
    // pattern moved; these samples can. Radius/step keep the
    // template bounded (169 samples) and matching first-frame-only.
    function captureTemplate(alpha, fw, fh, cx, cy) {
        if (!alpha) return null;
        // Flat typed arrays: candidate scoring walks these per
        // candidate, object-per-sample property loads dominated.
        var count = 169;
        var template = {
            count: count,
            dx: new Int16Array(count), dy: new Int16Array(count),
            r: new Uint8Array(count), g: new Uint8Array(count),
            b: new Uint8Array(count), a: new Uint8Array(count)
        };
        var n = 0;
        for (var dy = -12; dy <= 12; dy += 2) {
            for (var dx = -12; dx <= 12; dx += 2) {
                template.dx[n] = dx;
                template.dy[n] = dy;
                var x = cx + dx, y = cy + dy;
                if (x >= 0 && y >= 0 && x < fw && y < fh) {
                    var i = (y * fw + x) * 4;
                    template.r[n] = alpha[i];
                    template.g[n] = alpha[i + 1];
                    template.b[n] = alpha[i + 2];
                    template.a[n] = alpha[i + 3];
                }
                n++;
            }
        }
        return template;
    }

    // Sample patch anchors from opaque pixels of the frame the
    // hit landed on. Each anchor records its source pixel, its
    // local alpha-mass signature, and the source frame's visible
    // bounds + centroid, so other frames can track it.
    function definePatches(sprite, frame, data) {
        var fw = frame.width, fh = frame.height;
        var alpha = data.alpha;
        var bounds = data.bounds;
        var integral = data.integral;
        var centroid = data.centroid;
        function opaque(x, y) {
            if (!alpha) return x > fw * 0.25 && x < fw * 0.75 &&
                y > fh * 0.2 && y < fh * 0.9;
            if (x < 0 || y < 0 || x >= fw || y >= fh) return false;
            return alpha[(y * fw + x) * 4 + 3] > 24;
        }
        var patches = [];
        var target = CONFIG.scorchPatchMinCount + Math.floor(Math.random() *
            (CONFIG.scorchPatchMaxCount - CONFIG.scorchPatchMinCount + 1));
        var tries = 0;
        while (patches.length < target && tries < 400) {
            tries++;
            var x = Math.floor(fw * (0.12 + Math.random() * 0.76));
            var y = Math.floor(fh * (0.10 + Math.random() * 0.82));
            if (!opaque(x, y)) continue;
            if (!opaque(x - 4, y) || !opaque(x + 4, y) ||
                    !opaque(x, y - 4) || !opaque(x, y + 4)) continue;
            var separated = true;
            for (var i = 0; i < patches.length; i++) {
                var dx = x - patches[i].u * fw;
                var dy = y - patches[i].v * fh;
                if (dx * dx + dy * dy < 28 * 28) separated = false;
            }
            if (!separated) continue;
            var r = CONFIG.scorchPatchMinRadius + Math.random() *
                (CONFIG.scorchPatchMaxRadius - CONFIG.scorchPatchMinRadius);
            var def = makePatchDef(x / fw, y / fh, r);
            def.sx = x;
            def.sy = y;
            def.windowR = Math.max(16, Math.min(22, Math.round(r + 9)));
            var stats = windowStats(integral, fw, fh, x, y, def.windowR);
            def.srcFraction = stats.fraction;
            def.srcDx = stats.dx;
            def.srcDy = stats.dy;
            def.template = captureTemplate(alpha, fw, fh, x, y);
            patches.push(def);
        }
        if (!patches.length) {
            var fallback = makePatchDef(0.5, 0.5, 12);
            fallback.sx = Math.round(fw / 2);
            fallback.sy = Math.round(fh / 2);
            fallback.windowR = 20;
            var fstats = windowStats(integral, fw, fh,
                fallback.sx, fallback.sy, fallback.windowR);
            fallback.srcFraction = fstats.fraction;
            fallback.srcDx = fstats.dx;
            fallback.srcDy = fstats.dy;
            fallback.template = captureTemplate(alpha, fw, fh,
                fallback.sx, fallback.sy);
            patches.push(fallback);
        }
        return {
            patches: patches,
            source: { bounds: bounds, cx: centroid.x, cy: centroid.y,
                fw: fw, fh: fh }
        };
    }

    function currentFrame(sprite) {
        var f = sprite && sprite._frame;
        if (f && f.width > 0 && f.height > 0) {
            return { x: f.x || 0, y: f.y || 0,
                width: Math.floor(f.width), height: Math.floor(f.height) };
        }
        return { x: 0, y: 0, width: 128, height: 128 };
    }

    function frameKey(sprite, frame) {
        return bitmapId(sprite && sprite.bitmap) + '|' +
            frame.x + ',' + frame.y + ',' +
            frame.width + 'x' + frame.height;
    }

    // Nearest opaque pixel to (x,y) within search radius. Final
    // fallback only: tracking below decides where the anchor
    // belongs, this only keeps it on the silhouette.
    function snapOpaque(alpha, fw, fh, x, y) {
        if (!alpha) return { x: x, y: y };
        function opaque(px, py) {
            return px >= 0 && py >= 0 && px < fw && py < fh &&
                alpha[(py * fw + px) * 4 + 3] > 24;
        }
        if (opaque(x, y)) return { x: x, y: y };
        for (var ring = 1; ring <= 24; ring++) {
            var best = null, bestDist = 1e9;
            for (var dy = -ring; dy <= ring; dy++) {
                for (var dx = -ring; dx <= ring; dx++) {
                    if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
                    var px = x + dx, py = y + dy;
                    if (!opaque(px, py)) continue;
                    var d = dx * dx + dy * dy;
                    if (d < bestDist) { bestDist = d; best = { x: px, y: py }; }
                }
            }
            if (best) return best;
        }
        return null;
    }

    function clampScale(v) {
        v = Math.max(0.85, Math.min(1.15, v));
        return 1 + (v - 1) * 0.65; // damp limb-extension swings
    }

    // Track one anchor from the source frame onto this frame.
    // Prediction: source offset from the visible-alpha centroid,
    // scaled by the bounds size ratio, re-based on this frame's
    // centroid. Body translation/bob/recoil moves the centroid,
    // so the mark moves with it even when the old anchor pixel
    // is still opaque. Refinement: search +-10px for the opaque
    // candidate whose local alpha-mass signature and sparse
    // color+alpha template best match the source, with a small
    // distance penalty toward the prediction. Template samples
    // follow clothing/feature motion inside a solid silhouette;
    // alpha mass locks silhouette edges. Coarse-to-fine search
    // plus parabolic subpixel refinement keeps placement exact
    // without a dense full search.
    function trackAnchor(def, source, alpha, integral, fw, fh,
            bounds, centroid, hint) {
        var srcW = Math.max(1, source.bounds.right - source.bounds.left);
        var srcH = Math.max(1, source.bounds.bottom - source.bounds.top);
        var scaleX = clampScale(
            (bounds.right - bounds.left) / srcW);
        var scaleY = clampScale(
            (bounds.bottom - bounds.top) / srcH);
        var predX = centroid.x + (def.sx - source.cx) * scaleX;
        var predY = centroid.y + (def.sy - source.cy) * scaleY;
        var result = { x: Math.round(predX), y: Math.round(predY),
            rx: def.r * scaleX, ry: def.r * scaleY,
            predX: predX, predY: predY };
        if (!alpha || !integral) {
            var snapped0 = snapOpaque(alpha, fw, fh, result.x, result.y);
            if (snapped0) { result.x = snapped0.x; result.y = snapped0.y; }
            return result;
        }
        var cx = Math.round(predX + (hint ? hint.x : 0));
        var cy = Math.round(predY + (hint ? hint.y : 0));
        var template = def.template || null;
        // Scaled template offsets are candidate-invariant:
        // resolve once instead of 338 Math.round calls per
        // candidate. Scores are memoized per anchor search:
        // coarse/refine/subpixel stages revisit points, and the
        // exact same score must come back, so caching is
        // behavior-identical while skipping the rescore.
        var sdx = null, sdy = null;
        if (template) {
            sdx = new Int16Array(template.count);
            sdy = new Int16Array(template.count);
            for (var t = 0; t < template.count; t++) {
                sdx[t] = Math.round(template.dx[t] * scaleX);
                sdy[t] = Math.round(template.dy[t] * scaleY);
            }
        }
        var iw = integral.w;
        var iCount = integral.count;
        var iSumX = integral.sumX;
        var iSumY = integral.sumY;
        var windowR = def.windowR;
        var scoreMemo = {};
        var memoStride = fw + 64;
        function candidateScore(px, py) {
            var memoKey = (py + 32) * memoStride + px + 32;
            var memoized = scoreMemo[memoKey];
            if (memoized !== undefined) return memoized;
            var score = computeScore(px, py);
            scoreMemo[memoKey] = score;
            return score;
        }
        function computeScore(px, py) {
            if (px < 0 || py < 0 || px >= fw || py >= fh) return 1e18;
            if (alpha[(py * fw + px) * 4 + 3] <= 24) return 1e18;
            // windowStats inlined scalar: no rect/stats objects
            // allocated per candidate.
            var x0 = Math.max(0, px - windowR);
            var x1 = Math.min(fw - 1, px + windowR);
            var y0 = Math.max(0, py - windowR);
            var y1 = Math.min(fh - 1, py + windowR);
            var a00 = y0 * iw + x0, a10 = y0 * iw + x1 + 1;
            var a01 = (y1 + 1) * iw + x0, a11 = (y1 + 1) * iw + x1 + 1;
            var wCount = iCount[a11] - iCount[a10] -
                iCount[a01] + iCount[a00];
            var fraction = 0, statsDx = 0, statsDy = 0;
            if (wCount > 0) {
                var area = Math.max(1, (x1 - x0 + 1) * (y1 - y0 + 1));
                fraction = wCount / area;
                statsDx = (iSumX[a11] - iSumX[a10] -
                    iSumX[a01] + iSumX[a00]) / wCount - px;
                statsDy = (iSumY[a11] - iSumY[a10] -
                    iSumY[a01] + iSumY[a00]) / wCount - py;
            }
            var cdx = statsDx - def.srcDx;
            var cdy = statsDy - def.srcDy;
            var fdiff = (fraction - def.srcFraction) * 24;
            var score = (cdx * cdx + cdy * cdy + fdiff * fdiff) *
                (template ? 0.2 : 1);
            if (template) {
                var diff = 0, weight = 0;
                var tr2 = template.r, tg2 = template.g;
                var tb2 = template.b, ta2 = template.a;
                for (var s = 0; s < template.count; s++) {
                    var tx = px + sdx[s];
                    var ty = py + sdy[s];
                    var tr = 0, tg = 0, tb = 0, ta = 0;
                    if (tx >= 0 && ty >= 0 && tx < fw && ty < fh) {
                        var ti = (ty * fw + tx) * 4;
                        tr = alpha[ti]; tg = alpha[ti + 1];
                        tb = alpha[ti + 2]; ta = alpha[ti + 3];
                    }
                    var sa = ta2[s];
                    var aWeight = Math.max(sa, ta) / 255;
                    var dr = (tr - tr2[s]) / 255;
                    var dg = (tg - tg2[s]) / 255;
                    var db = (tb - tb2[s]) / 255;
                    var da = (ta - sa) / 255;
                    // Robust cap: one occluding limb/feature does
                    // not outweigh the remaining template.
                    var point = Math.min(1,
                        (dr * dr + dg * dg + db * db) * aWeight +
                        da * da * 1.5);
                    var w = 0.35 + aWeight;
                    diff += point * w;
                    weight += w;
                }
                score += (diff / Math.max(1, weight)) * 1600;
            }
            var pdx = px - cx, pdy = py - cy;
            return score + (pdx * pdx + pdy * pdy) * 0.08;
        }
        var best = null, bestScore = 1e18;
        function search(centerX, centerY, radius, step) {
            for (var dy = -radius; dy <= radius; dy += step) {
                for (var dx = -radius; dx <= radius; dx += step) {
                    var px = centerX + dx, py = centerY + dy;
                    var score = candidateScore(px, py);
                    if (score < bestScore) {
                        bestScore = score;
                        best = { x: px, y: py };
                    }
                }
            }
        }
        search(cx, cy, hint ? 5 : 12, hint ? 1 : 2);
        if (best) search(best.x, best.y, 2, 1);
        if (best) {
            // Parabolic subpixel peak from cardinal neighbors.
            var left = candidateScore(best.x - 1, best.y);
            var right = candidateScore(best.x + 1, best.y);
            var up = candidateScore(best.x, best.y - 1);
            var down = candidateScore(best.x, best.y + 1);
            function subpixel(before, center, after) {
                var denom = before - 2 * center + after;
                if (!(denom > 0) || before >= 1e17 || after >= 1e17) {
                    return 0;
                }
                var offset = 0.5 * (before - after) / denom;
                return Math.max(-0.5, Math.min(0.5, offset));
            }
            result.x = best.x + subpixel(left, bestScore, right);
            result.y = best.y + subpixel(up, bestScore, down);
            return result;
        }
        var snapped = snapOpaque(alpha, fw, fh, result.x, result.y);
        if (!snapped) return null;
        result.x = snapped.x;
        result.y = snapped.y;
        return result;
    }

    function renderFrameMarks(sprite, frame, patches, source, data) {
        var fw = frame.width, fh = frame.height;
        var bmp = new Bitmap(fw, fh);
        var ctx = bmp._context;
        data = data || frameData(sprite, frame);
        var alpha = data.alpha;
        var bounds = data.bounds;
        var integral = data.integral;
        var centroid = data.centroid;
        var placed = [];
        if (!ctx) return { bitmap: bmp, bounds: bounds, placed: placed };
        // Track every mark, then use the median displacement as
        // body-motion consensus. A mark near a clipped/occluded
        // edge can match the wrong feature alone; outliers are
        // re-searched in a tight window around the consensus.
        var anchors = [];
        for (var a = 0; a < patches.length; a++) {
            anchors.push(trackAnchor(patches[a], source, alpha,
                integral, fw, fh, bounds, centroid));
        }
        var offsets = anchors.filter(function(anchor) {
            return !!anchor;
        }).map(function(anchor) {
            return { x: anchor.x - anchor.predX,
                y: anchor.y - anchor.predY };
        });
        if (offsets.length >= 3) {
            function median(values) {
                values.sort(function(u, v) { return u - v; });
                var mid = Math.floor(values.length / 2);
                return values.length % 2 ? values[mid]
                    : (values[mid - 1] + values[mid]) / 2;
            }
            var consensus = {
                x: median(offsets.map(function(o) { return o.x; })),
                y: median(offsets.map(function(o) { return o.y; }))
            };
            for (var o = 0; o < anchors.length; o++) {
                var current = anchors[o];
                if (!current) continue;
                var odx = current.x - current.predX - consensus.x;
                var ody = current.y - current.predY - consensus.y;
                if (odx * odx + ody * ody <= 12.25) continue;
                var retry = trackAnchor(patches[o], source, alpha,
                    integral, fw, fh, bounds, centroid, consensus);
                if (!retry) continue;
                var rdx = retry.x - retry.predX - consensus.x;
                var rdy = retry.y - retry.predY - consensus.y;
                if (rdx * rdx + rdy * rdy < odx * odx + ody * ody) {
                    anchors[o] = retry;
                }
            }
        }
        for (var i = 0; i < patches.length; i++) {
            var def = patches[i];
            var anchor = anchors[i];
            if (!anchor) continue;
            var p = { x: anchor.x, y: anchor.y, r: def.r,
                rx: anchor.rx, ry: anchor.ry };
            placed.push(p);
            var pool = poolCanvas();
            if (pool) {
                // Authored pool sprite, drawn from the sheet cell.
                var cell = CONFIG.scorchPoolCell;
                var sx = (def.poolIndex % CONFIG.scorchPoolCols) * cell;
                var sy = Math.floor(def.poolIndex /
                    CONFIG.scorchPoolCols) * cell;
                var mw = p.rx * 2.8;
                var mh = p.ry * 2.8;
                ctx.save();
                ctx.translate(p.x, p.y);
                ctx.rotate(def.poolRot);
                if (def.poolFlip) ctx.scale(-1, 1);
                try {
                    ctx.drawImage(pool, sx, sy, cell, cell,
                        -mw / 2, -mh / 2, mw, mh);
                } catch (e) { /* clipped fallback below stays */ }
                ctx.restore();
                continue;
            }
            ctx.beginPath();
            for (var k = 0; k <= def.spikes * 2; k++) {
                var ang = def.rot + (k / (def.spikes * 2)) * Math.PI * 2;
                var px = p.x + Math.cos(ang) * p.rx * def.radii[k];
                var py = p.y + Math.sin(ang) * p.ry * def.radii[k] * 0.88;
                if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
            }
            ctx.closePath();
            // Filled center: ash-gray chalk base, no hole.
            ctx.fillStyle = 'rgba(' + CONFIG.ashColor + ',0.72)';
            ctx.fill();
            // Scratch streaks clipped inside the mark.
            ctx.save();
            ctx.clip();
            var sdx = Math.cos(def.scratchAng);
            var sdy = Math.sin(def.scratchAng) * 0.88;
            var snx = -Math.sin(def.scratchAng);
            var sny = Math.cos(def.scratchAng) * 0.88;
            ctx.lineCap = 'round';
            for (var a = 0; a < def.scratches.length; a++) {
                var sc = def.scratches[a];
                ctx.strokeStyle = sc.dark
                    ? 'rgba(' + CONFIG.scorchColor + ',' + sc.alpha + ')'
                    : 'rgba(244,244,244,' + (sc.alpha * 0.75) + ')';
                ctx.lineWidth = sc.width;
                ctx.beginPath();
                var steps = 3;
                for (var st = 0; st <= steps; st++) {
                    var t = sc.start + (sc.end - sc.start) * (st / steps);
                    var wob = Math.sin(st * 1.7 + a) * sc.wobble;
                    var sx = p.x + (sdx * t + snx * (sc.off + wob)) * p.rx;
                    var sy = p.y + (sdy * t + sny * (sc.off + wob)) * p.ry;
                    if (st === 0) ctx.moveTo(sx, sy);
                    else ctx.lineTo(sx, sy);
                }
                ctx.stroke();
            }
            ctx.restore();
            ctx.strokeStyle = 'rgba(' + CONFIG.scorchColor + ',0.85)';
            ctx.lineWidth = 1.5;
            ctx.lineJoin = 'miter';
            ctx.beginPath();
            for (var k2 = 0; k2 <= def.spikes * 2; k2++) {
                var ang2 = def.rot + (k2 / (def.spikes * 2)) * Math.PI * 2;
                var px2 = p.x + Math.cos(ang2) * p.rx * def.radii[k2];
                var py2 = p.y + Math.sin(ang2) * p.ry *
                    def.radii[k2] * 0.88;
                if (k2 === 0) ctx.moveTo(px2, py2);
                else ctx.lineTo(px2, py2);
            }
            ctx.closePath();
            ctx.stroke();
            ctx.fillStyle = 'rgba(' + CONFIG.ashColor + ',0.95)';
            for (var f = 0; f < def.flecks.length; f++) {
                var fleck = def.flecks[f];
                var fx = Math.round(p.x + Math.cos(fleck.ang) *
                    p.rx * fleck.dist);
                var fy = Math.round(p.y + Math.sin(fleck.ang) *
                    p.ry * fleck.dist * 0.88);
                ctx.fillRect(fx, fy, fleck.size, fleck.size);
            }
        }
        var src = sprite && sprite.bitmap;
        if (alpha && src && src._canvas) {
            ctx.globalCompositeOperation = 'destination-in';
            try {
                ctx.drawImage(src._canvas,
                    Math.floor(frame.x), Math.floor(frame.y), fw, fh,
                    0, 0, fw, fh);
            } catch (e) { /* unclipped fallback stays minor */ }
            ctx.globalCompositeOperation = 'source-over';
        }
        if (bmp._setDirty) bmp._setDirty();
        return { bitmap: bmp, bounds: bounds, placed: placed };
    }

    // ---- Residue record lifecycle ----
    function records(scene) {
        if (!scene._elementResidues) scene._elementResidues = [];
        return scene._elementResidues;
    }

    function findRecord(scene, battler) {
        var list = records(scene);
        for (var i = 0; i < list.length; i++) {
            if (list[i].battler === battler) return list[i];
        }
        return null;
    }

    function destroyRecord(scene, record) {
        var list = records(scene);
        var idx = list.indexOf(record);
        if (idx >= 0) list.splice(idx, 1);
        if (record.container && record.container.parent) {
            record.container.parent.removeChild(record.container);
        }
        record.container = null;
        record.scorch = null;
        record.sprite = null;
        record.frameCache = {};
        record.frameCacheOrder = [];
        record.smoke = [];
    }

    function clearResidue(scene, battler) {
        var record = scene && battler ? findRecord(scene, battler) : null;
        if (record) destroyRecord(scene, record);
        return !!record;
    }

    function applyResidue(scene, battler, element) {
        if (!scene || !battler || !ELEMENTS[element]) return null;
        if (isDead(battler)) { clearResidue(scene, battler); return null; }

        var existing = findRecord(scene, battler);
        if (existing && existing.element !== element) {
            // Different element overwrites; never stacks.
            destroyRecord(scene, existing);
            existing = null;
        }
        if (element !== 'fire') {
            // Water/earth visuals not implemented yet: the overwrite
            // above is their whole effect for now.
            return null;
        }
        if (existing) {
            // Same element refreshes only.
            existing.remaining = CONFIG.fullFrames + CONFIG.fadeFrames;
            existing.accelerated = false;
            existing.noSpawn = false;
            existing.expired = false;
            existing.age = Math.max(existing.age, CONFIG.fadeInFrames);
            return existing;
        }

        var sprite = spriteFor(scene, battler);
        if (!sprite || typeof Sprite === 'undefined') return null;
        var frame = currentFrame(sprite);
        // One shared frame analysis feeds both patch definition
        // and the first render (formerly analyzed twice).
        var data = frameData(sprite, frame);
        var defined = definePatches(sprite, frame, data);
        var patches = defined.patches;
        var rendered = renderFrameMarks(sprite, frame, patches,
            defined.source, data);
        var anchorX = sprite.anchor ? sprite.anchor.x : 0.5;
        var anchorY = sprite.anchor ? sprite.anchor.y : 1;

        var container = new Sprite();
        container.x = -anchorX * frame.width;
        container.y = -anchorY * frame.height;

        var scorch = new Sprite(rendered.bitmap);
        scorch.opacity = 0;
        container.addChild(scorch);

        var smoke = [];
        for (var i = 0; i < CONFIG.smokePoolSize; i++) {
            var wisp = new Sprite(smokeBitmap());
            wisp.anchor.set(0.5, 0.5);
            wisp.tint = CONFIG.smokeTint;
            wisp.opacity = 0;
            wisp.visible = false;
            container.addChild(wisp);
            smoke.push({ sprite: wisp, age: 0, life: 0, x: 0, y: 0,
                drift: 0 });
        }
        sprite.addChild(container);

        var frameCache = {};
        frameCache[frameKey(sprite, frame)] = rendered;
        var record = {
            battler: battler,
            element: element,
            sprite: sprite,
            container: container,
            scorch: scorch,
            smoke: smoke,
            patches: patches,
            source: defined.source,
            placed: rendered.placed,
            bounds: rendered.bounds,
            frameCache: frameCache,
            frameCacheOrder: [frameKey(sprite, frame)],
            lastFrameKey: frameKey(sprite, frame),
            remaining: CONFIG.fullFrames + CONFIG.fadeFrames,
            accelerated: false,
            noSpawn: false,
            expired: false,
            poolDrawn: _poolReady,
            age: 0,
            spawnTimer: 0
        };
        records(scene).push(record);
        return record;
    }

    function strengthOf(record) {
        // Full visibility through the hold phase; smoothstep
        // fade across the final fadeFrames only.
        if (record.remaining > CONFIG.fadeFrames) return 1;
        var t = Math.max(0, Math.min(1,
            record.remaining / CONFIG.fadeFrames));
        return t * t * (3 - 2 * t);
    }

    // Burnt battler turn start: jump straight to the 1 second
    // fade-out. Marks cap at fadeFrames remaining, every live
    // puff jumps to its fade phase, and no new puffs spawn.
    function accelerateForTurn(scene, battler) {
        var record = scene && battler ? findRecord(scene, battler) : null;
        if (!record) return false;
        if (record.remaining > CONFIG.fadeFrames) {
            record.remaining = CONFIG.fadeFrames;
        }
        record.accelerated = true;
        record.noSpawn = true;
        record.age = Math.max(record.age, CONFIG.fadeInFrames);
        for (var i = 0; i < record.smoke.length; i++) {
            var w = record.smoke[i];
            if (w.life > 0 && w.age < CONFIG.smokeVisibleFrames) {
                w.age = CONFIG.smokeVisibleFrames;
            }
        }
        return true;
    }

    // Swap to the cached mark bitmap for the battler's current
    // animation frame; render+cache on first sight of a frame.
    // Cache is bounded LRU (idle/graze/hit/crit = 32 frames
    // typical): hits refresh recency, so hot animation frames
    // are never evicted by a burst of one-off frames (the old
    // FIFO order evicted them and forced re-renders).
    function syncFrameMarks(record) {
        var sprite = record.sprite;
        if (!sprite) return;
        var frame = currentFrame(sprite);
        var key = frameKey(sprite, frame);
        if (key === record.lastFrameKey) return;
        record.lastFrameKey = key;
        var rendered = record.frameCache[key];
        if (rendered) {
            touchLru(record.frameCacheOrder, key);
        } else {
            rendered = renderFrameMarks(sprite, frame, record.patches,
                record.source);
            record.frameCache[key] = rendered;
            record.frameCacheOrder.push(key);
            while (record.frameCacheOrder.length >
                    CONFIG.frameCacheLimit) {
                delete record.frameCache[record.frameCacheOrder.shift()];
            }
        }
        record.scorch.bitmap = rendered.bitmap;
        record.bounds = rendered.bounds;
        record.placed = rendered.placed;
        var anchorX = sprite.anchor ? sprite.anchor.x : 0.5;
        var anchorY = sprite.anchor ? sprite.anchor.y : 1;
        record.container.x = -anchorX * frame.width;
        record.container.y = -anchorY * frame.height;
    }

    function updateRecord(scene, record) {
        var battler = record.battler;
        if (isDead(battler) || !record.container ||
                !record.container.parent) {
            destroyRecord(scene, record);
            return;
        }
        record.age++;
        if (!record.expired) {
            record.remaining -= 1;
            if (record.remaining <= 0) {
                // Marks done; record lives on until puffs finish
                // their own 4s visible + 1s fade.
                record.expired = true;
                record.noSpawn = true;
                record.scorch.opacity = 0;
            }
        }
        if (!record.expired) {
            if (_poolReady && !record.poolDrawn) {
                // Sheet arrived after a procedural-fallback render:
                // drop cached frames so marks redraw from the pool.
                record.poolDrawn = true;
                record.frameCache = {};
                record.frameCacheOrder = [];
                record.lastFrameKey = null;
            }
            syncFrameMarks(record);
        }
        // Expired: marks are invisible (opacity 0) and no new
        // smoke spawns, so frame sync/render is skipped entirely
        // while puffs finish. A same-element refresh clears
        // expired and the next update re-syncs to the live frame
        // (pool redraw invalidation included).
        var strength = record.expired ? 0 : strengthOf(record);
        var fadeIn = Math.min(1, record.age / CONFIG.fadeInFrames);
        if (!record.expired) {
            record.scorch.opacity = Math.round(
                CONFIG.scorchPeakOpacity * strength * fadeIn);
        }

        // Smoke puffs: pooled, spawn only during the marks'
        // full-visibility phase; each puff then runs its own
        // 4s visible + 1s fade regardless of mark decay.
        record.spawnTimer--;
        if (record.spawnTimer <= 0 && !record.noSpawn &&
                record.remaining > CONFIG.fadeFrames) {
            record.spawnTimer = CONFIG.smokeSpawnInterval;
            for (var i = 0; i < record.smoke.length; i++) {
                var w = record.smoke[i];
                if (w.life > 0) continue;
                var placed = record.placed.length ? record.placed :
                    [{ x: record.bounds.left, y: record.bounds.top, r: 8 }];
                var p = placed[
                    Math.floor(Math.random() * placed.length)];
                var b = record.bounds;
                var side = p.x < (b.left + b.right) / 2 ? -1 : 1;
                // Smoke lives outside the visible silhouette: spawn
                // beyond the nearest side bound and drift outward.
                w.x = side < 0 ? b.left - 7 : b.right + 7;
                w.y = p.y - p.r * 0.3;
                w.drift = side * (0.12 + Math.random() * 0.12);
                w.age = 0;
                w.life = CONFIG.smokeVisibleFrames +
                    CONFIG.smokeFadeFrames;
                w.sprite.visible = true;
                break;
            }
        }
        for (var j = 0; j < record.smoke.length; j++) {
            var wisp = record.smoke[j];
            if (wisp.life <= 0) continue;
            wisp.age++;
            if (wisp.age >= wisp.life) {
                wisp.life = 0;
                wisp.sprite.visible = false;
                wisp.sprite.opacity = 0;
                continue;
            }
            var t = wisp.age / wisp.life;
            var ease = 1 - Math.pow(1 - t, 2);
            // Visible phase holds peak opacity (after a short
            // fade-in); fade phase smoothsteps to zero.
            var envelope;
            if (wisp.age <= CONFIG.smokeVisibleFrames) {
                envelope = Math.min(1, wisp.age / CONFIG.fadeInFrames);
            } else {
                var ft = 1 - (wisp.age - CONFIG.smokeVisibleFrames) /
                    CONFIG.smokeFadeFrames;
                ft = Math.max(0, Math.min(1, ft));
                envelope = ft * ft * (3 - 2 * ft);
            }
            wisp.sprite.x = wisp.x + wisp.drift * wisp.age +
                Math.sin(wisp.age * 0.11 + j) * 2.2;
            wisp.sprite.y = wisp.y - CONFIG.smokeRisePixels * ease;
            var scale = CONFIG.smokeStartScale +
                (CONFIG.smokeEndScale - CONFIG.smokeStartScale) * ease;
            wisp.sprite.scale.x = scale;
            wisp.sprite.scale.y = scale;
            wisp.sprite.opacity = Math.round(
                CONFIG.smokePeakOpacity * envelope);
        }
        if (record.expired) {
            var live = false;
            for (var k = 0; k < record.smoke.length; k++) {
                if (record.smoke[k].life > 0) { live = true; break; }
            }
            if (!live) destroyRecord(scene, record);
        }
    }

    function updateResidues(scene) {
        var list = records(scene);
        for (var i = list.length - 1; i >= 0; i--) {
            updateRecord(scene, list[i]);
        }
    }

    // ---- Scene hooks ----
    if (typeof Scene_Battle !== 'undefined') {
        var _BER_applyDamage = Scene_Battle.prototype.applyDamage;
        Scene_Battle.prototype.applyDamage = function(
                attacker, target, damage, style, hitIndex, totalHits,
                action, hitElement) {
            _BER_applyDamage.call(this, attacker, target, damage, style,
                hitIndex, totalHits, action, hitElement);
            if (!target || !(damage > 0)) return;
            var act = action || this._pendingAction;
            var type = damageTypeOf(act);
            if (type !== 1 && type !== 5) return; // HP damage only
            if (isDead(target)) {
                clearResidue(this, target);
                return;
            }
            // Multi-element skills are ignored: no apply, refresh,
            // overwrite, or clear from any of their hits.
            if (actionHasMultipleElements(act)) return;
            var element = hitElementOf(act, hitElement);
            if (ELEMENTS[element]) {
                applyResidue(this, target, element);
            }
        };

        var _BER_turnStart = Scene_Battle.prototype._runTurnStartNegativeStatus;
        if (typeof _BER_turnStart === 'function') {
            Scene_Battle.prototype._runTurnStartNegativeStatus = function(step) {
                var battler = (step && step.battler) || this._currentBattler;
                if (battler) accelerateForTurn(this, battler);
                _BER_turnStart.call(this, step);
            };
        }

        var _BER_update = Scene_Battle.prototype.update;
        Scene_Battle.prototype.update = function() {
            _BER_update.call(this);
            updateResidues(this);
        };

        var _BER_terminate = Scene_Battle.prototype.terminate;
        if (typeof _BER_terminate === 'function') {
            Scene_Battle.prototype.terminate = function() {
                var list = records(this).slice();
                for (var i = 0; i < list.length; i++) {
                    destroyRecord(this, list[i]);
                }
                _BER_terminate.call(this);
            };
        }
    }

    poolBitmap(); // preload sheet so first residue draws from it

    window.BattleElementResidue = {
        CONFIG: CONFIG,
        apply: applyResidue,
        clear: clearResidue,
        isMultiElement: actionHasMultipleElements,
        update: updateResidues,
        accelerate: accelerateForTurn,
        state: function(scene, battler) {
            var record = scene && battler
                ? findRecord(scene, battler) : null;
            if (!record) return null;
            return {
                element: record.element,
                remaining: record.remaining,
                strength: strengthOf(record),
                patches: record.patches.length,
                placed: record.placed.map(function(p) {
                    return { x: p.x, y: p.y, rx: p.rx, ry: p.ry };
                }),
                cachedFrames: record.frameCacheOrder.length,
                frameKey: record.lastFrameKey,
                accelerated: !!record.accelerated,
                expired: !!record.expired,
                poolDrawn: !!record.poolDrawn,
                poolIndices: record.patches.map(function(p) {
                    return p.poolIndex;
                }),
                smokeAges: record.smoke.filter(function(w) {
                    return w.life > 0;
                }).map(function(w) { return w.age; }),
                smokeActive: record.smoke.filter(function(w) {
                    return w.life > 0;
                }).length
            };
        }
    };
})();
