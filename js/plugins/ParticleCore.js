/*:
 * @plugindesc v2.0.0 Core particle engine: variants, color ramps, flipbooks, trails, sub-emitters, physics, beams support & scene layers.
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
 * ParticleCore.js v2.0.0
 * ===================================
 * Backward-compatible foundation for the RPG Maker MV particle system.
 * Existing image/texture, frames:1|3, emitter, tag, protected-particle,
 * hit-stop, god-ray p.age/p.life/p.opacity, and scene-cleanup semantics are
 * preserved. New fields are additive and optional.
 *
 * Identity, variants & layering:
 *   image / texture          Single texture. Takes precedence over images.
 *   images: ['smoke_a',...]  Texture variants, selected per particle.
 *   imageMode: 'random' (default; avoids immediate repeat when possible),
 *              'cycle', or 'weighted'.
 *   imageWeights: [3,1,1]    Used by weighted mode; invalid entries become 1,
 *                            zero excludes an entry unless all weights are 0.
 *   layer: 'ground'|'world'|'overlay'; space: 'world'|'screen'
 *   blend: 'normal'|'add'|'multiply'|'screen'; anchorX/Y; zIndex; tag
 *   The selected texture name is exposed as p.image.
 *
 * Color (white/grayscale textures tint best):
 *   tint, colorStart, colorMid, colorEnd
 *     Hex number (0xff8040) or string ('#ff8040'; '#f80' also accepted).
 *     tint supplies both ends unless colorStart/colorEnd override it.
 *     Missing mid color is the start/end midpoint.
 *   colorMidPoint: 0..1 (default 0.5)
 *   colorEasing: 'linear'|'easeIn'|'easeOut'|'easeInOut'
 *   palette: [0xff8040, '#80c0ff', {start:0xffffff,mid:0xffcc66,end:0xff3300}]
 *     One entry is chosen per particle. Explicit tint/color fields override
 *     the corresponding palette component.
 *   onUpdate(p,t) may set p.tint to a hex number/string as an explicit
 *   override, analogous to p.opacity. Set p.tint=null to resume the ramp.
 *   p.currentTint always contains the last applied numeric tint.
 *
 * Flipbooks:
 *   Legacy: frames:1|3, frameIndex, animSpeed (frames per update).
 *   Grid: frameCols, frameRows. If either is present it defines the sheet;
 *         otherwise frames:3 means a 3x1 strip and frames:1 means 1x1.
 *   frameStart, frameEnd     Inclusive row-major frame range.
 *   frameMode: 'loop' (default), 'once', 'pingpong', 'random', 'life'.
 *   frameOffset: number|'random' (default 0)
 *   frameRate                Optional alias for animSpeed; when present it
 *                            wins. Units are frames per update, e.g. 0.15.
 *   frameIndex               Fixed absolute frame; overrides animation.
 *
 * Trails:
 *   trail: {
 *     interval:2,              Frames between ghosts (minimum 1).
 *     life:18,                 Ghost lifetime.
 *     image:'glow',            Or images/imageWeights/imageMode.
 *     blend:'add',             Defaults to the parent blend.
 *     scaleStart:1, scaleEnd:0.2, opacityStart:160, opacityEnd:0,
 *     inheritVelocity:0,       true=1, false=0, or a numeric factor.
 *     inheritRotation:true, inheritColor:true,
 *     maxCount:24,             Maximum simultaneously alive ghosts.
 *     layer/space/tag/zIndex   Default to parent layer/space/tag; zIndex is
 *                              parent zIndex-0.001 when not specified.
 *     recursive:false,         Ghosts do not create trails by default.
 *     allowSubEmitters:false,  Ghosts do not run sub-emitters by default.
 *     owner:'emitter'          Optional; otherwise ghosts are emitterless.
 *   }
 *   Ghosts are queued and spawned after the particle update loop. They are
 *   never protected. Inheriting the parent tag lets killByTag remove them
 *   while protected conductors remain exempt.
 *
 * Sub-emitters:
 *   subEmitters: [{
 *     trigger:'birth'|'interval'|'lifeFraction'|'death',
 *     at:0.5,                  lifeFraction point, 0..1.
 *     interval:10,             interval trigger period in frames.
 *     preset:'spark_burst',    Registered preset name, OR
 *     config:{image:'spark',life:20,...},
 *     options:{...},           Optional overrides merged over preset/config.
 *     count:6,                 Or countMin/countMax. Clamped to 0..64.
 *     probability:1,           0..1, rolled once per trigger.
 *     inheritVelocity:false,   true, false, or numeric factor.
 *     velocityScale:1,         Multiplier when inheriting velocity.
 *     inheritColor:false,      Captured tint unless child color is explicit.
 *     delay:0,                 Deferred frames before spawning.
 *     maxDepth:3,              Default 3; hard maximum 6.
 *     allowProtected:false     Descendants are unprotected by default.
 *   }]
 *   Descendants inherit parent x/y, layer, space, and tag unless their config
 *   overrides them. They are emitterless. Spawns are deferred until after the
 *   particle loop; chains advance at most one queue generation per frame.
 *   A 96-descendant-per-frame budget and 256-entry queue cap degrade excess
 *   work before frame rate. Death means natural lifetime expiry only: tag
 *   kills, emitter kills, pool recycling, and scene cleanup do not fire it.
 *
 * Emitter timing & travel:
 *   x, y, vx, vy (emitter drift; also particle velocity fallback, as before),
 *   emitterVx, emitterVy, follow, followOffsetX/Y,
 *   targetX, targetY, travelDuration, travelArc,
 *   interval/rate, intervalJitter, burstCount/count, burstMin, burstMax,
 *   initialBurst, delay, duration (-1=infinite), maxParticles, immediate.
 *   Burst counts are clamped to 512 and particle life to 36000 frames.
 *
 * Spawn shapes:
 *   shape:'point'|'line'|'rect'|'circle'|'ring'|'arc',
 *   spreadXMin/Max, spreadYMin/Max, width, height, radius, innerRadius,
 *   arcStart, arcEnd, alignToShapeAngle.
 *
 * Motion & visual curves:
 *   life/lifetime, lifeMin/Max, angle/angleMin/Max/angleSpread,
 *   speed/speedMin/Max, vx/vy/vxMin/Max/vyMin/Max,
 *   ax/gravityX, ay/gravityY, damping/drag, tangentialAccel/swirl,
 *   waveAmp/Freq/Phase, orbitCenterX/Y, orbitSpeed, orbitRadiusRate,
 *   easing, scale/scaleStart/End, scaleX/YStart/End, scalePulseAmp/Freq,
 *   opacity/opacityStart/End, opacityPulseAmp/Freq,
 *   rotation/rotMin/Max, faceVelocity, vRot/vRotMin/Max,
 *   skewX/Y, skewXEnd/YEnd, onSpawn(p,emitter), onUpdate(p,t).
 *
 * Examples:
 *   ParticleCore.spawn({
 *     images:['smoke_a','smoke_b','smoke_c'], imageMode:'weighted',
 *     imageWeights:[3,2,1], x:480, y:300, life:70,
 *     colorStart:'#ffffff', colorMid:'#ffb060', colorEnd:'#402020',
 *     trail:{interval:2,life:20,opacityStart:120,opacityEnd:0}
 *   });
 *
 *   ParticleCore.spawn({
 *     image:'flame_sheet', frameCols:4, frameRows:2,
 *     frameStart:0, frameEnd:7, frameMode:'pingpong',
 *     frameOffset:'random', frameRate:0.2, x:480, y:300, life:90
 *   });
 *
 *   ParticleCore.spawn({
 *     image:'mote', x:480, y:300, life:45,
 *     subEmitters:[
 *       {trigger:'interval',interval:6,count:2,inheritColor:true,
 *        config:{image:'spark',life:18,speedMin:0.5,speedMax:1.5,
 *                angleMin:0,angleMax:360,opacityEnd:0}},
 *       {trigger:'death',count:14,inheritVelocity:0.35,
 *        config:{image:'shard',life:28,speedMin:1,speedMax:3,
 *                angleMin:0,angleMax:360,gravityY:0.08,opacityEnd:0}}
 *     ]
 *   });
 *
 * Public API (window.ParticleCore):
 *   registerPreset(name, config)  Stores a nested clone.
 *   getPreset(name)               Returns a nested clone, or null.
 *   hasPreset(name), listPresets()
 *   spawn(presetNameOrConfig, opts)
 *   createEmitter(presetNameOrConfig, opts)
 *   stopEmitter(emitter, killOwnedParticles)
 *   setEmitterPos(emitter,x,y), setEmitterTarget(emitter,x,y)
 *   setLayerBehindSprite(layerName,targetSprite)
 *   clearSceneParticles(), killByTag(tag), getLayerContainer(layerName)
 *   loadBitmap(filename)
 *   preloadImages(nameOrArray)    Returns number of names submitted.
 *   getStats() -> {activeParticles,activeEmitters,poolSize,queuedSpawns,
 *                  spawned,dropped}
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
    var _spawnQueue = [];
    var _variantState = Object.create(null);
    var _variantStateCount = 0;
    var _statsSpawned = 0;
    var _statsDropped = 0;
    var MAX_PARTICLE_LIFE = 36000;
    var MAX_BURST_COUNT = 512;
    var MAX_DESCENDANT_DEPTH = 6;
    var DESCENDANT_FRAME_BUDGET = 96;
    var SPAWN_QUEUE_CAP = 256;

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

    function clampNumber(value, minValue, maxValue, fallback) {
        var n = Number(value);
        if (!isFinite(n)) n = Number(fallback);
        if (!isFinite(n)) n = minValue;
        return Math.max(minValue, Math.min(maxValue, n));
    }

    function cloneNested(value, seen) {
        if (!value || typeof value !== 'object') return value;
        var isArray = Object.prototype.toString.call(value) === '[object Array]';
        var proto = Object.getPrototypeOf ? Object.getPrototypeOf(value) : null;
        var isPlain = proto === Object.prototype || proto === null;
        if (!isArray && !isPlain) return value;
        seen = seen || [];
        if (seen.indexOf(value) >= 0) return null;
        seen.push(value);
        var out;
        var i;
        if (isArray) {
            out = [];
            for (i = 0; i < value.length; i++) out.push(cloneNested(value[i], seen));
        } else {
            out = {};
            for (var k in value) {
                if (Object.prototype.hasOwnProperty.call(value, k)) {
                    out[k] = cloneNested(value[k], seen);
                }
            }
        }
        seen.pop();
        return out;
    }

    function parseColor(value) {
        if (typeof value === 'number' && isFinite(value)) {
            return Math.max(0, Math.min(0xffffff, Math.floor(value)));
        }
        if (typeof value !== 'string') return null;
        var text = value.replace(/^\s+|\s+$/g, '');
        var match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text);
        if (!match) {
            match = /^0x([0-9a-f]{6})$/i.exec(text);
            if (!match) return null;
        }
        var hex = match[1];
        if (hex.length === 3) {
            hex = hex.charAt(0) + hex.charAt(0) + hex.charAt(1) + hex.charAt(1) +
                hex.charAt(2) + hex.charAt(2);
        }
        return parseInt(hex, 16);
    }

    function mixColor(a, b, t) {
        t = Math.max(0, Math.min(1, Number(t) || 0));
        var ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
        var br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
        var r = Math.round(ar + (br - ar) * t);
        var g = Math.round(ag + (bg - ag) * t);
        var bl = Math.round(ab + (bb - ab) * t);
        return (r << 16) | (g << 8) | bl;
    }

    function resolveColorRamp(cfg) {
        var start = null, mid = null, end = null;
        if (cfg.palette && Object.prototype.toString.call(cfg.palette) === '[object Array]' && cfg.palette.length > 0) {
            var entry = cfg.palette[Math.floor(Math.random() * cfg.palette.length)];
            if (entry && typeof entry === 'object') {
                start = parseColor(entry.start != null ? entry.start : entry.colorStart);
                mid = parseColor(entry.mid != null ? entry.mid : entry.colorMid);
                end = parseColor(entry.end != null ? entry.end : entry.colorEnd);
                if (start == null && entry.color != null) start = parseColor(entry.color);
                if (end == null && entry.color != null) end = parseColor(entry.color);
                if (start == null && entry.tint != null) start = parseColor(entry.tint);
                if (end == null && entry.tint != null) end = parseColor(entry.tint);
            } else {
                start = parseColor(entry);
                end = start;
            }
        }
        var tint = parseColor(cfg.tint);
        if (tint != null) { start = tint; end = tint; }
        var explicitStart = parseColor(cfg.colorStart);
        var explicitMid = parseColor(cfg.colorMid);
        var explicitEnd = parseColor(cfg.colorEnd);
        if (explicitStart != null) start = explicitStart;
        if (explicitMid != null) mid = explicitMid;
        if (explicitEnd != null) end = explicitEnd;
        if (start == null && end == null) {
            start = 0xffffff; end = 0xffffff;
        } else if (start == null) {
            start = end;
        } else if (end == null) {
            end = start;
        }
        if (mid == null) mid = mixColor(start, end, 0.5);
        return {
            start: start,
            mid: mid,
            end: end,
            midPoint: clampNumber(cfg.colorMidPoint, 0.01, 0.99, 0.5),
            easing: cfg.colorEasing || 'linear'
        };
    }

    function colorAtRamp(ramp, rawT) {
        var t = applyEasing(rawT, ramp.easing);
        if (t <= ramp.midPoint) return mixColor(ramp.start, ramp.mid, t / ramp.midPoint);
        return mixColor(ramp.mid, ramp.end, (t - ramp.midPoint) / (1 - ramp.midPoint));
    }

    function validImageNames(images) {
        var out = [];
        if (!images || Object.prototype.toString.call(images) !== '[object Array]') return out;
        for (var i = 0; i < images.length; i++) {
            if (images[i] != null && String(images[i]).replace(/^\s+|\s+$/g, '') !== '') {
                out.push(String(images[i]));
            }
        }
        return out;
    }

    function chooseVariantImage(cfg) {
        var names = [];
        var sourceWeights = [];
        if (cfg.images && Object.prototype.toString.call(cfg.images) === '[object Array]') {
            for (var n = 0; n < cfg.images.length; n++) {
                if (cfg.images[n] != null && String(cfg.images[n]).replace(/^\s+|\s+$/g, '') !== '') {
                    names.push(String(cfg.images[n]));
                    sourceWeights.push(cfg.imageWeights ? cfg.imageWeights[n] : null);
                }
            }
        }
        if (names.length === 0) return null;
        if (names.length === 1) return names[0];
        var mode = String(cfg.imageMode || 'random').toLowerCase();
        var key = mode + '\u0001' + names.join('\u0001');
        if (!_variantState[key]) {
            if (_variantStateCount >= 128) {
                _variantState = Object.create(null);
                _variantStateCount = 0;
            }
            _variantState[key] = { last: -1, cycle: 0 };
            _variantStateCount++;
        }
        var state = _variantState[key];
        var idx;
        if (mode === 'cycle') {
            idx = state.cycle % names.length;
            state.cycle = (state.cycle + 1) % names.length;
        } else if (mode === 'weighted') {
            var weights = [];
            var total = 0;
            for (var i = 0; i < names.length; i++) {
                var w = sourceWeights[i] != null ? Number(sourceWeights[i]) : 1;
                if (!isFinite(w) || w < 0) w = 1;
                weights.push(w);
                total += w;
            }
            if (total <= 0) {
                idx = Math.floor(Math.random() * names.length);
            } else {
                var roll = Math.random() * total;
                idx = names.length - 1;
                for (var j = 0; j < weights.length; j++) {
                    roll -= weights[j];
                    if (roll < 0) { idx = j; break; }
                }
            }
        } else {
            idx = Math.floor(Math.random() * names.length);
            if (idx === state.last) {
                idx = (idx + 1 + Math.floor(Math.random() * (names.length - 1))) % names.length;
            }
        }
        state.last = idx;
        return names[idx];
    }

    function inheritanceFactor(value, defaultValue) {
        if (value === true) return 1;
        if (value === false) return 0;
        if (value == null) return defaultValue;
        var n = Number(value);
        return isFinite(n) ? n : defaultValue;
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

    PooledParticleSprite.prototype.applyFrame = function(particleOrFrameCount, frameIndex, animSpeed, age) {
        if (!this.bitmap || !this.bitmap.isReady()) return;
        var w = this.bitmap.width;
        var h = this.bitmap.height;
        if (w <= 0 || h <= 0) return;

        var cols, rows, start, end, mode, offset, rate, currentAge, maxLife, fixed;
        if (particleOrFrameCount && typeof particleOrFrameCount === 'object') {
            var p = particleOrFrameCount;
            cols = Math.max(1, Math.floor(p.frameCols || 1));
            rows = Math.max(1, Math.floor(p.frameRows || 1));
            start = Math.floor(p.frameStart || 0);
            end = Math.floor(p.frameEnd != null ? p.frameEnd : cols * rows - 1);
            mode = p.frameMode || 'loop';
            offset = Number(p.frameOffset || 0);
            rate = Number(p.animSpeed != null ? p.animSpeed : 0.15);
            currentAge = Number(p.age || 0);
            maxLife = Math.max(1, Number(p.maxLife || 1));
            fixed = p.frameIndex;
        } else {
            // Legacy direct-call compatibility: frames:1|3 strip.
            cols = Number(particleOrFrameCount) === 3 ? 3 : 1;
            rows = 1;
            start = 0;
            end = cols - 1;
            mode = 'loop';
            offset = 0;
            rate = Number(animSpeed || 0.15);
            currentAge = Number(age || 0);
            maxLife = 1;
            fixed = frameIndex;
        }

        var total = cols * rows;
        start = Math.max(0, Math.min(total - 1, start));
        end = Math.max(start, Math.min(total - 1, end));
        var length = end - start + 1;
        var local;
        if (fixed != null) {
            local = Math.max(0, Math.min(length - 1, Math.floor(Number(fixed) || 0) - start));
            // frameIndex is absolute for grid sheets; legacy values 0..2 also
            // remain absolute because legacy start is always 0.
            if (particleOrFrameCount && typeof particleOrFrameCount === 'object' &&
                Math.floor(Number(fixed) || 0) < start) local = 0;
        } else if (length <= 1) {
            local = 0;
        } else if (mode === 'once') {
            local = Math.min(length - 1, Math.floor(currentAge * rate + offset));
            if (local < 0) local = 0;
        } else if (mode === 'pingpong') {
            var period = (length - 1) * 2;
            var step = Math.floor(currentAge * rate + offset) % period;
            if (step < 0) step += period;
            local = step < length ? step : period - step;
        } else if (mode === 'random') {
            var seed = Math.floor(currentAge * rate + offset);
            var hash = Math.sin(seed * 127.1 + offset * 311.7) * 43758.5453;
            local = Math.floor((hash - Math.floor(hash)) * length);
        } else if (mode === 'life') {
            var lifeT = Math.max(0, Math.min(1, currentAge / maxLife));
            local = Math.round(lifeT * (length - 1));
        } else {
            local = Math.floor(currentAge * rate + offset) % length;
            if (local < 0) local += length;
        }

        var idx = start + local;
        var fw = w / cols;
        var fh = h / rows;
        this.setFrame((idx % cols) * fw, Math.floor(idx / cols) * fh, fw, fh);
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
            frameCols: 1,
            frameRows: 1,
            frameStart: 0,
            frameEnd: 0,
            frameMode: 'loop',
            frameOffset: 0,
            frameIndex: null,
            animSpeed: 0.15,
            image: null,
            tint: null,
            currentTint: 0xffffff,
            colorRamp: null,
            blend: 'normal',
            depth: 0,
            trail: null,
            trailToken: null,
            subEmitters: null,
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

    function resetParticleSprite(p) {
        var spr = p && p.sprite;
        if (!spr) return;
        spr.visible = false;
        spr.bitmap = null;
        spr.opacity = 255;
        spr.rotation = 0;
        if (spr.scale) { spr.scale.x = 1; spr.scale.y = 1; }
        if (spr.anchor) { spr.anchor.x = 0.5; spr.anchor.y = 0.5; }
        if (spr.skew) { spr.skew.x = 0; spr.skew.y = 0; }
        spr.blendMode = normalizeBlendMode('normal');
        spr.tint = 0xffffff;
        if (spr.zIndex !== undefined) spr.zIndex = 0;
        if (spr.parent) spr.parent.removeChild(spr);
    }

    function releaseParticle(p, removeFromActiveList) {
        if (!p) return;
        if (p._trailToken) {
            p._trailToken.alive = Math.max(0, p._trailToken.alive - 1);
            p._trailToken = null;
        }
        p.active = false;
        p.emitter = null;
        p.tag = null;
        p.protected = false;
        p.opacity = null;
        p.tint = null;
        p.currentTint = 0xffffff;
        p.colorRamp = null;
        p.image = null;
        p.blend = 'normal';
        p.depth = 0;
        p.trail = null;
        p.trailToken = null;
        p.subEmitters = null;
        p._subEmitterConfig = null;
        p.onUpdate = null;
        p.data = null;
        resetParticleSprite(p);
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
        _presets[String(name).trim()] = cloneNested(config);
    }

    function getPreset(name) {
        if (!name) return null;
        var preset = _presets[String(name).trim()] || null;
        return preset ? cloneNested(preset) : null;
    }

    function hasPreset(name) {
        return !!getPreset(name);
    }

    function listPresets() {
        var out = [];
        for (var name in _presets) {
            if (Object.prototype.hasOwnProperty.call(_presets, name)) out.push(name);
        }
        out.sort();
        return out;
    }

    function preloadImages(names) {
        var list = Object.prototype.toString.call(names) === '[object Array]' ? names : [names];
        var submitted = 0;
        for (var i = 0; i < list.length; i++) {
            if (list[i] != null && String(list[i]).replace(/^\s+|\s+$/g, '') !== '') {
                loadParticleBitmap(list[i]);
                submitted++;
            }
        }
        return submitted;
    }

    function getStats() {
        var active = 0;
        for (var i = 0; i < _activeParticles.length; i++) {
            if (_activeParticles[i] && _activeParticles[i].active) active++;
        }
        initPool();
        return {
            activeParticles: active,
            activeEmitters: _activeEmitters.length,
            poolSize: _pool.length,
            queuedSpawns: _spawnQueue.length,
            spawned: _statsSpawned,
            dropped: _statsDropped
        };
    }

    function mergeConfig(presetOrConfig, opts) {
        var base = typeof presetOrConfig === 'string'
            ? (getPreset(presetOrConfig) || {})
            : (presetOrConfig || {});
        var out = {};
        var nested = {
            images: true, imageWeights: true, palette: true,
            trail: true, subEmitters: true, data: true
        };
        for (var k in base) {
            if (Object.prototype.hasOwnProperty.call(base, k)) {
                out[k] = nested[k] ? cloneNested(base[k]) : base[k];
            }
        }
        if (opts) {
            for (var o in opts) {
                if (Object.prototype.hasOwnProperty.call(opts, o)) {
                    out[o] = nested[o] ? cloneNested(opts[o]) : opts[o];
                }
            }
        }
        return out;
    }

    function queueDescendant(config, opts, ownerEmitter, delay, depth, trailToken) {
        if (_spawnQueue.length >= SPAWN_QUEUE_CAP) {
            _statsDropped++;
            return false;
        }
        _spawnQueue.push({
            config: cloneNested(config || {}),
            opts: cloneNested(opts || {}),
            ownerEmitter: ownerEmitter || null,
            delay: Math.max(0, Math.floor(clampNumber(delay, 0, 36000, 0))),
            depth: depth,
            trailToken: trailToken || null
        });
        return true;
    }

    function captureParticleState(p) {
        return {
            x: p.x, y: p.y, vx: p.vx, vy: p.vy,
            rotation: p.rotation,
            scaleX: p.sprite && p.sprite.scale ? p.sprite.scale.x : p.startScaleX,
            scaleY: p.sprite && p.sprite.scale ? p.sprite.scale.y : p.startScaleY,
            opacity: p.sprite ? p.sprite.opacity : p.startOpacity,
            tint: p.currentTint,
            image: p.image,
            blend: p.blend,
            layer: p.layer,
            space: p.space,
            tag: p.tag,
            depth: p.depth,
            zIndex: p.sprite && p.sprite.zIndex !== undefined ? p.sprite.zIndex : 0
        };
    }

    function queueTrailGhost(p) {
        var trail = p.trail;
        if (!trail || !p.trailToken) return;
        var maxCount = Math.floor(clampNumber(trail.maxCount, 1, 128, 24));
        if (p.trailToken.alive >= maxCount) return;
        var maxDepth = Math.min(MAX_DESCENDANT_DEPTH,
            Math.floor(clampNumber(trail.maxDepth, 0, MAX_DESCENDANT_DEPTH, MAX_DESCENDANT_DEPTH)));
        if (p.depth + 1 > maxDepth) return;

        var state = captureParticleState(p);
        var velocityFactor = inheritanceFactor(trail.inheritVelocity, 0);
        var cfg = {
            image: trail.image || trail.texture || null,
            images: trail.images ? cloneNested(trail.images) : null,
            imageWeights: trail.imageWeights ? cloneNested(trail.imageWeights) : null,
            imageMode: trail.imageMode || 'random',
            x: state.x,
            y: state.y,
            vx: state.vx * velocityFactor,
            vy: state.vy * velocityFactor,
            layer: trail.layer || state.layer,
            space: trail.space || state.space,
            blend: trail.blend || trail.blendMode || state.blend,
            tag: Object.prototype.hasOwnProperty.call(trail, 'tag') ? trail.tag : state.tag,
            protected: false,
            life: clampNumber(trail.life, 1, MAX_PARTICLE_LIFE, 18),
            scaleStart: trail.scaleStart != null ? Number(trail.scaleStart) : state.scaleX,
            scaleEnd: trail.scaleEnd != null ? Number(trail.scaleEnd) : 0,
            scaleXStart: trail.scaleXStart != null ? Number(trail.scaleXStart) :
                (trail.scaleStart != null ? Number(trail.scaleStart) : state.scaleX),
            scaleYStart: trail.scaleYStart != null ? Number(trail.scaleYStart) :
                (trail.scaleStart != null ? Number(trail.scaleStart) : state.scaleY),
            scaleXEnd: trail.scaleXEnd != null ? Number(trail.scaleXEnd) :
                (trail.scaleEnd != null ? Number(trail.scaleEnd) : 0),
            scaleYEnd: trail.scaleYEnd != null ? Number(trail.scaleYEnd) :
                (trail.scaleEnd != null ? Number(trail.scaleEnd) : 0),
            opacityStart: trail.opacityStart != null ? Number(trail.opacityStart) :
                Math.round(state.opacity * 0.55),
            opacityEnd: trail.opacityEnd != null ? Number(trail.opacityEnd) : 0,
            rotation: trail.inheritRotation === false ? 0 : state.rotation * 180 / Math.PI,
            zIndex: trail.zIndex != null ? Number(trail.zIndex) : state.zIndex - 0.001,
            easing: trail.easing || 'easeOut',
            frames: trail.frames,
            frameCols: trail.frameCols,
            frameRows: trail.frameRows,
            frameStart: trail.frameStart,
            frameEnd: trail.frameEnd,
            frameMode: trail.frameMode,
            frameOffset: trail.frameOffset,
            frameRate: trail.frameRate,
            animSpeed: trail.animSpeed
        };
        if (!cfg.image && !cfg.images) cfg.image = state.image;
        if (trail.inheritColor !== false) cfg.tint = state.tint;
        if (trail.colorStart != null) cfg.colorStart = trail.colorStart;
        if (trail.colorMid != null) cfg.colorMid = trail.colorMid;
        if (trail.colorEnd != null) cfg.colorEnd = trail.colorEnd;
        if (trail.palette) cfg.palette = cloneNested(trail.palette);
        if (trail.recursive) cfg.trail = cloneNested(trail);
        if (trail.allowSubEmitters && p.subEmitters) {
            cfg.subEmitters = cloneNested(p._subEmitterConfig || []);
        }
        var owner = trail.owner === 'emitter' ? p.emitter : null;
        if (queueDescendant(cfg, {}, owner, 0, p.depth + 1, p.trailToken)) {
            p.trailToken.alive++;
        }
    }

    function queueSubEmitter(p, entry, state) {
        var maxDepth = Math.min(MAX_DESCENDANT_DEPTH,
            Math.floor(clampNumber(entry.maxDepth, 0, MAX_DESCENDANT_DEPTH, 3)));
        if (p.depth + 1 > maxDepth) return;
        var probability = clampNumber(entry.probability, 0, 1, 1);
        if (probability <= 0 || Math.random() > probability) return;

        var base = null;
        if (typeof entry.preset === 'string') {
            base = getPreset(entry.preset);
            if (!base) {
                console.warn('[ParticleCore] Unknown sub-emitter preset "' + entry.preset + '"; spawn skipped.');
                _statsDropped++;
                return;
            }
        } else if (typeof entry.config === 'string') {
            base = getPreset(entry.config);
            if (!base) {
                console.warn('[ParticleCore] Unknown sub-emitter preset "' + entry.config + '"; spawn skipped.');
                _statsDropped++;
                return;
            }
        } else {
            base = entry.config || {};
        }
        var cfg = mergeConfig(base, entry.options || entry.overrides || null);
        var count;
        if (entry.count != null) count = Number(entry.count);
        else count = randIntRange(entry.countMin, entry.countMax, 1);
        count = Math.floor(clampNumber(count, 0, 64, 1));

        var velocityFactor = inheritanceFactor(entry.inheritVelocity, 0) *
            clampNumber(entry.velocityScale, -16, 16, 1);
        var hasExplicitColor = cfg.tint != null || cfg.colorStart != null ||
            cfg.colorMid != null || cfg.colorEnd != null || cfg.palette != null;

        for (var i = 0; i < count; i++) {
            var child = cloneNested(cfg);
            if (child.x == null) child.x = state.x;
            if (child.y == null) child.y = state.y;
            if (!child.layer) child.layer = state.layer;
            if (!child.space) child.space = state.space;
            if (!Object.prototype.hasOwnProperty.call(child, 'tag')) child.tag = state.tag;
            if (entry.inheritVelocity != null && entry.inheritVelocity !== false) {
                child.vx = state.vx * velocityFactor;
                child.vy = state.vy * velocityFactor;
            }
            if (entry.inheritColor && !hasExplicitColor) child.tint = state.tint;
            if (!entry.allowProtected) child.protected = false;
            queueDescendant(child, {}, null, entry.delay || 0, p.depth + 1, null);
        }
    }

    function fireSubEmitters(p, trigger) {
        if (!p.subEmitters) return;
        var state = captureParticleState(p);
        for (var i = 0; i < p.subEmitters.length; i++) {
            var entry = p.subEmitters[i];
            if (!entry || String(entry.trigger || 'death') !== trigger) continue;
            if (trigger === 'lifeFraction') {
                if (entry._fired) continue;
                var at = clampNumber(entry.at, 0, 1, 0.5);
                if (p.age / Math.max(1, p.maxLife) < at) continue;
                entry._fired = true;
            } else if (trigger === 'interval') {
                var interval = Math.max(1, Math.floor(clampNumber(entry.interval, 1, 36000, 10)));
                if (p.age <= 0 || p.age % interval !== 0) continue;
            } else if (trigger === 'birth') {
                if (entry._fired) continue;
                entry._fired = true;
            }
            queueSubEmitter(p, entry, state);
        }
    }

    function processSpawnQueue() {
        var available = _spawnQueue.length;
        var budget = DESCENDANT_FRAME_BUDGET;
        var processed = 0;
        while (processed < available && _spawnQueue.length > 0 && budget > 0) {
            var item = _spawnQueue.shift();
            processed++;
            if (item.delay > 0) {
                item.delay--;
                _spawnQueue.push(item);
                continue;
            }
            budget--;
            var spawned = spawn(item.config, item.opts, item.ownerEmitter, {
                depth: item.depth,
                descendant: true,
                trailToken: item.trailToken,
                bypassOwnerCap: !!item.trailToken
            });
            if (!spawned && item.trailToken) {
                item.trailToken.alive = Math.max(0, item.trailToken.alive - 1);
            }
        }
    }

    function spawn(presetOrConfig, opts, ownerEmitter, internalContext) {
        if (typeof presetOrConfig === 'string' && !getPreset(presetOrConfig)) {
            console.warn('[ParticleCore] Unknown preset "' + presetOrConfig + '"; spawn skipped.');
            _statsDropped++;
            return null;
        }
        var cfg = mergeConfig(presetOrConfig, opts);
        var layerName = cfg.layer || 'overlay';
        var container = getLayerContainer(layerName);
        if (!container) { _statsDropped++; return null; }

        if (ownerEmitter && ownerEmitter.maxParticles > 0 &&
            !(internalContext && internalContext.bypassOwnerCap)) {
            if (countEmitterParticles(ownerEmitter) >= ownerEmitter.maxParticles) {
                _statsDropped++;
                return null;
            }
        }

        var p = acquireParticle(ownerEmitter, cfg.tag || cfg.owner || null);
        if (!p) { _statsDropped++; return null; }
        var spr = p.sprite;

        resetParticleSprite(p);
        p.image = cfg.image || cfg.texture || chooseVariantImage(cfg);
        var bmp = loadParticleBitmap(p.image);
        spr.bitmap = bmp;
        p.blend = cfg.blend || cfg.blendMode || 'normal';
        spr.blendMode = normalizeBlendMode(p.blend);
        spr.anchor.x = cfg.anchorX != null ? Number(cfg.anchorX) : 0.5;
        spr.anchor.y = cfg.anchorY != null ? Number(cfg.anchorY) : 0.5;

        p.emitter = ownerEmitter || null;
        p.tag = cfg.tag || cfg.owner || null;
        p.protected = !!cfg.protected;
        p.opacity = null;
        p.tint = null;
        p.colorRamp = resolveColorRamp(cfg);
        p.currentTint = colorAtRamp(p.colorRamp, 0);
        p.depth = internalContext && internalContext.descendant ?
            Math.max(0, Math.min(MAX_DESCENDANT_DEPTH, Math.floor(Number(internalContext.depth) || 0))) : 0;
        p._trailToken = internalContext && internalContext.trailToken ? internalContext.trailToken : null;
        p.trail = cfg.trail && typeof cfg.trail === 'object' ? cloneNested(cfg.trail) : null;
        p.trailToken = p.trail ? { alive: 0 } : null;
        p._subEmitterConfig = cfg.subEmitters ? cloneNested(cfg.subEmitters) : null;
        p.subEmitters = cfg.subEmitters && Object.prototype.toString.call(cfg.subEmitters) === '[object Array]' ?
            cloneNested(cfg.subEmitters) : null;
        p.space = cfg.space || (layerName === 'overlay' ? 'screen' : 'world');
        p.layer = layerName;
        p.age = 0;
        p.maxLife = Math.floor(clampNumber(randIntRange(cfg.lifeMin, cfg.lifeMax, cfg.life != null ? cfg.life : (cfg.lifetime != null ? cfg.lifetime : 30)), 1, MAX_PARTICLE_LIFE, 30));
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
        if (cfg.frameCols != null || cfg.frameRows != null) {
            p.frameCols = Math.max(1, Math.min(64, Math.floor(clampNumber(cfg.frameCols, 1, 64, 1))));
            p.frameRows = Math.max(1, Math.min(64, Math.floor(clampNumber(cfg.frameRows, 1, 64, 1))));
        } else {
            p.frameCols = p.frameCount;
            p.frameRows = 1;
        }
        var totalFrames = p.frameCols * p.frameRows;
        p.frameStart = Math.floor(clampNumber(cfg.frameStart, 0, totalFrames - 1, 0));
        p.frameEnd = Math.floor(clampNumber(cfg.frameEnd, p.frameStart, totalFrames - 1, totalFrames - 1));
        var requestedMode = String(cfg.frameMode || 'loop').toLowerCase();
        p.frameMode = ['loop','once','pingpong','random','life'].indexOf(requestedMode) >= 0 ?
            requestedMode : 'loop';
        if (cfg.frameOffset === 'random') {
            p.frameOffset = Math.floor(Math.random() * (p.frameEnd - p.frameStart + 1));
        } else {
            p.frameOffset = clampNumber(cfg.frameOffset, -100000, 100000, 0);
        }
        p.frameIndex = cfg.frameIndex != null ? Number(cfg.frameIndex) : null;
        p.animSpeed = cfg.frameRate != null ? Number(cfg.frameRate) :
            (cfg.animSpeed != null ? Number(cfg.animSpeed) : 0.15);
        if (!isFinite(p.animSpeed)) p.animSpeed = 0.15;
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
        spr.tint = p.currentTint;
        if (spr.zIndex !== undefined) {
            spr.zIndex = cfg.zIndex != null ? Number(cfg.zIndex) : 0;
        }

        var pos = p.space === 'world' ? worldToLayerPixels(p.x, p.y, p.layer) : { x: p.x, y: p.y };
        spr.x = pos.x;
        spr.y = pos.y;
        spr.applyFrame(p);

        container.addChild(spr);
        _activeParticles.push(p);
        _statsSpawned++;

        if (typeof cfg.onSpawn === 'function') {
            cfg.onSpawn(p, ownerEmitter || null);
        }
        if (p.active) fireSubEmitters(p, 'birth');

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
            burstMin: Math.floor(clampNumber(cfg.burstMin != null ? cfg.burstMin : (cfg.burstCount != null ? cfg.burstCount : (cfg.count != null ? cfg.count : 1)), 1, MAX_BURST_COUNT, 1)),
            burstMax: Math.floor(clampNumber(cfg.burstMax != null ? cfg.burstMax : (cfg.burstCount != null ? cfg.burstCount : (cfg.count != null ? cfg.count : 1)), 1, MAX_BURST_COUNT, 1)),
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
            ? Math.min(MAX_BURST_COUNT, Math.floor(Number(cfg.initialBurst))) : 0;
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
        _spawnQueue = [];
        _variantState = Object.create(null);
        _variantStateCount = 0;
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
                // Natural death only. Capture/fire before pool release so
                // descendants retain position, velocity, color, layer, tag.
                fireSubEmitters(p, 'lifeFraction');
                fireSubEmitters(p, 'death');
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
            if (!p.active) continue;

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

            var tintOverride = p.tint != null ? parseColor(p.tint) : null;
            p.currentTint = tintOverride != null ? tintOverride :
                colorAtRamp(p.colorRamp || resolveColorRamp({}), rawT);

            spr.x = pos.x;
            spr.y = pos.y;
            spr.rotation = p.rotation;
            spr.scale.x = sx;
            spr.scale.y = sy;
            spr.opacity = Math.max(0, Math.min(255, Math.round(op)));
            spr.tint = p.currentTint;
            if (spr.skew) {
                spr.skew.x = p.skewXStart + (p.skewXEnd - p.skewXStart) * t;
                spr.skew.y = p.skewYStart + (p.skewYEnd - p.skewYStart) * t;
            }
            spr.applyFrame(p);

            if (p.trail) {
                var trailInterval = Math.max(1, Math.floor(clampNumber(p.trail.interval, 1, 36000, 2)));
                if (p.age % trailInterval === 0) queueTrailGhost(p);
            }
            fireSubEmitters(p, 'interval');
            fireSubEmitters(p, 'lifeFraction');
        }

        processSpawnQueue();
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
        hasPreset:            hasPreset,
        listPresets:          listPresets,
        spawn:                spawn,
        createEmitter:        createEmitter,
        stopEmitter:          stopEmitter,
        setEmitterPos:        setEmitterPos,
        setEmitterTarget:     setEmitterTarget,
        setLayerBehindSprite: setLayerBehindSprite,
        clearSceneParticles:  clearAllParticlesAndEmitters,
        killByTag:            killParticlesByTag,
        getLayerContainer:    getLayerContainer,
        loadBitmap:           loadParticleBitmap,
        preloadImages:        preloadImages,
        getStats:             getStats
    };
})();