/*:
 * @plugindesc v1.2 Core particle engine: rich emitters, shapes/distributions, physics & curves, travel trajectories, hit-stop sync, 1-frame/3-frame bitmaps & scene layers.
 * @author
 *
 * @param Pool Size
 * @desc Maximum pooled particle instances across active scenes.
 * @default 300
 *
 * @param Image Folder
 * @desc Folder path relative to project root for particle textures.
 * @default img/particles/
 *
 * @param Smooth Rendering
 * @desc Prioritize smooth sub-pixel/linear motion over crisp nearest-neighbor snapping (true/false).
 * @default true
 *
 * @param Pause During HitStop
 * @desc Pause particle & emitter simulation while Scene_Battle hit-stop is active (true/false).
 * @default true
 *
 * @help
 * ParticleCore.js
 * ===================================
 * Foundation module for the RPG Maker MV particle system.
 *
 * Emitter & Particle Parameters (preset or options object):
 *   Identity & Layering:
 *     image / texture, frames (1 or 3), frameIndex, animSpeed,
 *     layer ('ground' | 'world' | 'overlay'), space ('world' | 'screen'),
 *     blend ('normal' | 'add' | 'multiply' | 'screen'),
 *     anchorX, anchorY, zIndex
 *
 *   Emitter Timing & Travel:
 *     x, y, vx, vy (emitter drift), follow ('player' | 'camera' | event/battler/sprite or {x,y}),
 *     followOffsetX, followOffsetY,
 *     targetX, targetY, travelDuration, travelArc (perpendicular curve in px),
 *     interval / rate (frames between emissions), intervalJitter (0..1),
 *     burstCount / count, burstMin, burstMax,
 *     initialBurst (spawn extra burst immediately on creation),
 *     delay (frames before first emission),
 *     duration (total emitter life in frames; -1 = infinite),
 *     maxParticles (per-emitter active cap; 0 = uncapped),
 *     immediate (emit on frame 0 if true)
 *
 *   Spawn Shape & Position Distribution:
 *     shape ('point' | 'line' | 'rect' | 'circle' | 'ring' | 'arc'),
 *     spreadXMin, spreadXMax, spreadYMin, spreadYMax,
 *     width, height, radius, innerRadius,
 *     arcStart, arcEnd (degrees), alignToShapeAngle (true/false)
 *
 *   Motion, Forces & Kinematics:
 *     life / lifetime, lifeMin, lifeMax,
 *     angle, angleMin, angleMax, angleSpread (centered around angle),
 *     speed, speedMin, speedMax,
 *     vx, vy, vxMin, vxMax, vyMin, vyMax,
 *     ax / gravityX, ay / gravityY,
 *     damping / drag (per-frame multiplier, e.g. 0.96),
 *     tangentialAccel / swirl (perpendicular acceleration),
 *     waveAmp, waveFreq, wavePhase,
 *     orbitCenterX, orbitCenterY, orbitSpeed, orbitRadiusRate
 *
 *   Visual Curves & Transforms:
 *     easing ('linear' | 'easeIn' | 'easeOut' | 'easeInOut'),
 *     scale, scaleStart, scaleEnd,
 *     scaleXStart, scaleXEnd, scaleYStart, scaleYEnd,
 *     scalePulseAmp, scalePulseFreq,
 *     opacity, opacityStart, opacityEnd,
 *     opacityPulseAmp, opacityPulseFreq,
 *     rotation, rotMin, rotMax, faceVelocity (true/false),
 *     vRot, vRotMin, vRotMax,
 *     skewX, skewY, skewXEnd, skewYEnd,
 *     onSpawn(p, emitter), onUpdate(p, t)
 *
 * Public API (window.ParticleCore):
 *   registerPreset(name, config)
 *   getPreset(name)
 *   spawn(presetNameOrConfig, opts)
 *   createEmitter(presetNameOrConfig, opts)
 *   stopEmitter(emitter, killOwnedParticles)
 *   setEmitterPos(emitter, x, y)
 *   setEmitterTarget(emitter, x, y)
 *   setLayerBehindSprite(layerName, targetSprite)
 *   clearSceneParticles()
 *   getLayerContainer(layerName)
 *   loadBitmap(filename)
 */
