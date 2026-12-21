/*:
 * @plugindesc v2.4.0 General particle presets: weather, ambience, residue, fields, collision, depth, seeds and opt-in audio.
 * @help
 * ParticlePresets registers reusable ParticleCore presets and provides
 * start/stop handles for continuous effects.
 *
 * API:
 *   ParticlePresets.list()
 *   ParticlePresets.spawn(name,x,y,opts)  One burst / configured emitter.
 *   ParticlePresets.start(name,x,y,opts)  Continuous handle {emitters,fields,tag,stop()}.
 *   ParticlePresets.stop(handleOrTag)
 *   ParticlePresets.registerAll()
 * opts may include seed, priority, tag, density-independent overrides and
 * audio:{spawn,travel,collision,impact,residue,expire,...}. Selected
 * presets carry opt-in audio defaults; pass audio:false to silence a call.
 * Rain and snow are screen weather: they always anchor at the top edge,
 * regardless of the supplied x/y, unless opts.screenAnchor is false.
 * magical_cast is a sequenced cast rune (rune_flip full 8 frames, then
 * rune_a at 50% size spinning CCW with ramping speed to a sudden stop
 * timed to the end of the 112f casting row, then grow/brighten/fade;
 * Magic1 SE + soft Flash1 stop tick) rendered behind character sprites
 * with a counter-rotating diamond tick ring, inner glow and a stop
 * shockwave, plus tiny tinted motes dispersing outward above the
 * character layer (MP spent; motion varies by opts.element). BattleEngine
 * plays it automatically for $magical skills, tinted by element tag. Target a battler with
 * opts.battler, a map character with opts.character, or a sprite directly
 * with opts.sprite; on maps it defaults behind the player sprite, in
 * battle behind battler sprites via the ground layer. opts.scale is a
 * size multiplier, opts.tint the rune color, audio:false silences it.
 *
 * Presets: rain, snow, waterfall_mist, torch, chimney_smoke, pollen,
 * fireflies, dust_shaft, magic_ambience, magical_cast, leaf_drift, ember_rise,
 * frost_mist, poison_bubbles, holy_motes, shadow_smoke, heal_sparkle,
 * buff_rise, debuff_sink, ground_splash, impact_sparks, residue_fire,
 * residue_water, residue_earth, residue_air, residue_holy,
 * residue_shadow, residue_poison, residue_heal, residue_physical,
 * soul_departure.
 * soul_departure is a sequenced soul-release burst for defeated
 * enemies: all three mote variations spawn inside a central 16x16px
 * area around one bright core light, normal blend, each mote keeping
 * one faint pastel rainbow color for its whole life, drifting upward
 * a short distance on individual widening x*sin(x)-like curves,
 * slow at first then gently less slow, leaving visible residue. The bright core anchors the center
 * and fades out as the last motes leave. 240 frames total, no SE. BattleDeathAnim plays it automatically on enemy/boss death
 * and holds the battle end sequence until it completes. opts.count,
 * opts.scale, opts.duration (total frames), opts.tint (single-color
 * override), opts.seed and opts.tag are supported. Simultaneous
 * bursts share 72% of the particle pool (residue trails scale down
 * first); a single normal/boss burst is unchanged.
 */
