/*:
 * @plugindesc v4.5 Starfield Warp loading screen between Scene_Map and Scene_Battle, with a boss variant.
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
 * 48 frames = 800ms at 60 FPS.
 * @default 48
 *
 * @param Battle Settle Frames
 * @desc Minimum opaque starfield loading-screen hold while
 * Scene_Battle fully renders underneath. Reveal waits
 * indefinitely for assets, battlers, and start phase completion;
 * readiness is never forced by a timeout.
 * @default 42
 *
 * @param Map Settle Frames
 * @desc Minimum opaque starfield loading-screen hold while
 * Scene_Map fully renders underneath after battle ends. Reveal
 * waits indefinitely for map assets and sprites; readiness is
 * never forced by a timeout.
 * @default 30
 *
 * @param Reveal Frames
 * @desc Full-white fade-out and target-scene expansion time.
 * Star streaks are fully faded before reveal begins.
 * 60 frames = 1000ms at 60 FPS.
 * @default 60
 *
 * @param Star Count
 * @desc Radial star streaks drawn during the warp.
 * @default 140
 *
 * @param Warp SE
 * @desc Optional SE played when the reveal flash begins.
 * @default
 *
 * @param Boss Warp Frames
 * @desc Boss variant source-scene collapse time. Gold/red stars
 * spiral inward while twelve boss runes orbit and collapse.
 * @default 60
 *
 * @param Boss Battle Settle Frames
 * @desc Minimum opaque navy loading-screen hold before a boss
 * battle reveals. Readiness gates apply indefinitely after it.
 * @default 66
 *
 * @param Boss Reveal Frames
 * @desc Full-white fade-out and slower boss battle expansion.
 * @default 84
 *
 * @param Boss Warp SE
 * @desc Optional SE for the boss reveal flash. Blank falls back
 * to Warp SE at a lower pitch.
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
 *      This phase is a loading screen, not a timed gate: it
 *      waits indefinitely until every readiness check passes and
 *      never reveals on a timeout. Streaks keep travelling and
 *      lengthening while the screen whitens, so a slow scene
 *      remains covered instead of advancing unfinished.
 *   6. The loading screen whitens progressively as streaks
 *      lengthen and fade, reaching full white with streak alpha
 *      at zero by the minimum settle. Reveal is that white
 *      fading out over the captured battle scene as it expands
 *      outward from center to native size.
 *   7. Star streaks do not reappear during reveal; the white
 *      layer alone fades as the scene locks.
 *      Live battle updates pause during the captured reveal,
 *      preventing a visual jump when the native scene resumes.
 *
 * Boss variant:
 *   A living, visible $boss enemy in the incoming troop selects
 *   the boss warp automatically before Scene_Battle exists. Stars
 *   turn gold/orange/red and spiral instead of travelling purely
 *   radially; the same twelve ancient Semitic-inspired glyphs as
 *   the boss aura orbit the center and collapse inward; the navy
 *   readiness hold is longer; the screen likewise whitens to
 *   full white as its streaks fade completely, then that white
 *   fades out through a slower expansion while runes burst
 *   outward and fade.
 *   The return to the map uses the normal warp.
 *
 * Battle end runs the same warp in reverse for victory, escape,
 * and defeat when the party can lose and return to the map:
 * battle collapses into the starfield, Scene_Map settles while
 * the screen whitens to full white as streaks fade completely,
 * then the map is revealed by that white fading out as it
 * expands. Defeat without
 * can-lose still goes to Scene_Gameover without the map return
 * transition.
 *
 * Map or troop note tags:
 *   <BattleTransition: starfield>
 *   <BattleTransition: warp>
 *   <BattleTransition: starfield-warp>
 *   <BattleTransition: boss>
 *   <BattleTransition: normal>
 *   <BattleTransition: off>
 *   <BattleTransition: stock>
 *
 * The boss tag forces the boss variant; normal suppresses the
 * automatic $boss selection without disabling the warp. Legacy
 * pixel-dither tags remain accepted as aliases for the current
 * transition so authored notes keep their intent.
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
    var WARP_FRAMES = Math.round(numberParam('Warp Frames', 48, 8, 120));
    var BATTLE_SETTLE_FRAMES = Math.round(
        numberParam('Battle Settle Frames', 42, 6, 180)
    );
    var MAP_SETTLE_FRAMES = Math.round(
        numberParam('Map Settle Frames', 30, 6, 180)
    );
    var REVEAL_FRAMES = Math.round(numberParam('Reveal Frames', 60, 12, 180));
    var STAR_COUNT = Math.round(numberParam('Star Count', 140, 24, 320));
    var WARP_SE = String(params['Warp SE'] || params['Dissolve SE'] || '');
    var BOSS_WARP_FRAMES = Math.round(
        numberParam('Boss Warp Frames', 60, 8, 180)
    );
    var BOSS_BATTLE_SETTLE_FRAMES = Math.round(
        numberParam('Boss Battle Settle Frames', 66, 6, 240)
    );
    var BOSS_REVEAL_FRAMES = Math.round(
        numberParam('Boss Reveal Frames', 84, 12, 240)
    );
    var BOSS_WARP_SE = String(params['Boss Warp SE'] || '');

    // Diagnostic only: after this many settle frames, log the
    // unmet readiness checks once. It never advances reveal.
    var READINESS_WARNING_FRAMES = 600;
    var NAVY = 0x262b44;
    var STAR_COLORS = [0xf4f4f4, 0x73eff7, 0x41a6f6, 0xffcd75];
    // Star color weights: mostly white/cyan, rare gold.
    var STAR_COLOR_WEIGHTS = [0.52, 0.80, 0.94, 1.00];
    var BOSS_STAR_COLORS = [0xffcd75, 0xef7d57, 0xb13e53, 0xf4f4f4];
    var BOSS_STAR_COLOR_WEIGHTS = [0.42, 0.72, 0.92, 1.00];
    var COLLAPSE_SCALE = 0.70;
    var BOSS_COLLAPSE_SCALE = 0.62;
    var BOSS_RUNE_COUNT = 12;
    var BOSS_RUNE_START_RADIUS = 196;
    var BOSS_RUNE_WARP_END_RADIUS = 96;
    var BOSS_RUNE_SETTLE_END_RADIUS = 58;
    var BOSS_RUNE_REVEAL_END_RADIUS = 216;
    var BOSS_RUNE_TINTS = [0xffcd75, 0xef7d57, 0xb13e53];
    // Radians of angular travel across a star's full spiral path.
    var BOSS_SPIRAL_SWEEP = 1.18;
    // Streak length/speed are monotonic across warp, readiness
    // settle, and reveal. The settle curves are asymptotic, so
    // they keep increasing for however long readiness takes
    // instead of plateauing into a visible freeze.
    var WARP_END_STAR_LENGTH = 96;
    var SETTLE_STAR_LENGTH_GAIN = 54;
    var REVEAL_STAR_LENGTH_GAIN = 54;
    var WARP_END_STAR_SPEED = 1.65;
    var SETTLE_STAR_SPEED_GAIN = 0.45;
    var REVEAL_STAR_SPEED_GAIN = 0.35;
    var SETTLE_CURVE_FRAMES = 42;

    var pendingTransition = null;
    var flashBitmapCache = null;
    var bossFlashBitmapCache = null;
    var bossRuneBitmapCache = null;
    var _prewarmState = 0; // 0=idle, 1=scheduled, 2=done

    function schedulePrewarm() {
        if (_prewarmState !== 0 || typeof setTimeout !== 'function') return;
        _prewarmState = 1;
        // Stagger cold bitmap builds across idle map ticks so
        // launchBattle frame 0 never pays for radial gradients
        // or the 18 boss rune glyphs.
        var steps = [
            function() { if (!pendingTransition) flashBitmap(false); },
            function() { if (!pendingTransition) flashBitmap(true); },
            function() { if (!pendingTransition) bossRuneBitmaps(); }
        ];
        var idx = 0;
        function next() {
            if (pendingTransition) { _prewarmState = 0; return; }
            if (idx >= steps.length) { _prewarmState = 2; return; }
            steps[idx++]();
            setTimeout(next, 16);
        }
        setTimeout(next, 150);
    }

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

    function transitionTagValue() {
        var notes = transitionNotes();
        for (var i = 0; i < notes.length; i++) {
            var match = String(notes[i] || '').match(
                /<BattleTransition(?:\s*:\s*([^>]*))?>/i
            );
            if (!match) continue;
            return String(match[1] || '')
                .replace(/^\s+|\s+$/g, '')
                .toLowerCase()
                .replace(/[\s_]+/g, '-');
        }
        return null;
    }

    function styleForBattle() {
        var value = transitionTagValue();
        if (value === null) return ENABLED ? 'starfield-warp' : '';
        if (!value || value === 'on' || value === 'true' || value === '1' ||
                value === 'starfield' || value === 'warp' ||
                value === 'starfield-warp' ||
                value === 'boss' || value === 'boss-warp' ||
                value === 'boss-starfield' ||
                value === 'normal' || value === 'standard' ||
                value === 'no-boss' ||
                // Legacy aliases keep authored intent after the swap.
                value === 'pixel' || value === 'dither' ||
                value === 'dissolve' || value === 'pixel-dither' ||
                value === 'pixel-dither-dissolve') {
            return 'starfield-warp';
        }
        return '';
    }

    function battleHasBoss() {
        if (typeof $gameTroop === 'undefined' || !$gameTroop ||
                typeof $gameTroop.members !== 'function') {
            return false;
        }
        var members = $gameTroop.members() || [];
        for (var i = 0; i < members.length; i++) {
            var enemy = members[i];
            if (!enemy) continue;
            if (typeof enemy.isAlive === 'function' && !enemy.isAlive()) {
                continue;
            }
            if (typeof enemy.isHidden === 'function' && enemy.isHidden()) {
                continue;
            }
            var data = null;
            if (typeof enemy.enemy === 'function') data = enemy.enemy();
            if (!data && typeof $dataEnemies !== 'undefined' &&
                    $dataEnemies && enemy._enemyId) {
                data = $dataEnemies[enemy._enemyId];
            }
            var note = data && data.note ? String(data.note) : '';
            if (/\$boss(?![\w:])/i.test(note)) return true;
        }
        return false;
    }

    function bossVariantForBattle() {
        var value = transitionTagValue();
        if (value === 'boss' || value === 'boss-warp' ||
                value === 'boss-starfield') {
            return true;
        }
        if (value === 'normal' || value === 'standard' ||
                value === 'no-boss') {
            return false;
        }
        return battleHasBoss();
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

    function makeStars(boss) {
        var stars = [];
        var colorCount = (boss ? BOSS_STAR_COLORS : STAR_COLORS).length;
        var buckets = [];
        for (var bc = 0; bc < colorCount; bc++) {
            buckets.push([[], [], []]);
        }
        for (var i = 0; i < STAR_COUNT; i++) {
            var weights = boss ? BOSS_STAR_COLOR_WEIGHTS : STAR_COLOR_WEIGHTS;
            var roll = Math.random();
            var colorIndex = weights.length - 1;
            for (var c = 0; c < weights.length; c++) {
                if (roll <= weights[c]) {
                    colorIndex = c;
                    break;
                }
            }
            var angle = Math.random() * Math.PI * 2;
            var depth = 0.35 + Math.random() * 0.65;
            var bucket = Math.min(2, Math.floor(depth * 3));
            var star = {
                angle: angle,
                cosA: Math.cos(angle),
                sinA: Math.sin(angle),
                phase: 0.04 + Math.random() * 0.96,
                speed: 0.55 + Math.random() * 0.95,
                depth: depth,
                bucket: bucket,
                bend: (Math.random() - 0.5) * 10,
                colorIndex: colorIndex
            };
            stars.push(star);
            buckets[colorIndex][bucket].push(star);
        }
        stars._buckets = buckets;
        return stars;
    }

    function flashBitmap(boss) {
        if (boss && bossFlashBitmapCache) return bossFlashBitmapCache;
        if (!boss && flashBitmapCache) return flashBitmapCache;
        var size = 384;
        var bitmap = new Bitmap(size, size);
        var ctx = bitmap.context;
        var gradient = ctx.createRadialGradient(
            size * 0.5, size * 0.5, 0,
            size * 0.5, size * 0.5, size * 0.5
        );
        if (boss) {
            gradient.addColorStop(0, 'rgba(244,244,244,1)');
            gradient.addColorStop(0.20, 'rgba(255,205,117,0.78)');
            gradient.addColorStop(0.48, 'rgba(239,125,87,0.42)');
            gradient.addColorStop(0.78, 'rgba(177,62,83,0.20)');
            gradient.addColorStop(1, 'rgba(177,62,83,0)');
        } else {
            gradient.addColorStop(0, 'rgba(244,244,244,1)');
            gradient.addColorStop(0.28, 'rgba(115,239,247,0.55)');
            gradient.addColorStop(0.62, 'rgba(65,166,246,0.16)');
            gradient.addColorStop(1, 'rgba(65,166,246,0)');
        }
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, size, size);
        bitmap.smooth = true;
        bitmap._setDirty();
        if (boss) bossFlashBitmapCache = bitmap;
        else flashBitmapCache = bitmap;
        return bitmap;
    }

    function bossRuneBitmaps() {
        if (bossRuneBitmapCache) return bossRuneBitmapCache;
        // Same clean ancient Semitic-inspired glyph set as the
        // boss aura, rendered once at 32x32 and cached for every
        // boss transition. No image asset is required.
        var strokes = [
            [[3,13],[8,3],[13,13],[5,9],[11,9]], [[8,3],[8,13],[8,8],[13,5]],
            [[4,4],[12,4],[12,12],[4,12],[4,4]], [[8,3],[13,8],[8,13],[3,8],[8,3]],
            [[4,13],[4,4],[12,8],[4,13]], [[12,4],[5,8],[12,12]],
            [[8,3],[8,13],[4,7],[12,7]], [[4,4],[12,12],[12,4],[4,12]],
            [[5,13],[5,5],[8,3],[11,5],[11,13]], [[4,8],[12,8],[8,4],[8,12]],
            [[13,5],[6,5],[6,11],[13,11]], [[8,13],[8,6],[4,3],[12,3],[8,6]],
            [[4,13],[8,4],[12,13],[8,9],[4,13]], [[5,4],[11,4],[8,9],[11,13],[5,13]],
            [[12,3],[5,8],[12,13],[8,8],[12,3]], [[4,6],[8,3],[12,6],[12,11],[8,13],[4,11],[4,6]],
            [[8,4],[12,12],[4,12],[8,4],[8,9]], [[5,13],[11,4],[5,4],[11,13]]
        ];
        var out = [];
        for (var i = 0; i < strokes.length; i++) {
            var bitmap = new Bitmap(32, 32);
            bitmap.smooth = false;
            var ctx = bitmap.context || bitmap._context;
            if (ctx) {
                ctx.strokeStyle = '#f4f4f4';
                ctx.lineWidth = 3;
                ctx.lineCap = 'square';
                ctx.lineJoin = 'miter';
                ctx.beginPath();
                var pts = strokes[i];
                ctx.moveTo(pts[0][0] * 2, pts[0][1] * 2);
                for (var j = 1; j < pts.length; j++) {
                    ctx.lineTo(pts[j][0] * 2, pts[j][1] * 2);
                }
                ctx.stroke();
            }
            if (bitmap._setDirty) bitmap._setDirty();
            out.push(bitmap);
        }
        bossRuneBitmapCache = out;
        return out;
    }

    function makeTransition(direction, result, sourceSnapshot, boss) {
        var width = Graphics.width;
        var height = Graphics.height;
        var centerX = width * 0.5;
        var centerY = height * 0.5;
        var maxRadius = Math.sqrt(
            centerX * centerX + centerY * centerY
        );
        sourceSnapshot.smooth = true;
        boss = !!boss && direction === 'map-to-battle';
        return {
            style: 'starfield-warp',
            variant: boss ? 'boss' : 'normal',
            boss: boss,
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
            warpFrames: boss ? BOSS_WARP_FRAMES : WARP_FRAMES,
            battleSettleFrame: 0,
            battleSettleFramesRequired: boss
                ? BOSS_BATTLE_SETTLE_FRAMES
                : BATTLE_SETTLE_FRAMES,
            mapSettleFrame: 0,
            mapSettleFramesRequired: MAP_SETTLE_FRAMES,
            revealFrame: 0,
            revealFrames: boss ? BOSS_REVEAL_FRAMES : REVEAL_FRAMES,
            collapseScale: boss ? BOSS_COLLAPSE_SCALE : COLLAPSE_SCALE,
            revealProgress: 0,
            warpProgress: 0,
            sourceSnapshot: sourceSnapshot,
            targetSnapshot: null,
            stars: makeStars(boss),
            starColors: boss ? BOSS_STAR_COLORS : STAR_COLORS,
            starClock: 0,
            runeAngle: 0,
            runeRadius: BOSS_RUNE_START_RADIUS,
            runeOpacity: 0,
            runeScale: 0.78,
            revealRuneRadius: 0,
            currentStarLength: 0,
            currentWhiteAlpha: 0,
            currentStarAlpha: 0,
            currentStarSpeed: 0,
            revealStarLength: 0,
            revealStarSpeed: 0,
            battleReady: direction === 'battle-to-map',
            mapReady: false,
            targetReady: false,
            readiness: null,
            readinessWarningLogged: false,
            warpSePlayed: false,
            deferredFinish: null,
            deferredFinishFrame: 0
        };
    }

    function settleFrameOf(transition) {
        return transition.direction === 'battle-to-map'
            ? transition.mapSettleFrame
            : transition.battleSettleFrame;
    }

    function settleCurve(frame) {
        return 1 - Math.exp(-Math.max(0, frame) / SETTLE_CURVE_FRAMES);
    }

    function settleStarLength(frame) {
        return WARP_END_STAR_LENGTH +
            SETTLE_STAR_LENGTH_GAIN * settleCurve(frame);
    }

    function settleStarSpeed(frame) {
        return WARP_END_STAR_SPEED +
            SETTLE_STAR_SPEED_GAIN * settleCurve(frame);
    }

    function settleWhiteAlpha(transition) {
        var required = transition.direction === 'battle-to-map'
            ? transition.mapSettleFramesRequired
            : transition.battleSettleFramesRequired;
        return easeInOutCubic(
            settleFrameOf(transition) / Math.max(1, required)
        );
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

        // C4: draw full-screen navy/white rects once; animate alpha/visible only.
        var navy = new PIXI.Graphics();
        navy.beginFill(NAVY, 1);
        navy.drawRect(0, 0, transition.width, transition.height);
        navy.endFill();
        navy.alpha = 0;
        navy.visible = false;
        container.addChild(navy);
        container._navyGraphics = navy;

        // Full-screen white sits above navy/target but below
        // stars and runes. Streak alpha is coupled inversely to
        // white alpha during settle and stays zero in reveal.
        var white = new PIXI.Graphics();
        white.beginFill(0xf4f4f4, 1);
        white.drawRect(0, 0, transition.width, transition.height);
        white.endFill();
        white.alpha = 0;
        white.visible = false;
        container.addChild(white);
        container._whiteGraphics = white;

        var stars = new PIXI.Graphics();
        container.addChild(stars);
        container._starGraphics = stars;
        container._starsDrawn = false;
        container._runesHidden = true;

        container._runeSprites = [];
        if (transition.boss) {
            var runeBitmaps = bossRuneBitmaps();
            for (var r = 0; r < BOSS_RUNE_COUNT; r++) {
                var rune = new Sprite();
                rune.anchor.x = 0.5;
                rune.anchor.y = 0.5;
                rune.blendMode = 1;
                rune.tint = BOSS_RUNE_TINTS[r % BOSS_RUNE_TINTS.length];
                rune.opacity = 0;
                rune.visible = false;
                rune.bitmap = runeBitmaps[
                    Math.floor(r * runeBitmaps.length / BOSS_RUNE_COUNT) %
                        runeBitmaps.length
                ];
                container.addChild(rune);
                container._runeSprites.push(rune);
            }
        }

        var flash = new Sprite(flashBitmap(transition.boss));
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
        if (alpha <= 0.003 || length <= 0) {
            if (display._starsDrawn) {
                gfx.clear();
                display._starsDrawn = false;
            }
            return;
        }
        gfx.clear();
        display._starsDrawn = true;
        var cx = transition.centerX;
        var cy = transition.centerY;
        var maxRadius = transition.maxRadius;
        var clock = transition.starClock;
        var buckets = transition.stars._buckets;
        // C1: pre-bucketed by (color, width) — visits each star once.
        for (var c = 0; c < transition.starColors.length; c++) {
            for (var bucket = 0; bucket < 3; bucket++) {
                var list = buckets[c][bucket];
                if (!list || !list.length) continue;
                gfx.lineStyle(bucket + 1, transition.starColors[c], alpha);
                for (var i = 0; i < list.length; i++) {
                    var star = list[i];
                    var phase = star.phase + clock * star.speed;
                    phase = phase - Math.floor(phase);
                    var radius = 12 + phase * (maxRadius - 12);
                    var streak = length * (0.35 + star.depth * 0.85) *
                        (0.35 + phase * 0.85);
                    var tailRadius = Math.max(4, radius - streak);
                    var midRadius = (radius + tailRadius) * 0.5;
                    var headX, headY, tailX, tailY, midCos, midSin;
                    if (transition.boss) {
                        var tailPhase = clamp(
                            (tailRadius - 12) / (maxRadius - 12), 0, 1
                        );
                        var midPhase = clamp(
                            (midRadius - 12) / (maxRadius - 12), 0, 1
                        );
                        var headAngle = star.angle + phase * BOSS_SPIRAL_SWEEP;
                        var tailAngle = star.angle + tailPhase * BOSS_SPIRAL_SWEEP;
                        var midAngle = star.angle + midPhase * BOSS_SPIRAL_SWEEP;
                        headX = cx + Math.cos(headAngle) * radius;
                        headY = cy + Math.sin(headAngle) * radius;
                        tailX = cx + Math.cos(tailAngle) * tailRadius;
                        tailY = cy + Math.sin(tailAngle) * tailRadius;
                        midCos = Math.cos(midAngle);
                        midSin = Math.sin(midAngle);
                    } else {
                        midCos = star.cosA;
                        midSin = star.sinA;
                        headX = cx + midCos * radius;
                        headY = cy + midSin * radius;
                        tailX = cx + midCos * tailRadius;
                        tailY = cy + midSin * tailRadius;
                    }
                    // Quadratic Bezier span (A26): control point
                    // bowed perpendicular for a soft swirl.
                    var bend = star.bend * (streak / 90);
                    var controlX = cx + midCos * midRadius - midSin * bend;
                    var controlY = cy + midSin * midRadius + midCos * bend;
                    gfx.moveTo(tailX, tailY);
                    gfx.quadraticCurveTo(controlX, controlY, headX, headY);
                }
            }
        }
        gfx.lineStyle(0);
    }

    function drawRunes(transition, display) {
        var sprites = display._runeSprites || [];
        if (transition.runeOpacity <= 0) {
            if (!display._runesHidden) {
                for (var h = 0; h < sprites.length; h++) {
                    if (sprites[h].visible) sprites[h].visible = false;
                }
                display._runesHidden = true;
            }
            return;
        }
        display._runesHidden = false;
        for (var i = 0; i < sprites.length; i++) {
            var sprite = sprites[i];
            var angle = transition.runeAngle +
                i * Math.PI * 2 / BOSS_RUNE_COUNT;
            var sin = Math.sin(angle);
            var depth = (sin + 1) * 0.5;
            sprite.x = transition.centerX +
                Math.cos(angle) * transition.runeRadius;
            sprite.y = transition.centerY +
                sin * transition.runeRadius * 0.72;
            var scale = transition.runeScale * (0.72 + 0.38 * depth);
            if (sprite.scale.x !== scale) sprite.scale.x = scale;
            if (sprite.scale.y !== scale) sprite.scale.y = scale;
            var op = Math.round(
                transition.runeOpacity * (0.45 + 0.55 * depth)
            );
            if (sprite.opacity !== op) sprite.opacity = op;
            var vis = op > 0;
            if (sprite.visible !== vis) sprite.visible = vis;
        }
    }

    function renderTransition(transition, display, advanceClock) {
        if (!display) return;
        var source = display._sourceSprite;
        var target = display._targetSprite;
        var navy = display._navyGraphics;
        var white = display._whiteGraphics;
        var flash = display._flashSprite;
        var phase = transition.phase;

        var collapseScale = transition.collapseScale || COLLAPSE_SCALE;
        var sourceScale = 1;
        var sourceOpacity = 255;
        var targetScale = collapseScale;
        var targetOpacity = 0;
        var navyAlpha = 0;
        var whiteAlpha = 0;
        var starSpeed = 0;
        var starLength = 0;
        var starAlpha = 0;
        var flashOpacity = 0;
        var flashScale = 1;
        var runeRadius = transition.runeRadius;
        var runeOpacity = 0;
        var runeScale = transition.runeScale;
        var runeAngularSpeed = 0;

        if (phase === 'warp-in' || phase === 'return-warp-in') {
            var t = clamp(transition.warpFrame / transition.warpFrames, 0, 1);
            var eased = easeInCubic(t);
            transition.warpProgress = eased;
            sourceScale = 1 - (1 - collapseScale) * eased;
            sourceOpacity = Math.round(
                255 - (transition.boss ? 190 : 165) * eased
            );
            navyAlpha = (transition.boss ? 0.96 : 0.92) *
                easeInOutCubic(t);
            starSpeed = 0.10 + (WARP_END_STAR_SPEED - 0.10) * eased;
            starLength = 6 + (WARP_END_STAR_LENGTH - 6) * eased;
            starAlpha = (transition.boss ? 0.98 : 0.95) *
                easeOutCubic(clamp(t * 1.6, 0, 1));
            flashOpacity = Math.round(
                (transition.boss ? 225 : 190) *
                Math.pow(clamp((t - 0.82) / 0.18, 0, 1), 2)
            );
            flashScale = transition.boss
                ? 0.45 + 0.85 * eased
                : 0.55 + 0.75 * eased;
            if (transition.boss) {
                runeRadius = BOSS_RUNE_START_RADIUS +
                    (BOSS_RUNE_WARP_END_RADIUS - BOSS_RUNE_START_RADIUS) *
                    easeInOutCubic(t);
                runeOpacity = 235 *
                    easeOutCubic(clamp(t * 1.35, 0, 1));
                runeScale = 0.78 + 0.34 * eased;
                runeAngularSpeed = 0.006 + 0.018 * eased;
            }
        } else if (phase === 'battle-settle' || phase === 'map-settle') {
            var settleFrame = settleFrameOf(transition);
            var settleT = settleCurve(settleFrame);
            transition.warpProgress = 1;
            sourceScale = collapseScale;
            sourceOpacity = 0;
            navyAlpha = 1;
            // Readiness wait keeps accelerating/lengthening from
            // the warp endpoint; no speed or length drop, no
            // static flash, so the hold cannot read as a freeze.
            starSpeed = WARP_END_STAR_SPEED +
                SETTLE_STAR_SPEED_GAIN * settleT;
            starLength = WARP_END_STAR_LENGTH +
                SETTLE_STAR_LENGTH_GAIN * settleT;
            whiteAlpha = settleWhiteAlpha(transition);
            // Streaks finish fading exactly when white completes,
            // in both variants and both travel directions.
            starAlpha = (transition.boss ? 0.98 : 0.95) *
                (1 - whiteAlpha);
            // Entry glow hands off to the full-screen white;
            // no radial flash remains once white takes over.
            flashOpacity = Math.round(
                (transition.boss ? 225 : 190) * (1 - whiteAlpha)
            );
            flashScale = transition.boss
                ? 1.30 + 0.45 * settleT
                : 1.30 + 0.30 * settleT;
            if (transition.boss) {
                // Asymptotic collapse: runes keep orbiting inward
                // for however long readiness takes.
                runeRadius = BOSS_RUNE_WARP_END_RADIUS +
                    (BOSS_RUNE_SETTLE_END_RADIUS -
                        BOSS_RUNE_WARP_END_RADIUS) * settleT;
                runeOpacity = 235 + 20 * settleT;
                runeScale = 1.12 + 0.18 * settleT;
                runeAngularSpeed = 0.024 + 0.010 * settleT;
            }
        } else if (phase === 'reveal' || phase === 'return-reveal') {
            var rt = clamp(
                transition.revealFrame / transition.revealFrames, 0, 1
            );
            var reveal = easeOutCubic(rt);
            transition.revealProgress = reveal;
            sourceOpacity = 0;
            targetScale = collapseScale + (1 - collapseScale) * reveal;
            targetOpacity = 255;
            navyAlpha = 0;
            whiteAlpha = 1 - easeInOutCubic(rt);
            // Reveal starts from full white after streaks have
            // already faded completely; they do not reappear as
            // the white layer fades out.
            var revealBaseLength = transition.revealStarLength ||
                settleStarLength(settleFrameOf(transition));
            var revealBaseSpeed = transition.revealStarSpeed ||
                settleStarSpeed(settleFrameOf(transition));
            var lengthT = easeInCubic(rt);
            starSpeed = revealBaseSpeed +
                REVEAL_STAR_SPEED_GAIN * lengthT;
            starLength = revealBaseLength +
                REVEAL_STAR_LENGTH_GAIN * lengthT;
            starAlpha = 0;
            flashOpacity = 0;
            flashScale = 1;
            if (transition.boss) {
                var runeBaseRadius = transition.revealRuneRadius ||
                    transition.runeRadius;
                runeRadius = runeBaseRadius +
                    (BOSS_RUNE_REVEAL_END_RADIUS - runeBaseRadius) *
                    easeOutCubic(rt);
                runeOpacity = 255 * (1 - easeInOutCubic(
                    clamp((rt - 0.18) / 0.72, 0, 1)
                ));
                runeScale = 1.30 + 0.55 * easeOutCubic(rt);
                runeAngularSpeed = 0.034 * (1 - rt * 0.35);
            }
        }

        if (source.scale.x !== sourceScale) source.scale.x = sourceScale;
        if (source.scale.y !== sourceScale) source.scale.y = sourceScale;
        if (source.opacity !== sourceOpacity) source.opacity = sourceOpacity;
        var srcVis = sourceOpacity > 0;
        if (source.visible !== srcVis) source.visible = srcVis;

        if (transition.targetSnapshot &&
                target.bitmap !== transition.targetSnapshot) {
            target.bitmap = transition.targetSnapshot;
        }
        if (target.scale.x !== targetScale) target.scale.x = targetScale;
        if (target.scale.y !== targetScale) target.scale.y = targetScale;
        if (target.opacity !== targetOpacity) target.opacity = targetOpacity;
        var tgtVis = targetOpacity > 0 && !!transition.targetSnapshot;
        if (target.visible !== tgtVis) target.visible = tgtVis;

        // C4: animate alpha/visible only (rects drawn once in makeDisplay).
        var navyVis = navyAlpha > 0.003;
        if (navy.visible !== navyVis) navy.visible = navyVis;
        if (navyVis && navy.alpha !== navyAlpha) navy.alpha = navyAlpha;

        var whiteVis = whiteAlpha > 0.003;
        if (white.visible !== whiteVis) white.visible = whiteVis;
        if (whiteVis && white.alpha !== whiteAlpha) white.alpha = whiteAlpha;
        transition.currentWhiteAlpha = whiteAlpha;

        transition.currentStarLength = starLength;
        transition.currentStarAlpha = starAlpha;
        transition.currentStarSpeed = starSpeed;
        transition.runeRadius = runeRadius;
        transition.runeOpacity = runeOpacity;
        transition.runeScale = runeScale;
        if (advanceClock) {
            transition.starClock += starSpeed / 60;
            if (transition.boss) {
                transition.runeAngle += runeAngularSpeed;
            }
        }
        drawStars(transition, display, starLength, starAlpha);
        if (transition.boss) drawRunes(transition, display);

        if (flash.opacity !== flashOpacity) flash.opacity = flashOpacity;
        if (flash.scale.x !== flashScale) flash.scale.x = flashScale;
        if (flash.scale.y !== flashScale) flash.scale.y = flashScale;
        var flashVis = flashOpacity > 0;
        if (flash.visible !== flashVis) flash.visible = flashVis;
    }

    function disposeSnapshot(bmp) {
        if (bmp && bmp._baseTexture &&
                typeof bmp._baseTexture.destroy === 'function') {
            bmp._baseTexture.destroy();
        }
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
        var tr = (scene && scene._battleTransition) || pendingTransition;
        if (scene && scene._battleTransitionOverlay) {
            var ov = scene._battleTransitionOverlay;
            if (ov._sourceSprite) ov._sourceSprite.bitmap = null;
            if (ov._targetSprite) ov._targetSprite.bitmap = null;
            if (ov.parent) ov.parent.removeChild(ov);
            scene._battleTransitionOverlay = null;
        }
        // C5: release owned Bitmap.snap() GPU textures (~2MB each).
        if (tr) {
            disposeSnapshot(tr.sourceSnapshot);
            disposeSnapshot(tr.targetSnapshot);
            tr.sourceSnapshot = null;
            tr.targetSnapshot = null;
        }
        if (scene) scene._battleTransition = null;
        pendingTransition = null;
    }

    function battleReadiness(scene, transition) {
        var checks = {
            settleFrames: transition.battleSettleFrame >=
                transition.battleSettleFramesRequired,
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
            settleFrames: transition.mapSettleFrame >=
                transition.mapSettleFramesRequired,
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

    function readinessWaitingFor(readiness) {
        var waiting = [];
        if (!readiness) return waiting;
        for (var key in readiness) {
            if (key !== 'ready' &&
                    Object.prototype.hasOwnProperty.call(readiness, key) &&
                    !readiness[key]) {
                waiting.push(key);
            }
        }
        return waiting;
    }

    function warnIfReadinessStalled(transition, settleFrame) {
        if (transition.readinessWarningLogged ||
                settleFrame < READINESS_WARNING_FRAMES ||
                !transition.readiness || transition.readiness.ready) {
            return;
        }
        transition.readinessWarningLogged = true;
        if (window.console && console.warn) {
            console.warn(
                'BattleTransition loading screen still waiting for: ' +
                readinessWaitingFor(transition.readiness).join(', ')
            );
        }
    }

    function playWarpSe(transition) {
        var seName = transition.boss && BOSS_WARP_SE
            ? BOSS_WARP_SE
            : WARP_SE;
        if (seName && !transition.warpSePlayed) {
            AudioManager.playSe({
                name: seName,
                volume: transition.boss ? 95 : 90,
                pitch: transition.boss && !BOSS_WARP_SE ? 72 : 100,
                pan: 0
            });
            transition.warpSePlayed = true;
        }
    }

    function beginReveal(scene, transition) {
        var snapshot = captureScene(scene, false);
        snapshot.smooth = true;
        transition.targetSnapshot = snapshot;
        transition.phase = 'reveal';
        transition.revealStarLength =
            settleStarLength(settleFrameOf(transition));
        transition.revealStarSpeed =
            settleStarSpeed(settleFrameOf(transition));
        transition.revealRuneRadius = transition.runeRadius;
        transition.revealFrame = 0;
        transition.revealProgress = 0;
        transition.battleReady = true;
        transition.targetReady = true;
        renderTransition(transition, scene._battleTransitionOverlay);
        playWarpSe(transition);
    }

    function beginReturnReveal(scene, transition) {
        var snapshot = captureScene(scene, false);
        snapshot.smooth = true;
        transition.targetSnapshot = snapshot;
        transition.phase = 'return-reveal';
        transition.revealStarLength =
            settleStarLength(settleFrameOf(transition));
        transition.revealStarSpeed =
            settleStarSpeed(settleFrameOf(transition));
        transition.revealFrame = 0;
        transition.revealProgress = 0;
        transition.mapReady = true;
        transition.targetReady = true;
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

        pendingTransition = makeTransition(
            'map-to-battle', null, snapshot, bossVariantForBattle()
        );
        // Gate Scene_Battle creation behind solid white (whiteAlpha === 1):
        // warp-in AND the white ramp both finish on Scene_Map before MV
        // switches into Scene_Battle.
        this._encounterEffectDuration = pendingTransition.warpFrames +
            pendingTransition.battleSettleFramesRequired;
        attachTransitionOverlay(this, pendingTransition);
    };

    var _BT_Scene_Map_updateEncounterEffect =
        Scene_Map.prototype.updateEncounterEffect;
    Scene_Map.prototype.updateEncounterEffect = function() {
        if (this._battleTransition && this._encounterEffectDuration > 0) {
            var tr = this._battleTransition;
            this._encounterEffectDuration--;
            tr.frame++;
            if (tr.phase === 'warp-in') {
                tr.warpFrame++;
                if (tr.warpFrame >= tr.warpFrames) {
                    tr.phase = 'battle-settle';
                }
            } else if (tr.phase === 'battle-settle') {
                tr.battleSettleFrame++;
            }
            renderTransition(
                tr,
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
            schedulePrewarm();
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
                beginReturnReveal(this, pendingTransition);
            } else {
                warnIfReadinessStalled(
                    pendingTransition,
                    pendingTransition.mapSettleFrame
                );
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
            // Loading screen remains until Scene_Map actually
            // takes over. A slow scene switch is never forced by
            // clearing the warp or resuming battle underneath it.
            renderTransition(
                pendingTransition,
                this._battleTransitionOverlay,
                true
            );
            return;
        }

        if (_BT_Scene_Battle_update) _BT_Scene_Battle_update.call(this);
        pendingTransition.frame++;
        pendingTransition.battleSettleFrame++;
        pendingTransition.readiness = battleReadiness(this, pendingTransition);

        if (pendingTransition.readiness.ready) {
            beginReveal(this, pendingTransition);
        } else {
            warnIfReadinessStalled(
                pendingTransition,
                pendingTransition.battleSettleFrame
            );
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
        prewarm: function() {
            flashBitmap(false);
            flashBitmap(true);
            bossRuneBitmaps();
            _prewarmState = 2;
        },
        state: function() {
            if (!pendingTransition) return null;
            return {
                style: pendingTransition.style,
                variant: pendingTransition.variant,
                boss: pendingTransition.boss,
                direction: pendingTransition.direction,
                result: pendingTransition.result,
                phase: pendingTransition.phase,
                frame: pendingTransition.frame,
                warpFrame: pendingTransition.warpFrame,
                warpFrames: pendingTransition.warpFrames,
                warpProgress: pendingTransition.warpProgress,
                battleSettleFrame: pendingTransition.battleSettleFrame,
                battleSettleFramesRequired:
                    pendingTransition.battleSettleFramesRequired,
                mapSettleFrame: pendingTransition.mapSettleFrame,
                mapSettleFramesRequired:
                    pendingTransition.mapSettleFramesRequired,
                revealFrame: pendingTransition.revealFrame,
                revealFrames: pendingTransition.revealFrames,
                revealProgress: pendingTransition.revealProgress,
                starCount: pendingTransition.stars.length,
                starLength: pendingTransition.currentStarLength,
                starAlpha: pendingTransition.currentStarAlpha,
                starSpeed: pendingTransition.currentStarSpeed,
                whiteAlpha: pendingTransition.currentWhiteAlpha,
                runeRadius: pendingTransition.runeRadius,
                runeOpacity: pendingTransition.runeOpacity,
                battleReady: pendingTransition.battleReady,
                mapReady: pendingTransition.mapReady,
                targetReady: pendingTransition.targetReady,
                readiness: pendingTransition.readiness,
                loading: pendingTransition.phase === 'battle-settle' ||
                    pendingTransition.phase === 'map-settle',
                waitingFor: readinessWaitingFor(
                    pendingTransition.readiness
                ),
                centerX: pendingTransition.centerX,
                centerY: pendingTransition.centerY
            };
        }
    };
})();
