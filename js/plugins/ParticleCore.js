/*:
 * @plugindesc v4.1.2 Core particles: fields, collision, depth, map-ready presets, time, seeds, adaptive quality, audio, validation/debug.
 * @author
 *
 * @param Pool Size
 * @desc Maximum pooled particle instances across active scenes.
 * @default 480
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
 * ParticleCore.js v4.0.1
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
 *     Hex number (0xf77448) or string ('#f77448'; '#f5450a' also accepted).
 *     tint supplies both ends unless colorStart/colorEnd override it.
 *     Missing mid color is the start/end midpoint.
 *   colorMidPoint: 0..1 (default 0.5)
 *   colorEasing: 'linear'|'easeIn'|'easeOut'|'easeInOut'
 *   palette: [0xf77448, '#85c6fa', {start:0xf4f4f4,mid:0xf9c66c,end:0xf5450a}]
 *     One entry is chosen per particle. Explicit tint/color fields override
 *     the corresponding palette component.
 *   onUpdate(p,t) may set p.tint to a hex number/string as an explicit
 *   override, analogous to p.opacity. Set p.tint=null to resume the ramp.
 *   p.currentTint always contains the last applied numeric tint.
 *   desaturation: 0..1 grayscale amount. onUpdate may animate
 *   p.desaturation; pooled sprites are cleared before reuse.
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
 *   dormantUntil: age threshold for sequenced presets that spawn a
 *   particle upfront but keep it invisible until a start frame
 *   (life includes the delay). While age < dormantUntil the particle
 *   still occupies its pool slot and every budget/tag/priority count
 *   exactly as a normal spawn, but the update loop only advances age:
 *   no physics, fields, collision, onUpdate, tint/sprite writes or
 *   frame application. It wakes on the first update where
 *   age >= dormantUntil and runs the full update that same frame, so
 *   wake/death frames are unchanged. Contract: pre-wake onUpdate must
 *   be inert (opacity 0 only) and wake-frame onUpdate must author
 *   position/opacity/scale/tint from age. Ignored when the config
 *   carries trail, subEmitters, audio, collide or embedded fields,
 *   whose interval/death/spawn side effects must keep their timing.
 *
 * Examples:
 *   ParticleCore.spawn({
 *     images:['smoke_a','smoke_b','smoke_c'], imageMode:'weighted',
 *     imageWeights:[3,2,1], x:480, y:300, life:70,
 *     colorStart:'#f4f4f4', colorMid:'#f98b66', colorEnd:'#431d24',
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
 * Phase 2 fields, collision & depth:
 *   createField({type:'wind'|'vortex'|'attractor'|'repulsor'|'turbulence'|
 *     'updraft'|'downdraft'|'damping'|'path', x,y,radius OR width,height,
 *     angle,strength,falloff:'none'|'linear'|'smooth',life,space,tags,id,
 *     follow:object|function,path:[{x,y},...]})
 *   Particle fieldResponse defaults 1; protected particles and tag
 *   'godrays' default 0 unless fieldResponse is explicitly supplied.
 *   Embedded fields:[...] in spawn/preset create fields with that spawn;
 *   in createEmitter they are created once and follow the emitter by default.
 *   Map region fields (world-space particles): 240 wind east, 241 wind west,
 *   242 vortex, 243 attractor, 244 repulsor, 245 turbulence, 246 updraft,
 *   247 downdraft, 248 damping/calm, 249 wind north, 250 wind south,
 *   251 clockwise vortex. 253-255 remain footprint regions.
 *   Map note: <ParticleField:240 strength=0.08> (also angle=, tags=a|b,
 *   enabled=false). API: setRegionField(id,configOrNull), getRegionFields().
 *   collide:{groundY|floorY,bounds:{x,y,width,height},screenBounds:true,
 *     rects:[{x,y,width,height}],mapTiles:true,
 *     response:'bounce'|'slide'|'stick'|'kill'|'splash',restitution,friction,
 *     radius,once,cooldown,onCollide(p,info)}; sub-emitter trigger:'collision'.
 *   depthSort:true, depthOffset, depthBase, depthNearY, depthFarY,
 *   depthScale:[far,near], depthOpacity:[far,near],
 *   shadow:{image:'glow',offsetY:18,scaleX:1,scaleY:0.35,opacity:90}.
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
 *   clearSceneParticles(), killByTag(tag[,force]), killParticle(p),
 *   addClearListener(fn), getLayerContainer(layerName),
 *   worldToLayerPixels(x, y, layerName, out)
 *   addClearListener registers fn to run before every scene clear
 *   (including internal goto/push/terminate clears), so sequenced
 *   preset handles can cancel instead of leaking. killParticle
 *   releases one exact particle, protected included.
 *   loadBitmap(filename)  Particle textures bypass the ImageManager cache:
 *     a missing file warns once and renders invisible instead of throwing
 *     from ImageManager.isReady() and killing scene start. killByTag force
 *     also removes protected particles (default: protected exempt).
 *   preloadImages(nameOrArray)    Returns number of names submitted.
 *   createField/removeField/setFieldPos/setFieldStrength/clearFields/getFields
 *   setRegionField(id,cfg), getRegionFields(), refreshRegionFields()
 *   getStats() -> {activeParticles,activeEmitters,activeFields,collisions,...
 *                  spawned,dropped}
 *
 * Phase 3:
 *   seed:123|'name' on spawn/emitter/preset config. Emitter bursts and
 *     descendants continue one deterministic sequence; same seed/config
 *     reproduces the same pattern. Unseeded behavior is unchanged.
 *   setTimeScale(scale[,tagOrPrefix*]), getTimeScale([tag]),
 *     pauseParticles(), resumeParticles(), isPaused(). Fields, trails,
 *     sub-emitters, collision, residue emitters and flipbooks obey time.
 *   setQuality('auto'|'high'|'medium'|'low'|'minimal'|0..3),
 *     getPerformance(), setTagBudget(tag,max), setSceneBudget(max).
 *     Auto degradation order: trails, sub-emitters, ambient, residue,
 *     shadows, nonessential spawns. priority:'critical'|'high'|'normal'|
 *     'low'|'ambient'|'residue' (boss/godrays inferred critical).
 *     Global budgets (MAJOR-11): ambient capped at half the pool
 *     (setAmbientBudget), residue 35%, low 75%, critical 90% plus tag
 *     budgets; ambient/residue/low yield the last 96 pool slots and
 *     normal the last 48 to high/critical. Generic continuous
 *     ambient/low/normal emitters persist in save data (versioned,
 *     bounded envelope; legacy raw-list saves still read) and across
 *     scene push/pop with deterministic re-seed (MAJOR-24/M17/M24);
 *     cfg.persistAmbient true/false overrides eligibility. Unknown
 *     preset identities and malformed/over-version save entries are
 *     rejected with a warning instead of spawning a substitute.
 *   audio:{spawn:'Wind1',travel:'Magic1',collision:'Splash',
 *     impact:'Explosion1',residue:'Fire1',expire:'Heal1',volume:70,
 *     pitch:100,pitchVar:8,cooldown:12,maxConcurrent:2,distance:700,
 *     travelInterval:30}  Cue values may be {name,volume,pitch,...}.
 *     Audio is opt-in per config/preset; cooldown/concurrency prevent spam.
 *   validateConfig(config), validatePreset(name) -> {ok,errors,warnings}
 *   setDebugOverlay(true|false), getDebugStats(), registerTextureNames([]),
 *     registerAudioNames([]), playAudioCue(cue,particleOrPoint,phase)
 */
