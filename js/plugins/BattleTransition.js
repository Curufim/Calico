/*:
 * @plugindesc v1.0 Snake Diamond Iris transition from Scene_Map to Scene_Battle.
 * Requires BattleEngine. Place after BattleTarget.
 * @author
 *
 * @param Enabled
 * @desc Enable the Snake Diamond Iris by default. true / false
 * @default true
 *
 * @param Anticipation Frames
 * @desc Map-side diamond formation time. 12 frames = 200ms at 60 FPS.
 * @default 12
 *
 * @param Reveal Frames
 * @desc Battle-side diamond expansion time. 30 frames = 500ms at 60 FPS.
 * @default 30
 *
 * @param Initial Radius
 * @desc Vertical diamond radius in pixels when Scene_Battle begins.
 * @default 54
 *
 * @param Aspect Ratio
 * @desc Diamond horizontal radius divided by vertical radius.
 * @default 1.45
 *
 * @param Snake Thickness
 * @desc Yellow snake thickness in pixels.
 * @default 4
 *
 * @param Brightness
 * @desc Brightness percentage for the frozen map outside the diamond.
 * @default 58
 *
 * @param Grayscale
 * @desc Grayscale percentage for the frozen map outside the diamond.
 * @default 72
 *
 * @param Reveal SE
 * @desc Optional SE played when the battle reveal begins. Empty = none.
 * @default
 *
 * @help
 * BattleTransition.js
 * ===================
 * Replaces the stock encounter zoom, flashes, and fade with a Snake
 * Diamond Iris:
 *
 *   1. A yellow snake forms a small diamond around the player on the map.
 *   2. The frozen map outside the diamond darkens and desaturates.
 *   3. Scene_Battle appears inside the diamond.
 *   4. Two yellow snakes chase around the expanding diamond edge until
 *      the battle scene fills the screen.
 *
 * Battler slide-in overlaps the reveal. Battle input remains in the
 * existing start phase until that slide-in completes.
 *
 * Map or troop note tags:
 *   <BattleTransition: snake-diamond>
 *   <BattleTransition: off>
 *   <BattleTransition: stock>
 *
 * Troop tag overrides map tag. No tag uses the Enabled parameter.
 * Battles started without Scene_Map keep their existing behavior.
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
    var ANTICIPATION_FRAMES = Math.round(numberParam('Anticipation Frames', 12, 1, 60));
    var REVEAL_FRAMES = Math.round(numberParam('Reveal Frames', 30, 1, 120));
    var INITIAL_RADIUS = numberParam('Initial Radius', 54, 8, 240);
    var ASPECT_RATIO = numberParam('Aspect Ratio', 1.45, 0.75, 2.5);
    var SNAKE_THICKNESS = Math.round(numberParam('Snake Thickness', 4, 1, 12));
    var BRIGHTNESS = numberParam('Brightness', 58, 0, 100);
    var GRAYSCALE = numberParam('Grayscale', 72, 0, 100);
    var REVEAL_SE = String(params['Reveal SE'] || '');

    var SNAKE_HEAD_RGB = [255, 242, 92];
    var SNAKE_TAIL_RGB = [255, 190, 0];
    var pendingTransition = null;

    function clamp(value, min, max) {
        return Math.max(min, Math.min(max, value));
    }

    function easeOutCubic(t) {
        t = clamp(t, 0, 1);
        return 1 - Math.pow(1 - t, 3);
    }

    function easeInOutCubic(t) {
        t = clamp(t, 0, 1);
        return t < 0.5
            ? 4 * t * t * t
            : 1 - Math.pow(-2 * t + 2, 3) / 2;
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
                    value === 'snake' || value === 'diamond' || value === 'iris' ||
                    value === 'snake-diamond' || value === 'snake-diamond-iris') {
                return 'snake-diamond';
            }
            return '';
        }
        return ENABLED ? 'snake-diamond' : '';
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

    function processSnapshot(snapshot) {
        var bitmap = new Bitmap(snapshot.width, snapshot.height);
        var ctx = bitmap.context;
        ctx.save();
        ctx.filter = 'grayscale(' + GRAYSCALE + '%) brightness(' + BRIGHTNESS + '%) contrast(105%)';
        var filterSupported = ctx.filter && ctx.filter !== 'none';
        ctx.drawImage(snapshot.canvas, 0, 0);
        ctx.restore();

        ctx.save();
        ctx.globalCompositeOperation = 'source-atop';
        ctx.fillStyle = filterSupported
            ? 'rgba(8, 10, 22, 0.16)'
            : 'rgba(4, 7, 16, 0.52)';
        ctx.fillRect(0, 0, bitmap.width, bitmap.height);
        ctx.restore();

        bitmap.smooth = false;
        bitmap._setDirty();
        return bitmap;
    }

    function coverRadius(centerX, centerY, width, height) {
        var corners = [
            [0, 0], [width, 0], [0, height], [width, height]
        ];
        var radius = 0;
        for (var i = 0; i < corners.length; i++) {
            var needed = Math.abs(corners[i][0] - centerX) / ASPECT_RATIO +
                Math.abs(corners[i][1] - centerY);
            radius = Math.max(radius, needed);
        }
        return radius + SNAKE_THICKNESS * 2;
    }

    function radiusForFrame(transition) {
        if (transition.frame <= transition.anticipationFrames) {
            var anticipationT = transition.frame / transition.anticipationFrames;
            return transition.initialRadius * easeOutCubic(anticipationT);
        }
        var revealT = (transition.frame - transition.anticipationFrames) /
            transition.revealFrames;
        return transition.initialRadius +
            (transition.coverRadius - transition.initialRadius) *
            easeInOutCubic(revealT);
    }

    function diamondPoints(transition, radius) {
        var cx = transition.centerX;
        var cy = transition.centerY;
        var rx = Math.round(radius * ASPECT_RATIO);
        var ry = Math.round(radius);
        return [
            { x: cx, y: cy - ry },
            { x: cx + rx, y: cy },
            { x: cx, y: cy + ry },
            { x: cx - rx, y: cy }
        ];
    }

    function pointOnDiamond(points, distance) {
        var lengths = [];
        var perimeter = 0;
        for (var i = 0; i < 4; i++) {
            var a = points[i];
            var b = points[(i + 1) % 4];
            var length = Math.sqrt(
                (b.x - a.x) * (b.x - a.x) +
                (b.y - a.y) * (b.y - a.y)
            );
            lengths.push(length);
            perimeter += length;
        }
        if (perimeter <= 0) return { x: points[0].x, y: points[0].y, perimeter: 0 };

        distance = ((distance % perimeter) + perimeter) % perimeter;
        for (var j = 0; j < 4; j++) {
            if (distance <= lengths[j] || j === 3) {
                var p1 = points[j];
                var p2 = points[(j + 1) % 4];
                var t = lengths[j] > 0 ? distance / lengths[j] : 0;
                return {
                    x: p1.x + (p2.x - p1.x) * t,
                    y: p1.y + (p2.y - p1.y) * t,
                    perimeter: perimeter
                };
            }
            distance -= lengths[j];
        }
        return { x: points[0].x, y: points[0].y, perimeter: perimeter };
    }

    function drawSnake(ctx, transition, points, headDistance, alphaScale) {
        var first = pointOnDiamond(points, headDistance);
        var perimeter = first.perimeter;
        if (perimeter <= 0) return;

        var length = clamp(perimeter * 0.16, 64, 220);
        var step = Math.max(2, Math.floor(SNAKE_THICKNESS / 2));
        var segments = Math.max(8, Math.floor(length / step));

        for (var pass = 0; pass < 2; pass++) {
            for (var i = segments; i >= 0; i--) {
                var tailT = segments > 0 ? i / segments : 0;
                var point = pointOnDiamond(points, headDistance - i * step);
                var size = pass === 0 ? SNAKE_THICKNESS + 2 : SNAKE_THICKNESS;
                var x = Math.round(point.x - size * 0.5);
                var y = Math.round(point.y - size * 0.5);
                if (pass === 0) {
                    ctx.fillStyle = 'rgba(24, 18, 0, ' +
                        ((1 - tailT * 0.75) * 0.55 * alphaScale).toFixed(3) + ')';
                } else {
                    var r = Math.round(SNAKE_HEAD_RGB[0] +
                        (SNAKE_TAIL_RGB[0] - SNAKE_HEAD_RGB[0]) * tailT);
                    var g = Math.round(SNAKE_HEAD_RGB[1] +
                        (SNAKE_TAIL_RGB[1] - SNAKE_HEAD_RGB[1]) * tailT);
                    var b = Math.round(SNAKE_HEAD_RGB[2] +
                        (SNAKE_TAIL_RGB[2] - SNAKE_HEAD_RGB[2]) * tailT);
                    var alpha = (1 - tailT * 0.85) * alphaScale;
                    ctx.fillStyle = 'rgba(' + r + ',' + g + ',' + b + ',' +
                        alpha.toFixed(3) + ')';
                }
                ctx.fillRect(x, y, size, size);
            }
        }
    }

    function Sprite_BattleTransitionIris() {
        this.initialize.apply(this, arguments);
    }
    Sprite_BattleTransitionIris.prototype = Object.create(Sprite.prototype);
    Sprite_BattleTransitionIris.prototype.constructor = Sprite_BattleTransitionIris;

    Sprite_BattleTransitionIris.prototype.initialize = function() {
        Sprite.prototype.initialize.call(this);
        this.bitmap = new Bitmap(Graphics.width, Graphics.height);
        this.bitmap.smooth = false;
        this._transition = null;
        this.visible = false;
    };

    Sprite_BattleTransitionIris.prototype.setTransition = function(transition) {
        this._transition = transition;
        this.visible = !!transition;
        this.redraw();
    };

    Sprite_BattleTransitionIris.prototype.redraw = function() {
        var transition = this._transition;
        if (!transition || !this.bitmap) {
            this.visible = false;
            return;
        }

        var width = Graphics.width;
        var height = Graphics.height;
        if (this.bitmap.width !== width || this.bitmap.height !== height) {
            this.bitmap.resize(width, height);
            this.bitmap.smooth = false;
        }

        var totalFrames = transition.anticipationFrames + transition.revealFrames;
        if (transition.frame >= totalFrames) {
            this.visible = false;
            return;
        }

        var radius = radiusForFrame(transition);
        transition.radius = radius;
        var points = diamondPoints(transition, radius);
        var ctx = this.bitmap.context;

        ctx.save();
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(transition.bitmap.canvas, 0, 0, width, height);

        ctx.globalCompositeOperation = 'destination-out';
        ctx.beginPath();
        ctx.moveTo(points[0].x, points[0].y);
        ctx.lineTo(points[1].x, points[1].y);
        ctx.lineTo(points[2].x, points[2].y);
        ctx.lineTo(points[3].x, points[3].y);
        ctx.closePath();
        ctx.fill();

        ctx.globalCompositeOperation = 'source-over';
        var fadeFrames = 6;
        var remaining = totalFrames - transition.frame;
        var alphaScale = remaining < fadeFrames ? remaining / fadeFrames : 1;
        var perimeter = pointOnDiamond(points, 0).perimeter;
        var headDistance = perimeter * ((transition.frame * 0.018) % 1);
        drawSnake(ctx, transition, points, headDistance, alphaScale);
        drawSnake(ctx, transition, points, headDistance + perimeter * 0.5, alphaScale);
        ctx.restore();

        this.bitmap._setDirty();
        this.visible = true;
        this.opacity = 255;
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
        if (styleForBattle() !== 'snake-diamond') {
            _BT_Scene_Map_launchBattle.call(this);
            return;
        }

        var center;
        var processed;
        try {
            center = playerCenter(this);
            processed = processSnapshot(captureMap(this));
        } catch (e) {
            pendingTransition = null;
            _BT_Scene_Map_launchBattle.call(this);
            return;
        }

        BattleManager.saveBgmAndBgs();
        this.stopAudioOnBattleStart();
        SoundManager.playBattleStart();
        if (this._mapNameWindow) this._mapNameWindow.hide();

        pendingTransition = {
            style: 'snake-diamond',
            bitmap: processed,
            centerX: clamp(center.x, 0, Graphics.width),
            centerY: clamp(center.y, 0, Graphics.height),
            frame: 0,
            anticipationFrames: ANTICIPATION_FRAMES,
            revealFrames: REVEAL_FRAMES,
            initialRadius: INITIAL_RADIUS,
            coverRadius: coverRadius(
                clamp(center.x, 0, Graphics.width),
                clamp(center.y, 0, Graphics.height),
                Graphics.width,
                Graphics.height
            ),
            radius: 0,
            revealSePlayed: false
        };

        this._battleTransition = pendingTransition;
        this._encounterEffectDuration = ANTICIPATION_FRAMES;
        this._battleTransitionOverlay = new Sprite_BattleTransitionIris();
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
                this._battleTransitionOverlay.redraw();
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
        this._battleTransitionOverlay = new Sprite_BattleTransitionIris();
        this.addChild(this._battleTransitionOverlay);
        this._battleTransitionOverlay.setTransition(pendingTransition);
    };

    var _BT_Scene_Battle_start = Scene_Battle.prototype.start;
    Scene_Battle.prototype.start = function() {
        _BT_Scene_Battle_start.call(this);
        if (!pendingTransition) return;
        this._battleTransition = pendingTransition;
        if (!this._battleTransitionOverlay) {
            this._battleTransitionOverlay = new Sprite_BattleTransitionIris();
            this.addChild(this._battleTransitionOverlay);
            this._battleTransitionOverlay.setTransition(pendingTransition);
        } else {
            if (this._battleTransitionOverlay.parent) {
                this._battleTransitionOverlay.parent.removeChild(
                    this._battleTransitionOverlay
                );
            }
            this.addChild(this._battleTransitionOverlay);
            this._battleTransitionOverlay.redraw();
        }
        if (REVEAL_SE && !pendingTransition.revealSePlayed) {
            AudioManager.playSe({
                name: REVEAL_SE,
                volume: 90,
                pitch: 100,
                pan: 0
            });
            pendingTransition.revealSePlayed = true;
        }
    };

    var _BT_Scene_Battle_update = Scene_Battle.prototype.update;
    Scene_Battle.prototype.update = function() {
        _BT_Scene_Battle_update.call(this);
        if (!pendingTransition || this._battleTransition !== pendingTransition) return;

        pendingTransition.frame++;
        var totalFrames = pendingTransition.anticipationFrames +
            pendingTransition.revealFrames;
        if (this._battleTransitionOverlay) {
            this._battleTransitionOverlay.redraw();
        }
        if (pendingTransition.frame >= totalFrames) {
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
                frame: pendingTransition.frame,
                anticipationFrames: pendingTransition.anticipationFrames,
                revealFrames: pendingTransition.revealFrames,
                centerX: pendingTransition.centerX,
                centerY: pendingTransition.centerY,
                radius: pendingTransition.radius,
                coverRadius: pendingTransition.coverRadius
            };
        }
    };
})();
