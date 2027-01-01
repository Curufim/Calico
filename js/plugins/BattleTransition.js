/*:
 * @plugindesc v4.0 Starfield Warp between Scene_Map and Scene_Battle.
 * Requires BattleEngine. Load order: after BattleTarget and
 * BattleBack, before TopMessageStrip and BattleEndScreen
 * (BattleEndScreen registers last and wraps finishBattle/update/
 * terminate outside this plugin). Wrapper contract: captured
 * previous methods are called through a typeof guard.
 * @author
 *
 * @param Enabled
 * @desc Enable the Starfield Warp by default. true / false
 * @default true
 *
 * @param Warp Frames
 * @desc Source-scene collapse time. Map darkens to navy, stars
 * stretch radially, and the frozen scene scales toward center.
 * 36 frames = 600ms at 60 FPS.
 * @default 36
 *
 * @param Battle Settle Frames
 * @desc Minimum opaque starfield hold while Scene_Battle fully
 * renders underneath. Reveal also waits for assets, battlers,
 * and start phase completion.
 * @default 30
 *
 * @param Map Settle Frames
 * @desc Minimum opaque starfield hold while Scene_Map fully
 * renders underneath after battle ends. Reveal also waits for
 * map assets and sprites.
 * @default 18
 *
 * @param Reveal Frames
 * @desc White center flash and target-scene expansion time.
 * Star streaks shorten and settle as the scene locks.
 * 48 frames = 800ms at 60 FPS.
 * @default 48
 *
 * @param Star Count
 * @desc Radial star streaks drawn during the warp.
 * @default 140
 *
 * @param Warp SE
 * @desc Optional SE played when the reveal flash begins.
 * @default
 *
 * @help
 * BattleTransition.js
 * ===================
 * Starfield Warp replaces the stock encounter zoom, flashes, and
 * fade, and supersedes the former Pixel Dither Dissolve:
 *
 *   1. The map freezes at encounter contact.
 *   2. The frozen map darkens toward navy #262b44 while stars
 *      appear and stretch into radial streaks.
 *   3. The map scales inward toward screen center as streaks
 *      accelerate outward.
 *   4. Scene_Battle starts underneath the opaque navy starfield.
 *   5. The battle scene is allowed to settle and render completely:
 *      assets ready, BattleBack layers ready, battler slide-in
 *      complete, battler opacity complete, and start phase finished.
 *   6. A white center flash fires and the captured battle scene
 *      expands outward from center to native size.
 *   7. Star streaks shorten, slow, and fade as the scene locks.
 *      Live battle updates pause during the captured reveal,
 *      preventing a visual jump when the native scene resumes.
 *
 * Battle end runs the same warp in reverse for victory, escape,
 * and defeat when the party can lose and return to the map:
 * battle collapses into the starfield, Scene_Map settles under
 * the opaque navy, then the map expands outward through the
 * flash while streaks settle. Defeat without can-lose still
 * goes to Scene_Gameover without the map return transition.
 *
 * Map or troop note tags:
 *   <BattleTransition: starfield>
 *   <BattleTransition: warp>
 *   <BattleTransition: starfield-warp>
 *   <BattleTransition: off>
 *   <BattleTransition: stock>
 *
 * Legacy pixel-dither tags remain accepted as aliases for the
 * current transition so authored notes keep their intent.
 * Troop tag overrides map tag. No tag uses the Enabled parameter.
 * The same tag controls both directions.
 *
 * Archived inactive transitions:
 *   js/plugins/_archive/BattleTransition_SnakeDiamondIris.js
 *   js/plugins/_archive/BattleTransition_RelicGridFracture.js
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
    var WARP_FRAMES = Math.round(numberParam('Warp Frames', 36, 8, 120));
    var BATTLE_SETTLE_FRAMES = Math.round(
        numberParam('Battle Settle Frames', 30, 6, 180)
    );
    var MAP_SETTLE_FRAMES = Math.round(
        numberParam('Map Settle Frames', 18, 6, 180)
    );
    var REVEAL_FRAMES = Math.round(numberParam('Reveal Frames', 48, 12, 180));
    var STAR_COUNT = Math.round(numberParam('Star Count', 140, 24, 320));
    var WARP_SE = String(params['Warp SE'] || params['Dissolve SE'] || '');

    var READINESS_TIMEOUT_FRAMES = 240;
    var NAVY = 0x262b44;
    var STAR_COLORS = [0xf4f4f4, 0x73eff7, 0x41a6f6, 0xffcd75];
    // Star color weights: mostly white/cyan, rare gold.
    var STAR_COLOR_WEIGHTS = [0.52, 0.80, 0.94, 1.00];
    var COLLAPSE_SCALE = 0.70;

    var pendingTransition = null;
    var flashBitmapCache = null;

    function clamp(value, min, max) {
        return Math.max(min, Math.min(max, value));
    }

    function easeInCubic(t) {
        t = clamp(t, 0, 1);
        return t * t * t;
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
                    value === 'starfield' || value === 'warp' ||
                    value === 'starfield-warp' ||
                    // Legacy aliases keep authored intent after the swap.
                    value === 'pixel' || value === 'dither' ||
                    value === 'dissolve' || value === 'pixel-dither' ||
                    value === 'pixel-dither-dissolve') {
                return 'starfield-warp';
            }
            return '';
        }
        return ENABLED ? 'starfield-warp' : '';
    }

    function captureScene(scene, hideWindows) {
        var hidden = [];
        var candidates = hideWindows
            ? [scene._windowLayer, scene._mapNameWindow, scene._fadeSprite]
            : [scene._battleTransitionOverlay];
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

    function makeStars() {
        var stars = [];
        for (var i = 0; i < STAR_COUNT; i++) {
            var roll = Math.random();
            var colorIndex = STAR_COLORS.length - 1;
            for (var c = 0; c < STAR_COLOR_WEIGHTS.length; c++) {
                if (roll <= STAR_COLOR_WEIGHTS[c]) {
                    colorIndex = c;
                    break;
                }
            }
            stars.push({
                angle: Math.random() * Math.PI * 2,
                phase: 0.04 + Math.random() * 0.96,
                speed: 0.55 + Math.random() * 0.95,
                depth: 0.35 + Math.random() * 0.65,
                bend: (Math.random() - 0.5) * 10,
                colorIndex: colorIndex
            });
        }
        return stars;
    }

    function flashBitmap() {
        if (flashBitmapCache) return flashBitmapCache;
        var size = 384;
        var bitmap = new Bitmap(size, size);
        var ctx = bitmap.context;
        var gradient = ctx.createRadialGradient(
            size * 0.5, size * 0.5, 0,
            size * 0.5, size * 0.5, size * 0.5
        );
        gradient.addColorStop(0, 'rgba(244,244,244,1)');
        gradient.addColorStop(0.28, 'rgba(115,239,247,0.55)');
        gradient.addColorStop(0.62, 'rgba(65,166,246,0.16)');
        gradient.addColorStop(1, 'rgba(65,166,246,0)');
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, size, size);
        bitmap.smooth = true;
        bitmap._setDirty();
        flashBitmapCache = bitmap;
        return bitmap;
    }

    function makeTransition(direction, result, sourceSnapshot) {
        var width = Graphics.width;
        var height = Graphics.height;
        var centerX = width * 0.5;
        var centerY = height * 0.5;
        var maxRadius = Math.sqrt(
            centerX * centerX + centerY * centerY
        );
        sourceSnapshot.smooth = true;
        return {
            style: 'starfield-warp',
            direction: direction,
            result: result,
            phase: direction === 'map-to-battle' ? 'warp-in' : 'return-warp-in',
            width: width,
            height: height,
            centerX: centerX,
            centerY: centerY,
            maxRadius: maxRadius,
            frame: 0,
            warpFrame: 0,
            warpFrames: WARP_FRAMES,
            battleSettleFrame: 0,
            mapSettleFrame: 0,
            revealFrame: 0,
            revealFrames: REVEAL_FRAMES,
            revealProgress: 0,
            warpProgress: 0,
            sourceSnapshot: sourceSnapshot,
            targetSnapshot: null,
            stars: makeStars(),
            starClock: 0,
            battleReady: direction === 'battle-to-map',
            mapReady: false,
            targetReady: false,
            readiness: null,
            readinessTimedOut: false,
            warpSePlayed: false,
            deferredFinish: null,
            deferredFinishFrame: 0
        };
    }

    function makeDisplay(transition) {
        var container = new Sprite();
        container._transition = transition;

        var source = new Sprite(transition.sourceSnapshot);
        source.anchor.x = 0.5;
        source.anchor.y = 0.5;
        source.x = transition.centerX;
        source.y = transition.centerY;
        container.addChild(source);
        container._sourceSprite = source;

        var target = new Sprite();
        target.anchor.x = 0.5;
        target.anchor.y = 0.5;
        target.x = transition.centerX;
        target.y = transition.centerY;
        target.visible = false;
        container.addChild(target);
        container._targetSprite = target;

        var navy = new PIXI.Graphics();
        container.addChild(navy);
        container._navyGraphics = navy;

        var stars = new PIXI.Graphics();
        container.addChild(stars);
        container._starGraphics = stars;

        var flash = new Sprite(flashBitmap());
        flash.anchor.x = 0.5;
        flash.anchor.y = 0.5;
        flash.x = transition.centerX;
        flash.y = transition.centerY;
        flash.blendMode = 1;
        flash.opacity = 0;
        container.addChild(flash);
        container._flashSprite = flash;

        return container;
    }

    function drawStars(transition, display, length, alpha) {
        var gfx = display._starGraphics;
        gfx.clear();
        if (alpha <= 0.003 || length <= 0) return;
        var cx = transition.centerX;
        var cy = transition.centerY;
        var maxRadius = transition.maxRadius;
        var clock = transition.starClock;
        // Batch by color, then width bucket, so lineStyle state
        // changes stay bounded regardless of star count.
        for (var c = 0; c < STAR_COLORS.length; c++) {
            for (var bucket = 0; bucket < 3; bucket++) {
                var width = bucket + 1;
                var started = false;
                for (var i = 0; i < transition.stars.length; i++) {
                    var star = transition.stars[i];
                    if (star.colorIndex !== c) continue;
                    if (Math.min(2, Math.floor(star.depth * 3)) !== bucket) {
                        continue;
                    }
                    var phase = star.phase + clock * star.speed;
                    phase = phase - Math.floor(phase);
                    var radius = 12 + phase * (maxRadius - 12);
                    var streak = length * (0.35 + star.depth * 0.85) *
                        (0.35 + phase * 0.85);
                    var tailRadius = Math.max(4, radius - streak);
                    var cos = Math.cos(star.angle);
                    var sin = Math.sin(star.angle);
                    var headX = cx + cos * radius;
                    var headY = cy + sin * radius;
                    var tailX = cx + cos * tailRadius;
                    var tailY = cy + sin * tailRadius;
                    // Quadratic Bezier span (A26): control point
                    // bowed perpendicular for a soft swirl.
                    var midRadius = (radius + tailRadius) * 0.5;
                    var bend = star.bend * (streak / 90);
                    var controlX = cx + cos * midRadius - sin * bend;
                    var controlY = cy + sin * midRadius + cos * bend;
                    if (!started) {
                        gfx.lineStyle(width, STAR_COLORS[c], alpha);
                        started = true;
                    }
                    gfx.moveTo(tailX, tailY);
                    gfx.quadraticCurveTo(controlX, controlY, headX, headY);
                }
            }
        }
        gfx.lineStyle(0);
    }

    function renderTransition(transition, display, advanceClock) {
        if (!display) return;
        var source = display._sourceSprite;
        var target = display._targetSprite;
        var navy = display._navyGraphics;
        var flash = display._flashSprite;
        var phase = transition.phase;

        var sourceScale = 1;
        var sourceOpacity = 255;
        var targetScale = COLLAPSE_SCALE;
        var targetOpacity = 0;
        var navyAlpha = 0;
        var starSpeed = 0;
        var starLength = 0;
        var starAlpha = 0;
        var flashOpacity = 0;
        var flashScale = 1;

        if (phase === 'warp-in' || phase === 'return-warp-in') {
            var t = clamp(transition.warpFrame / transition.warpFrames, 0, 1);
            var eased = easeInCubic(t);
            transition.warpProgress = eased;
            sourceScale = 1 - (1 - COLLAPSE_SCALE) * eased;
            sourceOpacity = Math.round(255 - 165 * eased);
            navyAlpha = 0.92 * easeInOutCubic(t);
            starSpeed = 0.10 + 1.55 * eased;
            starLength = 6 + 104 * eased;
            starAlpha = 0.95 * easeOutCubic(clamp(t * 1.6, 0, 1));
            flashOpacity = Math.round(190 * Math.pow(clamp((t - 0.82) / 0.18, 0, 1), 2));
            flashScale = 0.55 + 0.75 * eased;
        } else if (phase === 'battle-settle' || phase === 'map-settle') {
            transition.warpProgress = 1;
            sourceScale = COLLAPSE_SCALE;
            sourceOpacity = 0;
            navyAlpha = 1;
            starSpeed = 0.55;
            starLength = 86;
            starAlpha = 0.88;
            flashOpacity = 46;
            flashScale = 1.15;
        } else if (phase === 'reveal' || phase === 'return-reveal') {
            var rt = clamp(
                transition.revealFrame / transition.revealFrames, 0, 1
            );
            var reveal = easeOutCubic(rt);
            transition.revealProgress = reveal;
            sourceOpacity = 0;
            targetScale = COLLAPSE_SCALE + (1 - COLLAPSE_SCALE) * reveal;
            targetOpacity = Math.round(120 + 135 * reveal);
            navyAlpha = 1 - easeInOutCubic(rt);
            starSpeed = 1.45 * (1 - reveal) + 0.08;
            starLength = 104 * (1 - reveal) + 5;
            starAlpha = 0.95 * (1 - easeInOutCubic(clamp((rt - 0.25) / 0.75, 0, 1)));
            flashOpacity = Math.round(235 * Math.pow(1 - clamp(rt / 0.34, 0, 1), 2));
            flashScale = 0.8 + 1.5 * easeOutCubic(clamp(rt / 0.4, 0, 1));
        }

        source.scale.x = sourceScale;
        source.scale.y = sourceScale;
        source.opacity = sourceOpacity;
        source.visible = sourceOpacity > 0;

        if (transition.targetSnapshot &&
                target.bitmap !== transition.targetSnapshot) {
            target.bitmap = transition.targetSnapshot;
        }
        target.scale.x = targetScale;
        target.scale.y = targetScale;
        target.opacity = targetOpacity;
        target.visible = targetOpacity > 0 && !!transition.targetSnapshot;

        navy.clear();
        if (navyAlpha > 0.003) {
            navy.beginFill(NAVY, navyAlpha);
            navy.drawRect(0, 0, transition.width, transition.height);
            navy.endFill();
        }

        if (advanceClock) transition.starClock += starSpeed / 60;
        drawStars(transition, display, starLength, starAlpha);

        flash.opacity = flashOpacity;
        flash.scale.x = flashScale;
        flash.scale.y = flashScale;
        flash.visible = flashOpacity > 0;
    }

    function attachTransitionOverlay(scene, transition) {
        scene._battleTransition = transition;
        var display = scene._battleTransitionOverlay;
        if (!display || display._transition !== transition) {
            display = makeDisplay(transition);
            scene._battleTransitionOverlay = display;
        } else if (display.parent) {
            display.parent.removeChild(display);
        }
        scene.addChild(display);
        renderTransition(transition, display);
        return display;
    }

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

    function battleReadiness(scene, transition) {
        var checks = {
            settleFrames: transition.battleSettleFrame >= BATTLE_SETTLE_FRAMES,
            imagesReady: !window.ImageManager || ImageManager.isReady(),
            battleField: !!scene._battleField,
            startPhaseComplete: !!scene._phase && scene._phase !== 'start',
            battlersReady: false,
            battleBackReady: true
        };

        var sprites = scene._battlerSprites || [];
        checks.battlersReady = sprites.length > 0;
        for (var i = 0; i < sprites.length; i++) {
            var sprite = sprites[i];
            if (!sprite) continue;
            if (sprite.bitmap && sprite.bitmap.isReady && !sprite.bitmap.isReady()) {
                checks.battlersReady = false;
            }
            if (sprite.opacity < 250) checks.battlersReady = false;
        }

        if (scene._bbLayers) {
            for (var j = 0; j < scene._bbLayers.length; j++) {
                var layer = scene._bbLayers[j];
                if (layer && layer.bitmap && layer.bitmap.isReady &&
                        !layer.bitmap.isReady()) {
                    checks.battleBackReady = false;
                }
            }
        }

        checks.ready = checks.settleFrames && checks.imagesReady &&
            checks.battleField && checks.startPhaseComplete &&
            checks.battlersReady && checks.battleBackReady;
        return checks;
    }

    function mapReadiness(scene, transition) {
        var checks = {
            settleFrames: transition.mapSettleFrame >= MAP_SETTLE_FRAMES,
            imagesReady: !window.ImageManager || ImageManager.isReady(),
            mapLoaded: !!scene._mapLoaded,
            spritesetReady: !!scene._spriteset,
            playerSpriteReady: false,
            fadeClear: !scene._fadeSprite || scene._fadeSprite.opacity <= 0
        };

        var sprites = scene._spriteset
            ? scene._spriteset._characterSprites
            : null;
        if (sprites) {
            for (var i = 0; i < sprites.length; i++) {
                var sprite = sprites[i];
                if (!sprite || sprite._character !== $gamePlayer) continue;
                checks.playerSpriteReady = !sprite.bitmap ||
                    !sprite.bitmap.isReady ||
                    sprite.bitmap.isReady();
                break;
            }
        }

        checks.ready = checks.settleFrames && checks.imagesReady &&
            checks.mapLoaded && checks.spritesetReady &&
            checks.playerSpriteReady && checks.fadeClear;
        return checks;
    }

    function playWarpSe(transition) {
        if (WARP_SE && !transition.warpSePlayed) {
            AudioManager.playSe({
                name: WARP_SE,
                volume: 90,
                pitch: 100,
                pan: 0
            });
            transition.warpSePlayed = true;
        }
    }

    function beginReveal(scene, transition, timedOut) {
        var snapshot = captureScene(scene, false);
        snapshot.smooth = true;
        transition.targetSnapshot = snapshot;
        transition.phase = 'reveal';
        transition.revealFrame = 0;
        transition.revealProgress = 0;
        transition.battleReady = true;
        transition.targetReady = true;
        transition.readinessTimedOut = !!timedOut;
        renderTransition(transition, scene._battleTransitionOverlay);
        playWarpSe(transition);
    }

    function beginReturnReveal(scene, transition, timedOut) {
        var snapshot = captureScene(scene, false);
        snapshot.smooth = true;
        transition.targetSnapshot = snapshot;
        transition.phase = 'return-reveal';
        transition.revealFrame = 0;
        transition.revealProgress = 0;
        transition.mapReady = true;
        transition.targetReady = true;
        transition.readinessTimedOut = !!timedOut;
        renderTransition(transition, scene._battleTransitionOverlay);
        playWarpSe(transition);
    }

    var _BT_Scene_Map_launchBattle = Scene_Map.prototype.launchBattle;
    Scene_Map.prototype.launchBattle = function() {
        if (styleForBattle() !== 'starfield-warp') {
            if (_BT_Scene_Map_launchBattle) _BT_Scene_Map_launchBattle.call(this);
            return;
        }

        var snapshot;
        try {
            snapshot = captureScene(this, true);
        } catch (e) {
            pendingTransition = null;
            if (_BT_Scene_Map_launchBattle) _BT_Scene_Map_launchBattle.call(this);
            return;
        }

        BattleManager.saveBgmAndBgs();
        this.stopAudioOnBattleStart();
        SoundManager.playBattleStart();
        if (this._mapNameWindow) this._mapNameWindow.hide();

        pendingTransition = makeTransition('map-to-battle', null, snapshot);
        this._encounterEffectDuration = WARP_FRAMES;
        attachTransitionOverlay(this, pendingTransition);
    };

    var _BT_Scene_Map_updateEncounterEffect =
        Scene_Map.prototype.updateEncounterEffect;
    Scene_Map.prototype.updateEncounterEffect = function() {
        if (this._battleTransition && this._encounterEffectDuration > 0) {
            this._encounterEffectDuration--;
            this._battleTransition.frame++;
            this._battleTransition.warpFrame++;
            if (this._battleTransition.warpFrame >=
                    this._battleTransition.warpFrames) {
                this._battleTransition.phase = 'battle-settle';
            }
            renderTransition(
                this._battleTransition,
                this._battleTransitionOverlay,
                true
            );
            return;
        }
        if (_BT_Scene_Map_updateEncounterEffect) _BT_Scene_Map_updateEncounterEffect.call(this);
    };

    var _BT_Scene_Map_create = Scene_Map.prototype.create;
    Scene_Map.prototype.create = function() {
        if (_BT_Scene_Map_create) _BT_Scene_Map_create.call(this);
        if (pendingTransition &&
                pendingTransition.direction === 'battle-to-map') {
            this._battleTransition = pendingTransition;
        }
    };

    var _BT_Scene_Map_needsFadeIn = Scene_Map.prototype.needsFadeIn;
    Scene_Map.prototype.needsFadeIn = function() {
        if (pendingTransition &&
                pendingTransition.direction === 'battle-to-map') {
            return false;
        }
        return _BT_Scene_Map_needsFadeIn ? _BT_Scene_Map_needsFadeIn.call(this) : false;
    };

    var _BT_Scene_Map_start = Scene_Map.prototype.start;
    Scene_Map.prototype.start = function() {
        if (_BT_Scene_Map_start) _BT_Scene_Map_start.call(this);
        if (!pendingTransition ||
                pendingTransition.direction !== 'battle-to-map') {
            return;
        }
        if (this._fadeSprite) this._fadeSprite.opacity = 0;
        this.menuCalling = false;
        attachTransitionOverlay(this, pendingTransition);
    };

    var _BT_Scene_Map_update = Scene_Map.prototype.update;
    Scene_Map.prototype.update = function() {
        if (!pendingTransition ||
                pendingTransition.direction !== 'battle-to-map' ||
                this._battleTransition !== pendingTransition) {
            if (_BT_Scene_Map_update) _BT_Scene_Map_update.call(this);
            return;
        }

        if (pendingTransition.phase === 'map-settle') {
            if ($gameScreen) $gameScreen.update();
            Scene_Base.prototype.update.call(this);
            if (this._fadeSprite) this._fadeSprite.opacity = 0;
            pendingTransition.frame++;
            pendingTransition.mapSettleFrame++;
            pendingTransition.readiness =
                mapReadiness(this, pendingTransition);
            if (pendingTransition.readiness.ready) {
                beginReturnReveal(this, pendingTransition, false);
            } else if (pendingTransition.mapSettleFrame >=
                    READINESS_TIMEOUT_FRAMES) {
                beginReturnReveal(this, pendingTransition, true);
            } else {
                renderTransition(
                    pendingTransition,
                    this._battleTransitionOverlay,
                    true
                );
            }
            return;
        }

        if (pendingTransition.phase === 'return-reveal') {
            pendingTransition.frame++;
            pendingTransition.revealFrame++;
            renderTransition(
                pendingTransition,
                this._battleTransitionOverlay,
                true
            );
            if (pendingTransition.revealFrame >=
                    pendingTransition.revealFrames) {
                clearTransition(this);
            }
            return;
        }

        if (_BT_Scene_Map_update) _BT_Scene_Map_update.call(this);
    };

    var _BT_Scene_Map_terminate = Scene_Map.prototype.terminate;
    Scene_Map.prototype.terminate = function() {
        var keepForBattle = SceneManager.isNextScene(Scene_Battle);
        if (_BT_Scene_Map_terminate) _BT_Scene_Map_terminate.call(this);
        if (!keepForBattle) clearTransition(this);
        this._battleTransitionOverlay = null;
        this._battleTransition = null;
    };

    var _BT_Scene_Battle_create = Scene_Battle.prototype.create;
    Scene_Battle.prototype.create = function() {
        if (_BT_Scene_Battle_create) _BT_Scene_Battle_create.call(this);
        if (!pendingTransition ||
                pendingTransition.direction !== 'map-to-battle') return;
        pendingTransition.phase = 'battle-settle';
        attachTransitionOverlay(this, pendingTransition);
    };

    var _BT_Scene_Battle_start = Scene_Battle.prototype.start;
    Scene_Battle.prototype.start = function() {
        if (_BT_Scene_Battle_start) _BT_Scene_Battle_start.call(this);
        if (!pendingTransition ||
                pendingTransition.direction !== 'map-to-battle') return;
        pendingTransition.phase = 'battle-settle';
        attachTransitionOverlay(this, pendingTransition);
    };

    var _BT_Scene_Battle_updateStartPhase = Scene_Battle.prototype.updateStartPhase;
    Scene_Battle.prototype.updateStartPhase = function() {
        if (pendingTransition && this._battleTransition === pendingTransition &&
                pendingTransition.phase === 'battle-settle') {
            this._startAnimFrame = (this._startAnimFrame || 0) + 1;
        }
        if (_BT_Scene_Battle_updateStartPhase) _BT_Scene_Battle_updateStartPhase.call(this);
    };

    var _BT_Scene_Battle_finishBattle = Scene_Battle.prototype.finishBattle;
    Scene_Battle.prototype.finishBattle = function() {
        // BattleEndScreen exit: result screen fades out over Scene_Map,
        // return warp suppressed for this finish only.
        if (window.BattleEndScreenSuppressReturn) {
            window.BattleEndScreenSuppressReturn = false;
            if (_BT_Scene_Battle_finishBattle) _BT_Scene_Battle_finishBattle.call(this);
            return;
        }
        if (pendingTransition ||
                styleForBattle() !== 'starfield-warp' ||
                typeof _BT_Scene_Battle_finishBattle !== 'function') {
            if (_BT_Scene_Battle_finishBattle) _BT_Scene_Battle_finishBattle.call(this);
            return;
        }

        var result = this._endResult;
        if (!result) {
            if (!this._hasActiveEnemies() ||
                    ($gameTroop && typeof $gameTroop.isAllDead === 'function' &&
                    $gameTroop.isAllDead())) {
                result = 'victory';
            } else if (!this._hasActiveAllies() ||
                    ($gameParty && typeof $gameParty.isAllDead === 'function' &&
                    $gameParty.isAllDead())) {
                result = 'defeat';
            } else {
                result = 'victory';
            }
        }

        var returnsToMap = result === 'victory' || result === 'escape' ||
            (result === 'defeat' && BattleManager.canLose &&
            BattleManager.canLose());
        if (!returnsToMap) {
            if (_BT_Scene_Battle_finishBattle) _BT_Scene_Battle_finishBattle.call(this);
            return;
        }

        var snapshot;
        try {
            snapshot = captureScene(this, false);
        } catch (e) {
            if (_BT_Scene_Battle_finishBattle) _BT_Scene_Battle_finishBattle.call(this);
            return;
        }

        var scene = this;
        pendingTransition = makeTransition('battle-to-map', result, snapshot);
        pendingTransition.deferredFinish = function() {
            _BT_Scene_Battle_finishBattle.call(scene);
        };
        attachTransitionOverlay(this, pendingTransition);
    };

    var _BT_Scene_Battle_update = Scene_Battle.prototype.update;
    Scene_Battle.prototype.update = function() {
        if (!pendingTransition || this._battleTransition !== pendingTransition) {
            if (_BT_Scene_Battle_update) _BT_Scene_Battle_update.call(this);
            return;
        }

        if (pendingTransition.phase === 'reveal') {
            pendingTransition.frame++;
            pendingTransition.revealFrame++;
            renderTransition(
                pendingTransition,
                this._battleTransitionOverlay,
                true
            );
            if (pendingTransition.revealFrame >= pendingTransition.revealFrames) {
                clearTransition(this);
            }
            return;
        }

        if (pendingTransition.phase === 'return-warp-in') {
            pendingTransition.frame++;
            pendingTransition.warpFrame++;
            if (pendingTransition.warpFrame >=
                    pendingTransition.warpFrames) {
                pendingTransition.phase = 'map-settle';
                renderTransition(
                    pendingTransition,
                    this._battleTransitionOverlay,
                    true
                );
                var deferredFinish = pendingTransition.deferredFinish;
                pendingTransition.deferredFinish = null;
                if (deferredFinish) deferredFinish();
            } else {
                renderTransition(
                    pendingTransition,
                    this._battleTransitionOverlay,
                    true
                );
            }
            return;
        }

        if (pendingTransition.phase === 'map-settle') {
            pendingTransition.frame++;
            pendingTransition.deferredFinishFrame++;
            renderTransition(
                pendingTransition,
                this._battleTransitionOverlay,
                true
            );
            if (pendingTransition.deferredFinishFrame > 10) {
                clearTransition(this);
                if (_BT_Scene_Battle_update) _BT_Scene_Battle_update.call(this);
            }
            return;
        }

        if (_BT_Scene_Battle_update) _BT_Scene_Battle_update.call(this);
        pendingTransition.frame++;
        pendingTransition.battleSettleFrame++;
        pendingTransition.readiness = battleReadiness(this, pendingTransition);

        if (pendingTransition.readiness.ready) {
            beginReveal(this, pendingTransition, false);
        } else if (pendingTransition.battleSettleFrame >= READINESS_TIMEOUT_FRAMES) {
            beginReveal(this, pendingTransition, true);
        } else {
            renderTransition(
                pendingTransition,
                this._battleTransitionOverlay,
                true
            );
        }
    };

    var _BT_Scene_Battle_terminate = Scene_Battle.prototype.terminate;
    Scene_Battle.prototype.terminate = function() {
        var keepForMap = pendingTransition &&
            pendingTransition.direction === 'battle-to-map' &&
            SceneManager.isNextScene(Scene_Map);
        if (!keepForMap) {
            clearTransition(this);
        } else {
            this._battleTransitionOverlay = null;
            this._battleTransition = null;
        }
        if (_BT_Scene_Battle_terminate) _BT_Scene_Battle_terminate.call(this);
    };

    window.BattleTransition = {
        isActive: function() {
            return !!pendingTransition;
        },
        state: function() {
            if (!pendingTransition) return null;
            return {
                style: pendingTransition.style,
                direction: pendingTransition.direction,
                result: pendingTransition.result,
                phase: pendingTransition.phase,
                frame: pendingTransition.frame,
                warpFrame: pendingTransition.warpFrame,
                warpFrames: pendingTransition.warpFrames,
                warpProgress: pendingTransition.warpProgress,
                battleSettleFrame: pendingTransition.battleSettleFrame,
                battleSettleFramesRequired: BATTLE_SETTLE_FRAMES,
                mapSettleFrame: pendingTransition.mapSettleFrame,
                mapSettleFramesRequired: MAP_SETTLE_FRAMES,
                revealFrame: pendingTransition.revealFrame,
                revealFrames: pendingTransition.revealFrames,
                revealProgress: pendingTransition.revealProgress,
                starCount: pendingTransition.stars.length,
                battleReady: pendingTransition.battleReady,
                mapReady: pendingTransition.mapReady,
                targetReady: pendingTransition.targetReady,
                readiness: pendingTransition.readiness,
                readinessTimedOut: pendingTransition.readinessTimedOut,
                centerX: pendingTransition.centerX,
                centerY: pendingTransition.centerY
            };
        }
    };
})();
