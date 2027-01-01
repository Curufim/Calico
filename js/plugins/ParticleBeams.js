/*:
 * @plugindesc v1.5.0 Magic beams, battler anchors ($anchor), bright green anchor crosshairs, and $beamFile scripts.
 * @author
 *
 * @param Beam Scripts Folder
 * @desc Folder path relative to project root for external beam scripts.
 * @default js/beams/
 *
 * @param Show Anchor Crosshairs
 * @type boolean
 * @on Show
 * @off Hide
 * @desc Draw bright green (#1be461) crosshairs on battler anchor points in Scene_Battle for tuning.
 * @default false
 *
 * @param Default Count
 * @desc Default number of particles spaced along a beam/ribbon path.
 * @default 24
 *
 * @param Default Life
 * @desc Default particle lifetime in frames for beam segments.
 * @default 22
 *
 * @param Default Wave Amp
 * @desc Default perpendicular wave amplitude in pixels (0 for straight beam).
 * @default 6
 *
 * @param Default Wave Freq
 * @desc Default wave oscillation frequency along/over time.
 * @default 0.3
 *
 * @help
 * ParticleBeams.js (v1.4.2)
 * =========================
 * Phase 2 module: supports cross-platform registered scripts, async script
 * preloading for Android/WebViews, external .js files in js/beams/ via
 * $beamFile:name, inline $beam:... note tags, and named battler anchors.
 *
 * Battler Anchor Note Tags (Actor, Enemy, Class, Weapon, or State):
 *   $anchor:hand=18,-38
 *   $anchor:chest=0,-32
 *   $anchor:head=0,-64
 *   $anchor:feet=0,0
 *
 *   Normalized / sprite-relative ratios (% or r: prefix):
 *   $anchor:hand=25%,-55%
 *   $anchor:chest=0,-45%
 *   $anchor:head=0,-90%
 *   $anchor:feet=0,0%
 *
 *   If no $anchor tag is present, defaults to `chest`.
 *   Forward X automatically mirrors when a battler faces left.
 *
 * Beam Tag Anchor Selection:
 *   $beam:image=spark,origin=hand,target=chest,...
 *
 * Inside js/beams/<name>.js:
 *   ctx.anchors.hand / ctx.anchors.chest / ctx.anchors.head / ctx.anchors.feet
 *   ctx.getAnchor('hand', true), ctx.getAnchor('chest', false)
 *
 * Public API (window.ParticleBeams):
 *   parseBeamNote(noteText)
 *   getBeamSpecForAction(action, attacker)
 *   fireBeam(startPt, endPt, specOrOpts, timeTick)
 *   startBeamEmitter(startProvider, endProvider, specOrOpts)
 *   stopBeamEmitter(handle)
 *   registerScript(name, fnOrCode)
 *   preloadScript(name, callback)
 *   preloadScripts(names, callback)
 *   clearScriptCache()
 *   getBattlerAnchor(battler, scene, anchorName, isOrigin)
 *   getBattlerAnchors(battler, scene)
 *   setShowAnchors(enabled)
 *   getBeamStats()
 *   captureAmbientBeamEmitters()
 *
 * Ambient persistence (M17/M24): long-lived ambient/low beam
 * emitters (duration>0), or spec.persistAmbient===true, persist
 * in a versioned bounded save envelope and across scene push/pop
 * with remaining delay/duration; persistAmbient===false opts out.
 * Serializable providers only ('player', event id/object, fixed
 * point); function/battler providers are not persisted.
 *
 * Demand budgets (bounded visual degradation only): at most 24
 * concurrent beam emitters, 288 segment spawns per frame, and an
 * estimated 384 alive beam segments. Over-budget due emitters
 * share the frame/stock budgets by priority (critical > high >
 * normal > low > ambient/residue; $beam:...,priority=high), keep
 * a two-segment skeleton when the budget allows, and may stretch
 * their refire interval up to 4x before segment count is cut
 * further. A higher-priority emitter admitted at the cap evicts
 * the oldest lowest-priority emitter; otherwise it is rejected
 * inactive. Segment life/timing are otherwise unchanged.
 */
