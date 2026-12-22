/*:
 * @plugindesc v1.0.0 In-game particle preset preview overlay: browse, tune, replay and export ParticlePresets configs.
 * @author Calico
 *
 * @param Export Variable ID
 * @desc Game variable receiving the exported JSON string. 0 = off (default).
 * @default 0
 *
 * @help
 * ParticlePreview.js v1.0.0
 * ===================================
 * Load order: AFTER ParticleCore.js, ParticlePresets.js and
 * BetterMovement.js (its moveByInput wrapper must wrap the movement
 * authority; WASD/QE are reserved by BetterMovement in every scene,
 * so preview keys avoid them and the core Tab/X/Z mappings).
 * ES5 / RPG Maker MV.
 * Developer tool only. No automatic skill/status hooks.
 *
 * Open from a plugin command or script call:
 *   ParticlePreview open [preset]
 *   ParticlePreview close
 *   ParticlePreview toggle
 *   ParticlePreview.open('fireflies')
 *
 * Keys while open (map movement is suspended):
 *   Left / Right   Previous / next preset
 *   R              Replay current preset with current params
 *   Space          Pause / resume preview particles
 *   T              Select next parameter
 *   + / -          Adjust selected parameter
 *   B              Cycle background: dark / light / checker / none
 *   G              Cycle anchor: player / screen / dummy
 *   P              Export config
 *   Esc            Close
 *
 * Anchor "dummy" follows the map event named exactly "Particle Dummy"
 * (falls back to screen center, noted on the panel, if absent).
 * The background panel is inserted under the ParticleCore overlay layer
 * when that container is in the scene, so particles render above it.
 * Text is drawn at final resolution on integer coordinates (no scaling).
 *
 * Parameters are multipliers over the preset base config (read via
 * ParticleCore.getPreset when available), except colorIndex:
 *   count       burstCount multiplier        (step 0.1, range 0.1-5)
 *   life        lifeMin/lifeMax multiplier   (step 0.1, range 0.1-5)
 *   speed       velocity fields multiplier   (step 0.1, range 0-5)
 *   spread      width/height/radius mult.    (step 0.1, range 0.1-5)
 *   scale       scaleStart/scaleEnd mult.    (step 0.1, range 0.1-5)
 *   opacity     opacityStart/End multiplier  (step 0.1, range 0-2)
 *   colorIndex  0 = preset colors; 1..N = fixed palette override
 *   timeScale   ParticleCore.setTimeScale(scale, previewTag) when the
 *               Phase 3 API exists (step 0.1, range 0-3); otherwise
 *               shown but inert. Space pause prefers the tag-scoped
 *               time scale and falls back to pauseParticles().
 *
 * Replay uses ParticlePresets.start(name, x, y, overrides) with a
 * continuous duration; if ParticlePresets is absent it falls back to a
 * ParticleCore.spawn burst. Navigation/replay/export play Cursor1 /
 * Decision1 system SE (AudioManager, rate-limited) as the audio cue.
 *
 * Export writes the config object to window.ParticlePreviewExport,
 * logs its JSON to the console, shows a summary line on the panel, and
 * stores the JSON string in the Export Variable ID game variable when
 * that parameter (or setParam('exportVariable', id)) is above 0.
 *
 * API (window.ParticlePreview):
 *   open(preset)  close()  toggle()  next()  previous()  replay()
 *   pauseToggle() setParam(name, value)  adjust(name, delta)
 *   setBackground(name)  setAnchor(name)  exportConfig()  getState()
 * getState() -> {open, preset, index, count, params, selectedParam,
 *   background, anchor, paused, timeScale, exportSummary, dummyFound}
 */
