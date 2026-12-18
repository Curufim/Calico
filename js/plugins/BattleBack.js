/*:
 * @plugindesc v1.0 Layered parallax battle background (far/back/mid/near)
 * with particle fog. Requires BattleEngine; ParticleAtmosphere optional.
 * @author
 *
 * @param Default Preset
 * @desc Preset used when no map/troop note tag selects one. Empty = stock battleback1/2.
 * @default
 *
 * @param Focus Shift
 * @desc Max px parallax offset from acting/target battler focus (near layer; scaled by depth).
 * @default 18
 *
 * @help
 * BattleBack.js
 * Select a preset with a map or troop note tag: <BattleBack: cliffstream>
 * Troop tag overrides map tag. No tag and no default preset keeps the
 * stock BattleEngine battleback1/battleback2 behavior.
 *
 * Layers (back to front), images in img/battlebacks/:
 *   far  - sky/clouds, full screen, drifts (configurable direction)
 *   back - optional distant layer between far and mid
 *   mid  - ground, STATIC (parallax anchor)
 *   near - foreground band (water), flows (configurable direction)
 * Far/back/near are TilingSprites: horizontal wrap, no edge gaps.
 * Fog uses ParticleAtmosphere.StartMist in front of battlers.
 *
 * Presets are defined in the PRESETS table in this file. Per preset:
 *   far/back/mid/near image names, depth factors, drift speeds
 *   (px/frame, sign = direction), fog {direction, opacity, interval}.
 * Runtime API: window.BattleBack = { presets, currentPresetName }
 */

(function() {
    'use strict';

    var params = PluginManager.parameters('BattleBack');
    var DEFAULT_PRESET = String(params['Default Preset'] || '');
    var FOCUS_SHIFT = Number(params['Focus Shift'] != null ? params['Focus Shift'] : 18);

    var PRESETS = {
        cliffstream: {
            far:  { image: 'cliffstream_far_sky',    depth: 0.25, drift:  0.12 },
            back: { image: '',                       depth: 0.45, drift:  0.05 },
            mid:  { image: 'cliffstream_mid_dirt',   depth: 0,    drift:  0 },
            near: { image: 'cliffstream_near_water', depth: 1.0,  drift: -0.55 },
            fog:  { direction: 'left', opacity: 46, interval: 110, speed: 0.22 }
        }
    };

    function presetNameForBattle() {
        var troop = ($gameTroop && $gameTroop.troop) ? $gameTroop.troop() : null;
        var notes = [troop ? troop.note : '', $dataMap ? $dataMap.note : ''];
        for (var i = 0; i < notes.length; i++) {
            var m = String(notes[i] || '').match(/<BattleBack:\s*([A-Za-z0-9_-]+)\s*>/i);
            if (m) return m[1];
        }
        return DEFAULT_PRESET;
    }

    function loadLayerBitmap(name) {
        return ImageManager.loadBitmap('img/battlebacks/', name, 0, true);
    }

    var _BB_createBattleField = Scene_Battle.prototype.createBattleField;
    Scene_Battle.prototype.createBattleField = function() {
        var name = presetNameForBattle();
        var preset = name ? PRESETS[name] : null;
        this._battleBackPresetName = preset ? name : '';
        if (!preset) {
            _BB_createBattleField.call(this);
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
                spr.move(0, 0, Graphics.width, Graphics.height);
            }
            spr._bbCfg = cfg;
            spr._bbKey = order[i];
            this._battleField.addChild(spr);
            this._bbLayers.push(spr);
        }
        this._bbFocusX = 0;
        this._bbFocusTargetX = 0;
        if (preset.fog && window.ParticleAtmosphere &&
            typeof window.ParticleAtmosphere.StartMist === 'function') {
            window.ParticleAtmosphere.StartMist(preset.fog.direction || 'left', {
                layer: 'overlay',
                opacityStart: preset.fog.opacity != null ? preset.fog.opacity : 46,
                interval: preset.fog.interval != null ? preset.fog.interval : 110,
                speed: preset.fog.speed != null ? preset.fog.speed : 0.22
            });
            this._bbFogStarted = true;
        }
    };

    var _BB_update = Scene_Battle.prototype.update;
    Scene_Battle.prototype.update = function() {
        _BB_update.call(this);
        if (!this._bbLayers) return;
        // Focus target: acting battler, else selected target, else center.
        var focusBattler = this._currentBattler || this._targetEnemy || null;
        var spr = (focusBattler && this._spriteFor) ? this._spriteFor(focusBattler) : null;
        this._bbFocusTargetX = spr
            ? Math.max(-1, Math.min(1, (spr.x - Graphics.width * 0.5) / (Graphics.width * 0.5)))
            : 0;
        // Ease focus over ~200ms (S19 standard, S20 ease-out family).
        this._bbFocusX += (this._bbFocusTargetX - this._bbFocusX) * 0.0833 * 2;
        for (var i = 0; i < this._bbLayers.length; i++) {
            var layer = this._bbLayers[i];
            var cfg = layer._bbCfg;
            if (layer instanceof TilingSprite) {
                layer.origin.x += cfg.drift || 0;
                layer.x = Math.round(-this._bbFocusX * FOCUS_SHIFT * (cfg.depth || 0));
            }
        }
    };

    var _BB_terminate = Scene_Battle.prototype.terminate;
    Scene_Battle.prototype.terminate = function() {
        if (this._bbFogStarted && window.ParticleAtmosphere &&
            typeof window.ParticleAtmosphere.stopCloudLayers === 'function') {
            window.ParticleAtmosphere.stopCloudLayers();
            this._bbFogStarted = false;
        }
        this._bbLayers = null;
        _BB_terminate.call(this);
    };

    window.BattleBack = {
        presets: PRESETS,
        currentPresetName: function() {
            var scene = SceneManager._scene;
            return scene ? (scene._battleBackPresetName || '') : '';
        }
    };
})();