(function() {
    'use strict';

    var params = PluginManager.parameters('ParticleCore');
    var POOL_SIZE               = Math.max(16, Number(params['Pool Size']) || 300);
    var IMAGE_FOLDER            = String(params['Image Folder'] || 'img/particles/').replace(/^\/+/, '').replace(/\/?$/, '/');
    var SMOOTH_RENDERING        = String(params['Smooth Rendering'] || 'true').toLowerCase() !== 'false';
    var HITSTOP_PAUSE_PARTICLES = String(params['Pause During HitStop'] || 'true').toLowerCase() !== 'false';

    var _bitmapCache = Object.create(null);
    var _bitmapCacheCount = 0;
    var _bitmapCacheSeq = 0;
    var BITMAP_CACHE_MAX = 256;
    var _presets = Object.create(null);
    var _pool = [];
    var _freeParticles = [];
    var _activeParticles = [];
    var _activeEmitters = [];
    var _clearListeners = [];
    var _clearing = false;
    var _layers = null;
    var _attachedScene = null;
    var _spawnQueue = [];
    var _spawnQueueHead = 0;
    var _variantState = Object.create(null);
    var _variantStateCount = 0;
    var _statsSpawned = 0;
    var _statsDropped = 0;
    var _fields = [];
    var _fieldSeq = 0;
    var _statsCollisions = 0;
    var _regionFieldOverrides = Object.create(null);
    var _regionCache = null;
    var _currentRng = null;
    var _frame = 0;
    var _paused = false;
    var _globalTimeScale = 1;
    var _tagTimeScales = Object.create(null);
    var _tagTimeScaleCount = 0;
    var _qualityMode = 'auto';
    var _qualityLevel = 0;
    var _frameMsEma = 16.7;
    var _updateMsEma = 0;
    var _lastUpdateStamp = 0;
    var _qualityCooldown = 0;
    var _spawnedThisFrame = 0;
    var _spawnCounter = 0;
    var _tagCounts = Object.create(null);
    var _tagBudgets = Object.create(null);
    var _sceneBudget = 0;
    // MAJOR-11: maintained per-priority counts + global ambient budget.
    // Ambient/residue/low degrade first; high/critical keep pool reserve.
    var _priorityCounts = {critical:0, high:0, normal:0, low:0, ambient:0, residue:0};
    var _ambientBudget = 0; // 0 = default (half the pool)
    var _regionFieldMerged = null;
    var _timeScaleCache = Object.create(null);
    var _timeScaleCacheCount = 0;
    var _timeScaleCacheSeq = 0;
    var _rampCache = Object.create(null);
    var _rampCacheCount = 0;
    var _rampCacheSeq = 0;
    // Spawn-path resolution caches (pure functions of their key;
    // bounded LRU, hit refresh is a scalar sequence stamp so the
    // spawn path never splices an order list). Rejected spawns
    // never reach these: budget gates run before merge/parse.
    var _colorParseCache = Object.create(null);
    var _colorParseCacheCount = 0;
    var _colorParseCacheSeq = 0;
    var _blendCache = Object.create(null);
    var _blendCacheCount = 0;
    var _blendCacheSeq = 0;
    var _bitmapNameCache = Object.create(null);
    var _bitmapNameCacheCount = 0;
    var _bitmapNameCacheSeq = 0;
    var _variantStateSeq = 0;
    var _audioStateCount = 0;
    var _audioStateSeq = 0;
    var _knownTextureCount = 0;
    var _knownAudioCount = 0;
    // Per-particle feature mask (computed at spawn, refreshed
    // around onUpdate/onCollide callbacks that may mutate the
    // particle): inactive features pay one bit test, not a
    // function call / scan / pow / ramp evaluation per frame.
    var F_ORBIT = 1, F_SWIRL = 2, F_FIELDS = 4, F_COLLIDE = 8;
    var F_WAVE = 16, F_FACE_VELOCITY = 32, F_ON_UPDATE = 64;
    var F_DEPTH_SCALE = 256, F_DEPTH_OPACITY = 512;
    var F_DEPTH_SORT = 1024, F_SHADOW = 2048, F_TRAIL = 4096;
    var F_AUDIO_TRAVEL = 8192, F_SUB_INTERVAL = 16384;
    var F_SUB_LIFE = 32768, F_SKEW_DYNAMIC = 65536;
    var F_SCALE_DYNAMIC = 131072, F_OPACITY_DYNAMIC = 262144;
    var F_COLOR_DYNAMIC = 524288, F_FRAME_DYNAMIC = 1048576;
    var F_ROTATION_DYNAMIC = 2097152;
    var SUB_BIRTH = 1, SUB_INTERVAL = 2, SUB_LIFE = 4;
    var SUB_DEATH = 8, SUB_COLLISION = 16;
    var _particleStateScratch = {};
    var _subDueScratch = [];
    // Maintained count of unprotected active particles per tag, the
    // exact recycle-candidate set acquireParticle scans for. Lets a
    // spawn facing an exhausted pool fail before merge/clone instead
    // of scanning every active particle. Per-emitter equivalent is
    // emitter._recyclableCount. Mirrors _tagCounts maintenance.
    var _tagRecyclableCounts = Object.create(null);
    var _posScratch = {x:0, y:0};
    var _shadowScratch = {x:0, y:0};
    var _screenBounds = {x:0, y:0, width:960, height:540};
    var _pendingAmbientEmitters = null;
    var _ambientEmitterStack = [];
    var _ambientEmitterInPush = false;
    var _statsTrails = 0;
    var _statsSubEmitters = 0;
    var _statsAudio = 0;
    var _audioState = Object.create(null);
    var _debugOverlay = false;
    var _debugSprite = null;
    var _debugBitmap = null;
    var _knownTextures = Object.create(null);
    var _knownAudio = Object.create(null);
    ('beam beam_a beam_b laser_segment laser_cap bolt_a bolt_b bubble_a bubble_b cloud1 cloud2 cloud3 diamond_a diamond_b droplet_a droplet_b dust_a dust_b ember_a ember_b flame_a flame_b flame_flip flare_a flare_b footprint frost_a frost_b glow halo_a hexagram halo_b leaf leaf_a leaf_b leaf_c mote mote_a mote_b orb_a orb_b petal_a petal_b ray ring ring_a ring_b ring_flip rune_a rune_b rune_c rune_flip shaft shard_a shard_b shard_c shards slash_a slash_b slash_straight helix_segment claw_rake pierce_lance impact_star smoke smoke_a smoke_b smoke_c smoke_flip snow_a snow_b spark spark_a spark_b spark_c spark_flip splash_a splash_b splash_flip star star_a star_b stars vignette wave_a wave_b wing_left wing_right feather_ray cross_sparkle drain_mote').split(' ').forEach(function(n){_knownTextures[n]=true;});
    ('Absorb1 Absorb2 Attack1 Attack2 Attack3 Bell1 Bell2 Bell3 Blind Blow1 Blow2 Blow3 Buzzer1 Cancel1 Close1 Coin Collapse1 Collapse2 Crash Cursor1 Cursor2 Damage1 Damage2 Damage3 Damage4 Damage5 Darkness1 Darkness2 Darkness3 Darkness4 Darkness5 Decision1 Decision2 Earth1 Earth2 Earth3 Earth4 Earth5 Equip1 Evasion1 Evasion2 Explosion1 Explosion2 Fall Fire1 Fire2 Fire3 Flash1 Flash2 Heal1 Heal2 Heal3 Ice1 Ice2 Ice3 Ice4 Ice5 Item1 Item2 Item3 Jump1 Jump2 Knock Laser1 Laser2 Laugh Magic1 Magic2 Magic3 Magic4 Miss Move1 Move2 Move3 Move4 Move5 Paralyze1 Paralyze2 Paralyze3 Parry Poison Pollen Powerup Raise1 Raise2 Recovery Reflection Run Saint1 Saint2 Saint3 Saint4 Saint5 Sand Save Scream Sheep Shop1 Shop2 Shot1 Shot2 Shot3 Silence Siren Skill1 Skill2 Skill3 Slash1 Slash2 Slash3 Slash4 Slash5 Sleep Sound1 Sound2 Sound3 Splash Stare Starlight Switch1 Switch2 Switch3 Sword1 Sword2 Sword3 Sword4 Sword5 Teleport Thunder1 Thunder2 Thunder3 Thunder4 Thunder5 Thunder6 Thunder7 Thunder8 Thunder9 Thunder10 Up1 Up2 Up3 Up4 Water1 Water2 Water3 Water4 Water5 Wind1 Wind2 Wind3 Wind4 Wind5 Wind6 Wind7').split(' ').forEach(function(n){_knownAudio[n]=true;});
    _knownTextureCount = Object.keys(_knownTextures).length;
    _knownAudioCount = Object.keys(_knownAudio).length;
    var REGION_FIELD_DEFAULTS = {
        240:{type:'wind',angle:0,strength:0.045},241:{type:'wind',angle:180,strength:0.045},
        242:{type:'vortex',strength:0.055},243:{type:'attractor',strength:0.045},
        244:{type:'repulsor',strength:0.065},245:{type:'turbulence',strength:0.05},
        246:{type:'updraft',strength:0.055},247:{type:'downdraft',strength:0.055},
        248:{type:'damping',strength:0.12},249:{type:'wind',angle:-90,strength:0.045},
        250:{type:'wind',angle:90,strength:0.045},251:{type:'vortex',strength:-0.055}
    };
    var MAX_PARTICLE_LIFE = 36000;
    var MAX_BURST_COUNT = 512;
    var MAX_DESCENDANT_DEPTH = 6;
    var DESCENDANT_FRAME_BUDGET = 96;
    var SPAWN_QUEUE_CAP = 256;

    // ================================================================
    // Math & Easing Helpers
    // ================================================================
    function imul32(a, b) { // ES5 Math.imul equivalent
        var ah = (a >>> 16) & 0xffff, al = a & 0xffff;
        var bh = (b >>> 16) & 0xffff, bl = b & 0xffff;
        return ((al * bl) + (((ah * bl + al * bh) << 16) >>> 0)) | 0;
    }
    function hashSeed(seed) {
        var text = String(seed), h = 2166136261;
        for (var i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = imul32(h, 16777619); }
        return h >>> 0;
    }
    function makeRng(seed) {
        var state = hashSeed(seed) || 0x9e3779b9;
        var rng = function() {
            state = (state + 0x6D2B79F5) >>> 0;
            var t = state;
            t = imul32(t ^ (t >>> 15), t | 1);
            t ^= t + imul32(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
        rng._variant = Object.create(null);
        rng._seed = seed;
        return rng;
    }
    function rand01() { return _currentRng ? _currentRng() : Math.random(); }
    function withRng(rng, fn) {
        var old = _currentRng; _currentRng = rng || old;
        try { return fn(); } finally { _currentRng = old; }
    }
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
        return a + rand01() * (b - a);
    }

    function randIntRange(minVal, maxVal, fallback) {
        return Math.round(randRange(minVal, maxVal, fallback));
    }

    function easingCodeOf(mode) {
        switch (String(mode || 'linear')) {
            case 'easeIn': return 1;
            case 'easeOut': return 2;
            case 'easeInOut': return 3;
            default: return 0;
        }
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

    // Evict the least-recently-used entry (scalar last-use stamps;
    // scan runs only on insert into a full cache). Returns true
    // when an entry was removed. Values are pure/owned by the
    // cache except bitmaps, whose eviction is reference-only
    // (see loadParticleBitmap).
    function evictLruEntry(cache) {
        var lruKey = null;
        var lruLast = Infinity;
        for (var key in cache) {
            if (!Object.prototype.hasOwnProperty.call(cache, key)) {
                continue;
            }
            var entry = cache[key];
            var last = entry && entry.lastUse != null ? entry.lastUse
                : (entry && entry.last != null ? entry.last : 0);
            if (last < lruLast) { lruLast = last; lruKey = key; }
        }
        if (lruKey == null) return false;
        delete cache[lruKey];
        return true;
    }

    function parseColor(value) {
        if (typeof value === 'number' && isFinite(value)) {
            return Math.max(0, Math.min(0xffffff, Math.floor(value)));
        }
        if (typeof value !== 'string') return null;
        if (Object.prototype.hasOwnProperty.call(_colorParseCache, value)) {
            var colorHit = _colorParseCache[value];
            colorHit.last = ++_colorParseCacheSeq;
            return colorHit.value;
        }
        var result = null;
        var text = value.replace(/^\s+|\s+$/g, '');
        var match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text);
        if (!match) {
            match = /^0x([0-9a-f]{6})$/i.exec(text);
        }
        if (match) {
            var hex = match[1];
            if (hex.length === 3) {
                hex = hex.charAt(0) + hex.charAt(0) + hex.charAt(1) + hex.charAt(1) +
                    hex.charAt(2) + hex.charAt(2);
            }
            result = parseInt(hex, 16);
        }
        if (_colorParseCacheCount >= 512 &&
                evictLruEntry(_colorParseCache)) {
            _colorParseCacheCount--;
        }
        _colorParseCache[value] = {
            value: result, last: ++_colorParseCacheSeq
        };
        _colorParseCacheCount++;
        return result;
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
            var entry = cfg.palette[Math.floor(rand01() * cfg.palette.length)];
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
            start = 0xf4f4f4; end = 0xf4f4f4;
        } else if (start == null) {
            start = end;
        } else if (end == null) {
            end = start;
        }
        if (mid == null) mid = mixColor(start, end, 0.5);
        var midPoint = clampNumber(cfg.colorMidPoint, 0.01, 0.99, 0.5);
        var easing = cfg.colorEasing || 'linear';
        var key = start + '|' + mid + '|' + end + '|' + midPoint + '|' + easing;
        var cached = _rampCache[key];
        if (cached) {
            cached.last = ++_rampCacheSeq;
            return cached;
        }
        var ramp = {start:start, mid:mid, end:end, midPoint:midPoint,
            easing:easing, last:++_rampCacheSeq,
            _easingCode:easingCodeOf(easing), _easingCached:easing};
        if (_rampCacheCount >= 256 && evictLruEntry(_rampCache)) {
            _rampCacheCount--;
        }
        _rampCache[key] = ramp;
        _rampCacheCount++;
        return ramp;
    }

    function colorAtRamp(ramp, rawT) {
        if (ramp.start === ramp.mid && ramp.mid === ramp.end) {
            return ramp.start;
        }
        if (ramp._easingCached !== ramp.easing) {
            ramp._easingCached = ramp.easing;
            ramp._easingCode = easingCodeOf(ramp.easing);
        }
        var t = rawT < 0 ? 0 : (rawT > 1 ? 1 : rawT);
        var code = ramp._easingCode || 0;
        if (code === 1) t = t * t;
        else if (code === 2) t = 1 - (1 - t) * (1 - t);
        else if (code === 3) {
            t = t < 0.5 ? 2 * t * t
                : 1 - Math.pow(-2 * t + 2, 2) / 2;
        }
        if (t <= ramp.midPoint) {
            return mixColor(ramp.start, ramp.mid, t / ramp.midPoint);
        }
        return mixColor(ramp.mid, ramp.end,
            (t - ramp.midPoint) / (1 - ramp.midPoint));
    }

    // Exact equivalent of String(value).trim() !== '' without the
    // regex: true iff some character is outside the \s set. Normal
    // names decide on the first character.
    function isNonBlankName(value) {
        if (value == null) return false;
        var text = String(value);
        for (var i = 0; i < text.length; i++) {
            var c = text.charCodeAt(i);
            if (c > 32 && c !== 160 && c !== 5760 &&
                    !(c >= 8192 && c <= 8202) && c !== 8232 && c !== 8233 &&
                    c !== 8239 && c !== 8287 && c !== 12288 && c !== 65279) {
                return true;
            }
            if (c < 9 || (c > 13 && c < 32)) return true;
        }
        return false;
    }

    function validImageNames(images) {
        var out = [];
        if (!images || Object.prototype.toString.call(images) !== '[object Array]') return out;
        for (var i = 0; i < images.length; i++) {
            if (isNonBlankName(images[i])) {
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
                if (isNonBlankName(cfg.images[n])) {
                    names.push(String(cfg.images[n]));
                    sourceWeights.push(cfg.imageWeights ? cfg.imageWeights[n] : null);
                }
            }
        }
        if (names.length === 0) return null;
        if (names.length === 1) return names[0];
        var mode = String(cfg.imageMode || 'random').toLowerCase();
        var key = mode + '\u0001' + names.join('\u0001');
        var state;
        if (_currentRng) {
            if (!_currentRng._variant[key]) _currentRng._variant[key] = { last: -1, cycle: 0 };
            state = _currentRng._variant[key];
        } else {
            if (!_variantState[key]) {
                if (_variantStateCount >= 128 &&
                        evictLruEntry(_variantState)) {
                    _variantStateCount--;
                }
                _variantState[key] = { last: -1, cycle: 0, lastUse: 0 };
                _variantStateCount++;
            }
            state = _variantState[key];
            state.lastUse = ++_variantStateSeq;
        }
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
                idx = Math.floor(rand01() * names.length);
            } else {
                var roll = rand01() * total;
                idx = names.length - 1;
                for (var j = 0; j < weights.length; j++) {
                    roll -= weights[j];
                    if (roll < 0) { idx = j; break; }
                }
            }
        } else {
            idx = Math.floor(rand01() * names.length);
            if (idx === state.last) {
                idx = (idx + 1 + Math.floor(rand01() * (names.length - 1))) % names.length;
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
    // N16: particle textures load through Bitmap.load directly, never
    // ImageManager. ImageManager caches error bitmaps permanently and
    // ImageManager.isReady() throws for any of them, gating every scene
    // start: one missing git-ignored texture (e.g. laser_segment.png
    // pulled before its zip was installed) killed the game at boot.
    // Bypassed, a missing texture warns once and its particles render
    // invisible; the game boots and every other preset is unaffected.
    // Any stale ImageManager cache entry for the same path (loaded by
    // other code before this fix) is evicted when it is in error state.
    function cacheBitmapName(filename, bmp, clean) {
        if (typeof filename !== 'string') return bmp;
        var existing = _bitmapNameCache[filename];
        if (existing) {
            existing.bmp = bmp;
            existing.clean = clean || null;
            existing.last = ++_bitmapNameCacheSeq;
            return bmp;
        }
        if (_bitmapNameCacheCount >= 512 &&
                evictLruEntry(_bitmapNameCache)) {
            _bitmapNameCacheCount--;
        }
        _bitmapNameCache[filename] = {
            bmp: bmp, clean: clean || null,
            last: ++_bitmapNameCacheSeq
        };
        _bitmapNameCacheCount++;
        return bmp;
    }

    function storeBitmapCache(clean, bmp) {
        var existing = _bitmapCache[clean];
        if (existing) {
            existing.bmp = bmp;
            existing.last = ++_bitmapCacheSeq;
            return bmp;
        }
        if (_bitmapCacheCount >= BITMAP_CACHE_MAX) {
            // LRU eviction is reference-only, with no disposal:
            // loadBitmap is public and ParticleEffects/Decals/
            // Presets retain returned bitmaps on their own
            // sprites, so ParticleCore does not own the texture
            // exclusively and destroying it could blank a live
            // sprite. Eviction bounds this cache and purges raw
            // name aliases; a later request reloads. Owned
            // procedural caches elsewhere dispose on eviction.
            var lruKey = null;
            var lruLast = Infinity;
            for (var key in _bitmapCache) {
                if (_bitmapCache[key].last < lruLast) {
                    lruLast = _bitmapCache[key].last;
                    lruKey = key;
                }
            }
            if (lruKey != null) {
                var evicted = _bitmapCache[lruKey].bmp;
                delete _bitmapCache[lruKey];
                _bitmapCacheCount--;
                for (var nameKey in _bitmapNameCache) {
                    if (_bitmapNameCache[nameKey].bmp === evicted) {
                        delete _bitmapNameCache[nameKey];
                        _bitmapNameCacheCount--;
                    }
                }
            }
        }
        _bitmapCache[clean] = { bmp: bmp, last: ++_bitmapCacheSeq };
        _bitmapCacheCount++;
        return bmp;
    }

    function loadParticleBitmap(filename) {
        if (!filename) return null;
        // Raw-name hit skips trim/extension-strip on every spawn.
        if (typeof filename === 'string' &&
                Object.prototype.hasOwnProperty.call(
                    _bitmapNameCache, filename)) {
            var nameHit = _bitmapNameCache[filename];
            nameHit.last = ++_bitmapNameCacheSeq;
            if (nameHit.clean && _bitmapCache[nameHit.clean]) {
                _bitmapCache[nameHit.clean].last = ++_bitmapCacheSeq;
            }
            return nameHit.bmp;
        }
        var clean = String(filename).trim().replace(/\.(png|jpg|jpeg)$/i, '');
        if (!clean) return cacheBitmapName(filename, null, null);
        if (_bitmapCache[clean]) {
            var hit = _bitmapCache[clean];
            hit.last = ++_bitmapCacheSeq;
            return cacheBitmapName(filename, hit.bmp, clean);
        }
        if (clean === 'pixel') {
            // Procedural exact 1x1 white particle. Tint supplies
            // color; no git-ignored texture is required.
            var pixel = new Bitmap(1, 1);
            pixel.smooth = false;
            if (pixel._context) {
                pixel._context.fillStyle = '#f4f4f4';
                pixel._context.fillRect(0, 0, 1, 1);
            }
            if (pixel._setDirty) pixel._setDirty();
            storeBitmapCache(clean, pixel);
            return cacheBitmapName(filename, pixel, clean);
        }

        if (clean === 'drain_mote') {
            // Procedural exact drain mote: 14x14 soft-edged
            // #b13e53 disc with a soft 4px white center. No
            // git-ignored texture; spawn scale 1 renders 14px.
            var drainMote = new Bitmap(14, 14);
            drainMote.smooth = true;
            if (drainMote._context) {
                var dctx = drainMote._context;
                var outer = dctx.createRadialGradient(
                    7, 7, 0, 7, 7, 7);
                outer.addColorStop(0, 'rgba(177,62,83,1)');
                outer.addColorStop(0.62, 'rgba(177,62,83,1)');
                outer.addColorStop(0.86, 'rgba(177,62,83,0.55)');
                outer.addColorStop(1, 'rgba(177,62,83,0)');
                dctx.fillStyle = outer;
                dctx.beginPath();
                dctx.arc(7, 7, 7, 0, Math.PI * 2);
                dctx.fill();
                var center = dctx.createRadialGradient(
                    7, 7, 0, 7, 7, 2);
                center.addColorStop(0, 'rgba(244,244,244,1)');
                center.addColorStop(0.55, 'rgba(244,244,244,1)');
                center.addColorStop(1, 'rgba(244,244,244,0)');
                dctx.fillStyle = center;
                dctx.beginPath();
                dctx.arc(7, 7, 2, 0, Math.PI * 2);
                dctx.fill();
            }
            if (drainMote._setDirty) drainMote._setDirty();
            storeBitmapCache(clean, drainMote);
            return cacheBitmapName(filename, drainMote, clean);
        }

        var path = IMAGE_FOLDER + encodeURIComponent(clean) + '.png';
        if (typeof ImageManager !== 'undefined' && ImageManager._cache) {
            var cached = ImageManager._cache[path + ':0'];
            if (cached && cached.isError && cached.isError()) {
                delete ImageManager._cache[path + ':0'];
            }
        }
        var bmp = Bitmap.load(path);
        bmp.smooth = SMOOTH_RENDERING;
        if (!SMOOTH_RENDERING && bmp && bmp.baseTexture && typeof PIXI !== 'undefined') {
            bmp.baseTexture.scaleMode = PIXI.SCALE_MODES.NEAREST;
        }
        if (bmp && bmp._image) {
            var onError = bmp._image.onerror;
            bmp._image.onerror = function() {
                if (onError) onError.call(bmp);
                if (typeof ImageManager !== 'undefined' && ImageManager._cache &&
                        ImageManager._cache[path + ':0'] &&
                        ImageManager._cache[path + ':0'].isError &&
                        ImageManager._cache[path + ':0'].isError()) {
                    delete ImageManager._cache[path + ':0'];
                }
                if (window.console && console.warn) {
                    console.warn('[ParticleCore] Missing particle texture "' +
                        path + '"; particles using it render invisible. ' +
                        'Install the texture into ' + IMAGE_FOLDER + '.');
                }
            };
        }
        storeBitmapCache(clean, bmp);
        return cacheBitmapName(filename, bmp, clean);
    }

    function normalizeBlendMode(blend) {
        if (typeof PIXI === 'undefined' || !PIXI.BLEND_MODES) return 0;
        if (typeof blend === 'number') return blend;
        var key = String(blend || 'normal');
        if (Object.prototype.hasOwnProperty.call(_blendCache, key)) {
            var blendHit = _blendCache[key];
            blendHit.last = ++_blendCacheSeq;
            return blendHit.value;
        }
        var mode;
        switch (key.toLowerCase().trim()) {
            case 'add':
            case 'additive':
                mode = PIXI.BLEND_MODES.ADD;
                break;
            case 'multiply':
                mode = PIXI.BLEND_MODES.MULTIPLY;
                break;
            case 'screen':
                mode = PIXI.BLEND_MODES.SCREEN;
                break;
            default:
                mode = PIXI.BLEND_MODES.NORMAL;
                break;
        }
        if (_blendCacheCount >= 64 && evictLruEntry(_blendCache)) {
            _blendCacheCount--;
        }
        _blendCache[key] = { value: mode, last: ++_blendCacheSeq };
        _blendCacheCount++;
        return mode;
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
        var fx = (idx % cols) * fw;
        var fy = Math.floor(idx / cols) * fh;
        var frame = this._frame;
        if (frame && frame.x === fx && frame.y === fy &&
                frame.width === fw && frame.height === fh) {
            return;
        }
        this.setFrame(fx, fy, fw, fh);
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
            desaturation: 0,
            _desaturationApplied: 0,
            colorRamp: null,
            blend: 'normal',
            depth: 0,
            trail: null,
            trailToken: null,
            subEmitters: null,
            onUpdate: null,
            data: null,
            fieldResponse: 1,
            collide: null,
            _collideCooldown: 0,
            _collidedOnce: false,
            depthSort: false,
            depthOffset: 0,
            depthBase: 0,
            depthNearY: 540,
            depthFarY: 0,
            depthScale: null,
            depthOpacity: null,
            baseZIndex: 0,
            shadow: null,
            shadowSprite: null,
            audio: null,
            priority: 'normal',
            _rng: null,
            _lastTrailStep: 0,
            _lastTravelStep: 0,
            _activeIndex: -1,
            _inFree: false,
            _counted: false,
            _trailToken: null,
            _recyclableTag: null,
            _recyclableEmitter: null,
            _subEmitterConfig: null,
            _subGroups: null,
            _subTriggerMask: 0,
            _features: 0,
            _easingCode: 0,
            _frameBitmap: null,
            _frameBitmapWidth: 0,
            _frameBitmapHeight: 0,
            _frameRectX: 0,
            _frameRectY: 0,
            _frameRectWidth: 0,
            _frameRectHeight: 0,
            _dormantUntil: 0,
            _dormant: false,
            _soulCore: false
        };
    }

    function initPool() {
        if (_pool.length > 0) return;
        for (var i = 0; i < POOL_SIZE; i++) {
            var entry = createPoolEntry();
            entry._inFree = true;
            _pool.push(entry);
            _freeParticles.push(entry);
        }
    }

    function acquireParticle(ownerEmitter, tag) {
        initPool();
        if (_freeParticles.length > 0) {
            var free = _freeParticles.pop();
            free._inFree = false;
            return free;
        }
        // M20: pool exhaustion recycles only the oldest particle of the
        // same owner/tag; unrelated systems are never stolen from.
        // Protected particles (delayed-shot conductors) are exempt.
        // Otherwise the new spawn degrades (dropped) before frame rate.
        for (var a = 0; a < _activeParticles.length; a++) {
            var cand = _activeParticles[a];
            if (!cand || cand.protected || cand._updating) continue;
            var sameOwner = ownerEmitter && cand.emitter === ownerEmitter;
            var sameTag = tag && cand.tag === tag;
            if (sameOwner || sameTag) {
                releaseParticle(cand, true);
                var recycled = _freeParticles.pop();
                if (recycled) recycled._inFree = false;
                return recycled || cand;
            }
        }
        return null;
    }

    function applyParticleDesaturation(p, force) {
        if (!p || !p.sprite) return;
        var amount = Math.max(0, Math.min(1,
            Number(p.desaturation) || 0));
        if (!force && Math.abs(amount -
                (Number(p._desaturationApplied) || 0)) <= 0.001) {
            return;
        }
        p._desaturationApplied = amount;
        if (window.DoctrineCore && DoctrineCore.state &&
                DoctrineCore.state.setDesaturation) {
            DoctrineCore.state.setDesaturation(p.sprite, amount);
        } else if (p.sprite.setColorTone) {
            p.sprite.setColorTone([0, 0, 0,
                Math.round(amount * 255)]);
        }
    }

    function resetParticleSprite(p) {
        var spr = p && p.sprite;
        if (!spr) return;
        if (window.DoctrineCore && DoctrineCore.state &&
                DoctrineCore.state.clearDesaturation) {
            DoctrineCore.state.clearDesaturation(spr);
        } else if (spr.setColorTone) {
            spr.setColorTone([0, 0, 0, 0]);
        }
        if (spr.visible) spr.visible = false;
        if (spr.bitmap) spr.bitmap = null;
        if (spr.opacity !== 255) spr.opacity = 255;
        if (spr.rotation !== 0) spr.rotation = 0;
        if (spr.scale) {
            if (spr.scale.x !== 1) spr.scale.x = 1;
            if (spr.scale.y !== 1) spr.scale.y = 1;
        }
        if (spr.anchor) {
            if (spr.anchor.x !== 0.5) spr.anchor.x = 0.5;
            if (spr.anchor.y !== 0.5) spr.anchor.y = 0.5;
        }
        if (spr.skew) {
            if (spr.skew.x !== 0) spr.skew.x = 0;
            if (spr.skew.y !== 0) spr.skew.y = 0;
        }
        var normalBlend = normalizeBlendMode('normal');
        if (spr.blendMode !== normalBlend) spr.blendMode = normalBlend;
        if (spr.tint !== 0xffffff) spr.tint = 0xffffff;
        if (spr.zIndex !== undefined && spr.zIndex !== 0) spr.zIndex = 0;
        if (spr.parent) spr.parent.removeChild(spr);
    }

    function releaseParticle(p, removeFromActiveList) {
        if (!p) return;
        if (p._counted) {
            p._counted = false;
            if (p.tag && _tagCounts[p.tag]) _tagCounts[p.tag] = Math.max(0, _tagCounts[p.tag] - 1);
            if (_priorityCounts[p.priority] > 0) _priorityCounts[p.priority]--;
            if (p.emitter && p.emitter._particleCount > 0) p.emitter._particleCount--;
            if (p._recyclableTag) {
                if (_tagRecyclableCounts[p._recyclableTag] > 0) {
                    _tagRecyclableCounts[p._recyclableTag]--;
                }
                p._recyclableTag = null;
            }
            if (p._recyclableEmitter) {
                if (p._recyclableEmitter._recyclableCount > 0) {
                    p._recyclableEmitter._recyclableCount--;
                }
                p._recyclableEmitter = null;
            }
        }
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
        p.desaturation = 0;
        p._desaturationApplied = 0;
        p.colorRamp = null;
        p.image = null;
        p.blend = 'normal';
        p.depth = 0;
        p.trail = null;
        p.trailToken = null;
        p.subEmitters = null;
        p._subEmitterConfig = null;
        p._subGroups = null;
        p._subTriggerMask = 0;
        p._features = 0;
        p._easingCode = 0;
        p._frameBitmap = null;
        p._frameBitmapWidth = 0;
        p._frameBitmapHeight = 0;
        p.onUpdate = null;
        p.data = null;
        p.fieldResponse = 1;
        p.collide = null;
        p._collideCooldown = 0;
        p._collidedOnce = false;
        p.depthSort = false;
        p.depthScale = null;
        p.depthOpacity = null;
        p.shadow = null;
        p.audio = null;
        p._dormantUntil = 0;
        p._dormant = false;
        p.priority = 'normal';
        p._rng = null;
        p._lastTrailStep = 0;
        p._lastTravelStep = 0;
        if (p.shadowSprite) {
            if (p.shadowSprite.visible) p.shadowSprite.visible = false;
            if (p.shadowSprite.bitmap) p.shadowSprite.bitmap = null;
            if (p.shadowSprite.parent) p.shadowSprite.parent.removeChild(p.shadowSprite);
        }
        resetParticleSprite(p);
        if (removeFromActiveList !== false) {
            // Swap-remove via maintained index: O(1), no splice shift.
            var idx = p._activeIndex;
            if (idx < 0 || _activeParticles[idx] !== p) idx = _activeParticles.indexOf(p);
            if (idx >= 0) {
                var last = _activeParticles[_activeParticles.length - 1];
                _activeParticles[idx] = last;
                last._activeIndex = idx;
                _activeParticles.length--;
            }
        }
        p._activeIndex = -1;
        if (!p._inFree) { p._inFree = true; _freeParticles.push(p); }
    }

    function countEmitterParticles(emitter) {
        return emitter ? Math.max(0, emitter._particleCount || 0) : 0;
    }
    function getTagCount(tag) {
        return tag ? Math.max(0, _tagCounts[tag] || 0) : 0;
    }

    // ================================================================
    // Scene Layers & Pixel Coordinate Projection
    // ================================================================
    function detachDisplayObject(obj, removeChildren) {
        if (!obj) return;
        if (removeChildren && obj.children) {
            while (obj.children.length > 0) {
                obj.removeChildAt(obj.children.length - 1);
            }
        }
        if (obj.parent) obj.parent.removeChild(obj);
    }

    function sceneLayerPlacements(scene, layers) {
        var battleField = scene._battleField ||
            (scene._spriteset && scene._spriteset._battleField);
        if (battleField) {
            return [
                { layer: layers.ground, parent: battleField, index: 1 },
                { layer: layers.world, parent: battleField, index: null },
                { layer: layers.overlay, parent: scene, index: null }
            ];
        }
        if (scene._spriteset && scene._spriteset._tilemap) {
            var tilemap = scene._spriteset._tilemap;
            var parent = tilemap.parent || scene._spriteset;
            var tmIdx = parent.children.indexOf(tilemap);
            return [
                { layer: layers.ground, parent: parent,
                    index: Math.max(0, tmIdx + 1) },
                { layer: layers.world, parent: parent, index: null },
                { layer: layers.overlay, parent: scene, index: null }
            ];
        }
        return [
            { layer: layers.ground, parent: scene, index: null },
            { layer: layers.world, parent: scene, index: null },
            { layer: layers.overlay, parent: scene, index: null }
        ];
    }

    // A spriteset can be rebuilt inside the same retained scene.
    // Parent identity is therefore part of layer validity: move the
    // existing layer (and any live particle children) to the current
    // battlefield/tilemap parent instead of rendering under a detached
    // old spriteset. Correct-parent ordering is left untouched so
    // setLayerBehindSprite adjustments survive.
    function attachSceneLayers(scene, layers) {
        var battleField = scene._battleField ||
            (scene._spriteset && scene._spriteset._battleField);
        var groundWorldParent = battleField;
        if (!groundWorldParent && scene._spriteset &&
                scene._spriteset._tilemap) {
            groundWorldParent = scene._spriteset._tilemap.parent ||
                scene._spriteset;
        }
        if (!groundWorldParent) groundWorldParent = scene;
        if (layers.ground.parent === groundWorldParent &&
                layers.world.parent === groundWorldParent &&
                layers.overlay.parent === scene) {
            return;
        }
        var placements = sceneLayerPlacements(scene, layers);
        for (var i = 0; i < placements.length; i++) {
            var placement = placements[i];
            if (!placement.layer || !placement.parent) continue;
            if (placement.layer.parent === placement.parent) continue;
            detachDisplayObject(placement.layer, false);
            var index = placement.index == null
                ? placement.parent.children.length
                : Math.max(0, Math.min(placement.index,
                    placement.parent.children.length));
            placement.parent.addChildAt(placement.layer, index);
        }
    }

    function detachSceneLayers() {
        if (_layers) {
            detachDisplayObject(_layers.ground, true);
            detachDisplayObject(_layers.world, true);
            detachDisplayObject(_layers.overlay, true);
        }
        _layers = null;
        _attachedScene = null;
        if (_debugSprite) {
            _debugSprite.visible = false;
            detachDisplayObject(_debugSprite, false);
        }
    }

    function ensureSceneLayers(scene) {
        if (!scene) return null;
        if (_attachedScene === scene && _layers) {
            attachSceneLayers(scene, _layers);
            return _layers;
        }

        clearAllParticlesAndEmitters();
        _attachedScene = scene;

        var ground = new Sprite();
        ground.name = 'ParticleLayer_Ground';
        var world = new Sprite();
        world.name = 'ParticleLayer_World';
        var overlay = new Sprite();
        overlay.name = 'ParticleLayer_Overlay';

        _layers = {
            ground: ground,
            world: world,
            overlay: overlay
        };
        attachSceneLayers(scene, _layers);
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

    function worldToLayerPixels(worldX, worldY, layerName, out) {
        out = out || {x:0, y:0};
        var scene = SceneManager._scene;
        var isBattleScene = !!(scene && (scene._battleField || (scene._spriteset && scene._spriteset._battleField) ||
            (typeof Scene_Battle === 'function' && scene instanceof Scene_Battle)));
        if (isBattleScene && (layerName === 'ground' || layerName === 'world')) {
            out.x = worldX; out.y = worldY;
            return out;
        }
        if (typeof $gameMap !== 'undefined' && $gameMap && typeof $gameMap.adjustX === 'function') {
            var tw = $gameMap.tileWidth ? $gameMap.tileWidth() : 48;
            var th = $gameMap.tileHeight ? $gameMap.tileHeight() : 48;
            out.x = $gameMap.adjustX(worldX / tw) * tw;
            out.y = $gameMap.adjustY(worldY / th) * th;
            return out;
        }
        out.x = worldX; out.y = worldY;
        return out;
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
            var u = rand01();
            ox += -w * 0.5 + w * u;
            oy += -h * 0.5 + h * u;
        } else if (shape === 'rect') {
            var rw = Number(cfg.width || 0);
            var rh = Number(cfg.height || 0);
            ox += (rand01() - 0.5) * rw;
            oy += (rand01() - 0.5) * rh;
        } else if (shape === 'circle') {
            var radC = Number(cfg.radius != null ? cfg.radius : 32);
            var thetaC = rand01() * Math.PI * 2;
            var distC = radC * Math.sqrt(rand01());
            ox += Math.cos(thetaC) * distC;
            oy += Math.sin(thetaC) * distC;
            radialAngle = radToDeg(thetaC);
        } else if (shape === 'ring') {
            var outerR = Number(cfg.radius != null ? cfg.radius : 32);
            var innerR = Math.max(0, Math.min(outerR, Number(cfg.innerRadius != null ? cfg.innerRadius : outerR * 0.7)));
            var thetaR = rand01() * Math.PI * 2;
            var distR = innerR + rand01() * (outerR - innerR);
            ox += Math.cos(thetaR) * distR;
            oy += Math.sin(thetaR) * distR;
            radialAngle = radToDeg(thetaR);
        } else if (shape === 'arc') {
            var arcR = Number(cfg.radius != null ? cfg.radius : 32);
            var startDeg = cfg.arcStart != null ? Number(cfg.arcStart) : -45;
            var endDeg = cfg.arcEnd != null ? Number(cfg.arcEnd) : 45;
            var chosenDeg = startDeg + rand01() * (endDeg - startDeg);
            var thetaA = degToRad(chosenDeg);
            var distA = arcR * Math.sqrt(rand01());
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
        initPool();
        return {
            activeParticles: _activeParticles.length,
            priorityCounts: {critical:_priorityCounts.critical, high:_priorityCounts.high,
                normal:_priorityCounts.normal, low:_priorityCounts.low,
                ambient:_priorityCounts.ambient, residue:_priorityCounts.residue},
            ambientBudget: ambientBudget(),
            activeEmitters: _activeEmitters.length,
            poolSize: _pool.length,
            queuedSpawns: _spawnQueue.length - _spawnQueueHead,
            spawned: _statsSpawned,
            dropped: _statsDropped,
            activeFields: _fields.length,
            collisions: _statsCollisions,
            trailsSpawned: _statsTrails,
            subEmittersSpawned: _statsSubEmitters,
            audioCues: _statsAudio,
            qualityLevel: _qualityLevel,
            qualityMode: _qualityMode,
            frameMs: _frameMsEma,
            updateMs: _updateMsEma,
            timeScale: _globalTimeScale,
            paused: _paused,
            regionFieldIds: Object.keys(REGION_FIELD_DEFAULTS).map(function(k){return Number(k);})
        };
    }

    // ================================================================
    // Phase 3: time, performance, audio, validation, debug
    // ================================================================
    function priorityOfValues(priorityValue, tagValue) {
        var p = String(priorityValue || '').toLowerCase();
        switch (p) {
            case 'critical': case 'high': case 'normal':
            case 'low': case 'ambient': case 'residue':
                return p;
        }
        var tag = String(tagValue || '');
        if (tag === 'godrays' || tag.indexOf('particlebattle:boss') === 0 || tag.indexOf('boss') >= 0) return 'critical';
        if (tag.indexOf('residue') >= 0) return 'residue';
        if (tag.indexOf('ambient') >= 0 || tag.indexOf('particlemap') === 0 || tag.indexOf('weather') >= 0) return 'ambient';
        if (tag.indexOf('particlepreset:') === 0) return 'low';
        return 'normal';
    }
    function priorityOf(cfg) {
        return priorityOfValues(cfg && cfg.priority,
            cfg && (cfg.tag || cfg.owner));
    }
    var QUALITY_TABLE = {
        trail:[1,0.5,0.25,0], subemitter:[1,0.7,0.4,0.2],
        ambient:[1,0.7,0.4,0.2], residue:[1,0.8,0.5,0.25],
        shadow:[1,1,0,0], low:[1,0.75,0.45,0.25],
        normal:[1,0.9,0.8,0.55], high:[1,1,0.9,0.75]
    };
    var FRAME_CAPS = [240, 160, 96, 48];
    function qualityFactor(kind, priority) {
        var q = _qualityLevel;
        if (q <= 0 || priority === 'critical') return 1;
        var row = QUALITY_TABLE[kind] || QUALITY_TABLE[priority] || QUALITY_TABLE.normal;
        return row[Math.min(3, q)];
    }
    // MAJOR-11 global budgets. Degradation order (S15): trails,
    // sub-emitters, ambient, residue, shadows, low/normal spawns;
    // high and critical are last and keep a pool reserve. Critical is
    // budgeted too (tag budget, frame cap, priority cap) but with the
    // largest allowance, so god rays / boss aura survive ambient load.
    function ambientBudget() {
        return _ambientBudget > 0 ? _ambientBudget : Math.floor(POOL_SIZE * 0.5);
    }
    function priorityCap(priority) {
        if (priority === 'ambient') return ambientBudget();
        if (priority === 'residue') return Math.floor(POOL_SIZE * 0.35);
        if (priority === 'low') return Math.floor(POOL_SIZE * 0.75);
        if (priority === 'critical') return Math.floor(POOL_SIZE * 0.9);
        return POOL_SIZE;
    }
    function setAmbientBudget(max) {
        _ambientBudget = max == null ? 0 : Math.max(0, Math.floor(Number(max) || 0));
        return ambientBudget();
    }
    function deterministicAccept(factor) {
        if (factor >= 1) return true;
        if (factor <= 0) return false;
        _spawnCounter++;
        return ((_spawnCounter * 2654435761) % 1000) / 1000 < factor;
    }
    function setQuality(level) {
        if (typeof level === 'string') {
            var key = level.toLowerCase();
            if (key === 'auto') { _qualityMode = 'auto'; return getPerformance(); }
            var map = {high:0, medium:1, low:2, minimal:3};
            if (map[key] == null) return getPerformance();
            level = map[key];
        }
        _qualityMode = 'manual';
        _qualityLevel = Math.max(0, Math.min(3, Math.floor(Number(level) || 0)));
        return getPerformance();
    }
    function getPerformance() {
        return {
            mode:_qualityMode, qualityLevel:_qualityLevel,
            quality:['high','medium','low','minimal'][_qualityLevel],
            frameMs:_frameMsEma, updateMs:_updateMsEma,
            fps:_frameMsEma > 0 ? 1000 / _frameMsEma : 60,
            activeParticles:_activeParticles.length, poolSize:_pool.length,
            spawnedThisFrame:_spawnedThisFrame, dropped:_statsDropped,
            sceneBudget:_sceneBudget, tagBudgets:cloneNested(_tagBudgets),
            ambientBudget:ambientBudget(),
            priorityCounts:{critical:_priorityCounts.critical, high:_priorityCounts.high,
                normal:_priorityCounts.normal, low:_priorityCounts.low,
                ambient:_priorityCounts.ambient, residue:_priorityCounts.residue}
        };
    }
    function setTagBudget(tag, max) {
        if (!tag) return false;
        if (max == null || Number(max) <= 0) delete _tagBudgets[String(tag)];
        else _tagBudgets[String(tag)] = Math.floor(Number(max));
        return true;
    }
    function setSceneBudget(max) {
        _sceneBudget = max == null ? 0 : Math.max(0, Math.floor(Number(max) || 0));
        return _sceneBudget;
    }
    function updatePerformance(stamp, updateMs) {
        if (_lastUpdateStamp && stamp > _lastUpdateStamp) {
            var delta = Math.min(100, stamp - _lastUpdateStamp);
            _frameMsEma += (delta - _frameMsEma) * 0.06;
        }
        _lastUpdateStamp = stamp;
        _updateMsEma += (updateMs - _updateMsEma) * 0.08;
        if (_qualityMode !== 'auto') return;
        if (_qualityCooldown > 0) { _qualityCooldown--; return; }
        var target = _frameMsEma > 32 ? 3 : (_frameMsEma > 24 ? 2 : (_frameMsEma > 19 ? 1 : 0));
        if (target > _qualityLevel) {
            _qualityLevel++;
            _qualityCooldown = 180;
        } else if (target < _qualityLevel && _frameMsEma < 16.8) {
            _qualityLevel--;
            _qualityCooldown = 300;
        }
    }
    function setTimeScale(scale, tag) {
        var value = clampNumber(scale, 0, 8, 1);
        if (tag) {
            var key = String(tag);
            if (!Object.prototype.hasOwnProperty.call(
                    _tagTimeScales, key)) {
                _tagTimeScaleCount++;
            }
            _tagTimeScales[key] = value;
        } else _globalTimeScale = value;
        _timeScaleCache = Object.create(null);
        _timeScaleCacheCount = 0;
        return value;
    }
    function getTimeScale(tag) {
        if (!tag || _tagTimeScaleCount === 0) return _globalTimeScale;
        var cachedScale = _timeScaleCache[tag];
        if (cachedScale) {
            cachedScale.last = ++_timeScaleCacheSeq;
            return cachedScale.value;
        }
        var result = computeTimeScale(tag);
        if (_timeScaleCacheCount >= 256 &&
                evictLruEntry(_timeScaleCache)) {
            _timeScaleCacheCount--;
        }
        _timeScaleCache[tag] = {
            value: result, last: ++_timeScaleCacheSeq
        };
        _timeScaleCacheCount++;
        return result;
    }
    function computeTimeScale(tag) {
        var text = String(tag), best = null, bestLen = -1;
        for (var key in _tagTimeScales) {
            if (!Object.prototype.hasOwnProperty.call(_tagTimeScales, key)) continue;
            if (key === text) return _globalTimeScale * _tagTimeScales[key];
            if (key.charAt(key.length - 1) === '*' && text.indexOf(key.slice(0, -1)) === 0 && key.length > bestLen) {
                best = _tagTimeScales[key]; bestLen = key.length;
            }
        }
        return _globalTimeScale * (best == null ? 1 : best);
    }
    function pauseParticles() { _paused = true; return true; }
    function resumeParticles() { _paused = false; return true; }
    function isPaused() { return _paused; }
    function registerTextureNames(names) {
        var list = Object.prototype.toString.call(names) === '[object Array]' ? names : [names], n = 0;
        for (var i = 0; i < list.length; i++) if (list[i]) {
            var name = String(list[i]).replace(/\.(png|jpg|jpeg)$/i,'');
            if (!_knownTextures[name] && _knownTextureCount < 2048) {
                _knownTextures[name] = true;
                _knownTextureCount++;
            }
            n++;
        }
        return n;
    }
    function registerAudioNames(names) {
        var list = Object.prototype.toString.call(names) === '[object Array]' ? names : [names], n = 0;
        for (var i = 0; i < list.length; i++) if (list[i]) {
            var name = String(list[i]).replace(/\.(ogg|m4a)$/i,'');
            if (!_knownAudio[name] && _knownAudioCount < 2048) {
                _knownAudio[name] = true;
                _knownAudioCount++;
            }
            n++;
        }
        return n;
    }
    function audioCueSpec(audio, phase) {
        if (!audio) return null;
        var cue = audio[phase];
        if (!cue) return null;
        if (typeof cue === 'string') cue = {name:cue};
        if (!cue.name) return null;
        return {
            name:String(cue.name),
            volume:cue.volume != null ? Number(cue.volume) : (audio.volume != null ? Number(audio.volume) : 70),
            pitch:cue.pitch != null ? Number(cue.pitch) : (audio.pitch != null ? Number(audio.pitch) : 100),
            pitchVar:cue.pitchVar != null ? Number(cue.pitchVar) : (audio.pitchVar != null ? Number(audio.pitchVar) : 0),
            cooldown:cue.cooldown != null ? Number(cue.cooldown) : (audio.cooldown != null ? Number(audio.cooldown) : 12),
            maxConcurrent:cue.maxConcurrent != null ? Number(cue.maxConcurrent) : (audio.maxConcurrent != null ? Number(audio.maxConcurrent) : 2),
            distance:cue.distance != null ? Number(cue.distance) : (audio.distance != null ? Number(audio.distance) : 700)
        };
    }
    function playAudioCue(cueOrAudio, point, phase) {
        var spec = phase ? audioCueSpec(cueOrAudio, phase) :
            audioCueSpec({cue:cueOrAudio}, 'cue');
        if (!spec || typeof AudioManager === 'undefined' || !AudioManager.playSe) return false;
        var state = _audioState[spec.name];
        if (!state) {
            if (_audioStateCount >= 128 &&
                    evictLruEntry(_audioState)) {
                _audioStateCount--;
            }
            state = {last:-9999, stamps:[], lastUse:0};
            _audioState[spec.name] = state;
            _audioStateCount++;
        }
        state.lastUse = ++_audioStateSeq;
        if (_frame - state.last < Math.max(0, spec.cooldown)) return false;
        state.stamps = state.stamps.filter(function(f){ return _frame - f < 30; });
        if (state.stamps.length >= Math.max(1, spec.maxConcurrent)) return false;
        var x = point && isFinite(point.x) ? Number(point.x) : (Graphics.width || 960) / 2;
        var y = point && isFinite(point.y) ? Number(point.y) : (Graphics.height || 540) / 2;
        var cx = (Graphics.width || 960) / 2, cy = (Graphics.height || 540) / 2;
        if (point && point.space === 'world' && typeof $gamePlayer !== 'undefined' && $gamePlayer) {
            var tw = ($gameMap && $gameMap.tileWidth) ? $gameMap.tileWidth() : 48;
            var th = ($gameMap && $gameMap.tileHeight) ? $gameMap.tileHeight() : 48;
            cx = ($gamePlayer._realX != null ? $gamePlayer._realX : $gamePlayer.x) * tw + tw / 2;
            cy = ($gamePlayer._realY != null ? $gamePlayer._realY : $gamePlayer.y) * th + th / 2;
        }
        var dist = Math.sqrt((x-cx)*(x-cx) + (y-cy)*(y-cy));
        var atten = spec.distance > 0 ? Math.max(0, 1 - dist / spec.distance) : 1;
        if (atten <= 0.01) return false;
        var pitch = spec.pitch + (spec.pitchVar ? (rand01() * 2 - 1) * spec.pitchVar : 0);
        AudioManager.playSe({
            name:spec.name,
            volume:Math.max(0, Math.min(100, Math.round(spec.volume * atten))),
            pitch:Math.max(50, Math.min(150, Math.round(pitch))),
            pan:Math.max(-100, Math.min(100, Math.round((x - cx) / Math.max(1, cx) * 60)))
        });
        state.last = _frame;
        state.stamps.push(_frame);
        _statsAudio++;
        return true;
    }
    function validateConfig(config, seenPresets) {
        var errors = [], warnings = [];
        if (!config || typeof config !== 'object') return {ok:false, errors:['config must be an object'], warnings:[]};
        var images = [];
        if (config.image || config.texture) images.push(config.image || config.texture);
        if (config.images) images = images.concat(config.images);
        if (!images.length) warnings.push('no image/images specified');
        for (var i = 0; i < images.length; i++) {
            var img = String(images[i]).replace(/\.(png|jpg|jpeg)$/i,'');
            if (!_knownTextures[img] && !_bitmapCache[img]) warnings.push('unknown texture: ' + img);
        }
        if (config.count > 512 || config.burstCount > 512 || config.initialBurst > 512) warnings.push('burst count exceeds 512 cap');
        if (config.maxParticles > POOL_SIZE) warnings.push('maxParticles exceeds pool size ' + POOL_SIZE);
        if (config.life > MAX_PARTICLE_LIFE || config.lifeMax > MAX_PARTICLE_LIFE) warnings.push('life exceeds cap ' + MAX_PARTICLE_LIFE);
        var region = config.regionId != null ? config.regionId : config.region;
        if (region != null && (Number(region) < 0 || Number(region) > 255)) errors.push('invalid region id: ' + region);
        if (config.fields) {
            var fields = Object.prototype.toString.call(config.fields) === '[object Array]' ? config.fields : [config.fields];
            var types = ['wind','vortex','attractor','repulsor','turbulence','updraft','downdraft','damping','path'];
            for (var f = 0; f < fields.length; f++) {
                if (types.indexOf(String(fields[f].type || 'wind').toLowerCase()) < 0) errors.push('invalid field type: ' + fields[f].type);
                if (fields[f].regionId != null && (fields[f].regionId < 0 || fields[f].regionId > 255)) errors.push('invalid field region id: ' + fields[f].regionId);
            }
        }
        if (config.collide && config.collide.response &&
            ['bounce','slide','stick','kill','splash'].indexOf(String(config.collide.response).toLowerCase()) < 0) {
            errors.push('invalid collision response: ' + config.collide.response);
        }
        if (config.subEmitters) {
            if (config.subEmitters.length > 16) warnings.push('more than 16 sub-emitters');
            for (var s = 0; s < config.subEmitters.length; s++) {
                var sub = config.subEmitters[s] || {};
                if (sub.count > 64 || sub.countMax > 64) warnings.push('sub-emitter count exceeds 64 cap');
                if (sub.maxDepth > MAX_DESCENDANT_DEPTH) warnings.push('sub-emitter maxDepth exceeds ' + MAX_DESCENDANT_DEPTH);
                var presetName = sub.preset || (typeof sub.config === 'string' ? sub.config : null);
                if (presetName) {
                    if (!hasPreset(presetName)) errors.push('unknown sub-emitter preset: ' + presetName);
                    else if (seenPresets && seenPresets[presetName]) warnings.push('recursive sub-emitter preset: ' + presetName);
                }
                if (sub.config && typeof sub.config === 'object') {
                    var child = validateConfig(sub.config, seenPresets);
                    errors = errors.concat(child.errors);
                    warnings = warnings.concat(child.warnings);
                }
            }
        }
        if (config.trail && config.trail.recursive) warnings.push('recursive trail enabled; bounded by descendant depth');
        if (config.audio) {
            var phases = ['spawn','travel','collision','impact','residue','expire'];
            for (var a = 0; a < phases.length; a++) {
                var spec = audioCueSpec(config.audio, phases[a]);
                if (spec && !_knownAudio[spec.name]) warnings.push('unknown audio cue: ' + spec.name);
            }
        }
        return {ok:errors.length === 0, errors:errors, warnings:warnings};
    }
    function validatePreset(name) {
        var preset = getPreset(name);
        if (!preset) return {ok:false, errors:['unknown preset: ' + name], warnings:[]};
        var seen = {}; seen[String(name)] = true;
        var result = validateConfig(preset, seen);
        result.name = String(name);
        return result;
    }
    function getDebugStats() {
        var stats = getStats(), shadows = 0, residue = 0, orphans = 0;
        for (var i = 0; i < _activeParticles.length; i++) {
            var p = _activeParticles[i];
            if (p.shadowSprite && p.shadowSprite.visible) shadows++;
            if (String(p.tag || '').indexOf('residue') >= 0) residue++;
            if (!p.sprite || !p.sprite.parent) orphans++;
        }
        stats.trailsSpawned = _statsTrails;
        stats.subEmittersSpawned = _statsSubEmitters;
        stats.audioCues = _statsAudio;
        stats.activeShadows = shadows;
        stats.activeResidue = residue;
        stats.orphans = orphans;
        stats.performance = getPerformance();
        stats.timeScale = _globalTimeScale;
        stats.paused = _paused;
        stats.frame = _frame;
        return stats;
    }
    function setDebugOverlay(enabled) {
        _debugOverlay = !!enabled;
        if (!_debugOverlay && _debugSprite) _debugSprite.visible = false;
        return _debugOverlay;
    }
    function updateDebugOverlay() {
        if (!_debugOverlay) return;
        var scene = SceneManager._scene;
        if (!scene || typeof Bitmap === 'undefined') return;
        if (!_debugSprite) {
            _debugBitmap = new Bitmap(Graphics.width || 960, Graphics.height || 540);
            _debugSprite = new Sprite(_debugBitmap);
            _debugSprite.name = 'ParticleCore_DebugOverlay';
        }
        if (_debugSprite.parent !== scene) {
            if (_debugSprite.parent) _debugSprite.parent.removeChild(_debugSprite);
            scene.addChild(_debugSprite);
        }
        _debugSprite.visible = true;
        if (_frame % 12 !== 0) return;
        var b = _debugBitmap, st = getDebugStats(), perf = st.performance;
        b.clear();
        b.fillRect(8, 8, 392, 188, 'rgba(12,14,23,0.82)');
        b.fillRect(8, 8, 392, 1, '#84c6fa'); b.fillRect(8, 195, 392, 1, '#84c6fa');
        b.fillRect(8, 8, 1, 188, '#84c6fa'); b.fillRect(399, 8, 1, 188, '#84c6fa');
        b.fontFace = 'GameFont'; b.fontSize = 14; b.textColor = '#f4f4f4'; b.outlineColor = '#262b44'; b.outlineWidth = 2;
        var lines = [
            'PARTICLES ' + st.activeParticles + '/' + st.poolSize + ' emitters ' + st.activeEmitters + ' fields ' + st.activeFields,
            'quality ' + perf.quality + ' (' + perf.mode + ') frame ' + perf.frameMs.toFixed(1) + 'ms update ' + perf.updateMs.toFixed(2) + 'ms',
            'spawned ' + st.spawned + ' dropped ' + st.dropped + ' queue ' + st.queuedSpawns,
            'trails ' + st.trailsSpawned + ' sub ' + st.subEmittersSpawned + ' collisions ' + st.collisions,
            'residue ' + st.activeResidue + ' shadows ' + st.activeShadows + ' audio ' + st.audioCues + ' orphans ' + st.orphans,
            'time x' + st.timeScale + (st.paused ? ' PAUSED' : '') + ' frame ' + st.frame
        ];
        for (var i = 0; i < lines.length; i++) b.drawText(lines[i], 16, 14 + i * 22, 376, 20, 'left');
        for (var f = 0; f < _fields.length; f++) {
            var field = _fields[f];
            if (field.space !== 'screen') continue;
            var fw = field.width || (field.radius ? field.radius * 2 : 24);
            var fh = field.height || (field.radius ? field.radius * 2 : 24);
            b.fillRect(field.x - fw / 2, field.y - fh / 2, fw, 1, 'rgba(132,198,250,0.65)');
            b.fillRect(field.x - fw / 2, field.y + fh / 2, fw, 1, 'rgba(132,198,250,0.65)');
            b.fillRect(field.x - fw / 2, field.y - fh / 2, 1, fh, 'rgba(132,198,250,0.65)');
            b.fillRect(field.x + fw / 2, field.y - fh / 2, 1, fh, 'rgba(132,198,250,0.65)');
        }
        for (var pIdx = 0; pIdx < Math.min(200, _activeParticles.length); pIdx++) {
            var p = _activeParticles[pIdx];
            if (p.sprite) b.fillRect(p.sprite.x - 1, p.sprite.y - 1, 2, 2, '#f9c770');
        }
    }

    var MERGE_NESTED = {
        palette: true, trail: true, subEmitters: true, data: true, fields: true,
        collide: true, shadow: true, audio: true
    };
    var MERGE_SLICE = {images:true, imageWeights:true, depthScale:true, depthOpacity:true};
    function mergeValue(key, value) {
        if (value == null) return value;
        if (MERGE_SLICE[key] && Object.prototype.toString.call(value) === '[object Array]') {
            return value.slice();
        }
        return MERGE_NESTED[key] ? cloneNested(value) : value;
    }
    function mergeConfig(presetOrConfig, opts) {
        // Base preset is read directly; nested values are cloned into
        // out below, so isolation matches the old getPreset() clone
        // without paying for two extra full clones per spawn.
        var base = typeof presetOrConfig === 'string'
            ? (_presets[String(presetOrConfig).trim()] || {})
            : (presetOrConfig || {});
        var out = {};
        for (var k in base) {
            if (Object.prototype.hasOwnProperty.call(base, k)) {
                out[k] = mergeValue(k, base[k]);
            }
        }
        if (opts) {
            for (var o in opts) {
                if (Object.prototype.hasOwnProperty.call(opts, o)) {
                    out[o] = mergeValue(o, opts[o]);
                }
            }
        }
        return out;
    }

    // Effective merged value of one field without building the merged
    // config: opts own-property wins over base, exactly as
    // mergeConfig copies them. Lets spawnInternal run every budget
    // gate before paying merge/clone for a rejected spawn.
    function mergedField(base, opts, key) {
        if (opts && Object.prototype.hasOwnProperty.call(opts, key)) {
            return opts[key];
        }
        return base ? base[key] : undefined;
    }

    function queueDescendant(config, opts, ownerEmitter, delay, depth, trailToken, rng) {
        if (_spawnQueue.length - _spawnQueueHead >= SPAWN_QUEUE_CAP) {
            _statsDropped++;
            return false;
        }
        // Callers build a fresh config per descendant; spawn() clones
        // nested values via mergeConfig, so cloning here again was a
        // pure cascade. opts is shallow-copied (scalar overrides).
        var optsCopy = {};
        if (opts) for (var ok in opts) {
            if (Object.prototype.hasOwnProperty.call(opts, ok)) optsCopy[ok] = opts[ok];
        }
        _spawnQueue.push({
            config: config || {},
            opts: optsCopy,
            ownerEmitter: ownerEmitter || null,
            delay: Math.max(0, Math.floor(clampNumber(delay, 0, 36000, 0))),
            depth: depth,
            trailToken: trailToken || null,
            rng: rng || _currentRng || null
        });
        return true;
    }

    function captureParticleStateInto(p, state) {
        state.x = p.x; state.y = p.y;
        state.vx = p.vx; state.vy = p.vy;
        state.rotation = p.rotation;
        state.scaleX = p.sprite && p.sprite.scale
            ? p.sprite.scale.x : p.startScaleX;
        state.scaleY = p.sprite && p.sprite.scale
            ? p.sprite.scale.y : p.startScaleY;
        state.opacity = p.sprite ? p.sprite.opacity : p.startOpacity;
        state.tint = p.currentTint;
        state.desaturation = p.desaturation;
        state.image = p.image;
        state.blend = p.blend;
        state.layer = p.layer;
        state.space = p.space;
        state.tag = p.tag;
        state.depth = p.depth;
        state.zIndex = p.sprite && p.sprite.zIndex !== undefined
            ? p.sprite.zIndex : 0;
        return state;
    }

    function captureParticleState(p) {
        return captureParticleStateInto(p, {});
    }

    function subTriggerBit(trigger) {
        switch (trigger) {
            case 'birth': return SUB_BIRTH;
            case 'interval': return SUB_INTERVAL;
            case 'lifeFraction': return SUB_LIFE;
            case 'death': return SUB_DEATH;
            case 'collision': return SUB_COLLISION;
            default: return 0;
        }
    }

    function normalizeSubEntry(entry) {
        entry._trigger = String(entry.trigger || 'death');
        entry._interval = Math.max(1, Math.floor(
            clampNumber(entry.interval, 1, 36000, 10)));
        entry._at = clampNumber(entry.at, 0, 1, 0.5);
        entry._nextDueAge = ((entry._lastStep || 0) + 1) *
            entry._interval;
        return entry;
    }

    // Group once at spawn by trigger, with normalized due scalars.
    // The per-frame path then touches only the interval/life
    // groups, due-checks with scalar compares, and captures state
    // into scratch only when at least one entry is actually due.
    // (Previously interval+lifeFraction each allocated a captured
    // state object per particle per frame before any due check.)
    function buildSubEmitterGroups(p) {
        p._subGroups = null;
        p._subTriggerMask = 0;
        if (!p.subEmitters || !p.subEmitters.length) return;
        var groups = {
            birth: [], interval: [], lifeFraction: [],
            death: [], collision: []
        };
        for (var i = 0; i < p.subEmitters.length; i++) {
            var entry = p.subEmitters[i];
            if (!entry || typeof entry !== 'object') continue;
            normalizeSubEntry(entry);
            var bit = subTriggerBit(entry._trigger);
            if (!bit) continue;
            groups[entry._trigger].push(entry);
            p._subTriggerMask |= bit;
        }
        p._subGroups = groups;
    }

    function computeParticleFeatures(p) {
        var mask = 0;
        if (p.orbitEnabled) mask |= F_ORBIT;
        if (p.swirl !== 0) mask |= F_SWIRL;
        if (p.fieldResponse) mask |= F_FIELDS;
        if (p.collide) mask |= F_COLLIDE;
        if (p.waveAmp !== 0 && p.waveFreq !== 0) mask |= F_WAVE;
        if (p.faceVelocity) mask |= F_FACE_VELOCITY;
        if (p.onUpdate) mask |= F_ON_UPDATE;
        if (p.depthScale && p.depthScale.length >= 2) {
            mask |= F_DEPTH_SCALE;
        }
        if (p.depthOpacity && p.depthOpacity.length >= 2) {
            mask |= F_DEPTH_OPACITY;
        }
        if (p.depthSort) mask |= F_DEPTH_SORT;
        if (p.shadow && p.shadowSprite) mask |= F_SHADOW;
        if (p.trail) mask |= F_TRAIL;
        if (p.audio && p.audio.travel) mask |= F_AUDIO_TRAVEL;
        if (p.onUpdate && p.subEmitters) {
            // onUpdate may mutate the entry list; scan trigger
            // names so the mask never suppresses a live entry.
            for (var i = 0; i < p.subEmitters.length; i++) {
                var entry = p.subEmitters[i];
                if (!entry) continue;
                var trigger = String(entry.trigger || 'death');
                if (trigger === 'interval') mask |= F_SUB_INTERVAL;
                else if (trigger === 'lifeFraction') {
                    mask |= F_SUB_LIFE;
                }
            }
        } else {
            if (p._subTriggerMask & SUB_INTERVAL) {
                mask |= F_SUB_INTERVAL;
            }
            if (p._subTriggerMask & SUB_LIFE) mask |= F_SUB_LIFE;
        }
        if (p.skewXStart !== p.skewXEnd ||
                p.skewYStart !== p.skewYEnd) {
            mask |= F_SKEW_DYNAMIC;
        }
        if (p.startScaleX !== p.endScaleX ||
                p.startScaleY !== p.endScaleY ||
                p.scalePulseAmp !== 0 || (mask & F_DEPTH_SCALE)) {
            mask |= F_SCALE_DYNAMIC;
        }
        if (p.opacity != null ||
                p.startOpacity !== p.endOpacity ||
                p.opacityPulseAmp !== 0 || (mask & F_DEPTH_OPACITY)) {
            mask |= F_OPACITY_DYNAMIC;
        }
        var ramp = p.colorRamp;
        if (p.tint != null || !ramp ||
                ramp.start !== ramp.mid || ramp.mid !== ramp.end ||
                p.currentTint !== ramp.start) {
            mask |= F_COLOR_DYNAMIC;
        }
        var frameLength = (p.frameEnd - p.frameStart + 1);
        if (p.frameIndex == null && frameLength > 1) {
            mask |= F_FRAME_DYNAMIC;
        }
        if (p.vRot !== 0 || p.faceVelocity) {
            mask |= F_ROTATION_DYNAMIC;
        }
        p._features = mask;
        p._easingCode = easingCodeOf(p.easing);
        return mask;
    }

    function cacheParticleFrame(p) {
        var spr = p.sprite;
        p._frameBitmap = spr ? spr.bitmap : null;
        p._frameBitmapWidth = spr && spr.bitmap ? spr.bitmap.width : 0;
        p._frameBitmapHeight = spr && spr.bitmap ? spr.bitmap.height : 0;
        var frame = spr && spr._frame;
        p._frameRectX = frame ? frame.x : 0;
        p._frameRectY = frame ? frame.y : 0;
        p._frameRectWidth = frame ? frame.width : 0;
        p._frameRectHeight = frame ? frame.height : 0;
    }

    function applyParticleFrame(p) {
        var spr = p.sprite;
        if (!(p._features & F_FRAME_DYNAMIC) &&
                spr.bitmap === p._frameBitmap &&
                (spr.bitmap ? spr.bitmap.width : 0) ===
                    p._frameBitmapWidth &&
                (spr.bitmap ? spr.bitmap.height : 0) ===
                    p._frameBitmapHeight &&
                p._frameBitmapWidth > 0 && spr._frame &&
                spr._frame.x === p._frameRectX &&
                spr._frame.y === p._frameRectY &&
                spr._frame.width === p._frameRectWidth &&
                spr._frame.height === p._frameRectHeight) {
            return;
        }
        spr.applyFrame(p);
        cacheParticleFrame(p);
    }

    function queueTrailGhost(p) {
        var trail = p.trail;
        if (!trail || !p.trailToken) return;
        var maxCount = Math.floor(clampNumber(trail.maxCount, 1, 128, 24));
        if (p.trailToken.alive >= maxCount) return;
        var maxDepth = Math.min(MAX_DESCENDANT_DEPTH,
            Math.floor(clampNumber(trail.maxDepth, 0, MAX_DESCENDANT_DEPTH, MAX_DESCENDANT_DEPTH)));
        if (p.depth + 1 > maxDepth) return;

        _statsTrails++;
        var state = captureParticleStateInto(p, _particleStateScratch);
        var velocityFactor = inheritanceFactor(trail.inheritVelocity, 0);
        var cfg = {
            image: trail.image || trail.texture || null,
            images: trail.images ? trail.images.slice() : null,
            imageWeights: trail.imageWeights ? trail.imageWeights.slice() : null,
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
            fieldResponse: trail.fieldResponse != null ? trail.fieldResponse : p.fieldResponse,
            depthSort: trail.depthSort != null ? trail.depthSort : p.depthSort,
            depthOffset: p.depthOffset, depthBase: p.depthBase,
            depthNearY: p.depthNearY, depthFarY: p.depthFarY,
            depthScale: p.depthScale ? p.depthScale.slice() : null,
            depthOpacity: p.depthOpacity ? p.depthOpacity.slice() : null,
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
        if (trail.inheritColor !== false) {
            cfg.tint = state.tint;
            cfg.desaturation = trail.desaturation != null ?
                trail.desaturation : state.desaturation;
        }
        if (trail.colorStart != null) cfg.colorStart = trail.colorStart;
        if (trail.colorMid != null) cfg.colorMid = trail.colorMid;
        if (trail.colorEnd != null) cfg.colorEnd = trail.colorEnd;
        if (trail.palette) cfg.palette = cloneNested(trail.palette);
        if (trail.recursive) cfg.trail = cloneNested(trail);
        if (trail.allowSubEmitters && p.subEmitters) {
            cfg.subEmitters = cloneNested(p._subEmitterConfig || []);
        }
        var owner = trail.owner === 'emitter' ? p.emitter : null;
        if (queueDescendant(cfg, {}, owner, 0, p.depth + 1, p.trailToken, p._rng)) {
            p.trailToken.alive++;
        }
    }

    function queueSubEmitter(p, entry, state) {
        var maxDepth = Math.min(MAX_DESCENDANT_DEPTH,
            Math.floor(clampNumber(entry.maxDepth, 0, MAX_DESCENDANT_DEPTH, 3)));
        if (p.depth + 1 > maxDepth) return;
        var probability = clampNumber(entry.probability, 0, 1, 1);
        if (probability <= 0 || rand01() > probability) return;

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
        count = Math.floor(clampNumber(count, 0, 64, 1) * qualityFactor('subemitter', p.priority));
        _statsSubEmitters += count;

        var velocityFactor = inheritanceFactor(entry.inheritVelocity, 0) *
            clampNumber(entry.velocityScale, -16, 16, 1);
        var hasExplicitColor = cfg.tint != null || cfg.colorStart != null ||
            cfg.colorMid != null || cfg.colorEnd != null || cfg.palette != null;

        for (var i = 0; i < count; i++) {
            var childOpts = {};
            if (cfg.x == null) childOpts.x = state.x;
            if (cfg.y == null) childOpts.y = state.y;
            if (!cfg.layer) childOpts.layer = state.layer;
            if (!cfg.space) childOpts.space = state.space;
            if (!Object.prototype.hasOwnProperty.call(cfg, 'tag')) childOpts.tag = state.tag;
            if (entry.inheritVelocity != null && entry.inheritVelocity !== false) {
                childOpts.vx = state.vx * velocityFactor;
                childOpts.vy = state.vy * velocityFactor;
            }
            if (entry.inheritColor && !hasExplicitColor) childOpts.tint = state.tint;
            if (!entry.allowProtected) childOpts.protected = false;
            if (cfg.fieldResponse == null) childOpts.fieldResponse = p.fieldResponse;
            queueDescendant(cfg, childOpts, null, entry.delay || 0, p.depth + 1, null, p._rng);
        }
    }

    function subEntryDue(p, entry, trigger, dynamic) {
        if (dynamic) normalizeSubEntry(entry);
        if (trigger === 'lifeFraction') {
            if (entry._fired) return false;
            if (p.age < entry._at * Math.max(1, p.maxLife)) {
                return false;
            }
            entry._fired = true;
            return true;
        }
        if (trigger === 'interval') {
            if (p.age <= 0 || p.age < entry._nextDueAge) return false;
            entry._lastStep = Math.floor(p.age / entry._interval);
            entry._nextDueAge = (entry._lastStep + 1) *
                entry._interval;
            return true;
        }
        if (trigger === 'birth') {
            if (entry._fired) return false;
            entry._fired = true;
            return true;
        }
        return true; // death / collision
    }

    function fireSubEmitterMask(p, triggerMask) {
        if (!p.subEmitters || !triggerMask) return;
        var dynamic = !p._subGroups || !!p.onUpdate ||
            ((triggerMask & SUB_COLLISION) && p.collide &&
                typeof p.collide.onCollide === 'function');
        var dueCount = 0;
        var triggers = ['birth', 'interval', 'lifeFraction',
            'death', 'collision'];
        for (var ti = 0; ti < triggers.length; ti++) {
            var trigger = triggers[ti];
            if (!(triggerMask & subTriggerBit(trigger))) continue;
            var list = dynamic ? p.subEmitters
                : p._subGroups[trigger];
            if (!list) continue;
            for (var i = 0; i < list.length; i++) {
                var entry = list[i];
                if (!entry || typeof entry !== 'object') continue;
                if (dynamic &&
                        String(entry.trigger || 'death') !== trigger) {
                    continue;
                }
                if (subEntryDue(p, entry, trigger, dynamic)) {
                    _subDueScratch[dueCount++] = entry;
                }
            }
        }
        if (dueCount === 0) return;
        var state = captureParticleStateInto(
            p, _particleStateScratch);
        for (var di = 0; di < dueCount; di++) {
            queueSubEmitter(p, _subDueScratch[di], state);
            _subDueScratch[di] = null;
        }
    }

    function fireSubEmitters(p, trigger) {
        fireSubEmitterMask(p, subTriggerBit(trigger));
    }

    function processSpawnQueue() {
        var available = _spawnQueue.length - _spawnQueueHead;
        var budget = DESCENDANT_FRAME_BUDGET;
        var processed = 0;
        while (processed < available && _spawnQueueHead < _spawnQueue.length && budget > 0) {
            var item = _spawnQueue[_spawnQueueHead];
            _spawnQueue[_spawnQueueHead] = null;
            _spawnQueueHead++;
            processed++;
            if (item.delay > 0) {
                item.delay -= Math.max(0.05, _globalTimeScale);
                _spawnQueue.push(item);
                continue;
            }
            budget--;
            var spawned = spawn(item.config, item.opts, item.ownerEmitter, {
                depth: item.depth,
                descendant: true,
                trailToken: item.trailToken,
                bypassOwnerCap: !!item.trailToken,
                rng: item.rng || null
            });
            if (!spawned && item.trailToken) {
                item.trailToken.alive = Math.max(0, item.trailToken.alive - 1);
            }
        }
        if (_spawnQueueHead >= _spawnQueue.length) {
            _spawnQueue = [];
            _spawnQueueHead = 0;
        } else if (_spawnQueueHead > 64) {
            _spawnQueue = _spawnQueue.slice(_spawnQueueHead);
            _spawnQueueHead = 0;
        }
    }


    function normalizeTags(tags) {
        if (!tags) return null;
        var list = Object.prototype.toString.call(tags) === '[object Array]' ? tags : String(tags).split(/[|,]/);
        var out=[];
        for(var i=0;i<list.length;i++){var t=String(list[i]).replace(/^\s+|\s+$/g,'');if(t)out.push(t);}
        return out.length?out:null;
    }
    function createField(config) {
        if (!config || typeof config !== 'object') return null;
        ensureSceneLayers(SceneManager._scene);
        var f = cloneNested(config);
        f.id = config.id != null ? String(config.id) : ('field_' + (++_fieldSeq));
        f.type = String(config.type || 'wind').toLowerCase();
        f.x = Number(config.x || 0); f.y = Number(config.y || 0);
        f.radius = config.radius != null ? Math.max(0,Number(config.radius)) : null;
        f.width = config.width != null ? Math.max(0,Number(config.width)) : null;
        f.height = config.height != null ? Math.max(0,Number(config.height)) : null;
        f.angle = Number(config.angle || 0);
        f.strength = config.strength != null ? Number(config.strength) : 0.04;
        if (!isFinite(f.strength)) f.strength=0.04;
        f.falloff = String(config.falloff || 'smooth').toLowerCase();
        f.life = config.life != null ? Math.max(1,Math.floor(Number(config.life))) : -1;
        f.age = 0;
        f.space = config.space || 'screen';
        f.tags = normalizeTags(config.tags || config.tag);
        f.follow = config.follow || null;
        f.followOffsetX = Number(config.followOffsetX || 0);
        f.followOffsetY = Number(config.followOffsetY || 0);
        f.scale = Number(config.scale || 0.012);
        f.speed = Number(config.speed || 0.025);
        f.path = config.path ? cloneNested(config.path) : null;
        f.ownerEmitter = config.ownerEmitter || null;
        f.ownerParticle = config.ownerParticle || null;
        f.enabled = config.enabled !== false;
        // Replace same explicit id rather than stacking duplicates.
        if (config.id != null) removeField(f.id);
        _fields.push(f);
        return f;
    }
    function findField(ref) {
        if (!ref) return null;
        for(var i=0;i<_fields.length;i++) if(_fields[i]===ref || _fields[i].id===String(ref)) return _fields[i];
        return null;
    }
    function removeField(ref) {
        var f=findField(ref); if(!f)return false;
        var idx=_fields.indexOf(f);
        _fields[idx]=_fields[_fields.length-1];_fields.length--;
        return true;
    }
    function setFieldPos(ref,x,y){var f=findField(ref);if(!f)return false;f.x=Number(x);f.y=Number(y);f.follow=null;return true;}
    function setFieldStrength(ref,strength){var f=findField(ref);if(!f)return false;f.strength=Number(strength);return true;}
    function clearFields(tag) {
        if(!tag){var n=_fields.length;_fields=[];return n;}
        var removed=0;
        for(var i=_fields.length-1;i>=0;i--) if(_fields[i].tags && _fields[i].tags.indexOf(tag)>=0){_fields[i]=_fields[_fields.length-1];_fields.length--;removed++;}
        return removed;
    }
    function getFields(){return _fields.slice();}
    function fieldFollowPos(f) {
        var t=f.follow;
        if(!t)return null;
        if(typeof t==='function'){var r=t(f);return r&&isFinite(r.x)&&isFinite(r.y)?r:null;}
        if(typeof t==='string')return resolveFollowTarget(t,'overlay');
        if(isFinite(t.x)&&isFinite(t.y))return {x:Number(t.x),y:Number(t.y)};
        if(typeof t.screenX==='function'&&typeof t.screenY==='function')return {x:t.screenX(),y:t.screenY()};
        return null;
    }
    function updateFields() {
        for(var i=_fields.length-1;i>=0;i--){
            var f=_fields[i];
            if((f.ownerEmitter&&!f.ownerEmitter.active)||(f.ownerParticle&&!f.ownerParticle.active)){_fields[i]=_fields[_fields.length-1];_fields.length--;continue;}
            var pos=fieldFollowPos(f);
            if(pos){var fx=pos.x+f.followOffsetX,fy=pos.y+f.followOffsetY;if(f.x!==fx)f.x=fx;if(f.y!==fy)f.y=fy;}
            f.age += getTimeScale(f.tags && f.tags[0]);
            if(f.life>0&&f.age>=f.life){_fields[i]=_fields[_fields.length-1];_fields.length--;}
        }
    }
    function fieldWeight(f,p) {
        if(f.space!==p.space)return 0;
        if(f.tags&&f.tags.indexOf(p.tag)<0)return 0;
        var dx=p.x-f.x,dy=p.y-f.y,w=1;
        if(f.width!=null||f.height!=null){
            var hw=(f.width||0)/2,hh=(f.height||0)/2;
            if(Math.abs(dx)>hw||Math.abs(dy)>hh)return 0;
            if(f.falloff!=='none'&&hw>0&&hh>0)w=Math.max(0,1-Math.max(Math.abs(dx)/hw,Math.abs(dy)/hh));
        }else if(f.radius!=null){
            var d=Math.sqrt(dx*dx+dy*dy);
            if(d>f.radius)return 0;
            if(f.falloff!=='none')w=Math.max(0,1-d/Math.max(1,f.radius));
        }
        if(f.falloff==='smooth')w=w*w*(3-2*w);
        return w;
    }
    function applyFieldForce(p,type,x,y,angle,strength,weight,field) {
        var s=strength*weight*p.fieldResponse;
        if(!s)return;
        var dx=p.x-x,dy=p.y-y,d=Math.sqrt(dx*dx+dy*dy)||1,rad;
        switch(type){
            case 'wind': rad=degToRad(angle);p.vx+=Math.cos(rad)*s;p.vy+=Math.sin(rad)*s;break;
            case 'updraft': p.vy-=Math.abs(s);break;
            case 'downdraft': p.vy+=Math.abs(s);break;
            case 'attractor': p.vx-=dx/d*s;p.vy-=dy/d*s;break;
            case 'repulsor': p.vx+=dx/d*s;p.vy+=dy/d*s;break;
            case 'vortex': p.vx+=(-dy/d)*s;p.vy+=(dx/d)*s;p.vx-=dx/d*Math.abs(s)*0.12;p.vy-=dy/d*Math.abs(s)*0.12;break;
            case 'turbulence':
                var sc=field&&field.scale?field.scale:0.012,sp=field&&field.speed?field.speed:0.025,ph=(field?field.age:0)*sp;
                p.vx+=Math.sin(p.y*sc+ph)*s;p.vy+=Math.cos(p.x*sc-ph)*s;break;
            case 'damping':
                var keep=Math.max(0,Math.min(1,1-Math.abs(s)));p.vx*=keep;p.vy*=keep;break;
            case 'path':
                if(field&&field.path&&field.path.length>1){
                    var best=null,bd=1e18;
                    for(var i=0;i<field.path.length-1;i++){
                        var a=field.path[i],b=field.path[i+1],abx=b.x-a.x,aby=b.y-a.y,len2=abx*abx+aby*aby||1;
                        var tt=Math.max(0,Math.min(1,((p.x-a.x)*abx+(p.y-a.y)*aby)/len2));
                        var qx=a.x+abx*tt,qy=a.y+aby*tt,dd=(p.x-qx)*(p.x-qx)+(p.y-qy)*(p.y-qy);
                        if(dd<bd){bd=dd;best={x:qx,y:qy,tx:abx/Math.sqrt(len2),ty:aby/Math.sqrt(len2)};}
                    }
                    if(best){p.vx+=best.tx*s+(best.x-p.x)*Math.abs(s)*0.002;p.vy+=best.ty*s+(best.y-p.y)*Math.abs(s)*0.002;}
                }break;
        }
    }
    function parseMapFieldNotes() {
        var out=Object.create(null);
        var note=(typeof $dataMap!=='undefined'&&$dataMap&&$dataMap.note)||'';
        var re=/<ParticleField:(\d+)([^>]*)>/gi,m;
        while((m=re.exec(note))){
            var cfg={},body=m[2]||'',kv=/(\w+)=([^\s>]+)/g,k;
            while((k=kv.exec(body))){
                var key=k[1],val=k[2];
                if(key==='enabled')cfg.enabled=val.toLowerCase()!=='false';
                else if(key==='tags')cfg.tags=val;
                else if(key==='type'||key==='falloff')cfg[key]=val;
                else cfg[key]=Number(val);
            }
            out[Number(m[1])]=cfg;
        }
        return out;
    }
    function refreshRegionFields() {
        _regionCache=null;
        _regionFieldMerged=null;
        if(typeof $gameMap==='undefined'||!$gameMap||typeof $gameMap.regionId!=='function')return null;
        var mapId=$gameMap.mapId?$gameMap.mapId():0;
        var w=$gameMap.width?$gameMap.width():0,h=$gameMap.height?$gameMap.height():0;
        var tw=$gameMap.tileWidth?$gameMap.tileWidth():48,th=$gameMap.tileHeight?$gameMap.tileHeight():48;
        var sums=Object.create(null);
        for(var y=0;y<h;y++)for(var x=0;x<w;x++){
            var id=$gameMap.regionId(x,y);
            if(!REGION_FIELD_DEFAULTS[id])continue;
            if(!sums[id])sums[id]={count:0,sx:0,sy:0,minX:x,maxX:x,minY:y,maxY:y};
            var a=sums[id];a.count++;a.sx+=x;a.sy+=y;
            a.minX=Math.min(a.minX,x);a.maxX=Math.max(a.maxX,x);a.minY=Math.min(a.minY,y);a.maxY=Math.max(a.maxY,y);
        }
        var centers=Object.create(null);
        for(var rid in sums){var q=sums[rid];centers[rid]={x:(q.sx/q.count+0.5)*tw,y:(q.sy/q.count+0.5)*th,
            width:(q.maxX-q.minX+1)*tw,height:(q.maxY-q.minY+1)*th,count:q.count};}
        _regionCache={mapId:mapId,note:(typeof $dataMap!=='undefined'&&$dataMap)?$dataMap.note:'',centers:centers,notes:parseMapFieldNotes()};
        return _regionCache;
    }
    function regionCache() {
        if(typeof $gameMap==='undefined'||!$gameMap)return null;
        var mapId=$gameMap.mapId?$gameMap.mapId():0;
        var note=(typeof $dataMap!=='undefined'&&$dataMap)?$dataMap.note:'';
        if(!_regionCache||_regionCache.mapId!==mapId||_regionCache.note!==note)refreshRegionFields();
        return _regionCache;
    }
    function setRegionField(id,config) {
        id=Number(id);
        _regionFieldMerged=null;
        if(config==null){delete _regionFieldOverrides[id];return true;}
        _regionFieldOverrides[id]=cloneNested(config);return true;
    }
    // Merged region-field config is cached; rebuilt only when the map
    // note/centers or an override changes. Callers must not mutate it.
    function getRegionFields() {
        var cache=regionCache();
        if(_regionFieldMerged&&_regionFieldMerged._cache===cache)return _regionFieldMerged;
        var out={},cacheRef=cache;
        for(var id in REGION_FIELD_DEFAULTS){
            var cfg={};var src=REGION_FIELD_DEFAULTS[id],k;
            for(k in src)cfg[k]=src[k];
            if(cache&&cache.notes[id])for(k in cache.notes[id])cfg[k]=cache.notes[id][k];
            if(_regionFieldOverrides[id])for(k in _regionFieldOverrides[id])cfg[k]=_regionFieldOverrides[id][k];
            cfg.regionId=Number(id);cfg.center=cache?cache.centers[id]||null:null;
            cfg._tags=normalizeTags(cfg.tags);
            cfg._pseudo={age:0,scale:cfg.scale||0.012,speed:cfg.speed||0.025,path:cfg.path};
            out[id]=cfg;
        }
        if(Object.defineProperty)Object.defineProperty(out,'_cache',{value:cacheRef,enumerable:false});
        else out._cache=cacheRef;
        _regionFieldMerged=out;
        return out;
    }
    function isBattleSceneNow() {
        var scene=SceneManager._scene;
        return !!(scene&&(scene._battleField||(scene._spriteset&&scene._spriteset._battleField)||
            (typeof Scene_Battle==='function'&&scene instanceof Scene_Battle)));
    }
    function applyRegionField(p, dt) {
        if(p.space!=='world'||isBattleSceneNow())return;
        if(typeof $gameMap==='undefined'||!$gameMap||typeof $gameMap.regionId!=='function')return;
        var tw=$gameMap.tileWidth?$gameMap.tileWidth():48,th=$gameMap.tileHeight?$gameMap.tileHeight():48;
        var id=$gameMap.regionId(Math.floor(p.x/tw),Math.floor(p.y/th));
        if(!REGION_FIELD_DEFAULTS[id])return;
        var cfg=getRegionFields()[id];
        if(!cfg||cfg.enabled===false)return;
        if(cfg._tags&&cfg._tags.indexOf(p.tag)<0)return;
        var center=cfg.center||p;
        cfg._pseudo.age=Graphics.frameCount||0;
        applyFieldForce(p,cfg.type,center.x,center.y,cfg.angle||0,cfg.strength * (dt == null ? 1 : dt),1,cfg._pseudo);
    }
    function applyFields(p, dt) {
        if(!p.fieldResponse)return;
        var scale = dt == null ? 1 : dt;
        for(var i=0;i<_fields.length;i++){
            var f=_fields[i];if(!f.enabled)continue;
            var w=fieldWeight(f,p);if(w>0)applyFieldForce(p,f.type,f.x,f.y,f.angle,f.strength * scale,w,f);
        }
        applyRegionField(p, scale);
    }
    function createEmbeddedFields(cfg,ownerEmitter,ownerParticle) {
        if(!cfg||!cfg.fields)return [];
        var list=Object.prototype.toString.call(cfg.fields)==='[object Array]'?cfg.fields:[cfg.fields],out=[];
        for(var i=0;i<list.length;i++){
            var fc=cloneNested(list[i]||{});
            if(fc.x==null)fc.x=ownerParticle?ownerParticle.x:(ownerEmitter?ownerEmitter.x:cfg.x||0);
            if(fc.y==null)fc.y=ownerParticle?ownerParticle.y:(ownerEmitter?ownerEmitter.y:cfg.y||0);
            if(!fc.space)fc.space=cfg.space||(cfg.layer==='overlay'?'screen':'world');
            if(fc.followEmitter!==false&&ownerEmitter&&!fc.follow)fc.follow=ownerEmitter;
            if(fc.followParticle&&ownerParticle&&!fc.follow)fc.follow=ownerParticle;
            if(ownerEmitter)fc.ownerEmitter=ownerEmitter;
            if(ownerParticle&&fc.life==null)fc.ownerParticle=ownerParticle;
            var f=createField(fc);if(f)out.push(f);
        }
        return out;
    }
    function collisionHit(p,info) {
        var c=p.collide;
        _statsCollisions++;
        if (p.audio) playAudioCue(p.audio, p, 'collision');
        p._collideCooldown=Math.max(0,Math.floor(Number(c.cooldown||0)));
        if(c.once)p._collidedOnce=true;
        if(typeof c.onCollide==='function'){p._updating=true;try{c.onCollide(p,info);}finally{p._updating=false;}}
        fireSubEmitterMask(p, SUB_COLLISION);
        var response=String(c.response||'bounce').toLowerCase();
        var rest=clampNumber(c.restitution,0,2,0.45),friction=clampNumber(c.friction,0,1,0.82);
        if(response==='kill'||response==='splash'){releaseParticle(p,true);return false;}
        if(response==='stick'){p.vx=0;p.vy=0;p.ax=0;p.ay=0;}
        else if(response==='slide'){
            if(info.normalX)p.vx=0;if(info.normalY)p.vy=0;
            p.vx*=friction;p.vy*=friction;
        }else{
            if(info.normalX)p.vx=-p.vx*rest;
            if(info.normalY)p.vy=-p.vy*rest;
            if(info.normalY)p.vx*=friction;
            if(info.normalX)p.vy*=friction;
        }
        return p.active;
    }
    function applyCollision(p) {
        var c=p.collide;
        if(!c||c.enabled===false)return true;
        if(p._collideCooldown>0)return true;
        if(c.once&&p._collidedOnce)return true;
        var r=Math.max(0,Number(c.radius||0));
        var groundY=c.groundY!=null?Number(c.groundY):(c.floorY!=null?Number(c.floorY):null);
        if(groundY!=null&&p.y+r>=groundY&&p.vy>=0){p.y=groundY-r;return collisionHit(p,{surface:'ground',x:p.x,y:p.y,normalX:0,normalY:-1});}
        var bounds=c.bounds||null;
        if(!bounds&&c.screenBounds){_screenBounds.width=Graphics.width||960;_screenBounds.height=Graphics.height||540;bounds=_screenBounds;}
        if(bounds){
            if(p.x-r<bounds.x){p.x=bounds.x+r;return collisionHit(p,{surface:'bounds-left',x:p.x,y:p.y,normalX:1,normalY:0});}
            if(p.x+r>bounds.x+bounds.width){p.x=bounds.x+bounds.width-r;return collisionHit(p,{surface:'bounds-right',x:p.x,y:p.y,normalX:-1,normalY:0});}
            if(p.y-r<bounds.y){p.y=bounds.y+r;return collisionHit(p,{surface:'bounds-top',x:p.x,y:p.y,normalX:0,normalY:1});}
            if(p.y+r>bounds.y+bounds.height){p.y=bounds.y+bounds.height-r;return collisionHit(p,{surface:'bounds-bottom',x:p.x,y:p.y,normalX:0,normalY:-1});}
        }
        var rects=c.rects||c.blockers||[];
        for(var i=0;i<rects.length;i++){
            var q=rects[i];if(!q)continue;
            if(p.x+r>q.x&&p.x-r<q.x+q.width&&p.y+r>q.y&&p.y-r<q.y+q.height){
                var left=Math.abs(p.x+r-q.x),right=Math.abs(q.x+q.width-(p.x-r));
                var top=Math.abs(p.y+r-q.y),bottom=Math.abs(q.y+q.height-(p.y-r));
                var m=Math.min(left,right,top,bottom);
                if(m===top){p.y=q.y-r;return collisionHit(p,{surface:'rect-top',x:p.x,y:p.y,normalX:0,normalY:-1,rect:q});}
                if(m===bottom){p.y=q.y+q.height+r;return collisionHit(p,{surface:'rect-bottom',x:p.x,y:p.y,normalX:0,normalY:1,rect:q});}
                if(m===left){p.x=q.x-r;return collisionHit(p,{surface:'rect-left',x:p.x,y:p.y,normalX:1,normalY:0,rect:q});}
                p.x=q.x+q.width+r;return collisionHit(p,{surface:'rect-right',x:p.x,y:p.y,normalX:-1,normalY:0,rect:q});
            }
        }
        if(c.mapTiles&&p.space==='world'&&!isBattleSceneNow()&&typeof $gameMap!=='undefined'&&$gameMap&&$gameMap.isPassable){
            var tw=$gameMap.tileWidth?$gameMap.tileWidth():48,th=$gameMap.tileHeight?$gameMap.tileHeight():48;
            var tx=Math.floor(p.x/tw),ty=Math.floor(p.y/th);
            var solid=!$gameMap.isPassable(tx,ty,2)&&!$gameMap.isPassable(tx,ty,4)&&!$gameMap.isPassable(tx,ty,6)&&!$gameMap.isPassable(tx,ty,8);
            if(solid){
                if(Math.abs(p.vy)>=Math.abs(p.vx)){p.y=p.vy>0?ty*th-r:(ty+1)*th+r;return collisionHit(p,{surface:'map-tile',x:p.x,y:p.y,normalX:0,normalY:p.vy>0?-1:1,tileX:tx,tileY:ty});}
                p.x=p.vx>0?tx*tw-r:(tx+1)*tw+r;return collisionHit(p,{surface:'map-tile',x:p.x,y:p.y,normalX:p.vx>0?-1:1,normalY:0,tileX:tx,tileY:ty});
            }
        }
        return true;
    }
    function depthFactor(p) {
        var span=(p.depthNearY-p.depthFarY)||1;
        return Math.max(0,Math.min(1,(p.y-p.depthFarY)/span));
    }

    function spawnInternal(presetOrConfig, opts, ownerEmitter, internalContext) {
        var base = typeof presetOrConfig === 'string'
            ? _presets[String(presetOrConfig).trim()]
            : presetOrConfig;
        if (typeof presetOrConfig === 'string' && !base) {
            console.warn('[ParticleCore] Unknown preset "' + presetOrConfig + '"; spawn skipped.');
            _statsDropped++;
            return null;
        }
        // Budget gates run on the effective priority/tag/layer read
        // straight from base+opts, in the original order, so a
        // rejected spawn pays no merge/clone/parse and consumes the
        // deterministic accept roll exactly when it did before.
        // Recycling cannot bypass a gate: gates precede acquire, as
        // before, so a spawn at its priority/tag/reserve cap drops
        // even when a same-tag particle could have been recycled.
        var spawnTag = mergedField(base, opts, 'tag') ||
            mergedField(base, opts, 'owner') || null;
        var priority = priorityOfValues(
            mergedField(base, opts, 'priority'), spawnTag);
        // MAJOR-11: every priority is budgeted. Critical gets the
        // largest frame/scene allowance and is exempt only from the
        // quality accept roll (it degrades last, S15); explicit tag
        // budgets and the critical priority cap still bind it.
        var frameCap = priority === 'critical' ? POOL_SIZE : FRAME_CAPS[_qualityLevel];
        if (_spawnedThisFrame >= frameCap) { _statsDropped++; return null; }
        if (_sceneBudget > 0) {
            var sceneCap = priority === 'critical'
                ? Math.max(_sceneBudget, Math.floor(POOL_SIZE * 0.9)) : _sceneBudget;
            if (_activeParticles.length >= sceneCap) { _statsDropped++; return null; }
        }
        if (spawnTag && _tagBudgets[spawnTag] && (_tagCounts[spawnTag] || 0) >= _tagBudgets[spawnTag]) {
            _statsDropped++; return null;
        }
        if (_priorityCounts[priority] >= priorityCap(priority)) {
            _statsDropped++; return null;
        }
        // Pool reserve: ambient/residue/low yield the last 96 slots,
        // normal the last 48, to high/critical (soul, magical, boss).
        if (priority === 'ambient' || priority === 'residue' || priority === 'low') {
            if (_activeParticles.length >= POOL_SIZE - 96) { _statsDropped++; return null; }
        } else if (priority === 'normal') {
            if (_activeParticles.length >= POOL_SIZE - 48) { _statsDropped++; return null; }
        }
        if (priority !== 'critical') {
            var acceptKind = priority === 'ambient' ? 'ambient' : (priority === 'residue' ? 'residue' : priority);
            if (!deterministicAccept(qualityFactor(acceptKind, priority))) { _statsDropped++; return null; }
        }
        var layerName = mergedField(base, opts, 'layer') || 'overlay';
        var container = getLayerContainer(layerName);
        if (!container) { _statsDropped++; return null; }

        if (ownerEmitter && ownerEmitter.maxParticles > 0 &&
            !(internalContext && internalContext.bypassOwnerCap)) {
            if (countEmitterParticles(ownerEmitter) >= ownerEmitter.maxParticles) {
                _statsDropped++;
                return null;
            }
        }

        // Pool exhaustion with no recycle candidate is a definite
        // rejection: fail here instead of merging, then scanning
        // every active particle inside acquireParticle. When a
        // candidate exists acquire still scans and recycles the
        // same first match as before.
        initPool();
        if (_freeParticles.length === 0 &&
                !(ownerEmitter && ownerEmitter._recyclableCount > 0) &&
                !(spawnTag && _tagRecyclableCounts[spawnTag] > 0)) {
            _statsDropped++;
            return null;
        }

        var cfg = mergeConfig(presetOrConfig, opts);
        var p = acquireParticle(ownerEmitter, spawnTag);
        if (!p) { _statsDropped++; return null; }
        var spr = p.sprite;

        resetParticleSprite(p);
        p.image = cfg.image || cfg.texture || chooseVariantImage(cfg);
        var bmp = loadParticleBitmap(p.image);
        if (spr.bitmap !== bmp) spr.bitmap = bmp;
        p.blend = cfg.blend || cfg.blendMode || 'normal';
        var blendMode = normalizeBlendMode(p.blend);
        if (spr.blendMode !== blendMode) spr.blendMode = blendMode;
        var anchorX = cfg.anchorX != null ? Number(cfg.anchorX) : 0.5;
        var anchorY = cfg.anchorY != null ? Number(cfg.anchorY) : 0.5;
        if (spr.anchor.x !== anchorX) spr.anchor.x = anchorX;
        if (spr.anchor.y !== anchorY) spr.anchor.y = anchorY;

        p.emitter = ownerEmitter || null;
        p.tag = spawnTag;
        p.priority = priority;
        p.audio = cfg.audio && typeof cfg.audio === 'object' ? cfg.audio : null;
        p._rng = _currentRng || (ownerEmitter && ownerEmitter._rng) || null;
        p._lastTrailStep = 0;
        p._lastTravelStep = 0;
        p.protected = !!cfg.protected;
        p.opacity = null;
        p.tint = null;
        p.desaturation = Math.max(0, Math.min(1,
            Number(cfg.desaturation) || 0));
        p._desaturationApplied = 0;
        p.colorRamp = resolveColorRamp(cfg);
        p.currentTint = colorAtRamp(p.colorRamp, 0);
        p.depth = internalContext && internalContext.descendant ?
            Math.max(0, Math.min(MAX_DESCENDANT_DEPTH, Math.floor(Number(internalContext.depth) || 0))) : 0;
        p._trailToken = internalContext && internalContext.trailToken ? internalContext.trailToken : null;
        p.trail = cfg.trail && typeof cfg.trail === 'object' ? cfg.trail : null;
        p.trailToken = p.trail ? { alive: 0 } : null;
        p.subEmitters = cfg.subEmitters && Object.prototype.toString.call(cfg.subEmitters) === '[object Array]' ?
            cfg.subEmitters : null;
        // Pristine copy only when recursive trails can re-read it;
        // live entries accumulate _fired/_lastStep flags.
        p._subEmitterConfig = (p.subEmitters && p.trail && p.trail.allowSubEmitters) ?
            cloneNested(cfg.subEmitters) : null;
        buildSubEmitterGroups(p);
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
            finalAngle += (rand01() - 0.5) * Number(cfg.angleSpread);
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
        p.wavePhase = cfg.wavePhase != null ? Number(cfg.wavePhase) : rand01() * Math.PI * 2;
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
            p.frameOffset = Math.floor(rand01() * (p.frameEnd - p.frameStart + 1));
        } else {
            p.frameOffset = clampNumber(cfg.frameOffset, -100000, 100000, 0);
        }
        p.frameIndex = cfg.frameIndex != null ? Number(cfg.frameIndex) : null;
        p.animSpeed = cfg.frameRate != null ? Number(cfg.frameRate) :
            (cfg.animSpeed != null ? Number(cfg.animSpeed) : 0.15);
        if (!isFinite(p.animSpeed)) p.animSpeed = 0.15;
        p.onUpdate   = typeof cfg.onUpdate === 'function' ? cfg.onUpdate : null;
        p.data = cfg.data ? shallowCopyObj(cfg.data) : {};
        p.fieldResponse = cfg.fieldResponse != null ? clampNumber(cfg.fieldResponse,-4,4,1) :
            ((p.protected || p.tag === 'godrays') ? 0 : 1);
        p.collide = cfg.collide && typeof cfg.collide === 'object' ? cfg.collide : null;
        if (p.collide && typeof cfg.collide.onCollide === 'function') p.collide.onCollide = cfg.collide.onCollide;
        p._collideCooldown = 0;
        p._collidedOnce = false;
        p.depthSort = !!(cfg.depthSort || cfg.depthY != null);
        p.depthOffset = Number(cfg.depthOffset || 0);
        p.depthBase = Number(cfg.depthBase || 0);
        p.depthNearY = cfg.depthNearY != null ? Number(cfg.depthNearY) : (Graphics.height || 540);
        p.depthFarY = cfg.depthFarY != null ? Number(cfg.depthFarY) : 0;
        p.depthScale = cfg.depthScale ? cfg.depthScale : null;
        p.depthOpacity = cfg.depthOpacity ? cfg.depthOpacity : null;
        p.shadow = cfg.shadow && typeof cfg.shadow === 'object' && qualityFactor('shadow', priority) > 0 ? cfg.shadow : null;
        p.baseZIndex = cfg.zIndex != null ? Number(cfg.zIndex) : 0;
        // Dormant delayed particles (see header): pool/budget
        // occupancy is identical to a normal spawn; only the
        // per-frame update work is skipped until the wake age.
        // Side-effecting attachments keep full updates.
        p._dormantUntil = (cfg.dormantUntil != null &&
            !p.trail && !p.subEmitters && !p.audio && !p.collide &&
            !cfg.fields)
            ? Math.max(0, Number(cfg.dormantUntil) || 0) : 0;
        p._dormant = p._dormantUntil > 0;
        if (p._dormant) p.opacity = 0;

        p.active = true;
        var spawnVisible = !p._dormant;
        if (spr.visible !== spawnVisible) spr.visible = spawnVisible;
        var spawnOpacity = p._dormant ? 0 :
            Math.max(0, Math.min(255, Math.round(p.startOpacity)));
        if (spr.opacity !== spawnOpacity) spr.opacity = spawnOpacity;
        if (spr.rotation !== p.rotation) spr.rotation = p.rotation;
        if (spr.scale.x !== p.startScaleX) spr.scale.x = p.startScaleX;
        if (spr.scale.y !== p.startScaleY) spr.scale.y = p.startScaleY;
        if (spr.skew) {
            if (spr.skew.x !== p.skewXStart) spr.skew.x = p.skewXStart;
            if (spr.skew.y !== p.skewYStart) spr.skew.y = p.skewYStart;
        }
        if (spr.tint !== p.currentTint) spr.tint = p.currentTint;
        if (p.desaturation) applyParticleDesaturation(p, true);
        if (spr.zIndex !== undefined) {
            var spawnZ = cfg.zIndex != null ? Number(cfg.zIndex) : 0;
            if (spr.zIndex !== spawnZ) spr.zIndex = spawnZ;
        }

        var pos = _posScratch;
        if (p.space === 'world') worldToLayerPixels(p.x, p.y, p.layer, pos);
        else { pos.x = p.x; pos.y = p.y; }
        if (spr.x !== pos.x) spr.x = pos.x;
        if (spr.y !== pos.y) spr.y = pos.y;
        spr.applyFrame(p);
        cacheParticleFrame(p);

        if (container.sortableChildren !== undefined &&
                !container.sortableChildren) {
            container.sortableChildren = true;
        }
        container.addChild(spr);
        if (p.shadow) {
            if (!p.shadowSprite) p.shadowSprite = new Sprite();
            var shadowLayer = p.shadow.layer || (p.layer === 'overlay' ? 'overlay' : 'ground');
            var shadowContainer = getLayerContainer(shadowLayer);
            var shadowBitmap = loadParticleBitmap(p.shadow.image || 'glow');
            if (p.shadowSprite.bitmap !== shadowBitmap) {
                p.shadowSprite.bitmap = shadowBitmap;
            }
            if (p.shadowSprite.anchor.x !== 0.5) {
                p.shadowSprite.anchor.x = 0.5;
            }
            if (p.shadowSprite.anchor.y !== 0.5) {
                p.shadowSprite.anchor.y = 0.5;
            }
            var shadowTint = parseColor(p.shadow.tint);
            var shadowTintValue = shadowTint != null
                ? shadowTint : 0x000000;
            if (p.shadowSprite.tint !== shadowTintValue) {
                p.shadowSprite.tint = shadowTintValue;
            }
            var shadowBlend = normalizeBlendMode(
                p.shadow.blend || 'normal');
            if (p.shadowSprite.blendMode !== shadowBlend) {
                p.shadowSprite.blendMode = shadowBlend;
            }
            if (p.shadowSprite.visible !== spawnVisible) {
                p.shadowSprite.visible = spawnVisible;
            }
            if (shadowContainer) {
                if (shadowContainer.sortableChildren !== undefined &&
                        !shadowContainer.sortableChildren) {
                    shadowContainer.sortableChildren = true;
                }
                shadowContainer.addChild(p.shadowSprite);
            }
        }
        p._activeIndex = _activeParticles.length;
        _activeParticles.push(p);
        p._counted = true;
        _priorityCounts[priority]++;
        if (ownerEmitter) ownerEmitter._particleCount = (ownerEmitter._particleCount || 0) + 1;
        if (p.tag) _tagCounts[p.tag] = (_tagCounts[p.tag] || 0) + 1;
        if (!p.protected) {
            p._recyclableTag = p.tag || null;
            p._recyclableEmitter = ownerEmitter || null;
            if (p._recyclableTag) {
                _tagRecyclableCounts[p._recyclableTag] =
                    (_tagRecyclableCounts[p._recyclableTag] || 0) + 1;
            }
            if (p._recyclableEmitter) {
                p._recyclableEmitter._recyclableCount =
                    (p._recyclableEmitter._recyclableCount || 0) + 1;
            }
        } else {
            p._recyclableTag = null;
            p._recyclableEmitter = null;
        }
        _spawnedThisFrame++;
        if (!ownerEmitter) createEmbeddedFields(cfg, null, p);
        _statsSpawned++;
        if (p.audio) playAudioCue(p.audio, p, 'spawn');

        computeParticleFeatures(p);
        if (typeof cfg.onSpawn === 'function') {
            cfg.onSpawn(p, ownerEmitter || null);
            if (p.active) computeParticleFeatures(p);
        }
        if (p.active) fireSubEmitterMask(p, SUB_BIRTH);

        return p;
    }

    function spawn(presetOrConfig, opts, ownerEmitter, internalContext) {
        var cfgSeed = null;
        if (opts && opts.seed != null) cfgSeed = opts.seed;
        else if (presetOrConfig && typeof presetOrConfig === 'object' && presetOrConfig.seed != null) cfgSeed = presetOrConfig.seed;
        else if (typeof presetOrConfig === 'string') {
            var preset = _presets[String(presetOrConfig).trim()];
            if (preset && preset.seed != null) cfgSeed = preset.seed;
        }
        var rng = (internalContext && internalContext.rng) ||
            (ownerEmitter && ownerEmitter._rng) ||
            (cfgSeed != null ? makeRng(cfgSeed) : _currentRng);
        return withRng(rng, function() {
            return spawnInternal(presetOrConfig, opts, ownerEmitter, internalContext);
        });
    }
    function createEmitterInternal(presetOrConfig, opts) {
        if (typeof presetOrConfig === 'string' &&
            !_presets[String(presetOrConfig).trim()]) {
            console.warn('[ParticleCore] Unknown preset "' + presetOrConfig + '"; emitter skipped.');
            return null;
        }
        var cfg = mergeConfig(presetOrConfig, opts);
        ensureSceneLayers(SceneManager._scene);
        var embeddedFields = cfg.fields ? cloneNested(cfg.fields) : null;
        delete cfg.fields;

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
            ephemeral: true,
            _particleCount: 0,
            _presetName: typeof presetOrConfig === 'string' ? presetOrConfig : null,
            priority: priorityOf(cfg),
            _rng: cfg.seed != null ? makeRng(cfg.seed) : _currentRng
        };
        if (emitter.burstMax < emitter.burstMin) emitter.burstMax = emitter.burstMin;

        syncEmitterPosition(emitter);

        // M23: register before first emission so onSpawn can stop the
        // emitter; initialBurst waits for delay like regular emission.
        emitter._pendingInitialBurst = (cfg.initialBurst && Number(cfg.initialBurst) > 0)
            ? Math.min(MAX_BURST_COUNT, Math.floor(Number(cfg.initialBurst))) : 0;
        _activeEmitters.push(emitter);
        emitter.fields = embeddedFields ? createEmbeddedFields({fields:embeddedFields,space:cfg.space,layer:cfg.layer,x:startX,y:startY}, emitter, null) : [];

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

    function createEmitter(presetOrConfig, opts) {
        var seed = null;
        if (opts && opts.seed != null) seed = opts.seed;
        else if (presetOrConfig && typeof presetOrConfig === 'object' && presetOrConfig.seed != null) seed = presetOrConfig.seed;
        else if (typeof presetOrConfig === 'string') {
            var preset = _presets[String(presetOrConfig).trim()];
            if (preset && preset.seed != null) seed = preset.seed;
        }
        var rng = seed != null ? makeRng(seed) : _currentRng;
        var emitter = withRng(rng, function() { return createEmitterInternal(presetOrConfig, opts); });
        if (emitter && rng) emitter._rng = rng;
        return emitter;
    }
    function computeNextInterval(emitter) {
        if (!emitter.intervalJitter) return emitter.baseInterval;
        var delta = emitter.baseInterval * emitter.intervalJitter;
        return withRng(emitter._rng, function() {
            return Math.max(1, Math.round(emitter.baseInterval + (rand01() * 2 - 1) * delta));
        });
    }

    function syncEmitterPosition(emitter, dt) {
        if (!emitter) return;
        var layerName = emitter.config.layer || 'overlay';
        var followed = resolveFollowTarget(emitter.follow, layerName);
        if (followed) {
            var followedX = followed.x + emitter.followOffsetX;
            var followedY = followed.y + emitter.followOffsetY;
            if (emitter.x !== followedX) emitter.x = followedX;
            if (emitter.y !== followedY) emitter.y = followedY;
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
            if (emitter.x !== bx) emitter.x = bx;
            if (emitter.y !== by) emitter.y = by;
            return;
        }
        if (emitter.vx) emitter.x += emitter.vx * (dt == null ? 1 : dt);
        if (emitter.vy) emitter.y += emitter.vy * (dt == null ? 1 : dt);
    }

    function emitCount(emitter, count) {
        if (!emitter || !emitter.active) return;
        if (emitter.priority && emitter.priority !== 'critical') {
            var kind = emitter.priority === 'ambient' ? 'ambient' :
                (emitter.priority === 'residue' ? 'residue' : emitter.priority);
            var factor = qualityFactor(kind, emitter.priority);
            count = Math.floor(count * factor);
            if (count <= 0 && factor > 0) count = deterministicAccept(factor) ? 1 : 0;
        }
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
        var count = withRng(emitter._rng, function() {
            return randIntRange(emitter.burstMin, emitter.burstMax, 1);
        });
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
        for (var fi = _fields.length - 1; fi >= 0; fi--) {
            if (_fields[fi].ownerEmitter === emitter) {
                _fields[fi] = _fields[_fields.length - 1];
                _fields.length--;
            }
        }
        var idx = _activeEmitters.indexOf(emitter);
        if (idx >= 0) {
            _activeEmitters[idx] = _activeEmitters[_activeEmitters.length - 1];
            _activeEmitters.length--;
        }

        if (killOwnedParticles) {
            for (var i = _activeParticles.length - 1; i >= 0; i--) {
                if (_activeParticles[i] &&
                        _activeParticles[i].emitter === emitter) {
                    releaseParticle(_activeParticles[i], true);
                }
            }
        }
    }

    // force=true also removes protected particles. Laser conductors,
    // caps and core segments are protected against pool recycling, so
    // an explicit stop must force-kill or the skeleton outlives it.
    function killParticlesByTag(tag, force) {
        if (!tag) return 0;
        var killed = 0;
        for (var i = _activeParticles.length - 1; i >= 0; i--) {
            if (_activeParticles[i] && _activeParticles[i].tag === tag &&
                    (force || !_activeParticles[i].protected)) {
                releaseParticle(_activeParticles[i], true);
                killed++;
            }
        }
        return killed;
    }

    // Release one exact particle, protected included. Sequenced
    // presets use this to retire a cancelled conductor without
    // force-killing every particle that shares its tag (N69).
    function killParticle(p) {
        if (!p || !p.active) return false;
        releaseParticle(p, true);
        return true;
    }

    // N75: scene clears also run internally (goto/push/terminate),
    // bypassing the public clearSceneParticles wrapper that preset
    // kill guards intercept. Registered listeners run before any
    // clear so sequenced handles cancel instead of leaking.
    function addClearListener(fn) {
        if (typeof fn !== 'function') return false;
        if (_clearListeners.indexOf(fn) < 0) _clearListeners.push(fn);
        return true;
    }

    function clearAllParticlesAndEmitters() {
        if (!_clearing && _clearListeners.length) {
            _clearing = true;
            var listeners = _clearListeners.slice();
            for (var li = 0; li < listeners.length; li++) {
                try { listeners[li](); } catch (e) {}
            }
            _clearing = false;
        }
        for (var i = _activeParticles.length - 1; i >= 0; i--) {
            releaseParticle(_activeParticles[i], false);
        }
        _activeParticles = [];
        for (var ei = 0; ei < _activeEmitters.length; ei++) {
            if (_activeEmitters[ei]) _activeEmitters[ei].active = false;
        }
        _activeEmitters = [];
        _spawnQueue = [];
        _spawnQueueHead = 0;
        _fields = [];
        _regionCache = null;
        _regionFieldMerged = null;
        _variantState = Object.create(null);
        _variantStateCount = 0;
        _variantStateSeq = 0;
        _tagCounts = Object.create(null);
        _tagRecyclableCounts = Object.create(null);
        _priorityCounts = {critical:0, high:0, normal:0, low:0, ambient:0, residue:0};
        // Remove the layer sprites themselves, not only module
        // references. Retained scenes otherwise accumulate one empty
        // ground/world/overlay triplet per push/pop or clear cycle.
        detachSceneLayers();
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
        restorePendingAmbientEmitters(scene);
        _frame++;
        _spawnedThisFrame = 0;
        if (_paused || isBattleHitStopBlocking(scene)) { updateDebugOverlay(); return; }

        updateFields();
        var frameBattleScene = isBattleSceneNow();
        var frameRegionFields = !frameBattleScene &&
            typeof $gameMap !== 'undefined' && $gameMap &&
            typeof $gameMap.regionId === 'function';
        for (var eIdx = _activeEmitters.length - 1; eIdx >= 0; eIdx--) {
            var em = _activeEmitters[eIdx];
            if (!em || !em.active) {
                _activeEmitters[eIdx] = _activeEmitters[_activeEmitters.length - 1];
                _activeEmitters.length--;
                continue;
            }
            var emitterDt = getTimeScale(em.config && em.config.tag);
            if (emitterDt <= 0) continue;
            em.age += emitterDt;
            syncEmitterPosition(em, emitterDt);

            if (em.age > em.delay) {
                if (em._pendingInitialBurst > 0) {
                    emitCount(em, em._pendingInitialBurst);
                    em._pendingInitialBurst = 0;
                    em.timer = computeNextInterval(em);
                }
                em.timer -= emitterDt;
                if (em.timer <= 0) {
                    emitNow(em);
                    em.timer = computeNextInterval(em);
                }
            }

            if (_activeEmitters[eIdx] !== em) continue;
            if (em.duration >= 0 && em.age >= em.duration) {
                em.active = false;
                _activeEmitters[eIdx] = _activeEmitters[_activeEmitters.length - 1];
                _activeEmitters.length--;
            }
        }

        for (var i = _activeParticles.length - 1; i >= 0; i--) {
            // An onUpdate (including the N68 death catch-up) may
            // reentrantly kill a whole tag, swap-removing many
            // particles and shrinking the list below i. Never
            // swap-remove at a stale index: that writes past the
            // end and leaves holes in _activeParticles.
            if (i >= _activeParticles.length) continue;
            var p = _activeParticles[i];
            if (!p || !p.active) {
                var lastP = _activeParticles[_activeParticles.length - 1];
                _activeParticles[i] = lastP;
                if (lastP) lastP._activeIndex = i;
                _activeParticles.length--;
                continue;
            }

            var dt = _tagTimeScaleCount === 0
                ? _globalTimeScale : getTimeScale(p.tag);
            if (dt <= 0) continue;
            p.age += dt;
            if (p.age >= p.maxLife) {
                // N68: conductor catch-up. An extreme timeScale jump
                // can carry age past maxLife in one frame; protected
                // sequenced-preset conductors get one final onUpdate
                // at their end age so midpoint/completion/restore
                // beats fire instead of being skipped with the
                // release. The callback may kill this particle (or
                // its whole tag) reentrantly; honor that release.
                if (p.protected && p.onUpdate) {
                    p._updating = true;
                    try { p.onUpdate(p, 1); } finally { p._updating = false; }
                    if (!p.active) continue;
                }
                // Natural death only. Capture/fire before pool release so
                // descendants retain position, velocity, color, layer, tag.
                fireSubEmitterMask(p, SUB_LIFE | SUB_DEATH);
                if (p.audio) {
                    playAudioCue(p.audio, p, String(p.tag || '').indexOf('residue') >= 0 ? 'residue' : 'expire');
                }
                releaseParticle(p, true);
                continue;
            }

            if (p._dormant) {
                // Delayed invisible particle: age (and the death
                // check above) already advanced exactly as a full
                // update; everything else is skipped until wake.
                // The epsilon only guards float thresholds (holy
                // wings detach*timeScale): waking a hair early is
                // safe because onUpdate still gates visibility,
                // waking late would drop the first visible frame.
                if (p.age < p._dormantUntil - 0.000001) continue;
                p._dormant = false;
                p.opacity = null;
                if (p.sprite && !p.sprite.visible) {
                    p.sprite.visible = true;
                }
            }

            // Callbacks may have mutated feature fields last
            // frame; refresh the mask only for those particles.
            if (p.onUpdate || (p.collide &&
                    typeof p.collide.onCollide === 'function')) {
                computeParticleFeatures(p);
            }
            var features = p._features;
            var rawT = p.age / p.maxLife;
            if (rawT < 0) rawT = 0;
            else if (rawT > 1) rawT = 1;
            var t = rawT;
            if (p._easingCode === 1) t = rawT * rawT;
            else if (p._easingCode === 2) {
                t = 1 - (1 - rawT) * (1 - rawT);
            } else if (p._easingCode === 3) {
                t = rawT < 0.5 ? 2 * rawT * rawT
                    : 1 - Math.pow(-2 * rawT + 2, 2) / 2;
            }

            if (features & F_ORBIT) {
                p.orbitAngle += p.orbitSpeed * dt;
                p.orbitRadius = Math.max(0, p.orbitRadius + p.orbitRadiusRate * dt);
                p.x = p.orbitCx + Math.cos(p.orbitAngle) * p.orbitRadius;
                p.y = p.orbitCy + Math.sin(p.orbitAngle) * p.orbitRadius;
            } else {
                if (features & F_SWIRL) {
                    var spd = Math.sqrt(p.vx * p.vx + p.vy * p.vy);
                    if (spd > 0.0001) {
                        p.vx += (-p.vy / spd) * p.swirl * dt;
                        p.vy += (p.vx / spd) * p.swirl * dt;
                    }
                }
                if ((features & F_FIELDS) &&
                        (_fields.length > 0 || frameRegionFields)) {
                    applyFields(p, dt);
                }
                if (p.damping === 1) {
                    if (p.ax) p.vx += p.ax * dt;
                    if (p.ay) p.vy += p.ay * dt;
                } else {
                    var damp = dt === 1
                        ? Math.max(0, p.damping)
                        : Math.pow(Math.max(0, p.damping), dt);
                    p.vx = (p.vx + p.ax * dt) * damp;
                    p.vy = (p.vy + p.ay * dt) * damp;
                }
                if (p.vx) p.x += p.vx * dt;
                if (p.vy) p.y += p.vy * dt;
                if (p._collideCooldown > 0) p._collideCooldown = Math.max(0, p._collideCooldown - dt);
                if ((features & F_COLLIDE) && !applyCollision(p)) {
                    continue;
                }
            }

            var drawX = p.x;
            var drawY = p.y;
            if (features & F_WAVE) {
                var waveOffset = Math.sin(p.age * p.waveFreq + p.wavePhase) * p.waveAmp;
                drawX += p.perpX * waveOffset;
                drawY += p.perpY * waveOffset;
            }

            if ((features & F_FACE_VELOCITY) &&
                    !(features & F_ORBIT) &&
                    (Math.abs(p.vx) > 0.0001 || Math.abs(p.vy) > 0.0001)) {
                p.rotation = Math.atan2(p.vy, p.vx);
            } else if (p.vRot) {
                p.rotation += p.vRot * dt;
            }

            if (features & F_ON_UPDATE) {
                p._updating = true;
                try { p.onUpdate(p, t); } finally { p._updating = false; }
                if (!p.active) continue;
                features = computeParticleFeatures(p);
                // N20: onUpdate is authoritative for position
                // (laser segments, tracked endpoints, cast
                // runes). Recompute the draw point after it runs;
                // previously the sprite rendered the pre-update
                // position, one frame behind, which stacked
                // freshly spawned segments on the origin.
                if (isFinite(p.x) && isFinite(p.y)) {
                    drawX = p.x;
                    drawY = p.y;
                    if (features & F_WAVE) {
                        var waveOffset2 = Math.sin(p.age * p.waveFreq + p.wavePhase) * p.waveAmp;
                        drawX += p.perpX * waveOffset2;
                        drawY += p.perpY * waveOffset2;
                    }
                }
            }
            if (p.desaturation !== p._desaturationApplied) {
                applyParticleDesaturation(p, false);
            }

            var spr = p.sprite;
            var pos = _posScratch;
            if (p.space === 'world' &&
                    !(frameBattleScene &&
                        (p.layer === 'ground' || p.layer === 'world'))) {
                worldToLayerPixels(drawX, drawY, p.layer, pos);
            } else { pos.x = drawX; pos.y = drawY; }

            var sx, sy;
            if (features & F_SCALE_DYNAMIC) {
                sx = p.startScaleX + (p.endScaleX - p.startScaleX) * t;
                sy = p.startScaleY + (p.endScaleY - p.startScaleY) * t;
            } else {
                sx = p.startScaleX;
                sy = p.startScaleY;
            }
            var dFactor = 0;
            if (features & (F_DEPTH_SCALE | F_DEPTH_OPACITY)) {
                dFactor = depthFactor(p);
            }
            if (features & F_DEPTH_SCALE) {
                var dScale = Number(p.depthScale[0]) + (Number(p.depthScale[1]) - Number(p.depthScale[0])) * dFactor;
                sx *= dScale; sy *= dScale;
            }
            if (p.scalePulseAmp !== 0) {
                var sPulse = 1 + Math.sin(p.age * p.scalePulseFreq) * p.scalePulseAmp;
                sx *= sPulse;
                sy *= sPulse;
            }

            var op;
            if (features & F_OPACITY_DYNAMIC) {
                op = p.startOpacity + (p.endOpacity - p.startOpacity) * t;
                if (p.opacityPulseAmp !== 0) {
                    op += Math.sin(p.age * p.opacityPulseFreq) * p.opacityPulseAmp;
                }
                // M19: onUpdate may set p.opacity as an explicit
                // override (god rays / foliage bell curves).
                if (p.opacity != null) op = p.opacity;
                if (features & F_DEPTH_OPACITY) {
                    op *= Number(p.depthOpacity[0]) + (Number(p.depthOpacity[1]) - Number(p.depthOpacity[0])) * dFactor;
                }
            } else {
                op = p.startOpacity;
            }
            if (spr.zIndex !== undefined) {
                var desiredZ = (features & F_DEPTH_SORT)
                    ? p.depthBase + p.baseZIndex +
                        (p.y + p.depthOffset) * 0.001
                    : p.baseZIndex;
                if (spr.zIndex !== desiredZ) spr.zIndex = desiredZ;
            }
            if (features & F_SHADOW) {
                var sh = p.shadow;
                var shadowPos = _shadowScratch;
                var shadowLayer = sh.layer || 'ground';
                var shadowWorldX = p.x + Number(sh.offsetX || 0);
                var shadowWorldY = p.y +
                    Number(sh.offsetY != null ? sh.offsetY : 18);
                if (p.space === 'world' &&
                        !(frameBattleScene &&
                            (shadowLayer === 'ground' ||
                                shadowLayer === 'world'))) {
                    worldToLayerPixels(shadowWorldX, shadowWorldY,
                        shadowLayer, shadowPos);
                } else {
                    shadowPos.x = shadowWorldX;
                    shadowPos.y = shadowWorldY;
                }
                var shadowSprite = p.shadowSprite;
                if (shadowSprite.x !== shadowPos.x) {
                    shadowSprite.x = shadowPos.x;
                }
                if (shadowSprite.y !== shadowPos.y) {
                    shadowSprite.y = shadowPos.y;
                }
                var shadowScaleX = Math.abs(sx) *
                    Number(sh.scaleX != null ? sh.scaleX : 1);
                var shadowScaleY = Math.abs(sy) *
                    Number(sh.scaleY != null ? sh.scaleY : 0.35);
                if (shadowSprite.scale.x !== shadowScaleX) {
                    shadowSprite.scale.x = shadowScaleX;
                }
                if (shadowSprite.scale.y !== shadowScaleY) {
                    shadowSprite.scale.y = shadowScaleY;
                }
                var shadowOpacity = Math.max(0, Math.min(255,
                    Math.round((sh.opacity != null
                        ? Number(sh.opacity) : 90) *
                        (spr.opacity / 255))));
                if (shadowSprite.opacity !== shadowOpacity) {
                    shadowSprite.opacity = shadowOpacity;
                }
                if (shadowSprite.zIndex !== undefined) {
                    var shadowZ = spr.zIndex - 0.0005;
                    if (shadowSprite.zIndex !== shadowZ) {
                        shadowSprite.zIndex = shadowZ;
                    }
                }
                if (!shadowSprite.visible) shadowSprite.visible = true;
            }

            if (features & F_COLOR_DYNAMIC) {
                var tintOverride = p.tint != null
                    ? parseColor(p.tint) : null;
                p.currentTint = tintOverride != null ? tintOverride :
                    colorAtRamp(p.colorRamp || resolveColorRamp({}), rawT);
            }

            if (spr.x !== pos.x) spr.x = pos.x;
            if (spr.y !== pos.y) spr.y = pos.y;
            if (spr.rotation !== p.rotation) spr.rotation = p.rotation;
            if (spr.scale.x !== sx) spr.scale.x = sx;
            if (spr.scale.y !== sy) spr.scale.y = sy;
            var spriteOpacity = op < 0 ? 0
                : (op > 255 ? 255 : Math.round(op));
            if (spr.opacity !== spriteOpacity) {
                spr.opacity = spriteOpacity;
            }
            if (spr.tint !== p.currentTint) spr.tint = p.currentTint;
            if (spr.skew) {
                var skewX = (features & F_SKEW_DYNAMIC)
                    ? p.skewXStart + (p.skewXEnd - p.skewXStart) * t
                    : p.skewXStart;
                var skewY = (features & F_SKEW_DYNAMIC)
                    ? p.skewYStart + (p.skewYEnd - p.skewYStart) * t
                    : p.skewYStart;
                if (spr.skew.x !== skewX) spr.skew.x = skewX;
                if (spr.skew.y !== skewY) spr.skew.y = skewY;
            }
            applyParticleFrame(p);

            if (features & F_TRAIL) {
                var trailFactor = qualityFactor('trail', p.priority);
                if (trailFactor > 0) {
                    var trailInterval = Math.max(1, Math.floor(clampNumber(p.trail.interval, 1, 36000, 2) /
                        Math.max(0.05, trailFactor)));
                    var trailStep = Math.floor(p.age / trailInterval);
                    if (trailStep > p._lastTrailStep) {
                        p._lastTrailStep = trailStep;
                        queueTrailGhost(p);
                    }
                }
            }
            if (features & F_AUDIO_TRAVEL) {
                var travelInterval = Math.max(1, Number(p.audio.travelInterval || 30));
                var travelStep = Math.floor(p.age / travelInterval);
                if (travelStep > p._lastTravelStep) {
                    p._lastTravelStep = travelStep;
                    playAudioCue(p.audio, p, 'travel');
                }
            }
            if (features & (F_SUB_INTERVAL | F_SUB_LIFE)) {
                fireSubEmitterMask(p, SUB_INTERVAL | SUB_LIFE);
            }
        }

        processSpawnQueue();
        updateDebugOverlay();
    }

    // ================================================================
    // MAJOR-24 / M17 / M24: generic ambient emitter persistence.
    // Continuous (duration<0) ambient/low/normal emitters created
    // directly through ParticleCore / ParticlePresets.start are
    // captured into a versioned, bounded save envelope and across
    // scene push/pop, then recreated on return to the captured
    // scene (map after load) with a deterministic re-seed (stored
    // seed, or hash of tag+map+index). Remaining delay/duration and
    // emitter position/velocity/travel are preserved; particle age
    // phase is not. Systems with their own snapshot (ParticleMap,
    // ParticleEffects, ParticleAtmosphere, decals, battle, beams,
    // god rays, swarm, mist, menu glyph glow) are excluded by tag
    // to avoid double restore/orphans. cfg.persistAmbient:true
    // forces capture of a finite/high emitter; false opts out.
    // Transient single spawns are never persisted. Unknown preset
    // identities, malformed entries, and over-version envelopes
    // fail closed with a warning (C9); legacy raw-list saves read.
    // A27: owner=this module; cleanup=scene clear/terminate/load;
    // caps=32 emitters, 16 stack entries, bounded config nodes.
    // ================================================================
    var AMBIENT_SAVE_VERSION = 1;
    var MAX_AMBIENT_EMITTERS = 32;
    var MAX_AMBIENT_STACK = 16;
    var MAX_AMBIENT_CONFIG_NODES = 512;

    function isPlainSaveObject(value) {
        if (!value || typeof value !== 'object') return false;
        if (Object.prototype.toString.call(value) === '[object Array]') {
            return false;
        }
        var proto = Object.getPrototypeOf ? Object.getPrototypeOf(value) : null;
        // Realm-tolerant plain check: a plain object's prototype is
        // some realm's Object.prototype (itself proto-less); class
        // instances sit one level deeper.
        return proto === null ||
            (proto && Object.getPrototypeOf(proto) === null);
    }
    function sanitizeForSave(value, depth, budget) {
        if (value == null || depth > 6 || budget.nodes <= 0) return null;
        budget.nodes--;
        var t = typeof value;
        if (t === 'number') return isFinite(value) ? value : null;
        if (t === 'string') return value.length <= 256 ? value : null;
        if (t === 'boolean') return value;
        if (t !== 'object') return null;
        var isArray = Object.prototype.toString.call(value) === '[object Array]';
        if (!isArray && !isPlainSaveObject(value)) return null;
        var out = isArray ? [] : {};
        var count = 0;
        if (isArray) {
            var limit = Math.min(value.length, 64);
            for (var i = 0; i < limit; i++) {
                out.push(sanitizeForSave(value[i], depth + 1, budget));
            }
        } else {
            for (var k in value) {
                if (!Object.prototype.hasOwnProperty.call(value, k)) continue;
                if (count >= 96) break;
                if (k === '__proto__' || k === 'constructor' ||
                        k === 'prototype' || k === 'onUpdate' ||
                        k === 'onSpawn' || k === 'onCollide' ||
                        k === 'ownerEmitter' || k === 'ownerParticle') {
                    continue;
                }
                if (k === 'follow') {
                    var follow = sanitizeFollowForSave(value[k]);
                    if (follow != null) { out[k] = follow; count++; }
                    continue;
                }
                var clean = sanitizeForSave(value[k], depth + 1, budget);
                if (clean != null) { out[k] = clean; count++; }
            }
        }
        return out;
    }
    function sanitizeFollowForSave(follow) {
        if (follow === 'player' || follow === 'camera') return follow;
        if (!follow || typeof follow !== 'object') return null;
        var eventId = null;
        if (typeof follow.eventId === 'function') {
            try { eventId = follow.eventId(); } catch (e) { eventId = null; }
        } else if (follow._eventId != null) {
            eventId = follow._eventId;
        } else if (follow.eventId != null &&
                typeof follow.eventId === 'number') {
            eventId = follow.eventId;
        }
        if (eventId != null && isFinite(Number(eventId)) &&
                Number(eventId) > 0) {
            return {eventId: Math.floor(Number(eventId))};
        }
        if (isFinite(Number(follow.x)) && isFinite(Number(follow.y)) &&
                follow.x != null && follow.y != null) {
            return {x: Number(follow.x), y: Number(follow.y)};
        }
        return null;
    }
    function ambientEmitterOwnedElsewhere(tag) {
        if (!tag) return false;
        return tag.indexOf('particlemap:') === 0 ||
            tag.indexOf('particlebattle:') === 0 ||
            tag.indexOf('battleback:') === 0 ||
            tag.indexOf('battleendscreen:') === 0 ||
            tag.indexOf('pixie_glyph_glow') === 0 ||
            tag === 'godrays' || tag === 'swarm' || tag === 'mist' ||
            tag === 'ripple' || tag === 'beam' || tag === 'spotlight' ||
            tag === 'foliage' ||
            tag.indexOf('particlepreset:magical_cast') === 0 ||
            tag.indexOf('particlepreset:soul_departure') === 0 ||
            tag.indexOf('soul_departure:') === 0;
    }
    function currentMapIdSafe() {
        return (typeof $gameMap !== 'undefined' && $gameMap && $gameMap.mapId)
            ? $gameMap.mapId() : null;
    }
    function isMapSceneSafe(scene) {
        return !!scene && ((typeof Scene_Map === 'function' &&
            scene instanceof Scene_Map) ||
            !!(scene._spriteset && scene._spriteset._tilemap));
    }
    function captureAmbientEmitters() {
        var list = [];
        if (isBattleSceneNow()) return list;
        var mapId = currentMapIdSafe();
        for (var i = 0; i < _activeEmitters.length &&
                list.length < MAX_AMBIENT_EMITTERS; i++) {
            var em = _activeEmitters[i];
            if (!em || !em.active || !em.config) continue;
            var cfg = em.config;
            if (cfg.persistAmbient === false) continue;
            var tag = cfg.tag || cfg.owner || null;
            if (tag != null && typeof tag !== 'string') tag = String(tag);
            if (ambientEmitterOwnedElsewhere(tag)) continue;
            var continuous = em.duration < 0;
            var eligible = cfg.persistAmbient === true ||
                (continuous && em.priority !== 'critical' &&
                    em.priority !== 'high');
            if (!eligible) continue;
            var remaining = continuous ? -1 :
                Math.max(0, em.duration - em.age);
            if (!continuous && remaining <= 0) continue;
            var clean = sanitizeForSave(cfg, 0,
                {nodes: MAX_AMBIENT_CONFIG_NODES}) || {};
            clean.x = em.x;
            clean.y = em.y;
            clean.emitterVx = em.vx || 0;
            clean.emitterVy = em.vy || 0;
            clean.duration = remaining;
            clean.delay = Math.max(0, em.delay - em.age);
            if (em._hasTravel) {
                var travelLeft = Math.max(0,
                    em._travelDuration - Math.max(0, em.age - em.delay));
                if (travelLeft > 0) {
                    clean.targetX = em._targetX;
                    clean.targetY = em._targetY;
                    clean.travelDuration = travelLeft;
                    clean.travelArc = em._travelArc || 0;
                } else {
                    delete clean.targetX;
                    delete clean.targetY;
                    delete clean.travelDuration;
                    delete clean.travelArc;
                }
            }
            if (em.fields && em.fields.length > 0) {
                var fields = [];
                var fieldLimit = Math.min(em.fields.length, 8);
                for (var f = 0; f < fieldLimit; f++) {
                    var fc = sanitizeForSave(em.fields[f], 0,
                        {nodes: 128});
                    if (fc) { delete fc.follow; fields.push(fc); }
                }
                if (fields.length > 0) clean.fields = fields;
            }
            if (clean.seed == null) {
                clean.seed = hashSeed(String(tag || em._presetName || 'ambient') +
                    '|' + mapId + '|' + list.length);
            }
            list.push({config: clean, preset: em._presetName || null,
                tag: tag, mapId: mapId});
        }
        return list;
    }
    function normalizeAmbientEntries(raw) {
        var entries = null;
        if (Object.prototype.toString.call(raw) === '[object Array]') {
            entries = raw; // legacy pre-envelope save
        } else if (isPlainSaveObject(raw)) {
            if (raw.version !== AMBIENT_SAVE_VERSION) {
                if (raw.version != null) {
                    console.warn('[ParticleCore] Unsupported ambient ' +
                        'emitter save version "' + raw.version +
                        '"; restore skipped.');
                }
                return null;
            }
            entries = raw.emitters;
        }
        if (!entries ||
                Object.prototype.toString.call(entries) !== '[object Array]') {
            return null;
        }
        var out = [];
        var limit = Math.min(entries.length, MAX_AMBIENT_EMITTERS);
        for (var i = 0; i < limit; i++) {
            var entry = entries[i];
            if (!isPlainSaveObject(entry) ||
                    !isPlainSaveObject(entry.config)) {
                console.warn('[ParticleCore] Malformed ambient ' +
                    'emitter save entry; entry skipped.');
                continue;
            }
            var cfg = sanitizeForSave(entry.config, 0,
                {nodes: MAX_AMBIENT_CONFIG_NODES});
            if (!cfg || cfg.persistAmbient === false) continue;
            var preset = typeof entry.preset === 'string' &&
                entry.preset.length <= 128 ? entry.preset : null;
            var tag = typeof entry.tag === 'string' &&
                entry.tag.length <= 128 ? entry.tag :
                (typeof cfg.tag === 'string' ? cfg.tag : null);
            if (ambientEmitterOwnedElsewhere(tag)) continue;
            if (preset && !hasPreset(preset)) {
                console.warn('[ParticleCore] Unknown ambient preset "' +
                    preset + '"; restore skipped.');
                continue;
            }
            var mapId = entry.mapId != null &&
                isFinite(Number(entry.mapId)) ?
                Math.floor(Number(entry.mapId)) : null;
            out.push({config: cfg, preset: preset, tag: tag,
                mapId: mapId});
        }
        return out;
    }
    function restorePendingAmbientEmitters(scene) {
        if (!_pendingAmbientEmitters ||
                !_pendingAmbientEmitters.entries ||
                _pendingAmbientEmitters.entries.length === 0) {
            _pendingAmbientEmitters = null;
            return;
        }
        if (!scene || isBattleSceneNow()) return;
        var targetClass = _pendingAmbientEmitters.sceneClass;
        if (targetClass) {
            if (scene.constructor !== targetClass) return;
        } else if (!isMapSceneSafe(scene)) {
            return;
        }
        var pending = _pendingAmbientEmitters.entries;
        _pendingAmbientEmitters = null;
        var mapId = currentMapIdSafe();
        // An autorun/map system may already have restarted the same
        // tagged emitter before this first update; restore only the
        // captured surplus per tag instead of duplicating it.
        var existingByTag = Object.create(null);
        for (var e = 0; e < _activeEmitters.length; e++) {
            var active = _activeEmitters[e];
            var activeTag = active && active.config ?
                active.config.tag : null;
            if (active && active.active && activeTag) {
                existingByTag[activeTag] =
                    (existingByTag[activeTag] || 0) + 1;
            }
        }
        for (var i = 0; i < pending.length; i++) {
            var entry = pending[i];
            if (entry.mapId != null && mapId != null &&
                    entry.mapId !== mapId && isMapSceneSafe(scene)) {
                continue;
            }
            if (entry.tag && existingByTag[entry.tag] > 0) {
                existingByTag[entry.tag]--;
                continue;
            }
            var cfg = entry.config;
            if (cfg.follow && typeof cfg.follow === 'object' &&
                    cfg.follow.eventId != null) {
                var ev = (typeof $gameMap !== 'undefined' && $gameMap &&
                    $gameMap.event) ? $gameMap.event(cfg.follow.eventId) :
                    null;
                if (!ev) {
                    console.warn('[ParticleCore] Ambient emitter ' +
                        'follow event ' + cfg.follow.eventId +
                        ' not on map; restore skipped.');
                    continue;
                }
                cfg.follow = ev;
            }
            if (cfg.seed == null) {
                cfg.seed = hashSeed(String(entry.tag || entry.preset || 'ambient') +
                    '|' + mapId + '|' + i);
            }
            createEmitter(cfg, {x: cfg.x, y: cfg.y,
                tag: entry.tag || cfg.tag});
        }
    }
    if (typeof DataManager !== 'undefined' && DataManager.makeSaveContents) {
        var _PC_makeSaveContents = DataManager.makeSaveContents;
        DataManager.makeSaveContents = function() {
            var contents = _PC_makeSaveContents.call(this);
            var list;
            if (!isMapSceneSafe(SceneManager._scene) &&
                    _ambientEmitterStack.length > 0) {
                // Saving from a pushed menu: the map snapshot under
                // the menu is the ambient state to resume, not any
                // menu-local emitters.
                list = _ambientEmitterStack[
                    _ambientEmitterStack.length - 1].data;
            } else {
                list = captureAmbientEmitters();
                if (list.length === 0 &&
                        _ambientEmitterStack.length > 0) {
                    list = _ambientEmitterStack[
                        _ambientEmitterStack.length - 1].data;
                }
            }
            contents.particleCoreAmbientEmitters = {
                version: AMBIENT_SAVE_VERSION,
                emitters: list
            };
            return contents;
        };
        var _PC_extractSaveContents = DataManager.extractSaveContents;
        DataManager.extractSaveContents = function(contents) {
            _PC_extractSaveContents.call(this, contents);
            _ambientEmitterStack = [];
            clearAllParticlesAndEmitters();
            var entries = normalizeAmbientEntries(contents ?
                contents.particleCoreAmbientEmitters : null);
            _pendingAmbientEmitters = entries && entries.length > 0 ?
                {entries: entries, sceneClass: null} : null;
        };
    }

    // ================================================================
    // Scene Lifecycle Hooks (Ephemeral Cleanup on Scene / Map Change)
    // ================================================================
    var _SceneManager_goto = SceneManager.goto;
    SceneManager.goto = function(sceneClass) {
        // SceneManager.push internally calls goto; that nested goto
        // must not consume/clear the just-captured stack entry.
        var top = _ambientEmitterInPush ? null
            : _ambientEmitterStack[_ambientEmitterStack.length - 1];
        if (top && top.sceneClass === sceneClass && top.mapId === currentMapIdSafe()) {
            _pendingAmbientEmitters = {entries: top.data,
                sceneClass: top.sceneClass};
            _ambientEmitterStack.pop();
        } else if (top) {
            _ambientEmitterStack = [];
            _pendingAmbientEmitters = null;
        } else if (!_ambientEmitterInPush && sceneClass &&
                ((typeof Scene_Title === 'function' &&
                    sceneClass === Scene_Title) ||
                 (typeof Scene_Boot === 'function' &&
                    sceneClass === Scene_Boot) ||
                 (typeof Scene_Gameover === 'function' &&
                    sceneClass === Scene_Gameover))) {
            // Load-to-map keeps its pending restore; abandoning to
            // title/boot/gameover drops it instead of resurrecting
            // ambient state in a later unrelated game.
            _pendingAmbientEmitters = null;
        }
        clearAllParticlesAndEmitters();
        _SceneManager_goto.call(this, sceneClass);
    };

    var _SceneManager_push = SceneManager.push;
    SceneManager.push = function(sceneClass) {
        _ambientEmitterStack.push({
            sceneClass: SceneManager._scene ? SceneManager._scene.constructor : null,
            mapId: currentMapIdSafe(),
            data: captureAmbientEmitters()
        });
        while (_ambientEmitterStack.length > MAX_AMBIENT_STACK) {
            _ambientEmitterStack.shift();
        }
        clearAllParticlesAndEmitters();
        _ambientEmitterInPush = true;
        _SceneManager_push.call(this, sceneClass);
        _ambientEmitterInPush = false;
    };

    var _Scene_Base_update = Scene_Base.prototype.update;
    Scene_Base.prototype.update = function() {
        _Scene_Base_update.call(this);
        if (SceneManager._scene === this) {
            var stamp = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
            updateParticlesAndEmitters();
            var endStamp = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
            updatePerformance(stamp, Math.max(0, endStamp - stamp));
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
        killParticle:         killParticle,
        addClearListener:     addClearListener,
        getLayerContainer:    getLayerContainer,
        worldToLayerPixels:   worldToLayerPixels,
        loadBitmap:           loadParticleBitmap,
        preloadImages:        preloadImages,
        createField:          createField,
        removeField:          removeField,
        setFieldPos:          setFieldPos,
        setFieldStrength:     setFieldStrength,
        clearFields:          clearFields,
        getFields:            getFields,
        setRegionField:       setRegionField,
        getRegionFields:      getRegionFields,
        refreshRegionFields:  refreshRegionFields,
        setTimeScale:         setTimeScale,
        getTimeScale:         getTimeScale,
        pauseParticles:       pauseParticles,
        resumeParticles:      resumeParticles,
        isPaused:             isPaused,
        setQuality:           setQuality,
        getPerformance:       getPerformance,
        setTagBudget:         setTagBudget,
        setSceneBudget:       setSceneBudget,
        setAmbientBudget:     setAmbientBudget,
        getTagCount:          getTagCount,
        captureAmbientEmitters: captureAmbientEmitters,
        validateConfig:       validateConfig,
        validatePreset:       validatePreset,
        setDebugOverlay:      setDebugOverlay,
        getDebugStats:        getDebugStats,
        registerTextureNames: registerTextureNames,
        registerAudioNames:   registerAudioNames,
        playAudioCue:         playAudioCue,
        makeRng:              makeRng,
        getStats:             getStats
    };
})();