(function() {
    'use strict';
    if (window.ParticlePreview && window.ParticlePreview._installed) return;

    var params = (typeof PluginManager !== 'undefined' && PluginManager.parameters)
        ? PluginManager.parameters('ParticlePreview') : {};
    var TAG = 'particlepreview';
    var PARAM_DEFS = [
        { name: 'count',      step: 0.1, min: 0.1, max: 5, def: 1 },
        { name: 'life',       step: 0.1, min: 0.1, max: 5, def: 1 },
        { name: 'speed',      step: 0.1, min: 0,   max: 5, def: 1 },
        { name: 'spread',     step: 0.1, min: 0.1, max: 5, def: 1 },
        { name: 'scale',      step: 0.1, min: 0.1, max: 5, def: 1 },
        { name: 'opacity',    step: 0.1, min: 0,   max: 2, def: 1 },
        { name: 'colorIndex', step: 1,   min: 0,   max: 8, def: 0 },
        { name: 'timeScale',  step: 0.1, min: 0,   max: 3, def: 1 }
    ];
    // colorIndex 1..8: [start, mid, end]
    var PALETTES = [
        null,
        [0xf4f4f4, 0xf8bb51, 0xf65823],
        [0xf4f4f4, 0xa3d4fb, 0x3f68ea],
        [0xf4f4f4, 0xb2eec7, 0x238645],
        [0xf4f4f4, 0xf3a6b4, 0x8b29a1],
        [0xf4f4f4, 0xaeadf2, 0x27298d],
        [0xf4f4f4, 0xfbbaa4, 0xb22640],
        [0xe2f1fe, 0x97c9f0, 0x2472b0],
        [0xf4f4f4, 0xd2dce2, 0x3a4661]
    ];
    var BACKGROUNDS = ['dark', 'light', 'checker', 'none'];
    var ANCHORS = ['player', 'screen', 'dummy'];

    var _open = false;
    var _index = 0;
    var _values = {};
    var _selected = 0;
    var _background = 'dark';
    var _anchor = 'player';
    var _paused = false;
    var _pausedViaCore = false;
    var _prevTimeScale = 1;
    var _handle = null;
    var _panel = null;       // Sprite + Bitmap (text panel)
    var _bgSprite = null;    // Sprite + Bitmap (backdrop)
    var _scene = null;
    var _dirty = true;
    var _exportSummary = 'none';
    var _exportVariable = Math.max(0, Math.floor(Number(params['Export Variable ID'] || 0)) || 0);
    var _seCooldown = 0;
    var _frame = 0;
    var i;
    for (i = 0; i < PARAM_DEFS.length; i++) _values[PARAM_DEFS[i].name] = PARAM_DEFS[i].def;

    // ---------------------------------------------------------------
    // Helpers
    // ---------------------------------------------------------------
    function has(obj, key) { return Object.prototype.hasOwnProperty.call(obj, key); }
    function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
    function round2(v) { return Math.round(v * 100) / 100; }
    function core() { return window.ParticleCore || null; }
    function presets() { return window.ParticlePresets || null; }
    function paramDef(name) {
        for (var j = 0; j < PARAM_DEFS.length; j++) {
            if (PARAM_DEFS[j].name === name) return PARAM_DEFS[j];
        }
        return null;
    }
    function presetList() {
        var pp = presets();
        if (pp && pp.list) {
            try {
                var list = pp.list();
                if (list && list.length) return list;
            } catch (e) {}
        }
        var pc = core();
        if (pc && pc.listPresets) {
            try { return pc.listPresets() || []; } catch (e2) {}
        }
        return [];
    }
    function currentPreset() {
        var list = presetList();
        if (!list.length) return null;
        _index = ((_index % list.length) + list.length) % list.length;
        return list[_index];
    }
    function baseConfig(name) {
        var pc = core();
        if (!pc || !pc.getPreset || !name) return null;
        try {
            return pc.getPreset('particlepreset_' + name) || pc.getPreset(name) || null;
        } catch (e) { return null; }
    }
    function playSe(name) {
        if (_seCooldown > 0) return;
        _seCooldown = 6;
        if (typeof AudioManager !== 'undefined' && AudioManager && AudioManager.playSe) {
            try { AudioManager.playSe({ name: name, volume: 70, pitch: 100, pan: 0 }); }
            catch (e) {}
        }
    }

    // ---------------------------------------------------------------
    // Anchor resolution
    // ---------------------------------------------------------------
    function dummyEvent() {
        if (typeof $gameMap === 'undefined' || !$gameMap || !$gameMap.events) return null;
        var events = [];
        try { events = $gameMap.events() || []; } catch (e) { events = []; }
        for (var j = 0; j < events.length; j++) {
            var ev = events[j];
            if (!ev) continue;
            var name = null;
            if (ev.event) { try { var data = ev.event(); name = data ? data.name : null; } catch (e2) {} }
            if (name === 'Particle Dummy') return ev;
        }
        return null;
    }

    function anchorInfo() {
        var gw = (typeof Graphics !== 'undefined' && Graphics.width) ? Graphics.width : 816;
        var gh = (typeof Graphics !== 'undefined' && Graphics.height) ? Graphics.height : 624;
        var tw = 48, th = 48;
        if (typeof $gameMap !== 'undefined' && $gameMap) {
            if ($gameMap.tileWidth) tw = $gameMap.tileWidth();
            if ($gameMap.tileHeight) th = $gameMap.tileHeight();
        }
        if (_anchor === 'player' && typeof $gamePlayer !== 'undefined' && $gamePlayer) {
            var px = $gamePlayer._realX != null ? $gamePlayer._realX : $gamePlayer.x;
            var py = $gamePlayer._realY != null ? $gamePlayer._realY : $gamePlayer.y;
            return { x: (px || 0) * tw + tw * 0.5, y: (py || 0) * th + th,
                     follow: 'player', dummyFound: !!dummyEvent() };
        }
        if (_anchor === 'dummy') {
            var dummy = dummyEvent();
            if (dummy) {
                var dx = dummy._realX != null ? dummy._realX : dummy.x;
                var dy = dummy._realY != null ? dummy._realY : dummy.y;
                return { x: (dx || 0) * tw + tw * 0.5, y: (dy || 0) * th + th,
                         follow: dummy, dummyFound: true };
            }
            return { x: gw * 0.5, y: gh * 0.5, follow: null, dummyFound: false };
        }
        return { x: gw * 0.5, y: gh * 0.5, follow: null, dummyFound: !!dummyEvent() };
    }

    // ---------------------------------------------------------------
    // Overrides from params
    // ---------------------------------------------------------------
    function buildOverrides(name) {
        var base = baseConfig(name) || {};
        var o = { tag: TAG, duration: -1 };
        function scaled(field, mult, minVal) {
            if (base[field] != null && mult !== 1) {
                o[field] = Math.max(minVal, Math.round(Number(base[field]) * mult * 100) / 100);
            }
        }
        if (_values.count !== 1) {
            o.burstCount = Math.max(1, Math.round((Number(base.burstCount) || 2) * _values.count));
            if (base.interval != null) {
                o.interval = Math.max(1, Math.round(Number(base.interval) /
                    (_values.count > 1 ? Math.sqrt(_values.count) : _values.count)));
            }
            if (base.maxParticles != null) {
                o.maxParticles = Math.max(4, Math.round(Number(base.maxParticles) * _values.count));
            }
        }
        scaled('lifeMin', _values.life, 1);
        scaled('lifeMax', _values.life, 1);
        if (base.life != null && _values.life !== 1) {
            o.life = Math.max(1, Math.round(Number(base.life) * _values.life));
        }
        var speedFields = ['speedMin', 'speedMax', 'vxMin', 'vxMax', 'vyMin', 'vyMax'];
        for (var j = 0; j < speedFields.length; j++) {
            var f = speedFields[j];
            if (base[f] != null && _values.speed !== 1) {
                o[f] = Math.round(Number(base[f]) * _values.speed * 1000) / 1000;
            }
        }
        scaled('width', _values.spread, 1);
        scaled('height', _values.spread, 1);
        scaled('radius', _values.spread, 1);
        scaled('innerRadius', _values.spread, 0);
        scaled('scaleStart', _values.scale, 0.01);
        scaled('scaleEnd', _values.scale, 0.01);
        if (_values.opacity !== 1) {
            if (base.opacityStart != null) {
                o.opacityStart = clamp(Math.round(Number(base.opacityStart) * _values.opacity), 0, 255);
            }
            if (base.opacityEnd != null) {
                o.opacityEnd = clamp(Math.round(Number(base.opacityEnd) * _values.opacity), 0, 255);
            }
        }
        var ci = Math.floor(_values.colorIndex);
        if (ci > 0 && PALETTES[ci]) {
            o.colorStart = PALETTES[ci][0];
            o.colorMid = PALETTES[ci][1];
            o.colorEnd = PALETTES[ci][2];
        }
        return o;
    }

    function stopHandle() {
        if (_handle) {
            if (_handle.stop) { try { _handle.stop(); } catch (e) {} }
            else {
                var pp = presets();
                if (pp && pp.stop) { try { pp.stop(_handle); } catch (e2) {} }
            }
            _handle = null;
        }
        var pc = core();
        if (pc && pc.killByTag) { try { pc.killByTag(TAG); } catch (e3) {} }
    }

    function replay() {
        var name = currentPreset();
        stopHandle();
        if (!name) { _dirty = true; return false; }
        var pc = core();
        if (pc && pc.validatePreset) {
            try {
                var verdict = pc.validatePreset(name);
                if (verdict && verdict.valid === false && window.console) {
                    console.warn('[ParticlePreview] validatePreset("' + name + '"):', verdict);
                }
            } catch (e) {}
        }
        var info = anchorInfo();
        var overrides = buildOverrides(name);
        if (info.follow) overrides.follow = info.follow;
        var pp = presets();
        if (pp && pp.start) {
            try { _handle = pp.start(name, info.x, info.y, overrides); } catch (e2) { _handle = null; }
        }
        if (!_handle && pc && pc.spawn) {
            // Fallback: direct ParticleCore burst.
            var count = clamp(Math.round(16 * _values.count), 1, 80);
            var pal = PALETTES[Math.floor(_values.colorIndex)];
            for (var j = 0; j < count; j++) {
                try {
                    pc.spawn({
                        image: 'glow', tag: TAG, layer: 'overlay', space: 'screen',
                        blend: 'add', x: info.x, y: info.y,
                        shape: 'circle', radius: 40 * _values.spread,
                        life: Math.round(90 * _values.life),
                        speedMin: 0.4 * _values.speed, speedMax: 1.6 * _values.speed,
                        angleMin: -180, angleMax: 180,
                        scaleStart: 0.5 * _values.scale, scaleEnd: 0.1 * _values.scale,
                        opacityStart: clamp(Math.round(200 * _values.opacity), 0, 255),
                        opacityEnd: 0,
                        colorStart: pal ? pal[0] : 0xf4f4f4,
                        colorEnd: pal ? pal[2] : 0xa3d4fb
                    });
                } catch (e3) { break; }
            }
            _handle = { fallback: true, stop: function() {
                var c = core();
                if (c && c.killByTag) c.killByTag(TAG);
            } };
        }
        applyTimeScale();
        _dirty = true;
        return !!_handle;
    }

    // ---------------------------------------------------------------
    // Pause / time scale (guarded Phase 3 APIs)
    // ---------------------------------------------------------------
    function currentTimeScale() {
        var pc = core();
        if (pc && pc.getTimeScale) {
            try {
                var v = pc.getTimeScale(TAG);
                if (v != null && !isNaN(Number(v))) return Number(v);
            } catch (e) {}
        }
        return _paused ? 0 : _values.timeScale;
    }

    function applyTimeScale() {
        var pc = core();
        if (!pc || !pc.setTimeScale) return false;
        try {
            pc.setTimeScale(_paused ? 0 : _values.timeScale, TAG);
            return true;
        } catch (e) { return false; }
    }

    function pauseToggle() {
        var pc = core();
        if (!_paused) {
            if (pc && pc.getTimeScale) {
                try { _prevTimeScale = Number(pc.getTimeScale(TAG)); } catch (e) { _prevTimeScale = 1; }
                if (isNaN(_prevTimeScale)) _prevTimeScale = 1;
            }
            _paused = true;
            if (!applyTimeScale() && pc && pc.pauseParticles) {
                var already = false;
                if (pc.isPaused) { try { already = !!pc.isPaused(); } catch (e2) {} }
                if (!already) {
                    try { pc.pauseParticles(); _pausedViaCore = true; } catch (e3) {}
                }
            }
        } else {
            _paused = false;
            if (_pausedViaCore && pc && pc.resumeParticles) {
                try { pc.resumeParticles(); } catch (e4) {}
                _pausedViaCore = false;
            }
            applyTimeScale();
        }
        _dirty = true;
        return _paused;
    }

    function restorePauseState() {
        var pc = core();
        if (_pausedViaCore && pc && pc.resumeParticles) {
            try { pc.resumeParticles(); } catch (e) {}
            _pausedViaCore = false;
        }
        _paused = false;
        if (pc && pc.setTimeScale) {
            try { pc.setTimeScale(_prevTimeScale != null ? _prevTimeScale : 1, TAG); }
            catch (e2) {}
        }
    }

    // ---------------------------------------------------------------
    // Overlay sprites (sharp integer text, square panel)
    // ---------------------------------------------------------------
    function sceneNow() {
        return (typeof SceneManager !== 'undefined' && SceneManager) ? SceneManager._scene : null;
    }

    function makeSprite(w, h) {
        if (typeof Sprite === 'undefined' || typeof Bitmap === 'undefined') return null;
        try {
            var spr = new Sprite(new Bitmap(w, h));
            spr.x = 0; spr.y = 0;
            return spr;
        } catch (e) { return null; }
    }

    function attachOverlay() {
        var scene = sceneNow();
        if (!scene || !scene.addChild) return false;
        if (_scene === scene && _panel && _panel.parent === scene) return true;
        detachOverlay();
        var gw = (typeof Graphics !== 'undefined' && Graphics.width) ? Graphics.width : 816;
        var gh = (typeof Graphics !== 'undefined' && Graphics.height) ? Graphics.height : 624;
        _bgSprite = makeSprite(gw, gh);
        _panel = makeSprite(372, 332);
        if (!_panel) return false;
        _panel.x = 12; _panel.y = 12;
        if (_bgSprite) {
            // Insert under the ParticleCore overlay layer when possible so
            // preview particles render above the backdrop.
            var inserted = false;
            var pc = core();
            if (pc && pc.getLayerContainer && scene.addChildAt && scene.getChildIndex) {
                try {
                    var layer = pc.getLayerContainer('overlay');
                    if (layer && layer.parent === scene) {
                        scene.addChildAt(_bgSprite, scene.getChildIndex(layer));
                        inserted = true;
                    }
                } catch (e) { inserted = false; }
            }
            if (!inserted) scene.addChild(_bgSprite);
        }
        scene.addChild(_panel);
        _scene = scene;
        _dirty = true;
        return true;
    }

    function detachOverlay() {
        if (_bgSprite && _bgSprite.parent) _bgSprite.parent.removeChild(_bgSprite);
        if (_panel && _panel.parent) _panel.parent.removeChild(_panel);
        _bgSprite = null;
        _panel = null;
        _scene = null;
    }

    function drawBackground() {
        if (!_bgSprite || !_bgSprite.bitmap) return;
        var bmp = _bgSprite.bitmap;
        bmp.clear();
        if (_background === 'none') { _bgSprite.visible = false; return; }
        _bgSprite.visible = true;
        if (_background === 'dark') {
            bmp.fillRect(0, 0, bmp.width, bmp.height, 'rgba(38,43,68,0.82)');
        } else if (_background === 'light') {
            bmp.fillRect(0, 0, bmp.width, bmp.height, 'rgba(236,238,240,0.88)');
        } else if (_background === 'checker') {
            var cell = 24;
            for (var y = 0; y * cell < bmp.height; y++) {
                for (var x = 0; x * cell < bmp.width; x++) {
                    bmp.fillRect(x * cell, y * cell, cell, cell,
                        ((x + y) % 2 === 0) ? 'rgba(40,49,93,0.9)' : 'rgba(204,216,223,0.9)');
                }
            }
        }
    }

    function fmtValue(name) {
        var v = _values[name];
        if (name === 'colorIndex') return String(Math.floor(v)) + (v === 0 ? ' (preset)' : '');
        return round2(v).toFixed(2) + 'x';
    }

    function drawPanel() {
        if (!_panel || !_panel.bitmap) return;
        var bmp = _panel.bitmap;
        var list = presetList();
        var name = currentPreset() || '(no presets)';
        var info = anchorInfo();
        bmp.clear();
        bmp.fillRect(0, 0, bmp.width, bmp.height, 'rgba(38,43,70,0.92)');
        bmp.fillRect(0, 0, bmp.width, 2, '#3f63d3');
        bmp.fillRect(0, bmp.height - 2, bmp.width, 2, '#3f63d3');
        bmp.fontFace = 'GameFont, monospace';
        bmp.fontSize = 16;
        bmp.textColor = '#f4f4f4';
        bmp.outlineColor = 'rgba(38,43,68,0.85)';
        bmp.outlineWidth = 3;
        var x = 14, y = 8, lh = 22;
        function line(text, color) {
            bmp.textColor = color || '#f4f4f4';
            bmp.drawText(text, x, y, bmp.width - x * 2, lh, 'left');
            y += lh;
        }
        line('PARTICLE PREVIEW', '#a3d4fb');
        line('Preset ' + (_index + 1) + '/' + Math.max(1, list.length) + ': ' + name);
        y += 4;
        for (var j = 0; j < PARAM_DEFS.length; j++) {
            var def = PARAM_DEFS[j];
            var marker = (j === _selected) ? '> ' : '  ';
            line(marker + def.name + ': ' + fmtValue(def.name),
                 j === _selected ? '#f8bb51' : '#d7dfe5');
        }
        y += 4;
        line('Background: ' + _background + '   Anchor: ' + _anchor +
             (_anchor === 'dummy' && !info.dummyFound ? ' (dummy missing)' : ''));
        line('Paused: ' + (_paused ? 'YES' : 'no') +
             '   Time scale: ' + round2(currentTimeScale()).toFixed(2));
        line('Export: ' + _exportSummary, '#b2eec7');
        y += 4;
        line('<-> preset  R replay  Space pause', '#7d97ac');
        line('T param  +/- adjust  B bg  G anchor', '#7d97ac');
        line('P export  Esc close', '#7d97ac');
        _dirty = false;
    }

    // ---------------------------------------------------------------
    // Public API
    // ---------------------------------------------------------------
    function open(preset) {
        var list = presetList();
        if (preset) {
            var idx = list.indexOf(String(preset));
            if (idx >= 0) _index = idx;
            else if (window.console) {
                console.warn('[ParticlePreview] Unknown preset "' + preset + '".');
            }
        }
        _open = true;
        attachOverlay();
        drawBackground();
        replay();
        playSe('Decision1');
        _dirty = true;
        return getState();
    }

    function close() {
        if (!_open) return false;
        _open = false;
        stopHandle();
        restorePauseState();
        detachOverlay();
        return true;
    }

    function toggle() { return _open ? (close(), getState()) : open(); }

    function stepPreset(delta) {
        var list = presetList();
        if (!list.length) return null;
        _index = ((_index + delta) % list.length + list.length) % list.length;
        playSe('Cursor1');
        replay();
        return currentPreset();
    }
    function next() { return stepPreset(1); }
    function previous() { return stepPreset(-1); }

    function setParam(name, value) {
        if (name === 'exportVariable') {
            _exportVariable = Math.max(0, Math.floor(Number(value) || 0));
            return _exportVariable;
        }
        var def = paramDef(name);
        if (!def) return null;
        var v = Number(value);
        if (isNaN(v)) return null;
        v = clamp(v, def.min, def.max);
        if (name === 'colorIndex') v = Math.floor(v);
        else v = round2(v);
        _values[name] = v;
        if (name === 'timeScale') applyTimeScale();
        _dirty = true;
        return v;
    }

    function adjust(name, delta) {
        var def = paramDef(name);
        if (!def) return null;
        var d = (delta == null || isNaN(Number(delta))) ? def.step : Number(delta);
        var result = setParam(name, _values[name] + d);
        playSe('Cursor1');
        return result;
    }

    function setBackground(name) {
        if (BACKGROUNDS.indexOf(name) < 0) return _background;
        _background = name;
        drawBackground();
        _dirty = true;
        return _background;
    }

    function setAnchor(name) {
        if (ANCHORS.indexOf(name) < 0) return _anchor;
        _anchor = name;
        _dirty = true;
        if (_open) replay();
        return _anchor;
    }

    function exportConfig() {
        var name = currentPreset();
        var config = {
            preset: name,
            params: {},
            background: _background,
            anchor: _anchor,
            paused: _paused,
            timeScale: round2(currentTimeScale()),
            overrides: name ? buildOverrides(name) : {}
        };
        for (var j = 0; j < PARAM_DEFS.length; j++) {
            config.params[PARAM_DEFS[j].name] = _values[PARAM_DEFS[j].name];
        }
        var json = JSON.stringify(config);
        window.ParticlePreviewExport = config;
        if (window.console && console.log) console.log('[ParticlePreview] Export: ' + json);
        if (_exportVariable > 0 && typeof $gameVariables !== 'undefined' && $gameVariables &&
            $gameVariables.setValue) {
            try { $gameVariables.setValue(_exportVariable, json); } catch (e) {}
        }
        _exportSummary = String(name) + ' (' + json.length + ' chars' +
            (_exportVariable > 0 ? ', var ' + _exportVariable : '') + ')';
        playSe('Decision1');
        _dirty = true;
        return config;
    }

    function getState() {
        var list = presetList();
        var paramsCopy = {};
        for (var j = 0; j < PARAM_DEFS.length; j++) {
            paramsCopy[PARAM_DEFS[j].name] = _values[PARAM_DEFS[j].name];
        }
        return {
            open: _open,
            preset: currentPreset(),
            index: _index,
            count: list.length,
            params: paramsCopy,
            selectedParam: PARAM_DEFS[_selected].name,
            background: _background,
            anchor: _anchor,
            paused: _paused,
            timeScale: round2(currentTimeScale()),
            exportSummary: _exportSummary,
            exportVariable: _exportVariable,
            dummyFound: !!dummyEvent()
        };
    }

    // ---------------------------------------------------------------
    // Keyboard (guarded Input; custom symbols registered once).
    // MAJOR-20: A/E are BetterMovement left/pagedown and Tab is the
    // core 'tab' mapping, so the old A/E/Tab preview keys could never
    // register. Remapped to unclaimed keys: T param, G anchor,
    // P export. A key already claimed by another symbol is reported,
    // never silently skipped or stolen.
    // ---------------------------------------------------------------
    if (typeof Input !== 'undefined' && Input && Input.keyMapper) {
        var KEYMAP = {
            82: 'particlePreviewR', 84: 'particlePreviewParam',
            187: 'particlePreviewPlus', 107: 'particlePreviewPlus',
            189: 'particlePreviewMinus', 109: 'particlePreviewMinus',
            66: 'particlePreviewB', 71: 'particlePreviewAnchor',
            80: 'particlePreviewExport'
        };
        for (var code in KEYMAP) {
            if (!has(KEYMAP, code)) continue;
            if (!Input.keyMapper[code]) {
                Input.keyMapper[code] = KEYMAP[code];
            } else if (Input.keyMapper[code] !== KEYMAP[code] &&
                    window.console && console.warn) {
                console.warn('[ParticlePreview] Key code ' + code +
                    ' already mapped to "' + Input.keyMapper[code] +
                    '"; preview key "' + KEYMAP[code] + '" unavailable.');
            }
        }
    }

    function triggered(symbol) {
        return (typeof Input !== 'undefined' && Input && Input.isTriggered) &&
            Input.isTriggered(symbol);
    }

    function updateInput() {
        if (!_open) return;
        if (triggered('escape') || triggered('cancel')) { playSe('Cancel1'); close(); return; }
        if (triggered('left')) { previous(); return; }
        if (triggered('right')) { next(); return; }
        if (triggered('particlePreviewR')) { playSe('Decision1'); replay(); return; }
        if (triggered('ok')) { playSe('Cursor1'); pauseToggle(); return; } // Space = ok in MV
        if (triggered('particlePreviewParam')) {
            _selected = (_selected + 1) % PARAM_DEFS.length;
            playSe('Cursor1');
            _dirty = true;
            return;
        }
        if (triggered('particlePreviewPlus')) {
            adjust(PARAM_DEFS[_selected].name, PARAM_DEFS[_selected].step);
            return;
        }
        if (triggered('particlePreviewMinus')) {
            adjust(PARAM_DEFS[_selected].name, -PARAM_DEFS[_selected].step);
            return;
        }
        if (triggered('particlePreviewB')) {
            var bi = BACKGROUNDS.indexOf(_background);
            setBackground(BACKGROUNDS[(bi + 1) % BACKGROUNDS.length]);
            playSe('Cursor1');
            return;
        }
        if (triggered('particlePreviewAnchor')) {
            var ai = ANCHORS.indexOf(_anchor);
            setAnchor(ANCHORS[(ai + 1) % ANCHORS.length]);
            playSe('Cursor1');
            return;
        }
        if (triggered('particlePreviewExport')) { exportConfig(); return; }
    }

    function update() {
        _frame++;
        if (_seCooldown > 0) _seCooldown--;
        if (!_open) return;
        if (_scene !== sceneNow()) {
            // Scene changed under us (battle/menu): keep state, reattach
            // on the new scene only if it is a map scene; else close.
            var scene = sceneNow();
            var isMap = (typeof Scene_Map !== 'undefined') && scene instanceof Scene_Map;
            if (isMap) { attachOverlay(); drawBackground(); replay(); }
            else { close(); return; }
        }
        updateInput();
        if (_open && _dirty) { drawBackground(); drawPanel(); }
    }

    // ---------------------------------------------------------------
    // Hooks
    // ---------------------------------------------------------------
    if (typeof Scene_Base !== 'undefined' && Scene_Base.prototype) {
        var _PP_SceneBase_update = Scene_Base.prototype.update;
        Scene_Base.prototype.update = function() {
            if (_PP_SceneBase_update) _PP_SceneBase_update.call(this);
            if (sceneNow() === this) update();
        };
    }
    if (typeof Game_Player !== 'undefined' && Game_Player.prototype &&
        Game_Player.prototype.moveByInput) {
        var _PP_moveByInput = Game_Player.prototype.moveByInput;
        Game_Player.prototype.moveByInput = function() {
            if (_open) return; // preview owns the keyboard
            if (_PP_moveByInput) _PP_moveByInput.call(this);
        };
    }
    if (typeof Game_Interpreter !== 'undefined' && Game_Interpreter.prototype &&
        Game_Interpreter.prototype.pluginCommand) {
        var _PP_pluginCommand = Game_Interpreter.prototype.pluginCommand;
        Game_Interpreter.prototype.pluginCommand = function(command, args) {
            if (command === 'ParticlePreview') {
                var sub = String(args[0] || 'toggle').toLowerCase();
                if (sub === 'open') open(args[1] || null);
                else if (sub === 'close') close();
                else if (sub === 'toggle') toggle();
                else if (sub === 'next') next();
                else if (sub === 'previous' || sub === 'prev') previous();
                else if (sub === 'replay') replay();
                else if (sub === 'export') exportConfig();
                return;
            }
            if (_PP_pluginCommand) _PP_pluginCommand.call(this, command, args);
        };
    }

    window.ParticlePreview = {
        _installed: true,
        open: open,
        close: close,
        toggle: toggle,
        next: next,
        previous: previous,
        replay: replay,
        pauseToggle: pauseToggle,
        setParam: setParam,
        adjust: adjust,
        setBackground: setBackground,
        setAnchor: setAnchor,
        exportConfig: exportConfig,
        getState: getState
    };
})();