(function() {
    'use strict';

    var params = PluginManager.parameters('ParticleCore');
    var POOL_SIZE               = Math.max(16, Number(params['Pool Size'] != null ? params['Pool Size'] : 300));
    var IMAGE_FOLDER            = String(params['Image Folder'] || 'img/particles/').replace(/^\/+/, '').replace(/\/?$/, '/');
    var SMOOTH_RENDERING        = String(params['Smooth Rendering'] || 'true').toLowerCase() !== 'false';
    var HITSTOP_PAUSE_PARTICLES = String(params['Pause During HitStop'] || 'true').toLowerCase() !== 'false';

    var _bitmapCache = Object.create(null);
    var _presets = Object.create(null);
    var _pool = [];
    var _activeParticles = [];
    var _activeEmitters = [];
    var _layers = null;
    var _attachedScene = null;

    // ================================================================
    // Math & Easing Helpers
    // ================================================================
    function degToRad(deg) {
        return (Number(deg || 0) * Math.PI) / 180;
    }

    function radToDeg(rad) {
        return (Number(rad || 0) * 180) / Math.PI;
    }

    function randRange(minVal, maxVal, fallback) {
        var hasMin = minVal !== undefined && minVal !== null && !isNaN(Number(minVal));
        var hasMax = maxVal !== undefined && maxVal !== null && !isNaN(Number(maxVal));
        if (!hasMin && !hasMax) return fallback != null ? Number(fallback) : 0;
        var a = hasMin ? Number(minVal) : Number(maxVal);
        var b = hasMax ? Number(maxVal) : a;
        if (a === b) return a;
        return a + Math.random() * (b - a);
    }

    function randIntRange(minVal, maxVal, fallback) {
        return Math.round(randRange(minVal, maxVal, fallback));
    }

    function applyEasing(t, mode) {
        var clamped = Math.max(0, Math.min(1, t));
        switch (String(mode || 'linear')) {
            case 'easeIn':
                return clamped * clamped;
            case 'easeOut':
                return 1 - (1 - clamped) * (1 - clamped);
            case 'easeInOut':
                return clamped < 0.5
                    ? 2 * clamped * clamped
                    : 1 - Math.pow(-2 * clamped + 2, 2) / 2;
            default:
                return clamped;
        }
    }

    // ================================================================
    // Bitmap Cache & 1-Frame / 3-Frame Strip Loader
    // ================================================================
    function loadParticleBitmap(filename) {
        if (!filename) return null;
        var clean = String(filename).trim().replace(/\.(png|jpg|jpeg)$/i, '');
        if (!clean) return null;
        if (_bitmapCache[clean]) return _bitmapCache[clean];

        var bmp = ImageManager.loadBitmap(IMAGE_FOLDER, clean, 0, SMOOTH_RENDERING);
        if (!SMOOTH_RENDERING && bmp && bmp.baseTexture && typeof PIXI !== 'undefined') {
            bmp.baseTexture.scaleMode = PIXI.SCALE_MODES.NEAREST;
        }
        _bitmapCache[clean] = bmp;
        return bmp;
    }

    function normalizeBlendMode(blend) {
        if (typeof PIXI === 'undefined' || !PIXI.BLEND_MODES) return 0;
        if (typeof blend === 'number') return blend;
        switch (String(blend || 'normal').toLowerCase().trim()) {
            case 'add':
            case 'additive':
                return PIXI.BLEND_MODES.ADD;
            case 'multiply':
                return PIXI.BLEND_MODES.MULTIPLY;
            case 'screen':
                return PIXI.BLEND_MODES.SCREEN;
            default:
                return PIXI.BLEND_MODES.NORMAL;
        }
    }

    function normalizeFrameCount(frames) {
        return Number(frames) === 3 ? 3 : 1;
    }

    // ================================================================
    // Pooled Particle Sprite & Particle Instance
    // ================================================================
    function PooledParticleSprite() {
        this.initialize.apply(this, arguments);
    }
    PooledParticleSprite.prototype = Object.create(Sprite.prototype);
    PooledParticleSprite.prototype.constructor = PooledParticleSprite;

    PooledParticleSprite.prototype.initialize = function() {
        Sprite.prototype.initialize.call(this);
        this.anchor.x = 0.5;
        this.anchor.y = 0.5;
        this.visible = false;
    };

    PooledParticleSprite.prototype.applyFrame = function(frameCount, frameIndex, animSpeed, age) {
        if (!this.bitmap || !this.bitmap.isReady()) return;
        var w = this.bitmap.width;
        var h = this.bitmap.height;
        if (w <= 0 || h <= 0) return;

        if (frameCount === 3) {
            var fw = w / 3;
            var idx = frameIndex != null
                ? Math.max(0, Math.min(2, Math.floor(frameIndex)))
                : (Math.floor(age * (animSpeed || 0.15)) % 3);
            this.setFrame(idx * fw, 0, fw, h);
        } else {
            this.setFrame(0, 0, w, h);
        }
    };

    function createPoolEntry() {
        var spr = new PooledParticleSprite();
        return {
            sprite: spr,
            emitter: null,
            tag: null,
            protected: false,
            opacity: null,
            life: 30,
            active: false,
            space: 'screen',
            layer: 'overlay',
            age: 0,
            maxLife: 30,
            easing: 'linear',

            x: 0,
            y: 0,
            vx: 0,
            vy: 0,
            ax: 0,
            ay: 0,
            damping: 1,
            swirl: 0,

            waveAmp: 0,
            waveFreq: 0,
            wavePhase: 0,
            perpX: 0,
            perpY: -1,

            orbitEnabled: false,
            orbitCx: 0,
            orbitCy: 0,
            orbitRadius: 0,
            orbitAngle: 0,
            orbitSpeed: 0,
            orbitRadiusRate: 0,

            rotation: 0,
            vRot: 0,
            faceVelocity: false,

            skewXStart: 0,
            skewXEnd: 0,
            skewYStart: 0,
            skewYEnd: 0,

            startScaleX: 1,
            startScaleY: 1,
            endScaleX: 1,
            endScaleY: 1,
            scalePulseAmp: 0,
            scalePulseFreq: 0,

            startOpacity: 255,
            endOpacity: 0,
            opacityPulseAmp: 0,
            opacityPulseFreq: 0,

            frameCount: 1,
            frameIndex: null,
            animSpeed: 0.15,
            onUpdate: null,
            data: null
        };
    }

    function initPool() {
        if (_pool.length > 0) return;
        for (var i = 0; i < POOL_SIZE; i++) {
            _pool.push(createPoolEntry());
        }
    }

    function acquireParticle(ownerEmitter, tag) {
        initPool();
        for (var i = 0; i < _pool.length; i++) {
            if (!_pool[i].active) {
                return _pool[i];
            }
        }
        // M20: pool exhaustion recycles only the oldest particle of the
        // same owner/tag; unrelated systems are never stolen from.
        // Protected particles (delayed-shot conductors) are exempt.
        // Otherwise the new spawn degrades (dropped) before frame rate.
        for (var a = 0; a < _activeParticles.length; a++) {
            var cand = _activeParticles[a];
            if (!cand || cand.protected) continue;
            var sameOwner = ownerEmitter && cand.emitter === ownerEmitter;
            var sameTag = tag && cand.tag === tag;
            if (sameOwner || sameTag) {
                _activeParticles.splice(a, 1);
                releaseParticle(cand, false);
                return cand;
            }
        }
        return null;
    }

    function releaseParticle(p, removeFromActiveList) {
        if (!p) return;
        p.active = false;
        p.emitter = null;
        p.tag = null;
        p.protected = false;
        p.opacity = null;
        p.onUpdate = null;
        p.data = null;
        if (p.sprite) {
            p.sprite.visible = false;
            if (p.sprite.parent) {
                p.sprite.parent.removeChild(p.sprite);
            }
        }
        if (removeFromActiveList !== false) {
            var idx = _activeParticles.indexOf(p);
            if (idx >= 0) _activeParticles.splice(idx, 1);
        }
    }

    function countEmitterParticles(emitter) {
        var count = 0;
        for (var i = 0; i < _activeParticles.length; i++) {
            if (_activeParticles[i].active && _activeParticles[i].emitter === emitter) {
                count++;
            }
        }
        return count;
    }

    // ================================================================
    // Scene Layers & Pixel Coordinate Projection
    // ================================================================
    function ensureSceneLayers(scene) {
        if (!scene) return null;
        if (_attachedScene === scene && _layers) return _layers;

        clearAllParticlesAndEmitters();
        _attachedScene = scene;

        var ground = new Sprite();
        ground.name = 'ParticleLayer_Ground';
        var world = new Sprite();
        world.name = 'ParticleLayer_World';
        var overlay = new Sprite();
        overlay.name = 'ParticleLayer_Overlay';

        var battleField = scene._battleField || (scene._spriteset && scene._spriteset._battleField);
        if (battleField) {
            battleField.addChildAt(ground, Math.min(1, battleField.children.length));
            battleField.addChild(world);
            scene.addChild(overlay);
        } else if (scene._spriteset && scene._spriteset._tilemap) {
            var tilemap = scene._spriteset._tilemap;
            var parent = tilemap.parent || scene._spriteset;
            var tmIdx = parent.children.indexOf(tilemap);
            parent.addChildAt(ground, Math.max(0, tmIdx + 1));
            parent.addChild(world);
            scene.addChild(overlay);
        } else {
            scene.addChild(ground);
            scene.addChild(world);
            scene.addChild(overlay);
        }

        _layers = {
            ground: ground,
            world: world,
            overlay: overlay
        };
        return _layers;
    }

    function getLayerContainer(layerName) {
        var layers = ensureSceneLayers(SceneManager._scene);
        if (!layers) return null;
        if (layerName === 'ground') return layers.ground;
        if (layerName === 'world') return layers.world;
        return layers.overlay;
    }

    function setLayerBehindSprite(layerName, targetSprite) {
        var container = getLayerContainer(layerName || 'world');
        if (!container || !targetSprite || !targetSprite.parent) return false;
        if (container.parent !== targetSprite.parent) return false;
        var spIdx = targetSprite.parent.children.indexOf(targetSprite);
        if (spIdx < 0) return false;
        var curIdx = targetSprite.parent.children.indexOf(container);
        if (curIdx > spIdx && typeof targetSprite.parent.setChildIndex === 'function') {
            targetSprite.parent.setChildIndex(container, spIdx);
        }
        return true;
    }

    function worldToLayerPixels(worldX, worldY, layerName) {
        var scene = SceneManager._scene;
        var isBattleScene = !!(scene && (scene._battleField || (scene._spriteset && scene._spriteset._battleField) ||
            (typeof Scene_Battle === 'function' && scene instanceof Scene_Battle)));
        if (isBattleScene && (layerName === 'ground' || layerName === 'world')) {
            return { x: worldX, y: worldY };
        }
        if (typeof $gameMap !== 'undefined' && $gameMap && typeof $gameMap.adjustX === 'function') {
            var tw = $gameMap.tileWidth ? $gameMap.tileWidth() : 48;
            var th = $gameMap.tileHeight ? $gameMap.tileHeight() : 48;
            var sx = $gameMap.adjustX(worldX / tw) * tw;
            var sy = $gameMap.adjustY(worldY / th) * th;
            return { x: sx, y: sy };
        }
        return { x: worldX, y: worldY };
    }

    function resolveFollowTarget(followSpec, layerName) {
        if (!followSpec) return null;
        if (followSpec === 'player' && typeof $gamePlayer !== 'undefined' && $gamePlayer) {
            var tw = ($gameMap && $gameMap.tileWidth) ? $gameMap.tileWidth() : 48;
            var th = ($gameMap && $gameMap.tileHeight) ? $gameMap.tileHeight() : 48;
            if (layerName === 'overlay') {
                return {
                    x: $gamePlayer.screenX ? $gamePlayer.screenX() : 0,
                    y: $gamePlayer.screenY ? $gamePlayer.screenY() : 0
                };
            }
            return {
                x: ($gamePlayer._realX != null ? $gamePlayer._realX : $gamePlayer.x) * tw + tw * 0.5,
                y: ($gamePlayer._realY != null ? $gamePlayer._realY : $gamePlayer.y) * th + th
            };
        }
        if (followSpec === 'camera') {
            if (layerName === 'overlay') {
                return { x: (Graphics.width || 960) * 0.5, y: (Graphics.height || 540) * 0.5 };
            }
            var ctw = ($gameMap && $gameMap.tileWidth) ? $gameMap.tileWidth() : 48;
            var cth = ($gameMap && $gameMap.tileHeight) ? $gameMap.tileHeight() : 48;
            var cx = ($gameMap && $gameMap._displayX != null) ? ($gameMap._displayX * ctw + (Graphics.width || 960) * 0.5) : 0;
            var cy = ($gameMap && $gameMap._displayY != null) ? ($gameMap._displayY * cth + (Graphics.height || 540) * 0.5) : 0;
            return { x: cx, y: cy };
        }
        if (typeof followSpec === 'object') {
            if (typeof followSpec.x === 'number' && typeof followSpec.y === 'number') {
                return { x: followSpec.x, y: followSpec.y };
            }
            if (typeof followSpec.screenX === 'function' && typeof followSpec.screenY === 'function') {
                return { x: followSpec.screenX(), y: followSpec.screenY() };
            }
            if (followSpec._realX != null && followSpec._realY != null && $gameMap) {
                var ftw = $gameMap.tileWidth ? $gameMap.tileWidth() : 48;
                var fth = $gameMap.tileHeight ? $gameMap.tileHeight() : 48;
                return { x: followSpec._realX * ftw + ftw * 0.5, y: followSpec._realY * fth + fth };
            }
        }
        return null;
    }

    // ================================================================
    // Spawn Shape Sampling
    // ================================================================
    function sampleSpawnOffset(cfg, baseAngleDeg) {
        var shape = String(cfg.shape || 'point').toLowerCase().trim();
        var ox = randRange(cfg.spreadXMin, cfg.spreadXMax, 0);
        var oy = randRange(cfg.spreadYMin, cfg.spreadYMax, 0);
        var radialAngle = baseAngleDeg;

        if (shape === 'line') {
            var w = Number(cfg.width || 0);
            var h = Number(cfg.height || 0);
            var u = Math.random();
            ox += -w * 0.5 + w * u;
            oy += -h * 0.5 + h * u;
        } else if (shape === 'rect') {
            var rw = Number(cfg.width || 0);
            var rh = Number(cfg.height || 0);
            ox += (Math.random() - 0.5) * rw;
            oy += (Math.random() - 0.5) * rh;
        } else if (shape === 'circle') {
            var radC = Number(cfg.radius != null ? cfg.radius : 32);
            var thetaC = Math.random() * Math.PI * 2;
            var distC = radC * Math.sqrt(Math.random());
            ox += Math.cos(thetaC) * distC;
            oy += Math.sin(thetaC) * distC;
            radialAngle = radToDeg(thetaC);
        } else if (shape === 'ring') {
            var outerR = Number(cfg.radius != null ? cfg.radius : 32);
            var innerR = Math.max(0, Math.min(outerR, Number(cfg.innerRadius != null ? cfg.innerRadius : outerR * 0.7)));
            var thetaR = Math.random() * Math.PI * 2;
            var distR = innerR + Math.random() * (outerR - innerR);
            ox += Math.cos(thetaR) * distR;
            oy += Math.sin(thetaR) * distR;
            radialAngle = radToDeg(thetaR);
        } else if (shape === 'arc') {
            var arcR = Number(cfg.radius != null ? cfg.radius : 32);
            var startDeg = cfg.arcStart != null ? Number(cfg.arcStart) : -45;
            var endDeg = cfg.arcEnd != null ? Number(cfg.arcEnd) : 45;
            var chosenDeg = startDeg + Math.random() * (endDeg - startDeg);
            var thetaA = degToRad(chosenDeg);
            var distA = arcR * Math.sqrt(Math.random());
            ox += Math.cos(thetaA) * distA;
            oy += Math.sin(thetaA) * distA;
            radialAngle = chosenDeg;
        }

        return { dx: ox, dy: oy, radialAngle: radialAngle };
    }

    // ================================================================
    // Presets & Emitters (Ephemeral per Scene/Map)
    // ================================================================
    function registerPreset(name, config) {
        if (!name || !config) return;
        _presets[String(name).trim()] = config;
    }

    function getPreset(name) {
        if (!name) return null;
        return _presets[String(name).trim()] || null;
    }

    function mergeConfig(presetOrConfig, opts) {
        var base = typeof presetOrConfig === 'string'
            ? (getPreset(presetOrConfig) || {})
            : (presetOrConfig || {});
        var out = {};
        for (var k in base) {
            if (Object.prototype.hasOwnProperty.call(base, k)) out[k] = base[k];
        }
        if (opts) {
            for (var o in opts) {
                if (Object.prototype.hasOwnProperty.call(opts, o)) out[o] = opts[o];
            }
        }
        return out;
    }

    function spawn(presetOrConfig, opts, ownerEmitter) {
        if (typeof presetOrConfig === 'string' && !getPreset(presetOrConfig)) {
            console.warn('[ParticleCore] Unknown preset "' + presetOrConfig + '"; spawn skipped.');
            return null;
        }
        var cfg = mergeConfig(presetOrConfig, opts);
        var layerName = cfg.layer || 'overlay';
        var container = getLayerContainer(layerName);
        if (!container) return null;

        if (ownerEmitter && ownerEmitter.maxParticles > 0) {
            if (countEmitterParticles(ownerEmitter) >= ownerEmitter.maxParticles) {
                return null;
            }
        }

        var p = acquireParticle(ownerEmitter, cfg.tag || cfg.owner || null);
        if (!p) return null;
        var spr = p.sprite;

        var bmp = loadParticleBitmap(cfg.image || cfg.texture);
        spr.bitmap = bmp;
        spr.blendMode = normalizeBlendMode(cfg.blend || cfg.blendMode);
        spr.anchor.x = cfg.anchorX != null ? Number(cfg.anchorX) : 0.5;
        spr.anchor.y = cfg.anchorY != null ? Number(cfg.anchorY) : 0.5;

        p.emitter = ownerEmitter || null;
        p.tag = cfg.tag || cfg.owner || null;
        p.protected = !!cfg.protected;
        p.opacity = null;
        p.space = cfg.space || (layerName === 'overlay' ? 'screen' : 'world');
        p.layer = layerName;
        p.age = 0;
        p.maxLife = Math.max(1, randIntRange(cfg.lifeMin, cfg.lifeMax, cfg.life != null ? cfg.life : (cfg.lifetime != null ? cfg.lifetime : 30)));
        p.life = p.maxLife;
        p.easing = cfg.easing || 'linear';

        var baseAngle = cfg.angle != null ? Number(cfg.angle) : randRange(cfg.angleMin, cfg.angleMax, 0);
        var shapeSample = sampleSpawnOffset(cfg, baseAngle);

        var bx = Number(cfg.x != null ? cfg.x : 0);
        var by = Number(cfg.y != null ? cfg.y : 0);
        p.x = bx + shapeSample.dx;
        p.y = by + shapeSample.dy;

        var finalAngle = cfg.alignToShapeAngle ? shapeSample.radialAngle : baseAngle;
        if (cfg.angleSpread != null && Number(cfg.angleSpread) !== 0) {
            finalAngle += (Math.random() - 0.5) * Number(cfg.angleSpread);
        }

        var speed = cfg.speed != null ? Number(cfg.speed) : randRange(cfg.speedMin, cfg.speedMax, 0);
        var rad = degToRad(finalAngle);

        var hasCustomVx = (cfg.vx != null) || (cfg.vxMin != null) || (cfg.vxMax != null);
        var hasCustomVy = (cfg.vy != null) || (cfg.vyMin != null) || (cfg.vyMax != null);

        if (hasCustomVx || hasCustomVy) {
            p.vx = hasCustomVx ? randRange(cfg.vxMin, cfg.vxMax, cfg.vx != null ? cfg.vx : 0) : Math.cos(rad) * speed;
            p.vy = hasCustomVy ? randRange(cfg.vyMin, cfg.vyMax, cfg.vy != null ? cfg.vy : 0) : Math.sin(rad) * speed;
        } else {
            p.vx = Math.cos(rad) * speed;
            p.vy = Math.sin(rad) * speed;
        }

        p.ax = Number(cfg.ax != null ? cfg.ax : (cfg.gravityX || 0));
        p.ay = Number(cfg.ay != null ? cfg.ay : (cfg.gravityY || 0));
        p.damping = cfg.damping != null ? Number(cfg.damping) : (cfg.drag != null ? Number(cfg.drag) : 1);
        p.swirl = Number(cfg.swirl != null ? cfg.swirl : (cfg.tangentialAccel || 0));

        p.waveAmp = Number(cfg.waveAmp || 0);
        p.waveFreq = Number(cfg.waveFreq || 0);
        p.wavePhase = cfg.wavePhase != null ? Number(cfg.wavePhase) : Math.random() * Math.PI * 2;
        var vLen = Math.sqrt(p.vx * p.vx + p.vy * p.vy);
        if (vLen > 0.0001) {
            p.perpX = -p.vy / vLen;
            p.perpY = p.vx / vLen;
        } else {
            p.perpX = -Math.sin(rad);
            p.perpY = Math.cos(rad);
        }

        p.orbitEnabled = !!(cfg.orbitSpeed || cfg.orbitRadius != null || cfg.orbitCenterX != null || cfg.orbitCenterY != null);
        if (p.orbitEnabled) {
            p.orbitCx = cfg.orbitCenterX != null ? Number(cfg.orbitCenterX) : bx;
            p.orbitCy = cfg.orbitCenterY != null ? Number(cfg.orbitCenterY) : by;
            var odx = p.x - p.orbitCx;
            var ody = p.y - p.orbitCy;
            p.orbitRadius = cfg.orbitRadius != null ? Number(cfg.orbitRadius) : Math.sqrt(odx * odx + ody * ody);
            p.orbitAngle = cfg.orbitAngle != null ? degToRad(cfg.orbitAngle) : Math.atan2(ody, odx);
            p.orbitSpeed = degToRad(cfg.orbitSpeed || 0);
            p.orbitRadiusRate = Number(cfg.orbitRadiusRate || 0);
            p.x = p.orbitCx + Math.cos(p.orbitAngle) * p.orbitRadius;
            p.y = p.orbitCy + Math.sin(p.orbitAngle) * p.orbitRadius;
        }

        p.faceVelocity = !!cfg.faceVelocity;
        if (p.rotation !== undefined) {
            var initRot = cfg.rotation != null ? degToRad(cfg.rotation) : degToRad(randRange(cfg.rotMin, cfg.rotMax, 0));
            if (p.faceVelocity && (Math.abs(p.vx) > 0.0001 || Math.abs(p.vy) > 0.0001)) {
                initRot = Math.atan2(p.vy, p.vx);
            }
            p.rotation = initRot;
        }
        p.vRot = cfg.vRot != null ? degToRad(cfg.vRot) : degToRad(randRange(cfg.vRotMin, cfg.vRotMax, 0));

        p.skewXStart = Number(cfg.skewX || 0);
        p.skewXEnd   = cfg.skewXEnd != null ? Number(cfg.skewXEnd) : p.skewXStart;
        p.skewYStart = Number(cfg.skewY || 0);
        p.skewYEnd   = cfg.skewYEnd != null ? Number(cfg.skewYEnd) : p.skewYStart;

        var s0 = cfg.scaleStart != null ? Number(cfg.scaleStart) : (cfg.scale != null ? Number(cfg.scale) : 1);
        var s1 = cfg.scaleEnd != null ? Number(cfg.scaleEnd) : s0;
        p.startScaleX = cfg.scaleXStart != null ? Number(cfg.scaleXStart) : s0;
        p.startScaleY = cfg.scaleYStart != null ? Number(cfg.scaleYStart) : s0;
        p.endScaleX   = cfg.scaleXEnd   != null ? Number(cfg.scaleXEnd)   : s1;
        p.endScaleY   = cfg.scaleYEnd   != null ? Number(cfg.scaleYEnd)   : s1;
        p.scalePulseAmp  = Number(cfg.scalePulseAmp || 0);
        p.scalePulseFreq = Number(cfg.scalePulseFreq || 0.15);

        p.startOpacity = cfg.opacityStart != null ? Number(cfg.opacityStart) : (cfg.opacity != null ? Number(cfg.opacity) : 255);
        p.endOpacity   = cfg.opacityEnd   != null ? Number(cfg.opacityEnd)   : 0;
        p.opacityPulseAmp  = Number(cfg.opacityPulseAmp || 0);
        p.opacityPulseFreq = Number(cfg.opacityPulseFreq || 0.15);

        p.frameCount = normalizeFrameCount(cfg.frames);
        p.frameIndex = cfg.frameIndex != null ? Number(cfg.frameIndex) : null;
        p.animSpeed  = cfg.animSpeed != null ? Number(cfg.animSpeed) : 0.15;
        p.onUpdate   = typeof cfg.onUpdate === 'function' ? cfg.onUpdate : null;
        p.data = cfg.data ? shallowCopyObj(cfg.data) : {};

        p.active = true;
        spr.visible = true;
        spr.opacity = Math.max(0, Math.min(255, Math.round(p.startOpacity)));
        spr.rotation = p.rotation;
        spr.scale.x = p.startScaleX;
        spr.scale.y = p.startScaleY;
        if (spr.skew) {
            spr.skew.x = p.skewXStart;
            spr.skew.y = p.skewYStart;
        }
        if (cfg.zIndex != null && spr.zIndex !== undefined) {
            spr.zIndex = Number(cfg.zIndex);
        }

        var pos = p.space === 'world' ? worldToLayerPixels(p.x, p.y, p.layer) : { x: p.x, y: p.y };
        spr.x = pos.x;
        spr.y = pos.y;
        spr.applyFrame(p.frameCount, p.frameIndex, p.animSpeed, 0);

        container.addChild(spr);
        _activeParticles.push(p);

        if (typeof cfg.onSpawn === 'function') {
            cfg.onSpawn(p, ownerEmitter || null);
        }

        return p;
    }

    function createEmitter(presetOrConfig, opts) {
        if (typeof presetOrConfig === 'string' && !getPreset(presetOrConfig)) {
            console.warn('[ParticleCore] Unknown preset "' + presetOrConfig + '"; emitter skipped.');
            return null;
        }
        var cfg = mergeConfig(presetOrConfig, opts);
        ensureSceneLayers(SceneManager._scene);

        var startX = Number(cfg.x != null ? cfg.x : 0);
        var startY = Number(cfg.y != null ? cfg.y : 0);
        var hasExplicitTarget = (cfg.targetX != null && !isNaN(Number(cfg.targetX))) &&
            (cfg.targetY != null && !isNaN(Number(cfg.targetY)));
        var travelDur = Math.max(0, Number(cfg.travelDuration != null ? cfg.travelDuration : (cfg.duration > 0 ? cfg.duration : 0)));

        var emitter = {
            config: cfg,
            x: startX,
            y: startY,
            _startX: startX,
            _startY: startY,
            _targetX: hasExplicitTarget ? Number(cfg.targetX) : startX,
            _targetY: hasExplicitTarget ? Number(cfg.targetY) : startY,
            _hasTravel: hasExplicitTarget && travelDur > 0,
            _travelDuration: travelDur,
            _travelArc: Number(cfg.travelArc || 0),
            vx: Number(cfg.emitterVx != null ? cfg.emitterVx : (cfg.vx || 0)),
            vy: Number(cfg.emitterVy != null ? cfg.emitterVy : (cfg.vy || 0)),
            follow: cfg.follow || null,
            followOffsetX: Number(cfg.followOffsetX || 0),
            followOffsetY: Number(cfg.followOffsetY || 0),
            baseInterval: Math.max(1, Number(cfg.interval != null ? cfg.interval : (cfg.rate != null ? cfg.rate : 4))),
            intervalJitter: Math.max(0, Math.min(0.95, Number(cfg.intervalJitter || 0))),
            burstMin: Math.max(1, Number(cfg.burstMin != null ? cfg.burstMin : (cfg.burstCount != null ? cfg.burstCount : (cfg.count != null ? cfg.count : 1)))),
            burstMax: Math.max(1, Number(cfg.burstMax != null ? cfg.burstMax : (cfg.burstCount != null ? cfg.burstCount : (cfg.count != null ? cfg.count : 1)))),
            delay: Math.max(0, Number(cfg.delay || 0)),
            duration: cfg.duration != null ? Number(cfg.duration) : -1,
            maxParticles: Math.max(0, Number(cfg.maxParticles || 0)),
            timer: 0,
            age: 0,
            active: true,
            ephemeral: true
        };
        if (emitter.burstMax < emitter.burstMin) emitter.burstMax = emitter.burstMin;

        syncEmitterPosition(emitter);

        // M23: register before first emission so onSpawn can stop the
        // emitter; initialBurst waits for delay like regular emission.
        emitter._pendingInitialBurst = (cfg.initialBurst && Number(cfg.initialBurst) > 0)
            ? Math.floor(Number(cfg.initialBurst)) : 0;
        _activeEmitters.push(emitter);

        if (emitter.delay <= 0) {
            if (cfg.immediate !== false) {
                emitNow(emitter);
            }
            if (emitter._pendingInitialBurst > 0 && emitter.active) {
                emitCount(emitter, emitter._pendingInitialBurst);
            }
            emitter._pendingInitialBurst = 0;
            emitter.timer = computeNextInterval(emitter);
        } else {
            emitter.timer = emitter.delay;
        }

        return emitter;
    }

    function computeNextInterval(emitter) {
        if (!emitter.intervalJitter) return emitter.baseInterval;
        var delta = emitter.baseInterval * emitter.intervalJitter;
        return Math.max(1, Math.round(emitter.baseInterval + (Math.random() * 2 - 1) * delta));
    }

    function syncEmitterPosition(emitter) {
        if (!emitter) return;
        var layerName = emitter.config.layer || 'overlay';
        var followed = resolveFollowTarget(emitter.follow, layerName);
        if (followed) {
            emitter.x = followed.x + emitter.followOffsetX;
            emitter.y = followed.y + emitter.followOffsetY;
            return;
        }
        if (emitter._hasTravel) {
            var activeAge = Math.max(0, emitter.age - emitter.delay);
            var t = Math.max(0, Math.min(1, activeAge / Math.max(1, emitter._travelDuration)));
            var bx = emitter._startX + (emitter._targetX - emitter._startX) * t;
            var by = emitter._startY + (emitter._targetY - emitter._startY) * t;
            if (emitter._travelArc !== 0) {
                var dx = emitter._targetX - emitter._startX;
                var dy = emitter._targetY - emitter._startY;
                var len = Math.sqrt(dx * dx + dy * dy) || 1;
                var nx = -dy / len;
                var ny = dx / len;
                var arc = Math.sin(t * Math.PI) * emitter._travelArc;
                bx += nx * arc;
                by += ny * arc;
            }
            emitter.x = bx;
            emitter.y = by;
            return;
        }
        emitter.x += emitter.vx;
        emitter.y += emitter.vy;
    }

    function emitCount(emitter, count) {
        if (!emitter || !emitter.active) return;
        for (var i = 0; i < count; i++) {
            if (!emitter.active) break;
            if (emitter.maxParticles > 0 && countEmitterParticles(emitter) >= emitter.maxParticles) {
                break;
            }
            spawn(emitter.config, {
                x: emitter.x,
                y: emitter.y
            }, emitter);
        }
    }

    function emitNow(emitter) {
        if (!emitter || !emitter.active) return;
        var count = randIntRange(emitter.burstMin, emitter.burstMax, 1);
        emitCount(emitter, count);
    }

    function setEmitterPos(emitter, x, y) {
        if (!emitter) return;
        emitter.x = Number(x);
        emitter.y = Number(y);
        if (!emitter._hasTravel) {
            emitter._startX = emitter.x;
            emitter._startY = emitter.y;
        }
    }

    function setEmitterTarget(emitter, x, y) {
        if (!emitter) return;
        emitter._targetX = Number(x);
        emitter._targetY = Number(y);
        if (!emitter._hasTravel && emitter._travelDuration > 0) {
            emitter._startX = emitter.x;
            emitter._startY = emitter.y;
            emitter._hasTravel = true;
        }
    }

    function stopEmitter(emitter, killOwnedParticles) {
        if (!emitter) return;
        emitter.active = false;
        var idx = _activeEmitters.indexOf(emitter);
        if (idx >= 0) _activeEmitters.splice(idx, 1);

        if (killOwnedParticles) {
            for (var i = _activeParticles.length - 1; i >= 0; i--) {
                if (_activeParticles[i].emitter === emitter) {
                    releaseParticle(_activeParticles[i], true);
                }
            }
        }
    }

    function killParticlesByTag(tag) {
        if (!tag) return 0;
        var killed = 0;
        for (var i = _activeParticles.length - 1; i >= 0; i--) {
            if (_activeParticles[i].tag === tag && !_activeParticles[i].protected) {
                releaseParticle(_activeParticles[i], true);
                killed++;
            }
        }
        return killed;
    }

    function clearAllParticlesAndEmitters() {
        for (var i = _activeParticles.length - 1; i >= 0; i--) {
            releaseParticle(_activeParticles[i], false);
        }
        _activeParticles = [];
        _activeEmitters = [];
        _layers = null;
        _attachedScene = null;
    }

    function shallowCopyObj(src) {
    var out = {};
    if (!src || typeof src !== 'object') return out;
    for (var k in src) {
        if (Object.prototype.hasOwnProperty.call(src, k)) {
            out[k] = src[k];
        }
    }
    return out;
}

    // ================================================================
    // Simulation Update Loop
    // ================================================================
    function isBattleHitStopBlocking(scene) {
        if (!HITSTOP_PAUSE_PARTICLES || !scene) return false;
        return typeof scene.isHitStopActive === 'function' && scene.isHitStopActive();
    }

    function updateParticlesAndEmitters() {
        var scene = SceneManager._scene;
        if (!scene) return;
        ensureSceneLayers(scene);
        if (isBattleHitStopBlocking(scene)) return;

        for (var eIdx = _activeEmitters.length - 1; eIdx >= 0; eIdx--) {
            var em = _activeEmitters[eIdx];
            if (!em || !em.active) {
                _activeEmitters.splice(eIdx, 1);
                continue;
            }
            em.age++;
            syncEmitterPosition(em);

            if (em.age > em.delay) {
                if (em._pendingInitialBurst > 0) {
                    emitCount(em, em._pendingInitialBurst);
                    em._pendingInitialBurst = 0;
                    em.timer = computeNextInterval(em);
                }
                em.timer--;
                if (em.timer <= 0) {
                    emitNow(em);
                    em.timer = computeNextInterval(em);
                }
            }

            if (em.duration >= 0 && em.age >= em.duration) {
                em.active = false;
                _activeEmitters.splice(eIdx, 1);
            }
        }

        for (var i = _activeParticles.length - 1; i >= 0; i--) {
            var p = _activeParticles[i];
            if (!p || !p.active) {
                _activeParticles.splice(i, 1);
                continue;
            }

            p.age++;
            if (p.age >= p.maxLife) {
                releaseParticle(p, true);
                continue;
            }

            var rawT = Math.max(0, Math.min(1, p.age / p.maxLife));
            var t = applyEasing(rawT, p.easing);

            if (p.orbitEnabled) {
                p.orbitAngle += p.orbitSpeed;
                p.orbitRadius = Math.max(0, p.orbitRadius + p.orbitRadiusRate);
                p.x = p.orbitCx + Math.cos(p.orbitAngle) * p.orbitRadius;
                p.y = p.orbitCy + Math.sin(p.orbitAngle) * p.orbitRadius;
            } else {
                if (p.swirl !== 0) {
                    var spd = Math.sqrt(p.vx * p.vx + p.vy * p.vy);
                    if (spd > 0.0001) {
                        p.vx += (-p.vy / spd) * p.swirl;
                        p.vy += (p.vx / spd) * p.swirl;
                    }
                }
                p.vx = (p.vx + p.ax) * p.damping;
                p.vy = (p.vy + p.ay) * p.damping;
                p.x += p.vx;
                p.y += p.vy;
            }

            var drawX = p.x;
            var drawY = p.y;
            if (p.waveAmp !== 0 && p.waveFreq !== 0) {
                var waveOffset = Math.sin(p.age * p.waveFreq + p.wavePhase) * p.waveAmp;
                drawX += p.perpX * waveOffset;
                drawY += p.perpY * waveOffset;
            }

            if (p.faceVelocity && !p.orbitEnabled && (Math.abs(p.vx) > 0.0001 || Math.abs(p.vy) > 0.0001)) {
                p.rotation = Math.atan2(p.vy, p.vx);
            } else {
                p.rotation += p.vRot;
            }

            if (p.onUpdate) {
                p.onUpdate(p, t);
            }

            var spr = p.sprite;
            var pos = p.space === 'world' ? worldToLayerPixels(drawX, drawY, p.layer) : { x: drawX, y: drawY };

            var sx = p.startScaleX + (p.endScaleX - p.startScaleX) * t;
            var sy = p.startScaleY + (p.endScaleY - p.startScaleY) * t;
            if (p.scalePulseAmp !== 0) {
                var sPulse = 1 + Math.sin(p.age * p.scalePulseFreq) * p.scalePulseAmp;
                sx *= sPulse;
                sy *= sPulse;
            }

            var op = p.startOpacity + (p.endOpacity - p.startOpacity) * t;
            if (p.opacityPulseAmp !== 0) {
                op += Math.sin(p.age * p.opacityPulseFreq) * p.opacityPulseAmp;
            }
            // M19: onUpdate may set p.opacity as an explicit override
            // (god rays / foliage bell curves); honor it.
            if (p.opacity != null) op = p.opacity;

            spr.x = pos.x;
            spr.y = pos.y;
            spr.rotation = p.rotation;
            spr.scale.x = sx;
            spr.scale.y = sy;
            spr.opacity = Math.max(0, Math.min(255, Math.round(op)));
            if (spr.skew) {
                spr.skew.x = p.skewXStart + (p.skewXEnd - p.skewXStart) * t;
                spr.skew.y = p.skewYStart + (p.skewYEnd - p.skewYStart) * t;
            }
            spr.applyFrame(p.frameCount, p.frameIndex, p.animSpeed, p.age);
        }
    }

    // ================================================================
    // Scene Lifecycle Hooks (Ephemeral Cleanup on Scene / Map Change)
    // ================================================================
    var _SceneManager_goto = SceneManager.goto;
    SceneManager.goto = function(sceneClass) {
        clearAllParticlesAndEmitters();
        _SceneManager_goto.call(this, sceneClass);
    };

    var _SceneManager_push = SceneManager.push;
    SceneManager.push = function(sceneClass) {
        clearAllParticlesAndEmitters();
        _SceneManager_push.call(this, sceneClass);
    };

    var _Scene_Base_update = Scene_Base.prototype.update;
    Scene_Base.prototype.update = function() {
        _Scene_Base_update.call(this);
        if (SceneManager._scene === this) {
            updateParticlesAndEmitters();
        }
    };

    var _Scene_Base_terminate = Scene_Base.prototype.terminate;
    Scene_Base.prototype.terminate = function() {
        if (_attachedScene === this) {
            clearAllParticlesAndEmitters();
        }
        _Scene_Base_terminate.call(this);
    };

    window.ParticleCore = {
        registerPreset:       registerPreset,
        getPreset:            getPreset,
        spawn:                spawn,
        createEmitter:        createEmitter,
        stopEmitter:          stopEmitter,
        setEmitterPos:        setEmitterPos,
        setEmitterTarget:     setEmitterTarget,
        setLayerBehindSprite: setLayerBehindSprite,
        clearSceneParticles:  clearAllParticlesAndEmitters,
        killByTag:            killParticlesByTag,
        getLayerContainer:    getLayerContainer,
        loadBitmap:           loadParticleBitmap
    };
})();