/*:
 * @plugindesc v3.1 Pixel Dither Dissolve between Scene_Map and Scene_Battle.
 * Requires BattleEngine. Load order: after BattleTarget and
 * BattleBack, before TopMessageStrip and BattleEndScreen
 * (BattleEndScreen registers last and wraps finishBattle/update/
 * terminate outside this plugin). Wrapper contract: captured
 * previous methods are called through a typeof guard.
 * @author
 *
 * @param Enabled
 * @desc Enable the Pixel Dither Dissolve by default. true / false
 * @default true
 *
 * @param Pixelate Frames
 * @desc Source-scene pixelation time through sizes 1, 2, 4, 8, 16.
 * 18 frames = 300ms at 60 FPS.
 * @default 18
 *
 * @param Battle Settle Frames
 * @desc Minimum opaque hold while Scene_Battle fully renders underneath.
 * Reveal also waits for assets, battlers, and start phase completion.
 * @default 30
 *
 * @param Map Settle Frames
 * @desc Minimum opaque hold while Scene_Map fully renders underneath
 * after battle ends. Reveal also waits for map assets and sprites.
 * @default 18
 *
 * @param Reveal Frames
 * @desc Bayer dither reveal and reverse pixel-size time.
 * 120 frames = 2.0s at 60 FPS (registered value; MAJOR-06 sync).
 * @default 120
 *
 * @param Dither Block
 * @desc Bayer dither block size in pixels. 4 gives fine detailed pattern.
 * @default 4
 *
 * @param Wave Strength
 * @desc Radial Bayer wave delay from player position, percent.
 * @default 22
 *
 * @param Dissolve SE
 * @desc Optional SE played when the Bayer reveal begins.
 * @default
 *
 * @help
 * BattleTransition.js
 * ===================
 * Pixel Dither Dissolve replaces the stock encounter zoom, flashes, and
 * fade:
 *
 *   1. The map freezes at encounter contact.
 *   2. Map pixel size increases through integer steps: 1, 2, 4, 8, 16.
 *      Adjacent steps crossfade briefly for fluid motion while every
 *      rendered block remains an exact integer size.
 *   3. Scene_Battle starts underneath the opaque 16px map layer.
 *   4. The battle scene is allowed to settle and render completely:
 *      assets ready, BattleBack layers ready, battler slide-in complete,
 *      battler opacity complete, and start phase finished.
 *   5. Only then is the battle scene captured and shown.
 *   6. An 8x8 Bayer dither removes map blocks in a radial patterned wave
 *      from the player position. Battle blocks appear through the reverse
 *      pattern while pixel size returns through 16, 8, 4, 2, 1.
 *   7. Live battle updates pause during the captured reveal, preventing a
 *      visual jump when the native-resolution scene resumes.
 *
 * Battle end runs the opposite effect for victory, escape, and defeat
 * when the party can lose and return to the map:
 *
 *   1. The battle image freezes after the normal end outro.
 *   2. Battle pixel size increases through 1, 2, 4, 8, 16.
 *   3. Rewards, callback, and map audio restoration run underneath the
 *      opaque 16px battle layer as Scene_Map starts.
 *   4. Scene_Map settles and renders completely underneath.
 *   5. Only then is the map captured and shown through the reverse Bayer
 *      pattern while pixel size returns through 16, 8, 4, 2, 1.
 *   6. Live map updates pause during the captured reveal, then resume at
 *      native resolution without a visual jump.
 *
 * Defeat without can-lose still goes to Scene_Gameover without the map
 * return transition.
 *
 * Map or troop note tags:
 *   <BattleTransition: pixel-dither>
 *   <BattleTransition: dither>
 *   <BattleTransition: dissolve>
 *   <BattleTransition: off>
 *   <BattleTransition: stock>
 *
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
    var PIXELATE_FRAMES = Math.round(numberParam('Pixelate Frames', 18, 5, 90));
    var BATTLE_SETTLE_FRAMES = Math.round(
        numberParam('Battle Settle Frames', 30, 6, 180)
    );
    var MAP_SETTLE_FRAMES = Math.round(
        numberParam('Map Settle Frames', 18, 6, 180)
    );
    var REVEAL_FRAMES = Math.round(numberParam('Reveal Frames', 42, 12, 180));
    var DITHER_BLOCK = Math.round(numberParam('Dither Block', 4, 2, 16));
    var WAVE_STRENGTH = numberParam('Wave Strength', 22, 0, 60) / 100;
    var DISSOLVE_SE = String(params['Dissolve SE'] || '');

    var PIXEL_SIZES = [1, 2, 4, 8, 16];
    var BAYER_8 = [
        [ 0, 32,  8, 40,  2, 34, 10, 42],
        [48, 16, 56, 24, 50, 18, 58, 26],
        [12, 44,  4, 36, 14, 46,  6, 38],
        [60, 28, 52, 20, 62, 30, 54, 22],
        [ 3, 35, 11, 43,  1, 33,  9, 41],
        [51, 19, 59, 27, 49, 17, 57, 25],
        [15, 47,  7, 39, 13, 45,  5, 37],
        [63, 31, 55, 23, 61, 29, 53, 21]
    ];
    var MASK_RINGS = 18;
    var READINESS_TIMEOUT_FRAMES = 240;

    var pendingTransition = null;
    var maskTileCache = {};

    function clamp(value, min, max) {
        return Math.max(min, Math.min(max, value));
    }

    function easeInOutCubic(t) {
        t = clamp(t, 0, 1);
        return t < 0.5
            ? 4 * t * t * t
            : 1 - Math.pow(-2 * t + 2, 3) / 2;
    }

    function easeOutCubic(t) {
        t = clamp(t, 0, 1);
        return 1 - Math.pow(1 - t, 3);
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
                    value === 'pixel' || value === 'dither' || value === 'dissolve' ||
                    value === 'pixel-dither' || value === 'pixel-dither-dissolve') {
                return 'pixel-dither-dissolve';
            }
            return '';
        }
        return ENABLED ? 'pixel-dither-dissolve' : '';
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

    function gradeForSize(size, isBattle) {
        var depth = Math.log(size) / Math.log(2);
        var contrast = 100 + depth * (isBattle ? 2.2 : 3.0);
        var saturation = 100 - depth * (isBattle ? 3.5 : 4.5);
        var brightness = 100 - depth * (isBattle ? 1.2 : 2.0);
        return 'contrast(' + contrast.toFixed(1) + '%) saturate(' +
            saturation.toFixed(1) + '%) brightness(' + brightness.toFixed(1) + '%)';
    }

    function pixelateBitmap(snapshot, size, isBattle) {
        var width = snapshot.width;
        var height = snapshot.height;
        var bitmap = new Bitmap(width, height);
        var ctx = bitmap.context;
        ctx.save();
        ctx.filter = gradeForSize(size, isBattle);
        if (size <= 1) {
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(snapshot.canvas, 0, 0);
        } else {
            var smallWidth = Math.ceil(width / size);
            var smallHeight = Math.ceil(height / size);
            var small = document.createElement('canvas');
            small.width = smallWidth;
            small.height = smallHeight;
            var smallCtx = small.getContext('2d');
            smallCtx.imageSmoothingEnabled = true;
            if (smallCtx.imageSmoothingQuality) {
                smallCtx.imageSmoothingQuality = 'high';
            }
            smallCtx.drawImage(snapshot.canvas, 0, 0, smallWidth, smallHeight);
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(
                small,
                0, 0, smallWidth, smallHeight,
                0, 0, smallWidth * size, smallHeight * size
            );
        }
        ctx.restore();
        bitmap.smooth = false;
        bitmap._setDirty();
        return bitmap;
    }

    function makePixelSet(snapshot, isBattle) {
        var set = {};
        for (var i = 0; i < PIXEL_SIZES.length; i++) {
            var size = PIXEL_SIZES[i];
            set[size] = pixelateBitmap(snapshot, size, isBattle);
        }
        return set;
    }

    function makeGridBitmap(width, height) {
        var bitmap = new Bitmap(width, height);
        var ctx = bitmap.context;
        ctx.save();
        ctx.strokeStyle = 'rgba(4, 6, 12, 0.34)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (var x = 16; x < width; x += 16) {
            ctx.moveTo(x + 0.5, 0);
            ctx.lineTo(x + 0.5, height);
        }
        for (var y = 16; y < height; y += 16) {
            ctx.moveTo(0, y + 0.5);
            ctx.lineTo(width, y + 0.5);
        }
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255, 242, 92, 0.055)';
        ctx.beginPath();
        for (var x2 = 15; x2 < width; x2 += 16) {
            ctx.moveTo(x2 + 0.5, 0);
            ctx.lineTo(x2 + 0.5, height);
        }
        for (var y2 = 15; y2 < height; y2 += 16) {
            ctx.moveTo(0, y2 + 0.5);
            ctx.lineTo(width, y2 + 0.5);
        }
        ctx.stroke();
        ctx.restore();
        bitmap.smooth = false;
        bitmap._setDirty();
        return bitmap;
    }

    function makeVignetteBitmap(width, height) {
        var bitmap = new Bitmap(width, height);
        var ctx = bitmap.context;
        var radius = Math.sqrt(width * width + height * height) * 0.58;
        var gradient = ctx.createRadialGradient(
            width * 0.5, height * 0.5, radius * 0.34,
            width * 0.5, height * 0.5, radius
        );
        gradient.addColorStop(0, 'rgba(0, 0, 0, 0)');
        gradient.addColorStop(0.72, 'rgba(3, 5, 14, 0.08)');
        gradient.addColorStop(1, 'rgba(2, 3, 10, 0.34)');
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, width, height);
        bitmap.smooth = true;
        bitmap._setDirty();
        return bitmap;
    }

    function maskTile(level) {
        level = Math.round(clamp(level, 0, 64));
        var key = level + ':' + DITHER_BLOCK;
        if (maskTileCache[key]) return maskTileCache[key];
        var tileSize = DITHER_BLOCK * 8;
        var tile = document.createElement('canvas');
        tile.width = tileSize;
        tile.height = tileSize;
        var ctx = tile.getContext('2d');
        ctx.fillStyle = '#ffffff';
        for (var y = 0; y < 8; y++) {
            for (var x = 0; x < 8; x++) {
                if (BAYER_8[y][x] < level) {
                    ctx.fillRect(
                        x * DITHER_BLOCK,
                        y * DITHER_BLOCK,
                        DITHER_BLOCK,
                        DITHER_BLOCK
                    );
                }
            }
        }
        maskTileCache[key] = tile;
        return tile;
    }

    function localWaveProgress(transition, progress, ringIndex) {
        if (WAVE_STRENGTH <= 0) return progress;
        var ringT = ringIndex / Math.max(1, MASK_RINGS - 1);
        var delay = ringT * WAVE_STRENGTH;
        return clamp((progress - delay) / (1 - WAVE_STRENGTH), 0, 1);
    }

    function fillMaskRings(ctx, transition, progress) {
        var width = transition.width;
        var height = transition.height;
        var ringWidth = transition.maxRadius / MASK_RINGS;
        for (var i = 0; i < MASK_RINGS; i++) {
            var local = localWaveProgress(transition, progress, i);
            var level = Math.round(local * 64);
            if (level <= 0) continue;
            var inner = i * ringWidth;
            var outer = (i + 1) * ringWidth + 1;
            ctx.save();
            ctx.beginPath();
            ctx.arc(
                transition.centerX,
                transition.centerY,
                outer,
                0,
                Math.PI * 2,
                false
            );
            if (inner > 0) {
                ctx.arc(
                    transition.centerX,
                    transition.centerY,
                    inner,
                    0,
                    Math.PI * 2,
                    true
                );
            }
            ctx.clip();
            ctx.fillStyle = ctx.createPattern(maskTile(level), 'repeat');
            ctx.fillRect(0, 0, width, height);
            ctx.restore();
        }
    }

    function pixelBlendForPixelateFrame(transition) {
        var frame = clamp(
            transition.pixelateFrame || 0,
            0,
            transition.pixelateFrames
        );
        var segment = transition.pixelateFrames / PIXEL_SIZES.length;
        var index = Math.min(
            PIXEL_SIZES.length - 1,
            Math.floor(frame / segment)
        );
        var segmentFrame = frame - index * segment;
        var blend = 0;
        if (index < PIXEL_SIZES.length - 1 && segmentFrame > segment - 2) {
            blend = easeInOutCubic((segmentFrame - (segment - 2)) / 2);
        }
        return {
            size: PIXEL_SIZES[index],
            nextSize: PIXEL_SIZES[Math.min(index + 1, PIXEL_SIZES.length - 1)],
            blend: blend
        };
    }

    function pixelBlendForReveal(progress) {
        var thresholds = [0, 0.18, 0.38, 0.58, 0.78, 1];
        var sizes = [16, 8, 4, 2, 1];
        var index = sizes.length - 1;
        for (var i = 0; i < sizes.length; i++) {
            if (progress < thresholds[i + 1]) {
                index = i;
                break;
            }
        }
        var blend = 0;
        if (index < sizes.length - 1) {
            var boundary = thresholds[index + 1];
            if (progress > boundary - 0.035) {
                blend = easeInOutCubic((progress - (boundary - 0.035)) / 0.07);
            }
        }
        return {
            size: sizes[index],
            nextSize: sizes[Math.min(index + 1, sizes.length - 1)],
            blend: blend
        };
    }

    function drawPixelSet(ctx, set, blendInfo) {
        ctx.save();
        ctx.globalAlpha = 1;
        ctx.drawImage(set[blendInfo.size].canvas, 0, 0);
        if (blendInfo.blend > 0 && blendInfo.nextSize !== blendInfo.size) {
            ctx.globalAlpha = blendInfo.blend;
            ctx.drawImage(set[blendInfo.nextSize].canvas, 0, 0);
        }
        ctx.restore();
    }

    function renderTransition(transition) {
        var bitmap = transition.overlayBitmap;
        var ctx = bitmap.context;
        var width = transition.width;
        var height = transition.height;
        ctx.save();
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
        ctx.clearRect(0, 0, width, height);

        var gridAlpha = 0;
        var vignetteAlpha = 0;

        if (transition.phase === 'pixelate' ||
                transition.phase === 'return-pixelate') {
            var sourceBlend = pixelBlendForPixelateFrame(transition);
            transition.currentPixelSize = sourceBlend.blend > 0.5
                ? sourceBlend.nextSize
                : sourceBlend.size;
            drawPixelSet(ctx, transition.sourcePixels, sourceBlend);
            var pixelateT = clamp(
                (transition.pixelateFrame || 0) / transition.pixelateFrames,
                0,
                1
            );
            gridAlpha = easeOutCubic(pixelateT) * 0.72;
            vignetteAlpha = easeOutCubic(pixelateT) * 0.82;
        } else if (transition.phase === 'battle-settle' ||
                transition.phase === 'map-settle') {
            transition.currentPixelSize = 16;
            drawPixelSet(ctx, transition.sourcePixels, {
                size: 16,
                nextSize: 16,
                blend: 0
            });
            gridAlpha = 0.72;
            vignetteAlpha = 0.82;
        } else if (transition.phase === 'reveal' ||
                transition.phase === 'return-reveal') {
            var progress = easeInOutCubic(
                transition.revealFrame / transition.revealFrames
            );
            transition.revealProgress = progress;
            var revealBlend = pixelBlendForReveal(progress);
            transition.currentPixelSize = revealBlend.blend > 0.5
                ? revealBlend.nextSize
                : revealBlend.size;

            drawPixelSet(ctx, transition.targetPixels, revealBlend);

            var temp = transition.tempBitmap;
            var tempCtx = temp.context;
            tempCtx.save();
            tempCtx.globalCompositeOperation = 'source-over';
            tempCtx.globalAlpha = 1;
            tempCtx.clearRect(0, 0, width, height);
            drawPixelSet(tempCtx, transition.sourcePixels, revealBlend);
            tempCtx.globalCompositeOperation = 'destination-out';
            fillMaskRings(tempCtx, transition, progress);
            tempCtx.restore();
            ctx.drawImage(temp.canvas, 0, 0);

            if (progress > 0 && progress < 1) {
                var accent = transition.accentBitmap;
                var accentCtx = accent.context;
                accentCtx.save();
                accentCtx.globalCompositeOperation = 'source-over';
                accentCtx.globalAlpha = 1;
                accentCtx.clearRect(0, 0, width, height);
                fillMaskRings(
                    accentCtx,
                    transition,
                    clamp(progress + 0.038, 0, 1)
                );
                accentCtx.globalCompositeOperation = 'destination-out';
                fillMaskRings(accentCtx, transition, progress);
                accentCtx.globalCompositeOperation = 'source-in';
                accentCtx.fillStyle = '#fff25c';
                accentCtx.fillRect(0, 0, width, height);
                accentCtx.restore();
                ctx.save();
                ctx.globalAlpha = 0.13 * Math.sin(Math.PI * progress);
                ctx.drawImage(accent.canvas, 0, 0);
                ctx.restore();
            }

            gridAlpha = 0.72 * (1 - progress);
            vignetteAlpha = 0.82 * (1 - progress);
        }

        if (gridAlpha > 0.003) {
            ctx.save();
            ctx.globalAlpha = gridAlpha;
            ctx.drawImage(transition.gridBitmap.canvas, 0, 0);
            ctx.restore();
        }
        if (vignetteAlpha > 0.003) {
            ctx.save();
            ctx.globalAlpha = vignetteAlpha;
            ctx.drawImage(transition.vignetteBitmap.canvas, 0, 0);
            ctx.restore();
        }

        ctx.restore();
        bitmap._setDirty();
    }

    function Sprite_BattleTransitionDither() {
        this.initialize.apply(this, arguments);
    }
    Sprite_BattleTransitionDither.prototype = Object.create(Sprite.prototype);
    Sprite_BattleTransitionDither.prototype.constructor = Sprite_BattleTransitionDither;

    Sprite_BattleTransitionDither.prototype.initialize = function(transition) {
        Sprite.prototype.initialize.call(this, transition.overlayBitmap);
        this._transition = transition;
        this.x = 0;
        this.y = 0;
        this.opacity = 255;
        this.visible = true;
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

    function playDissolveSe(transition) {
        if (DISSOLVE_SE && !transition.dissolveSePlayed) {
            AudioManager.playSe({
                name: DISSOLVE_SE,
                volume: 90,
                pitch: 100,
                pan: 0
            });
            transition.dissolveSePlayed = true;
        }
    }

    function beginReveal(scene, transition, timedOut) {
        var snapshot = captureScene(scene, false);
        snapshot.smooth = false;
        transition.battleSnapshot = snapshot;
        transition.battlePixels = makePixelSet(snapshot, true);
        transition.targetPixels = transition.battlePixels;
        transition.phase = 'reveal';
        transition.revealFrame = 0;
        transition.revealProgress = 0;
        transition.battleReady = true;
        transition.targetReady = true;
        transition.readinessTimedOut = !!timedOut;
        renderTransition(transition);
        playDissolveSe(transition);
    }

    function beginReturnReveal(scene, transition, timedOut) {
        var snapshot = captureScene(scene, false);
        snapshot.smooth = false;
        transition.mapSnapshot = snapshot;
        transition.mapPixels = makePixelSet(snapshot, false);
        transition.targetPixels = transition.mapPixels;
        transition.phase = 'return-reveal';
        transition.revealFrame = 0;
        transition.revealProgress = 0;
        transition.mapReady = true;
        transition.targetReady = true;
        transition.readinessTimedOut = !!timedOut;
        renderTransition(transition);
        playDissolveSe(transition);
    }

    function attachTransitionOverlay(scene, transition) {
        scene._battleTransition = transition;
        if (!scene._battleTransitionOverlay) {
            scene._battleTransitionOverlay =
                new Sprite_BattleTransitionDither(transition);
        } else if (scene._battleTransitionOverlay.parent) {
            scene._battleTransitionOverlay.parent.removeChild(
                scene._battleTransitionOverlay
            );
        }
        scene.addChild(scene._battleTransitionOverlay);
        renderTransition(transition);
    }

    var _BT_Scene_Map_launchBattle = Scene_Map.prototype.launchBattle;
    Scene_Map.prototype.launchBattle = function() {
        if (styleForBattle() !== 'pixel-dither-dissolve') {
            if (_BT_Scene_Map_launchBattle) _BT_Scene_Map_launchBattle.call(this);
            return;
        }

        var center;
        var snapshot;
        try {
            center = playerCenter(this);
            snapshot = captureScene(this, true);
            snapshot.smooth = false;
        } catch (e) {
            pendingTransition = null;
            if (_BT_Scene_Map_launchBattle) _BT_Scene_Map_launchBattle.call(this);
            return;
        }

        BattleManager.saveBgmAndBgs();
        this.stopAudioOnBattleStart();
        SoundManager.playBattleStart();
        if (this._mapNameWindow) this._mapNameWindow.hide();

        var width = Graphics.width;
        var height = Graphics.height;
        var centerX = clamp(center.x, 0, width);
        var centerY = clamp(center.y, 0, height);
        var corners = [[0, 0], [width, 0], [0, height], [width, height]];
        var maxRadius = 0;
        for (var i = 0; i < corners.length; i++) {
            var dx = corners[i][0] - centerX;
            var dy = corners[i][1] - centerY;
            maxRadius = Math.max(maxRadius, Math.sqrt(dx * dx + dy * dy));
        }

        var mapPixels = makePixelSet(snapshot, false);
        pendingTransition = {
            style: 'pixel-dither-dissolve',
            direction: 'map-to-battle',
            result: null,
            phase: 'pixelate',
            width: width,
            height: height,
            centerX: centerX,
            centerY: centerY,
            maxRadius: maxRadius,
            frame: 0,
            pixelateFrame: 0,
            pixelateFrames: PIXELATE_FRAMES,
            battleSettleFrame: 0,
            mapSettleFrame: 0,
            revealFrame: 0,
            revealFrames: REVEAL_FRAMES,
            revealProgress: 0,
            currentPixelSize: 1,
            mapSnapshot: snapshot,
            mapPixels: mapPixels,
            battleSnapshot: null,
            battlePixels: null,
            sourcePixels: mapPixels,
            targetPixels: null,
            overlayBitmap: new Bitmap(width, height),
            tempBitmap: new Bitmap(width, height),
            accentBitmap: new Bitmap(width, height),
            gridBitmap: makeGridBitmap(width, height),
            vignetteBitmap: makeVignetteBitmap(width, height),
            battleReady: false,
            mapReady: false,
            targetReady: false,
            readiness: null,
            readinessTimedOut: false,
            dissolveSePlayed: false,
            deferredFinish: null,
            deferredFinishFrame: 0
        };
        pendingTransition.overlayBitmap.smooth = false;
        pendingTransition.tempBitmap.smooth = false;
        pendingTransition.accentBitmap.smooth = false;

        this._battleTransition = pendingTransition;
        this._encounterEffectDuration = PIXELATE_FRAMES;
        this._battleTransitionOverlay =
            new Sprite_BattleTransitionDither(pendingTransition);
        this.addChild(this._battleTransitionOverlay);
        renderTransition(pendingTransition);
    };

    var _BT_Scene_Map_updateEncounterEffect =
        Scene_Map.prototype.updateEncounterEffect;
    Scene_Map.prototype.updateEncounterEffect = function() {
        if (this._battleTransition && this._encounterEffectDuration > 0) {
            this._encounterEffectDuration--;
            this._battleTransition.frame++;
            this._battleTransition.pixelateFrame++;
            if (this._battleTransition.pixelateFrame >=
                    this._battleTransition.pixelateFrames) {
                this._battleTransition.phase = 'battle-settle';
            }
            renderTransition(this._battleTransition);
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
                renderTransition(pendingTransition);
            }
            return;
        }

        if (pendingTransition.phase === 'return-reveal') {
            pendingTransition.frame++;
            pendingTransition.revealFrame++;
            renderTransition(pendingTransition);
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
        this._battleTransition = pendingTransition;
        this._battleTransitionOverlay =
            new Sprite_BattleTransitionDither(pendingTransition);
        this.addChild(this._battleTransitionOverlay);
        renderTransition(pendingTransition);
    };

    var _BT_Scene_Battle_start = Scene_Battle.prototype.start;
    Scene_Battle.prototype.start = function() {
        if (_BT_Scene_Battle_start) _BT_Scene_Battle_start.call(this);
        if (!pendingTransition ||
                pendingTransition.direction !== 'map-to-battle') return;
        pendingTransition.phase = 'battle-settle';
        this._battleTransition = pendingTransition;
        if (!this._battleTransitionOverlay) {
            this._battleTransitionOverlay =
                new Sprite_BattleTransitionDither(pendingTransition);
            this.addChild(this._battleTransitionOverlay);
        } else {
            if (this._battleTransitionOverlay.parent) {
                this._battleTransitionOverlay.parent.removeChild(
                    this._battleTransitionOverlay
                );
            }
            this.addChild(this._battleTransitionOverlay);
        }
        renderTransition(pendingTransition);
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
        // return dither suppressed for this finish only.
        if (window.BattleEndScreenSuppressReturn) {
            window.BattleEndScreenSuppressReturn = false;
            if (_BT_Scene_Battle_finishBattle) _BT_Scene_Battle_finishBattle.call(this);
            return;
        }
        if (pendingTransition ||
                styleForBattle() !== 'pixel-dither-dissolve' ||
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
            snapshot.smooth = false;
        } catch (e) {
            if (_BT_Scene_Battle_finishBattle) _BT_Scene_Battle_finishBattle.call(this);
            return;
        }

        var width = Graphics.width;
        var height = Graphics.height;
        var centerX = clamp(
            $gamePlayer ? $gamePlayer.screenX() : width * 0.5,
            0,
            width
        );
        var centerY = clamp(
            $gamePlayer ? $gamePlayer.screenY() - 24 : height * 0.5,
            0,
            height
        );
        var corners = [[0, 0], [width, 0], [0, height], [width, height]];
        var maxRadius = 0;
        for (var i = 0; i < corners.length; i++) {
            var dx = corners[i][0] - centerX;
            var dy = corners[i][1] - centerY;
            maxRadius = Math.max(maxRadius, Math.sqrt(dx * dx + dy * dy));
        }

        var battlePixels = makePixelSet(snapshot, true);
        var scene = this;
        pendingTransition = {
            style: 'pixel-dither-dissolve',
            direction: 'battle-to-map',
            result: result,
            phase: 'return-pixelate',
            width: width,
            height: height,
            centerX: centerX,
            centerY: centerY,
            maxRadius: maxRadius,
            frame: 0,
            pixelateFrame: 0,
            pixelateFrames: PIXELATE_FRAMES,
            battleSettleFrame: 0,
            mapSettleFrame: 0,
            revealFrame: 0,
            revealFrames: REVEAL_FRAMES,
            revealProgress: 0,
            currentPixelSize: 1,
            mapSnapshot: null,
            mapPixels: null,
            battleSnapshot: snapshot,
            battlePixels: battlePixels,
            sourcePixels: battlePixels,
            targetPixels: null,
            overlayBitmap: new Bitmap(width, height),
            tempBitmap: new Bitmap(width, height),
            accentBitmap: new Bitmap(width, height),
            gridBitmap: makeGridBitmap(width, height),
            vignetteBitmap: makeVignetteBitmap(width, height),
            battleReady: true,
            mapReady: false,
            targetReady: false,
            readiness: null,
            readinessTimedOut: false,
            dissolveSePlayed: false,
            deferredFinish: function() {
                _BT_Scene_Battle_finishBattle.call(scene);
            },
            deferredFinishFrame: 0
        };
        pendingTransition.overlayBitmap.smooth = false;
        pendingTransition.tempBitmap.smooth = false;
        pendingTransition.accentBitmap.smooth = false;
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
            renderTransition(pendingTransition);
            if (pendingTransition.revealFrame >= pendingTransition.revealFrames) {
                clearTransition(this);
            }
            return;
        }

        if (pendingTransition.phase === 'return-pixelate') {
            pendingTransition.frame++;
            pendingTransition.pixelateFrame++;
            if (pendingTransition.pixelateFrame >=
                    pendingTransition.pixelateFrames) {
                pendingTransition.phase = 'map-settle';
                renderTransition(pendingTransition);
                var deferredFinish = pendingTransition.deferredFinish;
                pendingTransition.deferredFinish = null;
                if (deferredFinish) deferredFinish();
            } else {
                renderTransition(pendingTransition);
            }
            return;
        }

        if (pendingTransition.phase === 'map-settle') {
            pendingTransition.frame++;
            pendingTransition.deferredFinishFrame++;
            renderTransition(pendingTransition);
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
            renderTransition(pendingTransition);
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
                pixelateFrame: pendingTransition.pixelateFrame,
                pixelateFrames: pendingTransition.pixelateFrames,
                battleSettleFrame: pendingTransition.battleSettleFrame,
                battleSettleFramesRequired: BATTLE_SETTLE_FRAMES,
                mapSettleFrame: pendingTransition.mapSettleFrame,
                mapSettleFramesRequired: MAP_SETTLE_FRAMES,
                revealFrame: pendingTransition.revealFrame,
                revealFrames: pendingTransition.revealFrames,
                revealProgress: pendingTransition.revealProgress,
                currentPixelSize: pendingTransition.currentPixelSize,
                ditherBlock: DITHER_BLOCK,
                waveStrength: WAVE_STRENGTH,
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