(function() {
    'use strict';

    var params = PluginManager.parameters('ParticleBeams');
    var BEAM_SCRIPTS_FOLDER = String(params['Beam Scripts Folder'] || 'js/beams/')
        .replace(/\\/g, '/')
        .replace(/^\/+/, '')
        .replace(/\/?$/, '/');
    var SHOW_ANCHOR_CROSSHAIRS = parseBool(params['Show Anchor Crosshairs'], false);
    var DEFAULT_COUNT     = Math.max(2, Math.min(120,
        Math.round(Number(params['Default Count']) || 24)));
    var DEFAULT_LIFE      = Math.max(1, isFinite(Number(params['Default Life'])) && params['Default Life'] !== '' && params['Default Life'] != null ? Number(params['Default Life']) : 22);
    var DEFAULT_WAVE_AMP  = isFinite(Number(params['Default Wave Amp'])) && params['Default Wave Amp'] !== '' && params['Default Wave Amp'] != null ? Number(params['Default Wave Amp']) : 6;
    var DEFAULT_WAVE_FREQ = isFinite(Number(params['Default Wave Freq'])) && params['Default Wave Freq'] !== '' && params['Default Wave Freq'] != null ? Number(params['Default Wave Freq']) : 0.3;

    var ANCHOR_NAMES = ['hand', 'chest', 'head', 'feet'];
    var MAX_BEAM_EMITTERS = 24;
    var MAX_BEAM_SEGMENTS_PER_FRAME = 288;
    var MAX_BEAM_ALIVE_SEGMENTS = 384;
    var BEAM_SCRIPT_CACHE_MAX = 64;
    var BEAM_WARNED_MAX = 256;
    var _activeBeamEmitters = [];
    var _beamEmitterSeq = 0;
    var _beamUpdateSeq = 0;
    var _beamClockFrame = null;
    var _beamFallbackFrame = 0;
    var _beamSegmentsThisFrame = 0;
    var _beamAliveSegments = 0;
    var _beamAliveDirectSegments = 0;
    var _beamAliveEmitterSegments = 0;
    var _beamExpiryDirect = [];
    var _beamExpiryEmitter = [];
    for (var _bei = 0; _bei < 1024; _bei++) {
        _beamExpiryDirect.push(0);
        _beamExpiryEmitter.push(0);
    }
    var _beamDueScratch = [];
    var _beamOrderScratch = [];
    var _beamSpawnScratch = {};
    var _registeredScripts = Object.create(null);
    var _scriptCache = Object.create(null);
    var _scriptCacheCount = 0;
    var _scriptCacheSeq = 0;
    var _loadingCallbacks = Object.create(null);
    var _beamLoadWarned = Object.create(null);
    var _beamLoadWarnedCount = 0;
    var _beamWarnedKeys = Object.create(null);
    var _beamWarnedKeyCount = 0;
    var _anchorOverlay = null;
    var _anchorOverlayParent = null;

    function parseBool(val, fallback) {
        if (val === undefined || val === null || val === '') return !!fallback;
        var s = String(val).toLowerCase().trim();
        if (s === 'true' || s === '1' || s === 'yes' || s === 'on') return true;
        if (s === 'false' || s === '0' || s === 'no' || s === 'off') return false;
        return !!fallback;
    }

    function parseNum(val, fallback) {
        if (val === undefined || val === null || String(val).trim() === '') return fallback;
        var n = Number(val);
        return isNaN(n) ? fallback : n;
    }

    function beamWarnOnce(map, countName, key) {
        if (map[key]) return false;
        if (countName === 'load') {
            if (_beamLoadWarnedCount >= BEAM_WARNED_MAX) {
                _beamLoadWarned = Object.create(null);
                _beamLoadWarnedCount = 0;
                map = _beamLoadWarned;
            }
            _beamLoadWarnedCount++;
        } else {
            if (_beamWarnedKeyCount >= BEAM_WARNED_MAX) {
                _beamWarnedKeys = Object.create(null);
                _beamWarnedKeyCount = 0;
                map = _beamWarnedKeys;
            }
            _beamWarnedKeyCount++;
        }
        map[key] = true;
        return true;
    }

    function normalizeScriptKey(scriptName) {
        if (!scriptName) return '';
        var clean = String(scriptName).trim().replace(/\\/g, '/').replace(/^\/+/, '');
        clean = clean.replace(/\.\.(\/|\\|$)/g, '');
        if (!clean) return '';
        return clean.replace(/\.js$/i, '');
    }

    function getRelativeScriptUrl(scriptName) {
        var key = normalizeScriptKey(scriptName);
        if (!key) return null;
        return BEAM_SCRIPTS_FOLDER + key + '.js';
    }

    // ================================================================
    // Registered Scripts & Project Root Resolution (No Hardcoded Paths)
    // ================================================================
    function compileCodeToRunner(code, label) {
        try {
            var fn = new Function(
                'ctx',
                'attacker',
                'target',
                'targets',
                'scene',
                'startPt',
                'endPt',
                'spec',
                code
            );
            return function(ctx) {
                fn(
                    ctx,
                    ctx.attacker,
                    ctx.target,
                    ctx.targets,
                    ctx.scene,
                    ctx.startPt,
                    ctx.endPt,
                    ctx.spec
                );
            };
        } catch (compileErr) {
            console.error('[ParticleBeams] Syntax error in beam script "' + label + '":', compileErr);
            return null;
        }
    }

    function registerScript(name, fnOrCode) {
        var key = normalizeScriptKey(name);
        if (!key || !fnOrCode) return false;

        if (typeof fnOrCode === 'function') {
            _registeredScripts[key] = function(ctx) {
                fnOrCode(
                    ctx,
                    ctx.attacker,
                    ctx.target,
                    ctx.targets,
                    ctx.scene,
                    ctx.startPt,
                    ctx.endPt,
                    ctx.spec
                );
            };
            return true;
        }

        if (typeof fnOrCode === 'string') {
            var compiled = compileCodeToRunner(fnOrCode, key);
            if (compiled) {
                _registeredScripts[key] = compiled;
                return true;
            }
        }
        return false;
    }

    function hasProjectMarkers(dirPath, fs, path) {
        if (!dirPath) return false;
        try {
            return fs.existsSync(path.join(dirPath, 'Game.rpgproject')) ||
                fs.existsSync(path.join(dirPath, 'js', 'plugins', 'ParticleBeams.js'));
        } catch (e) {
            return false;
        }
    }

    function walkUpForProject(startPath, fs, path) {
        if (!startPath) return null;
        var cur = path.resolve(startPath);
        try {
            if (fs.existsSync(cur) && fs.statSync(cur).isFile()) {
                cur = path.dirname(cur);
            }
        } catch (e) {}

        for (var i = 0; i < 6; i++) {
            if (hasProjectMarkers(cur, fs, path)) {
                return cur;
            }
            var parent = path.dirname(cur);
            if (!parent || parent === cur) break;
            cur = parent;
        }
        return null;
    }

    function getProjectRootPath() {
        if (typeof require === 'function') {
            var path = require('path');
            var fs = require('fs');

            if (typeof window !== 'undefined' && window.location && window.location.pathname) {
                var locPath = decodeURIComponent(window.location.pathname);
                if (/^\/[A-Za-z]:/.test(locPath)) {
                    locPath = locPath.slice(1);
                }
                var fromLoc = walkUpForProject(locPath, fs, path);
                if (fromLoc) return fromLoc;
            }

            if (typeof nw !== 'undefined' && nw.App) {
                if (Array.isArray(nw.App.argv)) {
                    for (var i = 0; i < nw.App.argv.length; i++) {
                        var fromArg = walkUpForProject(nw.App.argv[i], fs, path);
                        if (fromArg) return fromArg;
                    }
                }
                var fromStart = walkUpForProject(nw.App.startPath, fs, path);
                if (fromStart) return fromStart;
            }

            if (typeof process !== 'undefined' && typeof process.cwd === 'function') {
                var fromCwd = walkUpForProject(process.cwd(), fs, path);
                if (fromCwd) return fromCwd;
            }
        }
        return '.';
    }

    function resolveBeamScriptPath(scriptName) {
        var relPath = getRelativeScriptUrl(scriptName);
        if (!relPath) return null;
        if (typeof require === 'function') {
            var path = require('path');
            return path.join(getProjectRootPath(), relPath);
        }
        return relPath;
    }

    function scriptCacheGet(key) {
        var entry = _scriptCache[key];
        if (!entry) return null;
        entry.last = ++_scriptCacheSeq;
        return entry.runner;
    }

    function cacheCompiledScript(key, code) {
        if (!key || !code) return null;
        var runner = compileCodeToRunner(code, key);
        if (runner) {
            if (!_scriptCache[key]) {
                if (_scriptCacheCount >= BEAM_SCRIPT_CACHE_MAX) {
                    var lruKey = null;
                    var lruLast = Infinity;
                    for (var oldKey in _scriptCache) {
                        if (_scriptCache[oldKey].last < lruLast) {
                            lruLast = _scriptCache[oldKey].last;
                            lruKey = oldKey;
                        }
                    }
                    if (lruKey != null) {
                        delete _scriptCache[lruKey];
                        _scriptCacheCount--;
                    }
                }
                _scriptCacheCount++;
            }
            _scriptCache[key] = {
                runner: runner, last: ++_scriptCacheSeq
            };
        }
        return runner;
    }

    function preloadScript(scriptName, callback) {
        var key = normalizeScriptKey(scriptName);
        if (!key) {
            if (typeof callback === 'function') callback(false);
            return;
        }
        if (_registeredScripts[key] || scriptCacheGet(key)) {
            if (typeof callback === 'function') callback(true);
            return;
        }

        if (_loadingCallbacks[key]) {
            if (typeof callback === 'function') _loadingCallbacks[key].push(callback);
            return;
        }
        _loadingCallbacks[key] = typeof callback === 'function' ? [callback] : [];

        function finish(ok) {
            var list = _loadingCallbacks[key] || [];
            delete _loadingCallbacks[key];
            for (var i = 0; i < list.length; i++) {
                // m13: one throwing callback must not stop the rest.
                try {
                    list[i](ok);
                } catch (cbErr) {
                    console.warn('[ParticleBeams] Preload callback error for "' +
                        key + '":', cbErr);
                }
            }
        }

        if (typeof require === 'function') {
            var fullPath = resolveBeamScriptPath(key);
            try {
                var fs = require('fs');
                if (fullPath && fs.existsSync(fullPath)) {
                    var code = fs.readFileSync(fullPath, 'utf8');
                    finish(!!cacheCompiledScript(key, code));
                    return;
                }
            } catch (fsErr) {
                console.warn('[ParticleBeams] Preload fs error for "' + key + '":', fsErr);
            }
        }

        var url = getRelativeScriptUrl(key);
        if (typeof fetch === 'function') {
            fetch(url)
                .then(function(res) {
                    if (!res || !res.ok) throw new Error('HTTP ' + (res ? res.status : 0));
                    return res.text();
                })
                .then(function(txt) {
                    finish(!!cacheCompiledScript(key, txt));
                })
                .catch(function(err) {
                    console.warn('[ParticleBeams] Async preload failed for "' + url + '":', err);
                    finish(false);
                });
            return;
        }

        if (typeof XMLHttpRequest !== 'undefined') {
            try {
                var xhr = new XMLHttpRequest();
                xhr.open('GET', url, true);
                xhr.onreadystatechange = function() {
                    if (xhr.readyState === 4) {
                        if ((xhr.status === 200 || xhr.status === 0) && xhr.responseText) {
                            finish(!!cacheCompiledScript(key, xhr.responseText));
                        } else {
                            finish(false);
                        }
                    }
                };
                xhr.send();
                return;
            } catch (xhrErr) {
                console.warn('[ParticleBeams] Async XHR failed for "' + url + '":', xhrErr);
            }
        }

        finish(false);
    }

    function preloadScripts(scriptNames, callback) {
        if (!Array.isArray(scriptNames) || scriptNames.length === 0) {
            if (typeof callback === 'function') callback(true);
            return;
        }
        var remaining = scriptNames.length;
        var allOk = true;
        for (var i = 0; i < scriptNames.length; i++) {
            try {
                preloadScript(scriptNames[i], function(ok) {
                    if (!ok) allOk = false;
                    remaining--;
                    if (remaining <= 0 && typeof callback === 'function') {
                        try { callback(allOk); } catch (cbErr) {
                            console.warn('[ParticleBeams] preloadScripts callback error:', cbErr);
                        }
                    }
                });
            } catch (loadErr) {
                console.warn('[ParticleBeams] Preload failed for "' +
                    scriptNames[i] + '":', loadErr);
                allOk = false;
                remaining--;
                if (remaining <= 0 && typeof callback === 'function') {
                    try { callback(allOk); } catch (cbErr2) {}
                }
            }
        }
    }

    function getOrLoadScriptRunner(scriptName) {
        var key = normalizeScriptKey(scriptName);
        if (!key) return null;

        if (_registeredScripts[key]) return _registeredScripts[key];
        var cachedRunner = scriptCacheGet(key);
        if (cachedRunner) return cachedRunner;

        var code = null;
        if (typeof require === 'function') {
            var fullPath = resolveBeamScriptPath(key);
            try {
                var fs = require('fs');
                if (fullPath && fs.existsSync(fullPath)) {
                    code = fs.readFileSync(fullPath, 'utf8');
                } else {
                    console.warn('[ParticleBeams] Beam script not found:', fullPath);
                    return null;
                }
            } catch (err) {
                console.error('[ParticleBeams] Error reading beam script:', fullPath, err);
                return null;
            }
        } else {
            // m13: no synchronous XHR (blocks main thread; broken on
            // Android/WebView). Kick off async preload; this shot is
            // skipped and _beamFired is cleared by the caller so a
            // later hook/action can fire once loaded. Database
            // scripts are preloaded at battle create, so this is
            // only for un-preloaded ad-hoc names.
            if (beamWarnOnce(_beamLoadWarned, 'load', key)) {
                console.warn('[ParticleBeams] Beam script "' + key +
                    '" not preloaded; loading async, shot skipped.');
            }
            preloadScript(key);
            return null;
        }

        if (!code) return null;
        return cacheCompiledScript(key, code);
    }

    function clearScriptCache() {
        _scriptCache = Object.create(null);
        _scriptCacheCount = 0;
    }

    // ================================================================
    // Battler Anchors ($anchor:name=x,y or sprite-relative ratios)
    // ================================================================
    function parseAnchorCoordToken(rawToken) {
        if (rawToken == null) return null;
        var s = String(rawToken).trim();
        if (!s) return null;

        if (/%$/.test(s)) {
            var pct = Number(s.slice(0, -1).trim());
            if (isNaN(pct)) return null;
            return { isRatio: true, value: pct / 100 };
        }

        var ratioMatch = s.match(/^(?:r|ratio):(.+)$/i);
        if (ratioMatch) {
            var rv = Number(ratioMatch[1].trim());
            if (isNaN(rv)) return null;
            return { isRatio: true, value: rv };
        }

        var px = Number(s);
        if (isNaN(px)) return null;
        return { isRatio: false, value: px };
    }

    function parseAnchorDefinitionsFromNote(noteText, outMap) {
        if (!noteText || !outMap) return;
        var re = /\$anchor:\s*([a-zA-Z0-9_-]+)\s*=\s*([^\r\n]+)/gi;
        var m;
        while ((m = re.exec(String(noteText).replace(/\r\n/g, '\n'))) !== null) {
            var name = String(m[1]).toLowerCase().trim();
            var parts = String(m[2]).split(/[,;]/);
            if (!name || parts.length < 2) continue;
            var xDef = parseAnchorCoordToken(parts[0]);
            var yDef = parseAnchorCoordToken(parts[1]);
            if (xDef && yDef) {
                outMap[name] = { x: xDef, y: yDef };
            }
        }
    }

    // m18: custom battlers may lack/throw on stock API shapes.
    function safeBattlerCall(battler, method) {
        try {
            if (battler && typeof battler[method] === 'function') {
                return battler[method]();
            }
        } catch (e) {}
        return null;
    }

    function collectBattlerAnchorDefsUncached(battler) {
        var defs = Object.create(null);
        if (!battler) return defs;

        if (safeBattlerCall(battler, 'isActor')) {
            var actorObj = safeBattlerCall(battler, 'actor');
            if (actorObj && actorObj.note) parseAnchorDefinitionsFromNote(actorObj.note, defs);
            var classObj = safeBattlerCall(battler, 'currentClass');
            if (classObj && classObj.note) {
                parseAnchorDefinitionsFromNote(classObj.note, defs);
            }
            var weapons = safeBattlerCall(battler, 'weapons');
            if (Array.isArray(weapons)) {
                for (var w = 0; w < weapons.length; w++) {
                    if (weapons[w] && weapons[w].note) {
                        parseAnchorDefinitionsFromNote(weapons[w].note, defs);
                    }
                }
            }
        } else if (safeBattlerCall(battler, 'isEnemy')) {
            var enemyObj = safeBattlerCall(battler, 'enemy');
            if (enemyObj && enemyObj.note) parseAnchorDefinitionsFromNote(enemyObj.note, defs);
        }

        var states = safeBattlerCall(battler, 'states');
        if (Array.isArray(states)) {
            for (var s = 0; s < states.length; s++) {
                if (states[s] && states[s].note) {
                    parseAnchorDefinitionsFromNote(states[s].note, defs);
                }
            }
        }

        return defs;
    }

    // m1: anchor defs were re-parsed (regex over actor/class/weapon/
    // state notes) on every getBattlerAnchor call - per frame for
    // beam providers and crosshairs. Cache per battler, keyed by a
    // cheap identity signature of the note sources.
    var _anchorDefCache = [];
    var _anchorDefCacheSeq = 0;
    function anchorDefSignature(battler) {
        var parts = [];
        var actorObj = safeBattlerCall(battler, 'actor');
        if (actorObj) parts.push('a' + (actorObj.id || 0));
        var classObj = safeBattlerCall(battler, 'currentClass');
        if (classObj) parts.push('c' + (classObj.id || 0));
        var enemyObj = safeBattlerCall(battler, 'enemy');
        if (enemyObj) parts.push('e' + (enemyObj.id || 0));
        var weapons = safeBattlerCall(battler, 'weapons');
        if (Array.isArray(weapons)) {
            for (var w = 0; w < weapons.length; w++) {
                parts.push('w' + (weapons[w] ? (weapons[w].id || 0) : 0));
            }
        }
        var states = safeBattlerCall(battler, 'states');
        if (Array.isArray(states)) {
            for (var s = 0; s < states.length; s++) {
                parts.push('s' + (states[s] ? (states[s].id || 0) : 0));
            }
        }
        return parts.join(',');
    }
    function collectBattlerAnchorDefs(battler) {
        if (!battler) return Object.create(null);
        var sig = anchorDefSignature(battler);
        for (var i = 0; i < _anchorDefCache.length; i++) {
            var entry = _anchorDefCache[i];
            if (entry.battler === battler && entry.sig === sig) {
                entry.last = ++_anchorDefCacheSeq;
                return entry.defs;
            }
        }
        var defs = collectBattlerAnchorDefsUncached(battler);
        if (_anchorDefCache.length >= 32) {
            var lruIndex = 0;
            for (var li = 1; li < _anchorDefCache.length; li++) {
                if (_anchorDefCache[li].last <
                        _anchorDefCache[lruIndex].last) {
                    lruIndex = li;
                }
            }
            _anchorDefCache[lruIndex] = _anchorDefCache[
                _anchorDefCache.length - 1];
            _anchorDefCache.length--;
        }
        _anchorDefCache.push({ battler: battler, sig: sig, defs: defs,
            last: ++_anchorDefCacheSeq });
        return defs;
    }

    function getBattlerSpriteMetrics(battler, scene) {
        var w = (typeof Graphics !== 'undefined' && Graphics.width) ? Graphics.width : 960;
        var h = (typeof Graphics !== 'undefined' && Graphics.height) ? Graphics.height : 540;
        var isActor = !!safeBattlerCall(battler, 'isActor');

        var sc = scene || SceneManager._scene;
        var sp = (sc && typeof sc._spriteFor === 'function' && battler) ? sc._spriteFor(battler) : null;

        if (sp) {
            var baseX = typeof sp.x === 'number' ? sp.x : (sp._targetX != null ? sp._targetX : w * 0.5);
            var baseY = typeof sp.y === 'number' ? sp.y : (sp._targetY != null ? sp._targetY : h * 0.5);
            var cx = baseX + (sp._shakeOffsetX || 0) + (sp._dashOffsetX || 0);
            var cy = baseY + (sp._shakeOffsetY || 0) + (sp._dashOffsetY || 0);

            var spriteW = 48;
            var spriteH = 64;
            if (sp.bitmap && sp.bitmap.isReady() && sp.bitmap.width > 0 && sp.bitmap.height > 0) {
                if (typeof sp._computeFrameSize === 'function') {
                    var fs = sp._computeFrameSize();
                    if (fs && fs.fw > 0 && fs.fh > 0) {
                        spriteW = fs.fw * (sp.scale ? Math.abs(sp.scale.x) : 1);
                        spriteH = fs.fh * (sp.scale ? Math.abs(sp.scale.y) : 1);
                    }
                }
                if (spriteW === 48 && spriteH === 64) {
                    var isLegacy = !!(typeof sp._isLegacySheet === 'function' && sp._isLegacySheet());
                    var cols = isLegacy ? ((battler && battler.svCols && battler.svCols()) || 9) : 8;
                    var rows = (battler && battler.svRows && battler.svRows()) || (isLegacy ? 9 : Math.max(1, Math.round(sp.bitmap.height / (sp.bitmap.width / cols))));
                    spriteW = (sp.bitmap.width / cols) * (sp.scale ? Math.abs(sp.scale.x) : 1);
                    spriteH = (sp.bitmap.height / rows) * (sp.scale ? Math.abs(sp.scale.y) : 1);
                }
            }

            var forwardDir = isActor ? 1 : -1;
            if (sp.scale && sp.scale.x < 0) {
                forwardDir = -forwardDir;
            } else if (typeof battler.isFacingLeft === 'function') {
                forwardDir = battler.isFacingLeft() ? -1 : 1;
            }

            return {
                x: cx,
                y: cy,
                width: spriteW,
                height: spriteH,
                forwardDir: forwardDir
            };
        }

        return {
            x: battler ? (isActor ? w * 0.25 : w * 0.75) : w * 0.5,
            y: h * 0.5,
            width: 48,
            height: 64,
            forwardDir: isActor ? 1 : -1
        };
    }

    function getDefaultAnchorDef(anchorName) {
        switch (String(anchorName || 'chest').toLowerCase()) {
            case 'hand':
                return {
                    x: { isRatio: true, value: 0.28 },
                    y: { isRatio: true, value: -0.55 }
                };
            case 'head':
                return {
                    x: { isRatio: false, value: 0 },
                    y: { isRatio: true, value: -0.92 }
                };
            case 'feet':
                return {
                    x: { isRatio: false, value: 0 },
                    y: { isRatio: false, value: 0 }
                };
            case 'chest':
            default:
                return {
                    x: { isRatio: false, value: 0 },
                    y: { isRatio: true, value: -0.45 }
                };
        }
    }

    function resolveAnchorPointFromMetrics(metrics, defs, anchorName) {
        var name = String(anchorName || 'chest').toLowerCase().trim();
        var def = defs[name];
        if (!def && name !== 'chest' && defs['chest']) {
            def = defs['chest'];
        }
        if (!def) {
            def = getDefaultAnchorDef(name);
        }

        var rawX = def.x.isRatio ? (def.x.value * metrics.width) : def.x.value;
        var rawY = def.y.isRatio ? (def.y.value * metrics.height) : def.y.value;

        return {
            x: metrics.x + rawX * metrics.forwardDir,
            y: metrics.y + rawY,
            name: name
        };
    }

    function getBattlerAnchor(battler, scene, anchorName, isOrigin) {
        var resolvedName = anchorName || (isOrigin ? 'chest' : 'chest');
        var metrics = getBattlerSpriteMetrics(battler, scene);
        var defs = collectBattlerAnchorDefs(battler);
        return resolveAnchorPointFromMetrics(metrics, defs, resolvedName);
    }

    function getBattlerAnchors(battler, scene) {
        var metrics = getBattlerSpriteMetrics(battler, scene);
        var defs = collectBattlerAnchorDefs(battler);
        var map = {};
        for (var i = 0; i < ANCHOR_NAMES.length; i++) {
            var n = ANCHOR_NAMES[i];
            map[n] = resolveAnchorPointFromMetrics(metrics, defs, n);
        }
        for (var k in defs) {
            if (Object.prototype.hasOwnProperty.call(defs, k) && !map[k]) {
                map[k] = resolveAnchorPointFromMetrics(metrics, defs, k);
            }
        }
        return map;
    }

    // ================================================================
    // Note Tag Parser ($beamFile:name & $beam:...)
    // ================================================================
    function extractBeamFileName(noteText) {
        if (!noteText) return null;
        var m = String(noteText).replace(/\r\n/g, '\n').match(/\$beamFile:\s*([^\r\n]+)/i);
        if (!m) return null;
        // m2: file names may contain spaces; comma/semicolon end it.
        var name = m[1].trim().split(/[,;]/)[0].trim();
        return name || null;
    }

    function parseBeamNote(noteText) {
        if (!noteText) return null;
        var normalized = String(noteText).replace(/\r\n/g, '\n');
        var fileName = extractBeamFileName(normalized);
        var beamMatches = normalized.match(/\$beam:\s*([^\r\n]+)/gi);
        if (!beamMatches && !fileName) return null;

        var spec = {
            scriptFile:   fileName,
            originAnchor: 'chest',
            targetAnchor: 'chest',
            image:        'spark',
            frames:       1,
            frameIndex:   null,
            animSpeed:    0.2,
            count:        DEFAULT_COUNT,
            life:         DEFAULT_LIFE,
            waveAmp:      DEFAULT_WAVE_AMP,
            waveFreq:     DEFAULT_WAVE_FREQ,
            wavePhase:    0,
            ribbon:       false,
            taper:        true,
            scaleStart:   1.0,
            scaleEnd:     0.2,
            opacityStart: 255,
            opacityEnd:   0,
            blend:        'add',
            layer:        'world',
            space:        'world',
            faceVelocity: false,
            delay:        0,
            duration:     0,
            interval:     2,
            offsetX1:     0,
            offsetY1:     0,
            offsetX2:     0,
            offsetY2:     0,
            priority:     'normal'
        };

        if (beamMatches) {
          for (var bm = 0; bm < beamMatches.length; bm++) {
            var body = beamMatches[bm].replace(/^\$beam:\s*/i, '').trim();
            var tokens = body.split(/[,;]/);
            for (var i = 0; i < tokens.length; i++) {
                var tok = tokens[i].trim();
                if (!tok) continue;
                var eq = tok.indexOf('=');
                if (eq === -1) {
                    if (!spec._hasImage) {
                        spec.image = tok;
                        spec._hasImage = true;
                    }
                    continue;
                }
                var key = tok.slice(0, eq).trim().toLowerCase();
                var val = tok.slice(eq + 1).trim();

                switch (key) {
                    case 'origin':
                    case 'from':
                    case 'originanchor':
                    case 'anchor1':
                        spec.originAnchor = val.toLowerCase() || 'chest';
                        break;
                    case 'target':
                    case 'to':
                    case 'targetanchor':
                    case 'anchor2':
                        spec.targetAnchor = val.toLowerCase() || 'chest';
                        break;
                    case 'image':
                    case 'texture':
                        spec.image = val;
                        spec._hasImage = true;
                        break;
                    case 'frames':
                        spec.frames = parseNum(val, 1) === 3 ? 3 : 1;
                        break;
                    case 'frameindex':
                        spec.frameIndex = parseNum(val, null);
                        break;
                    case 'animspeed':
                        spec.animSpeed = parseNum(val, 0.2);
                        break;
                    case 'count':
                        spec.count = Math.max(2, Math.min(120, Math.round(parseNum(val, DEFAULT_COUNT))));
                        break;
                    case 'life':
                    case 'lifetime':
                        spec.life = Math.max(1, Math.round(parseNum(val, DEFAULT_LIFE)));
                        break;
                    case 'waveamp':
                    case 'amp':
                        spec.waveAmp = parseNum(val, DEFAULT_WAVE_AMP);
                        break;
                    case 'wavefreq':
                    case 'freq':
                        spec.waveFreq = parseNum(val, DEFAULT_WAVE_FREQ);
                        break;
                    case 'wavephase':
                    case 'phase':
                        spec.wavePhase = parseNum(val, 0);
                        break;
                    case 'ribbon':
                        spec.ribbon = parseBool(val, false);
                        break;
                    case 'taper':
                        spec.taper = parseBool(val, true);
                        break;
                    case 'scalestart':
                    case 'scale':
                        spec.scaleStart = parseNum(val, 1.0);
                        if (key === 'scale' && !spec._hasScaleEnd) spec.scaleEnd = spec.scaleStart;
                        break;
                    case 'scaleend':
                        spec.scaleEnd = parseNum(val, 0.2);
                        spec._hasScaleEnd = true;
                        break;
                    case 'opacitystart':
                    case 'opacity':
                        spec.opacityStart = parseNum(val, 255);
                        if (key === 'opacity' && !spec._hasOpacityEnd) spec.opacityEnd = spec.opacityStart;
                        break;
                    case 'opacityend':
                        spec.opacityEnd = parseNum(val, 0);
                        spec._hasOpacityEnd = true;
                        break;
                    case 'blend':
                    case 'blendmode':
                        spec.blend = val.toLowerCase();
                        break;
                    case 'layer':
                        spec.layer = val.toLowerCase();
                        break;
                    case 'space':
                        spec.space = val.toLowerCase();
                        break;
                    case 'facevelocity':
                        spec.faceVelocity = parseBool(val, false);
                        break;
                    case 'delay':
                        spec.delay = Math.max(0, Math.round(parseNum(val, 0)));
                        break;
                    case 'duration':
                        spec.duration = Math.max(0, Math.round(parseNum(val, 0)));
                        break;
                    case 'interval':
                        spec.interval = Math.max(1, Math.round(parseNum(val, 2)));
                        break;
                    case 'offsetx1':
                    case 'ox1':
                        spec.offsetX1 = parseNum(val, 0);
                        break;
                    case 'offsety1':
                    case 'oy1':
                        spec.offsetY1 = parseNum(val, 0);
                        break;
                    case 'offsetx2':
                    case 'ox2':
                        spec.offsetX2 = parseNum(val, 0);
                        break;
                    case 'offsety2':
                    case 'oy2':
                        spec.offsetY2 = parseNum(val, 0);
                        break;
                    case 'priority':
                        spec.priority = val.toLowerCase();
                        break;
                    default:
                        if (beamWarnOnce(_beamWarnedKeys, 'key', key)) {
                            console.warn('[ParticleBeams] Unknown $beam key "' +
                                key + '"; ignored.');
                        }
                        break;
                }
            }
          }
        }
        // m2: anchor names are author-defined, but malformed names
        // silently fell back to chest; warn and normalize.
        var anchorFields = ['originAnchor', 'targetAnchor'];
        for (var af = 0; af < anchorFields.length; af++) {
            var av = String(spec[anchorFields[af]] || 'chest');
            if (!/^[a-z0-9_-]+$/.test(av)) {
                if (beamWarnOnce(_beamWarnedKeys, 'key',
                        'anchor:' + av)) {
                    console.warn('[ParticleBeams] Invalid anchor name "' +
                        av + '"; using chest.');
                }
                spec[anchorFields[af]] = 'chest';
            }
        }

        return spec;
    }

    function getBeamSpecForAction(action, attacker) {
        if (!action && !attacker) return null;
        var dbObj = null;
        if (action && action.type === 'skill' && action.skillId && typeof $dataSkills !== 'undefined') {
            dbObj = $dataSkills[action.skillId];
        } else if (action && action.type === 'item' && action.itemId && typeof $dataItems !== 'undefined') {
            dbObj = $dataItems[action.itemId];
        } else if (attacker && typeof $dataSkills !== 'undefined') {
            var atkSkillId = safeBattlerCall(attacker, 'attackSkillId');
            if (atkSkillId != null) dbObj = $dataSkills[atkSkillId];
        }

        if (dbObj && dbObj.note) {
            var objSpec = parseBeamNote(dbObj.note);
            if (objSpec) return objSpec;
        }

        if (safeBattlerCall(attacker, 'isEnemy')) {
            var enemyObj2 = safeBattlerCall(attacker, 'enemy');
            if (enemyObj2 && enemyObj2.note) {
                var enemySpec = parseBeamNote(enemyObj2.note);
                if (enemySpec) return enemySpec;
            }
        }

        if (safeBattlerCall(attacker, 'isActor')) {
            var actorObj2 = safeBattlerCall(attacker, 'actor');
            if (actorObj2 && actorObj2.note) {
                var actorSpec = parseBeamNote(actorObj2.note);
                if (actorSpec) return actorSpec;
            }
        }

        return null;
    }

    function runBeamFileScript(scriptName, ctx) {
        var runner = getOrLoadScriptRunner(scriptName);
        if (!runner) return false;
        try {
            runner(ctx);
            return true;
        } catch (runErr) {
            console.error(
                '[ParticleBeams] Runtime error in beam script "' + scriptName + '":',
                runErr && runErr.stack ? runErr.stack : runErr
            );
            return false;
        }
    }

    // ================================================================
    // Coordinate Resolution (Battle & Map)
    // ================================================================
    function getBattlerPoint(battler, scene, isOrigin, anchorName) {
        return getBattlerAnchor(battler, scene, anchorName, isOrigin);
    }

    function getMapCharacterPoint(charObj, isOrigin) {
        if (!charObj) return { x: 0, y: 0 };
        var tw = (typeof $gameMap !== 'undefined' && $gameMap && $gameMap.tileWidth) ? $gameMap.tileWidth() : 48;
        var th = (typeof $gameMap !== 'undefined' && $gameMap && $gameMap.tileHeight) ? $gameMap.tileHeight() : 48;
        var rx = charObj._realX != null ? charObj._realX : charObj.x;
        var ry = charObj._realY != null ? charObj._realY : charObj.y;
        return {
            x: rx * tw + tw * 0.5,
            y: ry * th + th * (isOrigin ? 0.5 : 0.55)
        };
    }

    function resolvePoint(pointOrProvider, isOrigin) {
        if (!pointOrProvider) return { x: 0, y: 0 };
        if (typeof pointOrProvider === 'function') {
            return resolvePoint(pointOrProvider(isOrigin), isOrigin);
        }
        if (pointOrProvider === 'player' && typeof $gamePlayer !== 'undefined') {
            return getMapCharacterPoint($gamePlayer, isOrigin);
        }
        if (typeof pointOrProvider === 'number' && typeof $gameMap !== 'undefined' && $gameMap && $gameMap.event) {
            var ev = $gameMap.event(pointOrProvider);
            if (ev) return getMapCharacterPoint(ev, isOrigin);
        }
        if (typeof pointOrProvider === 'object') {
            if (typeof pointOrProvider.x === 'number' && typeof pointOrProvider.y === 'number') {
                return { x: pointOrProvider.x, y: pointOrProvider.y };
            }
            if (pointOrProvider._realX != null && pointOrProvider._realY != null) {
                return getMapCharacterPoint(pointOrProvider, isOrigin);
            }
        }
        return { x: 0, y: 0 };
    }

    // ================================================================
    // Beam & Energy Ribbon Spawning
    // ================================================================
    function beamPriority(spec) {
        var p = String((spec && spec.priority) || 'normal').toLowerCase();
        switch (p) {
            case 'critical': case 'high': case 'normal':
            case 'low': case 'ambient': case 'residue':
                return p;
            default:
                return 'normal';
        }
    }

    function beamPriorityRank(priority) {
        switch (priority) {
            case 'critical': return 5;
            case 'high': return 4;
            case 'normal': return 3;
            case 'low': return 2;
            case 'ambient': return 1;
            case 'residue': return 0;
            default: return 3;
        }
    }

    function beamPriorityWeight(priority) {
        switch (priority) {
            case 'critical': return 4;
            case 'high': return 2;
            case 'normal': return 1;
            case 'low': return 0.5;
            default: return 0.25;
        }
    }

    function beamRequestedCount(spec) {
        return Math.max(2, Math.min(120,
            Math.round(Number(spec && spec.count) || DEFAULT_COUNT)));
    }

    function beamLife(spec) {
        return Math.max(1, Math.min(600,
            Math.round(Number(spec && spec.life) || DEFAULT_LIFE)));
    }

    function beamIntervalOf(handle) {
        return Math.max(1, Math.round(handle.interval || 1));
    }

    function beamWaves(life, interval) {
        return Math.max(1, Math.ceil(life / Math.max(1, interval)));
    }

    function currentBeamFrame() {
        if (typeof Graphics !== 'undefined' &&
                isFinite(Number(Graphics.frameCount))) {
            return Math.floor(Number(Graphics.frameCount));
        }
        return _beamFallbackFrame;
    }

    function advanceBeamClock(frame) {
        if (_beamClockFrame === frame) return;
        if (_beamClockFrame == null || frame < _beamClockFrame ||
                frame - _beamClockFrame >= 1024) {
            for (var i = 0; i < 1024; i++) {
                _beamExpiryDirect[i] = 0;
                _beamExpiryEmitter[i] = 0;
            }
            _beamAliveSegments = 0;
            _beamAliveDirectSegments = 0;
            _beamAliveEmitterSegments = 0;
        } else {
            for (var f = _beamClockFrame + 1; f <= frame; f++) {
                var slot = ((f % 1024) + 1024) % 1024;
                _beamAliveDirectSegments -= _beamExpiryDirect[slot];
                _beamAliveEmitterSegments -= _beamExpiryEmitter[slot];
                _beamExpiryDirect[slot] = 0;
                _beamExpiryEmitter[slot] = 0;
            }
            if (_beamAliveDirectSegments < 0) {
                _beamAliveDirectSegments = 0;
            }
            if (_beamAliveEmitterSegments < 0) {
                _beamAliveEmitterSegments = 0;
            }
            _beamAliveSegments = _beamAliveDirectSegments +
                _beamAliveEmitterSegments;
        }
        _beamClockFrame = frame;
        _beamSegmentsThisFrame = 0;
    }

    function reserveBeamSegments(count, life, fromEmitter) {
        if (count <= 0) return;
        var expiry = _beamClockFrame + life;
        var slot = ((expiry % 1024) + 1024) % 1024;
        if (fromEmitter) {
            _beamExpiryEmitter[slot] += count;
            _beamAliveEmitterSegments += count;
        } else {
            _beamExpiryDirect[slot] += count;
            _beamAliveDirectSegments += count;
        }
        _beamAliveSegments += count;
        _beamSegmentsThisFrame += count;
    }

    // Estimated steady-state stock reserved by continuous (or not
    // yet fired delayed) emitters. excludeStamp >= 0 skips handles
    // marked due in the current allocation pass.
    function beamStockWaves(handle, interval) {
        if (handle.duration <= 0) return 1;
        // Alive stock is bounded by both segment life and the
        // number of refire waves inside the emitter duration.
        return Math.min(
            beamWaves(beamLife(handle.spec), interval),
            beamWaves(handle.duration, interval));
    }

    function beamReservedStock(excludeStamp, excludeHandle) {
        var total = 0;
        for (var i = 0; i < _activeBeamEmitters.length; i++) {
            var h = _activeBeamEmitters[i];
            if (!h || !h.active || h === excludeHandle) continue;
            if (excludeStamp >= 0 && h._beamDueStamp === excludeStamp) {
                continue;
            }
            if (h.duration <= 0 && h._hasFired) continue;
            var count = h._allocatedCount != null
                ? h._allocatedCount : beamRequestedCount(h.spec);
            var interval = h._effectiveInterval || beamIntervalOf(h);
            total += count * beamStockWaves(h, interval);
        }
        return total;
    }

    function beamActiveWeight() {
        var total = 0;
        for (var i = 0; i < _activeBeamEmitters.length; i++) {
            var h = _activeBeamEmitters[i];
            if (h && h.active && h.duration > 0) {
                total += beamPriorityWeight(h.priority);
            }
        }
        return total;
    }

    function beamEffectiveInterval(handle, allocated, share) {
        var interval = beamIntervalOf(handle);
        if (handle.duration <= 0 || allocated <= 0) return interval;
        if (allocated * beamStockWaves(handle, interval) <= share) {
            return interval;
        }
        var needed = Math.ceil(beamLife(handle.spec) * allocated /
            Math.max(1, share));
        var cap = interval * 4;
        if (allocated <= 2) {
            // Skeleton exception: a two-segment beam may stretch
            // its refire interval toward its duration rather than
            // vanish entirely under impossible aggregate demand.
            cap = Math.max(cap, Math.min(handle.duration, needed));
        }
        return Math.min(cap, Math.max(interval, needed));
    }

    function allocateSingleBeam(handle, requested) {
        var interval = beamIntervalOf(handle);
        var frameBudget = Math.max(0,
            MAX_BEAM_SEGMENTS_PER_FRAME - _beamSegmentsThisFrame);
        var allocated;
        var share;
        if (handle.duration > 0) {
            // Fair stock share among concurrent continuous
            // emitters, so an all-target volley started one
            // emitter at a time cannot starve later targets:
            // early emitters rebalance at their next due fire.
            var totalWeight = Math.max(beamPriorityWeight(handle.priority),
                beamActiveWeight());
            share = Math.max(0, MAX_BEAM_ALIVE_SEGMENTS -
                _beamAliveDirectSegments) *
                beamPriorityWeight(handle.priority) / totalWeight;
            var minWaves = beamStockWaves(handle, interval * 4);
            var stockCap = Math.floor(share / Math.max(1, minWaves));
            if (stockCap < 2 && share >= 2) stockCap = 2;
            allocated = Math.min(requested, frameBudget, stockCap);
        } else {
            share = Math.max(0, MAX_BEAM_ALIVE_SEGMENTS -
                _beamAliveDirectSegments - beamReservedStock(-1, handle));
            allocated = Math.min(requested, frameBudget,
                Math.floor(share));
        }
        handle._allocatedCount = Math.max(0, allocated);
        handle._effectiveInterval = beamEffectiveInterval(
            handle, handle._allocatedCount, share);
        return handle._allocatedCount;
    }

    function allocateDueBeams(due, dueCount, stamp) {
        var frameBudget = Math.max(0,
            MAX_BEAM_SEGMENTS_PER_FRAME - _beamSegmentsThisFrame);
        var totalStock = Math.max(0, MAX_BEAM_ALIVE_SEGMENTS -
            _beamAliveDirectSegments);
        var activeWeight = beamActiveWeight();
        var i, h;
        for (i = 0; i < dueCount; i++) {
            h = due[i];
            h._beamRequested = beamRequestedCount(h.spec);
            h._beamLife = beamLife(h.spec);
            h._allocatedCount = 0;
            h._effectiveInterval = beamIntervalOf(h);
            if (h.duration > 0) {
                h._beamShare = activeWeight > 0
                    ? totalStock * beamPriorityWeight(h.priority) /
                        activeWeight
                    : totalStock;
                var minWaves = beamStockWaves(
                    h, beamIntervalOf(h) * 4);
                h._beamCap = Math.floor(
                    h._beamShare / Math.max(1, minWaves));
                if (h._beamCap < 2 && h._beamShare >= 2) {
                    h._beamCap = 2;
                }
            } else {
                h._beamShare = h._beamRequested;
                h._beamCap = h._beamRequested;
            }
            if (h._beamCap > h._beamRequested) {
                h._beamCap = h._beamRequested;
            }
            if (h._beamCap < 0) h._beamCap = 0;
        }
        // Priority-ordered skeleton first, then round-robin
        // single segments in priority order under the frame
        // budget; per-emitter stock caps above bound alive stock.
        var order = _beamOrderScratch;
        order.length = dueCount;
        for (i = 0; i < dueCount; i++) order[i] = i;
        order.sort(function(a, b) {
            var rankDiff = beamPriorityRank(due[b].priority) -
                beamPriorityRank(due[a].priority);
            return rankDiff !== 0 ? rankDiff : a - b;
        });
        var frameLeft = frameBudget;
        var oi;
        for (oi = 0; oi < order.length; oi++) {
            h = due[order[oi]];
            var skeleton = Math.min(2, h._beamCap);
            while (h._allocatedCount < skeleton && frameLeft > 0) {
                h._allocatedCount++;
                frameLeft--;
            }
        }
        var progressed = true;
        while (progressed && frameLeft > 0) {
            progressed = false;
            for (oi = 0; oi < order.length; oi++) {
                h = due[order[oi]];
                if (h._allocatedCount >= h._beamCap) continue;
                if (frameLeft <= 0) continue;
                h._allocatedCount++;
                frameLeft--;
                progressed = true;
            }
        }
        for (i = 0; i < dueCount; i++) {
            h = due[i];
            h._effectiveInterval = beamEffectiveInterval(
                h, h._allocatedCount, h._beamShare);
        }
    }

    function fireBeamInternal(startPt, endPt, spec, timeTick,
            allowedCount, fromEmitter) {
        if (!window.ParticleCore ||
                typeof window.ParticleCore.spawn !== 'function') {
            return 0;
        }
        spec = spec || {};
        advanceBeamClock(currentBeamFrame());
        var requested = beamRequestedCount(spec);
        var count = allowedCount == null ? requested
            : Math.max(0, Math.min(requested,
                Math.floor(allowedCount)));
        count = Math.min(count,
            MAX_BEAM_SEGMENTS_PER_FRAME - _beamSegmentsThisFrame,
            MAX_BEAM_ALIVE_SEGMENTS - _beamAliveSegments);
        if (count <= 0) return 0;

        var x1 = (startPt ? startPt.x : 0) + (spec.offsetX1 || 0);
        var y1 = (startPt ? startPt.y : 0) + (spec.offsetY1 || 0);
        var x2 = (endPt ? endPt.x : 0)   + (spec.offsetX2 || 0);
        var y2 = (endPt ? endPt.y : 0)   + (spec.offsetY2 || 0);
        var dx = x2 - x1;
        var dy = y2 - y1;
        var dist = Math.sqrt(dx * dx + dy * dy);
        var nx = dist > 0.0001 ? dx / dist : 1;
        var ny = dist > 0.0001 ? dy / dist : 0;
        var px = -ny;
        var py = nx;
        var beamAngleRad = Math.atan2(dy, dx);
        var beamAngleDeg = (beamAngleRad * 180) / Math.PI;
        var life = beamLife(spec);
        var waveAmp = isFinite(Number(spec.waveAmp)) && spec.waveAmp != null ? Number(spec.waveAmp) : DEFAULT_WAVE_AMP;
        var waveFreq = isFinite(Number(spec.waveFreq)) && spec.waveFreq != null ? Number(spec.waveFreq) : DEFAULT_WAVE_FREQ;
        var wavePhase = isFinite(Number(spec.wavePhase)) ? Number(spec.wavePhase) : 0;
        var isRibbon = !!spec.ribbon;
        var useTaper = spec.taper !== false;
        var tick = Number(timeTick || 0);
        var baseScaleStart = isFinite(Number(spec.scaleStart)) && spec.scaleStart != null ? Number(spec.scaleStart) : 1.0;
        var baseScaleEnd   = isFinite(Number(spec.scaleEnd)) && spec.scaleEnd != null ? Number(spec.scaleEnd)   : 0.2;
        var baseOpStart    = isFinite(Number(spec.opacityStart)) && spec.opacityStart != null ? Number(spec.opacityStart) : 255;
        var baseOpEnd      = isFinite(Number(spec.opacityEnd)) && spec.opacityEnd != null ? Number(spec.opacityEnd)   : 0;
        var image = spec.image || 'spark';
        var frames = spec.frames === 3 ? 3 : 1;
        var frameIndex = spec.frameIndex;
        var animSpeed = spec.animSpeed != null ? spec.animSpeed : 0.2;
        var layer = spec.layer || 'world';
        var space = spec.space || 'world';
        var blend = spec.blend || 'add';
        var faceVelocity = !!spec.faceVelocity;
        var priority = beamPriority(spec);
        var cfg = _beamSpawnScratch;

        reserveBeamSegments(count, life, fromEmitter);
        for (var i = 0; i < count; i++) {
            var u = count > 1 ? i / (count - 1) : 0;
            var bx = x1 + dx * u;
            var by = y1 + dy * u;
            var envelope = isRibbon ? Math.sin(u * Math.PI) : 1;
            var waveArg = u * Math.PI * 2 * (waveFreq * 4) + wavePhase - tick * waveFreq;
            var offsetDist = Math.sin(waveArg) * waveAmp * (isRibbon ? Math.max(0.25, envelope) : 1);
            var sx = bx + px * offsetDist;
            var sy = by + py * offsetDist;
            var nextU = Math.min(1, u + 0.04);
            var nbx = x1 + dx * nextU;
            var nby = y1 + dy * nextU;
            var nEnv = isRibbon ? Math.sin(nextU * Math.PI) : 1;
            var nWave = Math.sin(nextU * Math.PI * 2 * (waveFreq * 4) + wavePhase - tick * waveFreq) * waveAmp * (isRibbon ? Math.max(0.25, nEnv) : 1);
            var nsx = nbx + px * nWave;
            var nsy = nby + py * nWave;
            var segAngleRad = isRibbon && (Math.abs(nsx - sx) > 0.001 || Math.abs(nsy - sy) > 0.001)
                ? Math.atan2(nsy - sy, nsx - sx)
                : beamAngleRad;
            var taperFactor = useTaper ? (1 - u * 0.55) : 1;
            var pScaleStart = baseScaleStart * taperFactor * (isRibbon ? (0.65 + 0.5 * envelope) : 1);
            var pScaleEnd   = baseScaleEnd   * taperFactor;
            var pOpStart    = Math.round(baseOpStart * (useTaper ? (1 - u * 0.35) : 1));
            var pOpEnd      = Math.round(baseOpEnd);
            var rotVal = faceVelocity ? segAngleRad : ((beamAngleDeg * Math.PI) / 180);

            cfg.tag = 'beam';
            cfg.priority = priority;
            cfg.image = image;
            cfg.frames = frames;
            cfg.frameIndex = frameIndex;
            cfg.animSpeed = animSpeed;
            cfg.layer = layer;
            cfg.space = space;
            cfg.blend = blend;
            cfg.x = sx;
            cfg.y = sy;
            cfg.vx = nx * 0.35;
            cfg.vy = ny * 0.35;
            cfg.life = life;
            cfg.scaleStart = pScaleStart;
            cfg.scaleEnd = pScaleEnd;
            cfg.opacityStart = pOpStart;
            cfg.opacityEnd = pOpEnd;
            cfg.rotation = rotVal * 180 / Math.PI;
            cfg.faceVelocity = faceVelocity;
            window.ParticleCore.spawn(cfg);
        }
        return count;
    }

    function fireBeam(startPt, endPt, specOrOpts, timeTick) {
        var spec = specOrOpts || {};
        advanceBeamClock(currentBeamFrame());
        var requested = beamRequestedCount(spec);
        // Direct demand shares the aggregate budgets and yields
        // stock already reserved by continuous emitters.
        var stockRoom = MAX_BEAM_ALIVE_SEGMENTS - Math.max(
            _beamAliveSegments,
            _beamAliveDirectSegments + beamReservedStock(-1));
        var allowed = Math.min(requested, Math.max(0, stockRoom));
        return fireBeamInternal(startPt, endPt, spec, timeTick,
            allowed, false);
    }

    function removeBeamEmitterAt(index) {
        var last = _activeBeamEmitters[_activeBeamEmitters.length - 1];
        var removed = _activeBeamEmitters[index];
        _activeBeamEmitters[index] = last;
        if (last) last._beamIndex = index;
        _activeBeamEmitters.length--;
        if (removed) removed._beamIndex = -1;
        return removed;
    }

    function clearBeamEmitters() {
        for (var i = 0; i < _activeBeamEmitters.length; i++) {
            _activeBeamEmitters[i].active = false;
            _activeBeamEmitters[i]._beamIndex = -1;
        }
        _activeBeamEmitters.length = 0;
    }

    function startBeamEmitter(startProvider, endProvider, specOrOpts) {
        var spec = specOrOpts || {};
        var handle = {
            startProvider: startProvider,
            endProvider:   endProvider,
            spec:          spec,
            priority:      beamPriority(spec),
            delay:         Math.max(0, Math.round(isFinite(Number(spec.delay)) ? Number(spec.delay) : 0)),
            duration:      Math.max(0, Math.round(isFinite(Number(spec.duration)) ? Number(spec.duration) : 0)),
            interval:      Math.max(1, Math.round(isFinite(Number(spec.interval)) && Number(spec.interval) > 0 ? Number(spec.interval) : 2)),
            age:           0,
            timer:         0,
            active:        true,
            _beamIndex:    -1,
            _beamSeq:      ++_beamEmitterSeq,
            _beamDueStamp: -1,
            _allocatedCount: null,
            _effectiveInterval: null,
            _hasFired:     false,
            _rejected:     false
        };
        handle._effectiveInterval = handle.interval;

        if (_activeBeamEmitters.length >= MAX_BEAM_EMITTERS) {
            var victimIndex = -1;
            var victimRank = Infinity;
            var victimSeq = Infinity;
            for (var vi = 0; vi < _activeBeamEmitters.length; vi++) {
                var cand = _activeBeamEmitters[vi];
                var rank = beamPriorityRank(cand.priority);
                if (rank < victimRank ||
                        (rank === victimRank && cand._beamSeq < victimSeq)) {
                    victimRank = rank;
                    victimSeq = cand._beamSeq;
                    victimIndex = vi;
                }
            }
            if (victimIndex >= 0 &&
                    beamPriorityRank(handle.priority) > victimRank) {
                stopBeamEmitter(_activeBeamEmitters[victimIndex]);
            } else {
                handle.active = false;
                handle._rejected = true;
                return handle;
            }
        }

        // Register before first fire so a provider/onSpawn stop
        // during that fire can actually stop this emitter.
        handle._beamIndex = _activeBeamEmitters.length;
        _activeBeamEmitters.push(handle);
        if (handle.delay === 0) {
            var allocated = allocateSingleBeam(handle,
                beamRequestedCount(spec));
            var startPt = resolvePoint(startProvider, true);
            var endPt = resolvePoint(endProvider, false);
            if (handle.active) {
                fireBeamInternal(startPt, endPt, spec, 0,
                    allocated, true);
                handle._hasFired = true;
            }
            handle.timer = handle._effectiveInterval || handle.interval;
        } else {
            // Fire once when age passes delay (timer counts only
            // after delay in updateBeamEmitters).
            handle.timer = 1;
        }
        return handle;
    }

    function stopBeamEmitter(handle) {
        if (!handle) return;
        handle.active = false;
        var idx = handle._beamIndex;
        if (idx < 0 || _activeBeamEmitters[idx] !== handle) {
            idx = _activeBeamEmitters.indexOf(handle);
        }
        if (idx >= 0) removeBeamEmitterAt(idx);
    }

    function updateBeamEmitters(scene) {
        if (scene && typeof scene.isHitStopActive === 'function' && scene.isHitStopActive()) {
            return;
        }
        if (typeof Graphics === 'undefined' ||
                !isFinite(Number(Graphics.frameCount))) {
            _beamFallbackFrame++;
        }
        advanceBeamClock(currentBeamFrame());
        var stamp = ++_beamUpdateSeq;
        var dueCount = 0;
        var initialLength = _activeBeamEmitters.length;
        var i, h;
        // Age/collect first (no provider calls), allocate the due
        // set as one aggregate, then fire in registration order.
        // Providers may start/stop emitters during a fire; due
        // handles are revalidated before firing and expiry uses
        // swap-remove, so no snapshot copy or splice is needed.
        for (i = 0; i < initialLength; i++) {
            h = _activeBeamEmitters[i];
            if (!h || !h.active) continue;
            h.age++;
            h._beamExpired = h.duration > 0
                ? h.age >= h.delay + h.duration
                : h.age > h.delay;
            if (h.age > h.delay) {
                h.timer--;
                if (h.timer <= 0) {
                    h._beamDueStamp = stamp;
                    _beamDueScratch[dueCount++] = h;
                }
            }
        }
        if (dueCount > 0) {
            allocateDueBeams(_beamDueScratch, dueCount, stamp);
            for (i = 0; i < dueCount; i++) {
                h = _beamDueScratch[i];
                _beamDueScratch[i] = null;
                if (!h.active || h._beamIndex < 0 ||
                        _activeBeamEmitters[h._beamIndex] !== h) {
                    continue;
                }
                var startPt = resolvePoint(h.startProvider, true);
                var endPt = resolvePoint(h.endProvider, false);
                if (!h.active || h._beamIndex < 0 ||
                        _activeBeamEmitters[h._beamIndex] !== h) {
                    continue;
                }
                fireBeamInternal(startPt, endPt, h.spec, h.age,
                    h._allocatedCount, true);
                h._hasFired = true;
                h.timer = h._effectiveInterval || h.interval;
            }
        }
        for (i = _activeBeamEmitters.length - 1; i >= 0; i--) {
            h = _activeBeamEmitters[i];
            if (!h || !h.active || h._beamExpired) {
                if (h) h.active = false;
                removeBeamEmitterAt(i);
            }
        }
    }

    function getBeamStats() {
        advanceBeamClock(currentBeamFrame());
        return {
            activeEmitters: _activeBeamEmitters.length,
            maxEmitters: MAX_BEAM_EMITTERS,
            segmentsThisFrame: _beamSegmentsThisFrame,
            maxSegmentsPerFrame: MAX_BEAM_SEGMENTS_PER_FRAME,
            aliveSegments: _beamAliveSegments,
            maxAliveSegments: MAX_BEAM_ALIVE_SEGMENTS,
            reservedStock: beamReservedStock(-1)
        };
    }


    // ================================================================
    // M17/M24: ambient beam emitter persistence.
    // Long-lived (duration>0) ambient/low beam emitters, or any
    // emitter with spec.persistAmbient===true, are captured into a
    // versioned, bounded save envelope and across scene push/pop,
    // then recreated with remaining delay/duration on return to
    // the captured scene (map after load). spec.persistAmbient
    // ===false opts out. Battle action beams (normal/high, finite)
    // stay transient. Providers keep identity only when
    // serializable ('player', event id/object, fixed point);
    // function/battler providers and unknown spec keys fail
    // closed with a warning instead of retargeting (C9).
    // A27: owner=this module; cleanup=goto/push/terminate/load;
    // caps=MAX_BEAM_EMITTERS entries, 16 stack entries.
    // ================================================================
    var BEAM_SAVE_VERSION = 1;
    var MAX_BEAM_STACK = 16;
    var _beamAmbientStack = [];
    var _pendingBeamAmbient = null;
    var _beamInPush = false;

    function beamIsPlainObject(value) {
        if (!value || typeof value !== 'object') return false;
        if (Object.prototype.toString.call(value) === '[object Array]') {
            return false;
        }
        var proto = Object.getPrototypeOf ? Object.getPrototypeOf(value) : null;
        // Realm-tolerant plain check: a plain object's prototype is
        // some realm's Object.prototype (itself proto-less); class
        // instances sit one level deeper.
        return proto === null ||
            (proto && Object.getPrototypeOf(proto) === null);
    }
    function beamCleanNumber(value, min, max) {
        if (value == null || value === '') return null;
        var n = Number(value);
        if (!isFinite(n)) return null;
        return Math.max(min, Math.min(max, n));
    }
    function beamCleanString(value, allowed) {
        if (typeof value !== 'string' || value.length > 128) return null;
        var text = value.replace(/^\s+|\s+$/g, '');
        if (allowed && allowed.indexOf(text) < 0) return null;
        return text || null;
    }
    function sanitizeBeamSpec(spec) {
        var out = {};
        if (!beamIsPlainObject(spec)) return out;
        var numeric = {
            count: [2, 120], life: [1, 600], waveAmp: [-1000, 1000],
            waveFreq: [-100, 100], wavePhase: [-100000, 100000],
            scaleStart: [0, 100], scaleEnd: [0, 100],
            opacityStart: [0, 255], opacityEnd: [0, 255],
            frameIndex: [0, 1024], animSpeed: [-100, 100],
            offsetX1: [-100000, 100000], offsetY1: [-100000, 100000],
            offsetX2: [-100000, 100000], offsetY2: [-100000, 100000],
            delay: [0, 360000], duration: [0, 3600000],
            interval: [1, 36000]
        };
        var known = {image: true, ribbon: true, taper: true,
            frames: true, layer: true, space: true, blend: true,
            faceVelocity: true, priority: true, tag: true,
            persistAmbient: true};
        var key;
        for (key in numeric) {
            if (!Object.prototype.hasOwnProperty.call(numeric, key)) {
                continue;
            }
            known[key] = true;
            var value = beamCleanNumber(spec[key],
                numeric[key][0], numeric[key][1]);
            if (value != null) out[key] = value;
        }
        var image = beamCleanString(spec.image);
        if (image) out.image = image;
        var layer = beamCleanString(spec.layer,
            ['ground', 'world', 'overlay']);
        if (layer) out.layer = layer;
        var space = beamCleanString(spec.space, ['screen', 'world']);
        if (space) out.space = space;
        var blend = beamCleanString(spec.blend,
            ['normal', 'add', 'additive', 'multiply', 'screen']);
        if (blend) out.blend = blend;
        var priority = beamCleanString(spec.priority,
            ['critical', 'high', 'normal', 'low', 'ambient', 'residue']);
        if (priority) out.priority = priority;
        var tag = beamCleanString(spec.tag);
        if (tag) out.tag = tag;
        if (spec.ribbon != null) out.ribbon = !!spec.ribbon;
        if (spec.taper != null) out.taper = !!spec.taper;
        if (spec.faceVelocity != null) {
            out.faceVelocity = !!spec.faceVelocity;
        }
        if (spec.frames === 3 || spec.frames === 1) {
            out.frames = spec.frames;
        }
        if (spec.persistAmbient != null) {
            out.persistAmbient = !!spec.persistAmbient;
        }
        for (key in spec) {
            if (Object.prototype.hasOwnProperty.call(spec, key) &&
                    !known[key]) {
                console.warn('[ParticleBeams] Unknown beam spec key "' +
                    key + '"; key dropped from ambient snapshot.');
            }
        }
        return out;
    }
    function serializableBeamProvider(provider) {
        if (provider === 'player') return 'player';
        if (typeof provider === 'number' && isFinite(provider) &&
                provider > 0) {
            return Math.floor(provider);
        }
        if (provider && typeof provider === 'object') {
            if (typeof $gamePlayer !== 'undefined' &&
                    provider === $gamePlayer) {
                return 'player';
            }
            var eventId = null;
            if (typeof provider.eventId === 'function') {
                try { eventId = provider.eventId(); }
                catch (e) { eventId = null; }
            } else if (provider._eventId != null) {
                eventId = provider._eventId;
            } else if (provider.eventId != null &&
                    typeof provider.eventId === 'number') {
                eventId = provider.eventId;
            }
            if (eventId != null && isFinite(Number(eventId)) &&
                    Number(eventId) > 0) {
                return {eventId: Math.floor(Number(eventId))};
            }
            if (provider.x != null && provider.y != null &&
                    isFinite(Number(provider.x)) &&
                    isFinite(Number(provider.y))) {
                return {x: Number(provider.x), y: Number(provider.y)};
            }
        }
        return null;
    }
    function restoreBeamProvider(raw) {
        if (raw === 'player') return 'player';
        if (typeof raw === 'number' && isFinite(raw) && raw > 0) {
            return Math.floor(raw);
        }
        if (beamIsPlainObject(raw)) {
            if (raw.eventId != null && isFinite(Number(raw.eventId)) &&
                    Number(raw.eventId) > 0) {
                return Math.floor(Number(raw.eventId));
            }
            if (raw.x != null && raw.y != null &&
                    isFinite(Number(raw.x)) && isFinite(Number(raw.y))) {
                return {x: Number(raw.x), y: Number(raw.y)};
            }
        }
        return null;
    }
    function beamCurrentMapId() {
        return (typeof $gameMap !== 'undefined' && $gameMap &&
            $gameMap.mapId) ? $gameMap.mapId() : null;
    }
    function beamIsBattleScene(scene) {
        return !!scene && ((typeof Scene_Battle === 'function' &&
            scene instanceof Scene_Battle) || !!scene._battleField);
    }
    function beamIsMapScene(scene) {
        return !!scene && ((typeof Scene_Map === 'function' &&
            scene instanceof Scene_Map) ||
            !!(scene._spriteset && scene._spriteset._tilemap));
    }
    function captureAmbientBeamEmitters() {
        var list = [];
        var inBattle = beamIsBattleScene(SceneManager._scene);
        for (var i = 0; i < _activeBeamEmitters.length &&
                list.length < MAX_BEAM_EMITTERS; i++) {
            var h = _activeBeamEmitters[i];
            if (!h || !h.active || h._rejected || !h.spec) continue;
            if (h.spec.persistAmbient === false) continue;
            var forced = h.spec.persistAmbient === true;
            if (!forced && h.priority !== 'ambient' &&
                    h.priority !== 'low') {
                continue;
            }
            if (inBattle && !forced) continue;
            if (!(h.duration > 0)) continue;
            var remaining = h.delay + h.duration - h.age;
            if (remaining <= 0) continue;
            var start = serializableBeamProvider(h.startProvider);
            var end = serializableBeamProvider(h.endProvider);
            if (start == null || end == null) {
                console.warn('[ParticleBeams] Ambient beam provider ' +
                    'is not serializable; emitter not persisted.');
                continue;
            }
            var spec = sanitizeBeamSpec(h.spec);
            spec.delay = Math.max(0, h.delay - h.age);
            spec.duration = Math.max(1,
                remaining - spec.delay);
            spec.interval = h.interval;
            spec.priority = h.priority;
            list.push({
                start: start,
                end: end,
                spec: spec,
                tag: spec.tag || null,
                mapId: beamCurrentMapId()
            });
        }
        return list;
    }
    function normalizeBeamEntries(raw) {
        var entries = null;
        if (Object.prototype.toString.call(raw) === '[object Array]') {
            entries = raw;
        } else if (beamIsPlainObject(raw)) {
            if (raw.version !== BEAM_SAVE_VERSION) {
                if (raw.version != null) {
                    console.warn('[ParticleBeams] Unsupported ambient ' +
                        'beam save version "' + raw.version +
                        '"; restore skipped.');
                }
                return null;
            }
            entries = raw.emitters;
        }
        if (!entries ||
                Object.prototype.toString.call(entries) !== '[object Array]') {
            return null;
        }
        var out = [];
        var limit = Math.min(entries.length, MAX_BEAM_EMITTERS);
        for (var i = 0; i < limit; i++) {
            var entry = entries[i];
            if (!beamIsPlainObject(entry) ||
                    !beamIsPlainObject(entry.spec)) {
                console.warn('[ParticleBeams] Malformed ambient beam ' +
                    'save entry; entry skipped.');
                continue;
            }
            var start = restoreBeamProvider(entry.start);
            var end = restoreBeamProvider(entry.end);
            if (start == null || end == null) {
                console.warn('[ParticleBeams] Unsupported ambient ' +
                    'beam provider in save; entry skipped.');
                continue;
            }
            var spec = sanitizeBeamSpec(entry.spec);
            if (spec.persistAmbient === false ||
                    !(spec.duration > 0)) {
                continue;
            }
            out.push({
                start: start,
                end: end,
                spec: spec,
                tag: spec.tag || null,
                mapId: entry.mapId != null &&
                    isFinite(Number(entry.mapId)) ?
                    Math.floor(Number(entry.mapId)) : null
            });
        }
        return out;
    }
    function restorePendingBeamAmbient(scene) {
        if (!_pendingBeamAmbient || !_pendingBeamAmbient.entries ||
                _pendingBeamAmbient.entries.length === 0) {
            _pendingBeamAmbient = null;
            return;
        }
        if (!scene) return;
        var targetClass = _pendingBeamAmbient.sceneClass;
        if (targetClass) {
            if (scene.constructor !== targetClass) return;
        } else if (!beamIsMapScene(scene)) {
            return;
        }
        var pending = _pendingBeamAmbient.entries;
        _pendingBeamAmbient = null;
        var mapId = beamCurrentMapId();
        var existingByTag = Object.create(null);
        for (var e = 0; e < _activeBeamEmitters.length; e++) {
            var active = _activeBeamEmitters[e];
            var activeTag = active && active.spec ?
                active.spec.tag : null;
            if (active && active.active && activeTag) {
                existingByTag[activeTag] =
                    (existingByTag[activeTag] || 0) + 1;
            }
        }
        for (var i = 0; i < pending.length; i++) {
            var entry = pending[i];
            if (entry.mapId != null && mapId != null &&
                    entry.mapId !== mapId && beamIsMapScene(scene)) {
                continue;
            }
            if (entry.tag && existingByTag[entry.tag] > 0) {
                existingByTag[entry.tag]--;
                continue;
            }
            startBeamEmitter(entry.start, entry.end, entry.spec);
        }
    }
    if (typeof DataManager !== 'undefined' &&
            DataManager.makeSaveContents) {
        var _PB_makeSaveContents = DataManager.makeSaveContents;
        DataManager.makeSaveContents = function() {
            var contents = _PB_makeSaveContents.call(this);
            var list;
            if (!beamIsMapScene(SceneManager._scene) &&
                    _beamAmbientStack.length > 0) {
                list = _beamAmbientStack[
                    _beamAmbientStack.length - 1].data;
            } else {
                list = captureAmbientBeamEmitters();
                if (list.length === 0 &&
                        _beamAmbientStack.length > 0) {
                    list = _beamAmbientStack[
                        _beamAmbientStack.length - 1].data;
                }
            }
            contents.particleBeamAmbientEmitters = {
                version: BEAM_SAVE_VERSION,
                emitters: list
            };
            return contents;
        };
        var _PB_extractSaveContents = DataManager.extractSaveContents;
        DataManager.extractSaveContents = function(contents) {
            _PB_extractSaveContents.call(this, contents);
            _beamAmbientStack = [];
            clearBeamEmitters();
            destroyAnchorOverlay();
            var entries = normalizeBeamEntries(contents ?
                contents.particleBeamAmbientEmitters : null);
            _pendingBeamAmbient = entries && entries.length > 0 ?
                {entries: entries, sceneClass: null} : null;
        };
    }

    // ================================================================
    // Bright Green Crosshair Tuning Helper (Scene_Battle)
    // ================================================================
    function destroyAnchorOverlay() {
        if (_anchorOverlay) {
            if (_anchorOverlay.parent) {
                _anchorOverlay.parent.removeChild(_anchorOverlay);
            }
            if (_anchorOverlay.bitmap && typeof _anchorOverlay.bitmap.clear === 'function') {
                // K4: MV Bitmap has no dispose(); clear() is the safe call.
                _anchorOverlay.bitmap.clear();
            }
            _anchorOverlay = null;
        }
        _anchorOverlayParent = null;
    }

    function ensureAnchorOverlay(scene) {
        if (!SHOW_ANCHOR_CROSSHAIRS || !scene) {
            destroyAnchorOverlay();
            return null;
        }
        var parent = scene._battleField || (scene._spriteset && scene._spriteset._battleField) || scene;
        if (_anchorOverlay && _anchorOverlayParent !== parent) {
            destroyAnchorOverlay();
        }
        if (!_anchorOverlay) {
            var w = (typeof Graphics !== 'undefined' && Graphics.width) ? Graphics.width : 960;
            var h = (typeof Graphics !== 'undefined' && Graphics.height) ? Graphics.height : 540;
            var bmp = new Bitmap(w, h);
            bmp.fontSize = 11;
            var sp = new Sprite(bmp);
            sp.name = 'ParticleBeams_AnchorCrosshairs';
            parent.addChild(sp);
            _anchorOverlay = sp;
            _anchorOverlayParent = parent;
        }
        return _anchorOverlay;
    }

    function drawCrosshairOnBitmap(bmp, x, y, label) {
        var ix = Math.round(x);
        var iy = Math.round(y);
        var arm = 7;
        var green = '#1be461';

        bmp.clearRect(ix - arm - 1, iy - arm - 1, (arm + 1) * 2 + 1, (arm + 1) * 2 + 1);
        bmp.fillRect(ix - arm, iy, arm * 2 + 1, 1, green);
        bmp.fillRect(ix, iy - arm, 1, arm * 2 + 1, green);
        bmp.fillRect(ix - 1, iy - 1, 3, 3, green);

        if (label) {
            bmp.textColor = green;
            bmp.drawText(label, ix + 5, iy - 12, 64, 14, 'left');
        }
    }

    function collectBattleBattlers(scene) {
        var list = [];
        var seen = [];
        function addGroup(grp) {
            if (!Array.isArray(grp)) return;
            for (var i = 0; i < grp.length; i++) {
                var b = grp[i];
                if (b && seen.indexOf(b) === -1) {
                    seen.push(b);
                    list.push(b);
                }
            }
        }
        if (typeof $gameParty !== 'undefined' && $gameParty && typeof $gameParty.battleMembers === 'function') {
            addGroup($gameParty.battleMembers());
        }
        if (typeof $gameTroop !== 'undefined' && $gameTroop && typeof $gameTroop.members === 'function') {
            addGroup($gameTroop.members());
        }
        return list;
    }

    function updateAnchorCrosshairs(scene) {
        if (!SHOW_ANCHOR_CROSSHAIRS || !scene) {
            destroyAnchorOverlay();
            return;
        }
        var overlay = ensureAnchorOverlay(scene);
        if (!overlay || !overlay.bitmap) return;

        var battlers = collectBattleBattlers(scene);
        var points = [];
        var sigParts = [];
        for (var i = 0; i < battlers.length; i++) {
            var b = battlers[i];
            if (b.isAlive && !b.isAlive()) continue;
            var anchors = getBattlerAnchors(b, scene);
            for (var key in anchors) {
                if (Object.prototype.hasOwnProperty.call(anchors, key)) {
                    var pt = anchors[key];
                    points.push({ x: pt.x, y: pt.y, key: key });
                    sigParts.push(key + ':' + Math.round(pt.x) + ',' + Math.round(pt.y));
                }
            }
        }
        // m1: full-screen bitmap clear+redraw only when a crosshair
        // actually moved (dev tuning overlay, still per-frame cost).
        var sig = sigParts.join('|');
        if (overlay._crosshairSig === sig) return;
        overlay._crosshairSig = sig;
        var bmp = overlay.bitmap;
        bmp.clear();
        for (var pi = 0; pi < points.length; pi++) {
            drawCrosshairOnBitmap(bmp, points[pi].x, points[pi].y, points[pi].key);
        }
    }

    function setShowAnchors(enabled) {
        SHOW_ANCHOR_CROSSHAIRS = !!enabled;
        if (!SHOW_ANCHOR_CROSSHAIRS) {
            destroyAnchorOverlay();
        } else if (SceneManager._scene) {
            updateAnchorCrosshairs(SceneManager._scene);
        }
    }

    // ================================================================
    // Scene_Battle & Scene Lifecycle Integration
    // ================================================================
    function resolveActionAttacker(scene, action) {
        if (action && action.attacker) return action.attacker;
        if (scene && scene._phase === 'turn_queue' && scene._activeStep && scene._activeStep.battler) {
            return scene._activeStep.battler;
        }
        return scene ? scene._currentBattler : null;
    }

    function collectActionTargets(scene, attacker, action) {
        if (action && Array.isArray(action.targets) && action.targets.length > 0) {
            return action.targets;
        }
        if (scene && scene._pendingAction && Array.isArray(scene._pendingAction.targets) && scene._pendingAction.targets.length > 0) {
            return scene._pendingAction.targets;
        }
        if (scene && typeof scene._normalizeActionTargets === 'function') {
            var norm = scene._normalizeActionTargets(attacker, action);
            if (Array.isArray(norm) && norm.length > 0) return norm;
        }
        return [];
    }

    function triggerBattleActionBeam(scene, action) {
        if (!scene) return;
        var act = action || scene._pendingAction;
        if (!act || act._beamFired) return;

        var attacker = resolveActionAttacker(scene, act);
        var spec = getBeamSpecForAction(act, attacker);
        if (!spec) return;

        var targets = collectActionTargets(scene, attacker, act);
        if (!targets || targets.length === 0) return;

        act._beamFired = true;
        var anyBeamFired = false;
        var selfScene = scene;
        var originName = spec.originAnchor || 'chest';
        var targetName = spec.targetAnchor || 'chest';
        var startPt = getBattlerPoint(attacker, selfScene, true, originName);

        for (var t = 0; t < targets.length; t++) {
            // M18: bind target per iteration; provider closures and ctx
            // getAnchor resolve after the loop.
            (function(target) {
            if (!target) return;
            var endPt = getBattlerPoint(target, selfScene, false, targetName);
            var targetAnchors = getBattlerAnchors(target, selfScene);
            var attackerAnchors = getBattlerAnchors(attacker, selfScene);

            if (spec.scriptFile) {
                var ctx = {
                    attacker:        attacker,
                    target:          target,
                    targets:         targets,
                    scene:           selfScene,
                    startPt:         startPt,
                    endPt:           endPt,
                    spec:            spec,
                    fileName:        spec.scriptFile,
                    attackerAnchors: attackerAnchors,
                    targetAnchors:   targetAnchors,
                    anchors:         targetAnchors,
                    getAnchor: function(anchorKey, fromAttacker) {
                        var who = fromAttacker ? attacker : target;
                        return getBattlerAnchor(who, selfScene, anchorKey || 'chest', !!fromAttacker);
                    }
                };
                if (runBeamFileScript(spec.scriptFile, ctx)) {
                    anyBeamFired = true;
                }
            } else {
                anyBeamFired = true;
                startBeamEmitter(
                    function() { return getBattlerPoint(attacker, selfScene, true, originName); },
                    function() { return getBattlerPoint(target, selfScene, false, targetName); },
                    spec
                );
            }
            })(targets[t]);
        }
        // m2: a failed/unloaded beam script must not consume the
        // action's beam; a later hook can retry once loaded.
        if (!anyBeamFired) act._beamFired = false;
    }

    function preloadDatabaseBeamScripts() {
        var names = [];
        var seen = Object.create(null);

        function scanList(list) {
            if (!Array.isArray(list)) return;
            for (var i = 0; i < list.length; i++) {
                var item = list[i];
                if (!item || !item.note) continue;
                var fnName = extractBeamFileName(item.note);
                var key = normalizeScriptKey(fnName);
                if (key && !seen[key]) {
                    seen[key] = true;
                    names.push(key);
                }
            }
        }

        if (typeof $dataSkills !== 'undefined') scanList($dataSkills);
        if (typeof $dataItems !== 'undefined') scanList($dataItems);
        if (typeof $dataEnemies !== 'undefined') scanList($dataEnemies);
        if (typeof $dataActors !== 'undefined') scanList($dataActors);

        if (names.length > 0) {
            preloadScripts(names);
        }
    }

    if (typeof Scene_Battle !== 'undefined' && Scene_Battle.prototype) {
        var _SB_create = Scene_Battle.prototype.create;
        if (typeof _SB_create === 'function') {
            Scene_Battle.prototype.create = function() {
                _SB_create.call(this);
                preloadDatabaseBeamScripts();
                updateAnchorCrosshairs(this);
            };
        }

        var _SB_update = Scene_Battle.prototype.update;
        if (typeof _SB_update === 'function') {
            Scene_Battle.prototype.update = function() {
                _SB_update.call(this);
                if (SceneManager._scene === this) {
                    updateAnchorCrosshairs(this);
                }
            };
        }

        var _SB_beginAction = Scene_Battle.prototype._beginAction;
        if (typeof _SB_beginAction === 'function') {
            Scene_Battle.prototype._beginAction = function(action) {
                _SB_beginAction.call(this, action);
                // m18: beam hook must never break the battle action.
                try {
                    triggerBattleActionBeam(this, action);
                } catch (beamErr) {
                    console.warn('[ParticleBeams] Beam hook error:', beamErr);
                }
            };
        }

        var _SB_updateResolvePhase = Scene_Battle.prototype.updateResolvePhase;
        if (typeof _SB_updateResolvePhase === 'function') {
            var _inBeamResolveHook = false;
            Scene_Battle.prototype.updateResolvePhase = function() {
                if (_inBeamResolveHook) {
                    return _SB_updateResolvePhase.call(this);
                }
                _inBeamResolveHook = true;
                try {
                    var startedBefore = !!this._actionStarted;
                    var ret = _SB_updateResolvePhase.call(this);
                    var stillCasting = !!(this._magicalCastState && !this._magicalCastState.completed);
                    if (!startedBefore && this._actionStarted && !stillCasting) {
                        try {
                            triggerBattleActionBeam(this, this._pendingAction);
                        } catch (beamErr) {
                            console.warn('[ParticleBeams] Beam hook error:', beamErr);
                        }
                    }
                    return ret;
                } finally {
                    _inBeamResolveHook = false;
                }
            };
        }

        var _SB_terminate = Scene_Battle.prototype.terminate;
        if (typeof _SB_terminate === 'function') {
            Scene_Battle.prototype.terminate = function() {
                clearBeamEmitters();
                destroyAnchorOverlay();
                _SB_terminate.call(this);
            };
        }
    }

    if (typeof Scene_Base !== 'undefined' && Scene_Base.prototype) {
        var _SB_baseUpdate = Scene_Base.prototype.update;
        Scene_Base.prototype.update = function() {
            _SB_baseUpdate.call(this);
            if (SceneManager._scene === this) {
                restorePendingBeamAmbient(this);
                updateBeamEmitters(this);
            }
        };
    }

    var _SceneManager_goto = SceneManager.goto;
    SceneManager.goto = function(sceneClass) {
        if (!_beamInPush) {
            var top = _beamAmbientStack[_beamAmbientStack.length - 1];
            if (top && top.sceneClass === sceneClass &&
                    top.mapId === beamCurrentMapId()) {
                _pendingBeamAmbient = {entries: top.data,
                    sceneClass: top.sceneClass};
                _beamAmbientStack.pop();
            } else if (top) {
                _beamAmbientStack = [];
                _pendingBeamAmbient = null;
            } else if (sceneClass &&
                    ((typeof Scene_Title === 'function' &&
                        sceneClass === Scene_Title) ||
                     (typeof Scene_Boot === 'function' &&
                        sceneClass === Scene_Boot) ||
                     (typeof Scene_Gameover === 'function' &&
                        sceneClass === Scene_Gameover))) {
                _pendingBeamAmbient = null;
            }
        }
        clearBeamEmitters();
        destroyAnchorOverlay();
        _SceneManager_goto.call(this, sceneClass);
    };

    var _SceneManager_push = SceneManager.push;
    SceneManager.push = function(sceneClass) {
        _beamAmbientStack.push({
            sceneClass: SceneManager._scene ?
                SceneManager._scene.constructor : null,
            mapId: beamCurrentMapId(),
            data: captureAmbientBeamEmitters()
        });
        while (_beamAmbientStack.length > MAX_BEAM_STACK) {
            _beamAmbientStack.shift();
        }
        clearBeamEmitters();
        destroyAnchorOverlay();
        _beamInPush = true;
        _SceneManager_push.call(this, sceneClass);
        _beamInPush = false;
    };

    window.ParticleBeams = {
        parseBeamNote:        parseBeamNote,
        getBeamSpecForAction: getBeamSpecForAction,
        fireBeam:             fireBeam,
        startBeamEmitter:     startBeamEmitter,
        stopBeamEmitter:      stopBeamEmitter,
        registerScript:       registerScript,
        preloadScript:        preloadScript,
        preloadScripts:       preloadScripts,
        clearScriptCache:     clearScriptCache,
        getBattlerAnchor:     getBattlerAnchor,
        getBattlerAnchors:    getBattlerAnchors,
        setShowAnchors:       setShowAnchors,
        getBeamStats:         getBeamStats,
        captureAmbientBeamEmitters: captureAmbientBeamEmitters
    };
})();