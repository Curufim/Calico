/*:
 * @plugindesc v2.5.13 General particle presets: weather, ambience, residue, fields, collision, depth, seeds and opt-in audio.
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
 * Snow is screen weather: it always anchors at the top edge,
 * regardless of the supplied x/y, unless opts.screenAnchor is false.
 * magical_cast is a sequenced cast hexagram (hexagram frames 0-18
 * flipbook, frame 18 frozen while frame 19 fades in behind it, frame
 * 18 spinning CCW with accelerating speed for 60f, then dissolving as
 * the shard ring and motes are absorbed into the battler and frame 19
 * fades out; 140f total, normal blend, Magic1 SE + soft Flash1 tick
 * at the 112f casting-row end) rendered behind character sprites with
 * an inner glow and a shockwave ring. No element tint on the preset:
 * only the 8-shard ring carries the element, one shard texture
 * repeated around the ring (fire shard_a, water shard_b, earth
 * shard_c, air shard_a, arcane shard_b, physical shard_c) tinted in
 * P5 palette colors. BattleEngine plays it automatically for $magical
 * skills, element read from the skill tag. Target a battler with
 * opts.battler, a map character with opts.character, or a sprite
 * directly with opts.sprite; on maps it defaults behind the player
 * sprite, in battle behind battler sprites via the ground layer.
 * opts.scale is a size multiplier, audio:false silences it.
 *
 * beam_sequence is a sequenced preset (manual, plus BattleEngine
 * skill hookup via the $beam_sequence skill note tag, spawning
 * from caster to each target); continuous_laser is manual only.
 * Both use live-tracked origin/target endpoints via from/to
 * points, characters, battlers or sprites, unique tag per
 * instance, handle {active,stop(),getSplashCount(),getParticles()}.
 * See ParticlesTutorial.txt laser section for options and clamps.
 *
 * teleport_out / teleport_in / teleport are manual sequenced
 * presets (no skill hookup): 70f per phase by default
 * (60f visible effect + 10f character-invisible hold). Departure
 * contracts a foot ring, raises a cyan light column, spirals motes
 * inward and upward and ends in a flash implosion; arrival mirrors
 * it (expanding ring, descending column, outward spiral, settle).
 * Combined teleport runs out, fires opts.onMidpoint at the phase
 * boundary, then runs in at opts.to / opts.toX+opts.toY. Passing
 * opts.character / opts.battler / opts.sprite also fades and
 * vertically stretches that sprite (restored at the end).
 * See ParticlesTutorial.txt teleport section for options.
 *
 * helix_rise is a sequenced preset (manual, plus BattleEngine
 * skill hookup via the $helix_rise skill note tag): two
 * green particles (#38b764 / #a7f070) travel upward from
 * opposite sides of a 128px-wide base along the exact narrowing
 * double-helix paths, each leaving a strong continuous tapered
 * ribbon trail (the pixie_fire_dash missile-tail construction:
 * merged prebuilt strip paths with shared boundaries, soft
 * outer/mid/core/white passes) sampled from chained quadratic
 * Bezier spans, never sampled segment sprites. They touch at the top 144px above the spawn
 * point after 120f, and burst into 24 motes. The motes flare
 * outward, curve back along quadratic Bezier paths into the
 * battler center, shrink, and are absorbed there (216f total).
 * The
 * bottom end of each line trails off snake-style, fading through
 * white (#f4f4f4) to transparent as the lines lengthen; the
 * touch explosion fades both lines out completely. Rendered
 * line core tapers ~4.5px at the base to ~1.5px at the touch
 * point (preferred thinner read; see helix_segment note in
 * spawnHelixRise). x/y is the base center; the touch point is
 * x, y-144. A soft Ice5 chime marks the touch (maxConcurrent
 * 2); audio:false silences it.
 * See ParticlesTutorial.txt helix_rise section for options.
 *
 * tri_slash is a sequenced preset (manual, plus BattleEngine
 * skill hookup via the $tri_slash skill note tag, spawning at
 * each target's frame center in screen space): 3 straight
 * slashes (slash_straight) same size, different angles, loosely
 * overlapping the spawn center, drawn in sequence at equal
 * interval (default starts 0/24/48f, draw 12f, hits 12/36/60f;
 * $multihit:[3:0.34, 9:0.33, 15:0.33] lands damage on the hit
 * frames). Each slash is 16 texture segments: a fast stroke
 * head reveals it start-to-finish, then immediately on draw
 * completion a soft fade front travels the same direction
 * over 20f, independent of the next slash (total 80f).
 * Slash1 SE per slash, pitch rising 100/112/125.
 * Manual spawn may anchor via opts.targetBattler/battler
 * or targetSprite/sprite (sprite frame center, screen space)
 * or targetCharacter/character (world space). The anchor
 * center is re-resolved every frame and the whole sequence
 * follows its delta from the spawn center (opts.track:false
 * pins it); a vanished anchor freezes the last delta.
 * See ParticlesTutorial.txt tri_slash section for options.
 *
 * holy_wings is a sequenced preset (manual, plus BattleEngine
 * $holy_wings hookup at each target's feet): 150f total.
 * Authored 8-frame holy_wings_sheet wings start closed/down
 * and spread slowly and softly to full span while rising
 * slightly higher than the former pair (hit 54f); loosened
 * feathers and wing-height sparkles
 * drift/fall gently (hit 96f), then all fades by 150f.
 * $multihit:[13.5:0.5, 24:0.5] lands
 * damage/healing on the hit frames. Saint1/Bell2/Heal2 cues;
 * audio:false silences. See ParticlesTutorial.txt holy_wings.
 *
 * Presets: snow, waterfall_mist, torch, chimney_smoke, pollen,
 * fireflies, dust_shaft, dust_puff, magical_cast, leaf_drift,
 * poison_bubbles, shadow_smoke, ground_splash, impact_sparks,
 * impact_spark, heal_motes, poison_motes, drain_health,
 * pixie_glyph_glow,
 * guard_spark, death_residue,
 * residue_heal, soul_departure, pixie_beneficial_dash,
 * pixie_fire_dash, pixie_chain_heal, pixie_revive,
 * pixie_prismatic_barrage, pixie_prismatic_missile,
 * pixie_mote_evaporate, pixie_fireworks, pixie_hide, pixie_show,
 * pixie_loop. The pixie battle presets are battle-end residue:
 * defeat waits 20f in PixieBattle, then the sprite collapses
 * to a mote and pixie_mote_evaporate (84f) carries it upward;
 * victory travels the mote rightward in small arcs along a
 * strip slightly above screen middle, spawning pixie_fireworks
 * exactly once (64f), fading near the right edge. Manual spawn:
 * ParticlePresets.spawn('pixie_mote_evaporate', x, y,
 *   {space:'screen'}); ParticlePresets.spawn('pixie_fireworks',
 *   x, y, {space:'screen', colorStart:0x41a6f6});
 * audio:false silences fireworks.
 * pixie_beneficial_dash is the support sequence (120f,
 * impact 42f): PixieBattle moves the sprite backward facing
 * away 0-22f, shoots it to the first target 22-42f; this
 * preset supplies anticipation motes, a long element-colored
 * tail sampled along the exact backtrack/shoot path, the
 * beneficial explosion at 42f, mote residue during the
 * 42-72f delay, and converging reform motes 72-102f at the
 * home position, settling by 120f. Skill hookup:
 * $pixie_beneficial_dash. Element auto-reads Pixie's selected
 * element (neutral for fallback); $element:<name> overrides.
 * Manual: ParticlePresets.spawn('pixie_beneficial_dash',
 * homeX, homeY, {space:'screen',
 * element:'water'|'earth'|'fire'|'none', targetX:x,
 * targetY:y}); audio:false silences its cues.
 * pixie_fire_dash is the matching missile sequence (120f,
 * impact 42f): Pixie stays home and transforms 0-24f into
 * the exact prismatic-barrage missile (pointy flame head,
 * Quadratic Bezier arc, seamless tapered ribbon tail),
 * launches at 24f, impacts at 42f, then reforms at home
 * 72-102f and settles by 120f. Skill hookup:
 * $pixie_fire_dash, same automatic element reading. Manual:
 * ParticlePresets.spawn('pixie_fire_dash', homeX, homeY,
 * {space:'screen', element:'fire', targetX:x, targetY:y});
 * audio:false silences.
 * pixie_chain_heal starts with the exact beneficial dash to
 * the first ally (impact/heal 42f), then zaps in 8f to each
 * next ally every 20f (62f, 82f, ...), leaving a long tail
 * and a soft element connection that holds until the next
 * jump and then fades. After the last arrival it keeps the
 * beneficial 30f residue, 30f reform and 18f settle. Skill
 * hookup: $pixie_chain_heal on an all-ally heal; PixieBattle
 * orders living non-full allies by ascending current HP and
 * BattleEngine lands each formula heal on arrival. Manual:
 * ParticlePresets.spawn('pixie_chain_heal', homeX, homeY,
 * {space:'screen', element:'water',
 * targets:[{x:x1,y:y1},{x:x2,y:y2}]}); audio:false silences.
 * pixie_revive is the long revive sequence (378f, revive
 * 294f): exact beneficial dash to the dead ally at 42f,
 * Pixie collapses into a pulsating orb emanating energy
 * one z-layer above the plant while the screen darkens,
 * and the authored
 * pixie_growing_plant sheet (8 frames, 128x128 cells)
 * grows in place from 66f, one frame every 24f, with the
 * lower stem anchored in the battler upper middle. Every
 * growth frame pulses around that stem base; even frames
 * release exact 1px particles at pulse peak. The full
 * plant grays out slowly (258-294f), the ally revives at
 * 1 HP, and the gray plant dissolves upward slowly
 * (294-378f) as the screen undarkens. Pixie reforms home
 * 330-360f, settles 378f.
 * Skill hookup: $pixie_revive on a revive skill. Element
 * auto-reads as above and defaults to earth presentation.
 * Manual: ParticlePresets.spawn('pixie_revive', homeX, homeY,
 * {space:'screen', element:'earth', targetX:x, targetY:y});
 * audio:false silences Wind/Saint/Heal cues.
 * pixie_prismatic_barrage is the fire tier-2 sequence
 * (126f): Pixie stays home and collapses into a white major
 * orb, which breaks apart 12-24f into red/blue/green minor
 * orbs in the charge-dot triangle (water top, earth lower
 * left, fire lower right). Each minor orb disappears as it
 * spawns its pointy elemental missile at 24/42/60f. Each
 * fireball travels 18f on a shallow arc with a long seamless
 * tapered ribbon tail joined under its flame head, then
 * bursts with an element ring at 42/60/78f. BattleEngine
 * polls living enemies at each launch and chooses uniformly
 * at random, repeats allowed; fire/water/earth order is
 * shuffled. Skill hookup: $pixie_prismatic_barrage.
 * Manual: ParticlePresets.spawn('pixie_prismatic_barrage',
 * homeX, homeY, {space:'screen',
 * targets:[{x:x1,y:y1},{x:x2,y:y2},{x:x3,y:y3}]});
 * one target point repeats for all three shots;
 * elements:['fire','water','earth'] fixes manual order;
 * audio:false silences cues. pixie_prismatic_missile is the
 * single-shot component BattleEngine spawns after polling.
 * pixie_hide / pixie_show / pixie_loop are map sequences
 * (150f / 240f / 270f), sequenced with the PixieMap sprite:
 * hide backtracks away from the actor, slingshots into the
 * actor sprite center, bursts into motes that scatter, gather
 * back into a pulsating orb, then fade; show fades that orb in
 * at the actor center, sends motes out in a noisy circle,
 * bursts Pixie out on a slightly larger, slower spiral, and
 * settles at the follower home; loop flies three circles over
 * the actor head showering stars, then settles home. Manual:
 * ParticlePresets.spawn('pixie_hide', followerX, followerY,
 * {space:'world', element:'water'|'earth'|'fire',
 * actorX:x, actorY:y, homeX:x, homeY:y}); same options for
 * pixie_show / pixie_loop. PixieMap.show()/hide()/loop() and
 * the PixieShow / PixieHide / PixieLoop plugin commands drive
 * sprite + preset together; audio:false silences cues.
 * soul_departure is a sequenced soul-release burst for defeated
 * enemies: all three mote variations spawn inside a central 16x16px
 * area around one bright core light, normal blend, each mote keeping
 * one faint pastel rainbow color for its whole life, drifting upward
 * a short distance on individual widening x*sin(x)-like curves,
 * slow at first then gently less slow, leaving visible residue. The bright core anchors the center
 * and fades out as the last motes leave. 240 frames total, no SE. BattleDeathAnim plays it automatically on enemy/boss death
 * and holds the battle end sequence until it completes. opts.count,
 * opts.scale, opts.duration (total frames), opts.tint (single-color
 * override), opts.seed, opts.tag and opts.boss (brighter core,
 * longer residue) are supported. Simultaneous
 * bursts share 72% of the particle pool (residue trails scale down
 * first); a single normal burst is unchanged, boss residue cap 14.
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
        'ring_flip','splash_flip','rune_flip','hexagram','slash_straight','helix_segment',
        'impact_star','wing_left','wing_right','holy_wings_sheet',
        'feather_ray',
        'cross_sparkle'];
    // N95: claw_rake / pierce_lance stay registered as known
    // textures in ParticleCore (future punch/pierce presets) but
    // are not preloaded here while no preset uses them.
    var _registered = false;
    var _handles = [];

    function core() { return window.ParticleCore || null; }
    function merge(base, extra) {
        var out = {}, k;
        for (k in base) if (Object.prototype.hasOwnProperty.call(base, k)) out[k] = base[k];
        if (extra) for (k in extra) if (Object.prototype.hasOwnProperty.call(extra, k)) out[k] = extra[k];
        return out;
    }
    // Prebuilt ribbon strips (helix_rise + prismatic missile):
    // one merged PIXI.Strip triangle path per soft pass, with
    // the longitudinal alpha/color profile baked once into a
    // cached 256x16 gradient texture (u = reveal parameter,
    // v = cross-section with a narrow soft edge). Per frame
    // only preallocated vertex/uv arrays are rewritten; no
    // Graphics clear, polygon triangulation, or geometry
    // rebuild. Textures are shared across instances by
    // kind/color/alpha and never redrawn.
    var _ribbonTextures = {};
    var _ribbonTextureCount = 0;
    function ribbonTexture(kind, color, alpha) {
        if (typeof PIXI === 'undefined' || !PIXI.Strip ||
                !PIXI.Texture || typeof Bitmap === 'undefined')
            return null;
        var key = kind + '|' + color + '|' + alpha;
        var cached = _ribbonTextures[key];
        if (cached) return cached;
        var bmp = new Bitmap(256, 16);
        bmp.smooth = true;
        var ctx = bmp._context;
        if (!ctx || !ctx.createImageData) return null;
        var img = ctx.createImageData(256, 16);
        var data = img.data;
        for (var px = 0; px < 256; px++) {
            var u = px / 255;
            var a, col = color;
            if (kind === 'helix') {
                a = alpha * Math.pow(u, 0.8);
                col = helixMixTint(color, 0xf4f4f4,
                    Math.pow(1 - u, 2) * 0.92);
            } else {
                a = alpha * Math.pow(u, 1.25);
            }
            var r = (col >> 16) & 255;
            var g = (col >> 8) & 255;
            var b = col & 255;
            for (var py = 0; py < 16; py++) {
                var t = Math.abs((py + 0.5) / 16 - 0.5) * 2;
                var edge = t <= 0.88 ? 1 :
                    Math.max(0, (1 - t) / 0.12);
                var o = (py * 256 + px) * 4;
                data[o] = r;
                data[o + 1] = g;
                data[o + 2] = b;
                data[o + 3] = Math.round(255 * a *
                    Math.sqrt(edge));
            }
        }
        ctx.putImageData(img, 0, 0);
        if (bmp._setDirty) bmp._setDirty();
        // Additive blend is SRC_ALPHA: texture RGB must stay
        // unpremultiplied so contribution = color * alpha,
        // matching the former Graphics fill exactly.
        if (bmp.baseTexture)
            bmp.baseTexture.premultipliedAlpha = false;
        var texture = new PIXI.Texture(bmp.baseTexture);
        var entry = {bitmap:bmp, texture:texture};
        if (_ribbonTextureCount < 96) {
            _ribbonTextures[key] = entry;
            _ribbonTextureCount++;
        }
        return entry;
    }
    function makeRibbonStrip(texture, maxPoints) {
        var strip = new PIXI.Strip(texture);
        strip.vertices = new PIXI.Float32Array(maxPoints * 4);
        strip.uvs = new PIXI.Float32Array(maxPoints * 4);
        strip.indices = new PIXI.Uint16Array(maxPoints * 2);
        for (var i = 0; i < maxPoints * 2; i++)
            strip.indices[i] = i;
        if (PIXI.BLEND_MODES)
            strip.blendMode = PIXI.BLEND_MODES.ADD;
        strip.alpha = 0;
        strip.visible = false;
        strip.zIndex = 0;
        return strip;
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
            snow: {images:['snow_a','snow_b'],layer:'overlay',space:'screen',interval:3,burstCount:2,
                duration:-1,maxParticles:130,shape:'rect',width:1000,height:20,lifeMin:480,lifeMax:760,
                vxMin:-0.25,vxMax:0.45,vyMin:0.55,vyMax:1.15,waveAmp:14,waveFreq:0.018,
                scaleStart:0.35,scaleEnd:0.5,opacityStart:190,opacityEnd:150,depthScale:[0.55,1.15],depthOpacity:[0.45,1]},
            waterfall_mist: {images:['smoke_a','smoke_b','smoke_c','droplet_a'],layer:'world',space:'world',
                blend:'screen',interval:4,burstCount:3,duration:-1,maxParticles:90,shape:'rect',width:128,height:24,
                lifeMin:80,lifeMax:160,vxMin:-0.35,vxMax:0.35,vyMin:-0.65,vyMax:-0.15,
                scaleStart:0.58,scaleEnd:1.5,opacityStart:95,opacityEnd:0,colorStart:0xe2f1fe,colorEnd:0x71b2e6,
                fields:[{type:'turbulence',radius:128,strength:0.025}]},
            torch: {images:['flame_a','flame_b','ember_a','ember_b'],layer:'world',space:'world',blend:'add',
                interval:2,burstCount:3,duration:-1,maxParticles:80,shape:'circle',radius:10,
                lifeMin:28,lifeMax:62,vxMin:-0.25,vxMax:0.25,vyMin:-1.25,vyMax:-0.55,
                scaleStart:0.45,scaleEnd:0.10,opacityStart:210,opacityEnd:0,
                colorStart:0xfce2b3,colorMid:0xf66433,colorEnd:0x752105,
                trail:{interval:3,life:16,images:['smoke_a','smoke_b'],opacityStart:55,opacityEnd:0,scaleStart:0.28,scaleEnd:0.64},
                shadow:{image:'glow',offsetY:17,scaleX:1.15,scaleY:0.26,opacity:70,tint:0x000000},audio:{spawn:'Fire1',travel:'Fire2',volume:24,pitch:96,pitchVar:8,cooldown:120,travelInterval:150,maxConcurrent:1}},
            chimney_smoke: {images:['smoke_a','smoke_b','smoke_c'],imageMode:'cycle',layer:'world',space:'world',
                interval:7,burstCount:2,duration:-1,maxParticles:70,shape:'circle',radius:10,
                lifeMin:150,lifeMax:260,vxMin:0.18,vxMax:0.55,vyMin:-0.85,vyMax:-0.45,
                scaleStart:0.55,scaleEnd:2.1,opacityStart:105,opacityEnd:0,
                colorStart:0xd2dce2,colorMid:0x7993a8,colorEnd:0x3a4661,depthSort:true},
            pollen: {images:['mote','mote_a','mote_b'],layer:'world',space:'world',blend:'add',
                interval:6,burstCount:2,duration:-1,maxParticles:75,shape:'rect',width:420,height:240,
                lifeMin:180,lifeMax:340,vxMin:-0.18,vxMax:0.3,vyMin:-0.12,vyMax:0.18,waveAmp:9,waveFreq:0.02,
                scaleStart:0.28,scaleEnd:0.42,opacityStart:130,opacityEnd:80,colorStart:0xfce4bb,colorEnd:0xe1a336,
                depthSort:true,depthScale:[0.6,1.15],depthOpacity:[0.5,1]},
            fireflies: {images:['mote','mote_a','mote_b'],layer:'world',space:'world',blend:'add',
                interval:10,burstCount:1,duration:-1,maxParticles:42,shape:'rect',width:520,height:300,
                lifeMin:220,lifeMax:420,vxMin:-0.28,vxMax:0.28,vyMin:-0.2,vyMax:0.2,waveAmp:18,waveFreq:0.025,
                scaleStart:0.32,scaleEnd:0.45,opacityStart:40,opacityEnd:40,opacityPulseAmp:150,opacityPulseFreq:0.055,
                colorStart:0xc6fb9e,colorEnd:0x71ce2b,depthSort:true},
            dust_shaft: {images:['mote','mote_a','dust_a','dust_b'],layer:'overlay',space:'screen',blend:'screen',
                interval:5,burstCount:2,duration:-1,maxParticles:80,shape:'rect',width:260,height:420,
                lifeMin:200,lifeMax:380,vxMin:0.05,vxMax:0.28,vyMin:0.08,vyMax:0.3,
                scaleStart:0.25,scaleEnd:0.5,opacityStart:95,opacityEnd:45,colorStart:0xfce7c3,colorEnd:0xd9a242},
            // One short initial burst (BattleDashFX dash start);
            // fixed origin, backward drift supplied by caller.
            // Peak opacity 190: 120 read too faint against bright
            // battlebacks; still under the A12 secondary body cap.
            dust_puff: {images:['dust_a','dust_b'],imageMode:'random',
                layer:'world',space:'screen',blend:'normal',
                interval:2,burstCount:5,duration:7,maxParticles:20,
                shape:'rect',width:56,height:54,lifeMin:30,lifeMax:44,
                vxMin:-1.25,vxMax:-0.35,vyMin:0.04,vyMax:0.30,
                damping:0.94,gravityY:0.004,rotation:0,
                rotMin:-35,rotMax:35,vRotMin:-0.45,vRotMax:0.45,
                scaleStart:0.34,scaleEnd:0.92,
                opacityStart:190,opacityEnd:0,
                colorStart:0x94b0c2,colorEnd:0x566c86,
                priority:'low',fieldResponse:0},
            leaf_drift: {images:['leaf','leaf_a','leaf_b','leaf_c'],layer:'world',space:'world',
                interval:12,burstCount:2,duration:-1,maxParticles:48,shape:'rect',width:480,height:68,
                lifeMin:220,lifeMax:380,vxMin:0.45,vxMax:1.05,vyMin:0.18,vyMax:0.55,waveAmp:16,waveFreq:0.03,
                rotation:0,rotMin:-180,rotMax:180,vRotMin:-2.4,vRotMax:2.4,
                scaleStart:0.44,scaleEnd:0.52,opacityStart:210,opacityEnd:170,
                colorStart:0xb2ec86,colorMid:0x72c533,colorEnd:0x44781d,depthSort:true,
                shadow:{image:'glow',offsetY:21,scaleX:0.64,scaleY:0.20,opacity:65}},
            poison_bubbles: {images:['bubble_a','bubble_b','orb_a'],layer:'world',space:'world',blend:'screen',
                interval:7,burstCount:2,duration:-1,maxParticles:48,shape:'rect',width:180,height:30,
                lifeMin:70,lifeMax:150,vxMin:-0.2,vxMax:0.2,vyMin:-0.75,vyMax:-0.3,
                scaleStart:0.35,scaleEnd:0.75,opacityStart:165,opacityEnd:0,
                colorStart:0xc6fb9e,colorMid:0x76d72c,colorEnd:0x18582e,
                subEmitters:[{trigger:'death',count:3,probability:0.55,config:{images:['splash_a','splash_b'],life:20,scaleStart:0.3,scaleEnd:0.65,opacityStart:130,opacityEnd:0}}]},
            shadow_smoke: {images:['smoke_a','smoke_b','smoke_c','mote_b'],layer:'world',space:'world',blend:'multiply',
                interval:6,burstCount:2,duration:-1,maxParticles:65,shape:'circle',radius:95,
                lifeMin:140,lifeMax:260,vxMin:-0.28,vxMax:0.28,vyMin:-0.35,vyMax:0.05,
                scaleStart:0.8,scaleEnd:1.9,opacityStart:120,opacityEnd:0,
                colorStart:0x556b85,colorMid:0x2b376a,colorEnd:0x0c0d17,depthSort:true},
            ground_splash: {images:['droplet_a','droplet_b','splash_a','splash_b'],layer:'world',space:'world',blend:'screen',
                interval:999,burstCount:26,duration:2,maxParticles:40,lifeMin:24,lifeMax:48,
                speedMin:1.2,speedMax:3.4,angleMin:-155,angleMax:-25,gravityY:0.14,
                scaleStart:0.45,scaleEnd:0.7,opacityStart:210,opacityEnd:0,
                colorStart:0xe2f1fe,colorEnd:0x3693dd,depthSort:true,
                collide:{response:'splash',cooldown:5},
                subEmitters:[{trigger:'collision',count:1,config:{image:'ring_a',life:22,scaleXStart:0.3,scaleXEnd:1.1,scaleYStart:0.12,scaleYEnd:0.4,opacityStart:150,opacityEnd:0,blend:'screen'}}],audio:{spawn:'Splash',impact:'Water1',collision:'Splash',volume:48,pitch:100,pitchVar:8,cooldown:30,maxConcurrent:2}},
            impact_sparks: {images:['spark_a','spark_b','spark_c','shard_a'],layer:'world',space:'world',blend:'add',
                interval:999,burstCount:30,duration:2,maxParticles:48,lifeMin:20,lifeMax:46,
                speedMin:1.6,speedMax:4.6,angleMin:0,angleMax:360,gravityY:0.09,damping:0.985,
                scaleStart:0.5,scaleEnd:0.12,opacityStart:255,opacityEnd:0,
                colorStart:0xf4f4f4,colorMid:0xf8bb51,colorEnd:0xb4360c,
                trail:{interval:2,life:12,opacityStart:130,opacityEnd:0,scaleStart:0.35,scaleEnd:0.05},audio:{spawn:'Crash',impact:'Explosion1',volume:52,pitch:104,pitchVar:8,cooldown:30,maxConcurrent:2}},
            // Sequenced secondary battle feedback (spawnSecondaryFx);
            // body spread derives from visible alpha bounds inside
            // commonly 128x128 frames; entries register names/list.
            impact_spark: {images:['spark_a','spark_b','spark_c','shard_a','mote_a','impact_star'],
                layer:'overlay',space:'screen',blend:'add',interval:999,burstCount:1,
                duration:32,maxParticles:14,life:32,scaleStart:0.4,scaleEnd:0.1,
                opacityStart:220,opacityEnd:0,colorStart:0xffcd75,colorEnd:0xef7d57,
                priority:'low',fieldResponse:0},
            heal_motes: {images:['mote','mote_a','mote_b','star_b','star_a',
                    'petal_a','petal_b','ring_a','glow'],
                layer:'overlay',space:'screen',blend:'add',interval:999,burstCount:1,
                duration:96,maxParticles:14,life:96,scaleStart:0.36,scaleEnd:0.58,
                opacityStart:200,opacityEnd:0,colorStart:0xa7f070,colorEnd:0x38b764,
                priority:'low',fieldResponse:0},
            // Red descending counterpart to heal_motes. BattleStatus
            // spawns it on the poison turn-start damage tick.
            poison_motes: {images:['mote','mote_a','mote_b','bubble_a',
                    'bubble_b','droplet_a','droplet_b','ring_a','glow'],
                layer:'overlay',space:'screen',blend:'add',interval:999,burstCount:1,
                duration:96,maxParticles:14,life:96,scaleStart:0.36,scaleEnd:0.58,
                opacityStart:200,opacityEnd:0,colorStart:0xb13e53,colorEnd:0xb13e53,
                priority:'low',fieldResponse:0},
            // HP-drain transfer: BattleEngine spawns it only when
            // type-5 drain actually restores attacker HP. Motes
            // travel target -> attacker; arrivalFrame in the
            // returned handle times the green healed number.
            drain_health: {images:['drain_mote'],
                layer:'overlay',space:'screen',blend:'add',interval:999,burstCount:1,
                duration:40,maxParticles:20,life:40,scaleStart:1,scaleEnd:1,
                opacityStart:195,opacityEnd:0,colorStart:0x5d275d,colorEnd:0x5d275d,
                priority:'low',fieldResponse:0},
            // Soft colorless base glow for Pixie pie element glyphs.
            // PixiePartyMenu color-codes it per element and scales
            // interval/count/opacity/size by element tier 1/2/3.
            // Manual: ParticlePresets.start('pixie_glyph_glow', x, y,
            // {audio:false, colorStart:0x73eff7, colorMid:0x41a6f6,
            // colorEnd:0x3b5dc9}); stop the returned handle.
            pixie_glyph_glow: {images:['glow','mote_a','mote_b'],
                layer:'overlay',space:'screen',blend:'add',interval:16,
                burstCount:1,duration:-1,maxParticles:6,shape:'circle',
                radius:9,lifeMin:36,lifeMax:60,vxMin:-0.08,vxMax:0.08,
                vyMin:-0.16,vyMax:-0.02,scaleStart:0.35,scaleEnd:0.65,
                opacityStart:70,opacityEnd:0,colorStart:0xf4f4f4,
                colorMid:0xf4f4f4,colorEnd:0xf4f4f4,
                priority:'low',fieldResponse:0},
            guard_spark: {images:['spark_a','spark_b','spark_c','shard_c'],
                layer:'overlay',space:'screen',blend:'add',interval:999,burstCount:1,
                duration:26,maxParticles:10,life:26,scaleStart:0.35,scaleEnd:0.08,
                opacityStart:235,opacityEnd:0,colorStart:0x73eff7,colorEnd:0x41a6f6,
                priority:'low',fieldResponse:0},
            death_residue: {images:['mote','mote_a','mote_b','dust_a'],
                layer:'ground',space:'screen',blend:'normal',interval:999,burstCount:1,
                duration:300,maxParticles:18,life:300,scaleStart:0.35,scaleEnd:0.7,
                opacityStart:95,opacityEnd:0,colorStart:0x94b0c2,colorEnd:0x566c86,
                priority:'residue',fieldResponse:0},
            // Sequenced in spawnMagicalCast; this entry registers the name,
            // list() membership and phase-A config for validation.
            // frameCols 20 = authored flipbook frames, not
            // particle cutting (A25 audit 2026-12-24).
            magical_cast: {image:'hexagram',frameCols:20,frameRows:1,frameStart:0,frameEnd:18,
                frameMode:'once',animSpeed:0.475,
                layer:'ground',space:'world',blend:'normal',interval:999,burstCount:1,duration:2,
                maxParticles:1,life:140,scaleStart:1.5,scaleEnd:1.5,opacityStart:170,opacityEnd:170,
                colorStart:0xf4f4f4,colorEnd:0xf4f4f4,fieldResponse:0,
                audio:{spawn:'Magic1',volume:70,pitch:100,cooldown:0,maxConcurrent:2}},
            // Sequenced in spawnSoulDeparture; registers name/list and
            // base config for validation.
            soul_departure: {images:['mote','mote_a','mote_b'],imageMode:'cycle',
                layer:'overlay',space:'world',blend:'normal',interval:999,
                burstCount:29,duration:240,maxParticles:96,shape:'rect',
                width:16,height:16,lifeMin:110,lifeMax:190,
                vyMin:-1.5,vyMax:-0.5,scaleStart:0.48,scaleEnd:0.38,
                opacityStart:165,opacityEnd:0,fieldResponse:0},
            // Sequenced in spawnBeamSequence/spawnContinuousLaser;
            // duration is the nominal default total (incl. splash
            // tail), maxParticles the enforced concurrent cap, space
            // the no-endpoint-option default (inference overrides).
            beam_sequence: {images:['beam_a','laser_cap','spark_a'],layer:'overlay',space:'world',
                blend:'add',interval:999,burstCount:1,duration:106,maxParticles:160,
                life:14,scaleStart:1,scaleEnd:1,opacityStart:255,opacityEnd:255,
                colorStart:0xa3d4fb,colorEnd:0xa3d4fb,fieldResponse:0,
                audio:{spawn:'Flash1',volume:55,pitch:125,cooldown:0,maxConcurrent:3}},
            // Sequenced in spawnManaRefill; registers name/list.
            mana_refill: {images:['mote','mote_a','mote_b'],imageMode:'cycle',
                layer:'overlay',space:'screen',blend:'add',interval:999,
                burstCount:5,duration:48,maxParticles:5,life:48,
                scaleStart:0.30,scaleEnd:0.14,opacityStart:0,opacityEnd:0,
                colorStart:0xa3d4fb,colorEnd:0x349cee,fieldResponse:0,
                audio:{spawn:'Heal2',volume:26,pitch:118,cooldown:60,maxConcurrent:2}},
            continuous_laser: {images:['laser_segment','laser_cap','spark_a'],layer:'overlay',space:'world',
                blend:'add',interval:999,burstCount:1,duration:160,maxParticles:220,
                life:120,scaleStart:1,scaleEnd:1,opacityStart:255,opacityEnd:255,
                colorStart:0xa3d4fb,colorEnd:0xa3d4fb,fieldResponse:0,
                audio:{spawn:'Flash1',volume:55,pitch:105,cooldown:0,maxConcurrent:3}},
            // Sequenced in spawnTeleportPhase/spawnTeleport; registers
            // name/list and base config for validation. 70f per phase
            // (60f visible + 10f invisible hold).
            teleport_out: {images:['beam','ring_a','mote','mote_a','star_a','spark_a','glow','laser_cap'],
                layer:'overlay',space:'world',blend:'add',interval:999,
                burstCount:1,duration:70,maxParticles:90,life:70,
                scaleStart:1,scaleEnd:1,opacityStart:255,opacityEnd:0,
                colorStart:0x73eff7,colorEnd:0x41a6f6,fieldResponse:0,
                audio:{spawn:'Teleport',volume:60,pitch:112,cooldown:0,maxConcurrent:2}},
            teleport_in: {images:['beam','ring_a','mote','mote_a','star_a','spark_a','glow','laser_cap'],
                layer:'overlay',space:'world',blend:'add',interval:999,
                burstCount:1,duration:70,maxParticles:90,life:70,
                scaleStart:1,scaleEnd:1,opacityStart:0,opacityEnd:255,
                colorStart:0x73eff7,colorEnd:0x41a6f6,fieldResponse:0,
                audio:{spawn:'Absorb1',volume:60,pitch:88,cooldown:0,maxConcurrent:2}},
            teleport: {images:['beam','ring_a','mote','mote_a','star_a','spark_a','glow','laser_cap'],
                layer:'overlay',space:'world',blend:'add',interval:999,
                burstCount:1,duration:140,maxParticles:180,life:140,
                scaleStart:1,scaleEnd:1,opacityStart:255,opacityEnd:255,
                colorStart:0x73eff7,colorEnd:0x41a6f6,fieldResponse:0,
                audio:{spawn:'Absorb1',volume:60,pitch:112,cooldown:0,maxConcurrent:2}},
            // Sequenced in spawnHelixRise; registers name/list and
            // base config for validation. 216f total (120f rise +
            // 96f mote explosion), 144px tall, 128px base diameter.
            // Lines are strip ribbons, not particles; particle
            // count is motes (<=64) + flash + conductor.
            helix_rise: {images:['helix_segment','mote','mote_a','mote_b','glow'],
                layer:'overlay',space:'world',blend:'add',interval:999,
                burstCount:1,duration:216,maxParticles:72,life:216,
                scaleStart:1,scaleEnd:1,opacityStart:235,opacityEnd:0,
                colorStart:0x38b764,colorEnd:0xa7f070,fieldResponse:0,
                audio:{spawn:'Ice5',volume:50,pitch:100,cooldown:0,maxConcurrent:2}},
            // Sequenced in spawnTriSlash; 3 straight slashes at
            // equal interval, hit frames 12/36/60 default. N91:
            // duration/life/maxParticles describe the default
            // instance truthfully (80f total, +8f particle life,
            // 48 segments + 3 impact stars + 1 conductor);
            // spawnTriSlash re-registers these fields with the
            // actual timing when custom interval/draw/fade differ,
            // and each handle carries its own duration/hits.
            tri_slash: {images:['slash_straight','impact_star'],
                layer:'overlay',space:'world',blend:'normal',interval:999,
                burstCount:1,duration:80,maxParticles:52,life:88,
                scaleStart:1,scaleEnd:1,opacityStart:255,opacityEnd:0,
                colorStart:0xf4f4f4,colorEnd:0x73eff7,fieldResponse:0,
                audio:{spawn:'Slash1',volume:60,pitch:100,cooldown:0,maxConcurrent:3}},
            // Sequenced in spawnHolyWings; 150f total, hits
            // 54/96, 29 particles incl. conductor.
            holy_wings: {images:['holy_wings_sheet',
                'feather_ray','cross_sparkle','mote'],
                layer:'overlay',space:'world',blend:'normal',
                interval:999,burstCount:1,duration:150,
                maxParticles:29,life:158,scaleStart:1,scaleEnd:1,
                opacityStart:235,opacityEnd:0,
                colorStart:0xffcd75,colorEnd:0xf4f4f4,
                fieldResponse:0,
                audio:{spawn:'Saint1',volume:45,pitch:100,
                    cooldown:0,maxConcurrent:2}},
            // Pixie water/earth support dash: sequenced in
            // spawnPixieDash; 120f, impact 42f.
            pixie_beneficial_dash: {images:['mote','mote_a','mote_b',
                'star_b','spark_a','ring_a','glow'],
                layer:'overlay',space:'screen',blend:'add',
                interval:999,burstCount:1,duration:120,
                maxParticles:100,life:120,scaleStart:0.4,scaleEnd:0.1,
                opacityStart:220,opacityEnd:0,
                colorStart:0x41a6f6,colorMid:0x73eff7,
                colorEnd:0x3b5dc9,priority:'high',fieldResponse:0,
                audio:{spawn:'Heal2',volume:38,pitch:112,
                    cooldown:0,maxConcurrent:2}},
            // Pixie fire dash: sequenced in spawnPixieDash;
            // 120f, transform 0-24f, prismatic missile impact 42f.
            pixie_fire_dash: {images:['flame_a','flame_b',
                'ember_a','ember_b','spark_a','ring_a','ring_b',
                'glow','mote','mote_a','mote_b','star_b'],
                layer:'overlay',space:'screen',blend:'add',
                interval:999,burstCount:1,duration:120,
                maxParticles:120,life:120,scaleStart:0.4,scaleEnd:0.1,
                opacityStart:230,opacityEnd:0,
                colorStart:0xef7d57,colorMid:0xffcd75,
                colorEnd:0xb13e53,priority:'high',fieldResponse:0,
                audio:{spawn:'Fire2',volume:34,pitch:110,
                    cooldown:0,maxConcurrent:2}},
            // Pixie chain heal: sequenced in spawnPixieDash;
            // nominal three-ally duration 160f, hits 42/62/82f.
            pixie_chain_heal: {images:['mote','mote_a','mote_b',
                'star_b','spark_a','ring_a','glow'],
                layer:'overlay',space:'screen',blend:'add',
                interval:999,burstCount:1,duration:160,
                maxParticles:170,life:160,scaleStart:0.4,scaleEnd:0.1,
                opacityStart:220,opacityEnd:0,
                colorStart:0x41a6f6,colorMid:0x73eff7,
                colorEnd:0x3b5dc9,priority:'high',fieldResponse:0,
                audio:{spawn:'Heal2',volume:38,pitch:112,
                    cooldown:0,maxConcurrent:2}},
            // Pixie revive: sequenced in spawnPixieDash;
            // 378f, revive at 294f, authored growing-plant sheet.
            pixie_revive: {images:['vignette',
                'pixie_growing_plant','pixel','leaf_a','leaf_b',
                'leaf_c','mote','mote_a','mote_b','star_b','ring_a',
                'glow'],
                layer:'overlay',space:'screen',blend:'normal',
                interval:999,burstCount:1,duration:378,
                maxParticles:160,life:378,scaleStart:1,scaleEnd:1,
                opacityStart:240,opacityEnd:0,
                colorStart:0x38b764,colorMid:0xa7f070,
                colorEnd:0x257179,priority:'high',fieldResponse:0,
                audio:{spawn:'Wind1',volume:30,pitch:132,
                    cooldown:0,maxConcurrent:2}},
            // Pixie prismatic barrage: sequenced in
            // spawnPixiePrismaticBarrage; battle missiles are
            // spawned separately after launch-time polling.
            pixie_prismatic_barrage: {images:['glow',
                'mote','mote_a','star_b','ring_a','spark_a',
                'mote_b','ring_b'],
                layer:'overlay',space:'screen',blend:'add',
                interval:999,burstCount:1,duration:126,
                maxParticles:120,life:126,scaleStart:1,
                scaleEnd:1,opacityStart:240,opacityEnd:0,
                colorStart:0xf4f4f4,colorMid:0x73eff7,
                colorEnd:0xb13e53,priority:'high',
                fieldResponse:0,
                audio:{spawn:'Magic1',volume:32,pitch:118,
                    cooldown:0,maxConcurrent:2}},
            pixie_prismatic_missile: {images:['flame_a',
                'flame_b','mote_a','mote_b','glow',
                'ring_a','ring_b','spark_a','star_b'],
                layer:'overlay',space:'screen',blend:'add',
                interval:999,burstCount:1,duration:70,
                maxParticles:32,life:70,scaleStart:1,
                scaleEnd:1,opacityStart:240,opacityEnd:0,
                colorStart:0xef7d57,colorMid:0xffcd75,
                colorEnd:0xb13e53,priority:'high',
                fieldResponse:0},
            // Pixie defeat/escape: mote evaporates upward, 84f.
            // Sequenced sprite collapse lives in PixieBattle;
            // this preset is the particle evaporation itself.
            pixie_mote_evaporate: {images:['mote','mote_a','mote_b','glow'],
                layer:'overlay',space:'screen',blend:'add',
                interval:2,burstCount:3,duration:54,maxParticles:42,
                shape:'circle',radius:14,lifeMin:42,lifeMax:84,
                vxMin:-0.35,vxMax:0.35,vyMin:-1.15,vyMax:-0.45,
                waveAmp:9,waveFreq:0.035,damping:0.985,
                scaleStart:0.42,scaleEnd:0.08,
                opacityStart:210,opacityEnd:0,
                colorStart:0x73eff7,colorMid:0x41a6f6,colorEnd:0x29366f,
                priority:'low',fieldResponse:0},
            // Pixie victory: one firework burst, 64f, spawned
            // exactly once by PixieBattle during the mote's
            // rightward strip travel, tinted by dominant element.
            pixie_fireworks: {images:['spark_a','spark_b','spark_c','star_b','mote_a','mote','glow'],
                layer:'overlay',space:'screen',blend:'add',
                interval:999,burstCount:34,duration:2,maxParticles:44,
                shape:'circle',radius:4,lifeMin:30,lifeMax:64,
                speedMin:1.4,speedMax:4.2,angleMin:0,angleMax:360,
                gravityY:0.055,damping:0.972,
                scaleStart:0.5,scaleEnd:0.08,
                opacityStart:245,opacityEnd:0,
                colorStart:0xffcd75,colorMid:0xef7d57,colorEnd:0xb13e53,
                trail:{interval:2,life:12,opacityStart:120,opacityEnd:0,
                    scaleStart:0.3,scaleEnd:0.05},
                priority:'low',fieldResponse:0,
                audio:{spawn:'Explosion1',volume:34,pitch:122,
                    cooldown:0,maxConcurrent:3}},
            // Pixie map hide: sequenced in spawnPixieMapSequence;
            // 150f backtrack / slingshot / scatter / gather / orb.
            pixie_hide: {images:['mote','mote_a','mote_b','star_b','spark_a','ring_a','glow'],
                layer:'overlay',space:'world',blend:'add',
                interval:999,burstCount:1,duration:150,
                maxParticles:76,life:150,scaleStart:0.4,scaleEnd:0.1,
                opacityStart:220,opacityEnd:0,
                colorStart:0x41a6f6,colorMid:0x73eff7,
                colorEnd:0x3b5dc9,priority:'high',fieldResponse:0,
                audio:{spawn:'Wind1',volume:30,pitch:118,
                    cooldown:0,maxConcurrent:2}},
            // Pixie map show: sequenced in spawnPixieMapSequence;
            // 240f orb / noisy circle / burst / spiral / settle.
            pixie_show: {images:['mote','mote_a','mote_b','star_b','spark_a','ring_a','glow'],
                layer:'overlay',space:'world',blend:'add',
                interval:999,burstCount:1,duration:240,
                maxParticles:96,life:240,scaleStart:0.4,scaleEnd:0.1,
                opacityStart:220,opacityEnd:0,
                colorStart:0x41a6f6,colorMid:0x73eff7,
                colorEnd:0x3b5dc9,priority:'high',fieldResponse:0,
                audio:{spawn:'Heal2',volume:34,pitch:124,
                    cooldown:0,maxConcurrent:2}},
            // Pixie map loop: sequenced in spawnPixieMapSequence;
            // 270f approach / three head circles + star shower /
            // settle home.
            pixie_loop: {images:['star_a','star_b','cross_sparkle','mote','mote_a','glow'],
                layer:'overlay',space:'world',blend:'add',
                interval:999,burstCount:1,duration:270,
                maxParticles:80,life:270,scaleStart:0.4,scaleEnd:0.1,
                opacityStart:220,opacityEnd:0,
                colorStart:0xffcd75,colorMid:0x73eff7,
                colorEnd:0x41a6f6,priority:'high',fieldResponse:0,
                audio:{spawn:'Heal2',volume:30,pitch:136,
                    cooldown:0,maxConcurrent:2}},
            residue_heal: residue(['petal_a','petal_b','star_b','mote'],[0xf4f4f4,0xb2eec7,0x247941],{blend:'add'})
        };
    }

    // magical_cast timeline (frames @60fps, total 140), designed around
    // the BattleSprite casting row (8 frames x duration 14 = 112f):
    //   0-40   hexagram flipbook frames 0-18, freeze on frame 18;
    //          shard ring orbits CW outside, inner glow builds,
    //          motes disperse above the character layer
    //   40     frame 19 spawns behind frozen frame 18, fading in
    //   40-100 frame 18 (peak opacity 170) spins CCW 0.75 turn,
    //          angular velocity ramping
    //          up from slow (angle ~ t^2.2); shard ring counter-orbits
    //          and contracts, glow intensifies
    //   100-140 dissolve: frame 18 keeps turning, grows slightly and
    //          fades; shards and motes are absorbed into the battler
    //          center; frame 19 fades out behind; shockwave ring and
    //          soft Flash1 tick at 112f as casting ends
    // No element tint on the preset. Only the shard ring carries the
    // element: one shard texture repeated 8x, P5 palette tint.
    var MC_FLIP_FRAMES = 40, MC_SPIN_FRAMES = 60, MC_DISSOLVE_FRAMES = 40;
    var MC_FRAME18_OPACITY = 170; // reduced peak, frame 19 reads through
    var MC_SPIN_RADIANS = 1.5 * Math.PI; // 0.75 turn over the spin phase
    var MC_SHARDS = {
        fire:     {image:'shard_a', tint:0xef7d57},
        water:    {image:'shard_b', tint:0x3b5dc9},
        earth:    {image:'shard_c', tint:0x38b764},
        air:      {image:'shard_a', tint:0x94b0c2},
        physical: {image:'shard_c', tint:0x566c86},
        arcane:   {image:'shard_b', tint:0x5d275d}
    };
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
        var element = (typeof opts.element === 'string')
            ? opts.element.toLowerCase() : '';
        var shardDef = MC_SHARDS[element] || MC_SHARDS.arcane;
        var space = opts.space || 'world';
        var targetSprite = resolveBehindSprite(opts);
        var stopCued = false;
        var total = MC_FLIP_FRAMES + MC_SPIN_FRAMES + MC_DISSOLVE_FRAMES;
        var dissolveStart = MC_FLIP_FRAMES + MC_SPIN_FRAMES; // 100
        var NEUTRAL = 0xf4f4f4, GLOW_TINT = 0x73eff7;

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
        // Tiny MP motes above the character layer: disperse during
        // flip+spin (motion varies by element), then absorbed into
        // the battler center during the dissolve.
        function spawnMotes() {
            var motes = [];
            var seed = (opts.seed != null && isFinite(Number(opts.seed)))
                ? (Number(opts.seed) >>> 0) || 1 : 0;
            function rnd() {
                if (!seed) return Math.random();
                seed = (seed * 1664525 + 1013904223) >>> 0;
                return seed / 4294967296;
            }
            var COUNT = 20;
            for (var i = 0; i < COUNT; i++) {
                (function(i) {
                    var angle = (i / COUNT) * Math.PI * 2 + rnd() * 0.6;
                    var dist = (34 + rnd() * 30) * mult;
                    if (element === 'earth') dist *= 0.8;
                    if (element === 'physical') dist *= 1.35;
                    var delay = Math.floor((i / COUNT) * 40 + rnd() * 8);
                    var size = (0.10 + rnd() * 0.08) * mult;
                    var rise = 8 + rnd() * 8;
                    var absorbStart = dissolveStart + (i % 5) * 3;
                    var absorbDur = 24;
                    function dispersed(age) {
                        var t = Math.max(0, Math.min(1, (age - delay) / 55));
                        var ease = 1 - Math.pow(1 - t, 3);
                        var r = 6 * mult + dist * ease;
                        var ang = angle;
                        if (element === 'air') ang += 1.6 * ease;
                        var px = x + Math.cos(ang) * r;
                        var py = y + Math.sin(ang) * r * 0.82 - rise * ease;
                        if (element === 'fire') {
                            py -= 26 * mult * ease;
                            px += Math.sin(age * 0.5 + i * 1.7) * 2 * mult;
                        } else if (element === 'water') {
                            py += 12 * mult * ease;
                            px += Math.sin(t * Math.PI * 2 + i) * 4 * mult;
                        } else if (element === 'earth') {
                            py += 30 * mult * ease * ease;
                        }
                        return [px, py, ease];
                    }
                    var mote = pc.spawn({
                        image: (element === 'physical') ? 'shard_a'
                            : ((i % 2) ? 'mote_a' : 'mote_b'),
                        x: x, y: y, life: total,
                        layer: 'overlay', space: space,
                        blend: 'normal',
                        tag: tag, priority: opts.priority || 'high',
                        fieldResponse: 0,
                        scaleStart: size, scaleEnd: size,
                        opacityStart: 0, opacityEnd: 0,
                        colorStart: NEUTRAL, colorEnd: NEUTRAL,
                        onUpdate: function(p) {
                            enforceAbove(p);
                            if (p.age < delay) {
                                p.opacity = 0; p.x = x; p.y = y; return;
                            }
                            var pos = dispersed(p.age);
                            var scale = size, opacity;
                            if (element === 'fire') {
                                scale = size * (0.85 + 0.3 *
                                    Math.abs(Math.sin(p.age * 0.45 + i)));
                            } else if (element === 'physical') {
                                p.rotation = angle;
                            }
                            if (p.age < absorbStart) {
                                var fadeIn = Math.min(1, (p.age - delay) / 8);
                                opacity = 205 * fadeIn;
                                p.x = pos[0]; p.y = pos[1];
                            } else {
                                var k = Math.min(1,
                                    (p.age - absorbStart) / absorbDur);
                                var pull = k * k; // accelerate inward
                                var from = dispersed(absorbStart);
                                p.x = from[0] + (x - from[0]) * pull;
                                p.y = from[1] + (y - from[1]) * pull;
                                scale = size * (1 - 0.7 * k);
                                opacity = 205 * (1 - k * k);
                            }
                            if (element === 'physical') {
                                p.startScaleX = p.endScaleX = scale * 2.2;
                                p.startScaleY = p.endScaleY = scale * 0.55;
                            } else {
                                p.startScaleX = p.endScaleX = scale;
                                p.startScaleY = p.endScaleY = scale;
                            }
                            p.tint = NEUTRAL;
                            p.opacity = Math.round(Math.max(0,
                                Math.min(255, opacity)));
                        }
                    });
                    if (mote) { enforceAbove(mote); motes.push(mote); }
                })(i);
            }
            return motes;
        }
        // Supporting layers behind the character, same tag/cleanup:
        // hexagram frame 19 (behind frozen frame 18, fades in at the
        // freeze, fades out through the dissolve), inner glow, the
        // 8-shard element ring, and the 112f shockwave ring.
        function spawnSupport() {
            var extras = [];
            function support(image, size, update, extra) {
                var cfg = {
                    image: image, x: x, y: y, life: total,
                    layer: 'ground', space: space,
                    blend: 'normal',
                    tag: tag, priority: opts.priority || 'high',
                    fieldResponse: 0,
                    scaleStart: size, scaleEnd: size,
                    opacityStart: 0, opacityEnd: 0,
                    colorStart: NEUTRAL, colorEnd: NEUTRAL,
                    onUpdate: function(pp) { enforceBehind(pp); update(pp); }
                };
                if (extra) for (var k in extra) cfg[k] = extra[k];
                var p = pc.spawn(cfg);
                if (p) { enforceBehind(p); extras.push(p); }
                return p;
            }
            // Frame 19 behind frame 18.
            support('hexagram', 1.5 * mult, function(p) {
                var o;
                p.x = x; p.y = y; p.rotation = 0;
                if (p.age < MC_FLIP_FRAMES) o = 0;
                else if (p.age < dissolveStart) {
                    var t = Math.min(1, (p.age - MC_FLIP_FRAMES) / 18);
                    o = 255 * (1 - (1 - t) * (1 - t)); // fade in
                } else {
                    var d = (p.age - dissolveStart) / MC_DISSOLVE_FRAMES;
                    o = 255 * (1 - d * d); // fade out
                }
                p.startScaleX = p.endScaleX = 1.5 * mult;
                p.startScaleY = p.endScaleY = 1.5 * mult;
                p.tint = NEUTRAL;
                p.opacity = Math.round(Math.max(0, Math.min(255, o)));
            }, {frameCols: 20, frameRows: 1, frameIndex: 19});
            support('glow', 1.2 * mult, function(p) {
                var s, o;
                p.x = x; p.y = y; p.rotation = 0;
                if (p.age < MC_FLIP_FRAMES) {
                    var t = p.age / MC_FLIP_FRAMES;
                    s = 1.1 + 0.2 * t; o = 80 * t;
                } else if (p.age < dissolveStart) {
                    var u = (p.age - MC_FLIP_FRAMES) / MC_SPIN_FRAMES;
                    s = 1.3 + 0.25 * u + 0.06 * Math.sin(p.age * 0.35);
                    o = 80 + 60 * u;
                } else {
                    var d = (p.age - dissolveStart) / MC_DISSOLVE_FRAMES;
                    var e = 1 - Math.pow(1 - d, 3);
                    s = 1.55 + 0.75 * e; o = 140 * (1 - d * d);
                }
                p.startScaleX = p.endScaleX = s * mult;
                p.startScaleY = p.endScaleY = s * mult;
                p.tint = GLOW_TINT;
                p.opacity = Math.round(Math.max(0, Math.min(255, o)));
            });
            for (var i = 0; i < 8; i++) {
                (function(i) {
                    var base = (i / 8) * Math.PI * 2;
                    support(shardDef.image, 0.22 * mult, function(p) {
                        var radius, rot, o, scale = 0.22 * mult;
                        // Hexagram frame is 64px at 1.5 scale (96px,
                        // radius 48); shards are ~14px. Ring radius
                        // stays >= 62 (circular, no ellipse squash)
                        // until the dissolve, so shard inner edges
                        // clear the circle by ~8px at closest.
                        if (p.age < MC_FLIP_FRAMES) {
                            var t = p.age / MC_FLIP_FRAMES;
                            radius = 70 - 4 * t;
                            rot = 0.5 * t;
                            o = 220 * Math.min(1, p.age / 10);
                        } else if (p.age < dissolveStart) {
                            var u = (p.age - MC_FLIP_FRAMES) / MC_SPIN_FRAMES;
                            var e = u * u;
                            radius = 66 - 4 * e;
                            rot = 0.5 + Math.PI * 2 * e; // 1 CW turn
                            o = 220 + 35 * u;
                        } else {
                            // Absorbed into the battler center, staggered.
                            var aStart = dissolveStart + i * 2;
                            var k = Math.max(0, Math.min(1,
                                (p.age - aStart) / 26));
                            var pull = k * k;
                            radius = 62 * (1 - pull);
                            rot = 0.5 + Math.PI * 2 + 1.2 * pull;
                            scale = 0.22 * mult * (1 - 0.75 * k);
                            o = 255 * (1 - k * k);
                        }
                        var ang = base + rot;
                        p.x = x + Math.cos(ang) * radius * mult;
                        p.y = y + Math.sin(ang) * radius * mult;
                        p.rotation = ang + Math.PI / 2;
                        p.startScaleX = p.endScaleX = scale;
                        p.startScaleY = p.endScaleY = scale;
                        p.tint = shardDef.tint;
                        p.opacity = Math.round(Math.max(0, Math.min(255, o)));
                    });
                })(i);
            }
            support('ring_a', 0.5 * mult, function(p) {
                p.x = x; p.y = y; p.rotation = 0;
                var start = 112; // casting row ends
                if (p.age < start) { p.opacity = 0; return; }
                var d = Math.min(1, (p.age - start) / (total - start));
                var e = 1 - Math.pow(1 - d, 3);
                var s = (0.5 + 1.5 * e) * mult;
                p.startScaleX = p.endScaleX = s;
                p.startScaleY = p.endScaleY = s * 0.82;
                p.tint = GLOW_TINT;
                p.opacity = Math.round(215 * (1 - d) * (1 - d));
            });
            return extras;
        }
        function choreograph(p) {
            var age = p.age, scale = 1.5 * mult, opacity;
            enforceBehind(p);
            p.tint = NEUTRAL;
            if (age < MC_FLIP_FRAMES) {
                var fadeIn = Math.min(1, age / 6);
                opacity = MC_FRAME18_OPACITY *
                    (1 - (1 - fadeIn) * (1 - fadeIn));
                p.rotation = 0;
            } else if (age < dissolveStart) {
                // Frozen frame 18 spins, slow start, accelerating.
                var st = (age - MC_FLIP_FRAMES) / MC_SPIN_FRAMES;
                p.rotation = -MC_SPIN_RADIANS * Math.pow(st, 2.2);
                opacity = MC_FRAME18_OPACITY;
            } else {
                var d = Math.min(1, (age - dissolveStart) /
                    MC_DISSOLVE_FRAMES);
                var settle = 1 - Math.pow(1 - d, 3);
                p.rotation = -MC_SPIN_RADIANS - 0.3 * Math.PI * settle;
                scale = mult * (1.5 + 0.18 * settle);
                opacity = MC_FRAME18_OPACITY * (1 - d * d);
                if (!stopCued && age >= 112) {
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
            }
            p.startScaleX = p.endScaleX = scale;
            p.startScaleY = p.endScaleY = scale;
            p.opacity = Math.max(0, Math.min(255, opacity));
        }

        var support = spawnSupport();
        var particle = pc.spawn({
            image: 'hexagram', frameCols: 20, frameRows: 1,
            frameStart: 0, frameEnd: 18,
            frameMode: 'once', animSpeed: 19 / MC_FLIP_FRAMES,
            x: x, y: y, life: total,
            layer: 'ground', space: space, blend: 'normal',
            tag: tag, priority: opts.priority || 'high', seed: opts.seed,
            fieldResponse: 0,
            scaleStart: 1.5 * mult, scaleEnd: 1.5 * mult,
            opacityStart: 0, opacityEnd: MC_FRAME18_OPACITY,
            colorStart: NEUTRAL, colorEnd: NEUTRAL,
            onUpdate: choreograph
        });
        if (particle) castLayer.behind.push(particle);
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
            element:element, shard:shardDef.image, shardTint:shardDef.tint,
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
    // normal burst fits untouched; a single boss (41-mote) burst
    // stays inside the same 72% share with residue cap 14. Existing bursts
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
                : Math.max(5, Math.ceil((b.trailLife || 75) /
                    Math.max(1, b.trailCap)));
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
                trailInterval:b.trailInterval, trailLife:b.trailLife,
                perBurstBudget:b.perBurstBudget, concurrent:b.concurrent});
        }
        return {activeBursts:_soulBursts.length, bursts:out};
    }
    // Soul motes: faint pastel tints of the P5 palette cycle,
    // fixed per mote, replacing the raw HSL rainbow (2026-12-22).
    var SOUL_PALETTE = [0xee7c91, 0xfbb59e, 0xfbdca5, 0xc9f2a8,
        0x8fe3ae, 0x91f4fa, 0xa3d4fb, 0xb9b7f2, 0xd0cef7, 0xe8a7c9];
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
        // Boss variant (OP order 2026-12-21, +20% over prior boss):
        // count/scale arrive from BattleDeathAnim (41 motes, 1.62x,
        // scaling mote size, rise, lateral amplitude, drift, spawn
        // area and core size); core peak 235*1.2 capped at 255 and
        // residue life 75f*1.2 = 90f apply here. Normal unchanged.
        var boss = !!opts.boss;
        var corePeak = boss ? 255 : 235;
        var trailLife = Math.round((boss ? 90 : 75) * timeScale);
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
            trailLife: trailLife,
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
        var coreTint = (tintOverride != null) ? tintOverride : 0xfef3e1;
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
                pp.opacity = Math.round(corePeak * fadeIn *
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
                // Per-mote travel-distance noise: one shared factor
                // scales the whole path (rise, lateral wave, drift),
                // so some motes travel distinctly farther than others
                // without changing count or the 240f timeline. Small
                // independent component jitter keeps paths from reading
                // as uniformly scaled copies of one another.
                var travelNoise = 0.85 + rnd() * 0.33;
                var rise = (46 + rnd() * 48) * mult * travelNoise *
                    (0.94 + rnd() * 0.12);
                // x*sin(x)-like trajectory, unique per mote: lateral
                // offset = dir * amp * t * sin(omega*t + phase), so
                // the wave amplitude widens as the mote rises, plus
                // a small net drift toward its side.
                var dir = ox >= 0 ? 1 : -1;
                var waveAmp = (13 + rnd() * 18) * mult * travelNoise *
                    (0.92 + rnd() * 0.16);
                var omega = Math.PI * 2 * (0.55 + rnd() * 0.8);
                var phase = rnd() * Math.PI * 2;
                var drift = dir * (5 + rnd() * 14) * mult *
                    travelNoise * (0.90 + rnd() * 0.20);
                var size = (0.34 + rnd() * 0.28) * mult;
                var peak = 125 + Math.round(rnd() * 55);
                // Palette cycle across the burst: pastel P5 tints
                // in sequence with jitter, fixed per mote.
                var tint = (tintOverride != null) ? tintOverride
                    : SOUL_PALETTE[Math.floor(i / count *
                        SOUL_PALETTE.length + rnd() * 1.5) %
                        SOUL_PALETTE.length];
                // Residue on half the motes only (even indices,
                // spread across variants/colors) for frame budget.
                var hasResidue = (i % 2 === 0);
                var p = pc.spawn({
                    image: images[i % 3],
                    x: x + ox, y: y + oy, life: delay + life,
                    dormantUntil: delay,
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
                                life: burstState.trailLife,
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
                trailLife:burstState.trailLife,
                count:count}};
    }


    // ---- beam_sequence / continuous_laser (manual presets) ----
    // Origin = x/y (or opts.from/fromCharacter/fromBattler/sprite);
    // target = opts.toX/toY (or opts.to/targetCharacter/toCharacter/
    // targetBattler/toBattler/targetSprite). Map characters resolve to
    // world px, battlers/sprites to screen px; space is inferred from
    // either endpoint (any screen endpoint => 'screen', else 'world')
    // unless opts.space overrides. Mixed world/screen endpoints are
    // converted through the map display offset into the chosen space.
    // Endpoints are LIVE: character/battler/sprite/point-object refs
    // are re-resolved every frame by the conductor, so lasers track
    // moving, dashing or knocked-back endpoints; an endpoint whose
    // sprite vanishes (death/removal) freezes at its last point.
    // A supplied endpoint option that cannot resolve, or non-finite
    // coordinates, aborts the spawn with a warning and returns null
    // instead of firing along a fallback line.
    // Degradation order under pool/quality pressure (S15): splash
    // sparks and halo segments degrade first; conductor, endpoint
    // caps, the white core segments and the beam_sequence bolts
    // (N85: at most 3 in flight, 5 per default sequence) are
    // critical + protected and survive, so adaptive quality and
    // the per-frame spawn cap cannot drop a core bolt. Explicit
    // stop force-kills the protected skeleton.
    var _laserSeq = 0;
    var _laserHandles = [];
    function laserWarn(msg) {
        if (window.console && console.warn) console.warn('[ParticlePresets] ' + msg);
    }
    function laserFinite(v) { return v != null && isFinite(Number(v)); }
    function laserClamp(v, min, max, def) {
        var n = Number(v);
        if (!isFinite(n)) return def;
        return Math.max(min, Math.min(max, n));
    }
    function laserSpriteFor(bt) {
        var scene = (typeof SceneManager !== 'undefined') ? SceneManager._scene : null;
        if (scene && typeof scene._spriteFor === 'function') {
            try { return scene._spriteFor(bt) || null; } catch (e) { return null; }
        }
        return null;
    }
    function laserCharacterPoint(ch) {
        return {x:Number(ch._realX) * 48 + 24, y:Number(ch._realY) * 48 + 12};
    }
    // N33: aim by sprite height. Frame height (scaled) and anchor give
    // the sprite's top; aim sits 42% down from the top (upper-mid
    // body) for large and small battlers alike, instead of a fixed
    // spr.y-40. opts.aimOffsetY (px from sprite y) overrides outright;
    // opts.aimHeightFraction (0..1, height fraction above the aim
    // point, default 0.58) tunes the height-based point. Sprites with
    // no measurable height keep the legacy spr.y-40.
    function laserAimPoint(spr, opts) {
        if (!spr || !laserFinite(spr.x) || !laserFinite(spr.y)) return null;
        var x = Number(spr.x), y = Number(spr.y);
        if (laserFinite(opts.aimOffsetY)) return {x:x, y:y + Number(opts.aimOffsetY)};
        var fh = 0;
        if (spr._frame && laserFinite(spr._frame.height)) fh = Number(spr._frame.height);
        else if (laserFinite(spr.height) && Number(spr.height) > 0) fh = Number(spr.height);
        else if (spr.bitmap && spr.bitmap.height) fh = Number(spr.bitmap.height);
        var sy = (spr.scale && laserFinite(spr.scale.y)) ? Math.abs(Number(spr.scale.y)) : 1;
        fh *= sy;
        if (fh > 8) {
            var ay = (spr.anchor && laserFinite(spr.anchor.y)) ? Number(spr.anchor.y) : 1;
            var frac = laserClamp(opts.aimHeightFraction, 0, 1, 0.58);
            return {x:x, y:y - ay * fh + (1 - frac) * fh};
        }
        return {x:x, y:y - 40};
    }
    function laserEndpoint(opts, x, y, isTarget, name) {
        var label = isTarget ? 'target' : 'origin';
        var pt = isTarget ? opts.to : opts.from;
        if (pt != null) {
            if (!laserFinite(pt.x) || !laserFinite(pt.y)) {
                laserWarn(name + ' ' + label + ' point has non-finite coordinates; spawn aborted.');
                return null;
            }
            return {kind:'point', ref:pt, nativeSpace:null,
                last:{x:Number(pt.x), y:Number(pt.y)}};
        }
        if (isTarget && (opts.toX != null || opts.toY != null)) {
            if (!laserFinite(opts.toX) || !laserFinite(opts.toY)) {
                laserWarn(name + ' target needs finite toX and toY together; spawn aborted.');
                return null;
            }
            var tp = {x:Number(opts.toX), y:Number(opts.toY)};
            return {kind:'point', ref:tp, nativeSpace:null,
                last:{x:tp.x, y:tp.y}};
        }
        var ch = isTarget ? (opts.targetCharacter || opts.toCharacter)
            : (opts.character || opts.fromCharacter);
        if (ch != null) {
            if (!laserFinite(ch._realX) || !laserFinite(ch._realY)) {
                laserWarn(name + ' ' + label + ' character unresolved (no _realX/_realY); spawn aborted.');
                return null;
            }
            return {kind:'character', ref:ch, nativeSpace:'world',
                last:laserCharacterPoint(ch)};
        }
        var bt = isTarget ? (opts.targetBattler || opts.toBattler)
            : (opts.battler || opts.fromBattler);
        var spr = isTarget ? opts.targetSprite : opts.sprite;
        if (spr != null || bt != null) {
            var aim = laserAimPoint(spr || laserSpriteFor(bt), opts);
            if (!aim) {
                laserWarn(name + ' ' + label + ' battler/sprite unresolved in this scene; spawn aborted.');
                return null;
            }
            return {kind:(spr != null ? 'sprite' : 'battler'),
                ref:(spr != null ? spr : bt), nativeSpace:'screen', last:aim};
        }
        var def = isTarget ? {x:x + 240, y:y} : {x:x, y:y};
        return {kind:'point', ref:def, nativeSpace:null,
            last:{x:def.x, y:def.y}};
    }
    function laserEndpointPoint(ep, opts) {
        var pt = null;
        if (ep.kind === 'point') {
            if (laserFinite(ep.ref.x) && laserFinite(ep.ref.y))
                pt = {x:Number(ep.ref.x), y:Number(ep.ref.y)};
        } else if (ep.kind === 'character') {
            if (laserFinite(ep.ref._realX) && laserFinite(ep.ref._realY))
                pt = laserCharacterPoint(ep.ref);
        } else if (ep.kind === 'sprite') {
            pt = laserAimPoint(ep.ref, opts);
        } else if (ep.kind === 'battler') {
            var spr = laserSpriteFor(ep.ref);
            if (spr) pt = laserAimPoint(spr, opts);
        }
        if (pt) ep.last = pt; // vanished endpoint freezes at last point
        return ep.last;
    }
    function laserConvert(L, pt, nativeSpace) {
        if (!nativeSpace || nativeSpace === L.space) return {x:pt.x, y:pt.y};
        var dx = 0, dy = 0;
        if (typeof $gameMap !== 'undefined' && $gameMap &&
                laserFinite($gameMap._displayX) && laserFinite($gameMap._displayY)) {
            var tw = $gameMap.tileWidth ? $gameMap.tileWidth() : 48;
            var th = $gameMap.tileHeight ? $gameMap.tileHeight() : 48;
            dx = Number($gameMap._displayX) * tw;
            dy = Number($gameMap._displayY) * th;
        }
        return nativeSpace === 'world'
            ? {x:pt.x - dx, y:pt.y - dy}
            : {x:pt.x + dx, y:pt.y + dy};
    }
    function laserRefresh(L) {
        L.from = laserConvert(L, laserEndpointPoint(L.fromEp, L.opts),
            L.fromEp.nativeSpace);
        L.to = laserConvert(L, laserEndpointPoint(L.toEp, L.opts),
            L.toEp.nativeSpace);
        var dx = L.to.x - L.from.x, dy = L.to.y - L.from.y;
        var len = Math.sqrt(dx * dx + dy * dy);
        L.len = Math.max(1, len);
        if (len > 0.001) {
            L.dx = dx / len; L.dy = dy / len;
            L.angle = Math.atan2(dy, dx);
        }
        return L;
    }
    function laserSetup(x, y, opts, name) {
        var pc = core(); if (!pc) return null;
        opts = opts || {};
        if (!laserFinite(x) || !laserFinite(y)) {
            laserWarn(name + ' spawn coordinates non-finite; spawn aborted.');
            return null;
        }
        x = Number(x); y = Number(y);
        var fromEp = laserEndpoint(opts, x, y, false, name);
        var toEp = laserEndpoint(opts, x, y, true, name);
        if (!fromEp || !toEp) return null;
        var space = opts.space;
        if (space != null && space !== 'world' && space !== 'screen') {
            laserWarn(name + ' invalid space "' + space + '"; inferring instead.');
            space = null;
        }
        if (!space) {
            space = (fromEp.nativeSpace === 'screen' ||
                toEp.nativeSpace === 'screen') ? 'screen' : 'world';
        }
        if (fromEp.nativeSpace && toEp.nativeSpace &&
                fromEp.nativeSpace !== toEp.nativeSpace) {
            laserWarn(name + ' mixed world/screen endpoints converted ' +
                'through the map display offset into ' + space + ' space.');
        }
        // N34: priority validated; caller 'critical' is honored for the
        // skeleton only, bulk particles run at 'high' so one laser
        // cannot bypass every frame/quality cap (N30/N31 reserve).
        var priority = String(opts.priority || 'high').toLowerCase();
        if (['critical','high','normal','low','ambient','residue'].indexOf(priority) < 0) {
            laserWarn(name + ' invalid priority "' + opts.priority + '"; using high.');
            priority = 'high';
        }
        if (priority === 'critical') priority = 'high';
        var L = {pc:pc, opts:opts, name:name, fromEp:fromEp, toEp:toEp,
            from:{x:x, y:y}, to:{x:x + 240, y:y}, dx:1, dy:0, len:1, angle:0,
            // N32: unique tag per instance unless caller supplies one,
            // so overlapping lasers never share fate or recycle pool.
            tag:opts.tag || ('particlepreset:' + name + ':' + (++_laserSeq) +
                ':' + Math.floor(Math.random() * 1000000000)),
            space:space, priority:priority,
            tint:parseTint(opts.tint != null ? opts.tint : opts.colorStart,
                0xa3d4fb) & 0xffffff,
            width:laserClamp(opts.width, 4, 160, 26),
            particles:[], splashCount:0, stopped:false, ctrl:null,
            // String token: core cloneNested deep-clones cfg.data, so
            // an object token would not survive spawn identity checks.
            token:'laser-ctrl:' + _laserSeq + ':' +
                Math.floor(Math.random() * 1000000000),
            lastCapAge:-999, handle:null,
            maxParticles:(name === 'beam_sequence' ? 160 : 220)};
        laserRefresh(L);
        return L;
    }
    function laserLiveCount(L) {
        var n = 0;
        for (var i = 0; i < L.particles.length; i++) {
            var p = L.particles[i];
            if (p && p.active && p.tag === L.tag) n++;
        }
        return n;
    }
    // Single spawn gate: enforces the definition maxParticles cap on
    // bulk particles (skeleton critical spawns always pass), dedupes
    // the handle particle registry, and reports success honestly.
    function laserSpawn(L, cfg) {
        if (L.stopped) return null;
        if (cfg.priority !== 'critical' &&
                laserLiveCount(L) >= L.maxParticles) return null;
        var p = L.pc.spawn(cfg);
        if (p && L.particles.indexOf(p) < 0) L.particles.push(p);
        return p;
    }
    function laserHandle(L, duration) {
        var handle = {name:L.name, tag:L.tag, fields:[],
            particles:L.particles, duration:duration,
            getSplashCount:function() { return L.splashCount; },
            getParticles:function() {
                var out = [];
                for (var i = 0; i < L.particles.length; i++) {
                    var p = L.particles[i];
                    if (p && p.active && p.tag === L.tag) out.push(p);
                }
                return out;
            },
            stop:function() {
                if (L.stopped) return false;
                L.stopped = true;
                L.pc.killByTag(L.tag, true);
                return true;
            }};
        // N25: active is live state, not a spawn-time constant. It
        // clears on stop, on conductor death (natural completion or
        // scene cleanup), and if the conductor slot was recycled.
        Object.defineProperty(handle, 'active', {enumerable:true,
            get:function() {
                return !L.stopped && !!L.ctrl && L.ctrl.active &&
                    L.ctrl.tag === L.tag &&
                    !!(L.ctrl.data && L.ctrl.data.laserToken === L.token);
            }});
        L.handle = handle;
        for (var i = _laserHandles.length - 1; i >= 0; i--) {
            if (!_laserHandles[i].active) _laserHandles.splice(i, 1);
        }
        _laserHandles.push(handle);
        return handle;
    }
    // Splash = radial sparks + cap flash at the hit point, biased back
    // along the incoming beam. N22: cap opacity/scale reduced and cap
    // spawns throttled to one per 6f, so fast sequences and the
    // continuous splash no longer stack into a saturated white disc.
    // getSplashCount counts sparks actually spawned, not attempted.
    function laserSplash(L, count, power, age) {
        var opts = L.opts, spawned = 0;
        for (var i = 0; i < count; i++) {
            var back = Math.PI + (Math.random() - 0.5) * 2.2;
            var ang = L.angle + back + (Math.random() - 0.5) * 0.7;
            var spd = (1.2 + Math.random() * 3.4) * power;
            var p = laserSpawn(L, {
                image:['spark_a','spark_b','mote_a'][i % 3],
                x:L.to.x, y:L.to.y, life:16 + Math.random() * 22,
                vx:Math.cos(ang) * spd, vy:Math.sin(ang) * spd - 0.4,
                gravityY:0.06, layer:'overlay', space:L.space, blend:'add',
                tag:L.tag, priority:L.priority, fieldResponse:0,
                scaleStart:0.30 + Math.random() * 0.25, scaleEnd:0.05,
                opacityStart:255, opacityEnd:0,
                colorStart:0xffffff, colorEnd:L.tint});
            if (p) spawned++;
        }
        L.splashCount += spawned;
        var now = laserFinite(age) ? Number(age) : 0;
        if (now - L.lastCapAge >= 6) {
            L.lastCapAge = now;
            laserSpawn(L, {
                image:'laser_cap', x:L.to.x, y:L.to.y, life:14,
                layer:'overlay', space:L.space, blend:'add', tag:L.tag,
                priority:'critical', protected:true, fieldResponse:0,
                scaleStart:L.width / 40, scaleEnd:L.width / 26,
                opacityStart:120, opacityEnd:0,
                colorStart:L.tint, colorEnd:L.tint});
        }
        return spawned;
    }
    // N26: attenuation/pan anchor is the endpoint nearer the listener
    // (player on maps, screen center in battle), not the target alone,
    // so a beam fired beside the player is audible at any range.
    function laserAudio(L, pitch, volumeScale) {
        if (L.opts.audio === false || !L.pc.playAudioCue) return false;
        var audio = merge({spawn:'Flash1', volume:55, pitch:pitch,
            cooldown:0, maxConcurrent:3},
            (L.opts.audio && typeof L.opts.audio === 'object') ? L.opts.audio : {});
        if (volumeScale != null && laserFinite(audio.volume))
            audio.volume = Math.round(Number(audio.volume) * volumeScale);
        var rx, ry;
        if (L.space === 'world' && typeof $gamePlayer !== 'undefined' &&
                $gamePlayer && laserFinite($gamePlayer._realX)) {
            rx = Number($gamePlayer._realX) * 48 + 24;
            ry = Number($gamePlayer._realY) * 48 + 12;
        } else {
            rx = ((typeof Graphics !== 'undefined' && Graphics.width) || 960) / 2;
            ry = ((typeof Graphics !== 'undefined' && Graphics.height) || 540) / 2;
        }
        var df = (L.from.x - rx) * (L.from.x - rx) + (L.from.y - ry) * (L.from.y - ry);
        var dt = (L.to.x - rx) * (L.to.x - rx) + (L.to.y - ry) * (L.to.y - ry);
        var pt = df <= dt ? L.from : L.to;
        return L.pc.playAudioCue(audio, {x:pt.x, y:pt.y, space:L.space}, 'spawn');
    }
    function spawnBeamSequence(x, y, opts) {
        opts = opts || {};
        var L = laserSetup(x, y, opts, 'beam_sequence');
        if (!L) return null;
        var count = Math.round(laserClamp(opts.count, 1, 24, 5));
        var travel = Math.round(laserClamp(opts.travel, 3, 3600, 10));
        var interval = Math.round(laserClamp(opts.interval, 2, 3600, 14));
        // N35: overlap cost cap. At most 3 bolts in flight at once;
        // faster requested intervals are raised (count/travel kept).
        var minInterval = Math.max(2, Math.floor((travel + 2) / 3) + 1);
        if (interval < minInterval) {
            laserWarn('beam_sequence interval raised to ' + minInterval +
                ' to cap concurrent bolts at 3.');
            interval = minInterval;
        }
        // N23: total sequence must fit the core 36000f particle life.
        if (interval * (count - 1) + travel + 40 > 36000) {
            if (count > 1)
                interval = Math.max(minInterval,
                    Math.floor((36000 - 40 - travel) / (count - 1)));
            if (interval * (count - 1) + travel + 40 > 36000)
                travel = Math.max(3, 36000 - 40 - interval * (count - 1));
            laserWarn('beam_sequence timing clamped to fit 36000f: ' +
                'interval ' + interval + ', travel ' + travel + '.');
        }
        var total = interval * (count - 1) + travel + 40;
        var fired = 0, impacted = 0, boltOk = [];
        function spawnBolt() {
            // N17/N20: tip travels origin->target, tail clipped at the
            // origin and at most 150px behind the tip. No overshoot,
            // no tail behind the origin, no full-opacity bolt parked
            // on the origin; splash fires the frame the tip arrives,
            // then the bolt shrinks into the impact over 2f.
            // N85: the bolt is the core visual (default sequence
            // fires 5, at most 3 concurrently), so it spawns
            // critical + protected like the conductor/caps;
            // adaptive quality and the frame cap degrade the
            // splash/halo instead of dropping a bolt.
            return laserSpawn(L, {
                image:'beam_a', x:L.from.x, y:L.from.y,
                life:travel + 2, rotation:L.angle * 180 / Math.PI,
                layer:'overlay', space:L.space, blend:'add',
                tag:L.tag, priority:'critical', protected:true,
                fieldResponse:0,
                scaleXStart:0.01, scaleXEnd:0.01,
                scaleYStart:L.width / 64, scaleYEnd:L.width / 64,
                opacityStart:0, opacityEnd:0,
                colorStart:L.tint, colorEnd:L.tint,
                onUpdate:function(bp) {
                    var beamLen = Math.min(L.len, 150);
                    var tipD, tailD, fade;
                    if (bp.age <= travel) {
                        var t = Math.min(1, bp.age / travel);
                        var ease = 1 - (1 - t) * (1 - t);
                        tipD = ease * L.len;
                        tailD = Math.max(0, tipD - beamLen);
                        fade = 1;
                    } else {
                        var u = Math.min(1, (bp.age - travel) / 2);
                        tipD = L.len;
                        tailD = Math.max(0, L.len - beamLen);
                        tailD += (L.len - tailD) * u;
                        fade = 1 - u;
                    }
                    var mid = (tipD + tailD) / 2;
                    bp.x = L.from.x + L.dx * mid;
                    bp.y = L.from.y + L.dy * mid;
                    bp.rotation = L.angle;
                    bp.tint = L.tint;
                    bp.startScaleX = bp.endScaleX =
                        Math.max(0.01, tipD - tailD) / 64;
                    bp.startScaleY = bp.endScaleY = L.width / 64;
                    bp.opacity = Math.round(255 * Math.max(0, fade));
                }});
        }
        var ctrl = laserSpawn(L, {
            image:'glow', x:L.from.x, y:L.from.y, life:total,
            layer:'overlay', space:L.space, blend:'add', tag:L.tag,
            priority:'critical', protected:true, fieldResponse:0,
            data:{laserToken:L.token},
            scaleStart:0.01, scaleEnd:0.01, opacityStart:0, opacityEnd:0,
            onUpdate:function(pp) {
                laserRefresh(L);
                pp.x = L.from.x; pp.y = L.from.y;
                while (fired < count && pp.age >= fired * interval) {
                    var idx = fired;
                    fired++;
                    boltOk[idx] = !!spawnBolt();
                    // N26: no bolt, no sound.
                    if (boltOk[idx]) laserAudio(L, 125);
                }
                while (impacted < count &&
                        pp.age >= impacted * interval + travel + 1) {
                    var j = impacted;
                    impacted++;
                    if (boltOk[j]) laserSplash(L, 14, 1, pp.age);
                }
            }});
        L.ctrl = ctrl;
        if (!ctrl)
            laserWarn('beam_sequence conductor dropped (pool saturated); sequence aborted, no audio.');
        return laserHandle(L, total);
    }
    function spawnContinuousLaser(x, y, opts) {
        opts = opts || {};
        var L = laserSetup(x, y, opts, 'continuous_laser');
        if (!L) return null;
        // N23: firing duration clamped so duration + splash tail fits
        // the core 36000f life and the fade-out always plays.
        var duration = Math.round(laserClamp(opts.duration, 20, 35960, 120));
        // N18/N31/N35: exact tiling. Segment intervals partition
        // [0,len] with no gap, overshoot, pop-off or invisible slots;
        // segment count is capped at 48 per layer by widening the
        // spacing on very long lasers (uniform texture stretches).
        // Intervals rescale proportionally as tracked endpoints move.
        var spacing = Math.max(64, Math.ceil(L.len / 48));
        var segs = Math.max(1, Math.min(48, Math.ceil(L.len / spacing)));
        function envelope(age) {
            var fadeIn = Math.min(1, age / 8);
            var fadeOut = age > duration - 14 ?
                Math.max(0, (duration - age) / 14) : 1;
            return fadeIn * fadeOut;
        }
        // Conductor first (N30/N31): critical + protected, so pool
        // saturation and adaptive quality degrade splash/halo before
        // the laser skeleton. Life covers the splash tail (N27).
        var lastSplashAge = 3, lastAudioAge = 0;
        var ctrl = laserSpawn(L, {
            image:'glow', x:L.to.x, y:L.to.y, life:duration + 40,
            layer:'overlay', space:L.space, blend:'add', tag:L.tag,
            priority:'critical', protected:true, fieldResponse:0,
            data:{laserToken:L.token},
            scaleStart:0.01, scaleEnd:0.01, opacityStart:0, opacityEnd:0,
            onUpdate:function(pp) {
                laserRefresh(L);
                pp.x = L.to.x; pp.y = L.to.y;
                // N27: elapsed-age scheduling, robust at any time
                // scale (age % 3 fired ~once at dt 0.3).
                if (pp.age > 6 && pp.age < duration - 8 &&
                        pp.age - lastSplashAge >= 6) {
                    lastSplashAge = pp.age;
                    laserSplash(L, 3, 0.85, pp.age);
                }
                // N26: sustain tick every 30f at reduced volume;
                // opts.audio.sustain:false disables, audio:false
                // silences everything.
                if (pp.age >= 30 && pp.age < duration - 10 &&
                        pp.age - lastAudioAge >= 30 &&
                        !(L.opts.audio && typeof L.opts.audio === 'object' &&
                            L.opts.audio.sustain === false)) {
                    lastAudioAge = pp.age;
                    laserAudio(L, 105, 0.55);
                }
            }});
        L.ctrl = ctrl;
        if (!ctrl) {
            laserWarn('continuous_laser conductor dropped (pool saturated); laser aborted, no audio.');
            return laserHandle(L, duration + 40);
        }
        // Origin + impact caps, life = firing duration.
        [0, 1].forEach(function(idx) {
            var pt = idx ? L.to : L.from;
            laserSpawn(L, {
                image:'laser_cap', x:pt.x, y:pt.y, life:duration,
                layer:'overlay', space:L.space, blend:'add', tag:L.tag,
                priority:'critical', protected:true, fieldResponse:0,
                scaleStart:L.width / 26, scaleEnd:L.width / 26,
                opacityStart:0, opacityEnd:0,
                colorStart:idx ? 0xffffff : L.tint,
                colorEnd:idx ? 0xffffff : L.tint,
                onUpdate:function(pp) {
                    var p = idx ? L.to : L.from;
                    pp.x = p.x; pp.y = p.y;
                    pp.opacity = Math.round(252 * envelope(pp.age) *
                        (0.9 + 0.1 * Math.sin(pp.age * 1.1 + idx * 2)));
                    pp.tint = idx ? 0xffffff : L.tint;
                }});
        });
        function layer(widthMult, opacity, tint, waveSpeed, priority, prot) {
            var spawned = 0;
            for (var i = 0; i < segs; i++) {
                (function(i) {
                    var u0 = i / segs, u1 = (i + 1) / segs;
                    var mid0 = (u0 + u1) / 2 * L.len;
                    var p = laserSpawn(L, {
                        image:'laser_segment',
                        x:L.from.x + L.dx * mid0,
                        y:L.from.y + L.dy * mid0,
                        life:duration, rotation:L.angle * 180 / Math.PI,
                        layer:'overlay', space:L.space, blend:'add',
                        tag:L.tag, priority:priority, protected:prot,
                        fieldResponse:0,
                        scaleXStart:(u1 - u0) * L.len / 128,
                        scaleXEnd:(u1 - u0) * L.len / 128,
                        scaleYStart:L.width * widthMult / 64,
                        scaleYEnd:L.width * widthMult / 64,
                        opacityStart:0, opacityEnd:0,
                        colorStart:tint, colorEnd:tint,
                        onUpdate:function(pp) {
                            var s = u0 * L.len, e = u1 * L.len;
                            var m = (s + e) / 2;
                            pp.x = L.from.x + L.dx * m;
                            pp.y = L.from.y + L.dy * m;
                            pp.rotation = L.angle;
                            pp.tint = tint;
                            // N21: laser_segment is uniform along x,
                            // so scrolling centers only produced 64px
                            // flicker bands. Flow is a brightness/
                            // width wave phased by distance along the
                            // beam (core ~11px/f, halo ~7px/f), with
                            // no segment-index steps or wrap jumps.
                            var phase = pp.age * waveSpeed - m * 0.018;
                            var flicker = 0.92 + 0.08 * Math.sin(phase);
                            pp.opacity = Math.round(opacity *
                                envelope(pp.age) * flicker);
                            var wob = 1 + 0.06 *
                                Math.sin(phase * 0.7 + 1.3);
                            pp.startScaleX = pp.endScaleX =
                                Math.max(0.01, e - s) / 128;
                            pp.startScaleY = pp.endScaleY =
                                L.width * widthMult * wob / 64;
                        }});
                    if (p) spawned++;
                })(i);
            }
            return spawned;
        }
        // White core before halo: core is critical + protected and
        // survives quality drops intact; halo degrades first.
        var coreSpawned = layer(0.85, 255, 0xf4f4f4, 0.20, 'critical', true);
        layer(1.9, 150, L.tint, 0.13, L.priority, false);
        if (coreSpawned > 0) laserAudio(L, 105);
        else laserWarn('continuous_laser core dropped (pool saturated); no audio.');
        return laserHandle(L, duration + 40);
    }

    // mana_refill: 3-5 motes fade in above the star gauge and fall in
    // a gentle arc into the charged star(s). One spawn call serves
    // every charged star: motes distribute round-robin across
    // opts.targets [{x,y},...] (screen space), arrivals staggered by
    // travel time; opts.onArrive(targetIndex) fires as the first mote
    // bound for that star lands, so the star pops on arrival.
    // opts: targets, count (3-5 total), travel (frames, default 24),
    // stagger (frames per target, default 4), tint, audio:false.
    function spawnManaRefill(x, y, opts) {
        var pc = core(); if (!pc) return null;
        opts = opts || {};
        var targets = (opts.targets && opts.targets.length) ? opts.targets
            : [{ x: Number(x || 0), y: Number(y || 0) }];
        var tag = opts.tag || 'particlepreset:mana_refill';
        var tint = parseTint(opts.tint, 0x75bff9);
        var travel = Math.max(12, Math.min(96,
            Math.round(Number(opts.travel) || 60)));
        var stagger = Math.max(0, Math.min(24,
            Math.round(opts.stagger != null ? Number(opts.stagger) : 10)));
        var count = Math.round(Number(opts.count) || 0);
        if (!count) count = targets.length <= 1 ? 3 :
            targets.length === 2 ? 4 : 5;
        count = Math.max(3, Math.min(5, count));
        var total = travel + stagger * (targets.length - 1) + 6;
        var arrived = {};
        var motes = [];
        for (var i = 0; i < count; i++) {
            (function(i) {
                var ti = i % targets.length;
                var tgt = targets[ti];
                var delay = ti * stagger + (i >= targets.length ? 8 : 0);
                // Spawn above the gauge, spread around the target.
                var sx = tgt.x + (i - (count - 1) / 2) * 13 +
                    (ti - (targets.length - 1) / 2) * 6;
                var sy = tgt.y - 36 - (i % 3) * 7;
                // Arc control point: bowed sideways, gentle fall.
                var cx = (sx + tgt.x) / 2 + ((i % 2) ? 12 : -12);
                var cy = Math.min(sy, tgt.y) - 10;
                var size = 0.26 + (i % 3) * 0.05;
                var mote = pc.spawn({
                    image: (i % 3 === 0) ? 'mote' :
                        (i % 3 === 1) ? 'mote_a' : 'mote_b',
                    x: sx, y: sy, life: total, dormantUntil: delay,
                    layer: 'overlay', space: opts.space || 'screen',
                    blend: 'add', tag: tag, priority: 'high',
                    fieldResponse: 0,
                    scaleStart: size, scaleEnd: size * 0.45,
                    opacityStart: 0, opacityEnd: 0,
                    colorStart: tint, colorEnd: tint,
                    onUpdate: function(p) {
                        var age = p.age - delay;
                        if (age < 0) { p.opacity = 0; p.x = sx; p.y = sy; return; }
                        if (age >= travel) {
                            p.opacity = 0; p.x = tgt.x; p.y = tgt.y;
                            if (!arrived[ti]) {
                                arrived[ti] = true;
                                if (typeof opts.onArrive === 'function') {
                                    opts.onArrive(ti);
                                }
                            }
                            return;
                        }
                        var t = age / travel;
                        // Ease-in fall: slow drift, gathering speed.
                        var e = t * t * (3 - 2 * t) * 0.35 + t * t * 0.65;
                        var u = 1 - e;
                        p.x = u * u * sx + 2 * u * e * cx + e * e * tgt.x;
                        p.y = u * u * sy + 2 * u * e * cy + e * e * tgt.y;
                        p.tint = tint;
                        // Fade in above the gauge, hold, soften on entry.
                        var fade = Math.min(1, age / 18) *
                            (t > 0.85 ? 1 - (t - 0.85) / 0.15 * 0.55 : 1);
                        p.opacity = Math.round(225 * fade);
                    }
                });
                if (mote) motes.push(mote);
            })(i);
        }
        // Targets beyond the mote count still arrive on schedule.
        if (targets.length > count && typeof opts.onArrive === 'function') {
            for (var j = count; j < targets.length; j++) {
                (function(j) {
                    var wait = travel + j * stagger;
                    var timer = pc.spawn({
                        image: 'mote', x: targets[j].x, y: targets[j].y,
                        life: wait + 2, layer: 'overlay',
                        space: opts.space || 'screen', blend: 'add',
                        tag: tag, fieldResponse: 0,
                        scaleStart: 0.01, scaleEnd: 0.01,
                        opacityStart: 0, opacityEnd: 0,
                        onUpdate: function(p) {
                            p.opacity = 0;
                            if (p.age >= wait && !arrived[j]) {
                                arrived[j] = true;
                                opts.onArrive(j);
                            }
                        }
                    });
                    if (timer) motes.push(timer);
                })(j);
            }
        }
        if (opts.audio !== false && pc.playAudioCue) {
            pc.playAudioCue({ spawn: 'Heal2', volume: 26, pitch: 118,
                cooldown: 60, maxConcurrent: 2 },
                { x: targets[0].x, y: targets[0].y,
                  space: opts.space || 'screen' }, 'spawn');
        }
        return motes;
    }

    // teleport_out / teleport_in / teleport (manual presets).
    // x,y is the figure center; foot ring sits at the figure base
    // (y+48 at default height) and the beam extends upward from it.
    // Each phase runs opts.duration frames total (default 70):
    // 60f visible effect plus a 10f character-invisible hold.
    //   out: foot ring contracts, light column rises, motes spiral
    //        inward and upward, flash implosion; sprite then stays
    //        hidden for the final 10f before restore/complete.
    //   in:  sprite stays hidden for the first 10f, then ignition
    //        flash, column descends, motes spiral outward and
    //        downward, ring expands, settle dust over 60f.
    // Combined teleport runs out (70f), fires opts.onMidpoint
    // exactly at the phase boundary (move the character there),
    // then runs in (70f, 140f total) at opts.to {x,y} or
    // opts.toX/opts.toY (default x+192, y).
    // opts: duration (22..240 total, default 70/phase; final/first
    // 10f is the invisible hold), tint (default palette cyan
    // #73eff7; sky #41a6f6 secondary, white #f4f4f4 core),
    // height (48..240, default 144 beam height), radius (16..96, default
    // 36), motes (8..80, default 36), space, tag, seed, priority,
    // audio:false, onComplete. Passing character/battler/sprite
    // fades + vertically stretches that sprite across the phase(s)
    // and restores it at the end; combined keeps it hidden through
    // the midpoint so onMidpoint can relocate it invisibly.
    var _teleportSeq = 0;
    var _teleportHandles = [];
    // N67: custom tags must be non-empty strings. A non-string tag
    // (e.g. 123) is ignored in favor of a generated unique tag, so
    // the kill guard and core exact-match kill always see a string.
    function teleportTag(opts, fallbackPrefix) {
        if (opts && typeof opts.tag === 'string' && opts.tag)
            return opts.tag;
        if (opts && opts.tag != null)
            laserWarn('teleport non-string/empty tag ignored; ' +
                'using a generated unique tag.');
        return fallbackPrefix + (++_teleportSeq);
    }
    // Restore-on-kill guard: external killByTag/clearSceneParticles
    // would remove conductors before sprite restore runs. Intercept
    // once per core instance; cancel matching handles (restoring
    // sprites) before the kill proceeds.
    function teleportInstallKillGuard(pc) {
        if (!pc || pc._tpKillGuard) return;
        pc._tpKillGuard = true;
        var origKill = pc.killByTag;
        if (typeof origKill === 'function') {
            pc.killByTag = function(tag, force) {
                // N61: snapshot; _cancel splices the registry, and
                // a shared-tag sibling cancel must not shift the
                // iteration onto a missing handle. N62: exact tag
                // match only, mirroring core killParticlesByTag;
                // a prefix kill kills no particles, so it must not
                // cancel handles or restore sprites either.
                var snapshot = _teleportHandles.slice();
                for (var i = snapshot.length - 1; i >= 0; i--) {
                    if (snapshot[i].tag === tag) {
                        snapshot[i]._cancel();
                        // N69: a non-force kill exempts the protected
                        // conductor, which would otherwise survive
                        // invisibly to tail expiry after the cancel
                        // already restored the sprite. Retire the
                        // exact conductor particle; the shared-tag
                        // visuals still die through origKill below.
                        if (pc.killParticle && snapshot[i].conductor)
                            pc.killParticle(snapshot[i].conductor);
                    }
                }
                return origKill.call(pc, tag, force);
            };
        }
        var origClear = pc.clearSceneParticles;
        if (typeof origClear === 'function') {
            pc.clearSceneParticles = function() {
                var snapshot = _teleportHandles.slice();
                for (var i = snapshot.length - 1; i >= 0; i--) {
                    snapshot[i]._cancel();
                }
                return origClear.apply(pc, arguments);
            };
        }
    }
    function teleportUnregister(handle) {
        var i = _teleportHandles.indexOf(handle);
        if (i >= 0) _teleportHandles.splice(i, 1);
    }
    function teleportClamp(v, lo, hi, fallback) {
        var n = Number(v);
        if (!isFinite(n)) return fallback;
        return Math.max(lo, Math.min(hi, n));
    }
    function teleportSpriteState(opts) {
        if (opts._tpCombined && opts._tpState) return opts._tpState;
        if (!opts.sprite && !opts.character && !opts.battler) return null;
        var spr = resolveBehindSprite(opts);
        if (!spr) return null;
        // Overlap guard: cancel any live phase on this sprite and
        // restore it BEFORE capturing the baseline, so the new
        // phase never inherits a mid-fade opacity/scale.
        // N61: snapshot; oh.stop() force-kills by tag, whose guard
        // cancels shared-tag siblings and splices the registry.
        var overlapSnapshot = _teleportHandles.slice();
        for (var oi = overlapSnapshot.length - 1; oi >= 0; oi--) {
            var oh = overlapSnapshot[oi];
            if (oh._tpState && oh._tpState.sprite === spr) oh.stop();
        }
        var state = {
            sprite: spr,
            opacity: (typeof spr.opacity === 'number') ? spr.opacity : 255,
            scaleX: (spr.scale && typeof spr.scale.x === 'number') ? spr.scale.x : 1,
            scaleY: (spr.scale && typeof spr.scale.y === 'number') ? spr.scale.y : 1
        };
        if (opts._tpCombined) opts._tpState = state;
        return state;
    }
    function teleportApplySprite(state, dir, t) {
        if (!state || !state.sprite) return;
        var spr = state.sprite;
        var e, fade, stretch, squeeze;
        if (dir === 'out') {
            e = t * t * (3 - 2 * t);
            fade = t < 0.35 ? 1 : 1 - Math.pow((t - 0.35) / 0.65, 1.6);
            stretch = 1 + 0.28 * e;
            squeeze = 1 - 0.20 * e;
        } else {
            e = 1 - Math.pow(1 - t, 3);
            fade = Math.min(1, Math.pow(t / 0.65, 1.4));
            // Settle overshoot: stretch decays with the ease, dips
            // slightly past 1 mid-settle, then rests exactly at 1.
            stretch = 1 + 0.28 * (1 - e) -
                0.04 * Math.sin(t * Math.PI) * t;
            squeeze = 1 - 0.20 * (1 - e) +
                0.02 * Math.sin(t * Math.PI) * t;
            if (t >= 1) { stretch = 1; squeeze = 1; fade = 1; }
        }
        spr.opacity = Math.round(state.opacity * Math.max(0, Math.min(1, fade)));
        if (spr.scale) {
            spr.scale.x = state.scaleX * squeeze;
            spr.scale.y = state.scaleY * stretch;
        }
    }
    function teleportRestoreSprite(state) {
        if (!state || !state.sprite) return;
        state.sprite.opacity = state.opacity;
        if (state.sprite.scale) {
            state.sprite.scale.x = state.scaleX;
            state.sprite.scale.y = state.scaleY;
        }
    }
    function spawnTeleportPhase(x, y, opts, dir) {
        var pc = core(); if (!pc) return null;
        opts = opts || {};
        var duration = Math.round(teleportClamp(opts.duration, 22, 240, 70));
        var hold = 10;
        var visibleDuration = duration - hold;
        var effectOffset = dir === 'in' ? hold : 0;
        var height = teleportClamp(opts.height, 48, 240, 144);
        var radius = teleportClamp(opts.radius, 16, 96, 36);
        var moteCount = Math.round(teleportClamp(opts.motes, 8, 80, 36));
        var tint = parseTint(opts.tint, 0x73eff7);
        var secondary = (opts.tint == null) ? 0x41a6f6 : brightenTint(tint, 0.25);
        var white = 0xf4f4f4;
        var space = opts.space || 'world';
        var tag = teleportTag(opts, 'particlepreset:teleport_' + dir + ':');
        var feetY = y + Math.min(48, height / 2);
        var topY = feetY - height;
        var beamY = feetY - height / 2;
        var tail = 14;
        var life = duration + tail;
        var particles = [];
        teleportInstallKillGuard(pc);
        var state = teleportSpriteState(opts);
        var seed = (opts.seed != null && isFinite(Number(opts.seed)))
            ? (Number(opts.seed) >>> 0) || 1 : 0;
        function rnd() {
            if (!seed) return Math.random();
            seed = (seed * 1664525 + 1013904223) >>> 0;
            return seed / 4294967296;
        }
        function easeInOut(t) { return t * t * (3 - 2 * t); }
        function bell(t) { return Math.sin(Math.max(0, Math.min(1, t)) * Math.PI); }
        function add(cfg) {
            var p = pc.spawn(merge({
                x: x, y: y, life: life, layer: 'overlay', space: space,
                blend: 'add', tag: tag, priority: opts.priority || 'high',
                fieldResponse: 0, opacityStart: 0, opacityEnd: 0,
                colorStart: tint, colorEnd: secondary
            }, cfg));
            if (p) particles.push(p);
            return p;
        }
        // Light column: beam capsule rotated vertical. Outer tinted
        // sheath plus a narrower white core; width breathes, ends
        // taper through the capsule texture itself.
        function column(widthScale, color, peak, delay) {
            add({
                image: 'beam', scaleStart: 1, scaleEnd: 1,
                onUpdate: function(p) {
                    var t = Math.max(0, Math.min(1, (p.age - effectOffset - delay) / visibleDuration));
                    var grow = dir === 'out'
                        ? easeInOut(Math.min(1, t / 0.45))
                        : easeInOut(Math.min(1, (1 - t) / 0.45 + 0.25));
                    var w = widthScale * (0.35 + 0.65 * grow) *
                        (1 + 0.07 * Math.sin(p.age * 0.55));
                    p.x = x; p.y = beamY;
                    p.rotation = Math.PI / 2;
                    p.startScaleX = p.endScaleX = height / 64;
                    p.startScaleY = p.endScaleY = w;
                    p.tint = color;
                    p.opacity = Math.round(peak * Math.pow(bell(t), 0.7));
                }
            });
        }
        column(radius * 1.55 / 64, tint, 150, 0);
        column(radius * 0.95 / 64, secondary, 165, 2);
        column(radius * 0.45 / 64, white, 190, 4);
        // Central glow anchoring the figure.
        add({
            image: 'glow', scaleStart: 1, scaleEnd: 1,
            onUpdate: function(p) {
                var t = Math.max(0, Math.min(1, (p.age - effectOffset) / visibleDuration));
                var s = (radius * 2.6 / 64) * (0.8 + 0.45 * bell(t));
                p.x = x; p.y = beamY; p.rotation = 0;
                p.startScaleX = p.endScaleX = s;
                p.startScaleY = p.endScaleY = s * (height / (radius * 2.2));
                p.tint = tint;
                p.opacity = Math.round(120 * Math.pow(bell(t), 0.8));
            }
        });
        // Foot rings: contract on departure, expand on arrival.
        // Normal blend so the ring reads as a drawn circle, not glare.
        function footRing(delay, peak, color) {
            add({
                image: 'ring_a', blend: 'normal',
                scaleStart: 1, scaleEnd: 1,
                onUpdate: function(p) {
                    var t = Math.max(0, Math.min(1, (p.age - effectOffset - delay) / (visibleDuration - delay)));
                    var e = dir === 'out' ? t * t : 1 - Math.pow(1 - t, 3);
                    var r = dir === 'out'
                        ? radius * (1.35 - 1.05 * e)
                        : radius * (0.30 + 1.15 * e);
                    p.x = x; p.y = feetY - 3; p.rotation = 0;
                    p.startScaleX = p.endScaleX = (r * 2) / 64;
                    p.startScaleY = p.endScaleY = (r * 2) / 64 * 0.34;
                    p.tint = color;
                    p.opacity = Math.round(peak * bell(Math.min(1, t * 1.15)));
                }
            });
        }
        footRing(0, 235, tint);
        footRing(Math.round(visibleDuration * 0.22), 170, white);
        // Spiral motes: inward/up on departure, outward/down on
        // arrival, staggered so the column fills progressively.
        for (var i = 0; i < moteCount; i++) {
            (function(i) {
                var baseAngle = rnd() * Math.PI * 2;
                var turns = 1.4 + rnd() * 1.1;
                var delay = Math.floor(rnd() * visibleDuration * 0.38);
                var span = Math.max(8, visibleDuration - delay);
                var size = 0.16 + rnd() * 0.22;
                var lane = 0.45 + rnd() * 0.65;
                var color = (i % 5 === 0) ? white :
                    ((i % 2) ? tint : secondary);
                add({
                    image: (i % 3 === 0) ? 'mote' :
                        ((i % 3 === 1) ? 'mote_a' : 'star_a'),
                    scaleStart: size, scaleEnd: size,
                    onUpdate: function(p) {
                        var age = p.age - effectOffset - delay;
                        if (age < 0 || age > span + 6) { p.opacity = 0; return; }
                        var t = Math.max(0, Math.min(1, age / span));
                        var e = easeInOut(t);
                        var r, yy;
                        if (dir === 'out') {
                            r = radius * lane * (1 - 0.82 * e);
                            yy = feetY - height * Math.pow(e, 1.15);
                        } else {
                            r = radius * lane * (0.18 + 0.95 * e);
                            yy = topY + height * (1 - Math.pow(1 - e, 1.15));
                        }
                        var ang = baseAngle + (dir === 'out' ? 1 : -1) *
                            turns * Math.PI * 2 * e;
                        p.x = x + Math.cos(ang) * r;
                        p.y = yy + Math.sin(ang) * r * 0.16;
                        p.rotation = ang;
                        var s = size * (0.75 + 0.55 * bell(t));
                        p.startScaleX = p.endScaleX = s;
                        p.startScaleY = p.endScaleY = s;
                        p.tint = color;
                        p.opacity = Math.round(252 * Math.pow(bell(t), 0.65));
                    }
                });
            })(i);
        }
        // Vertical streak sparks racing along the column.
        for (var j = 0; j < 12; j++) {
            (function(j) {
                var laneX = (rnd() * 2 - 1) * radius * 0.55;
                var delay = Math.floor(rnd() * visibleDuration * 0.55);
                var span = Math.max(8, visibleDuration * 0.5);
                add({
                    image: 'spark_a', scaleStart: 1, scaleEnd: 1,
                    onUpdate: function(p) {
                        var age = p.age - effectOffset - delay;
                        if (age < 0 || age > span) { p.opacity = 0; return; }
                        var t = age / span;
                        var e = dir === 'out' ? t * t : 1 - (1 - t) * (1 - t);
                        p.x = x + laneX * (1 - 0.5 * e);
                        p.y = dir === 'out'
                            ? feetY - height * e
                            : topY + height * e;
                        p.rotation = Math.PI / 2;
                        p.startScaleX = p.endScaleX = 0.55 + 0.5 * bell(t);
                        p.startScaleY = p.endScaleY = 0.10;
                        p.tint = (j % 3 === 0) ? white : tint;
                        p.opacity = Math.round(220 * bell(t));
                    }
                });
            })(j);
        }
        // Flash: implosion at departure end, ignition at arrival
        // start, plus a thin shockwave ring in the same beat.
        add({
            image: 'laser_cap', scaleStart: 1, scaleEnd: 1,
            onUpdate: function(p) {
                // N66: arrival flash/ring clamp to the visible
                // window like departure; at minimum duration the
                // fixed 16f/18f tails outlasted sprite restore.
                var flashDur = Math.min(16, visibleDuration);
                var ft = dir === 'out'
                    ? (p.age - (visibleDuration - flashDur)) / flashDur
                    : (p.age - effectOffset) / flashDur;
                if (ft < 0 || ft > 1) { p.opacity = 0; return; }
                var s = (radius * 2.4 / 64) * (0.45 + 1.15 * easeInOut(ft));
                p.x = x; p.y = y; p.rotation = p.age * 0.06;
                p.startScaleX = p.endScaleX = s;
                p.startScaleY = p.endScaleY = s * 1.25;
                p.tint = white;
                p.opacity = Math.round(255 * Math.pow(1 - ft, 1.4) *
                    Math.min(1, ft / 0.18 + 0.25));
            }
        });
        add({
            image: 'ring_a', blend: 'normal', scaleStart: 1, scaleEnd: 1,
            onUpdate: function(p) {
                var ringDur = Math.min(18, visibleDuration);
                var ft = dir === 'out'
                    ? (p.age - (visibleDuration - ringDur)) / ringDur
                    : (p.age - effectOffset) / ringDur;
                if (ft < 0 || ft > 1) { p.opacity = 0; return; }
                var r = radius * (0.35 + 1.9 * easeInOut(ft));
                p.x = x; p.y = y; p.rotation = 0;
                p.startScaleX = p.endScaleX = (r * 2) / 64;
                p.startScaleY = p.endScaleY = (r * 2) / 64 * 0.82;
                p.tint = tint;
                p.opacity = Math.round(210 * (1 - ft));
            }
        });
        // Conductor: sprite fade/stretch, completion restore/callback.
        var finished = false;
        var cancelled = false;
        var conductor = add({
            image: 'mote', scaleStart: 0.01, scaleEnd: 0.01,
            protected: true, priority: 'critical',
            onUpdate: function(p) {
                p.opacity = 0; p.x = x; p.y = y;
                // Tail life outlasts the phase; never re-apply the
                // hidden end state after restore/complete.
                if (finished || cancelled) return;
                var t = dir === 'out'
                    ? Math.min(1, p.age / visibleDuration)
                    : Math.max(0, Math.min(1,
                        (p.age - hold) / visibleDuration));
                teleportApplySprite(state, dir, t);
                if (p.age >= duration && !finished) {
                    finished = true;
                    teleportUnregister(handle);
                    if (dir === 'in' || !opts._tpCombined) {
                        teleportRestoreSprite(state);
                    }
                    if (typeof opts.onComplete === 'function') {
                        try { opts.onComplete(); }
                        catch (e) { laserWarn('teleport onComplete threw: ' + e); }
                    }
                }
            }
        });
        if (opts.audio !== false && pc.playAudioCue) {
            var cue = merge({
                spawn: dir === 'out' ? 'Absorb1' : 'Teleport', volume: 60,
                pitch: dir === 'out' ? 112 : 88,
                cooldown: 0, maxConcurrent: 2
            }, (opts.audio && typeof opts.audio === 'object') ? opts.audio : {});
            // Arrival audio waits out the invisible hold so it lands
            // with the visible materialization, not the empty beat.
            var audioDelay = effectOffset;
            var cued = false;
            add({
                image: 'mote', scaleStart: 0.01, scaleEnd: 0.01,
                onUpdate: function(p) {
                    p.opacity = 0;
                    if (!cued && p.age >= audioDelay) {
                        cued = true;
                        pc.playAudioCue(cue, {x: x, y: y, space: space}, 'spawn');
                    }
                }
            });
        }
        var handle = {
            name: 'teleport_' + dir, tag: tag, particles: particles,
            conductor: conductor, duration: duration,
            visibleDuration: visibleDuration, hold: hold, height: height,
            _tpState: state,
            getParticles: function() { return particles.slice(); },
            _cancel: function() {
                if (finished || cancelled) return false;
                cancelled = true;
                teleportUnregister(handle);
                teleportRestoreSprite(state);
                return true;
            },
            stop: function() {
                if (!handle._cancel()) return false;
                pc.killByTag(tag, true);
                return true;
            }
        };
        Object.defineProperty(handle, 'active', {enumerable: true,
            get: function() { return !finished && !cancelled; }});
        _teleportHandles.push(handle);
        return handle;
    }
    function spawnTeleport(x, y, opts) {
        var pc = core(); if (!pc) return null;
        opts = opts || {};
        var duration = Math.round(teleportClamp(opts.duration, 22, 240, 70));
        var dest = (opts.to && isFinite(Number(opts.to.x)) && isFinite(Number(opts.to.y)))
            ? {x: Number(opts.to.x), y: Number(opts.to.y)}
            : (isFinite(Number(opts.toX)) && isFinite(Number(opts.toY)))
                ? {x: Number(opts.toX), y: Number(opts.toY)}
                : {x: Number(x || 0) + 192, y: Number(y || 0)};
        var tag = teleportTag(opts, 'particlepreset:teleport:');
        var outOpts = merge(opts, {tag: tag, duration: duration,
            _tpCombined: true, _tpState: null, onComplete: null});
        var out = spawnTeleportPhase(Number(x || 0), Number(y || 0), outOpts, 'out');
        if (!out) return null;
        var handle = {
            name: 'teleport', tag: tag, duration: duration * 2,
            out: out, into: null, midpointFired: false,
            particles: out.particles.slice(),
            _tpState: out._tpState,
            getParticles: function() {
                var all = out.particles.slice();
                if (handle.into) all = all.concat(handle.into.particles);
                return all;
            }
        };
        // N64: midpoint conductor is critical + protected like the
        // phase conductors; caller priority / adaptive quality /
        // pool recycling must not drop the midpoint+arrival beat
        // and strand the sprite hidden.
        var conductor = pc.spawn({
            image: 'mote', x: dest.x, y: dest.y, life: duration * 2 + 16,
            layer: 'overlay', space: opts.space || 'world', blend: 'add',
            tag: tag, priority: 'critical', protected: true,
            fieldResponse: 0,
            scaleStart: 0.01, scaleEnd: 0.01,
            opacityStart: 0, opacityEnd: 0,
            onUpdate: function(p) {
                p.opacity = 0;
                if (!handle.midpointFired && p.age >= duration) {
                    handle.midpointFired = true;
                    if (typeof opts.onMidpoint === 'function') {
                        try { opts.onMidpoint(); }
                        catch (e) { laserWarn('teleport onMidpoint threw: ' + e); }
                    }
                    // N65: onMidpoint may reentrantly stop/kill this
                    // teleport or start a new one on the same sprite
                    // (overlap guard cancels this handle). Either way
                    // the arrival must not spawn afterward and
                    // re-hide the restored sprite.
                    if (handle._tpCancelled || !p.active) return;
                    var inOpts = merge(opts, {tag: tag, duration: duration,
                        _tpCombined: true, _tpState: outOpts._tpState || null});
                    handle.into = spawnTeleportPhase(dest.x, dest.y, inOpts, 'in');
                }
            }
        });
        if (conductor) handle.particles.push(conductor);
        handle.conductor = conductor;
        if (!conductor) {
            // Spawn refusal must not strand the sprite hidden:
            // midpoint/arrival are lost, departure completes and
            // the sprite is restored immediately.
            handle.midpointFired = true;
            teleportRestoreSprite(out._tpState);
            laserWarn('teleport midpoint conductor dropped; sprite restored, arrival skipped.');
        }
        // Combined cancel restores the sprite and kills both phases
        // plus the midpoint conductor under the shared unique tag.
        // Registered after the out phase so kill-guard iteration
        // cancels this handle first; phase cancel then no-ops on
        // the already-restored state.
        handle._cancel = function() {
            if (handle._tpCancelled) return false;
            handle._tpCancelled = true;
            teleportUnregister(handle);
            teleportRestoreSprite(handle._tpState);
            return true;
        };
        handle.stop = function() {
            if (!handle._cancel()) return false;
            pc.killByTag(tag, true);
            return true;
        };
        Object.defineProperty(handle, 'active', {enumerable: true,
            get: function() {
                return !handle._tpCancelled &&
                    (out.active || (handle.into && handle.into.active) ||
                     !handle.midpointFired);
            }});
        _teleportHandles.push(handle);
        return handle;
    }

    // helix_rise (manual preset; BattleEngine also spawns it on
    // each target of a $helix_rise-tagged skill). Timeline at the
    // default 216f: 0-120 two lines draw upward as a narrowing
    // double helix (128px base diameter -> 0 at the top, 144px
    // tall, rendered core ~4.5px at the base tapering to ~1.5px
    // at the touch; nominal thick calibration 9 -> 3 below), the bottom
    // end trailing off through white to transparent snake-style;
    // at 120 the lines touch at (x, y-144), a soft chime sounds,
    // 24 motes burst radially, and both lines fade out completely
    // over the first 16f of the explosion. Each line is sampled
    // from chained quadratic Bezier spans. Motes flare outward,
    // then follow quadratic Bezier paths into the battler center
    // (opts.absorbX/absorbY; default x, y-64), shrinking and
    // fading only as they are absorbed, all by 216.
    // opts.duration scales the whole timeline keeping the
    // 120/96 rise/explosion split.
    var _helixSeq = 0;
    var _helixHandles = [];
    // N75: external kill / scene clear removes the protected
    // conductor; cancel matching handles first so handle.active
    // and the registry do not leak. Exact internal-tag match only.
    // Scene clears also run inside ParticleCore (goto/push/
    // terminate), bypassing the public clearSceneParticles
    // wrapper, so a core clear listener cancels every live helix.
    function helixCancelAll() {
        var snapshot = _helixHandles.slice();
        for (var i = snapshot.length - 1; i >= 0; i--) {
            snapshot[i]._cancel();
        }
    }
    function helixInstallKillGuard(pc) {
        if (!pc || pc._helixKillGuard) return;
        pc._helixKillGuard = true;
        var origKill = pc.killByTag;
        if (typeof origKill === 'function') {
            pc.killByTag = function(tag, force) {
                var snapshot = _helixHandles.slice();
                for (var i = snapshot.length - 1; i >= 0; i--) {
                    if (snapshot[i].tag === tag) {
                        snapshot[i]._cancel();
                        if (pc.killParticle && snapshot[i].conductor)
                            pc.killParticle(snapshot[i].conductor);
                    }
                }
                return origKill.call(pc, tag, force);
            };
        }
        var origClear = pc.clearSceneParticles;
        if (typeof origClear === 'function') {
            pc.clearSceneParticles = function() {
                helixCancelAll();
                return origClear.apply(pc, arguments);
            };
        }
        if (typeof pc.addClearListener === 'function')
            pc.addClearListener(helixCancelAll);
    }
    function helixMixTint(a, b, t) {
        t = Math.max(0, Math.min(1, t));
        var r = Math.round(((a >> 16) & 255) + (((b >> 16) & 255) - ((a >> 16) & 255)) * t);
        var g = Math.round(((a >> 8) & 255) + (((b >> 8) & 255) - ((a >> 8) & 255)) * t);
        var bl = Math.round((a & 255) + ((b & 255) - (a & 255)) * t);
        return (r << 16) | (g << 8) | bl;
    }
    function spawnHelixRise(x, y, opts) {
        var pc = core(); if (!pc) return null;
        opts = opts || {};
        helixInstallKillGuard(pc);
        if (!laserFinite(x) || !laserFinite(y)) {
            laserWarn('helix_rise spawn coordinates non-finite; spawn aborted.');
            return null;
        }
        x = Number(x); y = Number(y);
        var duration = Math.round(laserClamp(opts.duration, 30, 600, 216));
        var rise = Math.max(10, Math.round(duration * 120 / 216));
        var burst = Math.max(10, duration - rise);
        // Mote burst/absorb split inside the burst phase: a short
        // outward flare, then quadratic Bezier travel into the
        // battler center. Per-mote arrival varies inside the
        // absorb phase; no mote outlives the burst.
        var moteFlare = Math.max(1, Math.round(burst * 0.30));
        var moteAbsorb = Math.max(1, burst - moteFlare);
        var height = laserClamp(opts.height, 48, 480, 144);
        var width = laserClamp(opts.width, 24, 384, 128);
        var turns = laserClamp(opts.turns, 0.5, 6, 2);
        var space = opts.space;
        if (space != null && space !== 'world' && space !== 'screen') {
            laserWarn('helix_rise invalid space "' + space + '"; using world.');
            space = null;
        }
        space = space || 'world';
        var primary = parseTint(opts.tint != null ? opts.tint : opts.colorStart,
            0x38b764) & 0xffffff;
        var secondary = (opts.tint == null && opts.colorStart == null)
            ? 0xa7f070 : brightenTint(primary, 0.55);
        var white = 0xf4f4f4;
        // Unique internal tag per instance (N89 class): a caller
        // tag shared with another preset must not make stop()
        // force-kill that preset. opts.tag is kept as handle.userTag
        // and still selects this instance in ParticlePresets.stop.
        var userTag = (typeof opts.tag === 'string' && opts.tag)
            ? opts.tag : null;
        if (opts.tag != null && !userTag)
            laserWarn('helix_rise non-string/empty tag ignored.');
        var tag = 'particlepreset:helix_rise:' + (++_helixSeq) +
            ':' + Math.floor(Math.random() * 1000000000);
        var touchX = x, touchY = y - height;
        var absorbX = laserFinite(opts.absorbX) ?
            Number(opts.absorbX) : x;
        var absorbY = laserFinite(opts.absorbY) ?
            Number(opts.absorbY) : y - 64;
        // N76: no blanket +14f tail. Each particle class carries
        // only its visible life (lines/flash below, motes and the
        // conductor end exactly at duration; the core conductor
        // catch-up fires completion on the death frame).
        var life = duration;
        var particles = [];
        var seed = (opts.seed != null && isFinite(Number(opts.seed)))
            ? (Number(opts.seed) >>> 0) || 1 : 0;
        function rnd() {
            if (!seed) return Math.random();
            seed = (seed * 1664525 + 1013904223) >>> 0;
            return seed / 4294967296;
        }
        function clamp01(v) { return Math.max(0, Math.min(1, v)); }
        function add(cfg) {
            var p = pc.spawn(merge({
                x: x, y: y, life: life, layer: 'overlay', space: space,
                blend: 'add', tag: tag, priority: opts.priority || 'high',
                fieldResponse: 0, opacityStart: 0, opacityEnd: 0,
                colorStart: primary, colorEnd: secondary
            }, cfg));
            if (p) particles.push(p);
            return p;
        }
        // Helix point at height fraction s (0 base, 1 touch). The
        // radius narrows linearly to zero so both lines meet
        // exactly at (touchX, touchY); the sin term squashes the
        // orbit vertically for a shallow 3D read. At s=0 the two
        // phases sit at x-width/2 and x+width/2 (128px diameter).
        function helixControl(s, phase) {
            var r = (width / 2) * (1 - s);
            var ang = phase + turns * Math.PI * 2 * s;
            return {
                x: x + Math.cos(ang) * r,
                y: y - height * s + Math.sin(ang) * r * 0.16
            };
        }
        // Quadratic Bezier line construction (doctrine A26):
        // helix samples are control points; spans join consecutive
        // control-point midpoints, so the drawn line is a chain of
        // quadratic Bezier curves with continuous tangents.
        function quadraticPoint(a, c, b, t) {
            var u = 1 - t;
            return {
                x: u * u * a.x + 2 * u * t * c.x + t * t * b.x,
                y: u * u * a.y + 2 * u * t * c.y + t * t * b.y
            };
        }
        function quadraticTangent(a, c, b, t) {
            return {
                x: 2 * (1 - t) * (c.x - a.x) + 2 * t * (b.x - c.x),
                y: 2 * (1 - t) * (c.y - a.y) + 2 * t * (b.y - c.y)
            };
        }
        function helixPoint(s, phase) {
            if (s >= 1) {
                var end = helixControl(1, phase);
                var near = helixControl(0.99, phase);
                end.tangent = {x:end.x - near.x, y:end.y - near.y};
                return end;
            }
            if (s <= 0) {
                var start = helixControl(0, phase);
                var next = helixControl(0.01, phase);
                start.tangent = {x:next.x - start.x,
                    y:next.y - start.y};
                return start;
            }
            var span = 1 / Math.max(8, Math.round(turns * 12));
            var k = Math.max(0, Math.min(
                Math.ceil(1 / span) - 1, Math.floor(s / span)));
            var s0 = k * span, s1 = Math.min(1, s0 + span);
            var c = helixControl((s0 + s1) / 2, phase);
            var a = (s0 <= 0) ? helixControl(0, phase) : (function() {
                var p0 = helixControl(Math.max(0, s0 - span / 2), phase);
                var p1 = helixControl(Math.min(1, s0 + span / 2), phase);
                return {x:(p0.x + p1.x) / 2, y:(p0.y + p1.y) / 2};
            })();
            var b = (s1 >= 1) ? helixControl(1, phase) : (function() {
                var p0 = helixControl(Math.max(0, s1 - span / 2), phase);
                var p1 = helixControl(Math.min(1, s1 + span / 2), phase);
                return {x:(p0.x + p1.x) / 2, y:(p0.y + p1.y) / 2};
            })();
            var t = s1 > s0 ? (s - s0) / (s1 - s0) : 0;
            var pt = quadraticPoint(a, c, b, t);
            pt.tangent = quadraticTangent(a, c, b, t);
            return pt;
        }
        // Head height fraction over the rise: mild acceleration
        // into the touch so the meeting reads as an impact.
        function headAt(age) {
            var t = clamp01(age / rise);
            return t * (0.85 + 0.15 * t);
        }
        // Visible window trails the head snake-style: the bottom
        // end is head-0.62 once the line is long enough, so the
        // lower helix dissolves as the lines lengthen.
        var TRAIL = 0.62;
        var segCount = Math.max(36, Math.min(72, Math.round(height / 2.6)));
        function line(phase, color) {
            for (var i = 0; i < segCount; i++) {
                (function(i) {
                    var s = segCount === 1 ? 0 : i / (segCount - 1);
                    var pt = helixPoint(s, phase);
                    var rot = Math.atan2(pt.tangent.y, pt.tangent.x);
                    var segLen = Math.sqrt(
                        pt.tangent.x * pt.tangent.x +
                        pt.tangent.y * pt.tangent.y) / segCount;
                    // Nominal calibration only: rendered core
                    // reads ~thick/2 (4.5px base -> 1.5px touch).
                    var thick = 9 + (3 - 9) * s;
                    add({
                        image: 'helix_segment', blend: 'normal',
                        life: rise + 17,
                        scaleStart: 1, scaleEnd: 1,
                        onUpdate: function(p) {
                            var head = headAt(p.age);
                            var tail = Math.max(0, head - TRAIL);
                            if (s > head || s < tail) { p.opacity = 0; return; }
                            // Explosion fades both lines out
                            // completely over its first 16f.
                            var lineFade = 1;
                            if (p.age > rise) {
                                var ft = clamp01((p.age - rise) / 16);
                                lineFade = Math.pow(1 - ft, 1.5);
                            }
                            if (lineFade <= 0) { p.opacity = 0; return; }
                            var tailFade = clamp01((s - tail) / 0.16);
                            var headFade = clamp01((head - s) / 0.025 + 0.2);
                            p.x = pt.x; p.y = pt.y; p.rotation = rot;
                            p.startScaleX = p.endScaleX =
                                Math.max(0.05, segLen * 2.1 / 64);
                            // helix_segment sheet is 64x8 (alpha
                            // rows 31/131/241/255/255/241/131/31
                            // at center; full-alpha core 2px,
                            // near-full 4px), not 64x16 with a 6px
                            // flat core. scaleY = thick/6 is the
                            // retained calibration: rendered core
                            // reads ~thick/2 = 4.5px base -> 1.5px
                            // touch, the preferred thinner read.
                            // Do not retune from the old 9->3px
                            // claim; that lands 2x off. Segment
                            // overlap leaves no pinch gaps.
                            p.startScaleY = p.endScaleY = thick / 6;
                            // Bottom end fades through white
                            // before fading out.
                            var whiteMix = Math.pow(1 - tailFade, 2) * 0.92;
                            p.tint = helixMixTint(color, white, whiteMix);
                            p.opacity = Math.round(252 *
                                Math.pow(tailFade, 0.8) * headFade * lineFade);
                        }
                    });
                })(i);
            }
        }
        // Strong continuous ribbon trails behind the two head
        // particles, same construction as the pixie_fire_dash /
        // prismatic missile tail: one merged
        // prebuilt PIXI.Strip triangle path per soft pass
        // (outer/mid/core/white), longitudinal tail-white fade
        // baked into cached gradient textures. Boundary
        // points/normals/widths are precomputed once from the
        // quadratic Bezier helix in layer pixels; per frame
        // only the visible tail/head window vertices, reveal
        // uvs and alpha change. The segment-sprite line()
        // above remains only as a fallback when Strip or the
        // layer container is unavailable.
        var ribbons = [];
        var ribbonBands = 80;
        function cancelRibbons() {
            for (var ri = 0; ri < ribbons.length; ri++) {
                var rb = ribbons[ri];
                if (!rb.active) continue;
                rb.active = false;
                for (var si = 0; si < rb.strips.length; si++) {
                    var strip = rb.strips[si];
                    strip.visible = false;
                    if (strip.parent)
                        strip.parent.removeChild(strip);
                }
            }
            ribbons.length = 0;
        }
        function makeRibbon(phase, color) {
            if (typeof PIXI === 'undefined' || !PIXI.Strip ||
                    !pc.getLayerContainer ||
                    (space === 'world' && !pc.worldToLayerPixels))
                return null;
            var layer = pc.getLayerContainer('overlay');
            if (!layer) return null;
            var passes = [
                {scale:3.2, alpha:0.28,
                    color:helixMixTint(color, 0x262b44, 0.35)},
                {scale:2.1, alpha:0.48, color:color},
                {scale:1.25, alpha:0.78,
                    color:helixMixTint(color, white, 0.35)},
                {scale:0.50, alpha:0.70, color:white}
            ];
            var strips = [];
            for (var pi = 0; pi < passes.length; pi++) {
                var entry = ribbonTexture('helix',
                    passes[pi].color, passes[pi].alpha);
                if (!entry) return null;
                var strip = makeRibbonStrip(entry.texture,
                    ribbonBands + 3);
                layer.addChild(strip);
                strips.push(strip);
            }
            var origin = {x:x, y:y};
            if (space === 'world')
                pc.worldToLayerPixels(x, y, 'overlay', origin);
            var pts = [];
            var pos = {x:0, y:0};
            for (var i = 0; i <= ribbonBands; i++) {
                var s = i / ribbonBands;
                var pt = helixPoint(s, phase);
                var len = Math.sqrt(pt.tangent.x * pt.tangent.x +
                    pt.tangent.y * pt.tangent.y) || 1;
                pos.x = pt.x; pos.y = pt.y;
                if (space === 'world')
                    pc.worldToLayerPixels(pt.x, pt.y,
                        'overlay', pos);
                pts.push({
                    s: s, x: pos.x, y: pos.y,
                    nx: -pt.tangent.y / len,
                    ny: pt.tangent.x / len,
                    // Core half-width: rendered core ~4.5px at
                    // the base tapering to ~1.5px at the touch,
                    // the retained preferred thinner read.
                    w: 2.25 - 1.5 * s
                });
            }
            var scratch = [];
            for (var j = 0; j < ribbonBands + 3; j++)
                scratch.push({s:0, x:0, y:0, nx:0, ny:0, w:0});
            var ribbon = {
                strips: strips, active: true, pts: pts,
                scratch: scratch, passes: passes,
                originX: origin.x, originY: origin.y
            };
            ribbons.push(ribbon);
            return ribbon;
        }
        function ribbonSample(ribbon, s, out) {
            var f = Math.max(0, Math.min(1, s)) * ribbonBands;
            var i = Math.min(ribbonBands - 1, Math.floor(f));
            var t = f - i;
            var a = ribbon.pts[i], b = ribbon.pts[i + 1];
            out.s = s;
            out.x = a.x + (b.x - a.x) * t;
            out.y = a.y + (b.y - a.y) * t;
            out.nx = a.nx + (b.nx - a.nx) * t;
            out.ny = a.ny + (b.ny - a.ny) * t;
            var nl = Math.sqrt(out.nx * out.nx +
                out.ny * out.ny) || 1;
            out.nx /= nl; out.ny /= nl;
            out.w = a.w + (b.w - a.w) * t;
            return out;
        }
        var _ribbonOrigin = {x:0, y:0};
        function drawRibbons(age) {
            if (!ribbons.length) return;
            var head = headAt(age);
            var tail = Math.max(0, head - TRAIL);
            var lineFade = 1;
            if (age > rise) {
                var ft = clamp01((age - rise) / 16);
                lineFade = Math.pow(1 - ft, 1.5);
            }
            // Camera translation since build (world space on
            // maps); battle/screen delta is zero.
            var dx = 0, dy = 0;
            if (space === 'world' && ribbons[0]) {
                pc.worldToLayerPixels(x, y, 'overlay',
                    _ribbonOrigin);
                dx = _ribbonOrigin.x - ribbons[0].originX;
                dy = _ribbonOrigin.y - ribbons[0].originY;
            }
            for (var ri = 0; ri < ribbons.length; ri++) {
                var ribbon = ribbons[ri];
                if (!ribbon.active) continue;
                if (lineFade <= 0 || head - tail < 0.004) {
                    for (var hi = 0; hi < ribbon.strips.length;
                            hi++)
                        ribbon.strips[hi].visible = false;
                    continue;
                }
                // Visible boundary samples: exact clipped tail
                // and head plus every fixed boundary between,
                // so the ribbon neither overshoots the head
                // nor lags the dissolving tail. One extra
                // tapered point past the head replaces the
                // former per-band head fade.
                var count = 0;
                ribbonSample(ribbon, tail,
                    ribbon.scratch[count++]);
                var first = Math.ceil(tail * ribbonBands);
                var last = Math.floor(head * ribbonBands);
                for (var i = first; i <= last; i++) {
                    var bs = i / ribbonBands;
                    if (bs <= tail + 0.0001 ||
                            bs >= head - 0.0001) continue;
                    ribbonSample(ribbon, bs,
                        ribbon.scratch[count++]);
                }
                ribbonSample(ribbon, head,
                    ribbon.scratch[count++]);
                var tip = ribbon.scratch[count];
                ribbonSample(ribbon,
                    Math.min(1, head + 0.004), tip);
                tip.w *= 0.45;
                count++;
                for (var pi = 0; pi < ribbon.passes.length;
                        pi++) {
                    var pass = ribbon.passes[pi];
                    var strip = ribbon.strips[pi];
                    var verts = strip.vertices;
                    var uvs = strip.uvs;
                    for (var b = 0; b < ribbonBands + 3; b++) {
                        var p0 = ribbon.scratch[
                            Math.min(b, count - 1)];
                        var w0 = p0.w * pass.scale;
                        var o = b * 4;
                        verts[o] = p0.x + dx + p0.nx * w0;
                        verts[o + 1] = p0.y + dy + p0.ny * w0;
                        verts[o + 2] = p0.x + dx - p0.nx * w0;
                        verts[o + 3] = p0.y + dy - p0.ny * w0;
                        var u = clamp01((p0.s - tail) / 0.20);
                        uvs[o] = u; uvs[o + 1] = 0;
                        uvs[o + 2] = u; uvs[o + 3] = 1;
                    }
                    strip.alpha = lineFade;
                    strip.visible = true;
                    // PIXI 2.2.9 Strip re-uploads uvs only on
                    // the dirty path; buffers are ~2KB/strip.
                    strip.dirty = true;
                }
            }
        }
        var ribbonPrimary = makeRibbon(0, primary);
        var ribbonSecondary = ribbonPrimary ?
            makeRibbon(Math.PI, secondary) : null;
        if (!ribbonPrimary || !ribbonSecondary) {
            cancelRibbons();
            line(0, primary);
            line(Math.PI, secondary);
        }
        // The two visible particles drawing the helix. Their
        // positions use the unchanged headAt/helixPoint path;
        // ribbons above are only their strong trails. At touch
        // both heads meet exactly at (touchX, touchY), then fade
        // with the trails over the existing 16f explosion window.
        function headParticle(phase, color) {
            return add({
                image: 'glow', blend: 'add',
                life: rise + 17,
                scaleStart: 1, scaleEnd: 1,
                onUpdate: function(p) {
                    var head = headAt(p.age);
                    var pt = helixPoint(head, phase);
                    var fade = 1;
                    if (p.age > rise) {
                        var ft = clamp01((p.age - rise) / 16);
                        fade = Math.pow(1 - ft, 1.5);
                    }
                    p.x = pt.x; p.y = pt.y;
                    p.rotation = Math.atan2(
                        pt.tangent.y, pt.tangent.x);
                    var sc = 0.58 - 0.30 * head;
                    p.startScaleX = p.endScaleX = sc * 1.35;
                    p.startScaleY = p.endScaleY = sc;
                    p.tint = helixMixTint(color, white, 0.45);
                    p.opacity = Math.round(255 * fade);
                }
            });
        }
        headParticle(0, primary);
        headParticle(Math.PI, secondary);
        // Touch flash: brief white-green glow at the meeting point.
        add({
            image: 'glow', scaleStart: 1, scaleEnd: 1,
            life: rise + 19,
            onUpdate: function(p) {
                var ft = (p.age - rise) / 18;
                if (ft < 0 || ft > 1) { p.opacity = 0; return; }
                var s = 0.35 + 0.85 * (1 - Math.pow(1 - ft, 2));
                p.x = touchX; p.y = touchY; p.rotation = 0;
                p.startScaleX = p.endScaleX = s;
                p.startScaleY = p.endScaleY = s;
                p.tint = helixMixTint(secondary, white, 0.55);
                p.opacity = Math.round(230 * Math.pow(1 - ft, 1.3) *
                    Math.min(1, ft / 0.15 + 0.3));
            }
        });
        // Explosion: 24 motes burst radially from the touch point,
        // flare outward briefly, then curve along quadratic Bezier
        // paths into the battler center and are absorbed: each
        // mote shrinks and fades only in its final approach, at a
        // per-mote arrival time, instead of fading in place.
        var moteCount = Math.round(laserClamp(opts.motes, 4, 64, 24));
        var moteAbsorbDurations = [];
        for (var m = 0; m < moteCount; m++) {
            (function(m) {
                var ang = (m / moteCount) * Math.PI * 2 + rnd() * 0.5;
                var flareDist = 34 + rnd() * 30;
                var size = 0.42 + rnd() * 0.26;
                var color = (m % 4 === 0) ? white :
                    ((m % 2) ? primary : secondary);
                var delay = Math.floor(rnd() * 4);
                var flareDur = Math.max(1,
                    moteFlare * (0.72 + rnd() * 0.28));
                var absorbDur = Math.max(1, Math.min(
                    burst - delay - flareDur,
                    moteAbsorb * (0.68 + rnd() * 0.32)));
                moteAbsorbDurations.push(absorbDur);
                var start = {x:touchX, y:touchY};
                var flare = {
                    x: touchX + Math.cos(ang) * flareDist,
                    y: touchY + Math.sin(ang) * flareDist * 0.72 - 8
                };
                // Control point continues the outward flare past its
                // endpoint, bowed sideways, so absorption curves in
                // instead of reversing along a straight line.
                var control = {
                    x: flare.x + Math.cos(ang) * 22 -
                        Math.sin(ang) * (10 + rnd() * 14),
                    y: flare.y + Math.sin(ang) * 16 +
                        Math.cos(ang) * (10 + rnd() * 14)
                };
                var center = {x:absorbX, y:absorbY};
                add({
                    image: (m % 3 === 0) ? 'mote' :
                        ((m % 3 === 1) ? 'mote_a' : 'mote_b'),
                    blend: 'normal',
                    scaleStart: size, scaleEnd: size,
                    onUpdate: function(p) {
                        var age = p.age - rise - delay;
                        var total = flareDur + absorbDur;
                        if (age < 0 || age > total) {
                            p.opacity = 0; return;
                        }
                        var pt, absorbT = 0;
                        if (age <= flareDur) {
                            var ft = clamp01(age / flareDur);
                            var fe = 1 - Math.pow(1 - ft, 2);
                            pt = {
                                x: start.x + (flare.x - start.x) * fe,
                                y: start.y + (flare.y - start.y) * fe
                            };
                        } else {
                            absorbT = clamp01(
                                (age - flareDur) / absorbDur);
                            // Ease-in travel: motes accelerate into
                            // the center as they are absorbed.
                            var at = absorbT * absorbT *
                                (3 - 2 * absorbT);
                            pt = quadraticPoint(
                                flare, control, center, at);
                        }
                        p.x = pt.x; p.y = pt.y;
                        p.rotation = ang;
                        var shrink = 1 - 0.78 *
                            Math.pow(absorbT, 2.2);
                        var sc = size * 1.18 * shrink;
                        p.startScaleX = p.endScaleX = sc;
                        p.startScaleY = p.endScaleY = sc;
                        p.tint = color;
                        var absorbFade = absorbT <= 0.72 ? 1 :
                            Math.pow(1 - (absorbT - 0.72) / 0.28, 0.8);
                        p.opacity = Math.round(240 *
                            Math.min(1, age / 3 + 0.25) * absorbFade);
                    }
                });
            })(m);
        }
        // Conductor: touch chime + completion callback.
        var finished = false;
        var cancelled = false;
        var chimed = false;
        var conductor = add({
            image: 'mote', scaleStart: 0.01, scaleEnd: 0.01,
            protected: true, priority: 'critical',
            onUpdate: function(p) {
                p.opacity = 0; p.x = touchX; p.y = touchY;
                drawRibbons(p.age);
                if (finished || cancelled) return;
                if (!chimed && p.age >= rise) {
                    chimed = true;
                    if (opts.audio !== false && pc.playAudioCue) {
                        var cue = merge({
                            spawn: 'Ice5', volume: 40, pitch: 100,
                            cooldown: 0, maxConcurrent: 2
                        }, (opts.audio && typeof opts.audio === 'object')
                            ? opts.audio : {});
                        pc.playAudioCue(cue, {x: touchX, y: touchY,
                            space: space}, 'spawn');
                    }
                }
                if (p.age >= duration && !finished) {
                    finished = true;
                    cancelRibbons();
                    var hi = _helixHandles.indexOf(handle);
                    if (hi >= 0) _helixHandles.splice(hi, 1);
                    if (typeof opts.onComplete === 'function') {
                        try { opts.onComplete(); }
                        catch (e) { laserWarn('helix_rise onComplete threw: ' + e); }
                    }
                }
            }
        });
        var conductorLost = false;
        var lostParticlesKilled = false;
        var handle = {
            name: 'helix_rise', tag: tag, userTag: userTag,
            particles: particles,
            conductor: conductor, duration: duration, rise: rise,
            burst: burst, moteFlare: moteFlare,
            moteAbsorb: moteAbsorb,
            moteAbsorbDurations: moteAbsorbDurations,
            absorb: {x:absorbX, y:absorbY},
            ribbonCount: ribbons.length,
            ribbonBands: ribbonBands,
            height: height, width: width,
            touch: {x: touchX, y: touchY},
            getParticles: function() { return particles.slice(); },
            _cancel: function() {
                if (finished || (cancelled && !conductorLost))
                    return false;
                cancelled = true;
                cancelRibbons();
                var hi = _helixHandles.indexOf(handle);
                if (hi >= 0) _helixHandles.splice(hi, 1);
                return true;
            },
            stop: function() {
                // Conductor lost at spawn: handle is already
                // inactive, but stop() still kills the remaining
                // line/mote particles once (N75).
                if (conductorLost) {
                    if (lostParticlesKilled) return false;
                    lostParticlesKilled = true;
                    handle._cancel();
                    pc.killByTag(tag, true);
                    return true;
                }
                if (!handle._cancel()) return false;
                pc.killByTag(tag, true);
                return true;
            }
        };
        Object.defineProperty(handle, 'active', {enumerable: true,
            get: function() { return !finished && !cancelled; }});
        if (!conductor) {
            // N75: conductor spawn refused (budget/container).
            // Mark inactive instead of leaking active===true
            // forever; the handle stays registered so stop()
            // still kills the line/mote particles. No chime /
            // onComplete in this failure path.
            conductorLost = true;
            cancelled = true;
            cancelRibbons();
            laserWarn('helix_rise conductor dropped (pool ' +
                'saturated); sequence inactive, no audio.');
        }
        _helixHandles.push(handle);
        return handle;
    }


    // tri_slash (sequenced preset; BattleEngine $tri_slash hookup): 3 straight
    // slashes, same size, different angles, loosely overlapping
    // the spawn center. Sequence at equal interval: slash n
    // starts at n*interval and draws over `draw` frames (hit
    // frame = start+draw). Each slash is built from 16 cropped
    // texture segments (frameCols 16 over the 128px sheet, exact
    // 8px slices). A25 audit 2026-12-24: retained — reveal-only
    // slicing, segments reassemble the whole authored slash
    // exactly (no shape forcing); fewer slices would coarsen
    // the OP-approved fluid stroke/fade front. A stroke head
    // reveals the segments in order;
    // the frame drawing completes, a soft directional fade
    // front starts at the stroke origin and travels to the tip
    // over `fade` frames, thinning as it passes. Slices are
    // independent: fading is never triggered by, or synced to,
    // the next slash. Default interval 24 / draw 12 / fade 20:
    // starts 0/24/48, hits 12/36/60, each slice lives 32f and
    // overlaps the next by 8f, total 80f. Slash1 SE per slash,
    // pitch 100/112/125.
    var _triSeq = 0;
    var _triHandles = [];
    // N96: validate against the ParticleCore accepted priorities
    // (priorityOf); invalid values warn and fall back to 'high',
    // matching the laser presets. The conductor stays critical.
    function triPriority(opts) {
        if (!opts || opts.priority == null) return 'high';
        var priority = String(opts.priority).toLowerCase();
        if (['critical','high','normal','low','ambient','residue']
                .indexOf(priority) < 0) {
            laserWarn('tri_slash invalid priority "' +
                opts.priority + '"; using high.');
            return 'high';
        }
        return priority;
    }
    // N90: validate audio overrides; non-finite values fall back
    // to the cue defaults instead of reaching ParticleCore as
    // NaN. Base pitch scales 100/112/125 across the three slashes
    // (also for a replacement SE name); the scaled pitch clamps
    // to the core 50..150 audible range. spawn:false silences.
    function triAudioCue(opts, n) {
        var pitches = [100, 112, 125];
        var cue = {spawn: 'Slash1', volume: 60, pitch: pitches[n],
            cooldown: 0, maxConcurrent: 3};
        var audio = (opts && opts.audio &&
            typeof opts.audio === 'object' &&
            Object.prototype.toString.call(opts.audio) !==
                '[object Array]') ? opts.audio : null;
        if (!audio) return cue;
        if (typeof audio.spawn === 'string' && audio.spawn)
            cue.spawn = audio.spawn;
        else if (audio.spawn === false) cue.spawn = false;
        if (audio.volume != null)
            cue.volume = laserFinite(audio.volume)
                ? Math.max(0, Math.min(100, Number(audio.volume)))
                : 60;
        if (audio.cooldown != null)
            cue.cooldown = laserFinite(audio.cooldown)
                ? Math.max(0, Number(audio.cooldown)) : 0;
        if (audio.maxConcurrent != null)
            cue.maxConcurrent = laserFinite(audio.maxConcurrent)
                ? Math.max(1, Number(audio.maxConcurrent)) : 3;
        if (audio.pitchVar != null && laserFinite(audio.pitchVar))
            cue.pitchVar = Number(audio.pitchVar);
        if (audio.distance != null && laserFinite(audio.distance) &&
                Number(audio.distance) > 0)
            cue.distance = Number(audio.distance);
        var basePitch = laserFinite(audio.pitch)
            ? Number(audio.pitch) : 100;
        cue.pitch = Math.max(50, Math.min(150,
            Math.round(basePitch * pitches[n] / 100)));
        return cue;
    }
    // N88: anchor resolution + tracking. Battler/sprite anchors
    // use the sprite frame center (same resolution BattleEngine
    // uses for the $tri_slash hookup), screen space; character
    // anchors use the map character point, world space. Returns
    // undefined when no anchor was supplied, null when a supplied
    // anchor cannot resolve (spawn aborts). The anchor ref is
    // kept so spawnTriSlash can re-resolve the center each frame
    // and offset the sequence by the delta from the spawn center
    // (unless opts.track === false); a vanished anchor (battler
    // sprite gone, sprite unparented after being parented, or
    // non-finite coords) freezes the last delta.
    function triFrameCenter(spr) {
        if (!spr || !laserFinite(spr.x) || !laserFinite(spr.y))
            return null;
        var fh = (spr._frame && laserFinite(spr._frame.height) &&
                Number(spr._frame.height) > 0)
            ? Number(spr._frame.height)
            : (laserFinite(spr.height) && Number(spr.height) > 0
                ? Number(spr.height) : 96);
        var fw = (spr._frame && laserFinite(spr._frame.width) &&
                Number(spr._frame.width) > 0)
            ? Number(spr._frame.width)
            : (laserFinite(spr.width) && Number(spr.width) > 0
                ? Number(spr.width) : fh);
        var dispH = fh * ((spr.scale && laserFinite(spr.scale.y))
            ? Number(spr.scale.y) : 1);
        var dispW = fw * ((spr.scale && laserFinite(spr.scale.x))
            ? Number(spr.scale.x) : 1);
        var anchorX = (spr.anchor && laserFinite(spr.anchor.x))
            ? Number(spr.anchor.x) : 0.5;
        var anchorY = (spr.anchor && laserFinite(spr.anchor.y))
            ? Number(spr.anchor.y) : 1;
        return {
            x: Number(spr.x) + (0.5 - anchorX) * dispW,
            y: Number(spr.y) + (0.5 - anchorY) * dispH
        };
    }
    function triAnchor(opts) {
        var bt = opts.targetBattler || opts.battler;
        var spr = opts.targetSprite || opts.sprite;
        if (bt != null || spr != null) {
            var resolved = spr || laserSpriteFor(bt);
            var center = triFrameCenter(resolved);
            return center
                ? {x: center.x, y: center.y, space: 'screen',
                    kind: (spr != null ? 'sprite' : 'battler'),
                    ref: (spr != null ? spr : bt),
                    hadParent: !!(resolved && resolved.parent)}
                : null;
        }
        var ch = opts.targetCharacter || opts.character;
        if (ch != null) {
            if (!laserFinite(ch._realX) || !laserFinite(ch._realY))
                return null;
            var pt = laserCharacterPoint(ch);
            return {x: pt.x, y: pt.y, space: 'world',
                kind: 'character', ref: ch, hadParent: false};
        }
        return undefined;
    }
    // N88: current anchor center, or null when the anchor has
    // vanished (caller then keeps the last tracking delta).
    function triAnchorPoint(anchor) {
        if (!anchor) return null;
        if (anchor.kind === 'character') {
            return (laserFinite(anchor.ref._realX) &&
                    laserFinite(anchor.ref._realY))
                ? laserCharacterPoint(anchor.ref) : null;
        }
        var spr = (anchor.kind === 'sprite')
            ? anchor.ref : laserSpriteFor(anchor.ref);
        if (!spr) return null;
        if (anchor.hadParent && !spr.parent) return null;
        return triFrameCenter(spr);
    }
    // N87: external force-kill / scene clear removes the protected
    // conductor; cancel matching handles first so the registry
    // entry and handle.active do not leak. Exact tag match only
    // (N62 rule); a non-force kill leaves the conductor running.
    function triInstallKillGuard(pc) {
        if (!pc || pc._triKillGuard) return;
        pc._triKillGuard = true;
        var origKill = pc.killByTag;
        if (typeof origKill === 'function') {
            pc.killByTag = function(tag, force) {
                if (force) {
                    var snapshot = _triHandles.concat(_holyHandles);
                    for (var i = snapshot.length - 1; i >= 0; i--) {
                        if (snapshot[i].tag === tag)
                            snapshot[i]._cancel();
                    }
                }
                return origKill.call(pc, tag, force);
            };
        }
        var origClear = pc.clearSceneParticles;
        if (typeof origClear === 'function') {
            pc.clearSceneParticles = function() {
                var snapshot = _triHandles.concat(_holyHandles);
                for (var i = snapshot.length - 1; i >= 0; i--) {
                    snapshot[i]._cancel();
                }
                return origClear.apply(pc, arguments);
            };
        }
    }
    function spawnTriSlash(x, y, opts) {
        var pc = core(); if (!pc) return null;
        opts = opts || {};
        triInstallKillGuard(pc);
        // Prune any inactive handles left registered (defensive;
        // finished/cancelled/aborted handles remove themselves).
        for (var pi = _triHandles.length - 1; pi >= 0; pi--) {
            if (!_triHandles[pi].active) _triHandles.splice(pi, 1);
        }
        var anchor = triAnchor(opts);
        if (anchor === null) {
            laserWarn('tri_slash anchor unresolved in this scene; ' +
                'spawn aborted.');
            return null;
        }
        if (anchor) { x = anchor.x; y = anchor.y; }
        if (!laserFinite(x) || !laserFinite(y)) {
            laserWarn('tri_slash spawn coordinates non-finite; spawn aborted.');
            return null;
        }
        x = Number(x); y = Number(y);
        var priority = triPriority(opts);
        var interval = Math.round(laserClamp(opts.interval, 8, 120, 24));
        var draw = Math.round(laserClamp(opts.draw, 4, interval, Math.min(12, interval)));
        // N92: fade clamps to the interval, so a slash never
        // outlives the next slash's start by more than the
        // sequence spacing allows; default 20 < interval 24 is
        // unchanged, and a short interval caps the default too.
        var fade = Math.round(laserClamp(opts.fade, 4, interval,
            Math.min(20, interval)));
        var size = laserClamp(opts.size, 48, 384, 128);
        var space = opts.space;
        if (space != null && space !== 'world' && space !== 'screen') {
            laserWarn('tri_slash invalid space "' + space + '"; using world.');
            space = null;
        }
        space = space || (anchor ? anchor.space : 'world');
        var tint = parseTint(opts.tint != null ? opts.tint : opts.colorStart,
            0xf4f4f4) & 0xffffff;
        var baseAngle = laserFinite(opts.angle) ? Number(opts.angle) : 0;
        // N89: unique internal tag per instance. A caller tag
        // shared with another preset previously made stop()
        // force-kill that preset too; opts.tag is now kept as
        // handle.userTag and still selects this instance in
        // ParticlePresets.stop, but particles carry only the
        // internal tag.
        var userTag = (typeof opts.tag === 'string' && opts.tag)
            ? opts.tag : null;
        if (opts.tag != null && !userTag)
            laserWarn('tri_slash non-string/empty tag ignored.');
        var tag = 'particlepreset:tri_slash:' + (++_triSeq) +
            ':' + Math.floor(Math.random() * 1000000000);
        var duration = interval * 2 + draw + fade;
        // N91: keep the registered definition truthful for custom
        // timing. The static definition describes the default
        // instance; re-register duration/life/maxParticles with
        // this instance's actual values (52 particles: 48
        // segments + 3 impact stars + conductor) so validation /
        // list consumers do not read stale defaults after a
        // custom spawn. Concurrent differing instances: the
        // definition reflects the most recent spawn; each handle
        // carries its own duration/interval/draw/fade/hits.
        if (pc.registerPreset && pc.getPreset) {
            var triDef = pc.getPreset('particlepreset_tri_slash');
            if (triDef) {
                triDef.duration = duration;
                triDef.life = duration + 8;
                triDef.maxParticles = 52;
                pc.registerPreset('particlepreset_tri_slash', triDef);
            }
        }
        var hits = [draw, interval + draw, interval * 2 + draw];
        var particles = [];
        function clamp01(v) { return Math.max(0, Math.min(1, v)); }
        function add(cfg) {
            var p = pc.spawn(merge({
                x: x, y: y, life: duration + 8, layer: 'overlay',
                space: space, blend: 'normal', tag: tag,
                priority: priority, fieldResponse: 0,
                opacityStart: 0, opacityEnd: 0,
                colorStart: tint, colorEnd: tint
            }, cfg));
            if (p) particles.push(p);
            return p;
        }
        // N88: anchor tracking. Every segment/flash/conductor
        // onUpdate refreshes the delta (cached per particle age,
        // so the anchor re-resolves once per frame, not once per
        // segment) and adds it to its spawn-time position. No
        // anchor or opts.track === false pins the sequence at
        // the spawn center; a vanished anchor freezes the last
        // delta instead of snapping back.
        var tracking = !!anchor && opts.track !== false;
        var trackDx = 0, trackDy = 0, trackAge = null;
        function refreshTrack(age) {
            if (!tracking) return;
            if (age != null && age === trackAge) return;
            trackAge = age;
            var pt = triAnchorPoint(anchor);
            if (pt) { trackDx = pt.x - x; trackDy = pt.y - y; }
        }
        var angles = [-0.9, 0.6, -0.25];
        var offPerp = [-16, 12, 0];
        var offAxis = [0, 8, -8];
        for (var n = 0; n < 3; n++) {
            (function(n) {
                var ang = baseAngle + angles[n];
                var start = n * interval;
                var fadeStart = start + draw;
                var cx = x + Math.cos(ang) * offAxis[n] - Math.sin(ang) * offPerp[n];
                var cy = y + Math.sin(ang) * offAxis[n] + Math.cos(ang) * offPerp[n];
                var sc = size / 128;
                var cosA = Math.cos(ang), sinA = Math.sin(ang);
                var segments = 16;
                function smooth(v) {
                    v = clamp01(v);
                    return v * v * (3 - 2 * v);
                }
                for (var seg = 0; seg < segments; seg++) {
                    (function(seg) {
                        // Segment center along the stroke, 0 at the
                        // origin end and 1 at the tip end.
                        var u = (seg + 0.5) / segments;
                        var along = (u - 0.5) * size;
                        var sx0 = cx + cosA * along;
                        var sy0 = cy + sinA * along;
                        add({
                            image: 'slash_straight',
                            dormantUntil: start,
                            frameCols: segments, frameRows: 1,
                            frameIndex: seg,
                            scaleStart: sc, scaleEnd: sc,
                            onUpdate: function(p) {
                                refreshTrack(p.age);
                                // N93: segment center is anchored at
                                // the fixed spawn-time sx0/sy0 (plus
                                // the uniform N88 tracking delta).
                                // Reveal/fade below touch opacity
                                // and scaleY only, never the center
                                // or scaleX, so the stroke tail does
                                // not crawl as the fade front passes.
                                p.x = sx0 + trackDx;
                                p.y = sy0 + trackDy;
                                var age = p.age - start;
                                if (age < 0 ||
                                        age > draw + fade) {
                                    p.opacity = 0; return;
                                }
                                // Stroke head: fast ease-out travel
                                // origin -> tip over `draw` frames.
                                // Segments reveal as the head passes,
                                // with a one-segment soft edge, so
                                // the line reads as drawn, not grown.
                                var dt = clamp01(age / draw);
                                var head = 1 - Math.pow(1 - dt, 2.2);
                                var reveal = smooth(
                                    (head - u) * segments + 0.5);
                                // Directional fade: starts the frame
                                // drawing completes, front travels
                                // origin -> tip over `fade` frames
                                // with a soft 22%-of-length edge.
                                // Independent of the next slash.
                                var ft = clamp01(
                                    (p.age - fadeStart) / fade);
                                var front = -0.11 + 1.22 *
                                    smooth(ft);
                                var remain = (ft <= 0) ? 1 :
                                    smooth((u - front) / 0.22 + 0.5);
                                p.rotation = ang;
                                // Slight overlap hides segment seams
                                // under rotation; thickness settles
                                // as the head passes and thins as
                                // the fade front passes.
                                p.startScaleX = p.endScaleX = sc * 1.12;
                                p.startScaleY = p.endScaleY = sc *
                                    (0.72 + 0.28 * reveal) *
                                    (0.62 + 0.38 * remain);
                                p.tint = tint;
                                p.opacity = Math.round(255 *
                                    reveal * remain);
                            }
                        });
                    })(seg);
                }
                // Small impact star flash at the hit frame.
                // N94: centered on the spawn center (plus the
                // N88 tracking delta), not the offset slash
                // center, and its scale caps at size 192 so a
                // size-384 slash does not get an oversized flash;
                // default size 128 is unchanged.
                add({
                    image: 'impact_star', blend: 'add',
                    dormantUntil: hits[n],
                    scaleStart: 0.5, scaleEnd: 0.5,
                    onUpdate: function(p) {
                        refreshTrack(p.age);
                        p.x = x + trackDx; p.y = y + trackDy;
                        var age = p.age - hits[n];
                        if (age < 0 || age > 10) { p.opacity = 0; return; }
                        var t = age / 10;
                        var s2 = (Math.min(size, 192) / 128) *
                            (0.34 + 0.3 * t);
                        p.rotation = ang + t * 0.4;
                        p.startScaleX = p.endScaleX = s2;
                        p.startScaleY = p.endScaleY = s2;
                        p.tint = tint;
                        p.opacity = Math.round(190 * Math.pow(1 - t, 1.3));
                    }
                });
            })(n);
        }
        var finished = false;
        var cancelled = false;
        var conductorLost = false;
        var lostParticlesKilled = false;
        var sounded = [false, false, false];
        var conductor = add({
            image: 'mote', scaleStart: 0.01, scaleEnd: 0.01,
            protected: true, priority: 'critical',
            onUpdate: function(p) {
                refreshTrack(p.age);
                p.opacity = 0;
                p.x = x + trackDx; p.y = y + trackDy;
                if (finished || cancelled) return;
                for (var n = 0; n < 3; n++) {
                    if (!sounded[n] && p.age >= n * interval) {
                        sounded[n] = true;
                        if (opts.audio !== false && pc.playAudioCue) {
                            pc.playAudioCue(triAudioCue(opts, n),
                                {x: x + trackDx, y: y + trackDy,
                                    space: space}, 'spawn');
                        }
                    }
                }
                // onComplete fires exactly once: finished is set
                // before the callback (reentrant stop() is a
                // no-op), and a prior cancel / external force-kill
                // returns above without completing.
                if (p.age >= duration && !finished) {
                    finished = true;
                    var ti = _triHandles.indexOf(handle);
                    if (ti >= 0) _triHandles.splice(ti, 1);
                    if (typeof opts.onComplete === 'function') {
                        try { opts.onComplete(); }
                        catch (e) { laserWarn('tri_slash onComplete threw: ' + e); }
                    }
                }
            }
        });
        var handle = {
            name: 'tri_slash', tag: tag, userTag: userTag,
            particles: particles,
            conductor: conductor, duration: duration,
            interval: interval, draw: draw, fade: fade, hits: hits,
            center: {x: x, y: y}, space: space, tracking: tracking,
            getParticles: function() { return particles.slice(); },
            _cancel: function() {
                if (finished || cancelled) return false;
                cancelled = true;
                var ti = _triHandles.indexOf(handle);
                if (ti >= 0) _triHandles.splice(ti, 1);
                return true;
            },
            stop: function() {
                // Conductor lost at spawn: the abort already
                // killed the slash particles and never registered
                // the handle, so stop() is a no-op (false).
                if (conductorLost) {
                    if (lostParticlesKilled) return false;
                    lostParticlesKilled = true;
                    handle._cancel();
                    pc.killByTag(tag, true);
                    return true;
                }
                if (!handle._cancel()) return false;
                pc.killByTag(tag, true);
                return true;
            }
        };
        Object.defineProperty(handle, 'active', {enumerable: true,
            get: function() { return !finished && !cancelled; }});
        if (!conductor) {
            // N87: conductor spawn refused (budget/container).
            // Abort cleanly instead of leaking: kill the slash
            // particles immediately by the unique internal tag,
            // never register the handle, and report inactive.
            // No SE sequence and no onComplete on abort (the
            // completion callback is for a sequence that ran);
            // stop() afterward is a no-op returning false.
            conductorLost = true;
            cancelled = true;
            lostParticlesKilled = true;
            laserWarn('tri_slash conductor dropped (pool ' +
                'saturated); sequence aborted, no audio.');
            pc.killByTag(tag, true);
            return handle;
        }
        _triHandles.push(handle);
        return handle;
    }

    // Feet anchor shared by sequenced target presets.
    function feetAnchor(opts) {
        var bt = opts.targetBattler || opts.battler;
        var spr = opts.targetSprite || opts.sprite;
        if (bt != null || spr != null) {
            var resolved = spr || laserSpriteFor(bt);
            if (!resolved || !laserFinite(resolved.x) ||
                    !laserFinite(resolved.y)) return null;
            return {x: Number(resolved.x), y: Number(resolved.y),
                space: 'screen',
                kind: (spr != null ? 'sprite' : 'battler'),
                ref: (spr != null ? spr : bt),
                hadParent: !!resolved.parent};
        }
        var ch = opts.targetCharacter || opts.character;
        if (ch != null) {
            if (!laserFinite(ch._realX) || !laserFinite(ch._realY))
                return null;
            var pt = laserCharacterPoint(ch);
            return {x: pt.x, y: pt.y + 36, space: 'world',
                kind: 'character', ref: ch, hadParent: false};
        }
        return undefined;
    }
    function feetAnchorPoint(anchor) {
        if (!anchor) return null;
        if (anchor.kind === 'character') {
            if (!laserFinite(anchor.ref._realX) ||
                    !laserFinite(anchor.ref._realY)) return null;
            var pt = laserCharacterPoint(anchor.ref);
            return {x: pt.x, y: pt.y + 36};
        }
        var spr = (anchor.kind === 'sprite')
            ? anchor.ref : laserSpriteFor(anchor.ref);
        if (!spr || !laserFinite(spr.x) || !laserFinite(spr.y))
            return null;
        if (anchor.hadParent && !spr.parent) return null;
        return {x: Number(spr.x), y: Number(spr.y)};
    }
    // holy_wings (sequenced preset; BattleEngine $holy_wings
    // hookup): 150f, no aura ring.
    //   0-54    authored 8-frame sheet (4x2, 320x160 cells)
    //           fades in closed/down and spreads slowly and
    //           softly to full span while rising; hit at 54
    //           (full spread, soft white flare)
    //   24-96   six loosened feathers detach during the
    //           spread and fall gently with sway; sparkles
    //           and motes stay at wing height; hit at 96
    //   96-150  feathers fade out at staggered heights,
    //           wings/sparkles dissolve smoothly
    // Palette: gold #ffcd75, white #f4f4f4 flare/sparkles.
    // 29 particles incl. conductor.
    var _holySeq = 0;
    var _holyHandles = [];
    function spawnHolyWings(x, y, opts) {
        var pc = core(); if (!pc) return null;
        opts = opts || {};
        triInstallKillGuard(pc);
        for (var pi = _holyHandles.length - 1; pi >= 0; pi--) {
            if (!_holyHandles[pi].active)
                _holyHandles.splice(pi, 1);
        }
        var anchor = feetAnchor(opts);
        if (anchor === null) {
            laserWarn('holy_wings anchor unresolved in this ' +
                'scene; spawn aborted.');
            return null;
        }
        if (anchor) { x = anchor.x; y = anchor.y; }
        if (!laserFinite(x) || !laserFinite(y)) {
            laserWarn('holy_wings spawn coordinates non-finite; ' +
                'spawn aborted.');
            return null;
        }
        x = Number(x); y = Number(y);
        var priority = 'high';
        if (opts.priority != null) {
            var pr = String(opts.priority).toLowerCase();
            if (['critical','high','normal','low','ambient',
                    'residue'].indexOf(pr) < 0) {
                laserWarn('holy_wings invalid priority "' +
                    opts.priority + '"; using high.');
            } else priority = pr;
        }
        var duration = Math.round(laserClamp(opts.duration, 90, 300, 150));
        var timeScale = duration / 150;
        var hits = [Math.round(54 * timeScale),
                    Math.round(96 * timeScale)];
        // OP-ordered 60% whole-preset size; opts.scale remains
        // a relative multiplier around that settled size.
        var scale = laserClamp(opts.scale, 0.5, 2, 1) * 0.6;
        var space = opts.space;
        if (space != null && space !== 'world' && space !== 'screen') {
            laserWarn('holy_wings invalid space "' + space +
                '"; using world.');
            space = null;
        }
        space = space || (anchor ? anchor.space : 'world');
        var tint = parseTint(opts.tint != null ? opts.tint :
            opts.colorStart, 0xffcd75) & 0xffffff;
        var userTag = (typeof opts.tag === 'string' && opts.tag)
            ? opts.tag : null;
        if (opts.tag != null && !userTag)
            laserWarn('holy_wings non-string/empty tag ignored.');
        var tag = 'particlepreset:holy_wings:' + (++_holySeq) +
            ':' + Math.floor(Math.random() * 1000000000);
        var seedState = laserFinite(opts.seed)
            ? (Math.floor(Math.abs(Number(opts.seed))) % 2147483646) + 1
            : Math.floor(Math.random() * 2147483646) + 1;
        function rnd() {
            seedState = (seedState * 48271) % 2147483647;
            return seedState / 2147483647;
        }
        var particles = [];
        function clamp01(v) { return Math.max(0, Math.min(1, v)); }
        function smooth(v) {
            v = clamp01(v); return v * v * (3 - 2 * v);
        }
        function smoother(v) {
            v = clamp01(v);
            return v * v * v * (v * (v * 6 - 15) + 10);
        }
        function lerp(a, b, t) { return a + (b - a) * t; }
        function phase(age, from, to) {
            return clamp01((age - from) / (to - from));
        }
        function add(cfg) {
            var p = pc.spawn(merge({
                x: x, y: y, life: duration + 8, layer: 'overlay',
                space: space, blend: 'normal', tag: tag,
                priority: priority, fieldResponse: 0,
                opacityStart: 0, opacityEnd: 0,
                colorStart: tint, colorEnd: tint
            }, cfg));
            if (p) particles.push(p);
            return p;
        }
        var tracking = !!anchor && opts.track !== false;
        var trackDx = 0, trackDy = 0, trackAge = null;
        function refreshTrack(age) {
            if (!tracking) return;
            if (age != null && age === trackAge) return;
            trackAge = age;
            var pt = feetAnchorPoint(anchor);
            if (pt) { trackDx = pt.x - x; trackDy = pt.y - y; }
        }
        // Wing root height above feet/base, before scale.
        // Raised 12 authored px from the former pair; the
        // wings rise another 22px as they spread.
        function rootYAt(a) {
            return lerp(-70, -92, smoother(phase(a, 0, 72))) +
                Math.sin(phase(a, 72, 150) * Math.PI) * -2;
        }
        // Wings: one authored 8-frame flipbook particle.
        // Frames advance evenly over 0-54f, so closed/down
        // opens slowly and softly into the final full-spread
        // frame exactly on the preserved 54f hit, then holds.
        // 320px cell at scale*1.125 preserves the former
        // settled span; fractional scale is transient preset
        // sizing, as with the former 60% pair.
        add({image: 'holy_wings_sheet',
            frameCols: 4, frameRows: 2, frameStart: 0,
            frameEnd: 7, frameMode: 'once', frameRate: 0,
            protected: true, priority: 'critical',
            onUpdate: function(p) {
            refreshTrack(p.age);
            var a = p.age / timeScale;
            var wingFrame = Math.min(7,
                Math.floor(phase(a, 0, 54) * 7));
            // ParticleCore derives once-mode frame from
            // age*animSpeed; retarget the rate so its floor
            // equals the evenly paced frame above.
            p.animSpeed = p.age > 0 ?
                (wingFrame + 0.5) / p.age : 0;
            var settle = Math.sin(phase(a, 54, 118) *
                Math.PI * 2) * 1.6 * phase(a, 54, 78) *
                (1 - phase(a, 112, 146));
            p.x = x + trackDx;
            p.y = y + (rootYAt(a) + 10 + settle) * scale +
                trackDy;
            p.rotation = -settle * 0.004;
            var wingScale = scale * 1.125;
            p.startScaleX = p.endScaleX = wingScale;
            p.startScaleY = p.endScaleY = wingScale;
            var flare = Math.max(0, 1 -
                Math.abs(a - 54) / 14);
            p.tint = flare > 0.6 ? 0xf4f4f4 : tint;
            p.opacity = Math.round(245 *
                smooth(phase(a, 0, 30)) *
                (1 - smooth(phase(a, 112, 150))));
        }});
        // Soft center flare at full spread only; no aura ring.
        add({image: 'cross_sparkle', blend: 'add', protected: true,
            priority: 'critical', dormantUntil: 54 * timeScale,
            onUpdate: function(p) {
            refreshTrack(p.age);
            var a = p.age / timeScale;
            p.x = x + trackDx;
            p.y = y + (rootYAt(a) + 2) * scale + trackDy;
            var flareAge = a - 54;
            var flare = (flareAge >= 0 && flareAge <= 24)
                ? 1 - flareAge / 24 : 0;
            var s = Math.max(0.01, flare * 1.1) * scale;
            p.startScaleX = p.endScaleX = s;
            p.startScaleY = p.endScaleY = s;
            p.rotation = a * 0.008;
            p.tint = 0xf4f4f4;
            p.opacity = Math.round(230 * Math.pow(flare, 1.4));
        }});
        // Six loosened feathers: detach from the wing
        // undersides during the spread, fall gently with
        // sway, and fade out at staggered heights.
        for (var fi = 0; fi < 6; fi++) {
            (function(fi) {
                var dir = fi < 3 ? -1 : 1;
                var k = fi % 3;
                var ox = dir * (34 + k * 38 + rnd() * 14);
                var detach = 26 + k * 13 + rnd() * 8;
                var fallDist = 46 + rnd() * 34;
                var swayAmp = 5 + rnd() * 6;
                var swayFreq = 0.055 + rnd() * 0.035;
                var rot0 = dir * (0.25 + rnd() * 0.3);
                var size = 0.46 + rnd() * 0.14;
                add({image: 'feather_ray', blend: 'normal',
                    protected: k === 0,
                    dormantUntil: detach * timeScale,
                    onUpdate: function(p) {
                    refreshTrack(p.age);
                    var a = p.age / timeScale;
                    var age = a - detach;
                    if (age < 0) { p.opacity = 0; return; }
                    // Gentle fall: eased start, near-constant
                    // drift, no acceleration spike.
                    var fall = fallDist *
                        smoother(phase(age, 0, 96));
                    var startY = rootYAt(detach) + 26 + k * 4;
                    p.x = x + (ox + dir * age * 0.10 +
                        Math.sin(age * swayFreq + fi * 1.7) *
                        swayAmp * phase(age, 0, 30)) * scale + trackDx;
                    p.y = y + (startY + fall) * scale + trackDy;
                    p.rotation = rot0 +
                        Math.sin(age * swayFreq + fi) * 0.38 *
                        phase(age, 0, 26);
                    p.startScaleX = p.endScaleX = size * scale;
                    p.startScaleY = p.endScaleY = size * scale;
                    p.tint = tint;
                    // Fade keyed to fall progress, so each
                    // feather vanishes at its own height.
                    var fade = 1 - smooth(phase(fall,
                        fallDist * 0.55, fallDist));
                    p.opacity = Math.round(225 *
                        smooth(phase(age, 0, 9)) * fade *
                        (1 - smooth(phase(a, 134, 150))));
                }});
            })(fi);
        }
        // Sparkles at wing height: appear around the wings
        // during the spread, drift slowly, twinkle, dissolve.
        for (var si = 0; si < 12; si++) {
            (function(si) {
                var dir = si % 2 ? 1 : -1;
                var ox = dir * (16 + rnd() * 128);
                var oyOff = -24 + rnd() * 52;
                var startF = 16 + rnd() * 44;
                var vx = dir * (0.06 + rnd() * 0.16);
                var vy = 0.05 + rnd() * 0.14;
                var size = 0.20 + rnd() * 0.26;
                add({image: 'cross_sparkle', blend: 'add',
                    dormantUntil: startF * timeScale,
                    onUpdate: function(p) {
                    refreshTrack(p.age);
                    var a = p.age / timeScale;
                    var age = a - startF;
                    if (age < 0 || a > 150) { p.opacity = 0; return; }
                    p.x = x + (ox + vx * age) * scale + trackDx;
                    p.y = y + (rootYAt(a) + oyOff + vy * age) *
                        scale + trackDy;
                    var tw = 0.78 + 0.22 *
                        Math.sin(age * 0.32 + si * 1.3);
                    p.startScaleX = p.endScaleX = size * tw * scale;
                    p.startScaleY = p.endScaleY = size * tw * scale;
                    p.rotation = age * 0.012 * dir;
                    p.tint = si % 3 === 0 ? 0xf4f4f4 : tint;
                    p.opacity = Math.round(225 *
                        smooth(phase(age, 0, 10)) *
                        (1 - smooth(phase(a, 116, 150))));
                }});
            })(si);
        }
        // Fine motes, also held at wing height.
        for (var mi = 0; mi < 8; mi++) {
            (function(mi) {
                var ox = (rnd() * 2 - 1) * 132;
                var oyOff = -18 + rnd() * 46;
                var startF = 20 + rnd() * 40;
                var drift = (rnd() * 2 - 1) * 12;
                add({image: 'mote', blend: 'add',
                    dormantUntil: startF * timeScale,
                    onUpdate: function(p) {
                    refreshTrack(p.age);
                    var a = p.age / timeScale;
                    var age = a - startF;
                    if (age < 0 || a > 150) { p.opacity = 0; return; }
                    p.x = x + (ox + drift *
                        phase(a, startF, 150)) * scale + trackDx;
                    p.y = y + (rootYAt(a) + oyOff + age * 0.16) *
                        scale + trackDy;
                    var s = 0.24 * scale;
                    p.startScaleX = p.endScaleX = s;
                    p.startScaleY = p.endScaleY = s;
                    p.tint = mi % 4 === 0 ? 0xf4f4f4 : tint;
                    p.opacity = Math.round(170 *
                        smooth(phase(age, 0, 10)) *
                        (1 - smooth(phase(a, 120, 150))));
                }});
            })(mi);
        }
        var finished = false;
        var cancelled = false;
        var conductorLost = false;
        var lostParticlesKilled = false;
        var cues = [
            {frame: 0, spawn: 'Saint1', volume: 45, pitch: 100},
            {frame: hits[0], spawn: 'Bell2', volume: 42, pitch: 132},
            {frame: hits[1], spawn: 'Heal2', volume: 38, pitch: 112}
        ];
        var audioOpt = (opts.audio && typeof opts.audio === 'object' &&
            Object.prototype.toString.call(opts.audio) !==
                '[object Array]') ? opts.audio : null;
        if (audioOpt) {
            if (typeof audioOpt.spawn === 'string' && audioOpt.spawn)
                cues[0].spawn = audioOpt.spawn;
            else if (audioOpt.spawn === false) cues[0].spawn = false;
            var volScale = laserFinite(audioOpt.volume)
                ? Math.max(0, Math.min(100, Number(audioOpt.volume))) / 45
                : 1;
            var pitchScale = laserFinite(audioOpt.pitch)
                ? Number(audioOpt.pitch) / 100 : 1;
            for (var qi = 0; qi < cues.length; qi++) {
                cues[qi].volume = Math.round(
                    Math.max(0, Math.min(100, cues[qi].volume * volScale)));
                cues[qi].pitch = Math.max(50, Math.min(150,
                    Math.round(cues[qi].pitch * pitchScale)));
            }
        }
        var sounded = [false, false, false];
        var conductor = add({
            image: 'mote', scaleStart: 0.01, scaleEnd: 0.01,
            protected: true, priority: 'critical',
            onUpdate: function(p) {
                refreshTrack(p.age);
                p.opacity = 0;
                p.x = x + trackDx; p.y = y + trackDy;
                if (finished || cancelled) return;
                for (var n = 0; n < cues.length; n++) {
                    if (!sounded[n] && p.age >= cues[n].frame) {
                        sounded[n] = true;
                        if (opts.audio !== false &&
                                cues[n].spawn !== false &&
                                pc.playAudioCue) {
                            pc.playAudioCue({
                                spawn: cues[n].spawn,
                                volume: cues[n].volume,
                                pitch: cues[n].pitch,
                                cooldown: 0, maxConcurrent: 2
                            }, {x: x + trackDx, y: y + trackDy,
                                space: space}, 'spawn');
                        }
                    }
                }
                if (p.age >= duration && !finished) {
                    finished = true;
                    var ti = _holyHandles.indexOf(handle);
                    if (ti >= 0) _holyHandles.splice(ti, 1);
                    if (typeof opts.onComplete === 'function') {
                        try { opts.onComplete(); }
                        catch (e) {
                            laserWarn('holy_wings onComplete threw: ' + e);
                        }
                    }
                }
            }
        });
        var handle = {
            name: 'holy_wings', tag: tag, userTag: userTag,
            particles: particles, conductor: conductor,
            duration: duration, hits: hits,
            center: {x: x, y: y}, space: space, tracking: tracking,
            getParticles: function() { return particles.slice(); },
            _cancel: function() {
                if (finished || cancelled) return false;
                cancelled = true;
                var ti = _holyHandles.indexOf(handle);
                if (ti >= 0) _holyHandles.splice(ti, 1);
                return true;
            },
            stop: function() {
                if (conductorLost) {
                    if (lostParticlesKilled) return false;
                    lostParticlesKilled = true;
                    handle._cancel();
                    pc.killByTag(tag, true);
                    return true;
                }
                if (!handle._cancel()) return false;
                pc.killByTag(tag, true);
                return true;
            }
        };
        Object.defineProperty(handle, 'active', {enumerable: true,
            get: function() { return !finished && !cancelled; }});
        if (!conductor) {
            conductorLost = true;
            cancelled = true;
            lostParticlesKilled = true;
            laserWarn('holy_wings conductor dropped (pool ' +
                'saturated); sequence aborted, no audio.');
            pc.killByTag(tag, true);
            return handle;
        }
        _holyHandles.push(handle);
        return handle;
    }

    // Secondary battle feedback. Battler frames are commonly
    // 128x128, but visible bodies usually occupy only part of the
    // frame; callers pass alpha-bound bodyWidth/bodyHeight and
    // spread/offset values derive from those, not frame size.
    // x/y anchors: impact/guard chest, heal lower-center, death feet.
    // opts: tint, crit, intensity (multihit damping), direction,
    // bodyWidth, bodyHeight
    // (-1/+1 away from attacker), delay, scale, tag, space.
    // Silent by design: paired with existing hit/heal/death SE.
    var _secondarySeq = 0;
    // Drain trails are PIXI.Strip ribbons sampled from each
    // mote's quadratic Bezier flight curve, not ghost sprites.
    // Registry + kill/clear guard prevents orphaned strips.
    var _drainRibbons = [];
    function cancelDrainRibbons(tag) {
        var snapshot = _drainRibbons.slice();
        for (var i = snapshot.length - 1; i >= 0; i--) {
            if (!tag || snapshot[i].tag === tag)
                snapshot[i]._cancel();
        }
    }
    function installDrainRibbonGuard(pc) {
        if (!pc || pc._drainRibbonGuard) return;
        pc._drainRibbonGuard = true;
        var origKill = pc.killByTag;
        if (typeof origKill === 'function') {
            pc.killByTag = function(tag, force) {
                cancelDrainRibbons(tag);
                return origKill.call(pc, tag, force);
            };
        }
        var origClear = pc.clearSceneParticles;
        if (typeof origClear === 'function') {
            pc.clearSceneParticles = function() {
                cancelDrainRibbons(null);
                return origClear.apply(pc, arguments);
            };
        }
        if (typeof pc.addClearListener === 'function') {
            pc.addClearListener(function() {
                cancelDrainRibbons(null);
            });
        }
    }
    function spawnSecondaryFx(kind, x, y, opts) {
        var pc = core(); if (!pc) return null;
        opts = opts || {};
        var scale = Math.max(0.5, Math.min(2,
            Number(opts.scale) || 1));
        var intensity = Math.max(0.35, Math.min(1.5,
            Number(opts.intensity) || 1));
        var dir = Number(opts.direction) < 0 ? -1 : 1;
        var delay = Math.max(0, Math.round(Number(opts.delay) || 0));
        var bodyW = Math.max(24, Math.min(128,
            Number(opts.bodyWidth) || 72 * scale));
        var bodyH = Math.max(32, Math.min(128,
            Number(opts.bodyHeight) || 96 * scale));
        var tag = opts.tag || ('particlepreset:' + kind + ':' +
            (++_secondarySeq));
        var space = opts.space || 'screen';
        var tint = (opts.tint != null) ? parseTint(opts.tint, 0xffcd75)
            : (kind === 'heal_motes' ? 0xa7f070
            : kind === 'poison_motes' ? 0xb13e53
            : kind === 'drain_health' ? 0x5d275d
            : kind === 'guard_spark' ? 0x73eff7
            : kind === 'death_residue' ? 0x94b0c2 : 0xffcd75);
        var particles = [];
        function add(image, ox, oy, life, peak, size, move, blend, layer,
                localDelay) {
            var particleDelay = Math.max(0,
                Math.round(Number(localDelay) || 0));
            var p = pc.spawn({
                image:image, x:x + ox, y:y + oy,
                life:delay + particleDelay + life,
                dormantUntil:delay + particleDelay,
                layer:layer || 'overlay', space:space,
                zIndex:kind === 'drain_health' ? 80 : 0,
                blend:blend || 'add', tag:tag,
                priority:kind === 'death_residue' ? 'residue' :
                    kind === 'drain_health' ? 'high' : 'low',
                fieldResponse:0,
                scaleStart:size, scaleEnd:size,
                opacityStart:0, opacityEnd:0,
                colorStart:tint, colorEnd:tint,
                onUpdate:function(pp) {
                    var age = pp.age - delay - particleDelay;
                    if (age < 0) { pp.opacity = 0; return; }
                    var t = Math.min(1, age / life);
                    var e = 1 - Math.pow(1 - t, 3);
                    var pos = move(t, e);
                    pp.x = x + ox + pos.x;
                    pp.y = y + oy + pos.y;
                    var fadeIn = Math.min(1, age / 4);
                    var fadeOut = Math.pow(1 - t, 1.6);
                    pp.opacity = Math.round(peak * fadeIn *
                        (pos.opacity != null ? pos.opacity : fadeOut));
                    pp.scaleX = size * (pos.scaleX != null ?
                        pos.scaleX : pos.scale);
                    pp.scaleY = size * (pos.scaleY != null ?
                        pos.scaleY : pos.scale);
                    // ParticleCore derives sprite scale from the
                    // start/end pair after onUpdate; pin both to the
                    // sequenced value so growth/ring deformation
                    // actually renders.
                    pp.startScaleX = pp.endScaleX = pp.scaleX;
                    pp.startScaleY = pp.endScaleY = pp.scaleY;
                    if (pos.rotation != null) pp.rotation = pos.rotation;
                    pp.tint = pos.tint != null ? pos.tint : tint;
                }
            });
            if (p) particles.push(p);
            return p;
        }
        var i, a, dist, life, ox, oy;
        if (kind === 'impact_spark') {
            var crit = !!opts.crit;
            var sparks = Math.round((crit ? 9 : 6) * intensity);
            for (i = 0; i < sparks; i++) {
                (function(i) {
                    // Bias streaks away from attacker, full fan retained.
                    a = (i / Math.max(1, sparks)) * Math.PI * 2 +
                        (Math.random() - 0.5) * 0.55;
                    var vx = Math.cos(a) * 0.72 + dir * 0.55;
                    var vy = Math.sin(a) * 0.72 - 0.12;
                    var norm = Math.max(0.001,
                        Math.sqrt(vx * vx + vy * vy));
                    dist = (bodyW * 0.30 + Math.random() * bodyW * 0.28) *
                        (crit ? 1.25 : 1);
                    life = Math.round(18 + Math.random() * 12);
                    var rot = Math.atan2(vy, vx) * 180 / Math.PI;
                    add(['spark_a','spark_b','spark_c'][i % 3],
                        (Math.random() - 0.5) * bodyW * 0.18,
                        (Math.random() - 0.5) * bodyH * 0.18,
                        life, crit ? 245 : 215,
                        (0.34 + Math.random() * 0.16) * scale,
                        function(t, e) {
                            return {x:vx / norm * dist * e,
                                y:vy / norm * dist * e +
                                    7 * scale * t * t,
                                scale:1 - 0.72 * t, rotation:rot,
                                tint:t < 0.25 ? 0xf4f4f4 : tint};
                        });
                })(i);
            }
            var motes = crit ? 4 : 2;
            for (i = 0; i < motes; i++) {
                (function(i) {
                    ox = (Math.random() - 0.5) * bodyW * 0.44;
                    oy = (Math.random() - 0.5) * bodyH * 0.30;
                    life = Math.round(24 + Math.random() * 10);
                    add(i % 2 ? 'mote_a' : 'shard_a', ox, oy, life,
                        125, 0.28 * scale, function(t, e) {
                            return {x:dir * 12 * scale * e,
                                y:-8 * scale * e + 10 * scale * t * t,
                                scale:1 - 0.45 * t};
                        });
                })(i);
            }
            if (crit) {
                add('impact_star', 0, 0, 20, 235, 0.62 * scale,
                    function(t, e) {
                        return {x:0, y:0, scale:0.55 + 0.75 * e,
                            rotation:18 * e, tint:0xf4f4f4};
                    });
            }
        } else if (kind === 'guard_spark') {
            // Front-edge arc: sparks rake vertically along guard side.
            for (i = 0; i < 7; i++) {
                (function(i) {
                    var side = i % 2 ? 1 : -1;
                    oy = (i - 3) * bodyH * 0.105 +
                        (Math.random() - 0.5) * 5;
                    life = Math.round(16 + Math.random() * 8);
                    var vy2 = side * (10 + Math.random() * 14) * scale;
                    add(['spark_a','spark_b','spark_c','shard_c'][i % 4],
                        -dir * (bodyW * 0.5 + 4), oy, life, 230,
                        0.32 * scale, function(t, e) {
                            return {x:-dir * (8 + 10 * e) * scale,
                                y:vy2 * e, scale:1 - 0.75 * t,
                                rotation:side * 72,
                                tint:t < 0.3 ? 0xf4f4f4 : tint};
                        });
                })(i);
            }
            add('ring_a', -dir * (bodyW * 0.5 + 4), 0, 22, 105,
                0.52 * scale, function(t, e) {
                    return {x:-dir * 5 * scale * e, y:0,
                        scale:0.65 + 0.55 * e};
                });
        } else if (kind === 'heal_motes' || kind === 'poison_motes') {
            // Mirrored status feedback, anchored lower-center by the
            // caller: green petals/motes rise and open for healing;
            // red bubbles/motes sink and contract for poison. The
            // full-strength set is capped at 14 particles: nine body
            // motes, three accents, one ring and one soft glow.
            var poison = kind === 'poison_motes';
            var count = Math.max(5, Math.min(9,
                Math.round(9 * intensity)));
            var accents = Math.max(1, Math.min(3,
                Math.round(3 * intensity)));
            var bodyImages = poison ?
                ['mote','bubble_a','mote_b','bubble_b','mote_a'] :
                ['mote','petal_a','mote_b','star_b','petal_b','mote_a'];
            var accentImages = poison ?
                ['droplet_a','droplet_b','bubble_a'] :
                ['star_a','star_b','star_a'];
            var accentTints = poison ?
                [0xef7d57, 0xb13e53, 0x5d275d] :
                [0xf4f4f4, 0xa7f070, 0x38b764];
            add('glow', 0, -bodyH * 0.22, 58, poison ? 62 : 72,
                0.92 * scale, function(t, e) {
                    return {x:0,
                        y:(poison ? bodyH * 0.10 : -bodyH * 0.16) * e,
                        scale:0.72 + 0.48 * e,
                        tint:poison ? 0xb13e53 : 0x38b764};
                });
            add('ring_a', 0, bodyH * 0.06, 38, 92, 0.72 * scale,
                function(t, e) {
                    return {x:0,
                        y:(poison ? bodyH * 0.05 :
                            -bodyH * 0.08) * e,
                        scaleX:poison ? 1.72 - 0.96 * e :
                            0.68 + 1.08 * e,
                        scaleY:poison ? 0.62 - 0.34 * e :
                            0.27 + 0.40 * e,
                        tint:poison ? 0xb13e53 : 0xa7f070};
                });
            for (i = 0; i < count; i++) {
                (function(i) {
                    ox = (Math.random() - 0.5) * bodyW * 0.92;
                    oy = poison ?
                        -bodyH * (0.48 + Math.random() * 0.24) :
                        (Math.random() - 0.5) * bodyH * 0.24;
                    life = Math.round(52 + Math.random() * 24);
                    var travel = bodyH *
                        (0.56 + Math.random() * 0.32);
                    var sway = (5 + Math.random() * 8) * scale;
                    var phase = Math.random() * Math.PI * 2;
                    var stagger = i * 2;
                    add(bodyImages[i % bodyImages.length],
                        ox, oy, life, 198,
                        (0.32 + Math.random() * 0.20) * scale,
                        function(t, e) {
                            var le = 1 - Math.pow(1 - t, 2);
                            var pulse = 1 + Math.sin(phase +
                                t * Math.PI * 2.2) * 0.08;
                            return {x:-ox * (poison ? 0.34 : 0.08) * le +
                                    Math.sin(phase +
                                        t * Math.PI * 1.7) * sway * t,
                                y:(poison ? travel : -travel) * le,
                                scale:(0.74 + 0.58 * t) * pulse,
                                rotation:Math.sin(phase +
                                    t * Math.PI * 1.4) *
                                    (poison ? 18 : 38),
                                tint:accentTints[i % 3]};
                        }, 'add', 'overlay', stagger);
                })(i);
            }
            for (i = 0; i < accents; i++) {
                (function(i) {
                    ox = (i - (accents - 1) / 2) * bodyW * 0.28 +
                        (Math.random() - 0.5) * bodyW * 0.12;
                    oy = poison ? -bodyH * 0.62 :
                        -bodyH * (0.08 + i * 0.10);
                    life = Math.round(38 + Math.random() * 18);
                    var travel = bodyH *
                        (0.42 + Math.random() * 0.20);
                    var phase = Math.random() * Math.PI * 2;
                    add(accentImages[i % accentImages.length],
                        ox, oy, life, 215,
                        (0.34 + Math.random() * 0.14) * scale,
                        function(t, e) {
                            return {x:Math.sin(phase +
                                    t * Math.PI * 1.3) * 6 * scale * t,
                                y:(poison ? travel : -travel) * e,
                                scale:0.62 + 0.72 *
                                    Math.sin(Math.min(1, t) * Math.PI),
                                rotation:(poison ? -24 : 32) * e,
                                tint:accentTints[i % 3]};
                        }, 'add', 'overlay', 8 + i * 9);
                })(i);
            }
        } else if (kind === 'drain_health') {
            installDrainRibbonGuard(pc);
            // Motes/trail render above ally battlers, including a
            // dashing attacker raised into BattleDashOverlay:
            // lift the particle overlay directly above it.
            var drainScene = (typeof SceneManager !== 'undefined')
                ? SceneManager._scene : null;
            var drainOverlay = pc.getLayerContainer ?
                pc.getLayerContainer('overlay') : null;
            var dashOverlay = drainScene ?
                drainScene._dashOverlayLayer : null;
            if (drainScene && drainOverlay && dashOverlay &&
                    drainOverlay.parent === drainScene &&
                    dashOverlay.parent === drainScene &&
                    drainScene.children &&
                    drainScene.setChildIndex) {
                var overlayIdx =
                    drainScene.children.indexOf(drainOverlay);
                var dashIdx =
                    drainScene.children.indexOf(dashOverlay);
                if (overlayIdx >= 0 && dashIdx >= 0 &&
                        overlayIdx < dashIdx) {
                    drainScene.setChildIndex(drainOverlay, dashIdx);
                }
            }
            // 1-4 #5d275d motes leave the drained target and
            // fly quickly to the attacker along quadratic Bezier
            // arcs (A26), each leaving a tapered quadratic
            // Bezier ribbon trail. Destination is opts.targetX/targetY in the
            // same space; without it motes converge on spawn.
            var destX = Number(opts.targetX);
            var destY = Number(opts.targetY);
            if (!isFinite(destX)) destX = x;
            if (!isFinite(destY)) destY = y;
            var dxTotal = destX - x;
            var dyTotal = destY - y;
            var distTotal = Math.sqrt(dxTotal * dxTotal +
                dyTotal * dyTotal);
            var travel = Math.max(36, Math.min(50,
                Math.round(29 + distTotal / 28)));
            var moteCount = Number(opts.moteCount);
            moteCount = isFinite(moteCount) ?
                Math.max(1, Math.min(4, Math.round(moteCount))) :
                (intensity < 0.8 ? 3 : 4);
            var lastStagger = (moteCount - 1) * 3;
            var perpX = distTotal > 0.001 ? -dyTotal / distTotal : 0;
            var perpY = distTotal > 0.001 ? dxTotal / distTotal : -1;
            var drainTints = [0x5d275d, 0x5d275d, 0x5d275d,
                0x5d275d];
            for (i = 0; i < moteCount; i++) {
                (function(i) {
                    var startOx = (Math.random() - 0.5) *
                        bodyW * 0.52;
                    var startOy = (Math.random() - 0.5) *
                        bodyH * 0.36;
                    var endOx = (Math.random() - 0.5) * 18 * scale;
                    var endOy = (Math.random() - 0.5) * 18 * scale;
                    var arc = (26 + (i % 2) * 18 +
                        Math.random() * 14) * scale *
                        (i % 2 ? -1 : 1);
                    var ctrlX = dxTotal * 0.5 + perpX * arc;
                    var ctrlY = dyTotal * 0.5 + perpY * arc -
                        18 * scale;
                    var stagger = i * 3;
                    var pointAt = function(t) {
                        var u = 1 - t;
                        return {
                            x:u * u * startOx +
                                2 * u * t * ctrlX +
                                t * t * (dxTotal + endOx),
                            y:u * u * startOy +
                                2 * u * t * ctrlY +
                                t * t * (dyTotal + endOy)
                        };
                    };
                    // Quadratic Bezier ribbon trail: prebuilt
                    // Strip passes sampled from this mote's exact
                    // flight curve, tapered tail -> head. No
                    // ghost/sample sprites.
                    var ribbon = null;
                    var ribbonBands = 24;
                    // Widths are half-widths: outer pass spans
                    // exactly 7px total at the mote head.
                    var ribbonPasses = [
                        {width:3.5, color:0x5d275d, alpha:0.33},
                        {width:2.2, color:0x5d275d, alpha:0.72},
                        {width:0.7, color:0xf4f4f4, alpha:0.66}
                    ];
                    if (typeof PIXI !== 'undefined' &&
                            PIXI.Strip && pc.getLayerContainer) {
                        var ribbonLayer =
                            pc.getLayerContainer('overlay');
                        if (ribbonLayer) {
                            var strips = [];
                            for (var rp = 0;
                                    rp < ribbonPasses.length; rp++) {
                                var rEntry = ribbonTexture(
                                    'prismatic',
                                    ribbonPasses[rp].color,
                                    ribbonPasses[rp].alpha);
                                if (!rEntry) { strips = null; break; }
                                var strip = makeRibbonStrip(
                                    rEntry.texture, ribbonBands + 1);
                                strip.zIndex = 80;
                                for (var rq = 0;
                                        rq <= ribbonBands; rq++) {
                                    var ro = rq * 4;
                                    strip.uvs[ro] = rq / ribbonBands;
                                    strip.uvs[ro + 1] = 0;
                                    strip.uvs[ro + 2] = rq / ribbonBands;
                                    strip.uvs[ro + 3] = 1;
                                }
                                ribbonLayer.addChild(strip);
                                strips.push(strip);
                            }
                            if (strips) {
                                ribbon = {
                                    tag:tag, strips:strips,
                                    active:true,
                                    _cancel:function() {
                                        if (!this.active) return;
                                        this.active = false;
                                        for (var si = 0;
                                                si < this.strips.length;
                                                si++) {
                                            var st = this.strips[si];
                                            st.visible = false;
                                            if (st.parent)
                                                st.parent.removeChild(st);
                                        }
                                        var rIdx = _drainRibbons
                                            .indexOf(this);
                                        if (rIdx >= 0)
                                            _drainRibbons.splice(rIdx, 1);
                                    }
                                };
                                _drainRibbons.push(ribbon);
                            }
                        }
                    }
                    function drawDrainRibbon(age) {
                        if (!ribbon || !ribbon.active || age < 0)
                            return;
                        if (age >= travel + 11) {
                            ribbon._cancel();
                            return;
                        }
                        var headRaw = Math.min(1, age / travel);
                        var head = headRaw * headRaw *
                            (3 - 2 * headRaw);
                        var tail = Math.max(0, head - 0.42);
                        var fade = 1;
                        if (age > travel) {
                            var after = (age - travel) / 12;
                            tail = Math.min(1,
                                (1 - 0.42) + after * 0.42);
                            fade = Math.max(0, 1 - after);
                        }
                        if (head - tail < 0.004 || fade <= 0) {
                            for (var hi = 0;
                                    hi < ribbon.strips.length; hi++)
                                ribbon.strips[hi].visible = false;
                            return;
                        }
                        for (var pi = 0;
                                pi < ribbonPasses.length; pi++) {
                            var pass = ribbonPasses[pi];
                            var rStrip = ribbon.strips[pi];
                            var verts = rStrip.vertices;
                            for (var b = 0; b <= ribbonBands; b++) {
                                var q = b / ribbonBands;
                                var u = tail + (head - tail) * q;
                                var pos = pointAt(u);
                                var dvx = 2 * (1 - u) *
                                        (ctrlX - startOx) +
                                    2 * u * (dxTotal + endOx - ctrlX);
                                var dvy = 2 * (1 - u) *
                                        (ctrlY - startOy) +
                                    2 * u * (dyTotal + endOy - ctrlY);
                                var dLen = Math.sqrt(dvx * dvx +
                                    dvy * dvy) || 1;
                                var nx = -dvy / dLen;
                                var ny = dvx / dLen;
                                var w = pass.width *
                                    Math.pow(q, 0.65);
                                var o = b * 4;
                                verts[o] = x + pos.x + nx * w;
                                verts[o + 1] = y + pos.y + ny * w;
                                verts[o + 2] = x + pos.x - nx * w;
                                verts[o + 3] = y + pos.y - ny * w;
                            }
                            rStrip.alpha = fade;
                            rStrip.visible = true;
                            rStrip.dirty = true;
                        }
                    }
                    // Exact 14px soft mote (procedural drain_mote
                    // at scale 1, independent of battler scale)
                    // with soft 4px white center; shrink only while being
                    // absorbed. White tint preserves bitmap colors.
                    var moteParticle = add('drain_mote',
                        0, 0, travel + 12, 220, 1,
                        function(t, e) {
                            var age = t * (travel + 12);
                            drawDrainRibbon(age);
                            var flightT = Math.min(1,
                                age / travel);
                            var absorbT = Math.max(0, Math.min(1,
                                (age - travel) / 12));
                            var pos = pointAt(flightT * flightT *
                                (3 - 2 * flightT));
                            return {x:pos.x + (dxTotal + endOx -
                                    pos.x) * absorbT,
                                y:pos.y + (dyTotal + endOy -
                                    pos.y) * absorbT,
                                scale:1 - 0.88 * absorbT *
                                    absorbT,
                                opacity:1 - absorbT,
                                tint:0xffffff};
                        }, 'add', 'overlay', stagger);
                    if (!moteParticle && ribbon) ribbon._cancel();
                })(i);
            }
            // Absorption at the attacker: a #5d275d ring and
            // glow contract into the body as motes collapse.
            add('ring_a', dxTotal, dyTotal, 16, 198, 0.82 * scale,
                function(t, e) {
                    return {x:0, y:0,
                        scaleX:1.35 - 1.05 * e,
                        scaleY:0.72 - 0.52 * e,
                        opacity:Math.sin(Math.min(1, t) *
                            Math.PI),
                        tint:0x5d275d};
                }, 'add', 'overlay', travel + lastStagger);
            add('glow', dxTotal, dyTotal, 16, 167, 0.78 * scale,
                function(t, e) {
                    return {x:0, y:0,
                        scale:1.05 - 0.82 * e,
                        opacity:Math.sin(Math.min(1, t) *
                            Math.PI),
                        tint:0x5d275d};
                }, 'add', 'overlay', travel + lastStagger);
            var drainHandle = {name:kind, tag:tag,
                particles:particles,
                arrivalFrame:delay + travel + lastStagger,
                duration:delay + travel + lastStagger + 16,
                active:true};
            return drainHandle;
        } else if (kind === 'death_residue') {
            for (i = 0; i < 13; i++) {
                (function(i) {
                    ox = (Math.random() - 0.5) * bodyW * 1.08;
                    oy = (Math.random() - 0.5) * 12 * scale;
                    life = Math.round(95 + Math.random() * 55);
                    var rise2 = (14 + Math.random() * 24) * scale;
                    var drift = (Math.random() - 0.5) * bodyW * 0.34;
                    var phase2 = Math.random() * Math.PI * 2;
                    add(['mote','mote_a','mote_b','dust_a'][i % 4],
                        ox, oy, life, 88,
                        (0.34 + Math.random() * 0.30) * scale,
                        function(t, e) {
                            return {x:drift * e + Math.sin(phase2 +
                                    t * Math.PI * 1.4) * 6 * scale * t,
                                y:-rise2 * e,
                                scale:0.8 + 0.75 * t,
                                tint:i % 4 === 0 ? 0xf4f4f4 : tint};
                        }, 'normal', 'ground');
                })(i);
            }
        } else {
            return null;
        }
        return {name:kind, tag:tag, particles:particles,
            duration:delay + (kind === 'death_residue' ? 150 :
                kind === 'heal_motes' || kind === 'poison_motes' ? 96 :
                kind === 'impact_spark' ? 34 : 26),
            active:true};
    }

    var _pixieDashSeq = 0;
    // Pixie dash/chain presets. PixieBattle owns sprite motion
    // on the same clock. Beneficial/chain/revive: backward
    // anticipation 0-22f, rapid shoot 22-42f, explosion +
    // residue, reform at home, settle, with a long tail sampled
    // along the exact sprite path. Fire dash instead transforms
    // at home 0-24f into the prismatic missile, launches at
    // 24f and impacts at 42f. Chain heal inserts 8f zaps
    // every 20f after the first arrival; soft connections hold
    // until the next jump, then fade.
    function spawnPixieDash(x, y, opts, fire, chain, revive) {
        var pc = core(); if (!pc) return null;
        opts = opts || {};
        var element = opts.element;
        if (element !== 'fire' && element !== 'water' &&
                element !== 'earth' && element !== 'none') {
            element = revive ? 'earth' : chain ? 'water' :
                fire ? 'fire' : 'none';
        }
        var colors = {
            none:  [0x94b0c2, 0xf4f4f4, 0x566c86],
            water: [0x41a6f6, 0x73eff7, 0x3b5dc9],
            earth: [0x38b764, 0xa7f070, 0x257179],
            fire:  [0xef7d57, 0xffcd75, 0xb13e53]
        }[element];
        var main = colors[0], light = colors[1], dark = colors[2];
        var presetName = revive ? 'pixie_revive' :
            chain ? 'pixie_chain_heal' :
            fire ? 'pixie_fire_dash' : 'pixie_beneficial_dash';
        var points = [];
        if (chain && Array.isArray(opts.targets)) {
            for (var pi = 0; pi < opts.targets.length; pi++) {
                var op = opts.targets[pi] || {};
                points.push({
                    x: Number(op.x != null ? op.x : x),
                    y: Number(op.y != null ? op.y : y)
                });
            }
        }
        if (!points.length) {
            points.push({
                x: Number(opts.targetX != null ? opts.targetX : x),
                y: Number(opts.targetY != null ? opts.targetY : y)
            });
        }
        var hitFrames = [];
        for (var hi = 0; hi < points.length; hi++) {
            hitFrames.push(opts.hitFrames &&
                isFinite(Number(opts.hitFrames[hi])) ?
                Number(opts.hitFrames[hi]) : 42 + hi * 20);
        }
        if (revive) hitFrames = [294];
        var lastHit = hitFrames[hitFrames.length - 1];
        var reformStart = revive ? 330 : lastHit + 30;
        var duration = reformStart + 48;
        var tx = points[0].x, ty = points[0].y;
        var space = opts.space || 'screen';
        var tag = opts.tag || ('particlepreset:' + presetName + ':' +
            (++_pixieDashSeq));
        var particles = [];
        var dx = tx - x, dy = ty - y;
        var dist = Math.max(1, Math.sqrt(dx * dx + dy * dy));
        var ux = dx / dist, uy = dy / dist;
        var px = -uy, py = ux;
        var backX = x - ux * 30, backY = y - uy * 30 - 8;
        function dashPoint(frame) {
            if (frame <= 22) {
                var bt = frame / 22;
                var be = 1 - Math.pow(1 - bt, 3);
                return {
                    x: x + (backX - x) * be,
                    y: y + (backY - y) * be -
                        Math.sin(bt * Math.PI) * 6
                };
            }
            var st = Math.min(1, (frame - 22) / 20);
            var se = st * st * (3 - 2 * st);
            se = Math.pow(se, 0.72);
            return {
                x: backX + (tx - backX) * se,
                y: backY + (ty - backY) * se -
                    Math.sin(st * Math.PI) * 24
            };
        }
        function add(image, start, life, peak, size, move, blend,
                extra) {
            // Native copies can lack git-ignored fire-only
            // textures. Fall back to widely installed mote/dust
            // art instead of rendering the dash invisible.
            var requestedImage = image;
            if (pc.loadBitmap) {
                var bmp = pc.loadBitmap(image);
                if (bmp && bmp.isError && bmp.isError()) {
                    image = image.indexOf('smoke') === 0 ?
                        'dust_a' : 'mote';
                }
            }
            var spawnCfg = {
                image:image, x:x, y:y, life:start + life, dormantUntil:start,
                layer:'overlay', space:space, blend:blend || 'add', tag:tag,
                priority:'high', fieldResponse:0,
                scaleStart:size, scaleEnd:size,
                opacityStart:0, opacityEnd:0,
                colorStart:main, colorEnd:dark,
                onUpdate:function(pp) {
                    var age = pp.age - start;
                    if (age < 0) { pp.opacity = 0; return; }
                    var t = Math.min(1, age / life);
                    var pos = move(t, age);
                    pp.x = pos.x; pp.y = pos.y;
                    var fadeIn = Math.min(1, age / 3);
                    var fadeOut = Math.pow(1 - t, 1.35);
                    var opacityScale = pos.opacityScale != null ?
                        pos.opacityScale : fadeOut;
                    pp.opacity = Math.round(peak * fadeIn *
                        opacityScale);
                    var sc = size * (pos.scale || 1);
                    pp.scaleX = pos.scaleX != null ?
                        size * pos.scaleX : sc;
                    pp.scaleY = pos.scaleY != null ?
                        size * pos.scaleY : sc;
                    // ParticleCore derives sprite scale from
                    // start/end fields after onUpdate.
                    pp.startScaleX = pp.endScaleX = pp.scaleX;
                    pp.startScaleY = pp.endScaleY = pp.scaleY;
                    if (pos.rotation != null) pp.rotation = pos.rotation;
                    pp.tint = pos.tint != null ? pos.tint : main;
                    if (pos.desaturation != null) {
                        pp.desaturation = pos.desaturation;
                    }
                }
            };
            if (extra) {
                for (var extraKey in extra) {
                    if (!Object.prototype.hasOwnProperty.call(
                            extra, extraKey)) continue;
                    // A missing flipbook sheet falls back to a
                    // whole mote; do not slice the fallback.
                    if (image !== requestedImage &&
                            extraKey.indexOf('frame') === 0) {
                        continue;
                    }
                    spawnCfg[extraKey] = extra[extraKey];
                }
            }
            var p = pc.spawn(spawnCfg);
            if (p) particles.push(p);
            return p;
        }
        function explosion(cx, cy, start, strength) {
            add('glow', start, 30, 235, 1.15 * strength,
                function(t) {
                    return {x:cx, y:cy,
                        scale:0.45 + 1.25 * t,
                        tint:t < 0.3 ? 0xf4f4f4 : light};
                });
            add('ring_a', start, 36, 190, 0.85 * strength,
                function(t) {
                    var e = 1 - Math.pow(1 - t, 3);
                    return {x:cx, y:cy + 8,
                        scale:0.35 + 1.15 * e, tint:light};
                });
            var count = Math.round(14 * strength);
            for (var i = 0; i < count; i++) {
                (function(i) {
                    var a = i / count * Math.PI * 2 +
                        (Math.random() - 0.5) * 0.35;
                    var d = (34 + Math.random() * 42) * strength;
                    var life = 32 + Math.round(Math.random() * 20);
                    add(fire ? ['spark_a','ember_a','ember_b','mote'][i % 4] :
                        ['spark_a','star_b','mote_a','mote_b'][i % 4],
                        start, life, 230,
                        0.32 + Math.random() * 0.18,
                        function(t) {
                            var e = 1 - Math.pow(1 - t, 3);
                            return {x:cx + Math.cos(a) * d * e,
                                y:cy + Math.sin(a) * d * 0.72 * e -
                                    14 * t,
                                scale:1 - t * 0.7,
                                rotation:a * 180 / Math.PI,
                                tint:i % 4 === 0 ? 0xf4f4f4 :
                                    (i % 2 ? light : main)};
                        });
                })(i);
            }
        }
        function residue(cx, cy, start, endFrame, count) {
            for (var i = 0; i < count; i++) {
                (function(i) {
                    var a = i / count * Math.PI * 2;
                    var life = Math.max(18,
                        endFrame - (start + i * 2));
                    add(fire ? ['ember_a','smoke_b','ember_b'][i % 3] :
                        ['mote','mote_a','mote_b'][i % 3],
                        start + i * 2, life, fire ? 115 : 130,
                        0.30, function(t) {
                            return {x:cx + Math.cos(a + t * 2.2) *
                                    (18 - t * 8),
                                y:cy + Math.sin(a + t * 2.2) * 11 -
                                    t * 16,
                                scale:0.8 + t * 0.4, tint:light};
                        });
                })(i);
            }
        }
        var i;
        if (!fire) {
            // Anticipation: motes gather while Pixie backs away.
            for (i = 0; i < 6; i++) {
                (function(i) {
                    var a = i / 6 * Math.PI * 2;
                    var r = 30 + Math.random() * 16;
                    add(fire ? ['ember_a','ember_b','mote'][i % 3] :
                        ['mote','mote_a','mote_b'][i % 3], i, 28, 150,
                        0.30 + Math.random() * 0.14, function(t) {
                            var e = t * t;
                            return {x:x - ux * 30 * e +
                                    Math.cos(a + t * 1.4) * r * (1 - t * 0.55),
                                y:y - uy * 30 * e - 8 * e +
                                    Math.sin(a + t * 1.4) * r * 0.62 *
                                    (1 - t * 0.55),
                                scale:0.8 + t * 0.5,
                                tint:i % 3 === 0 ? 0xf4f4f4 : light};
                        });
                })(i);
            }
            // Long tail: two densities sampled on the exact sprite
            // path. Outer motes live 66f; the brighter core lives
            // 48f. Both drift slightly backward/down and shrink.
            for (i = 0; i <= 42; i += 2) {
                (function(i) {
                    var pos = dashPoint(i);
                    var jitter = (Math.random() - 0.5) * 7;
                    var life = 58 + Math.round(Math.random() * 14);
                    add(fire ? ['ember_a','ember_b','mote'][i % 3] :
                        ['mote','mote_a','mote_b'][i % 3],
                        i, life, i < 22 ? 105 : 175,
                        0.34 + Math.random() * 0.16, function(t) {
                            return {x:pos.x + px * jitter -
                                    ux * 16 * t,
                                y:pos.y + py * jitter -
                                    uy * 16 * t + 7 * t * t,
                                scale:1 - t * 0.78,
                                opacityScale:Math.pow(1 - t, 1.15),
                                tint:i % 5 === 0 ? 0xf4f4f4 :
                                    (i % 2 ? light : main)};
                        });
                })(i);
                if (i % 4 === 0) {
                    (function(i) {
                        var pos = dashPoint(i);
                        add(fire ? 'ember_b' : 'star_b', i, 48, 205,
                            0.26 + Math.random() * 0.10, function(t) {
                                return {x:pos.x - ux * 10 * t,
                                    y:pos.y - uy * 10 * t + 4 * t,
                                    scale:1 - t * 0.70,
                                    opacityScale:Math.pow(1 - t, 1.05),
                                    tint:i % 6 === 0 ? 0xf4f4f4 : light};
                            });
                    })(i);
                }
            }
        }
        var fireMissile = null;
        if (fire) {
            // Transformation: Pixie collapses at home into a
            // bright element orb, which tightens and vanishes
            // as the exact prismatic-barrage missile spawns
            // from that point at 24f (impact 42f). The missile
            // component owns the Quadratic Bezier arc, pointy
            // flame head, seamless ribbon tail, impact burst
            // and launch/impact cues; nothing here alters it.
            add('glow', 0, 28, 225, 1.55, function(t, age) {
                var form = Math.min(1, age / 16);
                form = form * form * (3 - 2 * form);
                var vanish = age < 20 ? 1 :
                    Math.max(0, 1 - (age - 20) / 5);
                var pulse = 0.78 + form * 0.30 +
                    Math.sin(age * 0.34) * 0.07;
                return {x:x, y:y, scale:pulse * vanish,
                    opacityScale:form * vanish,
                    tint:age % 18 < 9 ? light : 0xf4f4f4};
            });
            add('mote', 0, 28, 255, 0.82, function(t, age) {
                var form = Math.min(1, age / 14);
                form = form * form * (3 - 2 * form);
                var vanish = age < 20 ? 1 :
                    Math.max(0, 1 - (age - 20) / 5);
                return {x:x, y:y,
                    scale:(0.55 + form * 0.55 +
                        Math.sin(age * 0.41) * 0.06) * vanish,
                    opacityScale:form * vanish,
                    tint:main};
            });
            for (i = 0; i < 10; i++) {
                (function(i) {
                    var a = i / 10 * Math.PI * 2;
                    var r = 34 + (i % 3) * 9;
                    add(['ember_a','ember_b','mote'][i % 3],
                        i % 4, 24, 185,
                        0.30 + (i % 3) * 0.05,
                        function(t) {
                            var e = t * t * (3 - 2 * t);
                            return {
                                x:x + Math.cos(a + t * 2.2) *
                                    r * (1 - e),
                                y:y + Math.sin(a + t * 2.2) *
                                    r * 0.72 * (1 - e),
                                scale:0.85 + t * 0.35,
                                rotation:a + t * 1.8,
                                tint:i % 3 === 0 ?
                                    0xf4f4f4 : light
                            };
                        });
                })(i);
            }
            fireMissile = spawnPixiePrismaticMissile(x, y, {
                space:space,
                element:element === 'none' ? 'fire' : element,
                targetX:tx, targetY:ty,
                startFrame:24, travelFrames:18,
                audio:opts.audio,
                tag:tag + ':missile'
            });
        }
        if (!fire) {
            explosion(tx, ty, 42, revive ? 0.72 : 1);
            residue(tx, ty, 47,
                chain && points.length > 1 ? hitFrames[1] :
                revive ? 258 : reformStart,
                5);
        }
        if (revive) {
            // Screen darkening: native 960x540 vignette,
            // navy-tinted, easing in during orb formation,
            // holding through growth/gray-out, then
            // undarkening slowly as the ally revives at 294f.
            var smootherDarken = function(t) {
                t = Math.max(0, Math.min(1, t));
                return t * t * t * (t * (t * 6 - 15) + 10);
            };
            add('vignette', 42, 336, 218, 1,
                function(t, age) {
                    var frame = 42 + age;
                    var darken = frame < 84 ?
                        smootherDarken((frame - 42) / 42) :
                        frame < 294 ? 1 :
                        Math.max(0, 1 - (frame - 294) / 84);
                    return {x:480, y:270, scale:1,
                        opacityScale:darken,
                        tint:0x262b44};
                }, 'normal');
            // The lower stem sits in the battler upper middle.
            // PixieBattle passes the visible-bounds anchor;
            // manual spawns fall back above the target center.
            var plantBaseY = isFinite(Number(opts.targetPlantBaseY)) ?
                Number(opts.targetPlantBaseY) : ty - 16;
            // Soft energy pulse behind the plant, synced to
            // every growth-frame pulse.
            add('glow', 66, 192, 150, 1.35, function(t, age) {
                var pulse = Math.sin(
                    (age % 24) / 24 * Math.PI);
                return {x:tx, y:plantBaseY - 58,
                    scale:0.85 + pulse * 0.30,
                    opacityScale:pulse,
                    tint:light};
            });
            // Authored growing plant: one static 128x128 cell
            // per growth stage, shared stem base, no sway or
            // drift. Frames advance every 24f from 66f; every
            // frame pulses once around the stem base. The
            // full plant then grays out slowly (258-294f),
            // and after the revive dissolves upward slowly
            // (294-378f).
            var smoother = smootherDarken;
            add('pixie_growing_plant', 66, 312, 255, 1,
                function(t, age) {
                    var frame = 66 + age;
                    var fadeIn = smoother(age / 6);
                    var pulse = 0;
                    if (frame >= 66 && frame < 258) {
                        pulse = Math.sin(
                            ((frame - 66) % 24) / 24 * Math.PI);
                    }
                    var gray = frame < 258 ? 0 :
                        frame < 294 ?
                            smoother((frame - 258) / 36) : 1;
                    var dissolve = frame < 294 ? 0 :
                        smoother((frame - 294) / 84);
                    var scale = (1 + pulse * 0.045) *
                        (1 - dissolve * 0.08);
                    return {
                        x:tx,
                        y:plantBaseY - 60 * scale -
                            dissolve * 54,
                        scale:scale,
                        opacityScale:fadeIn *
                            (1 - dissolve),
                        tint:0xffffff,
                        desaturation:gray
                    };
                }, 'normal', {
                    frameCols:8, frameRows:1,
                    frameStart:0, frameEnd:7,
                    frameMode:'once', frameRate:1 / 24,
                    frameOffset:-2.74
                });
            // Pulsating orb: Pixie holds at the dead ally and
            // emanates energy while the plant grows and grays
            // out. Orb, glow and emanating mates render one
            // z-layer above the plant. It fades into the
            // revive bloom.
            add('glow', 48, 246, 225, 0.83, function(t, age) {
                var pulse = 0.82 +
                    Math.sin(age * 0.24) * 0.16 +
                    Math.sin(age * 0.071) * 0.08;
                var fade = age < 12 ? age / 12 :
                    age > 222 ? Math.max(0,
                        1 - (age - 222) / 24) : 1;
                return {x:tx, y:ty - 24, scale:pulse,
                    opacityScale:fade,
                    tint:age % 36 < 18 ? light : 0xf4f4f4};
            }, undefined, {zIndex:1});
            add('mote', 48, 246, 255, 0.60, function(t, age) {
                var pulse = 0.86 +
                    Math.sin(age * 0.24 + 0.7) * 0.18;
                var fade = age < 10 ? age / 10 :
                    age > 222 ? Math.max(0,
                        1 - (age - 222) / 24) : 1;
                return {x:tx, y:ty - 24, scale:pulse,
                    opacityScale:fade, tint:light};
            }, undefined, {zIndex:1});
            for (i = 0; i < 18; i++) {
                (function(i) {
                    var start = 54 + i * 11;
                    var a = i * 2.39996;
                    var r = 18 + (i % 5) * 7;
                    add(['mote','mote_a','star_b','leaf_b'][i % 4],
                        start, 42, 165,
                        0.28 + (i % 3) * 0.06,
                        function(t) {
                            var e = t * t * (3 - 2 * t);
                            return {
                                x:tx + Math.cos(a + t * 1.7) *
                                    r * (0.35 + e),
                                y:ty - 24 + Math.sin(a + t * 1.7) *
                                    r * 0.58 * (0.35 + e) -
                                    24 * e,
                                scale:0.75 + t * 0.45,
                                rotation:(i * 39 + t * 70) % 360,
                                tint:i % 4 === 0 ?
                                    0xf4f4f4 : light
                            };
                        }, undefined, {zIndex:1});
                })(i);
            }
            // Even growth frames (2/4/6/8) release exact 1px
            // particles at pulse peak. Origins follow each
            // authored frame's visible width and height.
            var plantFrameSizes = [
                [37, 26], [37, 41], [44, 65], [42, 82],
                [73, 91], [79, 103], [85, 115], [91, 120]
            ];
            for (i = 1; i < 8; i += 2) {
                (function(frameIndex) {
                    var start = 66 + frameIndex * 24 + 12;
                    var size = plantFrameSizes[frameIndex];
                    for (var j = 0; j < 7; j++) {
                        (function(j) {
                            var ox = (Math.random() - 0.5) *
                                size[0];
                            var oy = -Math.random() * size[1];
                            var drift = (Math.random() - 0.5) * 36;
                            var rise = 24 + Math.random() * 30;
                            add('pixel', start + (j % 3), 54,
                                235, 1, function(t) {
                                    var e = 1 -
                                        Math.pow(1 - t, 2);
                                    return {
                                        x:tx + ox + drift * e +
                                            Math.sin(t * Math.PI *
                                                2 + j) * 3,
                                        y:plantBaseY + oy -
                                            rise * e,
                                        scale:1,
                                        opacityScale:1 - t,
                                        tint:j % 4 === 0 ?
                                            0xf4f4f4 :
                                            (j % 2 ? light : main)
                                    };
                                });
                        })(j);
                    }
                })(i);
            }
            add('ring_a', 84, 54, 150, 0.9, function(t) {
                var e = 1 - Math.pow(1 - t, 3);
                return {x:tx, y:ty + 54,
                    scale:0.35 + e * 1.05, tint:light};
            });
            explosion(tx, ty - 12, 294, 0.9);
            // Gray leaves and motes shed upward while the
            // whole plant rises and fades slowly.
            for (i = 0; i < 10; i++) {
                (function(i) {
                    var start = 292 + (i % 5) * 4;
                    var ox = (Math.random() - 0.5) * 72;
                    var oy = -Math.random() * 112;
                    var drift = (Math.random() - 0.5) * 34;
                    add(['leaf_a','leaf_b','leaf_c','mote_a'][i % 4],
                        start, 78, 205,
                        0.34 + Math.random() * 0.16,
                        function(t) {
                            var e = 1 - Math.pow(1 - t, 2);
                            return {
                                x:tx + ox + drift * e +
                                    Math.sin(t * Math.PI * 2 +
                                    i) * 5,
                                y:plantBaseY + oy - 58 * e,
                                scale:0.8 + t * 0.35,
                                rotation:(i * 53 + t * 130) % 360,
                                tint:i % 3 === 0 ?
                                    0x94b0c2 : 0x566c86,
                                desaturation:0.85
                            };
                        }, 'normal');
                })(i);
            }
            for (i = 0; i < 12; i++) {
                (function(i) {
                    var start = 294 + (i % 6) * 3;
                    var ox = (Math.random() - 0.5) * 84;
                    var oy = -Math.random() * 112;
                    add(i % 3 === 0 ? 'star_b' : 'mote_a',
                        start, 66, 190,
                        0.24 + Math.random() * 0.12,
                        function(t) {
                            var e = 1 - Math.pow(1 - t, 2);
                            return {
                                x:tx + ox +
                                    Math.sin(t * Math.PI * 2 +
                                    i * 1.7) * 4,
                                y:plantBaseY + oy - 52 * e,
                                scale:0.9 - t * 0.35,
                                opacityScale:1 - t,
                                tint:i % 4 === 0 ?
                                    0xf4f4f4 : 0x94b0c2,
                                desaturation:0.9
                            };
                        });
                })(i);
            }
        }
        // Chain zaps: bright jagged core, sampled long tail,
        // soft connection, arrival burst and residue.
        if (chain) {
            for (var ci = 1; ci < points.length; ci++) {
                (function(ci) {
                    var from = points[ci - 1], to = points[ci];
                    var hit = hitFrames[ci];
                    var zapStart = hit - 8;
                    var zdx = to.x - from.x, zdy = to.y - from.y;
                    var zlen = Math.max(1,
                        Math.sqrt(zdx * zdx + zdy * zdy));
                    var zpx = -zdy / zlen, zpy = zdx / zlen;
                    function zapPoint(t) {
                        var e = t * t * (3 - 2 * t);
                        var jag = Math.sin(t * Math.PI * 3) * 7 *
                            Math.sin(t * Math.PI);
                        return {
                            x: from.x + zdx * e + zpx * jag,
                            y: from.y + zdy * e + zpy * jag -
                                Math.sin(t * Math.PI) * 12
                        };
                    }
                    add('glow', zapStart, 12, 255, 0.78,
                        function(t) {
                            var pos = zapPoint(Math.min(1, t * 1.5));
                            return {x:pos.x, y:pos.y,
                                scale:0.65 +
                                    Math.sin(Math.min(1, t * 1.5) *
                                        Math.PI) * 0.45,
                                tint:t < 0.35 ? 0xf4f4f4 : light};
                        });
                    add('mote', zapStart, 12, 255, 0.62,
                        function(t) {
                            var pos = zapPoint(Math.min(1, t * 1.5));
                            return {x:pos.x, y:pos.y,
                                scale:0.75 +
                                    Math.sin(Math.min(1, t * 1.5) *
                                        Math.PI) * 0.30,
                                tint:main};
                        });
                    for (var ti = 0; ti <= 8; ti++) {
                        (function(ti) {
                            var pos = zapPoint(ti / 8);
                            var jitter =
                                (Math.random() - 0.5) * 6;
                            add(['mote','mote_a','star_b'][ti % 3],
                                zapStart + ti, 46, 190,
                                0.30 + Math.random() * 0.12,
                                function(t) {
                                    return {x:pos.x + zpx * jitter,
                                        y:pos.y + zpy * jitter +
                                            6 * t * t,
                                        scale:1 - t * 0.78,
                                        opacityScale:
                                            Math.pow(1 - t, 1.12),
                                        tint:ti % 4 === 0 ?
                                            0xf4f4f4 : light};
                                });
                        })(ti);
                    }
                    // Soft connection: holds at low opacity
                    // until Pixie jumps again, then fades 18f.
                    var fadeStart = ci + 1 < points.length ?
                        hitFrames[ci + 1] - 8 : hit + 12;
                    var connectionLife =
                        Math.max(24, fadeStart - zapStart + 18);
                    var segments = Math.max(8,
                        Math.min(14, Math.round(zlen / 14)));
                    for (var si = 0; si <= segments; si++) {
                        (function(si) {
                            var at = si / segments;
                            var phase = Math.random() *
                                Math.PI * 2;
                            add(si % 3 === 0 ? 'star_b' : 'mote_a',
                                zapStart, connectionLife, 92,
                                0.24 + Math.random() * 0.08,
                                function(t, age) {
                                    var fade = age <=
                                        fadeStart - zapStart ? 1 :
                                        Math.max(0, 1 -
                                            (age - (fadeStart -
                                                zapStart)) / 18);
                                    var sway = Math.sin(phase +
                                        age * 0.16) * 2.4 *
                                        Math.sin(at * Math.PI);
                                    return {
                                        x: from.x + zdx * at +
                                            zpx * sway,
                                        y: from.y + zdy * at +
                                            zpy * sway -
                                            Math.sin(at * Math.PI) * 8,
                                        scale:0.85 +
                                            Math.sin(phase +
                                                age * 0.22) * 0.15,
                                        opacityScale:fade,
                                        tint:si % 4 === 0 ?
                                            0xf4f4f4 : light
                                    };
                                });
                        })(si);
                    }
                    explosion(to.x, to.y, hit, 0.82);
                    residue(to.x, to.y, hit + 5,
                        ci + 1 < points.length ?
                            hitFrames[ci + 1] : reformStart, 4);
                })(ci);
            }
        }
        // Reform: motes converge on the home position for the
        // same 30f as beneficial dash, then settle 18f.
        for (i = 0; i < 10; i++) {
            (function(i) {
                var a = i / 10 * Math.PI * 2;
                var r = 42 + Math.random() * 22;
                add(fire ? ['ember_a','mote','ember_b'][i % 3] :
                    ['mote','mote_a','star_b'][i % 3],
                    reformStart + (i % 4), 32, 205,
                    0.32 + Math.random() * 0.14,
                    function(t) {
                        var e = t * t * (3 - 2 * t);
                        return {x:x + Math.cos(a - t * 1.8) *
                                r * (1 - e),
                            y:y + Math.sin(a - t * 1.8) * r * 0.66 *
                                (1 - e) - Math.sin(t * Math.PI) * 6,
                            scale:0.75 + t * 0.55,
                            tint:i % 3 === 0 ? 0xf4f4f4 : light};
                    });
            })(i);
        }
        add('ring_a', reformStart + 10, 32, 150, 0.7,
            function(t) {
                return {x:x, y:y + 10, scale:1.25 - t * 0.65,
                    tint:light};
            });
        if (opts.audio !== false && pc.playAudioCue) {
            pc.playAudioCue(fire ?
                {spawn:'Magic1', volume:28, pitch:126,
                    cooldown:0, maxConcurrent:2} :
                {spawn:'Wind1', volume:30, pitch:132,
                cooldown:0, maxConcurrent:2},
                {x:x, y:y, space:space}, 'spawn');
            if (revive || (chain && points.length > 1)) {
                // Invisible conductor for delayed cues.
                var cues = revive ? [
                    {frame:84, spawn:'Saint1', volume:30,
                        pitch:104, x:tx, y:ty},
                    {frame:294, spawn:'Heal2', volume:42,
                        pitch:112, x:tx, y:ty}
                ] : [];
                for (var qi = 1; qi < points.length; qi++) {
                    cues.push({frame:hitFrames[qi] - 8,
                        spawn:'Thunder1', volume:22,
                        pitch:138 + qi * 6,
                        x:points[qi].x, y:points[qi].y});
                }
                cues.push({frame:lastHit, spawn:'Heal2',
                    volume:34, pitch:118,
                    x:points[points.length - 1].x,
                    y:points[points.length - 1].y});
                var sounded = cues.map(function() { return false; });
                add('mote', 0, duration, 0, 0.01, function(t, age) {
                    for (var n = 0; n < cues.length; n++) {
                        if (!sounded[n] && age >= cues[n].frame) {
                            sounded[n] = true;
                            pc.playAudioCue({
                                spawn:cues[n].spawn,
                                volume:cues[n].volume,
                                pitch:cues[n].pitch,
                                cooldown:0, maxConcurrent:2
                            }, {x:cues[n].x, y:cues[n].y,
                                space:space}, 'spawn');
                        }
                    }
                    return {x:x, y:y, scale:0.01,
                        opacityScale:0};
                });
            }
        }
        return {name:presetName, tag:tag,
            particles:fireMissile && fireMissile.particles ?
                particles.concat(fireMissile.particles) :
                particles,
            duration:duration,
            hitFrames:hitFrames.slice(),
            element:element, active:true};
    }


    var _pixiePrismaticSeq = 0;
    var _pixiePrismaticRibbons = [];
    // Ribbon tails are PIXI.Strip display objects, not sampled
    // lance/brush particles. A registry plus kill/clear guards
    // keeps them from outliving their missile on tag kill or a
    // scene clear (the same lifecycle rule as helix/teleport).
    function pixiePrismaticCancelRibbons(tag) {
        var snapshot = _pixiePrismaticRibbons.slice();
        for (var i = snapshot.length - 1; i >= 0; i--) {
            if (!tag || snapshot[i].tag === tag) {
                snapshot[i]._cancel();
            }
        }
    }
    function pixiePrismaticInstallKillGuard(pc) {
        if (!pc || pc._pixiePrismaticKillGuard) return;
        pc._pixiePrismaticKillGuard = true;
        var origKill = pc.killByTag;
        if (typeof origKill === 'function') {
            pc.killByTag = function(tag, force) {
                pixiePrismaticCancelRibbons(tag);
                return origKill.call(pc, tag, force);
            };
        }
        var origClear = pc.clearSceneParticles;
        if (typeof origClear === 'function') {
            pc.clearSceneParticles = function() {
                pixiePrismaticCancelRibbons(null);
                return origClear.apply(pc, arguments);
            };
        }
        if (typeof pc.addClearListener === 'function') {
            pc.addClearListener(function() {
                pixiePrismaticCancelRibbons(null);
            });
        }
    }
    // Pixie fire tier-2 prismatic barrage. Battle use is split
    // deliberately: PixieBattle spawns the white major orb and
    // its red/blue/green minor orbs, then BattleEngine polls
    // living enemies at each launch frame and spawns one
    // missile from that element's minor-orb position, so a
    // target killed by shot one cannot be selected by shot
    // two. Manual barrage spawns orbs plus three delayed
    // missiles toward opts.targets (one point is repeated).
    // Launches 24/42/60f, travel 18f, impacts 42/60/78f,
    // reform/settle complete at 126f. The missile component
    // below is shared unchanged with pixie_fire_dash.
    function spawnPixiePrismaticMissile(x, y, opts) {
        var pc = core(); if (!pc) return null;
        pixiePrismaticInstallKillGuard(pc);
        opts = opts || {};
        var element = opts.element;
        if (element !== 'fire' && element !== 'water' &&
                element !== 'earth') element = 'fire';
        var colors = {
            fire: [0xef7d57, 0xffcd75, 0xb13e53],
            water: [0x41a6f6, 0x73eff7, 0x3b5dc9],
            earth: [0x38b764, 0xa7f070, 0x257179]
        }[element];
        var main = colors[0], light = colors[1], dark = colors[2];
        var tx = Number(opts.targetX != null ? opts.targetX : x);
        var ty = Number(opts.targetY != null ? opts.targetY : y);
        var start = Math.max(0, Math.round(
            Number(opts.startFrame) || 0));
        var travel = Math.max(6, Math.round(
            Number(opts.travelFrames) || 18));
        var space = opts.space || 'screen';
        var tag = opts.tag || ('particlepreset:' +
            'pixie_prismatic_missile:' +
            (++_pixiePrismaticSeq));
        var particles = [];
        var dx = tx - x, dy = ty - y;
        var dist = Math.max(1, Math.sqrt(dx * dx + dy * dy));
        var arc = Math.min(54, Math.max(24, dist * 0.14));
        function missilePoint(t) {
            var e = t * t * (3 - 2 * t);
            e = Math.pow(e, 0.78);
            return {
                x: x + dx * e,
                y: y + dy * e -
                    Math.sin(t * Math.PI) * arc
            };
        }
        // Radians: ParticleCore copies onUpdate rotation straight
        // to sprite.rotation. The previous degree values made the
        // lance/brush orientation effectively arbitrary, which is
        // what opened the large visible gaps between strokes.
        function missileAngle(t) {
            var a = missilePoint(Math.max(0, t - 0.025));
            var b = missilePoint(Math.min(1, t + 0.025));
            return Math.atan2(b.y - a.y, b.x - a.x);
        }
        function add(image, delay, life, peak, size, move,
                blend) {
            if (pc.loadBitmap) {
                var bmp = pc.loadBitmap(image);
                if (bmp && bmp.isError && bmp.isError()) {
                    image = 'mote';
                }
            }
            var particle = pc.spawn({
                image:image, x:x, y:y,
                life:start + delay + life, dormantUntil:start + delay,
                layer:'overlay', space:space,
                blend:blend || 'add', tag:tag,
                priority:'high', fieldResponse:0,
                scaleStart:size, scaleEnd:size,
                opacityStart:0, opacityEnd:0,
                colorStart:main, colorEnd:dark,
                onUpdate:function(pp) {
                    var age = pp.age - start - delay;
                    if (age < 0) { pp.opacity = 0; return; }
                    var t = Math.min(1, age / life);
                    var pos = move(t, age);
                    pp.x = pos.x; pp.y = pos.y;
                    var opacityScale = pos.opacityScale != null ?
                        pos.opacityScale :
                        Math.pow(1 - t, 1.2);
                    pp.opacity = Math.round(peak *
                        Math.min(1, age / 2) * opacityScale);
                    pp.scaleX = size * (pos.scaleX != null ?
                        pos.scaleX : (pos.scale || 1));
                    pp.scaleY = size * (pos.scaleY != null ?
                        pos.scaleY : (pos.scale || 1));
                    pp.startScaleX = pp.endScaleX = pp.scaleX;
                    pp.startScaleY = pp.endScaleY = pp.scaleY;
                    if (pos.rotation != null) {
                        pp.rotation = pos.rotation;
                    }
                    pp.tint = pos.tint != null ? pos.tint : main;
                }
            });
            if (particle) particles.push(particle);
            return particle;
        }
        // Seamless long tail: one merged prebuilt PIXI.Strip
        // triangle path per soft pass along the exact flight
        // path, longitudinal alpha profile baked into cached
        // gradient textures. Adjacent bands share boundary
        // points and widths, so there are no sampled strokes
        // and no gaps at any travel distance. Path points and
        // normals are precomputed once on a dense grid; per
        // frame only the visible window vertices and alpha
        // change (uvs are static q, uploaded once).
        var ribbonStrips = null;
        var ribbonHandle = null;
        var ribbonPasses = [
            {width:23, color:dark, alpha:0.27},
            {width:15.5, color:main, alpha:0.43},
            {width:8.5, color:light, alpha:0.58},
            {width:3.2, color:0xf4f4f4, alpha:0.62}
        ];
        var ribbonBands = 18;
        var ribbonGrid = [];
        for (var gi = 0; gi <= 128; gi++) {
            var gu = gi / 128;
            var gpos = missilePoint(gu);
            var gang = missileAngle(gu);
            ribbonGrid.push({x:gpos.x, y:gpos.y,
                nx:-Math.sin(gang), ny:Math.cos(gang)});
        }
        function ribbonGridSample(u, out) {
            var f = Math.max(0, Math.min(1, u)) * 128;
            var i = Math.min(127, Math.floor(f));
            var t = f - i;
            var a = ribbonGrid[i], b = ribbonGrid[i + 1];
            out.x = a.x + (b.x - a.x) * t;
            out.y = a.y + (b.y - a.y) * t;
            out.nx = a.nx + (b.nx - a.nx) * t;
            out.ny = a.ny + (b.ny - a.ny) * t;
            var nl = Math.sqrt(out.nx * out.nx +
                out.ny * out.ny) || 1;
            out.nx /= nl; out.ny /= nl;
            return out;
        }
        if (typeof PIXI !== 'undefined' && PIXI.Strip &&
                pc.getLayerContainer) {
            var layer = pc.getLayerContainer('overlay');
            if (layer) {
                ribbonStrips = [];
                for (var pi = 0; pi < ribbonPasses.length;
                        pi++) {
                    var entry = ribbonTexture('prismatic',
                        ribbonPasses[pi].color,
                        ribbonPasses[pi].alpha);
                    if (!entry) { ribbonStrips = null; break; }
                    var strip = makeRibbonStrip(entry.texture,
                        ribbonBands + 1);
                    // Static reveal uvs: u = q along window.
                    for (var qi = 0; qi <= ribbonBands; qi++) {
                        var qo = qi * 4;
                        strip.uvs[qo] = qi / ribbonBands;
                        strip.uvs[qo + 1] = 0;
                        strip.uvs[qo + 2] = qi / ribbonBands;
                        strip.uvs[qo + 3] = 1;
                    }
                    layer.addChild(strip);
                    ribbonStrips.push(strip);
                }
                if (ribbonStrips) {
                    ribbonHandle = {
                        tag:tag, active:true,
                        _cancel:function() {
                            if (!this.active) return;
                            this.active = false;
                            for (var si = 0;
                                    si < ribbonStrips.length;
                                    si++) {
                                var st = ribbonStrips[si];
                                st.visible = false;
                                if (st.parent)
                                    st.parent.removeChild(st);
                            }
                            var idx = _pixiePrismaticRibbons
                                .indexOf(this);
                            if (idx >= 0) {
                                _pixiePrismaticRibbons
                                    .splice(idx, 1);
                            }
                        }
                    };
                    _pixiePrismaticRibbons.push(ribbonHandle);
                }
            }
        }
        var tailFade = 30;
        var _ribbonPt = {x:0, y:0, nx:0, ny:0};
        function drawRibbon(age) {
            if (!ribbonStrips || !ribbonHandle ||
                    !ribbonHandle.active) return;
            if (age < 0) return;
            var headT = Math.min(1, age / travel);
            var tailSpan = 0.64;
            var tailT;
            var fade = 1;
            if (age <= travel) {
                tailT = Math.max(0, headT - tailSpan);
            } else {
                var after = (age - travel) / tailFade;
                tailT = Math.min(1,
                    (1 - tailSpan) + after * tailSpan);
                fade = Math.max(0, 1 - after);
            }
            if (headT - tailT < 0.004 || fade <= 0) {
                for (var hi = 0; hi < ribbonStrips.length;
                        hi++)
                    ribbonStrips[hi].visible = false;
                return;
            }
            for (var pi = 0; pi < ribbonPasses.length; pi++) {
                var pass = ribbonPasses[pi];
                var strip = ribbonStrips[pi];
                var verts = strip.vertices;
                for (var b = 0; b <= ribbonBands; b++) {
                    var q = b / ribbonBands;
                    var u = tailT + (headT - tailT) * q;
                    ribbonGridSample(u, _ribbonPt);
                    var w = pass.width * Math.pow(q, 0.62) *
                        (0.90 + 0.10 * Math.sin(q * Math.PI));
                    var o = b * 4;
                    verts[o] = _ribbonPt.x + _ribbonPt.nx * w;
                    verts[o + 1] = _ribbonPt.y +
                        _ribbonPt.ny * w;
                    verts[o + 2] = _ribbonPt.x - _ribbonPt.nx * w;
                    verts[o + 3] = _ribbonPt.y -
                        _ribbonPt.ny * w;
                }
                strip.alpha = fade;
                strip.visible = true;
                // dirty stays false after first upload: PIXI
                // 2.2.9 then bufferSubData's vertices only.
            }
        }
        add('mote', 0, travel + tailFade + 2, 0, 0.01,
            function(t, age) {
                drawRibbon(age);
                if (age >= travel + tailFade &&
                        ribbonHandle) {
                    ribbonHandle._cancel();
                }
                return {x:x, y:y, scale:0.01,
                    opacityScale:0};
            });
        // Pointy fireball head: layered whole flame textures with
        // the tip rotated onto the flight tangent, white-hot core
        // inside element flame inside a soft glow. Slightly
        // larger than ordinary Pixie dash cores.
        add('glow', 0, travel + 3, 225, 1.15, function(t) {
            var mt = Math.min(1, t * (travel + 3) / travel);
            var pos = missilePoint(mt);
            return {x:pos.x, y:pos.y,
                scale:0.78 + Math.sin(mt * Math.PI) * 0.46,
                opacityScale:mt >= 1 ?
                    Math.max(0, 1 - (t * (travel + 3) -
                        travel) / 3) : 1,
                tint:light};
        });
        function flameHead(image, sizeX, sizeY, peak, tint,
                forward) {
            add(image, 0, travel + 2, peak, 1, function(t) {
                var mt = Math.min(1,
                    t * (travel + 2) / travel);
                var pos = missilePoint(mt);
                var ang = missileAngle(mt);
                var flicker = 0.92 +
                    Math.sin(mt * 46 + forward) * 0.10;
                return {
                    x:pos.x + Math.cos(ang) * forward,
                    y:pos.y + Math.sin(ang) * forward,
                    scaleX:sizeX * flicker,
                    scaleY:sizeY *
                        (0.94 + Math.sin(mt * Math.PI) *
                            0.16),
                    rotation:ang + Math.PI / 2,
                    opacityScale:mt >= 1 ?
                        Math.max(0, 1 - (t * (travel + 2) -
                            travel) / 2) : 1,
                    tint:tint
                };
            });
        }
        flameHead('flame_a', 0.98, 1.08, 238, main, -4);
        flameHead('flame_b', 0.64, 0.80, 248, light, 2);
        flameHead('flame_a', 0.36, 0.52, 248, 0xf4f4f4, 7);
        // Impact burst and ring in the shot element color.
        add('glow', travel, 28, 245, 1.35, function(t) {
            return {x:tx, y:ty,
                scale:0.42 + 1.45 * t,
                tint:t < 0.28 ? 0xf4f4f4 : light};
        });
        add('ring_a', travel, 34, 220, 1.05, function(t) {
            var e = 1 - Math.pow(1 - t, 3);
            return {x:tx, y:ty + 7,
                scale:0.32 + 1.35 * e, tint:light};
        });
        add('ring_b', travel + 3, 30, 175, 0.9, function(t) {
            var e = 1 - Math.pow(1 - t, 3);
            return {x:tx, y:ty + 7,
                scale:0.25 + 1.15 * e, tint:main};
        });
        for (var j = 0; j < 18; j++) {
            (function(j) {
                var a = j / 18 * Math.PI * 2 +
                    (Math.random() - 0.5) * 0.3;
                var d = 42 + Math.random() * 52;
                var life = 30 + Math.round(
                    Math.random() * 20);
                add(['spark_a','star_b','mote_a','mote_b'][j % 4],
                    travel, life, 240,
                    0.38 + Math.random() * 0.20,
                    function(t) {
                        var e = 1 - Math.pow(1 - t, 3);
                        return {
                            x:tx + Math.cos(a) * d * e,
                            y:ty + Math.sin(a) * d * 0.72 * e -
                                16 * t,
                            scale:1 - t * 0.72,
                            rotation:a,
                            tint:j % 4 === 0 ? 0xf4f4f4 :
                                (j % 2 ? light : main)
                        };
                    });
            })(j);
        }
        if (opts.audio !== false && pc.playAudioCue) {
            var launchCue = element === 'fire' ?
                {spawn:'Fire2', volume:30, pitch:126} :
                element === 'water' ?
                {spawn:'Water1', volume:28, pitch:124} :
                {spawn:'Earth1', volume:28, pitch:118};
            launchCue.cooldown = 0;
            launchCue.maxConcurrent = 3;
            var soundedLaunch = false;
            var soundedImpact = false;
            add('mote', 0, travel + 2, 0, 0.01,
                function(t, age) {
                    if (!soundedLaunch && age >= 0) {
                        soundedLaunch = true;
                        pc.playAudioCue(launchCue,
                            {x:x, y:y, space:space},
                            'spawn');
                    }
                    if (!soundedImpact && age >= travel) {
                        soundedImpact = true;
                        pc.playAudioCue({
                            spawn:'Explosion1',
                            volume:30, pitch:124,
                            cooldown:0,
                            maxConcurrent:3
                        }, {x:tx, y:ty, space:space},
                        'spawn');
                    }
                    return {x:x, y:y, scale:0.01,
                        opacityScale:0};
                });
        }
        return {name:'pixie_prismatic_missile', tag:tag,
            particles:particles, duration:start + travel + 52,
            hitFrames:[start + travel], element:element,
            active:true};
    }

    function spawnPixiePrismaticBarrage(x, y, opts) {
        var pc = core(); if (!pc) return null;
        pixiePrismaticInstallKillGuard(pc);
        opts = opts || {};
        var space = opts.space || 'screen';
        var tag = opts.tag || ('particlepreset:' +
            'pixie_prismatic_barrage:' +
            (++_pixiePrismaticSeq));
        var particles = [];
        // Element order is resolved before the orbs spawn so
        // each minor orb can disappear exactly when its own
        // missile launches. Battle passes the shuffled order
        // through PixieBattle; manual calls may fix it with
        // opts.elements, otherwise it is shuffled here.
        var elements = Array.isArray(opts.elements) ?
            opts.elements.slice(0, 3) :
            ['fire', 'water', 'earth'];
        while (elements.length < 3) {
            elements.push(['fire', 'water', 'earth']
                [elements.length]);
        }
        if (!Array.isArray(opts.elements)) {
            for (var si = elements.length - 1; si > 0; si--) {
                var swap = Math.floor(Math.random() *
                    (si + 1));
                var held = elements[si];
                elements[si] = elements[swap];
                elements[swap] = held;
            }
        }
        // Charge-dot triangle, relative to the preset origin
        // (Pixie center): water top, earth lower left, fire
        // lower right. BattleEngine launches each battle
        // missile from the same offset for its element.
        var orbPos = {
            water:{x:0, y:-38},
            earth:{x:-36, y:0},
            fire:{x:36, y:0}
        };
        var orbColors = {
            fire:[0xb13e53, 0xef7d57, 0xffcd75],
            water:[0x3b5dc9, 0x41a6f6, 0x73eff7],
            earth:[0x257179, 0x38b764, 0xa7f070]
        };
        var prismaticLight = [0xffcd75, 0x73eff7, 0xa7f070];
        function add(image, start, life, peak, size, move) {
            if (pc.loadBitmap) {
                var bmp = pc.loadBitmap(image);
                if (bmp && bmp.isError && bmp.isError()) {
                    image = 'mote';
                }
            }
            var particle = pc.spawn({
                image:image, x:x, y:y, life:start + life, dormantUntil:start,
                layer:'overlay', space:space, blend:'add',
                tag:tag, priority:'high', fieldResponse:0,
                scaleStart:size, scaleEnd:size,
                opacityStart:0, opacityEnd:0,
                colorStart:0xf4f4f4, colorEnd:0xf4f4f4,
                onUpdate:function(pp) {
                    var age = pp.age - start;
                    if (age < 0) { pp.opacity = 0; return; }
                    var t = Math.min(1, age / life);
                    var pos = move(t, age);
                    pp.x = pos.x; pp.y = pos.y;
                    pp.opacity = Math.round(peak *
                        Math.min(1, age / 3) *
                        (pos.opacityScale != null ?
                            pos.opacityScale :
                            Math.pow(1 - t, 1.15)));
                    pp.scaleX = size * (pos.scaleX != null ?
                        pos.scaleX : (pos.scale || 1));
                    pp.scaleY = size * (pos.scaleY != null ?
                        pos.scaleY : (pos.scale || 1));
                    pp.startScaleX = pp.endScaleX = pp.scaleX;
                    pp.startScaleY = pp.endScaleY = pp.scaleY;
                    if (pos.rotation != null) {
                        pp.rotation = pos.rotation;
                    }
                    pp.tint = pos.tint != null ?
                        pos.tint : 0xf4f4f4;
                }
            });
            if (particle) particles.push(particle);
            return particle;
        }
        function smoother(t) {
            t = Math.max(0, Math.min(1, t));
            return t * t * (3 - 2 * t);
        }
        // Major white orb: forms as Pixie collapses (0-12f),
        // pulses at the triangle centroid, then breaks apart
        // and disappears while the minor orbs separate
        // (12-24f). First missile launches at 24f.
        var majorX = x, majorY = y - 13;
        function majorEnvelope(age) {
            if (age < 12) return smoother(age / 12);
            if (age < 24) {
                return 1 - smoother((age - 12) / 12);
            }
            return 0;
        }
        add('glow', 0, 28, 185, 2.05, function(t, age) {
            var env = majorEnvelope(age);
            var split = smoother((age - 12) / 12);
            return {x:majorX, y:majorY,
                scale:(0.72 + env * 0.38 +
                    Math.sin(age * 0.30) * 0.05) *
                    (1 - split * 0.45),
                opacityScale:env,
                tint:0xf4f4f4};
        });
        add('glow', 0, 28, 230, 1.30, function(t, age) {
            var env = majorEnvelope(age);
            var split = smoother((age - 12) / 12);
            return {x:majorX, y:majorY,
                scale:(0.70 + env * 0.42 +
                    Math.sin(age * 0.37 + 0.8) * 0.06) *
                    (1 - split * 0.55),
                opacityScale:env,
                tint:0xffcd75};
        });
        add('mote', 0, 28, 255, 0.95, function(t, age) {
            var env = majorEnvelope(age);
            var split = smoother((age - 12) / 12);
            return {x:majorX, y:majorY,
                scale:(0.55 + env * 0.55 +
                    Math.sin(age * 0.43) * 0.05) *
                    (1 - split * 0.70),
                opacityScale:env,
                tint:0xf4f4f4};
        });
        // Split sparks shed as the major orb breaks apart.
        for (var k = 0; k < 12; k++) {
            (function(k) {
                var angle = k / 12 * Math.PI * 2 +
                    (Math.random() - 0.5) * 0.3;
                var dist = 34 + Math.random() * 26;
                add(['mote_a','star_b','mote'][k % 3],
                    12 + (k % 3), 26, 205, 0.34,
                    function(t) {
                        var e = 1 - Math.pow(1 - t, 3);
                        return {
                            x:majorX + Math.cos(angle) *
                                dist * e,
                            y:majorY + Math.sin(angle) *
                                dist * 0.78 * e - 8 * t,
                            scale:0.85 + t * 0.30,
                            rotation:angle + t * 1.5,
                            tint:k % 4 === 0 ? 0xf4f4f4 :
                                prismaticLight[k % 3]
                        };
                    });
            })(k);
        }
        add('ring_a', 12, 24, 165, 0.95, function(t) {
            var e = 1 - Math.pow(1 - t, 3);
            return {x:majorX, y:majorY + 6,
                scale:0.30 + e * 1.05,
                tint:0xf4f4f4};
        });
        // Minor orbs: separate from the major orb into the
        // triangle (12-24f), pulse in place, then shrink and
        // vanish over 4f as their missile spawns from their
        // exact position. Position never bobs, so the launch
        // origin and orb center always coincide.
        ['fire', 'water', 'earth'].forEach(function(element) {
            var pos = orbPos[element];
            var colors = orbColors[element];
            var launch = 24 + elements.indexOf(element) * 18;
            function orbState(age) {
                var sep = smoother((age - 12) / 12);
                var vanish = age < launch ? 1 :
                    Math.max(0, 1 - (age - launch) / 4);
                return {
                    x:majorX + (x + pos.x - majorX) * sep,
                    y:majorY + (y + pos.y - majorY) * sep,
                    sep:sep, vanish:vanish
                };
            }
            add('glow', 10, launch - 6, 205, 1.18,
                function(t, age) {
                    var frame = 10 + age;
                    var st = orbState(frame);
                    var pulse = 0.86 +
                        Math.sin(frame * 0.32 +
                            pos.x * 0.05) * 0.10;
                    return {x:st.x, y:st.y,
                        scale:pulse *
                            (0.35 + st.sep * 0.65) *
                            (0.45 + st.vanish * 0.55),
                        opacityScale:st.sep * st.vanish,
                        tint:colors[1]};
                });
            add('mote', 10, launch - 6, 255, 0.66,
                function(t, age) {
                    var frame = 10 + age;
                    var st = orbState(frame);
                    var pulse = 0.90 +
                        Math.sin(frame * 0.38 +
                            pos.y * 0.05) * 0.08;
                    return {x:st.x, y:st.y,
                        scale:pulse *
                            (0.35 + st.sep * 0.65) *
                            (0.35 + st.vanish * 0.65),
                        opacityScale:st.sep * st.vanish,
                        tint:colors[0]};
                });
            add('mote', 10, launch - 6, 240, 0.34,
                function(t, age) {
                    var frame = 10 + age;
                    var st = orbState(frame);
                    return {x:st.x, y:st.y,
                        scale:(0.40 + st.sep * 0.60) *
                            st.vanish,
                        opacityScale:st.sep * st.vanish,
                        tint:0xf4f4f4};
                });
            // Launch flash where the orb becomes the missile.
            add('ring_a', launch, 18, 175, 0.62,
                function(t) {
                    var e = 1 - Math.pow(1 - t, 3);
                    return {x:x + pos.x, y:y + pos.y + 4,
                        scale:0.25 + e * 0.85,
                        tint:colors[2]};
                });
        });
        // Reform motes converge after the last missile hit
        // (78f), as before: reform 84-114f, settle by 126f.
        for (var r = 0; r < 12; r++) {
            (function(r) {
                var angle = r / 12 * Math.PI * 2;
                add(['mote','mote_a','star_b'][r % 3],
                    84 + (r % 4), 34, 215, 0.40,
                    function(t) {
                        var e = t * t * (3 - 2 * t);
                        var radius = 54 * (1 - e);
                        return {
                            x:x + Math.cos(angle - t * 1.7) *
                                radius,
                            y:y - 12 + Math.sin(angle -
                                t * 1.7) * radius * 0.72 -
                                Math.sin(t * Math.PI) * 7,
                            scale:0.75 + t * 0.55,
                            tint:r % 3 === 0 ? 0xf4f4f4 :
                                prismaticLight[r % 3]
                        };
                    });
            })(r);
        }
        add('ring_a', 94, 32, 165, 0.92, function(t) {
            return {x:x, y:y + 10,
                scale:1.25 - t * 0.62,
                tint:0xf4f4f4};
        });
        var handles = [];
        if (!opts.orbOnly) {
            var points = [];
            if (Array.isArray(opts.targets)) {
                for (var pi = 0; pi < opts.targets.length;
                        pi++) {
                    var op = opts.targets[pi] || {};
                    points.push({
                        x:Number(op.x != null ? op.x : x),
                        y:Number(op.y != null ? op.y : y)
                    });
                }
            }
            if (!points.length) {
                points.push({
                    x:Number(opts.targetX != null ?
                        opts.targetX : x),
                    y:Number(opts.targetY != null ?
                        opts.targetY : y)
                });
            }
            for (var shot = 0; shot < 3; shot++) {
                var point = points[Math.min(shot,
                    points.length - 1)];
                var origin = orbPos[elements[shot]];
                handles.push(spawnPixiePrismaticMissile(
                    x + origin.x, y + origin.y, {
                    space:space,
                    element:elements[shot],
                    targetX:point.x,
                    targetY:point.y,
                    startFrame:24 + shot * 18,
                    travelFrames:18,
                    audio:opts.audio,
                    tag:tag + ':shot' + shot
                }));
            }
        }
        if (opts.audio !== false && pc.playAudioCue) {
            pc.playAudioCue({spawn:'Magic1', volume:32,
                pitch:118, cooldown:0, maxConcurrent:2},
                {x:x, y:y, space:space}, 'spawn');
        }
        var allParticles = particles.slice();
        for (var hi = 0; hi < handles.length; hi++) {
            if (handles[hi] && handles[hi].particles) {
                allParticles = allParticles.concat(
                    handles[hi].particles);
            }
        }
        return {name:'pixie_prismatic_barrage', tag:tag,
            particles:allParticles, duration:126,
            hitFrames:[42, 60, 78], elements:elements.slice(),
            active:true};
    }

    var _pixieFireworkSeq = 0;
    // Pixie victory fireworks: explicit sequenced bursts with
    // guaranteed-visible glow/mote cores. The generic emitter
    // burst depended on spark/star textures that do not travel
    // with git pushes, so native copies released nothing.
    function spawnPixieFireworks(x, y, opts) {
        var pc = core(); if (!pc) return null;
        opts = opts || {};
        var space = opts.space || 'screen';
        var tag = opts.tag || ('particlepreset:pixie_fireworks:' +
            (++_pixieFireworkSeq));
        var main = opts.colorStart != null ? opts.colorStart :
            0xffcd75;
        var palette = [main, 0xffcd75, 0xef7d57, 0x73eff7,
            0xa7f070, 0xf4f4f4];
        var particles = [];
        function add(image, bx, by, start, life, peak, size, move) {
            if (pc.loadBitmap) {
                var bmp = pc.loadBitmap(image);
                if (bmp && bmp.isError && bmp.isError()) {
                    image = 'mote';
                }
            }
            var particle = pc.spawn({
                image:image, x:bx, y:by, life:start + life, dormantUntil:start,
                layer:'overlay', space:space, blend:'add', tag:tag,
                priority:'high', fieldResponse:0,
                scaleStart:size, scaleEnd:size,
                opacityStart:0, opacityEnd:0,
                colorStart:main, colorEnd:main,
                onUpdate:function(pp) {
                    var age = pp.age - start;
                    if (age < 0) { pp.opacity = 0; return; }
                    var tt = Math.min(1, age / life);
                    var pos = move(tt, age);
                    pp.x = pos.x; pp.y = pos.y;
                    pp.opacity = Math.round(peak *
                        Math.min(1, age / 3) *
                        Math.pow(1 - tt, 1.2));
                    var sc = size * (pos.scale || 1);
                    pp.scaleX = sc; pp.scaleY = sc;
                    if (pos.rotation != null) {
                        pp.rotation = pos.rotation;
                    }
                    pp.tint = pos.tint != null ? pos.tint : main;
                }
            });
            if (particle) particles.push(particle);
            return particle;
        }
        var bursts = [
            {start:0, dx:0, dy:0, count:30, speed:92},
            {start:15, dx:64, dy:-42, count:24, speed:76},
            {start:30, dx:-52, dy:-64, count:24, speed:70}
        ];
        for (var b = 0; b < bursts.length; b++) {
            (function(burst, burstIndex) {
                var bx = x + burst.dx, by = y + burst.dy;
                add('glow', bx, by, burst.start, 26, 245, 1.25,
                    function(tt) {
                        return {x:bx, y:by,
                            scale:0.4 + 1.5 * tt,
                            tint:burstIndex === 0 ? main :
                                palette[burstIndex + 2]};
                    });
                add('mote', bx, by, burst.start, 30, 255, 0.85,
                    function(tt) {
                        return {x:bx, y:by,
                            scale:0.8 + 0.7 * tt,
                            tint:0xf4f4f4};
                    });
                for (var i = 0; i < burst.count; i++) {
                    (function(i) {
                        var angle = i / burst.count *
                            Math.PI * 2 +
                            (Math.random() - 0.5) * 0.22;
                        var dist = burst.speed *
                            (0.55 + Math.random() * 0.65);
                        var life = 42 +
                            Math.round(Math.random() * 24);
                        var tint = palette[(i + burstIndex) %
                            palette.length];
                        add(['spark_a','spark_b','spark_c',
                            'star_b','mote_a','mote'][i % 6],
                            bx, by, burst.start, life, 245,
                            0.34 + Math.random() * 0.20,
                            function(tt) {
                                var e = 1 -
                                    Math.pow(1 - tt, 2.2);
                                return {
                                    x:bx + Math.cos(angle) *
                                        dist * e,
                                    y:by + Math.sin(angle) *
                                        dist * 0.82 * e +
                                        34 * tt * tt,
                                    scale:1 - tt * 0.72,
                                    rotation:angle * 180 /
                                        Math.PI,
                                    tint:tint
                                };
                            });
                    })(i);
                }
            })(bursts[b], b);
        }
        if (opts.audio !== false && pc.playAudioCue) {
            pc.playAudioCue(opts.audio || {spawn:'Explosion1',
                volume:34, pitch:122, cooldown:0,
                maxConcurrent:3}, {x:x, y:y, space:space},
                'spawn');
        }
        return {name:'pixie_fireworks', tag:tag,
            particles:particles, duration:96, active:true};
    }


    var _pixieMapSeq = 0;
    // Pixie map sequences. PixieMap owns the sprite choreography
    // on the same clocks; this preset supplies the particle
    // layer. x/y = follower body center, opts.actorX/actorY =
    // actor sprite center, opts.homeX/homeY = follower home
    // body center, all in opts.space pixels (world on maps).
    // hide 150f: backtrack 0-28, slingshot 28-48 into actor
    // center, mote explosion/scatter 48-84, gather 72-114 into
    // a pulsating orb at the actor, orb fades 114-150.
    // show 240f: orb fades in/pulses 0-84 at actor center,
    // motes spiral out with noise 20-84, burst at 72, Pixie
    // rides a slightly larger spiral around the actor 72-240,
    // settling home over its final frames. loop 270f: approach 0-36, three circles
    // over the actor head 36-216 showering stars, settle
    // 216-270.
    function spawnPixieMapSequence(kind, x, y, opts) {
        var pc = core(); if (!pc) return null;
        opts = opts || {};
        var element = opts.element === 'earth' ? 'earth' :
            opts.element === 'fire' ? 'fire' : 'water';
        var main = element === 'fire' ? 0xef7d57 :
            element === 'earth' ? 0x38b764 : 0x41a6f6;
        var light = element === 'fire' ? 0xffcd75 :
            element === 'earth' ? 0xa7f070 : 0x73eff7;
        var dark = element === 'fire' ? 0xb13e53 :
            element === 'earth' ? 0x257179 : 0x3b5dc9;
        var presetName = 'pixie_' + kind;
        var ax = Number(opts.actorX != null ? opts.actorX : x);
        var ay = Number(opts.actorY != null ? opts.actorY : y);
        var hx = Number(opts.homeX != null ? opts.homeX : x);
        var hy = Number(opts.homeY != null ? opts.homeY : y);
        var space = opts.space || 'world';
        var tag = opts.tag || ('particlepreset:' + presetName +
            ':' + (++_pixieMapSeq));
        var particles = [];
        function add(image, start, life, peak, size, move) {
            if (pc.loadBitmap) {
                var bmp = pc.loadBitmap(image);
                if (bmp && bmp.isError && bmp.isError()) {
                    image = 'mote';
                }
            }
            var p = pc.spawn({
                image:image, x:x, y:y, life:start + life, dormantUntil:start,
                layer:'overlay', space:space, blend:'add', tag:tag,
                priority:'high', fieldResponse:0,
                scaleStart:size, scaleEnd:size,
                opacityStart:0, opacityEnd:0,
                colorStart:main, colorEnd:dark,
                onUpdate:function(pp) {
                    var age = pp.age - start;
                    if (age < 0) { pp.opacity = 0; return; }
                    var t = Math.min(1, age / life);
                    var pos = move(t, age);
                    pp.x = pos.x; pp.y = pos.y;
                    var fadeIn = Math.min(1, age / 4);
                    var fadeOut = Math.pow(1 - t, 1.25);
                    var envelope = pos.opacityScale != null ?
                        pos.opacityScale : fadeIn * fadeOut;
                    pp.opacity = Math.round(peak * envelope);
                    var sc = size * (pos.scale || 1);
                    pp.scaleX = sc; pp.scaleY = sc;
                    if (pos.rotation != null) {
                        pp.rotation = pos.rotation;
                    }
                    pp.tint = pos.tint != null ? pos.tint : main;
                }
            });
            if (p) particles.push(p);
            return p;
        }
        function smooth(t) { return t * t * (3 - 2 * t); }
        var i;
        var duration = kind === 'hide' ? 150 :
            kind === 'show' ? 240 : 270;
        if (kind === 'hide') {
            var awayX = x - ax, awayY = y - ay;
            var awayLen = Math.sqrt(awayX * awayX +
                awayY * awayY) || 1;
            var backX = x + awayX / awayLen * 54;
            var backY = y + awayY / awayLen * 40 - 10;
            // Anticipation motes ride the backtrack.
            for (i = 0; i < 10; i++) {
                (function(i) {
                    var a = i / 10 * Math.PI * 2;
                    add(['mote','mote_a','mote_b'][i % 3],
                        i, 34, 155, 0.30 + Math.random() * 0.12,
                        function(t) {
                            var e = 1 - Math.pow(1 - t, 3);
                            return {x:x + (backX - x) * e +
                                    Math.cos(a + t * 2.4) *
                                    (16 - t * 6),
                                y:y + (backY - y) * e +
                                    Math.sin(a + t * 2.4) *
                                    (11 - t * 4),
                                scale:0.8 + t * 0.45,
                                tint:i % 3 === 0 ? 0xf4f4f4 : light};
                        });
                })(i);
            }
            // Slingshot trail, back point into actor center.
            for (i = 0; i < 14; i++) {
                (function(i) {
                    var at = i / 13;
                    var jitter = (Math.random() - 0.5) * 10;
                    add(['mote','star_b','mote_a'][i % 3],
                        28 + Math.round(at * 17), 24, 210,
                        0.34 + Math.random() * 0.16, function(t) {
                            var e = Math.pow(at, 0.72);
                            return {x:backX + (ax - backX) * e +
                                    jitter * (1 - t),
                                y:backY + (ay - backY) * e -
                                    Math.sin(at * Math.PI) * 18 -
                                    8 * t,
                                scale:1 - t * 0.65,
                                tint:i % 4 === 0 ? 0xf4f4f4 : light};
                        });
                })(i);
            }
            // Small explosion at actor center, motes scatter.
            add('glow', 48, 34, 240, 1.05, function(t) {
                return {x:ax, y:ay, scale:0.4 + 1.3 * t,
                    tint:t < 0.3 ? 0xf4f4f4 : light};
            });
            add('ring_a', 48, 40, 185, 0.8, function(t) {
                var e = 1 - Math.pow(1 - t, 3);
                return {x:ax, y:ay + 6,
                    scale:0.3 + 1.2 * e, tint:light};
            });
            for (i = 0; i < 20; i++) {
                (function(i) {
                    var a = i / 20 * Math.PI * 2 +
                        (Math.random() - 0.5) * 0.4;
                    var d = 30 + Math.random() * 38;
                    add(['spark_a','mote_a','star_b','mote'][i % 4],
                        48, 38 + Math.round(Math.random() * 14),
                        230, 0.32 + Math.random() * 0.16,
                        function(t) {
                            var e = 1 - Math.pow(1 - t, 3);
                            return {x:ax + Math.cos(a) * d * e,
                                y:ay + Math.sin(a) * d * 0.72 * e -
                                    10 * t,
                                scale:1 - t * 0.7,
                                rotation:a * 180 / Math.PI,
                                tint:i % 4 === 0 ? 0xf4f4f4 :
                                    (i % 2 ? light : main)};
                        });
                })(i);
            }
            // Scattered motes gather back into the actor.
            for (i = 0; i < 18; i++) {
                (function(i) {
                    var a = i / 18 * Math.PI * 2 +
                        Math.random() * 0.5;
                    var r = 44 + Math.random() * 30;
                    add(['mote','mote_a','mote_b'][i % 3],
                        72 + (i % 5), 44, 215,
                        0.32 + Math.random() * 0.14, function(t) {
                            var e = smooth(t);
                            return {x:ax + Math.cos(a - t * 2.6) *
                                    r * (1 - e),
                                y:ay + Math.sin(a - t * 2.6) *
                                    r * 0.68 * (1 - e) -
                                    Math.sin(t * Math.PI) * 8,
                                scale:0.75 + t * 0.6,
                                tint:i % 3 === 0 ? 0xf4f4f4 : light};
                        });
                })(i);
            }
            // Pulsating orb at actor center, delayed fade out.
            add('glow', 78, 72, 235, 0.72, function(t, age) {
                var pulse = 0.82 + Math.sin(age * 0.32) * 0.18;
                var fade = t < 0.5 ? Math.min(1, age / 12) :
                    Math.pow(1 - (t - 0.5) * 2, 1.3);
                return {x:ax, y:ay, scale:pulse,
                    opacityScale:fade, tint:light};
            });
            add('mote', 78, 72, 255, 0.62, function(t, age) {
                var pulse = 0.85 + Math.sin(age * 0.32 + 0.7) * 0.22;
                var fade = t < 0.5 ? Math.min(1, age / 12) :
                    Math.pow(1 - (t - 0.5) * 2, 1.3);
                return {x:ax, y:ay, scale:pulse,
                    opacityScale:fade, tint:0xf4f4f4};
            });
        } else if (kind === 'show') {
            // Pulsating orb fades in at actor center.
            add('glow', 0, 84, 235, 0.72, function(t, age) {
                var pulse = 0.82 + Math.sin(age * 0.32) * 0.18;
                var fade = Math.min(1, age / 24) *
                    (t > 0.78 ? Math.pow(1 - (t - 0.78) / 0.22, 1.2) : 1);
                return {x:ax, y:ay, scale:pulse * (0.55 + t * 0.6),
                    opacityScale:fade, tint:light};
            });
            add('mote', 0, 84, 255, 0.62, function(t, age) {
                var pulse = 0.85 + Math.sin(age * 0.32 + 0.7) * 0.22;
                var fade = Math.min(1, age / 24) *
                    (t > 0.78 ? Math.pow(1 - (t - 0.78) / 0.22, 1.2) : 1);
                return {x:ax, y:ay, scale:pulse,
                    opacityScale:fade, tint:0xf4f4f4};
            });
            // Motes sent out in a noisy circle.
            for (i = 0; i < 24; i++) {
                (function(i) {
                    var a = i / 24 * Math.PI * 2;
                    var noise = (Math.random() - 0.5) * 0.9;
                    var r = 52 + Math.random() * 34;
                    add(['mote','mote_a','star_b'][i % 3],
                        20 + (i % 8), 64, 215,
                        0.32 + Math.random() * 0.14, function(t) {
                            var e = 1 - Math.pow(1 - t, 2.4);
                            var ang = a + noise * t +
                                Math.sin(t * 5 + i) * 0.16;
                            return {x:ax + Math.cos(ang) * r * e,
                                y:ay + Math.sin(ang) * r * 0.68 * e -
                                    12 * t,
                                scale:0.7 + t * 0.55,
                                tint:i % 3 === 0 ? 0xf4f4f4 : light};
                        });
                })(i);
            }
            // Burst as Pixie appears.
            add('glow', 72, 38, 245, 1.1, function(t) {
                return {x:ax, y:ay, scale:0.4 + 1.35 * t,
                    tint:t < 0.3 ? 0xf4f4f4 : light};
            });
            add('ring_a', 72, 46, 190, 0.85, function(t) {
                var e = 1 - Math.pow(1 - t, 3);
                return {x:ax, y:ay + 6,
                    scale:0.3 + 1.25 * e, tint:light};
            });
            for (i = 0; i < 18; i++) {
                (function(i) {
                    var a = i / 18 * Math.PI * 2 +
                        (Math.random() - 0.5) * 0.35;
                    var d = 34 + Math.random() * 42;
                    add(['spark_a','star_b','mote_a','mote'][i % 4],
                        72, 44 + Math.round(Math.random() * 14),
                        230, 0.32 + Math.random() * 0.16,
                        function(t) {
                            var e = 1 - Math.pow(1 - t, 3);
                            return {x:ax + Math.cos(a) * d * e,
                                y:ay + Math.sin(a) * d * 0.72 * e -
                                    14 * t,
                                scale:1 - t * 0.7,
                                rotation:a * 180 / Math.PI,
                                tint:i % 4 === 0 ? 0xf4f4f4 :
                                    (i % 2 ? light : main)};
                        });
                })(i);
            }
            // Trail along the slightly larger spiral and settle
            // home. This mirrors PixieMap._sequencePoint exactly:
            // radius grows from the actor to 122x68, holds, then
            // eases inward while the final segment blends home.
            var homeAngle = Math.atan2((hy - ay) / 68,
                (hx - ax) / 122);
            function showPoint(t) {
                t = Math.max(0, Math.min(1, t));
                var ang = homeAngle - Math.PI * 2.5 *
                    (1 - smooth(t));
                var radius = t < 0.38 ? smooth(t / 0.38) :
                    1 - smooth((t - 0.38) / 0.62) * 0.18;
                var sx = ax + Math.cos(ang) * 122 * radius;
                var sy = ay + Math.sin(ang) * 68 * radius;
                if (t < 0.78) return {x:sx, y:sy};
                var homeEase = smooth((t - 0.78) / 0.22);
                return {x:sx + (hx - sx) * homeEase,
                    y:sy + (hy - sy) * homeEase};
            }
            for (i = 0; i < 32; i++) {
                (function(i) {
                    var at = i / 31;
                    var jitter = (Math.random() - 0.5) * 10;
                    add(['mote','mote_a','star_b'][i % 3],
                        74 + Math.round(at * 150), 30, 205,
                        0.34 + Math.random() * 0.16, function(t) {
                            var pos = showPoint(at);
                            return {x:pos.x + jitter * (1 - t),
                                y:pos.y + jitter * 0.6 * (1 - t) -
                                    7 * t,
                                scale:1 - t * 0.65,
                                tint:i % 4 === 0 ? 0xf4f4f4 : light};
                        });
                })(i);
            }
        } else { // loop
            var headX = ax, headY = ay - 30;
            var loopStart = Math.atan2((y - headY) / 24,
                (x - headX) / 52);
            function loopPoint(frame) {
                if (frame < 36) {
                    var e1 = smooth(frame / 36);
                    return {x:x + (headX + Math.cos(loopStart) * 52 - x) * e1,
                        y:y + (headY + Math.sin(loopStart) * 24 - y) * e1};
                }
                if (frame < 216) {
                    var ang = loopStart +
                        (frame - 36) / 180 * Math.PI * 6;
                    return {x:headX + Math.cos(ang) * 52,
                        y:headY + Math.sin(ang) * 24};
                }
                var e3 = smooth(Math.min(1, (frame - 216) / 54));
                var ex = headX + Math.cos(loopStart) * 52;
                var ey = headY + Math.sin(loopStart) * 24;
                return {x:ex + (hx - ex) * e3,
                    y:ey + (hy - ey) * e3 -
                        Math.sin(e3 * Math.PI) * 12};
            }
            // Trail through approach, circles, and settle.
            for (i = 0; i < 30; i++) {
                (function(i) {
                    var atFrame = 4 + i * 8.6;
                    var jitter = (Math.random() - 0.5) * 8;
                    add(['mote','mote_a','star_b'][i % 3],
                        Math.round(atFrame), 26, 200,
                        0.34 + Math.random() * 0.14, function(t) {
                            var pos = loopPoint(atFrame);
                            return {x:pos.x + jitter * (1 - t),
                                y:pos.y + jitter * 0.6 * (1 - t) -
                                    6 * t,
                                scale:1 - t * 0.65,
                                tint:i % 4 === 0 ? 0xf4f4f4 : light};
                        });
                })(i);
            }
            // Star shower onto the actor during the circles.
            for (i = 0; i < 42; i++) {
                (function(i) {
                    var atFrame = 40 + i * 4.1;
                    var from = loopPoint(atFrame);
                    var sway = (Math.random() - 0.5) * 22;
                    var fall = 34 + Math.random() * 30;
                    add(['star_a','star_b','cross_sparkle','mote'][i % 4],
                        Math.round(atFrame),
                        40 + Math.round(Math.random() * 16),
                        235, 0.34 + Math.random() * 0.18,
                        function(t) {
                            return {x:from.x +
                                    (ax - from.x) * t * 0.55 +
                                    Math.sin(t * 6 + i) * 5 + sway * t,
                                y:from.y + fall * t * t,
                                scale:0.75 + Math.sin(t * Math.PI) * 0.5,
                                rotation:t * 160 + i * 23,
                                tint:i % 3 === 0 ? 0xffcd75 :
                                    (i % 3 === 1 ? 0xf4f4f4 : light)};
                        });
                })(i);
            }
            add('glow', 36, 40, 150, 0.9, function(t) {
                return {x:headX, y:headY,
                    scale:0.55 + t * 0.9, tint:light};
            });
        }
        if (opts.audio !== false && pc.playAudioCue) {
            pc.playAudioCue(kind === 'hide' ?
                {spawn:'Wind1', volume:30, pitch:118,
                    cooldown:0, maxConcurrent:2} :
                {spawn:'Heal2', volume:32,
                    pitch:kind === 'loop' ? 136 : 124,
                    cooldown:0, maxConcurrent:2},
                {x:x, y:y, space:space}, 'spawn');
        }
        return {name:presetName, tag:tag,
            particles:particles, duration:duration,
            element:element, active:true};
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
            return spawnBeamSequence(x == null ? 0 : x, y == null ? 0 : y, opts || {});
        }
        if (key === 'continuous_laser') {
            return spawnContinuousLaser(x == null ? 0 : x, y == null ? 0 : y, opts || {});
        }
        if (key === 'mana_refill') {
            return spawnManaRefill(Number(x || 0), Number(y || 0), opts || {});
        }
        if (key === 'teleport_out' || key === 'teleport_in') {
            return spawnTeleportPhase(Number(x || 0), Number(y || 0),
                opts || {}, key === 'teleport_out' ? 'out' : 'in');
        }
        if (key === 'teleport') {
            return spawnTeleport(Number(x || 0), Number(y || 0), opts || {});
        }
        if (key === 'helix_rise') {
            return spawnHelixRise(x == null ? 0 : x, y == null ? 0 : y, opts || {});
        }
        if (key === 'tri_slash') {
            return spawnTriSlash(x == null ? 0 : x, y == null ? 0 : y, opts || {});
        }
        if (key === 'holy_wings') {
            return spawnHolyWings(x == null ? 0 : x, y == null ? 0 : y, opts || {});
        }
        if (key === 'impact_spark' || key === 'heal_motes' ||
                key === 'poison_motes' || key === 'drain_health' ||
                key === 'guard_spark' ||
                key === 'death_residue') {
            return spawnSecondaryFx(key, Number(x || 0),
                Number(y || 0), opts || {});
        }
        if (key === 'pixie_fireworks') {
            return spawnPixieFireworks(Number(x || 0),
                Number(y || 0), opts || {});
        }
        if (key === 'pixie_prismatic_barrage') {
            return spawnPixiePrismaticBarrage(
                Number(x || 0), Number(y || 0), opts || {});
        }
        if (key === 'pixie_prismatic_missile') {
            return spawnPixiePrismaticMissile(
                Number(x || 0), Number(y || 0), opts || {});
        }
        if (key === 'pixie_beneficial_dash' ||
                key === 'pixie_fire_dash' ||
                key === 'pixie_chain_heal' ||
                key === 'pixie_revive') {
            return spawnPixieDash(Number(x || 0),
                Number(y || 0), opts || {},
                key === 'pixie_fire_dash',
                key === 'pixie_chain_heal',
                key === 'pixie_revive');
        }
        if (key === 'pixie_hide' || key === 'pixie_show' ||
                key === 'pixie_loop') {
            return spawnPixieMapSequence(key.slice(6),
                Number(x || 0), Number(y || 0), opts || {});
        }
        if (key === 'magical_cast') {
            return spawnMagicalCast(Number(x || 0), Number(y || 0),
                merge({tag:'particlepreset:magical_cast'}, opts || {}));
        }
        var cfg = merge({x:Number(x || 0), y:Number(y || 0), tag:'particlepreset:' + key}, opts || {});
        if (key === 'snow' && cfg.screenAnchor !== false) {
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
        Object.defineProperty(handle, 'active', {enumerable:true,
            get:function() { return !!emitter.active; }});
        _handles.push(handle);
        return handle;
    }
    function stop(handleOrTag) {
        var pc = core(); if (!pc) return false;
        var stopped = false;
        // Teleport instances: exact handle or unique tag stops one
        // (restoring its sprite); preset name stops every live one.
        // N61: snapshot every sequenced registry before iterating;
        // stop() force-kills by tag and the kill guards cancel
        // shared-tag siblings, splicing the live arrays.
        var teleportSnapshot = _teleportHandles.slice();
        for (var ti = teleportSnapshot.length - 1; ti >= 0; ti--) {
            var th = teleportSnapshot[ti];
            if (th === handleOrTag || th.tag === handleOrTag ||
                    th.name === handleOrTag) {
                if (th.stop()) stopped = true;
            }
        }
        if (stopped) return true;
        // Helix instances: exact handle, unique tag, or preset name.
        var helixSnapshot = _helixHandles.slice();
        for (var hi = helixSnapshot.length - 1; hi >= 0; hi--) {
            var hh = helixSnapshot[hi];
            if (hh === handleOrTag || hh.tag === handleOrTag ||
                    (handleOrTag != null && hh.userTag === handleOrTag) ||
                    hh.name === handleOrTag) {
                if (hh.stop()) stopped = true;
            }
        }
        if (stopped) return true;
        // Tri-slash instances: exact handle, unique tag, or name.
        var triSnapshot = _triHandles.slice();
        for (var qi = triSnapshot.length - 1; qi >= 0; qi--) {
            var qh = triSnapshot[qi];
            if (qh === handleOrTag || qh.tag === handleOrTag ||
                    (handleOrTag != null && qh.userTag === handleOrTag) ||
                    qh.name === handleOrTag) {
                if (qh.stop()) stopped = true;
            }
        }
        if (stopped) return true;
        // Holy-wings instances: exact handle, unique tag, or name.
        var holySnapshot = _holyHandles.slice();
        for (var hi2 = holySnapshot.length - 1; hi2 >= 0; hi2--) {
            var hh2 = holySnapshot[hi2];
            if (hh2 === handleOrTag || hh2.tag === handleOrTag ||
                    (handleOrTag != null && hh2.userTag === handleOrTag) ||
                    hh2.name === handleOrTag) {
                if (hh2.stop()) stopped = true;
            }
        }
        if (stopped) return true;
        // Laser instances: exact handle or unique tag stops one;
        // the preset name stops every live instance of that preset.
        var laserSnapshot = _laserHandles.slice();
        for (var li = laserSnapshot.length - 1; li >= 0; li--) {
            var lh = laserSnapshot[li];
            if (lh === handleOrTag || lh.tag === handleOrTag ||
                    lh.name === handleOrTag) {
                if (!lh.stop()) pc.killByTag(lh.tag, true);
                _laserHandles.splice(li, 1);
                stopped = true;
            }
        }
        for (var i = _handles.length - 1; i >= 0; i--) {
            var h = _handles[i];
            if (h === handleOrTag || h.tag === handleOrTag || h.name === handleOrTag) {
                for (var e = 0; e < h.emitters.length; e++) {
                    var em = h.emitters[e];
                    if (em && typeof em.stop === 'function') em.stop();
                    else pc.stopEmitter(em, true);
                }
                pc.killByTag(h.tag, true);
                _handles.splice(i, 1);
                stopped = true;
            }
        }
        if (!stopped && typeof handleOrTag === 'string') {
            // N70: honest return. The generic tag kill reports
            // success only when it actually killed particles;
            // e.g. stop('teleport_in') during a departure (no
            // live arrival, nothing killed) returns false.
            var killed = pc.killByTag(handleOrTag, true) || 0;
            killed += pc.killByTag(
                'particlepreset:' + normalize(handleOrTag), true) || 0;
            stopped = killed > 0;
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