(function() {
    'use strict';
    if (window.ParticlePresets && window.ParticlePresets._installed) return;

    var TEXTURES = ['ray','shaft','vignette','leaf','footprint','beam','beam_a','beam_b','laser_segment','laser_cap','mote','glow','ring',
        'smoke_a','smoke_b','smoke_c','ember_a','ember_b','spark_a','spark_b','spark_c',
        'shard_a','shard_b','shard_c','leaf_a','leaf_b','leaf_c','mote_a','mote_b',
        'ring_a','ring_b','star_a','star_b','droplet_a','droplet_b','splash_a','splash_b',
        'snow_a','snow_b','petal_a','petal_b','rune_a','rune_b','rune_c','orb_a','orb_b',
        'flare_a','flare_b','slash_a','slash_b','wave_a','wave_b','bubble_a','bubble_b',
        'dust_a','dust_b','flame_a','flame_b','frost_a','frost_b','bolt_a','bolt_b',
        'halo_a','halo_b','diamond_a','diamond_b','smoke_flip','flame_flip','spark_flip',
        'ring_flip','splash_flip','rune_flip'];
    var _registered = false;
    var _handles = [];

    function core() { return window.ParticleCore || null; }
    function merge(base, extra) {
        var out = {}, k;
        for (k in base) if (Object.prototype.hasOwnProperty.call(base, k)) out[k] = base[k];
        if (extra) for (k in extra) if (Object.prototype.hasOwnProperty.call(extra, k)) out[k] = extra[k];
        return out;
    }
    function residue(images, colors, extra) {
        return merge({
            images: images, imageMode: 'random', layer: 'ground', space: 'screen',
            blend: 'add', interval: 9, burstCount: 2, duration: 300, maxParticles: 42,
            shape: 'ring', radius: 54, innerRadius: 8, lifeMin: 70, lifeMax: 150,
            speedMin: 0.08, speedMax: 0.45, angleMin: -115, angleMax: -65,
            scaleStart: 0.55, scaleEnd: 1.15, opacityStart: 120, opacityEnd: 0,
            colorStart: colors[0], colorMid: colors[1], colorEnd: colors[2],
            depthSort: true, depthScale: [0.75, 1.05], depthOpacity: [0.65, 1],
            fields: [{type:'damping', radius:90, strength:0.035, life:300}],
            audio:{residue:'Fire1',expire:'Wind1',volume:28,pitch:92,pitchVar:10,cooldown:90,maxConcurrent:1,distance:620}
        }, extra || {});
    }

    function definitions() {
        return {
            rain: {images:['droplet_a','droplet_b'],layer:'overlay',space:'screen',blend:'screen',
                interval:1,burstCount:5,duration:-1,maxParticles:180,shape:'rect',width:1000,height:20,
                lifeMin:46,lifeMax:60,vxMin:1.2,vxMax:2.2,vyMin:11,vyMax:15,scaleStart:0.32,scaleEnd:0.32,
                opacityStart:150,opacityEnd:120,colorStart:0xbdd8ff,colorEnd:0x6f9fd8,
                collide:{screenBounds:true,response:'splash',cooldown:4},audio:{collision:'Splash',volume:18,pitch:110,pitchVar:12,cooldown:24,maxConcurrent:1},
                subEmitters:[{trigger:'collision',count:1,config:{images:['splash_a','splash_b'],life:16,scaleStart:0.25,scaleEnd:0.55,opacityStart:120,opacityEnd:0,blend:'screen'}}]},
            snow: {images:['snow_a','snow_b'],layer:'overlay',space:'screen',interval:3,burstCount:2,
                duration:-1,maxParticles:130,shape:'rect',width:1000,height:20,lifeMin:480,lifeMax:760,
                vxMin:-0.25,vxMax:0.45,vyMin:0.55,vyMax:1.15,waveAmp:14,waveFreq:0.018,
                scaleStart:0.35,scaleEnd:0.5,opacityStart:190,opacityEnd:150,depthScale:[0.55,1.15],depthOpacity:[0.45,1]},
            waterfall_mist: {images:['smoke_a','smoke_b','smoke_c','droplet_a'],layer:'world',space:'world',
                blend:'screen',interval:4,burstCount:3,duration:-1,maxParticles:90,shape:'rect',width:128,height:24,
                lifeMin:80,lifeMax:160,vxMin:-0.35,vxMax:0.35,vyMin:-0.65,vyMax:-0.15,
                scaleStart:0.58,scaleEnd:1.5,opacityStart:95,opacityEnd:0,colorStart:0xe8f6ff,colorEnd:0x7fb6d8,
                fields:[{type:'turbulence',radius:128,strength:0.025}]},
            torch: {images:['flame_a','flame_b','ember_a','ember_b'],layer:'world',space:'world',blend:'add',
                interval:2,burstCount:3,duration:-1,maxParticles:80,shape:'circle',radius:10,
                lifeMin:28,lifeMax:62,vxMin:-0.25,vxMax:0.25,vyMin:-1.25,vyMax:-0.55,
                scaleStart:0.45,scaleEnd:0.10,opacityStart:210,opacityEnd:0,
                colorStart:0xfff2b0,colorMid:0xff8a2a,colorEnd:0x7a1600,
                trail:{interval:3,life:16,images:['smoke_a','smoke_b'],opacityStart:55,opacityEnd:0,scaleStart:0.28,scaleEnd:0.64},
                shadow:{image:'glow',offsetY:17,scaleX:1.15,scaleY:0.26,opacity:70,tint:0x000000},audio:{spawn:'Fire1',travel:'Fire2',volume:24,pitch:96,pitchVar:8,cooldown:120,travelInterval:150,maxConcurrent:1}},
            chimney_smoke: {images:['smoke_a','smoke_b','smoke_c'],imageMode:'cycle',layer:'world',space:'world',
                interval:7,burstCount:2,duration:-1,maxParticles:70,shape:'circle',radius:10,
                lifeMin:150,lifeMax:260,vxMin:0.18,vxMax:0.55,vyMin:-0.85,vyMax:-0.45,
                scaleStart:0.55,scaleEnd:2.1,opacityStart:105,opacityEnd:0,
                colorStart:0xd8d8dc,colorMid:0x8a8f98,colorEnd:0x3c414a,depthSort:true},
            pollen: {images:['mote','mote_a','mote_b'],layer:'world',space:'world',blend:'add',
                interval:6,burstCount:2,duration:-1,maxParticles:75,shape:'rect',width:420,height:240,
                lifeMin:180,lifeMax:340,vxMin:-0.18,vxMax:0.3,vyMin:-0.12,vyMax:0.18,waveAmp:9,waveFreq:0.02,
                scaleStart:0.28,scaleEnd:0.42,opacityStart:130,opacityEnd:80,colorStart:0xfff6b8,colorEnd:0xc9a94e,
                depthSort:true,depthScale:[0.6,1.15],depthOpacity:[0.5,1]},
            fireflies: {images:['mote','mote_a','mote_b'],layer:'world',space:'world',blend:'add',
                interval:10,burstCount:1,duration:-1,maxParticles:42,shape:'rect',width:520,height:300,
                lifeMin:220,lifeMax:420,vxMin:-0.28,vxMax:0.28,vyMin:-0.2,vyMax:0.2,waveAmp:18,waveFreq:0.025,
                scaleStart:0.32,scaleEnd:0.45,opacityStart:40,opacityEnd:40,opacityPulseAmp:150,opacityPulseFreq:0.055,
                colorStart:0xeaff9a,colorEnd:0x7fbf3a,depthSort:true},
            dust_shaft: {images:['mote','mote_a','dust_a','dust_b'],layer:'overlay',space:'screen',blend:'screen',
                interval:5,burstCount:2,duration:-1,maxParticles:80,shape:'rect',width:260,height:420,
                lifeMin:200,lifeMax:380,vxMin:0.05,vxMax:0.28,vyMin:0.08,vyMax:0.3,
                scaleStart:0.25,scaleEnd:0.5,opacityStart:95,opacityEnd:45,colorStart:0xfff0c0,colorEnd:0xb99a62},
            magic_ambience: {images:['mote','rune_a','rune_b','star_a','orb_b'],layer:'world',space:'world',blend:'add',
                interval:8,burstCount:2,duration:-1,maxParticles:65,shape:'ring',radius:120,innerRadius:25,
                lifeMin:130,lifeMax:260,orbitSpeed:0.45,orbitRadiusRate:-0.03,
                scaleStart:0.35,scaleEnd:0.7,opacityStart:150,opacityEnd:0,
                colorStart:0xffffff,colorMid:0x9fd8ff,colorEnd:0x5a3aff,
                fields:[{type:'vortex',radius:170,strength:0.028}]},
            leaf_drift: {images:['leaf','leaf_a','leaf_b','leaf_c'],layer:'world',space:'world',
                interval:12,burstCount:2,duration:-1,maxParticles:48,shape:'rect',width:480,height:68,
                lifeMin:220,lifeMax:380,vxMin:0.45,vxMax:1.05,vyMin:0.18,vyMax:0.55,waveAmp:16,waveFreq:0.03,
                rotation:0,rotMin:-180,rotMax:180,vRotMin:-2.4,vRotMax:2.4,
                scaleStart:0.44,scaleEnd:0.52,opacityStart:210,opacityEnd:170,
                colorStart:0xd8e88a,colorMid:0x7fae4a,colorEnd:0x476b2a,depthSort:true,
                shadow:{image:'glow',offsetY:21,scaleX:0.64,scaleY:0.20,opacity:65}},
            ember_rise: {images:['ember_a','ember_b','spark_a'],layer:'world',space:'world',blend:'add',
                interval:4,burstCount:2,duration:-1,maxParticles:64,shape:'rect',width:180,height:24,
                lifeMin:90,lifeMax:190,vxMin:-0.3,vxMax:0.3,vyMin:-1.15,vyMax:-0.55,waveAmp:10,waveFreq:0.04,
                scaleStart:0.4,scaleEnd:0.12,opacityStart:220,opacityEnd:0,
                colorStart:0xfff0a0,colorMid:0xff7020,colorEnd:0x5a0d00},
            frost_mist: {images:['smoke_a','frost_a','frost_b','snow_a'],layer:'world',space:'world',blend:'screen',
                interval:6,burstCount:2,duration:-1,maxParticles:70,shape:'rect',width:300,height:90,
                lifeMin:150,lifeMax:280,vxMin:-0.22,vxMax:0.22,vyMin:-0.08,vyMax:0.18,
                scaleStart:0.7,scaleEnd:1.7,opacityStart:105,opacityEnd:0,
                colorStart:0xffffff,colorMid:0xbfeaff,colorEnd:0x5f8fc9,depthSort:true},
            poison_bubbles: {images:['bubble_a','bubble_b','orb_a'],layer:'world',space:'world',blend:'screen',
                interval:7,burstCount:2,duration:-1,maxParticles:48,shape:'rect',width:180,height:30,
                lifeMin:70,lifeMax:150,vxMin:-0.2,vxMax:0.2,vyMin:-0.75,vyMax:-0.3,
                scaleStart:0.35,scaleEnd:0.75,opacityStart:165,opacityEnd:0,
                colorStart:0xd8ff9a,colorMid:0x69c93a,colorEnd:0x1d5a16,
                subEmitters:[{trigger:'death',count:3,probability:0.55,config:{images:['splash_a','splash_b'],life:20,scaleStart:0.3,scaleEnd:0.65,opacityStart:130,opacityEnd:0}}]},
            holy_motes: {images:['mote','star_a','star_b'],layer:'world',space:'world',blend:'add',
                interval:8,burstCount:2,duration:-1,maxParticles:45,shape:'circle',radius:90,
                lifeMin:120,lifeMax:240,vxMin:-0.18,vxMax:0.18,vyMin:-0.65,vyMax:-0.25,
                scaleStart:0.35,scaleEnd:0.65,opacityStart:180,opacityEnd:0,
                colorStart:0xffffff,colorMid:0xffe9a0,colorEnd:0xd79a2e},
            shadow_smoke: {images:['smoke_a','smoke_b','smoke_c','mote_b'],layer:'world',space:'world',blend:'multiply',
                interval:6,burstCount:2,duration:-1,maxParticles:65,shape:'circle',radius:95,
                lifeMin:140,lifeMax:260,vxMin:-0.28,vxMax:0.28,vyMin:-0.35,vyMax:0.05,
                scaleStart:0.8,scaleEnd:1.9,opacityStart:120,opacityEnd:0,
                colorStart:0x6a5a8a,colorMid:0x2c213f,colorEnd:0x09060f,depthSort:true},
            heal_sparkle: {images:['star_a','star_b','petal_a','petal_b','mote'],layer:'world',space:'world',blend:'add',
                interval:4,burstCount:3,duration:150,maxParticles:70,shape:'circle',radius:55,
                lifeMin:55,lifeMax:110,vxMin:-0.35,vxMax:0.35,vyMin:-0.95,vyMax:-0.4,
                scaleStart:0.45,scaleEnd:0.85,opacityStart:210,opacityEnd:0,
                colorStart:0xffffff,colorMid:0xaef2c0,colorEnd:0x2e9a62,audio:{spawn:'Heal1',expire:'Heal2',volume:42,pitch:104,pitchVar:6,cooldown:45,maxConcurrent:1}},
            buff_rise: {images:['diamond_a','diamond_b','spark_b','mote'],layer:'world',space:'world',blend:'add',
                interval:5,burstCount:2,duration:180,maxParticles:55,shape:'rect',width:90,height:18,
                lifeMin:70,lifeMax:130,vxMin:-0.2,vxMax:0.2,vyMin:-1.05,vyMax:-0.55,
                scaleStart:0.42,scaleEnd:0.7,opacityStart:200,opacityEnd:0,
                colorStart:0xffffff,colorMid:0xffd76a,colorEnd:0xb86a12,audio:{spawn:'Powerup',volume:40,pitch:102,pitchVar:5,cooldown:45,maxConcurrent:1}},
            debuff_sink: {images:['diamond_a','smoke_b','mote_b'],layer:'world',space:'world',blend:'screen',
                interval:6,burstCount:2,duration:180,maxParticles:55,shape:'rect',width:90,height:18,
                lifeMin:80,lifeMax:150,vxMin:-0.2,vxMax:0.2,vyMin:0.35,vyMax:0.8,
                scaleStart:0.45,scaleEnd:0.8,opacityStart:180,opacityEnd:0,
                colorStart:0xd8c8ff,colorMid:0x7a4ac9,colorEnd:0x24103f,audio:{spawn:'Darkness1',volume:38,pitch:94,pitchVar:5,cooldown:45,maxConcurrent:1}},
            ground_splash: {images:['droplet_a','droplet_b','splash_a','splash_b'],layer:'world',space:'world',blend:'screen',
                interval:999,burstCount:26,duration:2,maxParticles:40,lifeMin:24,lifeMax:48,
                speedMin:1.2,speedMax:3.4,angleMin:-155,angleMax:-25,gravityY:0.14,
                scaleStart:0.45,scaleEnd:0.7,opacityStart:210,opacityEnd:0,
                colorStart:0xe8f8ff,colorEnd:0x4a90c9,depthSort:true,
                collide:{response:'splash',cooldown:5},
                subEmitters:[{trigger:'collision',count:1,config:{image:'ring_a',life:22,scaleXStart:0.3,scaleXEnd:1.1,scaleYStart:0.12,scaleYEnd:0.4,opacityStart:150,opacityEnd:0,blend:'screen'}}],audio:{spawn:'Splash',impact:'Water1',collision:'Splash',volume:48,pitch:100,pitchVar:8,cooldown:30,maxConcurrent:2}},
            impact_sparks: {images:['spark_a','spark_b','spark_c','shard_a'],layer:'world',space:'world',blend:'add',
                interval:999,burstCount:30,duration:2,maxParticles:48,lifeMin:20,lifeMax:46,
                speedMin:1.6,speedMax:4.6,angleMin:0,angleMax:360,gravityY:0.09,damping:0.985,
                scaleStart:0.5,scaleEnd:0.12,opacityStart:255,opacityEnd:0,
                colorStart:0xffffff,colorMid:0xffc94a,colorEnd:0xb83a08,
                trail:{interval:2,life:12,opacityStart:130,opacityEnd:0,scaleStart:0.35,scaleEnd:0.05},audio:{spawn:'Crash',impact:'Explosion1',volume:52,pitch:104,pitchVar:8,cooldown:30,maxConcurrent:2}},
            // Sequenced in spawnMagicalCast; this entry registers the name,
            // list() membership and phase-A config for validation.
            magical_cast: {image:'rune_flip',frameCols:8,frameRows:1,frameMode:'once',animSpeed:0.20,
                layer:'ground',space:'world',blend:'normal',interval:999,burstCount:1,duration:2,
                maxParticles:1,life:140,scaleStart:1,scaleEnd:1,opacityStart:255,opacityEnd:255,
                colorStart:0xcfe8ff,colorEnd:0xcfe8ff,fieldResponse:0,
                audio:{spawn:'Magic1',volume:70,pitch:100,cooldown:0,maxConcurrent:2}},
            // Sequenced in spawnSoulDeparture; registers name/list and
            // base config for validation.
            soul_departure: {images:['mote','mote_a','mote_b'],imageMode:'cycle',
                layer:'overlay',space:'world',blend:'normal',interval:999,
                burstCount:29,duration:240,maxParticles:96,shape:'rect',
                width:16,height:16,lifeMin:110,lifeMax:190,
                vyMin:-1.5,vyMax:-0.5,scaleStart:0.48,scaleEnd:0.38,
                opacityStart:165,opacityEnd:0,fieldResponse:0},
            beam_sequence: {images:['beam_a','laser_cap','spark_a'],layer:'overlay',space:'world',
                blend:'add',interval:999,burstCount:1,duration:2,maxParticles:160,
                life:14,scaleStart:1,scaleEnd:1,opacityStart:255,opacityEnd:255,
                colorStart:0x9fd8ff,colorEnd:0x9fd8ff,fieldResponse:0,
                audio:{spawn:'Flash1',volume:55,pitch:125,cooldown:0,maxConcurrent:3}},
            continuous_laser: {images:['laser_segment','laser_cap','spark_a'],layer:'overlay',space:'world',
                blend:'add',interval:999,burstCount:1,duration:2,maxParticles:220,
                life:120,scaleStart:1,scaleEnd:1,opacityStart:255,opacityEnd:255,
                colorStart:0x9fd8ff,colorEnd:0x9fd8ff,fieldResponse:0,
                audio:{spawn:'Flash1',volume:60,pitch:105,cooldown:0,maxConcurrent:2}},
            residue_fire: residue(['ember_a','ember_b','flame_a','smoke_b'],[0xffd76a,0xff6a1a,0x3a0d00],{blend:'add'}),
            residue_water: residue(['droplet_a','bubble_a','splash_a','ring_a'],[0xe8f8ff,0x55aee8,0x174a7a],{blend:'screen'}),
            residue_earth: residue(['dust_a','dust_b','shard_b','smoke_c'],[0xe8d0a0,0xa67c46,0x3f2c18],{blend:'normal',gravityY:0.025}),
            residue_air: residue(['leaf_a','wave_a','mote_a','spark_c'],[0xffffff,0xbfe8d8,0x4a8a7a],{blend:'screen',
                fields:[{type:'vortex',radius:110,strength:0.035,life:300}]}),
            residue_holy: residue(['star_a','halo_a','mote','petal_b'],[0xffffff,0xffe9a0,0xa8761e],{blend:'add'}),
            residue_shadow: residue(['smoke_a','smoke_b','mote_b','shard_c'],[0x8a76b8,0x35234f,0x09060f],{blend:'multiply'}),
            residue_poison: residue(['bubble_a','bubble_b','droplet_b','splash_b'],[0xe4ff9a,0x69c93a,0x173f10],{blend:'screen'}),
            residue_heal: residue(['petal_a','petal_b','star_b','mote'],[0xffffff,0xaef2c0,0x237a4c],{blend:'add'}),
            residue_physical: residue(['dust_a','dust_b','shard_a','spark_c'],[0xffffff,0xc9bda8,0x5a4c3a],{blend:'normal',gravityY:0.035})
        };
    }

    // magical_cast timeline (frames @60fps, total 140), designed around
    // the BattleSprite casting row (8 frames x duration 14 = 112f):
    //   0-40   rune_flip all 8 frames @5f each (animSpeed 0.20), scale 1;
    //          diamond tick ring orbits CW outside, inner glow builds
    //   40     last flip frame replaced in place by rune_a at 50% size
    //   40-112 rune_a spins CCW, angular velocity ramping up (angle ~ t^3,
    //          2 full turns); tick ring counter-rotates and contracts,
    //          glow intensifies: energy visibly gathering
    //   112    sudden stop exactly as casting ends / execution begins;
    //          shockwave ring + glow flash + soft Flash1 tick punctuate
    //   112-140 grow 0.5->0.85 scale, tint brightens in-hue, fade out
    //          as a short release flourish over execution start
    //   motes: 20 tiny tinted motes above the character layer disperse
    //          from the center, all spent by ~102f (MP spent read);
    //          motion varies by opts.element (fire rises, water sinks
    //          and drifts, air spirals, earth falls heavy, physical
    //          streaks as shards)
    var MC_FLIP_FRAMES = 40, MC_SPIN_FRAMES = 72, MC_GROW_FRAMES = 28;
    function parseTint(value, fallback) {
        if (typeof value === 'number' && isFinite(value)) return value;
        if (typeof value === 'string') {
            var hex = value.replace(/^#/, '');
            if (/^[0-9a-fA-F]{6}$/.test(hex)) return parseInt(hex, 16);
            if (/^[0-9a-fA-F]{3}$/.test(hex)) {
                return parseInt(hex.charAt(0) + hex.charAt(0) + hex.charAt(1) + hex.charAt(1) +
                    hex.charAt(2) + hex.charAt(2), 16);
            }
        }
        return fallback;
    }
    // Brightness lift that preserves hue: channels scale up together
    // instead of lerping toward white, so an element tint (fire red,
    // physical dark grey, ...) never washes out to a white default.
    function brightenTint(tint, t) {
        var k = 1 + 0.55 * Math.max(0, Math.min(1, t));
        var r = Math.min(255, Math.round(((tint >> 16) & 255) * k));
        var g = Math.min(255, Math.round(((tint >> 8) & 255) * k));
        var b = Math.min(255, Math.round((tint & 255) * k));
        return (r << 16) | (g << 8) | b;
    }
    function resolveBehindSprite(opts) {
        if (opts.sprite && opts.sprite.parent) return opts.sprite;
        var scene = (typeof SceneManager !== 'undefined') ? SceneManager._scene : null;
        var spriteset = scene && scene._spriteset;
        var i, list;
        if (opts.battler) {
            if (spriteset) {
                list = (spriteset._actorSprites || []).concat(spriteset._enemySprites || []);
                for (i = 0; i < list.length; i++) {
                    if (list[i] && (list[i]._battler === opts.battler ||
                        list[i]._actor === opts.battler || list[i]._enemy === opts.battler)) return list[i];
                }
            }
            // Calico Scene_Battle has no _spriteset; its battler sprites
            // live in _battleField and resolve through _spriteFor.
            if (scene && typeof scene._spriteFor === 'function') {
                var spr = null;
                try { spr = scene._spriteFor(opts.battler); } catch (e) { spr = null; }
                if (spr && spr.parent) return spr;
            }
            return null; // battle ground layer already sits behind battlers
        }
        if (!spriteset) return null;
        list = spriteset._characterSprites || [];
        var wanted = opts.character || (typeof $gamePlayer !== 'undefined' ? $gamePlayer : null);
        for (i = 0; i < list.length; i++) {
            if (list[i] && list[i]._character === wanted) return list[i];
        }
        return null;
    }
    function spawnMagicalCast(x, y, opts) {
        var pc = core(); if (!pc) return null;
        opts = opts || {};
        var tag = opts.tag || 'particlepreset:magical_cast';
        var mult = (opts.scale != null && isFinite(Number(opts.scale))) ? Number(opts.scale) : 1;
        var tint = parseTint(opts.tint != null ? opts.tint : opts.colorStart, 0xcfe8ff);
        var element = (typeof opts.element === 'string')
            ? opts.element.toLowerCase() : '';
        var space = opts.space || 'world';
        var targetSprite = resolveBehindSprite(opts);
        var swapped = false, stopCued = false;
        var total = MC_FLIP_FRAMES + MC_SPIN_FRAMES + MC_GROW_FRAMES;

        // MAJOR-12: stable layer blocks. The 11 behind particles
        // (rune, glow, tick ring, shockwave) form one ordered block
        // immediately below the target sprite and the 20 motes one
        // block immediately above it. Placement happens once after
        // spawn; per-frame onUpdate only checks (O(1)) whether the
        // target was reparented, and re-places the blocks only then.
        // Previously every particle remove/addChild-ed every frame,
        // each displacing the others from the single slot next to
        // the target. On maps tilemap z-sort governs: behind holds
        // z half a step below the character, motes half above.
        var castLayer = {
            behind: [], above: [], parent: null,
            reparentCount: 0, placements: 0
        };
        function placeCastLayer() {
            if (!targetSprite || !targetSprite.parent) return;
            var parent = targetSprite.parent;
            var baseZ = (typeof targetSprite.z === 'number' ? targetSprite.z : 3);
            var i, spr;
            for (i = 0; i < castLayer.behind.length; i++) {
                spr = castLayer.behind[i].sprite;
                if (spr && spr.parent) spr.parent.removeChild(spr);
            }
            for (i = 0; i < castLayer.above.length; i++) {
                spr = castLayer.above[i].sprite;
                if (spr && spr.parent) spr.parent.removeChild(spr);
            }
            var idx = parent.children.indexOf(targetSprite);
            if (idx < 0) idx = parent.children.length;
            for (i = 0; i < castLayer.behind.length; i++) {
                spr = castLayer.behind[i].sprite;
                if (!spr) continue;
                spr.z = baseZ - 0.5;
                parent.addChildAt(spr, idx);
                idx++;
                castLayer.reparentCount++;
            }
            idx = parent.children.indexOf(targetSprite) + 1;
            for (i = 0; i < castLayer.above.length; i++) {
                spr = castLayer.above[i].sprite;
                if (!spr) continue;
                spr.z = baseZ + 0.5;
                parent.addChildAt(spr, Math.min(parent.children.length, idx));
                idx++;
                castLayer.reparentCount++;
            }
            castLayer.parent = parent;
            castLayer.placements++;
        }
        function ensureCastLayer() {
            if (!targetSprite || castLayer.placements === 0) return;
            if (castLayer.parent !== targetSprite.parent) placeCastLayer();
        }
        function enforceBehind(p) {
            if (castLayer.behind.indexOf(p) < 0) castLayer.behind.push(p);
            ensureCastLayer();
        }
        function enforceAbove(p) {
            if (castLayer.above.indexOf(p) < 0) castLayer.above.push(p);
            ensureCastLayer();
        }
        // Tiny MP motes: staggered during flip+spin, born in the central
        // middle region and dispersing outward with a slight rise.
        function spawnMotes() {
            var motes = [];
            var seed = (opts.seed != null && isFinite(Number(opts.seed)))
                ? (Number(opts.seed) >>> 0) || 1 : 0;
            function rnd() {
                if (!seed) return Math.random();
                seed = (seed * 1664525 + 1013904223) >>> 0;
                return seed / 4294967296;
            }
            var COUNT = 20, LIFE = 48;
            for (var i = 0; i < COUNT; i++) {
                (function(i) {
                    var angle = (i / COUNT) * Math.PI * 2 + rnd() * 0.6;
                    var dist = (34 + rnd() * 30) * mult;
                    if (element === 'earth') dist *= 0.8;
                    if (element === 'physical') dist *= 1.35;
                    var delay = Math.floor((i / COUNT) * 46 + rnd() * 8);
                    var size = (0.10 + rnd() * 0.08) * mult;
                    var rise = 8 + rnd() * 8;
                    var mote = pc.spawn({
                        image: (element === 'physical') ? 'shard_a'
                            : ((i % 2) ? 'mote_a' : 'mote_b'),
                        x: x, y: y, life: total,
                        layer: 'overlay', space: space,
                        blend: opts.blend || 'normal',
                        tag: tag, priority: opts.priority || 'high',
                        fieldResponse: 0,
                        scaleStart: size, scaleEnd: size * 0.6,
                        opacityStart: 0, opacityEnd: 0,
                        colorStart: tint, colorEnd: tint,
                        onUpdate: function(p) {
                            enforceAbove(p);
                            var age = p.age - delay;
                            if (age < 0 || age >= LIFE) {
                                p.opacity = 0;
                                p.x = x; p.y = y;
                                return;
                            }
                            var t = age / LIFE;
                            var ease = 1 - Math.pow(1 - t, 3);
                            var r = 6 * mult + dist * ease;
                            var ang = angle;
                            if (element === 'air') ang += 1.6 * ease; // spiral
                            p.x = x + Math.cos(ang) * r;
                            p.y = y + Math.sin(ang) * r * 0.82 - rise * ease;
                            // Element identity in motion, same tint.
                            if (element === 'fire') {
                                p.y -= 26 * mult * ease;
                                p.x += Math.sin(age * 0.5 + i * 1.7) * 2 * mult;
                                var flick = size * (0.85 + 0.3 *
                                    Math.abs(Math.sin(age * 0.45 + i)));
                                p.startScaleX = p.endScaleX = flick;
                                p.startScaleY = p.endScaleY = flick;
                            } else if (element === 'water') {
                                p.y += 12 * mult * ease;
                                p.x += Math.sin(t * Math.PI * 2 + i) * 4 * mult;
                            } else if (element === 'earth') {
                                p.y += 30 * mult * ease * ease; // heavy fall
                            } else if (element === 'physical') {
                                p.rotation = angle; // sharp radial streak
                                p.startScaleX = p.endScaleX = size * 2.2;
                                p.startScaleY = p.endScaleY = size * 0.55;
                            }
                            p.tint = tint;
                            var fade = Math.min(1, age / 8) * (1 - t * t);
                            p.opacity = Math.round(205 * fade);
                        }
                    });
                    if (mote) { enforceAbove(mote); motes.push(mote); }
                })(i);
            }
            return motes;
        }
        // Supporting layers behind the character, same tag/cleanup:
        // inner glow (builds with the spin, flashes at the stop),
        // 8-diamond tick ring counter-rotating CW against the CCW rune
        // and contracting as energy gathers, then a shockwave ring
        // released at the sudden stop. 10 particles, all element-tinted.
        function spawnSupport() {
            var extras = [];
            function support(image, size, update) {
                var p = pc.spawn({
                    image: image, x: x, y: y, life: total,
                    layer: 'ground', space: space,
                    blend: opts.blend || 'normal',
                    tag: tag, priority: opts.priority || 'high',
                    fieldResponse: 0,
                    scaleStart: size, scaleEnd: size,
                    opacityStart: 0, opacityEnd: 0,
                    colorStart: tint, colorEnd: tint,
                    onUpdate: function(pp) { enforceBehind(pp); update(pp); }
                });
                if (p) { enforceBehind(p); extras.push(p); }
                return p;
            }
            function phase(age) { // 0 flip, 1 spin (t), 2 grow (t)
                if (age < MC_FLIP_FRAMES) return [0, age / MC_FLIP_FRAMES];
                if (age < MC_FLIP_FRAMES + MC_SPIN_FRAMES)
                    return [1, (age - MC_FLIP_FRAMES) / MC_SPIN_FRAMES];
                return [2, Math.min(1, (age - MC_FLIP_FRAMES -
                    MC_SPIN_FRAMES) / MC_GROW_FRAMES)];
            }
            support('glow', 1.2 * mult, function(p) {
                var ph = phase(p.age), s, o;
                p.x = x; p.y = y; p.rotation = 0;
                if (ph[0] === 0) { s = 1.1 + 0.2 * ph[1]; o = 80 * ph[1]; }
                else if (ph[0] === 1) {
                    s = 1.3 + 0.25 * ph[1] +
                        0.06 * Math.sin(p.age * 0.35);
                    o = 80 + 60 * ph[1];
                } else {
                    var e = 1 - Math.pow(1 - ph[1], 3);
                    s = 1.55 + 0.75 * e; o = 195 * (1 - ph[1] * ph[1]);
                }
                p.startScaleX = p.endScaleX = s * mult;
                p.startScaleY = p.endScaleY = s * mult;
                p.tint = (ph[0] === 2)
                    ? brightenTint(tint, Math.min(1, ph[1] / 0.5)) : tint;
                p.opacity = Math.round(Math.max(0, Math.min(255, o)));
            });
            for (var i = 0; i < 8; i++) {
                (function(i) {
                    var base = (i / 8) * Math.PI * 2;
                    support('diamond_a', 0.16 * mult, function(p) {
                        var ph = phase(p.age), radius, rot, o;
                        if (ph[0] === 0) {
                            radius = 52 - 6 * ph[1];
                            rot = 0.5 * ph[1];
                            o = 200 * Math.min(1, p.age / 10);
                        } else if (ph[0] === 1) {
                            var e = ph[1] * ph[1];
                            radius = 46 - 10 * e;
                            rot = 0.5 + Math.PI * 2 * e; // 1 CW turn
                            o = 200 + 55 * ph[1];
                        } else {
                            var g = 1 - Math.pow(1 - ph[1], 3);
                            radius = 36 + 30 * g;
                            rot = 0.5 + Math.PI * 2;
                            o = 255 * (1 - ph[1] * ph[1]);
                        }
                        var ang = base + rot;
                        p.x = x + Math.cos(ang) * radius * mult;
                        p.y = y + Math.sin(ang) * radius * 0.82 * mult;
                        p.rotation = ang + Math.PI / 4;
                        p.tint = (ph[0] === 2)
                            ? brightenTint(tint, Math.min(1, ph[1] / 0.5))
                            : tint;
                        p.opacity = Math.round(Math.max(0, Math.min(255, o)));
                    });
                })(i);
            }
            support('ring_a', 0.5 * mult, function(p) {
                var ph = phase(p.age);
                p.x = x; p.y = y; p.rotation = 0;
                if (ph[0] < 2) { p.opacity = 0; return; }
                var e = 1 - Math.pow(1 - ph[1], 3);
                var s = (0.5 + 1.5 * e) * mult;
                p.startScaleX = p.endScaleX = s;
                p.startScaleY = p.endScaleY = s * 0.82;
                p.tint = brightenTint(tint, 0.6);
                p.opacity = Math.round(215 * (1 - ph[1]) * (1 - ph[1]));
            });
            return extras;
        }
        function choreograph(p) {
            var age = p.age, scale, opacity;
            enforceBehind(p);
            if (age < MC_FLIP_FRAMES) {
                scale = 1 * mult;
                var fadeIn = Math.min(1, age / 6);
                opacity = 255 * (1 - (1 - fadeIn) * (1 - fadeIn));
                p.rotation = 0;
                p.tint = tint;
            } else {
                if (!swapped) {
                    swapped = true;
                    p.image = 'rune_a';
                    p.sprite.bitmap = pc.loadBitmap('rune_a');
                    p.frameCols = 1; p.frameRows = 1;
                    p.frameStart = 0; p.frameEnd = 0; p.frameIndex = null;
                }
                var spinAge = age - MC_FLIP_FRAMES;
                if (spinAge < MC_SPIN_FRAMES) {
                    var st = spinAge / MC_SPIN_FRAMES;
                    p.rotation = -4 * Math.PI * st * st * st; // CCW, ramping up
                    scale = 0.5 * mult;
                    opacity = 255;
                    p.tint = tint;
                } else {
                    p.rotation = -4 * Math.PI; // sudden stop @112f
                    if (!stopCued) {
                        stopCued = true;
                        if (opts.audio !== false && pc.playAudioCue) {
                            var stopName = (opts.audio &&
                                typeof opts.audio === 'object' && opts.audio.stop)
                                ? opts.audio.stop : 'Flash1';
                            pc.playAudioCue({spawn: stopName, volume: 32,
                                pitch: 118, cooldown: 0, maxConcurrent: 2},
                                {x: x, y: y, space: space}, 'spawn');
                        }
                    }
                    var g = Math.min(1, (spinAge - MC_SPIN_FRAMES) / MC_GROW_FRAMES);
                    var growEase = 1 - Math.pow(1 - g, 3);
                    scale = mult * (0.5 + 0.35 * growEase);
                    p.tint = brightenTint(tint, Math.min(1, g / 0.5));
                    if (g < 0.28) {
                        opacity = 255;
                    } else {
                        var ft = (g - 0.28) / 0.72;
                        opacity = 255 * (1 - ft * ft);
                    }
                }
            }
            p.startScaleX = p.endScaleX = scale;
            p.startScaleY = p.endScaleY = scale;
            p.opacity = Math.max(0, Math.min(255, opacity));
        }

        var particle = pc.spawn({
            image: 'rune_flip', frameCols: 8, frameRows: 1,
            frameMode: 'once', animSpeed: 0.20,
            x: x, y: y, life: total,
            layer: 'ground', space: space, blend: opts.blend || 'normal',
            tag: tag, priority: opts.priority || 'high', seed: opts.seed,
            fieldResponse: 0,
            scaleStart: 1 * mult, scaleEnd: 1 * mult,
            opacityStart: 0, opacityEnd: 255,
            colorStart: tint, colorEnd: tint,
            onUpdate: choreograph
        });
        if (particle) castLayer.behind.push(particle);
        var support = spawnSupport();
        var motes = spawnMotes();
        placeCastLayer();
        if (opts.audio !== false && pc.playAudioCue) {
            var audio = merge({spawn:'Magic1', volume:70, pitch:100, cooldown:0, maxConcurrent:2},
                (opts.audio && typeof opts.audio === 'object') ? opts.audio : {});
            pc.playAudioCue(audio, {x:x, y:y, space:space}, 'spawn');
        }
        // Pseudo-emitter so start()/stop() handles work via tag cleanup.
        return {name:'magical_cast', tag:tag, fields:[], particle:particle,
            support:support, motes:motes, active:true,
            getLayerStats:function() {
                return {reparentCount:castLayer.reparentCount,
                    placements:castLayer.placements,
                    behind:castLayer.behind.length,
                    above:castLayer.above.length};
            }};
    }


    // soul_departure timeline (frames @60fps, total 240 = 4s):
    //   One bright core light spawns at the exact center and anchors
    //   the burst, fading out over the final ~78f as the last motes
    //   leave. 22 large motes (all three mote variations, cycled so
    //   every variant is guaranteed present) spawn staggered over
    //   0-84f inside a central 16x16px area, normal blend, each
    //   holding one faint pastel rainbow color sampled across the
    //   full spectrum for its whole life (alpha fades, hue never
    //   changes). Each mote drifts upward a short 48-92px on its
    //   own x*sin(x)-like trajectory: lateral offset grows with
    //   progress times a sine of unique frequency/phase/direction,
    //   so paths curve outward in widening waves, plus a small net
    //   side drift. Rise is slow at first, then gently less slow
    //   (ease 0.7t+0.3t^2) until the alpha fade. Residue ghosts
    //   persist behind each mote at readable opacity. No SE.
    var SD_TOTAL_FRAMES = 240, SD_COUNT = 22;
    // MAJOR-01/N15 concurrent-death budget. One burst peaks at
    // ~188 pool particles (23 motes/core + 11 residue motes x ~15
    // ghosts); triple death peaked ~564 against the 480 pool.
    // All simultaneous soul bursts share 72% of the pool; trails
    // degrade first (S15 order): residue ghost cap/interval scale
    // down per burst, mote count only at 4+ concurrent. A single
    // normal or boss (34-mote) burst fits the budget untouched, so
    // the approved single/boss look is unchanged. Existing bursts
    // are re-capped when a new death joins; ghosts already alive
    // above the new cap simply stop being replaced.
    var _soulBursts = [];
    function soulPoolSize(pc) {
        var stats = pc.getStats ? pc.getStats() : null;
        return (stats && stats.poolSize) ? stats.poolSize : 480;
    }
    function pruneSoulBursts(pc) {
        var frame = (typeof Graphics !== 'undefined' && Graphics.frameCount) || 0;
        for (var i = _soulBursts.length - 1; i >= 0; i--) {
            var b = _soulBursts[i];
            var alive = pc.getTagCount ? pc.getTagCount(b.tag) : 1;
            var anyActive = false;
            for (var j = 0; j < b.particles.length; j++) {
                if (b.particles[j] && b.particles[j].active) { anyActive = true; break; }
            }
            if ((alive === 0 && !anyActive && b.particles.length > 0) ||
                (alive === 0 && frame - b.createdFrame > 10) ||
                frame - b.createdFrame > b.duration + 60) {
                _soulBursts.splice(i, 1);
            }
        }
    }
    function applySoulBudget(pc) {
        var totalBudget = Math.floor(soulPoolSize(pc) * 0.72);
        var concurrent = Math.max(1, _soulBursts.length);
        var perBurst = Math.floor(totalBudget / concurrent);
        for (var i = 0; i < _soulBursts.length; i++) {
            var b = _soulBursts[i];
            var residueMotes = Math.max(1, Math.ceil(b.count / 2));
            var ghostRoom = perBurst - (b.count + 1);
            var cap = Math.floor(ghostRoom / residueMotes);
            b.trailCap = Math.max(2, Math.min(16, cap));
            b.trailInterval = b.trailCap >= 15 ? 5
                : Math.max(5, Math.ceil(75 / Math.max(1, b.trailCap)));
            b.perBurstBudget = perBurst;
            b.concurrent = concurrent;
            // Re-cap residue already assigned on live motes.
            for (var j = 0; j < b.particles.length; j++) {
                var p = b.particles[j];
                if (p && p.trail) {
                    p.trail.maxCount = b.trailCap;
                    p.trail.interval = b.trailInterval;
                }
            }
        }
        return {totalBudget:totalBudget, perBurstBudget:perBurst,
            concurrent:concurrent};
    }
    function getSoulBudgetState() {
        var pc = core();
        if (pc) pruneSoulBursts(pc);
        var out = [];
        for (var i = 0; i < _soulBursts.length; i++) {
            var b = _soulBursts[i];
            out.push({tag:b.tag, count:b.count, trailCap:b.trailCap,
                trailInterval:b.trailInterval,
                perBurstBudget:b.perBurstBudget, concurrent:b.concurrent});
        }
        return {activeBursts:_soulBursts.length, bursts:out};
    }
    function hslToHex(h, sat, light) {
        var c = (1 - Math.abs(2 * light - 1)) * sat;
        var x = c * (1 - Math.abs(((h / 60) % 2) - 1));
        var m = light - c / 2, r = 0, g = 0, b = 0;
        if (h < 60) { r = c; g = x; }
        else if (h < 120) { r = x; g = c; }
        else if (h < 180) { g = c; b = x; }
        else if (h < 240) { g = x; b = c; }
        else if (h < 300) { r = x; b = c; }
        else { r = c; b = x; }
        return (Math.round((r + m) * 255) << 16) |
            (Math.round((g + m) * 255) << 8) | Math.round((b + m) * 255);
    }
    function spawnSoulDeparture(x, y, opts) {
        var pc = core(); if (!pc) return null;
        opts = opts || {};
        var tag = opts.tag || 'particlepreset:soul_departure';
        var mult = (opts.scale != null && isFinite(Number(opts.scale)))
            ? Number(opts.scale) : 1;
        var count = (opts.count != null && isFinite(Number(opts.count)))
            ? Math.max(1, Math.min(96, Math.round(Number(opts.count))))
            : SD_COUNT;
        var total = (opts.duration != null && isFinite(Number(opts.duration)))
            ? Math.max(30, Math.round(Number(opts.duration)))
            : SD_TOTAL_FRAMES;
        var timeScale = total / SD_TOTAL_FRAMES;
        var space = opts.space || 'world';
        var tintOverride = (opts.tint != null)
            ? parseTint(opts.tint, null) : null;
        var seed = (opts.seed != null && isFinite(Number(opts.seed)))
            ? (Number(opts.seed) >>> 0) || 1 : 0;
        function rnd() {
            if (!seed) return Math.random();
            seed = (seed * 1664525 + 1013904223) >>> 0;
            return seed / 4294967296;
        }
        var images = ['mote', 'mote_a', 'mote_b'];
        var particles = [];
        pruneSoulBursts(pc);
        var burstState = {
            tag: tag, count: count, duration: total,
            createdFrame: (typeof Graphics !== 'undefined' &&
                Graphics.frameCount) || 0,
            particles: particles, trailCap: 16, trailInterval: 5,
            perBurstBudget: 0, concurrent: 1
        };
        _soulBursts.push(burstState);
        var budgetInfo = applySoulBudget(pc);
        if (budgetInfo.concurrent >= 4) {
            // Trails alone cannot fit 4+ bursts: trim mote count too
            // (floor 10 keeps the release readable). Single, double
            // and triple deaths keep full mote count.
            var scaled = Math.max(10, Math.floor(count *
                budgetInfo.perBurstBudget / 188));
            if (scaled < count) {
                count = scaled;
                burstState.count = count;
                budgetInfo = applySoulBudget(pc);
            }
        }
        var corePhase = rnd() * Math.PI * 2;
        // Bright middle spawn: one near-white core light at the exact
        // center. It anchors the burst while motes depart and fades
        // out over the final stretch as the last particles leave.
        var coreTint = (tintOverride != null) ? tintOverride : 0xfff6e0;
        var coreLife = total;
        var coreFadeStart = Math.round(total * 0.675);
        var coreParticle = pc.spawn({
            image: 'glow', x: x, y: y, life: coreLife,
            layer: 'overlay', space: space,
            blend: opts.blend || 'normal',
            tag: tag, priority: opts.priority || 'high',
            fieldResponse: 0,
            scaleStart: 1.05 * mult, scaleEnd: 0.62 * mult,
            opacityStart: 0, opacityEnd: 0,
            colorStart: coreTint, colorEnd: coreTint,
            onUpdate: function(pp) {
                var age = pp.age;
                pp.x = x + Math.sin(age * 0.021 + corePhase) * 2.2 * mult;
                pp.y = y - 7 * mult * Math.min(1, age / Math.max(1, total));
                pp.tint = coreTint;
                var fadeIn = Math.min(1, age / 12);
                var fadeOut = age < coreFadeStart ? 1
                    : Math.max(0, 1 - (age - coreFadeStart) /
                        Math.max(1, coreLife - coreFadeStart));
                var pulse = 0.92 + 0.08 *
                    Math.sin(age * 0.09 + corePhase);
                pp.opacity = Math.round(235 * fadeIn *
                    fadeOut * fadeOut * pulse);
            }
        });
        if (coreParticle) { coreParticle._soulCore = true; particles.push(coreParticle); }
        for (var i = 0; i < count; i++) {
            (function(i) {
                var delay = Math.round(((i / count) * 72 + rnd() * 12) * timeScale);
                // Widely varying speeds: lives span 110-190f and rise
                // height is sampled independently, so some motes rush
                // ahead while others lag and linger.
                var life = Math.round((110 + rnd() * 80) * timeScale);
                if (delay + life > total) life = Math.max(30, total - delay);
                var ox = (rnd() * 16 - 8) * mult;
                var oy = (rnd() * 16 - 8) * mult;
                var rise = (48 + rnd() * 44) * mult;
                // x*sin(x)-like trajectory, unique per mote: lateral
                // offset = dir * amp * t * sin(omega*t + phase), so
                // the wave amplitude widens as the mote rises, plus
                // a small net drift toward its side.
                var dir = ox >= 0 ? 1 : -1;
                var waveAmp = (14 + rnd() * 16) * mult;
                var omega = Math.PI * 2 * (0.6 + rnd() * 0.7);
                var phase = rnd() * Math.PI * 2;
                var drift = dir * (6 + rnd() * 12) * mult;
                var size = (0.34 + rnd() * 0.28) * mult;
                var peak = 125 + Math.round(rnd() * 55);
                // Full rainbow across the burst: hue walks the whole
                // spectrum with jitter, pastel and faint, fixed per mote.
                var hue = ((i / count) * 360 + rnd() * 28) % 360;
                var tint = (tintOverride != null) ? tintOverride
                    : hslToHex(hue, 0.52, 0.76);
                // Residue on half the motes only (even indices,
                // spread across variants/colors) for frame budget.
                var hasResidue = (i % 2 === 0);
                var p = pc.spawn({
                    image: images[i % 3],
                    x: x + ox, y: y + oy, life: delay + life,
                    layer: 'overlay', space: space,
                    blend: opts.blend || 'normal',
                    tag: tag, priority: opts.priority || 'high',
                    fieldResponse: 0,
                    scaleStart: size, scaleEnd: size * 0.8,
                    opacityStart: 0, opacityEnd: 0,
                    colorStart: tint, colorEnd: tint,
                    onUpdate: function(pp) {
                        var age = pp.age - delay;
                        if (age < 0) {
                            pp.opacity = 0;
                            pp.x = x + ox; pp.y = y + oy;
                            pp.tint = tint;
                            return;
                        }
                        if (hasResidue && !pp.trail) {
                            // Long residue: lingering faint ghosts in the
                            // mote's own color and blend, same tag.
                            // Residue must read on bright ground:
                            // easeIn keeps ghost opacity high for
                            // most of its life (the core default
                            // easeOut burned it off immediately,
                            // median ghost opacity ~21), and the
                            // start opacity/scale are raised.
                            pp.trail = {
                                interval: burstState.trailInterval,
                                life: Math.round(75 * timeScale),
                                maxCount: burstState.trailCap,
                                images: images.slice(),
                                imageMode: 'random',
                                blend: opts.blend || 'normal',
                                easing: 'easeIn',
                                opacityStart: 118, opacityEnd: 0,
                                scaleStart: size * 0.85,
                                scaleEnd: size * 0.35,
                                fieldResponse: 0
                            };
                            pp.trailToken = { alive: 0 };
                        }
                        var t = Math.min(1, age / life);
                        // Slow at first, then slightly less slow:
                        // derivative 0.7 -> 1.3 across the life.
                        var riseEase = 0.7 * t + 0.3 * t * t;
                        pp.x = x + ox + drift * t * t +
                            dir * waveAmp * t *
                            Math.sin(omega * t + phase);
                        pp.y = y + oy - rise * riseEase;
                        pp.tint = tint;
                        var fadeIn = Math.min(1, age / 16);
                        var fadeOut = t < 0.62 ? 1
                            : Math.max(0, 1 - Math.pow((t - 0.62) / 0.38, 2));
                        pp.opacity = Math.round(peak *
                            (1 - (1 - fadeIn) * (1 - fadeIn)) * fadeOut);
                    }
                });
                if (p) particles.push(p);
            })(i);
        }
        return {name:'soul_departure', tag:tag, fields:[],
            particles:particles, duration:total, active:true,
            budget:{concurrent:burstState.concurrent,
                perBurstBudget:burstState.perBurstBudget,
                trailCap:burstState.trailCap,
                trailInterval:burstState.trailInterval,
                count:count}};
    }


    // ---- beam_sequence / continuous_laser (manual presets) ----
    // Origin = x/y (or opts.from/fromCharacter/fromBattler);
    // target = opts.toX/toY (or opts.to/targetCharacter/
    // targetBattler). Map characters resolve to world px, battlers
    // to battle screen px. Splash = radial sparks + cap flash at
    // the hit point, biased back along the incoming beam.
    function laserPoint(opts, x, y, isTarget) {
        var pt = isTarget ? opts.to : opts.from;
        if (pt && isFinite(Number(pt.x)) && isFinite(Number(pt.y)))
            return {x:Number(pt.x), y:Number(pt.y)};
        if (isTarget && opts.toX != null && opts.toY != null)
            return {x:Number(opts.toX), y:Number(opts.toY)};
        var ch = isTarget ? (opts.targetCharacter || opts.toCharacter)
            : (opts.character || opts.fromCharacter);
        if (ch && ch._realX != null)
            return {x:ch._realX * 48 + 24, y:ch._realY * 48 + 12};
        var bt = isTarget ? (opts.targetBattler || opts.toBattler)
            : (opts.battler || opts.fromBattler);
        var spr = isTarget ? opts.targetSprite : opts.sprite;
        if (!spr && bt) {
            var scene = (typeof SceneManager !== 'undefined') ? SceneManager._scene : null;
            if (scene && typeof scene._spriteFor === 'function') {
                try { spr = scene._spriteFor(bt); } catch (e) { spr = null; }
            }
        }
        if (spr) return {x:spr.x, y:spr.y - 40};
        if (!isTarget) return {x:x, y:y};
        return {x:x + 240, y:y};
    }
    function laserSetup(x, y, opts, name) {
        var pc = core(); if (!pc) return null;
        opts = opts || {};
        var from = laserPoint(opts, x, y, false);
        var to = laserPoint(opts, x, y, true);
        var dx = to.x - from.x, dy = to.y - from.y;
        var len = Math.max(1, Math.sqrt(dx * dx + dy * dy));
        return {pc:pc, opts:opts, from:from, to:to, dx:dx / len, dy:dy / len,
            len:len, angle:Math.atan2(dy, dx),
            tag:opts.tag || ('particlepreset:' + name),
            space:opts.space || ((opts.battler || opts.targetBattler) ? 'screen' : 'world'),
            tint:parseTint(opts.tint != null ? opts.tint : opts.colorStart, 0x9fd8ff),
            width:Math.max(4, Number(opts.width) || 26),
            particles:[], splashCount:0};
    }
    function laserSplash(L, count, power) {
        var pc = L.pc, opts = L.opts;
        L.splashCount += count;
        for (var i = 0; i < count; i++) {
            var back = Math.PI + (Math.random() - 0.5) * 2.2;
            var ang = L.angle + back + (Math.random() - 0.5) * 0.7;
            var spd = (1.2 + Math.random() * 3.4) * power;
            var p = pc.spawn({
                image:['spark_a','spark_b','mote_a'][i % 3],
                x:L.to.x, y:L.to.y, life:16 + Math.random() * 22,
                vx:Math.cos(ang) * spd, vy:Math.sin(ang) * spd - 0.4,
                gravityY:0.06, layer:'overlay', space:L.space, blend:'add',
                tag:L.tag, priority:opts.priority || 'high', fieldResponse:0,
                scaleStart:0.30 + Math.random() * 0.25, scaleEnd:0.05,
                opacityStart:255, opacityEnd:0,
                colorStart:0xffffff, colorEnd:L.tint});
            if (p) L.particles.push(p);
        }
        var cap = pc.spawn({
            image:'laser_cap', x:L.to.x, y:L.to.y, life:14,
            layer:'overlay', space:L.space, blend:'add', tag:L.tag,
            priority:opts.priority || 'high', fieldResponse:0,
            scaleStart:L.width / 32, scaleEnd:L.width / 18,
            opacityStart:230, opacityEnd:0,
            colorStart:L.tint, colorEnd:L.tint});
        if (cap) L.particles.push(cap);
    }
    function laserAudio(L, pitch) {
        if (L.opts.audio === false || !L.pc.playAudioCue) return;
        var audio = merge({spawn:'Flash1', volume:55, pitch:pitch,
            cooldown:0, maxConcurrent:3},
            (L.opts.audio && typeof L.opts.audio === 'object') ? L.opts.audio : {});
        L.pc.playAudioCue(audio, {x:L.to.x, y:L.to.y, space:L.space}, 'spawn');
    }
    function spawnBeamSequence(x, y, opts) {
        var L = laserSetup(x, y, opts, 'beam_sequence');
        if (!L) return null;
        var count = Math.max(1, Math.min(24, Math.round(Number(opts.count) || 5)));
        var interval = Math.max(2, Math.round(Number(opts.interval) || 14));
        var travel = Math.max(3, Math.round(Number(opts.travel) || 10));
        var total = interval * (count - 1) + travel + 40;
        var fired = 0, impacted = 0;
        var ctrl = L.pc.spawn({
            image:'glow', x:L.from.x, y:L.from.y, life:total,
            layer:'overlay', space:L.space, blend:'add', tag:L.tag,
            priority:opts.priority || 'high', fieldResponse:0,
            scaleStart:0.01, scaleEnd:0.01, opacityStart:0, opacityEnd:0,
            onUpdate:function(pp) {
                while (fired < count && pp.age >= fired * interval) {
                    fired++;
                    (function() {
                        var beamLen = Math.min(L.len, 150);
                        var b = L.pc.spawn({
                            image:'beam_a', x:L.from.x, y:L.from.y,
                            life:travel, rotation:L.angle * 180 / Math.PI,
                            layer:'overlay', space:L.space, blend:'add',
                            tag:L.tag, priority:opts.priority || 'high',
                            fieldResponse:0,
                            scaleXStart:beamLen / 64, scaleXEnd:beamLen / 64,
                            scaleYStart:L.width / 64, scaleYEnd:L.width / 64,
                            opacityStart:255, opacityEnd:255,
                            colorStart:L.tint, colorEnd:L.tint,
                            onUpdate:function(bp) {
                                var t = Math.min(1, bp.age / travel);
                                var ease = 1 - (1 - t) * (1 - t);
                                var d = ease * L.len;
                                bp.x = L.from.x + L.dx * d;
                                bp.y = L.from.y + L.dy * d;
                                bp.rotation = L.angle;
                                bp.tint = L.tint;
                                bp.opacity = t < 0.75 ? 255 :
                                    Math.round(255 * (1 - (t - 0.75) / 0.25));
                            }});
                        if (b) L.particles.push(b);
                        laserAudio(L, 125);
                    })();
                }
                while (impacted < count &&
                        pp.age >= impacted * interval + travel) {
                    impacted++;
                    laserSplash(L, 14, 1);
                }
            }});
        if (ctrl) L.particles.push(ctrl);
        return {name:'beam_sequence', tag:L.tag, fields:[],
            particles:L.particles, duration:total, active:true,
            getSplashCount:function() { return L.splashCount; }};
    }
    function spawnContinuousLaser(x, y, opts) {
        var L = laserSetup(x, y, opts, 'continuous_laser');
        if (!L) return null;
        var duration = Math.max(20, Math.round(Number(opts.duration) || 120));
        var spacing = 64;
        var segs = Math.max(1, Math.ceil(L.len / spacing) + 1);
        function envelope(age) {
            var fadeIn = Math.min(1, age / 8);
            var fadeOut = age > duration - 14 ?
                Math.max(0, (duration - age) / 14) : 1;
            return fadeIn * fadeOut;
        }
        function layer(widthMult, opacity, tint, scrollSpeed) {
            for (var i = 0; i < segs; i++) {
                (function(i) {
                    var p = L.pc.spawn({
                        image:'laser_segment', x:L.from.x, y:L.from.y,
                        life:duration, rotation:L.angle * 180 / Math.PI,
                        layer:'overlay', space:L.space, blend:'add',
                        tag:L.tag, priority:opts.priority || 'high',
                        fieldResponse:0,
                        scaleXStart:spacing / 128,
                        scaleXEnd:spacing / 128,
                        scaleYStart:L.width * widthMult / 64,
                        scaleYEnd:L.width * widthMult / 64,
                        opacityStart:0, opacityEnd:0,
                        colorStart:tint, colorEnd:tint,
                        onUpdate:function(pp) {
                            var scroll = (pp.age * scrollSpeed) % spacing;
                            var d = i * spacing + scroll;
                            var frac = d / L.len;
                            pp.x = L.from.x + L.dx * d;
                            pp.y = L.from.y + L.dy * d;
                            pp.rotation = L.angle;
                            pp.tint = tint;
                            var endFade = frac > 1 ? 0 :
                                Math.min(1, (1 - frac) * 6 + 0.25);
                            var flicker = 0.88 + 0.12 *
                                Math.sin(pp.age * 0.9 + i * 1.7);
                            pp.opacity = Math.round(opacity *
                                envelope(pp.age) * endFade * flicker);
                            var wob = 1 + 0.10 *
                                Math.sin(pp.age * 0.7 + i);
                            pp.startScaleY = pp.endScaleY =
                                L.width * widthMult * wob / 64;
                        }});
                    if (p) L.particles.push(p);
                })(i);
            }
        }
        layer(1.9, 150, L.tint, 7);          // halo
        layer(0.85, 255, 0xffffff, 11);      // white core
        // Origin + impact caps, life = duration.
        [L.from, L.to].forEach(function(pt, idx) {
            var cap = L.pc.spawn({
                image:'laser_cap', x:pt.x, y:pt.y, life:duration,
                layer:'overlay', space:L.space, blend:'add', tag:L.tag,
                priority:opts.priority || 'high', fieldResponse:0,
                scaleStart:L.width / 26, scaleEnd:L.width / 26,
                opacityStart:0, opacityEnd:0,
                colorStart:idx ? 0xffffff : L.tint,
                colorEnd:idx ? 0xffffff : L.tint,
                onUpdate:function(pp) {
                    pp.opacity = Math.round(235 * envelope(pp.age) *
                        (0.9 + 0.1 * Math.sin(pp.age * 1.1 + idx * 2)));
                    pp.tint = idx ? 0xffffff : L.tint;
                }});
            if (cap) L.particles.push(cap);
        });
        // Continuous splash while firing.
        var ctrl = L.pc.spawn({
            image:'glow', x:L.to.x, y:L.to.y, life:duration,
            layer:'overlay', space:L.space, blend:'add', tag:L.tag,
            priority:opts.priority || 'high', fieldResponse:0,
            scaleStart:0.01, scaleEnd:0.01, opacityStart:0, opacityEnd:0,
            onUpdate:function(pp) {
                if (pp.age > 6 && pp.age < duration - 8 && pp.age % 3 === 0)
                    laserSplash(L, 3, 0.85);
            }});
        if (ctrl) L.particles.push(ctrl);
        laserAudio(L, 105);
        return {name:'continuous_laser', tag:L.tag, fields:[],
            particles:L.particles, duration:duration, active:true,
            getSplashCount:function() { return L.splashCount; }};
    }

    function registerAll(force) {
        var pc = core();
        if (!pc || (_registered && !force)) return false;
        var defs = definitions();
        for (var name in defs) {
            if (Object.prototype.hasOwnProperty.call(defs, name)) pc.registerPreset('particlepreset_' + name, defs[name]);
        }
        if (pc.preloadImages) pc.preloadImages(TEXTURES);
        _registered = true;
        return true;
    }
    function list() {
        var out = [], defs = definitions();
        for (var name in defs) if (Object.prototype.hasOwnProperty.call(defs, name)) out.push(name);
        out.sort();
        return out;
    }
    function normalize(name) { return String(name || '').replace(/^particlepreset_/, ''); }
    function spawn(name, x, y, opts) {
        var pc = core(); if (!pc) return null;
        registerAll();
        var key = normalize(name);
        if (!definitions()[key]) { console.warn('[ParticlePresets] Unknown preset "' + name + '".'); return null; }
        if (key === 'soul_departure') {
            return spawnSoulDeparture(Number(x || 0), Number(y || 0),
                merge({tag:'particlepreset:soul_departure'}, opts || {}));
        }
        if (key === 'beam_sequence') {
            return spawnBeamSequence(Number(x || 0), Number(y || 0),
                merge({tag:'particlepreset:beam_sequence'}, opts || {}));
        }
        if (key === 'continuous_laser') {
            return spawnContinuousLaser(Number(x || 0), Number(y || 0),
                merge({tag:'particlepreset:continuous_laser'}, opts || {}));
        }
        if (key === 'magical_cast') {
            return spawnMagicalCast(Number(x || 0), Number(y || 0),
                merge({tag:'particlepreset:magical_cast'}, opts || {}));
        }
        var cfg = merge({x:Number(x || 0), y:Number(y || 0), tag:'particlepreset:' + key}, opts || {});
        if ((key === 'rain' || key === 'snow') && cfg.screenAnchor !== false) {
            cfg.x = ((typeof Graphics !== 'undefined' && Graphics.width) ? Graphics.width : 960) * 0.5;
            cfg.y = -8;
        }
        var preset = pc.getPreset ? pc.getPreset('particlepreset_' + key) : null;
        if (cfg.audio === false) cfg.audio = null;
        var emitter = pc.createEmitter('particlepreset_' + key, cfg);
        if (emitter && cfg.audio !== false && preset && preset.audio && pc.playAudioCue) {
            pc.playAudioCue(cfg.audio || preset.audio, {x:cfg.x, y:cfg.y, space:preset.space}, 'impact');
        }
        return emitter;
    }
    function start(name, x, y, opts) {
        var key = normalize(name);
        var tag = (opts && opts.tag) || ('particlepreset:' + key + ':' + Math.floor(Math.random() * 1000000000));
        var emitter = spawn(name, x, y, merge(opts || {}, {tag:tag}));
        if (!emitter) return null;
        var handle = {name:key, tag:tag, emitters:[emitter], fields:emitter.fields || [],
            stop:function() { return stop(handle); }};
        _handles.push(handle);
        return handle;
    }
    function stop(handleOrTag) {
        var pc = core(); if (!pc) return false;
        var stopped = false;
        for (var i = _handles.length - 1; i >= 0; i--) {
            var h = _handles[i];
            if (h === handleOrTag || h.tag === handleOrTag || h.name === handleOrTag) {
                for (var e = 0; e < h.emitters.length; e++) pc.stopEmitter(h.emitters[e], true);
                pc.killByTag(h.tag);
                _handles.splice(i, 1);
                stopped = true;
            }
        }
        if (!stopped && typeof handleOrTag === 'string') {
            pc.killByTag(handleOrTag);
            pc.killByTag('particlepreset:' + normalize(handleOrTag));
            stopped = true;
        }
        return stopped;
    }

    registerAll();
    window.ParticlePresets = {
        _installed:true, registerAll:registerAll, list:list, spawn:spawn,
        start:start, stop:stop, textures:TEXTURES.slice(),
        getSoulBudgetState:getSoulBudgetState,
        SOUL_DEPARTURE_FRAMES:SD_TOTAL_FRAMES
    };
})();
