/*:
 * @plugindesc v1.3.1 Layered parallax battle background (far/back/mid/near foreground).
 * Optional battle fog uses a separate note tag. Requires BattleEngine;
 * ParticleAtmosphere and ParticlePresets optional.
 * @author
 *
 * @param Default Preset
 * @desc Preset used when no map/troop note tag selects one. Empty = stock battleback1/2.
 * @default cliffstream
 *
 * @param Focus Shift
 * @desc Max px parallax offset from acting/target battler focus (near layer; scaled by depth).
 * @default 18
 *
 * @help
 * BattleBack.js
 * Load order: below BattleEngine (Scene_Battle.createBattleField is
 * defined there and wrapped here), above BattleEndScreen (registered
 * last; its update/terminate wrap this plugin's). Wrapper contract:
 * captured previous methods are called through a typeof guard, so a
 * missing BattleEngine degrades to no layered background instead of
 * a boot crash.
 * Select a preset with a map or troop note tag: <BattleBack: cliffstream>
 * Troop tag overrides map tag. No tag and no default preset keeps the
 * stock BattleEngine battleback1/battleback2 behavior.
 *
 * Fog is independent from presets and requires its own map or troop tag:
 *   <BattleFog>
 *   <BattleFog: right>
 *   <BattleFog: left, opacity=46, interval=110, speed=0.22>
 *   <BattleFog: off>
 * Troop BattleFog tag overrides map BattleFog tag, including off.
 * No BattleFog tag means no fog, even when a BattleBack preset is active.
 * BattleFog also works with the stock battleback when no preset is active.
 * Directions: left, right, up, down, up-left, up-right, down-left,
 * down-right, or numpad directions 1, 2, 3, 4, 6, 7, 8, 9.
 * Defaults: direction=left, opacity=46, interval=110, speed=0.22.
 * Fog uses ParticleAtmosphere.StartMist in front of battlers.
 *
 * Layers, images in img/battlebacks/:
 *   far  - sky/clouds, full screen, drifts (configurable direction)
 *   back - optional distant layer between far and mid
 *   mid  - night ground, STATIC (parallax anchor)
 *   near - foreground cloud band, flows (configurable direction);
 *          rendered above party/troop battler sprites, below gauges/HUD
 * Far/back/near are TilingSprites: horizontal wrap, no edge gaps.
 *
 * Cliffstream also starts the ParticlePresets fireflies preset in two
 * sparse screen-space strips: a top strip over the sky at half the
 * bottom strip height, and a bottom strip over the near clouds. The
 * emitters stop when the battle end screen takes over (it runs its
 * own fireflies) and
 * on scene terminate.
 *
 * Presets are defined in the PRESETS table in this file. Per preset:
 *   far/back/mid/near image names, depth factors, drift speeds
 *   (px/frame, sign = direction), and optional fireflies strips.
 *   Presets do not control fog.
 * Runtime API: window.BattleBack = { presets, currentPresetName, currentFog }
 */

