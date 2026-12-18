/*:
 * @plugindesc v2.0 Relic Grid Fracture transition from Scene_Map to Scene_Battle.
 * Requires BattleEngine. Place after BattleTarget.
 * @author
 *
 * @param Enabled
 * @desc Enable the Relic Grid Fracture by default. true / false
 * @default true
 *
 * @param Freeze Frames
 * @desc Frozen map and grid formation time. 12 frames = 200ms at 60 FPS.
 * @default 12
 *
 * @param Battle Hold Frames
 * @desc Full-tile hold after Scene_Battle starts, ensuring battle rendering
 * before tiles disappear. 6 frames = 100ms at 60 FPS.
 * @default 6
 *
 * @param Tile Exit Frames
 * @desc Flip and slide duration for each tile. 24 frames = 400ms.
 * @default 24
 *
 * @param Stagger Frames
 * @desc Maximum radial stagger delay across tiles. 12 frames = 200ms.
 * @default 12
 *
 * @param Tile Size
 * @desc Square tile size in pixels. 60 gives a 16 x 9 grid at 960 x 540.
 * @default 60
 *
 * @param Fracture SE
 * @desc Optional SE played when tiles begin to flip and slide.
 * @default
 *
 * @help
 * BattleTransition.js
 * ===================
 * Relic Grid Fracture replaces the stock encounter zoom, flashes, and
 * fade:
 *
 *   1. The map image freezes at encounter contact.
 *   2. Square relic-grid seams form over the frozen map.
 *   3. Scene_Battle starts underneath the complete tile layer.
 *   4. Tiles hold briefly while the battle scene renders.
 *   5. Tiles flip and slide in staggered radial waves. Each tile gets a
 *      random cardinal direction: left, right, top, or bottom.
 *   6. Battlers slide in during tile clearance. BattleBack parallax
 *      continues underneath.
 *
 * Map or troop note tags:
 *   <BattleTransition: relic-grid>
 *   <BattleTransition: fracture>
 *   <BattleTransition: off>
 *   <BattleTransition: stock>
 *
 * Troop tag overrides map tag. No tag uses the Enabled parameter.
 * Battles started without Scene_Map keep their existing behavior.
 *
 * The former Snake Diamond Iris implementation is archived inactive at:
 *   js/plugins/_archive/BattleTransition_SnakeDiamondIris.js
 *
 * Runtime API:
 *   BattleTransition.isActive()
 *   BattleTransition.state()
 */

