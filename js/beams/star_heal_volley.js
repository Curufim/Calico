/*
 * js/beams/star_heal_volley.js
 * Launches 3 animated stars.png projectiles in sequence from caster 'hand' to target 'chest',
 * synced to Scene_Battle._multiHitElapsedFrames for $multihit:[30:0.34,90:0.33,180:0.33].
 */
(function() {
    if (!window.ParticleCore || typeof window.ParticleCore.spawn !== 'function') {
        return;
    }

    var sceneRef    = (typeof ctx !== 'undefined' && ctx && ctx.scene) ? ctx.scene : SceneManager._scene;
    var attackerRef = (typeof ctx !== 'undefined' && ctx) ? ctx.attacker : null;
    var targetRef   = (typeof ctx !== 'undefined' && ctx) ? ctx.target : null;
    if (!sceneRef) return;

    // Game frames (animFrame * 2):
    // Hit 1 = 30 * 2 = 60  | Hit 2 = 90 * 2 = 180 | Hit 3 = 180 * 2 = 360
    var STAR_SCHEDULE = [
        { launchFrame: 32,  landFrame: 60,  arcPeak: 24,  swirl: 0.08  },
        { launchFrame: 146, landFrame: 180, arcPeak: -30, swirl: -0.08 },
        { launchFrame: 322, landFrame: 360, arcPeak: 36,  swirl: 0.10  }
    ];

    function getPos(battler, anchorName, isOrigin, fallback) {
        if (window.ParticleBeams && typeof window.ParticleBeams.getBattlerAnchor === 'function' && battler) {
            var pt = window.ParticleBeams.getBattlerAnchor(battler, sceneRef, anchorName, isOrigin);
            if (pt && typeof pt.x === 'number' && typeof pt.y === 'number') {
                return { x: pt.x, y: pt.y };
            }
        }
        return fallback || { x: 0, y: 0 };
    }

    function spawnImpactBurst(x, y, starIdx) {
        for (var i = 0; i < 8; i++) {
            var ang = (Math.PI * 2 * i) / 8 + starIdx * 0.4;
            var spd = 1.6 + (i % 3) * 0.7;
            window.ParticleCore.spawn({
                image: 'stars',
                frames: 3,
                animSpeed: 0.35,
                layer: 'world',
                space: 'world',
                blend: 'add',
                x: x,
                y: y,
                vx: Math.cos(ang) * spd,
                vy: Math.sin(ang) * spd - 0.6,
                ay: 0.06,
                damping: 0.94,
                life: 18,
                scaleStart: 0.6,
                scaleEnd: 0.05,
                opacityStart: 245,
                opacityEnd: 0,
                vRot: 10
            });
        }
    }

    function launchStar(starIdx, cfg) {
        var fallbackStart = (typeof ctx !== 'undefined' && ctx && ctx.startPt) ? ctx.startPt : { x: 240, y: 260 };
        var fallbackEnd   = (typeof ctx !== 'undefined' && ctx && ctx.endPt)   ? ctx.endPt   : { x: 700, y: 260 };

        var startPt = getPos(attackerRef, 'hand', true, fallbackStart);
        var endPt   = getPos(targetRef, 'chest', false, fallbackEnd);

        var travelFrames = Math.max(4, cfg.landFrame - cfg.launchFrame);
        var dx = endPt.x - startPt.x;
        var dy = endPt.y - startPt.y;
        var dist = Math.sqrt(dx * dx + dy * dy) || 1;
        var perpX = -dy / dist;
        var perpY = dx / dist;

        var st = {
            starIdx: starIdx,
            travelFrames: travelFrames,
            startX: startPt.x,
            startY: startPt.y,
            perpX: perpX,
            perpY: perpY,
            arcPeak: cfg.arcPeak,
            impacted: false
        };

        window.ParticleCore.spawn({
            image: 'stars',
            frames: 3,
            animSpeed: 0.4,
            layer: 'world',
            space: 'world',
            blend: 'add',
            x: startPt.x,
            y: startPt.y,
            vx: dx / travelFrames,
            vy: dy / travelFrames,
            swirl: cfg.swirl,
            life: travelFrames + 6,
            easing: 'easeInOut',
            scaleStart: 1.15,
            scaleEnd: 0.85,
            scalePulseAmp: 0.22,
            scalePulseFreq: 0.55,
            opacityStart: 255,
            opacityEnd: 0,
            opacityPulseAmp: 25,
            opacityPulseFreq: 0.65,
            rotation: starIdx * 45,
            vRot: 14,
            data: st,
            onUpdate: function(p) {
                var d = p.data;
                if (!d) return;

                var liveEnd = getPos(targetRef, 'chest', false, fallbackEnd);
                var u = Math.min(1, p.age / d.travelFrames);
                var easedU = u * u * (3 - 2 * u);
                var curve = Math.sin(u * Math.PI) * d.arcPeak;

                var aimX = d.startX + (liveEnd.x - d.startX) * easedU + d.perpX * curve;
                var aimY = d.startY + (liveEnd.y - d.startY) * easedU + d.perpY * curve;

                p.x = p.x * 0.45 + aimX * 0.55;
                p.y = p.y * 0.45 + aimY * 0.55;

                if (p.age <= d.travelFrames) {
                    window.ParticleCore.spawn({
                        image: 'stars',
                        frames: 3,
                        frameIndex: (p.age + d.starIdx) % 3,
                        layer: 'world',
                        space: 'world',
                        blend: 'add',
                        x: p.x + (Math.random() - 0.5) * 6,
                        y: p.y + (Math.random() - 0.5) * 6,
                        vx: (Math.random() - 0.5) * 0.6,
                        vy: (Math.random() - 0.5) * 0.6 - 0.25,
                        life: 11,
                        scaleStart: 0.55,
                        scaleEnd: 0.05,
                        opacityStart: 190,
                        opacityEnd: 0,
                        vRot: 8
                    });
                }

                if (!d.impacted && p.age >= d.travelFrames) {
                    d.impacted = true;
                    spawnImpactBurst(liveEnd.x, liveEnd.y, d.starIdx);
                }
            }
        });
    }

    // Invisible/zero-opacity conductor particle that ticks with ParticleCore every frame
    var initPt = getPos(attackerRef, 'hand', true, { x: 240, y: 260 });
    var launched = [false, false, false];
    var fallbackClock = 0;
    var lastFrame = 0;

    window.ParticleCore.spawn({
        tag: 'conductor',
        protected: true,
        image: 'stars',
        frames: 3,
        frameIndex: 0,
        layer: 'world',
        space: 'world',
        x: initPt.x,
        y: initPt.y,
        life: 390,
        opacityStart: 0,
        opacityEnd: 0,
        scaleStart: 0.01,
        scaleEnd: 0.01,
        onUpdate: function(p) {
            // M25: monotonic clock; source switching must not bunch
            // launches when the multihit clock appears mid-sequence.
            var elapsed = (typeof sceneRef._multiHitElapsedFrames === 'number' &&
                sceneRef._multiHitElapsedFrames > 0)
                ? sceneRef._multiHitElapsedFrames : 0;
            var curFrame = Math.max(lastFrame, elapsed, fallbackClock++);
            lastFrame = curFrame;

            for (var i = 0; i < STAR_SCHEDULE.length; i++) {
                if (!launched[i] && curFrame >= STAR_SCHEDULE[i].launchFrame) {
                    launched[i] = true;
                    launchStar(i, STAR_SCHEDULE[i]);
                }
            }

            if (launched[0] && launched[1] && launched[2] && curFrame > 370) {
                p.age = p.maxLife;
            }
        }
    });
})();