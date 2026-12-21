/*:
 * @plugindesc v1.0.0 Phase 5 effects: God Rays & Spotlights, Swaying Foliage & Wind Drift, Pulse Vignette, and Swarm/Flock Physics.
 * @author
 *
 * @help
 * ParticleEffects.js
 * ===================================
 * Phase 5 module built on ParticleCore.js:
 *  - God Rays & Spotlights (ray.png, shaft.png, glow.png)
 *  - Swaying Foliage & Wind Drift (leaf.png, smoke.png, shards.png)
 *  - Screen-Edge Pulse Vignette (vignette.png)
 *  - Swarm / Flock Movement Physics (mote.png, spark.png, star.png)
 *
 * Load order:
 *   ParticleCore.js -> ParticleBeams.js -> ParticleDecals.js -> ParticleAtmosphere.js -> ParticleEffects.js
 *
 * Public API (window.ParticleEffects):
 *   startGodRays(opts)
 *   stopGodRays()
 *   startSpotlight(targetOrPt, opts)
 *   stopSpotlight()
 *   startWindFoliage(opts)
 *   stopWindFoliage()
 *   startVignette(opts)
 *   stopVignette()
 *   startSwarm(targetOrPt, opts)
 *   stopSwarm()
 *   stopAll()
 */
(function() {
    'use strict';

    // ================================================================
    // Top-Level Tunable Parameters (Smooth, Controlled Motion)
    // ================================================================
    var RAY_SPRITES            = ['ray', 'shaft'];
    var RAY_INTERVAL           = 95;
    var RAY_LIFE               = 280;
    var RAY_ANGLE_DEG          = 22;
    var RAY_SPEED_X            = 0.14;
    var RAY_SPEED_Y            = 0.04;
    var RAY_OPACITY_PEAK       = 78;
    var RAY_SCALE_START        = 1.0;
    var RAY_SCALE_END          = 1.12;

    var SPOTLIGHT_SPRITE       = 'glow';
    var SPOTLIGHT_INTERVAL     = 24;
    var SPOTLIGHT_LIFE         = 56;
    var SPOTLIGHT_SCALE_BASE   = 1.35;
    var SPOTLIGHT_PULSE_AMP    = 0.12;
    var SPOTLIGHT_OPACITY_BASE = 85;
    var SPOTLIGHT_OPACITY_AMP  = 25;

    var FOLIAGE_SPRITES        = ['leaf'];
    var FOLIAGE_INTERVAL       = 26;
    var FOLIAGE_BURST          = 1;
    var FOLIAGE_LIFE           = 340;
    var FOLIAGE_WIND_X         = 0.35;
    var FOLIAGE_DRIFT_Y        = 0.24;
    var FOLIAGE_SWAY_AMP       = 0.55;
    var FOLIAGE_SWAY_FREQ      = 0.035;
    var FOLIAGE_ROT_SPEED      = 0.6;
    var FOLIAGE_OPACITY_MAX    = 190;

    var VIGNETTE_SPRITE        = 'vignette';
    var VIGNETTE_TICK_PERIOD   = 10;
    var VIGNETTE_PULSE_SPEED   = 0.032; // Slow breathing cycle
    var VIGNETTE_OPACITY_MIN   = 55;
    var VIGNETTE_OPACITY_MAX   = 135;
    var VIGNETTE_SCALE_MIN     = 1.0;
    var VIGNETTE_SCALE_MAX     = 1.04;

    var SWARM_SPRITES          = ['mote'];
    var SWARM_DEFAULT_COUNT    = 14;
    var SWARM_MAX_SPEED        = 1.45;
    var SWARM_COHESION_W       = 0.012;
    var SWARM_SEPARATION_W     = 0.045;
    var SWARM_SEPARATION_DIST  = 22;
    var SWARM_ALIGNMENT_W      = 0.025;
    var SWARM_TARGET_PULL_W    = 0.018;
    var SWARM_WANDER_W         = 0.04;
    var SWARM_ORBIT_RADIUS     = 54;
    var SWARM_PARTICLE_LIFE    = 36;
    var SWARM_PARTICLE_SCALE   = 0.85;
    var SWARM_PARTICLE_OPACITY = 195;

    // ================================================================
    // Internal State
    // ================================================================
    var _rayState = { active: false, timer: 0, idx: 0, opts: null };
    var _spotState = { active: false, timer: 0, phase: 0, target: null, opts: null };
    var _foliageState = { active: false, timer: 0, phase: 0, idx: 0, opts: null };
    var _vigState = { active: false, timer: 0, phase: 0, sprite: null, bitmap: null, opts: null };
    var _swarmState = { active: false, target: null, opts: null, boids: [],
        frame: 0, spawnInterval: 1, budget: 120 };
    // MAJOR-11 swarm budget: boids used to spawn a 36f particle every
    // frame each (14 boids -> ~504 steady, over the 480 pool alone).
    // Spawns are now staggered across an interval sized so steady
    // state stays under SWARM_BUDGET; the ribbon reads sparser
    // (ghosts every N frames instead of every frame) in exchange
    // for a hard cap. opts.budget overrides the cap.
    var SWARM_BUDGET = 120;

    function getViewport() {
        return {
            w: (typeof Graphics !== 'undefined' && Graphics.width) ? Graphics.width : 960,
            h: (typeof Graphics !== 'undefined' && Graphics.height) ? Graphics.height : 540
        };
    }

    function resolveWorldTarget(targetOrPt) {
        var vp = getViewport();
        var tw = ($gameMap && $gameMap.tileWidth) ? $gameMap.tileWidth() : 48;
        var th = ($gameMap && $gameMap.tileHeight) ? $gameMap.tileHeight() : 48;

        if (!targetOrPt) {
            if (typeof $gamePlayer !== 'undefined' && $gamePlayer) {
                return {
                    x: ($gamePlayer._realX != null ? $gamePlayer._realX : $gamePlayer.x) * tw + tw * 0.5,
                    y: ($gamePlayer._realY != null ? $gamePlayer._realY : $gamePlayer.y) * th + th * 0.5
                };
            }
            return { x: vp.w * 0.5, y: vp.h * 0.5 };
        }

        if (typeof targetOrPt === 'function') {
            return resolveWorldTarget(targetOrPt());
        }
        if (targetOrPt === 'player' && typeof $gamePlayer !== 'undefined' && $gamePlayer) {
            return {
                x: ($gamePlayer._realX != null ? $gamePlayer._realX : $gamePlayer.x) * tw + tw * 0.5,
                y: ($gamePlayer._realY != null ? $gamePlayer._realY : $gamePlayer.y) * th + th * 0.5
            };
        }
        if (typeof targetOrPt === 'number' && typeof $gameMap !== 'undefined' && $gameMap && $gameMap.event) {
            var ev = $gameMap.event(targetOrPt);
            if (ev) {
                return {
                    x: (ev._realX != null ? ev._realX : ev.x) * tw + tw * 0.5,
                    y: (ev._realY != null ? ev._realY : ev.y) * th + th * 0.5
                };
            }
        }
        if (typeof targetOrPt === 'object') {
            if (typeof targetOrPt.x === 'number' && typeof targetOrPt.y === 'number') {
                return { x: targetOrPt.x, y: targetOrPt.y };
            }
            if (targetOrPt._realX != null && targetOrPt._realY != null) {
                return {
                    x: targetOrPt._realX * tw + tw * 0.5,
                    y: targetOrPt._realY * th + th * 0.5
                };
            }
        }
        return { x: vp.w * 0.5, y: vp.h * 0.5 };
    }

    // ================================================================
    // 1. God Rays & Spotlights
    // ================================================================
    function spawnSingleGodRay(opts, idx) {
        if (!window.ParticleCore || typeof window.ParticleCore.spawn !== 'function') return;
        var o = opts || {};
        var vp = getViewport();
        var sprites = Array.isArray(o.images) && o.images.length > 0 ? o.images : RAY_SPRITES;
        var img = o.image || sprites[Math.abs(idx) % sprites.length];

        var x = (o.x != null) ? o.x : (vp.w * (0.2 + Math.random() * 0.65));
        var y = (o.y != null) ? o.y : (vp.h * (0.12 + Math.random() * 0.35));

        window.ParticleCore.spawn({
            tag: 'godrays',
            priority: 'critical',
            image: img,
            frames: 1,
            layer: o.layer || 'overlay',
            space: o.space || 'screen',
            blend: o.blend || 'add',
            x: x,
            y: y,
            vx: o.vx != null ? o.vx : RAY_SPEED_X,
            vy: o.vy != null ? o.vy : RAY_SPEED_Y,
            rotation: o.rotation != null ? o.rotation : RAY_ANGLE_DEG,
            life: o.life != null ? o.life : RAY_LIFE,
            scaleStart: o.scaleStart != null ? o.scaleStart : RAY_SCALE_START,
            scaleEnd: o.scaleEnd != null ? o.scaleEnd : RAY_SCALE_END,
            opacityStart: o.opacityStart != null ? o.opacityStart : 12,
            opacityEnd: o.opacityEnd != null ? o.opacityEnd : 0,
            easing: o.easing || 'easeInOut',
            onUpdate: function(p) {
                var progress = p.life > 0 ? (p.age / p.life) : 1;
                var bell = Math.sin(progress * Math.PI);
                var peak = o.peakOpacity != null ? o.peakOpacity : RAY_OPACITY_PEAK;
                p.opacity = Math.max(0, Math.min(255, Math.round(bell * peak)));
            }
        });
    }

    function startGodRays(opts) {
        stopGodRays();
        var o = opts || {};
        _rayState.active = true;
        _rayState.opts = o;
        _rayState.idx = 0;
        _rayState.timer = Math.max(15, Number(o.interval || RAY_INTERVAL));

        spawnSingleGodRay(o, 0);
        spawnSingleGodRay(o, 1);
        _rayState.idx = 2;
        syncAmbientSaveState();
    }

    function stopGodRays() {
        _rayState.active = false;
        _rayState.timer = 0;
        _rayState.opts = null;
        killTagged('godrays');
        syncAmbientSaveState();
    }

    function updateGodRays() {
        if (!_rayState.active) return;
        _rayState.timer--;
        if (_rayState.timer > 0) return;
        var interval = (_rayState.opts && _rayState.opts.interval) ? Number(_rayState.opts.interval) : RAY_INTERVAL;
        _rayState.timer = Math.max(15, interval);
        spawnSingleGodRay(_rayState.opts, _rayState.idx++);
    }

    function startSpotlight(targetOrPt, opts) {
        stopSpotlight();
        _spotState.active = true;
        _spotState.target = targetOrPt || 'player';
        _spotState.opts = opts || {};
        _spotState.timer = 1;
        _spotState.phase = 0;
        syncAmbientSaveState();
    }

    function stopSpotlight() {
        _spotState.active = false;
        _spotState.timer = 0;
        _spotState.target = null;
        _spotState.opts = null;
        killTagged('spotlight');
        syncAmbientSaveState();
    }

    function updateSpotlight() {
        if (!_spotState.active) return;
        if (!window.ParticleCore || typeof window.ParticleCore.spawn !== 'function') return;

        _spotState.phase += 0.045;
        _spotState.timer--;
        if (_spotState.timer > 0) return;

        var o = _spotState.opts || {};
        _spotState.timer = Math.max(8, Number(o.interval || SPOTLIGHT_INTERVAL));

        var pt = resolveWorldTarget(_spotState.target);
        var wave = Math.sin(_spotState.phase);
        var baseScale = o.scale != null ? Number(o.scale) : SPOTLIGHT_SCALE_BASE;
        var pulseAmp = o.pulseAmp != null ? Number(o.pulseAmp) : SPOTLIGHT_PULSE_AMP;
        var baseOp = o.opacity != null ? Number(o.opacity) : SPOTLIGHT_OPACITY_BASE;
        var opAmp = o.opacityAmp != null ? Number(o.opacityAmp) : SPOTLIGHT_OPACITY_AMP;

        window.ParticleCore.spawn({
            tag: 'spotlight',
            priority: 'ambient',
            image: o.image || SPOTLIGHT_SPRITE,
            frames: 1,
            layer: o.layer || 'ground',
            space: o.space || 'world',
            blend: o.blend || 'add',
            x: pt.x + (o.offsetX || 0),
            y: pt.y + (o.offsetY || 0),
            speed: 0,
            life: o.life != null ? o.life : SPOTLIGHT_LIFE,
            scaleStart: Math.max(0.1, baseScale + wave * pulseAmp),
            scaleEnd: Math.max(0.1, baseScale - wave * pulseAmp),
            opacityStart: Math.max(0, Math.min(255, Math.round(baseOp + wave * opAmp))),
            opacityEnd: 0,
            easing: 'easeInOut'
        });
    }

    // ================================================================
    // 2. Swaying Foliage & Wind Drift
    // ================================================================
    function spawnFoliageLeaf(opts, idx, seedRatio) {
        if (!window.ParticleCore || typeof window.ParticleCore.spawn !== 'function') return;
        var o = opts || {};
        var vp = getViewport();
        var sprites = Array.isArray(o.images) && o.images.length > 0 ? o.images : FOLIAGE_SPRITES;
        var img = o.image || sprites[Math.abs(idx) % sprites.length];

        var windX = o.windX != null ? Number(o.windX) : FOLIAGE_WIND_X;
        var driftY = o.driftY != null ? Number(o.driftY) : FOLIAGE_DRIFT_Y;
        var swayAmp = o.swayAmp != null ? Number(o.swayAmp) : FOLIAGE_SWAY_AMP;
        var swayFreq = o.swayFreq != null ? Number(o.swayFreq) : FOLIAGE_SWAY_FREQ;
        var rotSpeed = o.rotSpeed != null ? Number(o.rotSpeed) : FOLIAGE_ROT_SPEED;
        var life = Math.max(60, Number(o.life != null ? o.life : FOLIAGE_LIFE));
        var maxOp = o.opacity != null ? Number(o.opacity) : FOLIAGE_OPACITY_MAX;

        var startX = windX >= 0 ? (-30 + Math.random() * (vp.w * 0.65)) : (vp.w * 0.35 + Math.random() * (vp.w * 0.75));
        var startY = -24 + Math.random() * (vp.h * 0.35);

        if (typeof seedRatio === 'number' && seedRatio > 0 && seedRatio < 1) {
            var ageOffset = Math.floor(life * seedRatio);
            startX += windX * ageOffset;
            startY += driftY * ageOffset;
            life = Math.max(30, life - ageOffset);
        }

        var localPhase = Math.random() * Math.PI * 2;
        var rotDir = Math.random() < 0.5 ? -1 : 1;

        window.ParticleCore.spawn({
            tag: 'foliage',
            priority: 'ambient',
            image: img,
            frames: 1,
            layer: o.layer || 'overlay',
            space: o.space || 'screen',
            blend: o.blend || 'normal',
            x: startX,
            y: startY,
            vx: windX,
            vy: driftY,
            rotation: Math.random() * 360,
            life: life,
            scaleStart: o.scaleStart != null ? o.scaleStart : 0.9,
            scaleEnd: o.scaleEnd != null ? o.scaleEnd : 0.9,
            opacityStart: 0,
            opacityEnd: 0,
            easing: 'easeInOut',
            onUpdate: function(p) {
                var sway = Math.cos(p.age * swayFreq + localPhase) * swayAmp;
                p.x += sway;
                p.rotation += rotSpeed * rotDir * Math.PI / 180;

                var prog = p.life > 0 ? (p.age / p.life) : 1;
                var fade = Math.sin(Math.min(1, prog) * Math.PI);
                p.opacity = Math.max(0, Math.min(255, Math.round(fade * maxOp)));
            }
        });
    }

    function startWindFoliage(opts) {
        stopWindFoliage();
        var o = opts || {};
        _foliageState.active = true;
        _foliageState.opts = o;
        _foliageState.idx = 0;
        _foliageState.timer = Math.max(6, Number(o.interval || FOLIAGE_INTERVAL));

        spawnFoliageLeaf(o, 0, 0.2);
        spawnFoliageLeaf(o, 1, 0.55);
        spawnFoliageLeaf(o, 2, 0.8);
        _foliageState.idx = 3;
        syncAmbientSaveState();
    }

    function stopWindFoliage() {
        _foliageState.active = false;
        _foliageState.timer = 0;
        _foliageState.opts = null;
        killTagged('foliage');
        syncAmbientSaveState();
    }

    function updateWindFoliage() {
        if (!_foliageState.active) return;
        _foliageState.timer--;
        if (_foliageState.timer > 0) return;
        var o = _foliageState.opts || {};
        _foliageState.timer = Math.max(6, Number(o.interval || FOLIAGE_INTERVAL));
        var burst = Math.max(1, Number(o.burstCount || FOLIAGE_BURST));
        for (var i = 0; i < burst; i++) {
            spawnFoliageLeaf(o, _foliageState.idx++, 0);
        }
    }

    // ================================================================
    // 3. Screen-Edge Pulse Vignette (vignette.png)
    // ================================================================
    function ensureVignetteSprite(opts) {
        var scene = SceneManager._scene;
        if (!scene) return null;
        var o = opts || {};
        var vp = getViewport();

        if (!_vigState.sprite) {
            var imgName = o.image || VIGNETTE_SPRITE;
            var bmp = (window.ParticleCore && typeof window.ParticleCore.loadBitmap === 'function')
                ? window.ParticleCore.loadBitmap(imgName)
                : ImageManager.loadBitmap('img/particles/', imgName, 0, true);
            var spr = new Sprite(bmp);
            spr.name = 'ParticleEffects_PulseVignette';
            spr.anchor.x = 0.5;
            spr.anchor.y = 0.5;
            spr.blendMode = (typeof PIXI !== 'undefined' && PIXI.BLEND_MODES) ? PIXI.BLEND_MODES.NORMAL : 0;
            _vigState.sprite = spr;
            _vigState.bitmap = bmp;
        }

        if (_vigState.sprite.parent !== scene) {
            if (_vigState.sprite.parent) {
                _vigState.sprite.parent.removeChild(_vigState.sprite);
            }
            scene.addChild(_vigState.sprite);
        }

        _vigState.sprite.x = vp.w * 0.5;
        _vigState.sprite.y = vp.h * 0.5;
        return _vigState.sprite;
    }

    function startVignette(opts) {
        stopVignette();
        _vigState.active = true;
        _vigState.opts = opts || {};
        _vigState.phase = 0;
        _vigState.timer = 0;
        ensureVignetteSprite(_vigState.opts);
        syncAmbientSaveState();
    }

    function stopVignette() {
        _vigState.active = false;
        _vigState.opts = null;
        _vigState.phase = 0;
        _vigState.timer = 0;
        if (_vigState.sprite && _vigState.sprite.parent) {
            _vigState.sprite.parent.removeChild(_vigState.sprite);
        }
        _vigState.sprite = null;
        _vigState.bitmap = null;
        syncAmbientSaveState();
    }

    function updateVignette() {
        if (!_vigState.active) return;
        var spr = ensureVignetteSprite(_vigState.opts);
        if (!spr) return;

        var o = _vigState.opts || {};
        var pulseSpeed = o.pulseSpeed != null ? Number(o.pulseSpeed) : VIGNETTE_PULSE_SPEED;
        var minOp = o.opacityMin != null ? Number(o.opacityMin) : VIGNETTE_OPACITY_MIN;
        var maxOp = o.opacityMax != null ? Number(o.opacityMax) : VIGNETTE_OPACITY_MAX;
        var minSc = o.scaleMin != null ? Number(o.scaleMin) : VIGNETTE_SCALE_MIN;
        var maxSc = o.scaleMax != null ? Number(o.scaleMax) : VIGNETTE_SCALE_MAX;

        _vigState.phase += pulseSpeed;
        // Smooth wave in [0..1]
        var wave = (Math.sin(_vigState.phase) + 1) * 0.5;
        var smoothWave = wave * wave * (3 - 2 * wave);

        var op = minOp + (maxOp - minOp) * smoothWave;
        var sc = minSc + (maxSc - minSc) * smoothWave;

        var vp = getViewport();
        var fitX = 1;
        var fitY = 1;
        if (spr.bitmap && spr.bitmap.isReady() && spr.bitmap.width > 0 && spr.bitmap.height > 0) {
            fitX = vp.w / spr.bitmap.width;
            fitY = vp.h / spr.bitmap.height;
        }

        spr.opacity = Math.max(0, Math.min(255, Math.round(op)));
        spr.scale.x = fitX * sc;
        spr.scale.y = fitY * sc;
        spr.visible = true;
    }

    // ================================================================
    // 4. Swarm / Flock Movement Physics
    // ================================================================
    function startSwarm(targetOrPt, opts) {
        stopSwarm();
        var o = opts || {};
        var count = Math.max(2, Math.min(60, Math.round(o.count != null ? o.count : SWARM_DEFAULT_COUNT)));
        var center = resolveWorldTarget(targetOrPt || 'player');
        var boids = [];

        for (var i = 0; i < count; i++) {
            var ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
            var rad = 16 + Math.random() * (o.orbitRadius != null ? Number(o.orbitRadius) : SWARM_ORBIT_RADIUS);
            var spd = 0.5 + Math.random() * 0.7;
            boids.push({
                x: center.x + Math.cos(ang) * rad,
                y: center.y + Math.sin(ang) * rad,
                vx: Math.cos(ang + Math.PI * 0.5) * spd,
                vy: Math.sin(ang + Math.PI * 0.5) * spd,
                wanderAngle: Math.random() * Math.PI * 2,
                spriteIdx: i
            });
        }

        _swarmState.active = true;
        _swarmState.target = targetOrPt || 'player';
        _swarmState.opts = o;
        _swarmState.boids = boids;
        _swarmState.frame = 0;
        var life = Math.max(1, Number(o.life != null ? o.life : SWARM_PARTICLE_LIFE));
        _swarmState.budget = Math.max(8, Math.floor(
            o.budget != null ? Number(o.budget) : SWARM_BUDGET));
        _swarmState.spawnInterval = Math.max(1,
            Math.ceil((count * life) / _swarmState.budget));
        if (window.ParticleCore && window.ParticleCore.setTagBudget) {
            window.ParticleCore.setTagBudget('swarm', _swarmState.budget);
        }
        syncAmbientSaveState();
    }

    function stopSwarm() {
        _swarmState.active = false;
        _swarmState.target = null;
        _swarmState.opts = null;
        _swarmState.boids = [];
        killTagged('swarm');
        syncAmbientSaveState();
    }

    function updateSwarm() {
        if (!_swarmState.active || _swarmState.boids.length === 0) return;
        if (!window.ParticleCore || typeof window.ParticleCore.spawn !== 'function') return;

        var o = _swarmState.opts || {};
        var boids = _swarmState.boids;
        var goal = resolveWorldTarget(_swarmState.target);
        _swarmState.frame++;

        var maxSpeed = o.maxSpeed != null ? Number(o.maxSpeed) : SWARM_MAX_SPEED;
        var cohW = o.cohesion != null ? Number(o.cohesion) : SWARM_COHESION_W;
        var sepW = o.separation != null ? Number(o.separation) : SWARM_SEPARATION_W;
        var sepDist = o.separationDist != null ? Number(o.separationDist) : SWARM_SEPARATION_DIST;
        var aliW = o.alignment != null ? Number(o.alignment) : SWARM_ALIGNMENT_W;
        var pullW = o.targetPull != null ? Number(o.targetPull) : SWARM_TARGET_PULL_W;
        var wanderW = o.wander != null ? Number(o.wander) : SWARM_WANDER_W;
        var orbitR = o.orbitRadius != null ? Number(o.orbitRadius) : SWARM_ORBIT_RADIUS;

        var sprites = Array.isArray(o.images) && o.images.length > 0 ? o.images : SWARM_SPRITES;
        var pLife = o.life != null ? Number(o.life) : SWARM_PARTICLE_LIFE;
        var pScale = o.scale != null ? Number(o.scale) : SWARM_PARTICLE_SCALE;
        var pOp = o.opacity != null ? Number(o.opacity) : SWARM_PARTICLE_OPACITY;

        // Compute flock center & average velocity
        var avgX = 0;
        var avgY = 0;
        var avgVx = 0;
        var avgVy = 0;
        for (var i = 0; i < boids.length; i++) {
            avgX += boids[i].x;
            avgY += boids[i].y;
            avgVx += boids[i].vx;
            avgVy += boids[i].vy;
        }
        avgX /= boids.length;
        avgY /= boids.length;
        avgVx /= boids.length;
        avgVy /= boids.length;

        for (var j = 0; j < boids.length; j++) {
            var b = boids[j];

            // 1. Cohesion toward flock center
            var fx = (avgX - b.x) * cohW;
            var fy = (avgY - b.y) * cohW;

            // 2. Alignment with flock velocity
            fx += (avgVx - b.vx) * aliW;
            fy += (avgVy - b.vy) * aliW;

            // 3. Separation from nearby boids
            for (var k = 0; k < boids.length; k++) {
                if (j === k) continue;
                var other = boids[k];
                var dx = b.x - other.x;
                var dy = b.y - other.y;
                var distSq = dx * dx + dy * dy;
                if (distSq > 0.0001 && distSq < sepDist * sepDist) {
                    var dist = Math.sqrt(distSq);
                    var push = (sepDist - dist) / sepDist;
                    fx += (dx / dist) * push * sepW * 12;
                    fy += (dy / dist) * push * sepW * 12;
                }
            }

            // 4. Soft attraction / gentle swirl around target
            var toGoalX = goal.x - b.x;
            var toGoalY = goal.y - b.y;
            var goalDist = Math.sqrt(toGoalX * toGoalX + toGoalY * toGoalY) || 1;
            var radialPull = (goalDist - orbitR) / Math.max(40, orbitR);
            fx += (toGoalX / goalDist) * radialPull * pullW * 18;
            fy += (toGoalY / goalDist) * radialPull * pullW * 18;

            // Subtle tangential swirl so swarm circles smoothly instead of clumping
            fx += (-toGoalY / goalDist) * pullW * 5;
            fy += (toGoalX / goalDist) * pullW * 5;

            // 5. Smooth wander
            b.wanderAngle += (Math.random() - 0.5) * 0.35;
            fx += Math.cos(b.wanderAngle) * wanderW;
            fy += Math.sin(b.wanderAngle) * wanderW;

            b.vx += fx;
            b.vy += fy;

            var spd = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
            if (spd > maxSpeed && spd > 0.0001) {
                b.vx = (b.vx / spd) * maxSpeed;
                b.vy = (b.vy / spd) * maxSpeed;
            }

            b.x += b.vx;
            b.y += b.vy;

            // Staggered budgeted spawn: each boid emits once per
            // spawnInterval frames, offset by index.
            if ((_swarmState.frame + j) % _swarmState.spawnInterval !== 0) continue;
            var img = o.image || sprites[b.spriteIdx % sprites.length];
            window.ParticleCore.spawn({
                tag: 'swarm',
                priority: 'ambient',
                image: img,
                frames: 1,
                layer: o.layer || 'world',
                space: o.space || 'world',
                blend: o.blend || 'add',
                x: b.x,
                y: b.y,
                vx: b.vx * 0.15,
                vy: b.vy * 0.15,
                life: pLife,
                scaleStart: pScale,
                scaleEnd: pScale * 0.65,
                opacityStart: pOp,
                opacityEnd: 0,
                easing: 'easeOut'
            });
        }
    }

    function stopAll() {
        stopGodRays();
        stopSpotlight();
        stopWindFoliage();
        stopVignette();
        stopSwarm();
    }

    // ================================================================
    // M17/M24: ambient snapshot across scene push/pop and save/load
    // ================================================================
    var _ambientStack = [];
    var _pendingAmbient = null;
    var _suspendingAmbient = false;
    var _ambientInPush = false;

    function killTagged(tag) {
        if (window.ParticleCore && typeof window.ParticleCore.killByTag === 'function') {
            window.ParticleCore.killByTag(tag);
        }
    }

    function serializableTarget(target) {
        if (typeof target === 'string' || typeof target === 'number') return target;
        return 'player';
    }

    function cloneOpts(opts) {
        if (!opts) return {};
        try {
            return JSON.parse(JSON.stringify(opts));
        } catch (e) {
            return {};
        }
    }

    function captureAmbient() {
        return {
            godRays: _rayState.active ? cloneOpts(_rayState.opts) : null,
            spotlight: _spotState.active
                ? { target: serializableTarget(_spotState.target), opts: cloneOpts(_spotState.opts) } : null,
            foliage: _foliageState.active ? cloneOpts(_foliageState.opts) : null,
            vignette: _vigState.active ? cloneOpts(_vigState.opts) : null,
            swarm: _swarmState.active
                ? { target: serializableTarget(_swarmState.target), opts: cloneOpts(_swarmState.opts) } : null
        };
    }

    function ambientIsActive(data) {
        return !!(data && (data.godRays || data.spotlight || data.foliage ||
            data.vignette || data.swarm));
    }

    function applyAmbient(data) {
        if (!ambientIsActive(data)) return;
        if (data.godRays) startGodRays(data.godRays);
        if (data.spotlight) startSpotlight(data.spotlight.target, data.spotlight.opts);
        if (data.foliage) startWindFoliage(data.foliage);
        if (data.vignette) startVignette(data.vignette);
        if (data.swarm) startSwarm(data.swarm.target, data.swarm.opts);
    }

    function syncAmbientSaveState() {
        if (_suspendingAmbient) return;
        if (typeof $gameSystem !== 'undefined' && $gameSystem) {
            $gameSystem._particleAmbientEffects = captureAmbient();
        }
    }

    function suspendAmbient() {
        _suspendingAmbient = true;
        stopAll();
        _suspendingAmbient = false;
    }

    function currentMapId() {
        return (typeof $gameMap !== 'undefined' && $gameMap && $gameMap.mapId)
            ? $gameMap.mapId() : null;
    }

    if (typeof DataManager !== 'undefined') {
        var _PE_makeSaveContents = DataManager.makeSaveContents;
        DataManager.makeSaveContents = function() {
            var contents = _PE_makeSaveContents.call(this);
            var data = captureAmbient();
            if (!ambientIsActive(data) && _ambientStack.length > 0) {
                data = _ambientStack[_ambientStack.length - 1].data;
            }
            contents.particleAmbientEffects = data;
            return contents;
        };
        var _PE_extractSaveContents = DataManager.extractSaveContents;
        DataManager.extractSaveContents = function(contents) {
            _PE_extractSaveContents.call(this, contents);
            _ambientStack = [];
            _pendingAmbient = contents ? contents.particleAmbientEffects : null;
        };
    }

    // ================================================================
    // Scene Hooks (Ephemeral Cleanup on Scene / Map Change)
    // ================================================================
    if (typeof Scene_Base !== 'undefined' && Scene_Base.prototype) {
        var _PE_update = Scene_Base.prototype.update;
        Scene_Base.prototype.update = function() {
            _PE_update.call(this);
            if (SceneManager._scene === this) {
                if (_pendingAmbient) {
                    var pending = _pendingAmbient;
                    _pendingAmbient = null;
                    applyAmbient(pending);
                }
                updateGodRays();
                updateSpotlight();
                updateWindFoliage();
                updateVignette();
                updateSwarm();
            }
        };

        var _PE_terminate = Scene_Base.prototype.terminate;
        Scene_Base.prototype.terminate = function() {
            suspendAmbient();
            _PE_terminate.call(this);
        };
    }

    var _PE_goto = SceneManager.goto;
    SceneManager.goto = function(sceneClass) {
        if (_ambientInPush) {
            suspendAmbient();
            _PE_goto.call(this, sceneClass);
            return;
        }
        var top = _ambientStack[_ambientStack.length - 1];
        if (top && top.sceneClass === sceneClass && top.mapId === currentMapId()) {
            _pendingAmbient = top.data;
            _ambientStack.pop();
        } else if (top) {
            _ambientStack = [];
        }
        suspendAmbient();
        _PE_goto.call(this, sceneClass);
    };

    var _PE_push = SceneManager.push;
    SceneManager.push = function(sceneClass) {
        _ambientStack.push({
            sceneClass: SceneManager._scene ? SceneManager._scene.constructor : null,
            mapId: currentMapId(),
            data: captureAmbient()
        });
        suspendAmbient();
        _ambientInPush = true;
        _PE_push.call(this, sceneClass);
        _ambientInPush = false;
    };

    window.ParticleEffects = {
        startGodRays:    startGodRays,
        stopGodRays:     stopGodRays,
        startSpotlight:  startSpotlight,
        stopSpotlight:   stopSpotlight,
        startWindFoliage: startWindFoliage,
        stopWindFoliage:  stopWindFoliage,
        startVignette:   startVignette,
        stopVignette:    stopVignette,
        startSwarm:      startSwarm,
        stopSwarm:       stopSwarm,
        stopAll:         stopAll,
        getSwarmBudgetState: function() {
            return {active:_swarmState.active,
                boids:_swarmState.boids.length,
                budget:_swarmState.budget,
                spawnInterval:_swarmState.spawnInterval,
                steadyEstimate: Math.ceil(_swarmState.boids.length *
                    Math.max(1, Number((_swarmState.opts || {}).life != null
                        ? _swarmState.opts.life : SWARM_PARTICLE_LIFE)) /
                    _swarmState.spawnInterval)};
        }
    };
})();