(function() {
    'use strict';

    var params = PluginManager.parameters('BattleTransition');

    function boolParam(name, fallback) {
        var value = params[name];
        if (value == null || value === '') return fallback;
        value = String(value).toLowerCase();
        return value === 'true' || value === '1' || value === 'yes' || value === 'on';
    }

    function numberParam(name, fallback, min, max) {
        var value = Number(params[name]);
        if (!isFinite(value)) value = fallback;
        return Math.max(min, Math.min(max, value));
    }

    var ENABLED = boolParam('Enabled', true);
    var FREEZE_FRAMES = Math.round(numberParam('Freeze Frames', 12, 1, 60));
    var BATTLE_HOLD_FRAMES = Math.round(numberParam('Battle Hold Frames', 6, 0, 60));
    var TILE_EXIT_FRAMES = Math.round(numberParam('Tile Exit Frames', 24, 6, 120));
    var STAGGER_FRAMES = Math.round(numberParam('Stagger Frames', 12, 0, 60));
    var TILE_SIZE = Math.round(numberParam('Tile Size', 60, 24, 160));
    var FRACTURE_SE = String(params['Fracture SE'] || '');

    var DIRECTIONS = [
        { name: 'left', x: -1, y: 0 },
        { name: 'right', x: 1, y: 0 },
        { name: 'top', x: 0, y: -1 },
        { name: 'bottom', x: 0, y: 1 }
    ];

    var pendingTransition = null;

    function clamp(value, min, max) {
        return Math.max(min, Math.min(max, value));
    }

    function easeOutCubic(t) {
        t = clamp(t, 0, 1);
        return 1 - Math.pow(1 - t, 3);
    }

    function easeInCubic(t) {
        t = clamp(t, 0, 1);
        return t * t * t;
    }

    function transitionNotes() {
        var troop = ($gameTroop && $gameTroop.troop) ? $gameTroop.troop() : null;
        return [troop ? troop.note : '', $dataMap ? $dataMap.note : ''];
    }

    function styleForBattle() {
        var notes = transitionNotes();
        for (var i = 0; i < notes.length; i++) {
            var match = String(notes[i] || '').match(
                /<BattleTransition(?:\s*:\s*([^>]*))?>/i
            );
            if (!match) continue;
            var value = String(match[1] || '')
                .replace(/^\s+|\s+$/g, '')
                .toLowerCase()
                .replace(/[\s_]+/g, '-');
            if (!value || value === 'on' || value === 'true' || value === '1' ||
                    value === 'relic' || value === 'grid' || value === 'fracture' ||
                    value === 'relic-grid' || value === 'relic-grid-fracture') {
                return 'relic-grid-fracture';
            }
            return '';
        }
        return ENABLED ? 'relic-grid-fracture' : '';
    }

    function playerCenter(scene) {
        var spriteset = scene ? scene._spriteset : null;
        var sprites = spriteset ? spriteset._characterSprites : null;
        if (sprites) {
            for (var i = 0; i < sprites.length; i++) {
                var sprite = sprites[i];
                if (!sprite || sprite._character !== $gamePlayer) continue;
                if (sprite.worldTransform &&
                        isFinite(sprite.worldTransform.tx) &&
                        isFinite(sprite.worldTransform.ty)) {
                    var height = sprite.height || 64;
                    return {
                        x: Math.round(sprite.worldTransform.tx),
                        y: Math.round(sprite.worldTransform.ty - height * 0.5)
                    };
                }
                break;
            }
        }
        return {
            x: Math.round($gamePlayer.screenX()),
            y: Math.round($gamePlayer.screenY() - 24)
        };
    }

    function captureMap(scene) {
        var hidden = [];
        var candidates = [scene._windowLayer, scene._mapNameWindow, scene._fadeSprite];
        for (var i = 0; i < candidates.length; i++) {
            if (candidates[i] && candidates[i].visible) {
                candidates[i].visible = false;
                hidden.push(candidates[i]);
            }
        }
        try {
            return Bitmap.snap(scene);
        } finally {
            for (var j = 0; j < hidden.length; j++) {
                hidden[j].visible = true;
            }
        }
    }

    function makeGridBitmap(width, height, cols, rows, tileSize) {
        var bitmap = new Bitmap(width, height);
        var ctx = bitmap.context;
        ctx.save();
        ctx.lineWidth = 2;
        ctx.strokeStyle = 'rgba(8, 10, 18, 0.62)';
        ctx.beginPath();
        for (var col = 1; col < cols; col++) {
            var x = Math.round(col * tileSize) + 0.5;
            ctx.moveTo(x, 0);
            ctx.lineTo(x, height);
        }
        for (var row = 1; row < rows; row++) {
            var y = Math.round(row * tileSize) + 0.5;
            ctx.moveTo(0, y);
            ctx.lineTo(width, y);
        }
        ctx.stroke();

        ctx.lineWidth = 1;
        ctx.strokeStyle = 'rgba(255, 242, 92, 0.20)';
        ctx.beginPath();
        for (var col2 = 1; col2 < cols; col2++) {
            var x2 = Math.round(col2 * tileSize) - 1.5;
            ctx.moveTo(x2, 0);
            ctx.lineTo(x2, height);
        }
        for (var row2 = 1; row2 < rows; row2++) {
            var y2 = Math.round(row2 * tileSize) - 1.5;
            ctx.moveTo(0, y2);
            ctx.lineTo(width, y2);
        }
        ctx.stroke();
        ctx.restore();
        bitmap.smooth = false;
        bitmap._setDirty();
        return bitmap;
    }

    function makeTileSpecs(width, height, center) {
        var cols = Math.ceil(width / TILE_SIZE);
        var rows = Math.ceil(height / TILE_SIZE);
        var specs = [];
        var counts = { left: 0, right: 0, top: 0, bottom: 0 };
        var maxDistance = 0;
        var col;
        var row;
        var x;
        var y;
        var w;
        var h;
        var cx;
        var cy;
        var distance;

        for (row = 0; row < rows; row++) {
            for (col = 0; col < cols; col++) {
                x = col * TILE_SIZE;
                y = row * TILE_SIZE;
                w = Math.min(TILE_SIZE, width - x);
                h = Math.min(TILE_SIZE, height - y);
                cx = x + w * 0.5;
                cy = y + h * 0.5;
                distance = Math.sqrt(
                    (cx - center.x) * (cx - center.x) +
                    (cy - center.y) * (cy - center.y)
                );
                maxDistance = Math.max(maxDistance, distance);
            }
        }

        for (row = 0; row < rows; row++) {
            for (col = 0; col < cols; col++) {
                x = col * TILE_SIZE;
                y = row * TILE_SIZE;
                w = Math.min(TILE_SIZE, width - x);
                h = Math.min(TILE_SIZE, height - y);
                cx = x + w * 0.5;
                cy = y + h * 0.5;
                distance = Math.sqrt(
                    (cx - center.x) * (cx - center.x) +
                    (cy - center.y) * (cy - center.y)
                );
                var direction = DIRECTIONS[Math.floor(Math.random() * DIRECTIONS.length)];
                var radialDelay = maxDistance > 0
                    ? (distance / maxDistance) * STAGGER_FRAMES
                    : 0;
                counts[direction.name]++;
                specs.push({
                    x: x,
                    y: y,
                    width: w,
                    height: h,
                    centerX: cx,
                    centerY: cy,
                    direction: direction,
                    delay: Math.round(radialDelay + Math.random() * 2),
                    distance: 170 + Math.random() * 150
                });
            }
        }

        return {
            cols: cols,
            rows: rows,
            specs: specs,
            directionCounts: counts
        };
    }

    function totalFrames(transition) {
        return transition.freezeFrames + transition.battleHoldFrames +
            transition.staggerFrames + 2 + transition.tileExitFrames;
    }

    function phaseForFrame(transition) {
        if (transition.frame < transition.freezeFrames) return 'freeze';
        if (transition.frame < transition.freezeFrames + transition.battleHoldFrames) {
            return 'battle-hold';
        }
        if (transition.frame < totalFrames(transition)) return 'fracture';
        return 'complete';
    }

    function Sprite_BattleTransitionTiles() {
        this.initialize.apply(this, arguments);
    }
    Sprite_BattleTransitionTiles.prototype = Object.create(Sprite.prototype);
    Sprite_BattleTransitionTiles.prototype.constructor = Sprite_BattleTransitionTiles;

    Sprite_BattleTransitionTiles.prototype.initialize = function() {
        Sprite.prototype.initialize.call(this);
        this._transition = null;
        this._tileSprites = [];
        this._gridSprite = null;
        this.visible = false;
    };

    Sprite_BattleTransitionTiles.prototype.setTransition = function(transition) {
        this._transition = transition;
        this._buildTiles();
        this.visible = !!transition;
        this.updateTransition();
    };

    Sprite_BattleTransitionTiles.prototype._buildTiles = function() {
        var transition = this._transition;
        this._tileSprites = [];
        this._gridSprite = null;
        if (!transition) return;

        for (var i = 0; i < transition.tileSpecs.length; i++) {
            var spec = transition.tileSpecs[i];
            var tile = new Sprite(transition.bitmap);
            tile.setFrame(spec.x, spec.y, spec.width, spec.height);
            tile.anchor.x = 0.5;
            tile.anchor.y = 0.5;
            tile.x = Math.round(spec.centerX);
            tile.y = Math.round(spec.centerY);
            tile.opacity = 255;
            tile.tint = 0xffffff;
            this.addChild(tile);
            this._tileSprites.push(tile);
        }

        this._gridSprite = new Sprite(transition.gridBitmap);
        this._gridSprite.opacity = 0;
        this.addChild(this._gridSprite);
    };

    Sprite_BattleTransitionTiles.prototype.updateTransition = function() {
        var transition = this._transition;
        if (!transition) {
            this.visible = false;
            return;
        }

        var frame = transition.frame;
        var exitStart = transition.freezeFrames + transition.battleHoldFrames;
        var cleared = 0;

        for (var i = 0; i < this._tileSprites.length; i++) {
            var tile = this._tileSprites[i];
            var spec = transition.tileSpecs[i];
            var localFrame = frame - exitStart - spec.delay;
            if (localFrame <= 0) {
                tile.x = Math.round(spec.centerX);
                tile.y = Math.round(spec.centerY);
                tile.scale.x = 1;
                tile.scale.y = 1;
                tile.opacity = 255;
                tile.tint = 0xffffff;
                tile.visible = true;
                continue;
            }

            var t = clamp(localFrame / transition.tileExitFrames, 0, 1);
            if (t >= 1) {
                tile.visible = false;
                tile.opacity = 0;
                cleared++;
                continue;
            }

            var flipT = clamp(t / 0.55, 0, 1);
            var flipScale = 1 - Math.sin(Math.PI * flipT) * 0.92;
            var slideT = easeInCubic((t - 0.16) / 0.84);
            var fadeT = easeInCubic((t - 0.42) / 0.58);
            var shade = Math.round(255 - Math.sin(Math.PI * flipT) * 88);

            tile.x = Math.round(spec.centerX + spec.direction.x * spec.distance * slideT);
            tile.y = Math.round(spec.centerY + spec.direction.y * spec.distance * slideT);
            tile.scale.x = spec.direction.x !== 0 ? flipScale : 1;
            tile.scale.y = spec.direction.y !== 0 ? flipScale : 1;
            tile.opacity = Math.round(255 * (1 - fadeT));
            tile.tint = (shade << 16) | (shade << 8) | shade;
            tile.visible = tile.opacity > 0;
        }

        transition.clearedTiles = cleared;

        if (this._gridSprite) {
            if (frame < transition.freezeFrames) {
                var freezeT = transition.freezeFrames > 0
                    ? frame / transition.freezeFrames
                    : 1;
                this._gridSprite.opacity = Math.round(230 * easeOutCubic(freezeT));
            } else if (frame < exitStart) {
                this._gridSprite.opacity = 230;
            } else {
                var gridFadeT = clamp((frame - exitStart) / 12, 0, 1);
                this._gridSprite.opacity = Math.round(230 * (1 - easeInCubic(gridFadeT)));
            }
            this._gridSprite.visible = this._gridSprite.opacity > 0;
        }

        this.visible = frame < totalFrames(transition);
    };

    function clearTransition(scene) {
        if (scene && scene._battleTransitionOverlay) {
            if (scene._battleTransitionOverlay.parent) {
                scene._battleTransitionOverlay.parent.removeChild(
                    scene._battleTransitionOverlay
                );
            }
            scene._battleTransitionOverlay = null;
        }
        if (scene) scene._battleTransition = null;
        pendingTransition = null;
    }

    var _BT_Scene_Map_launchBattle = Scene_Map.prototype.launchBattle;
    Scene_Map.prototype.launchBattle = function() {
        if (styleForBattle() !== 'relic-grid-fracture') {
            _BT_Scene_Map_launchBattle.call(this);
            return;
        }

        var center;
        var snapshot;
        try {
            center = playerCenter(this);
            snapshot = captureMap(this);
            snapshot.smooth = false;
        } catch (e) {
            pendingTransition = null;
            _BT_Scene_Map_launchBattle.call(this);
            return;
        }

        BattleManager.saveBgmAndBgs();
        this.stopAudioOnBattleStart();
        SoundManager.playBattleStart();
        if (this._mapNameWindow) this._mapNameWindow.hide();

        var tileData = makeTileSpecs(Graphics.width, Graphics.height, center);
        pendingTransition = {
            style: 'relic-grid-fracture',
            bitmap: snapshot,
            gridBitmap: makeGridBitmap(
                Graphics.width,
                Graphics.height,
                tileData.cols,
                tileData.rows,
                TILE_SIZE
            ),
            centerX: clamp(center.x, 0, Graphics.width),
            centerY: clamp(center.y, 0, Graphics.height),
            frame: 0,
            freezeFrames: FREEZE_FRAMES,
            battleHoldFrames: BATTLE_HOLD_FRAMES,
            tileExitFrames: TILE_EXIT_FRAMES,
            staggerFrames: STAGGER_FRAMES,
            tileSize: TILE_SIZE,
            cols: tileData.cols,
            rows: tileData.rows,
            tileSpecs: tileData.specs,
            directionCounts: tileData.directionCounts,
            clearedTiles: 0,
            fractureSePlayed: false
        };

        this._battleTransition = pendingTransition;
        this._encounterEffectDuration = FREEZE_FRAMES;
        this._battleTransitionOverlay = new Sprite_BattleTransitionTiles();
        this.addChild(this._battleTransitionOverlay);
        this._battleTransitionOverlay.setTransition(pendingTransition);
    };

    var _BT_Scene_Map_updateEncounterEffect =
        Scene_Map.prototype.updateEncounterEffect;
    Scene_Map.prototype.updateEncounterEffect = function() {
        if (this._battleTransition && this._encounterEffectDuration > 0) {
            this._encounterEffectDuration--;
            this._battleTransition.frame++;
            if (this._battleTransitionOverlay) {
                this._battleTransitionOverlay.updateTransition();
            }
            return;
        }
        _BT_Scene_Map_updateEncounterEffect.call(this);
    };

    var _BT_Scene_Map_terminate = Scene_Map.prototype.terminate;
    Scene_Map.prototype.terminate = function() {
        var keepForBattle = SceneManager.isNextScene(Scene_Battle);
        _BT_Scene_Map_terminate.call(this);
        if (!keepForBattle) clearTransition(this);
        this._battleTransitionOverlay = null;
        this._battleTransition = null;
    };

    var _BT_Scene_Battle_create = Scene_Battle.prototype.create;
    Scene_Battle.prototype.create = function() {
        _BT_Scene_Battle_create.call(this);
        if (!pendingTransition) return;
        this._battleTransition = pendingTransition;
        this._battleTransitionOverlay = new Sprite_BattleTransitionTiles();
        this.addChild(this._battleTransitionOverlay);
        this._battleTransitionOverlay.setTransition(pendingTransition);
    };

    var _BT_Scene_Battle_start = Scene_Battle.prototype.start;
    Scene_Battle.prototype.start = function() {
        _BT_Scene_Battle_start.call(this);
        if (!pendingTransition) return;
        this._battleTransition = pendingTransition;
        if (!this._battleTransitionOverlay) {
            this._battleTransitionOverlay = new Sprite_BattleTransitionTiles();
            this.addChild(this._battleTransitionOverlay);
            this._battleTransitionOverlay.setTransition(pendingTransition);
        } else {
            if (this._battleTransitionOverlay.parent) {
                this._battleTransitionOverlay.parent.removeChild(
                    this._battleTransitionOverlay
                );
            }
            this.addChild(this._battleTransitionOverlay);
            this._battleTransitionOverlay.updateTransition();
        }
    };

    var _BT_Scene_Battle_updateStartPhase = Scene_Battle.prototype.updateStartPhase;
    Scene_Battle.prototype.updateStartPhase = function() {
        if (pendingTransition && this._battleTransition === pendingTransition &&
                pendingTransition.frame <
                    pendingTransition.freezeFrames + pendingTransition.battleHoldFrames) {
            return;
        }
        _BT_Scene_Battle_updateStartPhase.call(this);
    };

    var _BT_Scene_Battle_update = Scene_Battle.prototype.update;
    Scene_Battle.prototype.update = function() {
        _BT_Scene_Battle_update.call(this);
        if (!pendingTransition || this._battleTransition !== pendingTransition) return;

        var exitStart = pendingTransition.freezeFrames +
            pendingTransition.battleHoldFrames;
        if (FRACTURE_SE && !pendingTransition.fractureSePlayed &&
                pendingTransition.frame >= exitStart) {
            AudioManager.playSe({
                name: FRACTURE_SE,
                volume: 90,
                pitch: 100,
                pan: 0
            });
            pendingTransition.fractureSePlayed = true;
        }

        pendingTransition.frame++;
        if (this._battleTransitionOverlay) {
            this._battleTransitionOverlay.updateTransition();
        }
        if (pendingTransition.frame >= totalFrames(pendingTransition)) {
            clearTransition(this);
        }
    };

    var _BT_Scene_Battle_terminate = Scene_Battle.prototype.terminate;
    Scene_Battle.prototype.terminate = function() {
        clearTransition(this);
        _BT_Scene_Battle_terminate.call(this);
    };

    window.BattleTransition = {
        isActive: function() {
            return !!pendingTransition;
        },
        state: function() {
            if (!pendingTransition) return null;
            return {
                style: pendingTransition.style,
                phase: phaseForFrame(pendingTransition),
                frame: pendingTransition.frame,
                totalFrames: totalFrames(pendingTransition),
                freezeFrames: pendingTransition.freezeFrames,
                battleHoldFrames: pendingTransition.battleHoldFrames,
                tileExitFrames: pendingTransition.tileExitFrames,
                staggerFrames: pendingTransition.staggerFrames,
                tileSize: pendingTransition.tileSize,
                cols: pendingTransition.cols,
                rows: pendingTransition.rows,
                tileCount: pendingTransition.tileSpecs.length,
                clearedTiles: pendingTransition.clearedTiles,
                directionCounts: {
                    left: pendingTransition.directionCounts.left,
                    right: pendingTransition.directionCounts.right,
                    top: pendingTransition.directionCounts.top,
                    bottom: pendingTransition.directionCounts.bottom
                },
                centerX: pendingTransition.centerX,
                centerY: pendingTransition.centerY
            };
        }
    };
})();