(function() {
    'use strict';

    var params = PluginManager.parameters('BattleBack');
    var DEFAULT_PRESET = String(params['Default Preset'] || '');
    var FOCUS_SHIFT = Number(params['Focus Shift'] != null ? params['Focus Shift'] : 18);

    var PRESETS = {
        cliffstream: {
            far:  { image: 'cliffstream_far_sky',     depth: 0.25, drift:  0.12, alphaBand: false },
            back: { image: '',                        depth: 0.45, drift:  0.05 },
            mid:  { image: 'cliffstream_mid_day',   depth: 0,    drift:  0,    alphaBand: false },
            near: { image: 'cliffstream_near_clouds', depth: 1.0,  drift: -0.15, alphaBand: false },
        },
        cliffstream_night: {
            far:  { image: '',     depth: 0.25, drift:  0.12 },
            back: { image: '',                        depth: 0.45, drift:  0.05 },
            mid:  { image: 'cliffstream_mid_night',   depth: 0,    drift:  0,    alphaBand: false },
            near: { image: '', depth: 1.0,  drift: -0.15 },
            // Sparse ambient fireflies, mostly across the top sky
            // strip and slightly fewer along the bottom cloud strip.
            // Spawn rects are centered on x/y. Top strip height is
            // half the bottom strip (36 vs 72), preserving the former
            // top edge at y=24. Both strips render on the particle
            // world layer: the top strip previously sat on the ground
            // layer with the preset pale pulse (opacity 40±150),
            // which washed out against the bright far sky and read
            // as invisible. Top overrides raise the opacity floor,
            // use palette yellow/green, seed an initial burst, and
            // narrow the wave so motes stay in the shallow band.
            fireflies: [
                { x: 480, y: 42,  width: 920, height: 36,
                  maxParticles: 18, interval: 8,  layer: 'world',
                  initialBurst: 8, waveAmp: 8,
                  opacityStart: 150, opacityEnd: 150,
                  opacityPulseAmp: 70,
                  scaleStart: 0.42, scaleEnd: 0.55,
                  colorStart: 0xffcd75, colorEnd: 0xa7f070,
                  seed: 20261224 },
                { x: 480, y: 486, width: 920, height: 72,
                  maxParticles: 12, interval: 12, layer: 'world',
                  seed: 20261225 }
            ]
        }
    };

    var DEFAULT_FOG = {
        direction: 'left',
        opacity: 46,
        interval: 110,
        speed: 0.22
    };

    var FOG_DIRECTIONS = {
        '1': true, '2': true, '3': true, '4': true,
        '6': true, '7': true, '8': true, '9': true,
        left: true, right: true, up: true, down: true,
        west: true, east: true, north: true, south: true,
        'up-left': true, 'up-right': true,
        'down-left': true, 'down-right': true,
        northwest: true, northeast: true,
        southwest: true, southeast: true
    };

    function battleNotes() {
        var troop = ($gameTroop && $gameTroop.troop) ? $gameTroop.troop() : null;
        return [troop ? troop.note : '', $dataMap ? $dataMap.note : ''];
    }

    function presetNameForBattle() {
        var notes = battleNotes();
        for (var i = 0; i < notes.length; i++) {
            var m = String(notes[i] || '').match(/<BattleBack:\s*([A-Za-z0-9_-]+)\s*>/i);
            if (m) return m[1];
        }
        return DEFAULT_PRESET;
    }

    function parseFogTag(note) {
        var m = String(note || '').match(/<BattleFog(?:\s*:\s*([^>]*))?>/i);
        if (!m) return undefined;

        var raw = String(m[1] || '').replace(/^\s+|\s+$/g, '').toLowerCase();
        if (raw === 'off' || raw === 'no' || raw === 'false' ||
            raw === 'none' || raw === '0') {
            return null;
        }

        var fog = {
            direction: DEFAULT_FOG.direction,
            opacity: DEFAULT_FOG.opacity,
            interval: DEFAULT_FOG.interval,
            speed: DEFAULT_FOG.speed
        };
        if (!raw) return fog;

        var parts = raw.split(',');
        for (var i = 0; i < parts.length; i++) {
            var part = parts[i].replace(/^\s+|\s+$/g, '');
            if (!part || part === 'on' || part === 'yes' ||
                part === 'true' || part === '1') {
                continue;
            }
            if (FOG_DIRECTIONS[part]) {
                fog.direction = part;
                continue;
            }
            var option = part.match(/^(opacity|interval|speed)\s*=\s*(-?\d+(?:\.\d+)?)$/);
            if (!option) continue;
            var value = Number(option[2]);
            if (!isFinite(value)) continue;
            if (option[1] === 'opacity') {
                fog.opacity = Math.max(0, Math.min(255, value));
            } else if (option[1] === 'interval') {
                fog.interval = Math.max(10, value);
            } else if (option[1] === 'speed') {
                fog.speed = value;
            }
        }
        return fog;
    }

    function fogForBattle() {
        var notes = battleNotes();
        for (var i = 0; i < notes.length; i++) {
            var fog = parseFogTag(notes[i]);
            if (fog !== undefined) return fog;
        }
        return null;
    }

    function startBattleFog(scene) {
        var fog = fogForBattle();
        scene._battleFog = fog;
        scene._bbFogStarted = false;
        if (!fog || !window.ParticleAtmosphere ||
            typeof window.ParticleAtmosphere.StartMist !== 'function') {
            return;
        }
        window.ParticleAtmosphere.StartMist(fog.direction, {
            layer: 'overlay',
            opacityStart: fog.opacity,
            interval: fog.interval,
            speed: fog.speed
        });
        scene._bbFogStarted = true;
    }

    var _prewarmedPresets = Object.create(null);

    function loadLayerBitmap(name) {
        return ImageManager.loadBitmap('img/battlebacks/', name, 0, true);
    }

    // Preload preset layer images during map idle so the first
    // battle does not wait on disk/decode during BattleTransition.
    function prewarmPreset(name) {
        var preset = name ? PRESETS[name] : null;
        if (!preset || _prewarmedPresets[name]) return;
        _prewarmedPresets[name] = true;
        var order = ['far', 'back', 'mid', 'near'];
        for (var i = 0; i < order.length; i++) {
            var cfg = preset[order[i]];
            if (cfg && cfg.image) loadLayerBitmap(cfg.image);
        }
    }

    function presetNameForMap() {
        var note = ($dataMap && $dataMap.note) ? String($dataMap.note) : '';
        var m = note.match(/<BattleBack:\s*([A-Za-z0-9_-]+)\s*>/i);
        return m ? m[1] : DEFAULT_PRESET;
    }

    // Ambient fireflies belong to the battleback preset, not the
    // battle: started once battler sprites exist (so the particle
    // world layer stacks above the near foreground), stopped when
    // the end screen takes over or the scene terminates. Ambient
    // priority degrades before gameplay particles under pool load.
    function stopBattleBackFireflies(scene) {
        var handles = scene ? scene._bbFireflies : null;
        if (!handles) return;
        scene._bbFireflies = null;
        for (var i = 0; i < handles.length; i++) {
            if (handles[i] && handles[i].stop) handles[i].stop();
        }
    }

    function startBattleBackFireflies(scene, preset) {
        stopBattleBackFireflies(scene);
        scene._bbFireflies = null;
        var strips = preset ? preset.fireflies : null;
        if (!strips || !strips.length || !window.ParticlePresets ||
            typeof window.ParticlePresets.start !== 'function') {
            return;
        }
        var handles = [];
        var stripOpts = ['initialBurst', 'waveAmp', 'opacityStart',
            'opacityEnd', 'opacityPulseAmp', 'scaleStart', 'scaleEnd',
            'colorStart', 'colorEnd'];
        for (var i = 0; i < strips.length; i++) {
            var strip = strips[i];
            var opts = {
                tag: 'battleback:fireflies:' + i,
                priority: 'ambient',
                layer: strip.layer || 'world',
                space: 'screen',
                depthSort: false,
                width: strip.width,
                height: strip.height,
                interval: strip.interval,
                burstCount: 1,
                maxParticles: strip.maxParticles,
                seed: strip.seed,
                audio: false
            };
            // Per-strip visual overrides only when authored, so an
            // absent key keeps the fireflies preset value instead of
            // overriding it with undefined.
            for (var j = 0; j < stripOpts.length; j++) {
                if (strip[stripOpts[j]] != null) {
                    opts[stripOpts[j]] = strip[stripOpts[j]];
                }
            }
            var handle = window.ParticlePresets.start(
                'fireflies', strip.x, strip.y, opts);
            if (handle) handles.push(handle);
        }
        scene._bbFireflies = handles.length ? handles : null;
    }

    // Near is a foreground layer: keep it immediately above the highest
    // party/troop battler sprite in _battleField. Gauges, hearts, particle
    // world layer and scene HUD added after battlers therefore stay above it.
    // Reasserted from update so a battler sprite added later (summon/re-add)
    // cannot end up covering the foreground band.
    // C1: one pass over the display list per frame (battler sprites
    // carry a flag refreshed only when the sprite roster identity
    // or length changes) instead of one indexOf scan per battler.
    // The settled fast path validates scalars only: near still at
    // its cached index, roster/child counts unchanged, and no
    // flagged battler above near in the tail scan.
    function refreshBattlerFlags(scene, sprites) {
        var prev = scene._bbFlaggedSprites || null;
        var i;
        if (prev) {
            for (i = 0; i < prev.length; i++) {
                if (prev[i]) prev[i]._bbIsBattler = false;
            }
        }
        var snapshot = [];
        for (i = 0; i < sprites.length; i++) {
            if (sprites[i]) sprites[i]._bbIsBattler = true;
            snapshot.push(sprites[i]);
        }
        scene._bbFlaggedSprites = snapshot;
        scene._bbFlaggedSource = sprites;
    }
    function placeNearAboveBattlers(scene) {
        var near = scene ? scene._bbNearLayer : null;
        var field = scene ? scene._battleField : null;
        if (!near || !field || !field.children) return;
        var sprites = scene._battlerSprites;
        if (!sprites) return;
        var rosterStale = scene._bbFlaggedSource !== sprites ||
            !scene._bbFlaggedSprites ||
            scene._bbFlaggedSprites.length !== sprites.length;
        if (!rosterStale) {
            // In-place roster replacement (same array/length)
            // also invalidates flags: ~7 scalar compares.
            for (var r = 0; r < sprites.length; r++) {
                if (scene._bbFlaggedSprites[r] !== sprites[r]) {
                    rosterStale = true;
                    break;
                }
            }
        }
        if (rosterStale) {
            refreshBattlerFlags(scene, sprites);
            scene._bbNearIndex = -1;
        }
        var children = field.children;
        var cached = scene._bbNearIndex;
        if (near.parent === field && cached >= 0 &&
                children[cached] === near &&
                scene._bbNearChildCount === children.length) {
            // Settled unless a battler was re-added above near
            // without changing the child count (remove+add).
            var settled = true;
            for (var t = cached + 1; t < children.length; t++) {
                if (children[t] && children[t]._bbIsBattler) {
                    settled = false;
                    break;
                }
            }
            if (settled) return;
        }
        var topBattlerIndex = -1;
        var nearIndex = -1;
        for (var i = 0; i < children.length; i++) {
            var child = children[i];
            if (child === near) nearIndex = i;
            else if (child && child._bbIsBattler) {
                topBattlerIndex = i;
            }
        }
        if (topBattlerIndex < 0) {
            if (near.parent !== field) field.addChild(near);
            scene._bbNearIndex = children.length - 1;
            scene._bbNearChildCount = children.length;
            return;
        }
        if (nearIndex === topBattlerIndex + 1) {
            scene._bbNearIndex = nearIndex;
            scene._bbNearChildCount = children.length;
            return;
        }
        if (near.parent) near.parent.removeChild(near);
        // Removal above the battlers shifts their indices; recompute
        // in one pass (placement changes are event-rate, not settled).
        topBattlerIndex = -1;
        for (var j = 0; j < children.length; j++) {
            if (children[j] && children[j]._bbIsBattler) {
                topBattlerIndex = j;
            }
        }
        var insertAt = Math.min(topBattlerIndex + 1, children.length);
        field.addChildAt(near, insertAt);
        scene._bbNearIndex = insertAt;
        scene._bbNearChildCount = children.length;
    }

    // C4 overdraw: authored layers are full-screen canvases whose
    // visible alpha occupies one horizontal band (near clouds:
    // bottom ~102px of 540). Once a layer bitmap is ready, crop
    // the sprite frame to its alpha band exactly once (cached on
    // the bitmap, shared across battles): rows outside the band
    // are fully transparent, so the rendered image is identical
    // while the GPU rasterizes only the band. Tiling layers are
    // cropped only when the bitmap height equals the screen
    // height, so vertical tiling repetition cannot change.
    function alphaBandOf(bmp) {
        if (bmp._bbAlphaBand !== undefined) return bmp._bbAlphaBand;
        var band = null;
        try {
            var ctx = bmp._context;
            if (ctx && bmp.width > 0 && bmp.height > 0) {
                var data = ctx.getImageData(0, 0,
                    bmp.width, bmp.height).data;
                var top = -1, bottom = -1;
                var rowBytes = bmp.width * 4;
                for (var y = 0; y < bmp.height; y++) {
                    var rowOff = y * rowBytes + 3;
                    var any = false;
                    for (var x = 0; x < bmp.width; x++) {
                        if (data[rowOff + x * 4] > 0) {
                            any = true;
                            break;
                        }
                    }
                    if (any) {
                        if (top < 0) top = y;
                        bottom = y;
                    }
                }
                if (top >= 0) band = { top: top, height: bottom - top + 1 };
            }
        } catch (e) {
            band = null;
        }
        bmp._bbAlphaBand = band;
        return band;
    }
    function applyAlphaBand(layer, bmp, band) {
        if (!band || band.height >= bmp.height) return;
        if (layer._bbIsTiling) {
            if (bmp.height !== Graphics.height) return;
            layer.setFrame(0, band.top, bmp.width, band.height);
            layer.move(layer.x, band.top, Graphics.width, band.height);
        } else {
            layer.setFrame(0, band.top, bmp.width, band.height);
            layer.y = band.top;
        }
    }
    function cropLayerToAlphaBand(layer) {
        if (layer._bbBandCropped) return;
        var cfg = layer._bbCfg;
        // Full-bleed layers skip getImageData completely.
        if (cfg && cfg.alphaBand === false) {
            layer._bbBandCropped = true;
            return;
        }
        var bmp = layer.bitmap;
        if (!bmp || !bmp.isReady || !bmp.isReady() ||
                bmp.width <= 0 || bmp.height <= 0) return;
        if (cfg && cfg.alphaBand && typeof cfg.alphaBand === 'object') {
            layer._bbBandCropped = true;
            applyAlphaBand(layer, bmp, cfg.alphaBand);
            return;
        }
        // Defer fallback full-screen getImageData behind solid white
        // while BattleTransition is actively animating streaks.
        if (window.BattleTransition &&
                typeof BattleTransition.isActive === 'function' &&
                BattleTransition.isActive() &&
                typeof BattleTransition.state === 'function') {
            var bt = BattleTransition.state();
            if (bt && bt.phase !== 'reveal' && (bt.whiteAlpha || 0) < 0.999) {
                return;
            }
        }
        layer._bbBandCropped = true;
        applyAlphaBand(layer, bmp, alphaBandOf(bmp));
    }

    var _BB_createBattleField = Scene_Battle.prototype.createBattleField;
    Scene_Battle.prototype.createBattleField = function() {
        var name = presetNameForBattle();
        var preset = name ? PRESETS[name] : null;
        this._battleBackPresetName = preset ? name : '';
        stopBattleBackFireflies(this);
        this._bbLayers = null;
        this._bbNearLayer = null;
        this._bbNearIndex = -1;
        this._bbNearChildCount = -1;
        this._bbFlaggedSource = null;
        this._bbFogStarted = false;
        if (!preset) {
            if (_BB_createBattleField) _BB_createBattleField.call(this);
            startBattleFog(this);
            return;
        }
        this._battleField = new BattleField();
        this.addChild(this._battleField);
        this._bbLayers = [];
        var order = ['far', 'back', 'mid', 'near'];
        for (var i = 0; i < order.length; i++) {
            var cfg = preset[order[i]];
            if (!cfg || !cfg.image) continue;
            var bmp = loadLayerBitmap(cfg.image);
            var spr;
            if (order[i] === 'mid') {
                spr = new Sprite(bmp); // static anchor, no tiling needed
            } else {
                spr = new TilingSprite(bmp);
                if (window.CalicoPixelGrid &&
                        window.CalicoPixelGrid.continuousParallax) {
                    window.CalicoPixelGrid.continuousParallax(spr);
                }
                spr.move(0, 0, Graphics.width, Graphics.height);
            }
            spr._bbCfg = cfg;
            spr._bbKey = order[i];
            spr._bbIsTiling = (spr instanceof TilingSprite);
            if (order[i] === 'near') {
                // Deferred: inserted above battler sprites once they exist
                // (createBattlerSprites wrapper / update reassert below).
                this._bbNearLayer = spr;
            } else {
                this._battleField.addChild(spr);
            }
            this._bbLayers.push(spr);
        }
        this._bbFocusX = 0;
        this._bbFocusTargetX = 0;
        this._bbFocusInitialized = false;
        placeNearAboveBattlers(this);
        startBattleFog(this);
    };

    var _BB_createBattlerSprites = Scene_Battle.prototype.createBattlerSprites;
    Scene_Battle.prototype.createBattlerSprites = function() {
        if (_BB_createBattlerSprites) _BB_createBattlerSprites.call(this);
        placeNearAboveBattlers(this);
        var preset = this._battleBackPresetName
            ? PRESETS[this._battleBackPresetName] : null;
        if (preset) startBattleBackFireflies(this, preset);
    };

    var _BB_update = Scene_Battle.prototype.update;
    Scene_Battle.prototype.update = function() {
        if (_BB_update) _BB_update.call(this);
        // BattleEndScreen runs its own whole-screen fireflies;
        // the battleback strips stop instead of doubling density.
        if (this._battleEndScreen) stopBattleBackFireflies(this);
        if (!this._bbLayers) return;
        placeNearAboveBattlers(this);
        // Focus target: acting battler, else selected target, else
        // center. Use the battler's stable formation home, never its
        // live sprite x: panel slide, dash travel/return, recoil and
        // intro motion are presentation transients and must not drag
        // the near foreground layer with them (N97-N99).
        // Phase 04: selected target is derived payload
        // (_targetPool[_targetIndex]); no duplicate latch.
        var focusBattler = this._currentBattler ||
            (Array.isArray(this._targetPool) &&
             this._targetPool[this._targetIndex]) || null;
        // C2: _spriteFor is a roster scan; reuse the resolved
        // sprite while the focus battler identity is unchanged.
        var spr = null;
        if (focusBattler) {
            if (this._bbFocusBattler === focusBattler &&
                    this._bbFocusSprite &&
                    this._bbFocusSprite._battler === focusBattler) {
                spr = this._bbFocusSprite;
            } else if (this._spriteFor) {
                spr = this._spriteFor(focusBattler);
                this._bbFocusBattler = focusBattler;
                this._bbFocusSprite = spr;
            }
        }
        var focusHomeX = spr
            ? (spr._targetX != null ? spr._targetX : spr.x)
            : Graphics.width * 0.5;
        this._bbFocusTargetX = spr
            ? Math.max(-1, Math.min(1,
                (focusHomeX - Graphics.width * 0.5) /
                (Graphics.width * 0.5)))
            : 0;
        if (!this._bbFocusInitialized) {
            // Snap the first focus sample instead of sweeping from
            // center during battle start (N98).
            this._bbFocusX = this._bbFocusTargetX;
            this._bbFocusInitialized = true;
        } else {
            // Slow ambient ease (~0.5s settle): focus changes read as
            // parallax, not as the foreground being pushed.
            // C3: snap when settled so sub-pixel drift stops.
            var diff = this._bbFocusTargetX - this._bbFocusX;
            if (Math.abs(diff) < 0.001) {
                this._bbFocusX = this._bbFocusTargetX;
            } else {
                this._bbFocusX += diff * 0.035;
            }
        }
        for (var i = 0; i < this._bbLayers.length; i++) {
            var layer = this._bbLayers[i];
            var cfg = layer._bbCfg;
            if (!layer._bbBandCropped) cropLayerToAlphaBand(layer);
            if (layer._bbIsTiling) {
                if (cfg.drift) layer.origin.x += cfg.drift;
                var layerBmp = layer.bitmap;
                if (layerBmp && layerBmp.width > 0 &&
                        (layer.origin.x >= layerBmp.width ||
                         layer.origin.x <= -layerBmp.width)) {
                    // Bounded phase preserves fractional precision
                    // during long battles; drift speed is unchanged.
                    // Wrap only out of range (identical result).
                    layer.origin.x %= layerBmp.width;
                }
                var layerX = -this._bbFocusX * FOCUS_SHIFT *
                    (cfg.depth || 0);
                if (layer.x !== layerX) layer.x = layerX;
            }
        }
    };

    var _BB_terminate = Scene_Battle.prototype.terminate;
    Scene_Battle.prototype.terminate = function() {
        stopBattleBackFireflies(this);
        if (this._bbFogStarted && window.ParticleAtmosphere &&
            typeof window.ParticleAtmosphere.stopCloudLayers === 'function') {
            window.ParticleAtmosphere.stopCloudLayers();
            this._bbFogStarted = false;
        }
        this._battleFog = null;
        this._bbLayers = null;
        this._bbNearLayer = null;
        this._bbFocusBattler = null;
        this._bbFocusSprite = null;
        this._bbFlaggedSprites = null;
        this._bbFlaggedSource = null;
        if (_BB_terminate) _BB_terminate.call(this);
    };

    if (typeof Scene_Map !== 'undefined' && Scene_Map.prototype &&
            typeof Scene_Map.prototype.start === 'function') {
        var _BB_Scene_Map_start = Scene_Map.prototype.start;
        Scene_Map.prototype.start = function() {
            _BB_Scene_Map_start.call(this);
            var presetName = presetNameForMap();
            if (presetName && !_prewarmedPresets[presetName]) {
                if (typeof setTimeout === 'function') {
                    setTimeout(function() { prewarmPreset(presetName); }, 100);
                } else {
                    prewarmPreset(presetName);
                }
            }
        };
    }

    window.BattleBack = {
        presets: PRESETS,
        prewarmPreset: prewarmPreset,
        currentPresetName: function() {
            var scene = SceneManager._scene;
            return scene ? (scene._battleBackPresetName || '') : '';
        },
        currentFog: function() {
            var scene = SceneManager._scene;
            var fog = scene ? scene._battleFog : null;
            if (!fog) return null;
            return {
                direction: fog.direction,
                opacity: fog.opacity,
                interval: fog.interval,
                speed: fog.speed
            };
        }
    };
})();
