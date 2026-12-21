/*:
 * @plugindesc v1.4.1 Magic beams, battler anchors ($anchor), bright green anchor crosshairs, and $beamFile scripts.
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
 * @desc Draw bright green (#00FF00) crosshairs on battler anchor points in Scene_Battle for tuning.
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
 * ParticleBeams.js (v1.4.1)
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
    var _activeBeamEmitters = [];
    var _registeredScripts = Object.create(null);
    var _scriptCache = Object.create(null);
    var _loadingCallbacks = Object.create(null);
    var _beamLoadWarned = Object.create(null);
    var _beamWarnedKeys = Object.create(null);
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

    function cacheCompiledScript(key, code) {
        if (!key || !code) return null;
        var runner = compileCodeToRunner(code, key);
        if (runner) {
            _scriptCache[key] = runner;
        }
        return runner;
    }

    function preloadScript(scriptName, callback) {
        var key = normalizeScriptKey(scriptName);
        if (!key) {
            if (typeof callback === 'function') callback(false);
            return;
        }
        if (_registeredScripts[key] || _scriptCache[key]) {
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
        if (_scriptCache[key]) return _scriptCache[key];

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
            if (!_beamLoadWarned[key]) {
                _beamLoadWarned[key] = true;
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
                return entry.defs;
            }
        }
        var defs = collectBattlerAnchorDefsUncached(battler);
        _anchorDefCache.push({ battler: battler, sig: sig, defs: defs });
        if (_anchorDefCache.length > 32) _anchorDefCache.shift();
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
            offsetY2:     0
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
                    default:
                        if (!_beamWarnedKeys[key]) {
                            _beamWarnedKeys[key] = true;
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
                if (!_beamWarnedKeys['anchor:' + av]) {
                    _beamWarnedKeys['anchor:' + av] = true;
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
    function fireBeam(startPt, endPt, specOrOpts, timeTick) {
        if (!window.ParticleCore || typeof window.ParticleCore.spawn !== 'function') {
            return;
        }
        var spec = {};
        for (var k in (specOrOpts || {})) {
            if (Object.prototype.hasOwnProperty.call(specOrOpts, k)) {
                spec[k] = specOrOpts[k];
            }
        }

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

        // m12: clamp beam segment count/life at the spawn site too,
        // not only in note parsing (direct API callers bypass parse).
        var count = Math.max(2, Math.min(120,
            Math.round(Number(spec.count) || DEFAULT_COUNT)));
        var life = Math.max(1, Math.min(600,
            Math.round(Number(spec.life) || DEFAULT_LIFE)));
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

            var rotVal = spec.faceVelocity ? segAngleRad : ((beamAngleDeg * Math.PI) / 180);

            window.ParticleCore.spawn({
                tag:          'beam',
                image:        spec.image || 'spark',
                frames:       spec.frames === 3 ? 3 : 1,
                frameIndex:   spec.frameIndex,
                animSpeed:    spec.animSpeed != null ? spec.animSpeed : 0.2,
                layer:        spec.layer || 'world',
                space:        spec.space || 'world',
                blend:        spec.blend || 'add',
                x:            sx,
                y:            sy,
                vx:           nx * 0.35,
                vy:           ny * 0.35,
                life:         life,
                scaleStart:   pScaleStart,
                scaleEnd:     pScaleEnd,
                opacityStart: pOpStart,
                opacityEnd:   pOpEnd,
                rotation:     rotVal * 180 / Math.PI,
                faceVelocity: !!spec.faceVelocity
            });
        }
    }

    function startBeamEmitter(startProvider, endProvider, specOrOpts) {
        var spec = specOrOpts || {};
        var handle = {
            startProvider: startProvider,
            endProvider:   endProvider,
            spec:          spec,
            delay:         Math.max(0, Math.round(isFinite(Number(spec.delay)) ? Number(spec.delay) : 0)),
            duration:      Math.max(0, Math.round(isFinite(Number(spec.duration)) ? Number(spec.duration) : 0)),
            interval:      Math.max(1, Math.round(isFinite(Number(spec.interval)) && Number(spec.interval) > 0 ? Number(spec.interval) : 2)),
            age:           0,
            timer:         0,
            active:        true
        };

        // m5: register before first fire so a provider/onSpawn
        // stop during that fire can actually stop this emitter.
        _activeBeamEmitters.push(handle);
        if (handle.delay === 0) {
            fireBeam(resolvePoint(startProvider, true), resolvePoint(endProvider, false), spec, 0);
            handle.timer = handle.interval;
        } else {
            // M22: fire once when age passes delay (timer counts only
            // after delay in updateBeamEmitters).
            handle.timer = 1;
        }

        return handle;
    }

    function stopBeamEmitter(handle) {
        if (!handle) return;
        handle.active = false;
        var idx = _activeBeamEmitters.indexOf(handle);
        if (idx >= 0) _activeBeamEmitters.splice(idx, 1);
    }

    function updateBeamEmitters(scene) {
        if (scene && typeof scene.isHitStopActive === 'function' && scene.isHitStopActive()) {
            return;
        }
        // m5: snapshot iteration. Providers are author functions and
        // may start/stop emitters (or a scene goto may clear the
        // list) mid-update; index-based splice could remove the
        // wrong handle. Removal goes through stopBeamEmitter.
        var snapshot = _activeBeamEmitters.slice();
        for (var i = 0; i < snapshot.length; i++) {
            var h = snapshot[i];
            if (!h || !h.active) {
                stopBeamEmitter(h);
                continue;
            }
            if (_activeBeamEmitters.indexOf(h) === -1) continue;
            h.age++;
            if (h.age > h.delay) {
                h.timer--;
                if (h.timer <= 0) {
                    fireBeam(resolvePoint(h.startProvider, true), resolvePoint(h.endProvider, false), h.spec, h.age);
                    h.timer = h.interval;
                }
            }
            if (!h.active) continue;
            // M22: duration 0 = single shot (immediate or delayed),
            // not removal before the delayed shot fires.
            var expired = h.duration > 0
                ? h.age >= h.delay + h.duration
                : h.age > h.delay;
            if (expired) {
                stopBeamEmitter(h);
            }
        }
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
        var green = '#00FF00';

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
                _activeBeamEmitters = [];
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
                updateBeamEmitters(this);
            }
        };
    }

    var _SceneManager_goto = SceneManager.goto;
    SceneManager.goto = function(sceneClass) {
        _activeBeamEmitters = [];
        destroyAnchorOverlay();
        _SceneManager_goto.call(this, sceneClass);
    };

    var _SceneManager_push = SceneManager.push;
    SceneManager.push = function(sceneClass) {
        _activeBeamEmitters = [];
        destroyAnchorOverlay();
        _SceneManager_push.call(this, sceneClass);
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
        setShowAnchors:       setShowAnchors
    };
})();