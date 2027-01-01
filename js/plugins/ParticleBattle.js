/*:
 * @plugindesc v2.3.4 Battle particle presets, boss rune orbit, counter-state aura, and stun stars; other skill/status effects are manual-authoring only.
 * @author
 *
 * @help
 * ParticleBattle.js v2.3.4
 * ===================================
 * Load order:
 *   ParticleCore.js -> ParticleBeams.js -> ParticleDecals.js ->
 *   ParticleAtmosphere.js -> ParticleEffects.js -> ParticleBattle.js
 * BattleEngine.js (and BattleStatus/BattleSprite/BattleDeathAnim when used)
 * must already be loaded; this plugin wraps Scene_Battle prototypes that
 * exist at load time and never changes damage, healing, or turn timing.
 *
 * Automatic behaviour:
 *   Boss ambience       $boss enemies only: 12 ancient Semitic-inspired
 *                       runes on a slow elliptical fake-3D orbit. Rear
 *                       runes render below the battler at reduced scale
 *                       and opacity; front runes render above it. Each
 *                       rune swaps glyph at the occluded rear-center
 *                       crossing. Orbit accelerates to 6x while the boss
 *                       plays its 'casting' row, then decelerates back.
 *                       At low HP (<=30%) individual runes glitch on
 *                       independent schedules: offsets, chromatic
 *                       ghosts, flicker, instant disappear/reappear.
 *                       Glyphs are fully procedural (stroke-rendered,
 *                       cached once); no image asset is required.
 *                       Silent ambient preset; no hit frame or opt-out.
 *   Counter aura        Battlers in a $counter:full/partial state (or
 *                       with a live counter_stance mirror) carry a slow
 *                       pulsing red/orange ground ring at their feet:
 *                       a fake-isometric ellipse (rear arc behind the
 *                       battler, front arc over the feet), a soft ground
 *                       glow. Border color and size pulse slowly.
 *                       Size/position derive from visible body bounds
 *                       (width and height) and pin to the home feet
 *                       position through dash/shake/recoil. Fades in/out
 *                       over 18f. Silent; $nocounteraura opts out.
 *   Stun stars          $stun battlers carry four glowing egg-yellow
 *                       stars on a slow fake-3D elliptical orbit
 *                       around the head, positioned from visible
 *                       sprite height. Each star leaves a short
 *                       narrowing trail sampled along a quadratic
 *                       Bezier arc behind it. Stars also spin
 *                       clockwise on their own axes. Rear stars are
 *                       depth-staggered behind the sprite at reduced
 *                       scale/opacity, recovering toward the front
 *                       half. When the stun ends the stars pop:
 *                       staggered swell, twist, and collapse inside
 *                       this same preset. Silent; $nostunstars
 *                       opts out.
 *   Dash aura hide      setDashAuraSuppressed(scene, battler, true)
 *                       hides every aura the battler carries (counter
 *                       ring, stun stars, boss runes, generic status
 *                       emitters) while BattleDashFX moves it; the
 *                       matching false call restores them. Refcounted
 *                       per battler for overlapping dashes. Aura age,
 *                       fade and geometry keep updating while hidden,
 *                       so restore has no pop or jump; auras created
 *                       or ended mid-dash obey the same state.
 *   Battle cleanup      Manual ParticleBattle effects are cleared on
 *                       battle end/terminate.
 *
 * Detached authoring model:
 *   Skill/item $tags and status effects do not automatically spawn cast,
 *   projectile, impact, heal/revive, status-aura (counter/stun above
 *   excepted), counter-flash, death, or lingering-residue particles. Those effects will be authored later.
 *   All presets and public manual APIs below remain available for that
 *   authoring and for Map005 manual stations.
 *
 * Presets (registered on load, textures preloaded):
 *   particlebattle_<element>_cast / _projectile / _impact / _aura
 *     element = fire water earth air holy shadow poison heal physical
 *   particlebattle_status_<tag>   tag = poison blind silence regen sleep
 *                                 fury immune haste slow counter stun
 *   particlebattle_heal_impact, particlebattle_revive_impact,
 *   particlebattle_counter_queue, particlebattle_counter_execute,
 *   particlebattle_death_ally, particlebattle_death_enemy,
 *   particlebattle_boss_ambience
 * All particles carry tags beginning "particlebattle:" for cleanup.
 *
 * Public API (window.ParticleBattle):
 *   registerPresets()
 *   castCharge(scene, battler, action)        releaseCast(scene, battler, action)
 *   projectile(scene, attacker, target, action, opts)
 *   impact(scene, attacker, target, action, style, hitIndex, totalHits, kind)
 *   healImpact(scene, attacker, target, action, kind)  kind: 'heal'|'revive'
 *   reconcileAuras(scene)  startAura(scene, battler, tag)
 *   stopAura(scene, battler, tag)  stopAuras(scene, battler)
 *   counterFlash(scene, battler, phase)       phase: 'queue'|'execute'
 *   residue(scene, target, element, kind, action)  stopResidue(scene,battler)
 *   deathDissolution(scene, battler)
 *   reconcileBossAmbience(scene)  stopBossAmbience(scene)
   reconcileCounterAuras(scene)  stopCounterAuras(scene, battler)
 *   reconcileStunAuras(scene)     stopStunAuras(scene, battler)
 *   setDashAuraSuppressed(scene, battler, suppressed)  refcounted
 *   clear(scene)  getStats(scene)  elementForAction(action, attacker)
 * scene may be omitted from most calls; SceneManager._scene is used.
 *
 * Audio: cast charge plays a quiet elemental cue, counter queue/execute and
 * death play conservative stock cues (all verified in audio/se). Impact and
 * heal visuals intentionally add no SE: the database animation already owns
 * that cue, and doubling it would break sound-visual pairing intensity.
 */
(function() {
    'use strict';

    if (window.ParticleBattle && window.ParticleBattle._installed) return;

    // ================================================================
    // Element / status definitions
    // ================================================================
    var ELEMENTS = {
        fire: {
            cast: ['ember_a', 'ember_b', 'flame_a', 'flame_b'],
            head: ['flame_a', 'flame_b', 'orb_a'],
            impact: ['ember_a', 'ember_b', 'spark_a', 'spark_b', 'flame_a'],
            aura: ['ember_a', 'ember_b', 'mote_a'],
            flip: 'flame_flip', blend: 'add',
            colors: ['#f4f4f4', '#f7b746', '#f65823', '#792509'],
            gravityY: -0.03, impactGravityY: 0.02, se: 'Fire1', impactCount: 16
        },
        water: {
            cast: ['droplet_a', 'droplet_b', 'bubble_a', 'bubble_b'],
            head: ['orb_a', 'orb_b', 'droplet_a'],
            impact: ['droplet_a', 'droplet_b', 'splash_a', 'splash_b', 'bubble_a'],
            aura: ['bubble_a', 'bubble_b', 'droplet_a'],
            flip: 'splash_flip', blend: 'add',
            colors: ['#f4f4f4', '#c2e2fc', '#385ed7', '#182e74'],
            gravityY: 0.01, impactGravityY: 0.09, se: 'Water1', impactCount: 15
        },
        earth: {
            cast: ['dust_a', 'dust_b', 'shard_a', 'leaf_a'],
            head: ['shard_a', 'shard_b', 'orb_b'],
            impact: ['shard_a', 'shard_b', 'shard_c', 'dust_a', 'dust_b'],
            aura: ['dust_a', 'dust_b', 'mote_b'],
            flip: 'smoke_flip', blend: 'normal',
            colors: ['#fdf0da', '#e67752', '#a33d1b', '#462114'],
            gravityY: 0.02, impactGravityY: 0.13, se: 'Earth1', impactCount: 15
        },
        air: {
            cast: ['mote_a', 'mote_b', 'leaf_a', 'leaf_b', 'wave_a'],
            head: ['orb_a', 'wave_a', 'wave_b'],
            impact: ['spark_a', 'spark_c', 'wave_a', 'wave_b', 'leaf_b'],
            aura: ['mote_a', 'mote_b', 'leaf_c'],
            flip: 'spark_flip', blend: 'add',
            colors: ['#f4f4f4', '#ddfcfe', '#78e8ef', '#2a7e86'],
            gravityY: -0.015, impactGravityY: -0.01, se: 'Wind1', impactCount: 14
        },
        holy: {
            cast: ['star_a', 'star_b', 'halo_a', 'rune_a'],
            head: ['orb_a', 'star_a', 'halo_a'],
            impact: ['star_a', 'star_b', 'spark_b', 'halo_b', 'rune_b'],
            aura: ['star_a', 'mote_a', 'halo_a'],
            flip: 'rune_flip', blend: 'add',
            colors: ['#f4f4f4', '#fce2b3', '#f7b43f', '#a16a09'],
            gravityY: -0.02, impactGravityY: -0.02, se: 'Bell1', impactCount: 15
        },
        shadow: {
            cast: ['smoke_a', 'smoke_b', 'mote_b', 'orb_b'],
            head: ['orb_b', 'smoke_a', 'orb_a'],
            impact: ['smoke_a', 'smoke_b', 'smoke_c', 'mote_b', 'shard_c'],
            aura: ['smoke_a', 'smoke_c', 'mote_b'],
            flip: 'smoke_flip', blend: 'add',
            colors: ['#e1e2fa', '#8a8fed', '#36399e', '#12132b'],
            gravityY: -0.01, impactGravityY: 0.01, se: 'Darkness1', impactCount: 15
        },
        poison: {
            cast: ['bubble_a', 'bubble_b', 'droplet_b', 'mote_a'],
            head: ['orb_b', 'droplet_b', 'bubble_a'],
            impact: ['bubble_a', 'bubble_b', 'droplet_a', 'droplet_b', 'splash_b'],
            aura: ['bubble_a', 'bubble_b', 'mote_a'],
            flip: 'splash_flip', blend: 'add',
            colors: ['#e9fdda', '#92ee4c', '#5bb319', '#11341d'],
            gravityY: -0.02, impactGravityY: 0.05, se: 'Poison', impactCount: 14
        },
        heal: {
            cast: ['star_a', 'petal_a', 'petal_b', 'halo_a'],
            head: ['orb_a', 'star_b', 'halo_a'],
            impact: ['star_a', 'star_b', 'petal_a', 'petal_b', 'halo_b'],
            aura: ['petal_a', 'star_a', 'mote_a'],
            flip: 'rune_flip', blend: 'add',
            colors: ['#f4f4f4', '#d5fae2', '#62d58a', '#1f6939'],
            gravityY: -0.025, impactGravityY: -0.04, se: 'Heal1', impactCount: 14
        },
        physical: {
            cast: ['spark_a', 'dust_a', 'mote_b'],
            head: ['slash_a', 'slash_b', 'shard_b'],
            impact: ['spark_a', 'spark_b', 'spark_c', 'shard_a', 'dust_b'],
            aura: ['dust_a', 'mote_b'],
            flip: 'spark_flip', blend: 'add',
            colors: ['#f4f4f4', '#eeeff1', '#87a2b6', '#313b5b'],
            gravityY: 0.01, impactGravityY: 0.07, se: 'Magic1', impactCount: 13
        }
    };

    var ELEMENT_ALIASES = {
        ice: 'water', frost: 'water', lightning: 'air', thunder: 'air',
        wind: 'air', light: 'holy', dark: 'shadow', darkness: 'shadow',
        nature: 'earth', rock: 'earth', stone: 'earth', venom: 'poison',
        cure: 'heal', restoration: 'heal', slash: 'physical'
    };

    var STATUS_AURAS = {
        poison:  { priority: 80, anchor: 'chest', images: ['bubble_a', 'bubble_b', 'mote_a'],
                   colors: ['#e9fdda', '#8eea48', '#197338'], blend: 'add',
                   interval: 13, lifeMin: 34, lifeMax: 52, gravityY: -0.035, waveAmp: 5, waveFreq: 0.09 },
        blind:   { priority: 65, anchor: 'head', images: ['smoke_a', 'smoke_b', 'diamond_b'],
                   colors: ['#c5c7e7', '#5d748d', '#1e2039'], blend: 'normal',
                   interval: 16, lifeMin: 36, lifeMax: 54, gravityY: 0.004, swirl: 0.02 },
        silence: { priority: 70, anchor: 'head', images: ['rune_a', 'rune_b', 'diamond_a'],
                   colors: ['#e4e5f4', '#8ba6ba', '#343d58'], blend: 'add',
                   interval: 17, lifeMin: 32, lifeMax: 48, gravityY: 0.02 },
        regen:   { priority: 55, anchor: 'chest', images: ['petal_a', 'petal_b', 'star_a'],
                   colors: ['#f4f4f4', '#bff8d3', '#2e9a54'], blend: 'add',
                   interval: 14, lifeMin: 38, lifeMax: 58, gravityY: -0.04, waveAmp: 4, waveFreq: 0.07 },
        sleep:   { priority: 75, anchor: 'head', images: ['mote_a', 'mote_b', 'star_b'],
                   colors: ['#f4f4f4', '#c3cff8', '#4360bf'], blend: 'add',
                   interval: 18, lifeMin: 44, lifeMax: 66, gravityY: -0.018, waveAmp: 6, waveFreq: 0.05 },
        fury:    { priority: 60, anchor: 'chest', images: ['flame_a', 'flame_b', 'ember_a'],
                   colors: ['#f4f4f4', '#f77246', '#c23c10'], blend: 'add',
                   interval: 9, lifeMin: 24, lifeMax: 38, gravityY: -0.06 },
        immune:  { priority: 90, anchor: 'chest', images: ['halo_a', 'halo_b', 'ring_a'],
                   colors: ['#f4f4f4', '#fce2b3', '#d79117'], blend: 'add',
                   interval: 20, lifeMin: 40, lifeMax: 56, gravityY: -0.008, scaleStart: 0.5, scaleEnd: 0.9 },
        haste:   { priority: 50, anchor: 'chest', images: ['slash_a', 'mote_a', 'spark_b'],
                   colors: ['#f4f4f4', '#fbb59e', '#f66433'], blend: 'add',
                   interval: 11, lifeMin: 20, lifeMax: 32, gravityY: 0, speedMin: 0.7, speedMax: 1.4 },
        slow:    { priority: 50, anchor: 'chest', images: ['droplet_b', 'mote_b', 'bubble_b'],
                   colors: ['#e5e5fb', '#a8a8f1', '#36399e'], blend: 'add',
                   interval: 16, lifeMin: 42, lifeMax: 64, gravityY: 0.028 },
        stun:    { priority: 95, anchor: 'head', images: ['star_b'],
                   colors: ['#f4f4f4', '#ffcd75', '#ef7d57'], blend: 'normal',
                   interval: 999, lifeMin: 360, lifeMax: 360, gravityY: 0 },
        counter: { priority: 100, anchor: 'feet', images: ['ring_a'],
                   colors: ['#f4f4f4', '#ef7d57', '#b13e53'], blend: 'add',
                   interval: 999, lifeMin: 150, lifeMax: 150, gravityY: 0, ring: true }
    };

    var MAX_PROJECTILES = 8;
    var MAX_AURAS_PER_BATTLER = 2;
    var MAX_BOSS_AMBIENCE = 2;
    var RECONCILE_INTERVAL = 6;
    var BOSS_RUNE_COUNT = 12;
    var BOSS_RUNE_PERIOD = 720; // 12s per revolution at 60fps
    var BOSS_RUNE_FADE_FRAMES = 36;
    var BOSS_RUNE_TINT = 0xffcd75;
    var BOSS_RUNE_CAST_MAX_SPEED = 6;    // orbit speed multiplier cap
    var BOSS_RUNE_ACCEL_FRAMES = 36;     // 1x -> max while casting
    var BOSS_RUNE_DECEL_FRAMES = 90;     // max -> 1x after casting
    var BOSS_RUNE_LOW_HP_RATE = 0.30;    // glitch threshold, matches HUD
    var BOSS_RUNE_GLITCH_TINTS = [0x73eff7, 0xb13e53, 0xf4f4f4];
    var MAX_COUNTER_AURAS = 6;
    var COUNTER_AURA_FADE_FRAMES = 18;
    var COUNTER_AURA_PULSE_PERIOD = 150;  // 2.5s slow breath
    var MAX_STUN_AURAS = 8;
    var STUN_STAR_COUNT = 4;
    var STUN_STAR_PERIOD = 360;          // 6s per orbit revolution
    var STUN_STAR_SPIN_PERIOD = 240;     // 4s clockwise self-spin
    var STUN_STAR_TRAIL_SAMPLES = 9;     // Bezier samples per star
    var STUN_STAR_TRAIL_ARC = 0.62;      // radians of orbit trailed
    var STUN_STAR_FADE_FRAMES = 18;
    var STUN_STAR_POP_FRAMES = 14;       // per-star pop on disappear
    var STUN_STAR_POP_STAGGER = 2;       // frames between star pops
    var _stunStarBitmap = null;
    var _stunTrailBitmap = null;
    var COUNTER_AURA_ISO_RATIO = 0.32;    // low top-down ellipse
    // Ring bitmaps are authored per 4px radius bucket and corrected
    // to the exact smoothed radius by sprite transform, so radius
    // convergence cannot churn size-keyed bitmaps: radius is clamped
    // 32..84, giving at most 14 buckets x 3 parts = 42 bitmaps.
    var COUNTER_RING_BUCKET_STEP = 4;
    var COUNTER_RING_CACHE_MAX = 64;
    var _counterRingBitmaps = {};
    var _counterRingBitmapCount = 0;
    var _counterRingEvicted = [];
    var _bossRuneBitmaps = null;
    var CAST_RING_INTERVAL = 36;

    var _presetsRegistered = false;
    var _warnedPresets = {};
    var _warnedPresetCount = 0;
    var _counterRingUseSeq = 0;
    var _counters = { cast: 0, projectile: 0, impact: 0, heal: 0, counter: 0, death: 0, residue: 0 };
    var MAX_RESIDUE_PER_BATTLER = 3;
    var MAX_RESIDUE_GLOBAL = 12;

    // ================================================================
    // Small helpers
    // ================================================================
    function core() {
        return (window.ParticleCore && typeof window.ParticleCore.spawn === 'function')
            ? window.ParticleCore : null;
    }

    function resolveScene(scene) {
        if (scene && typeof scene === 'object') return scene;
        return (typeof SceneManager !== 'undefined') ? SceneManager._scene : null;
    }

    function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

    function noteOf(obj) {
        return (obj && obj.note) ? String(obj.note).replace(/\r\n/g, '\n') : '';
    }

    function playSe(name, volume, pitch) {
        if (!name || typeof AudioManager === 'undefined' || !AudioManager.playSe) return;
        try {
            AudioManager.playSe({ name: name, volume: volume || 40, pitch: pitch || 100, pan: 0 });
        } catch (e) { /* audio must never break battle flow */ }
    }

    function battlerUid(scene, battler) {
        if (!battler) return '';
        if (scene && typeof scene._battlerUid === 'function') {
            try { return scene._battlerUid(battler); } catch (e) { /* fall through */ }
        }
        if (battler.isActor && battler.isActor()) return 'actor_' + battler._actorId;
        if (battler.isEnemy && battler.isEnemy()) {
            return 'enemy_' + (battler.index ? battler.index() : 0) + '_' + (battler._enemyId || 0);
        }
        return 'b_' + (battler.index ? battler.index() : 0);
    }

    function isAlive(battler) {
        if (!battler) return false;
        if (battler.hasFled && battler.hasFled()) return false;
        if (battler.isAlive) return !!battler.isAlive();
        return (battler.hp || 0) > 0;
    }

    function isDead(battler) {
        if (!battler) return false;
        if (battler.isDead) return !!battler.isDead();
        return (battler.hp || 0) <= 0;
    }

    function allBattlersInto(scene, out) {
        out.length = 0;
        var i;
        if (scene && Array.isArray(scene._battlerSprites)) {
            for (i = 0; i < scene._battlerSprites.length; i++) {
                var sp = scene._battlerSprites[i];
                if (sp && sp._battler && out.indexOf(sp._battler) < 0) out.push(sp._battler);
            }
            if (out.length) return out;
        }
        if (typeof $gameParty !== 'undefined' && $gameParty && $gameParty.battleMembers) {
            var party = $gameParty.battleMembers();
            for (i = 0; i < party.length; i++) out.push(party[i]);
        }
        if (typeof $gameTroop !== 'undefined' && $gameTroop && $gameTroop.members) {
            var troop = $gameTroop.members();
            for (i = 0; i < troop.length; i++) out.push(troop[i]);
        }
        return out;
    }

    function allBattlers(scene) {
        return allBattlersInto(scene, []);
    }

    // C1/C2: BattleEngine owns cached note parsing; delegate the
    // reconciliation predicates so the 6-frame pass runs no regex.
    function battleEngineApi() {
        var be = window.BattleEngine;
        return (be && typeof be.hasCounterAuraStance === 'function' &&
            typeof be.hasStunStatus === 'function' &&
            typeof be.isBossBattler === 'function') ? be : null;
    }

    function spriteFor(scene, battler) {
        if (scene && typeof scene._spriteFor === 'function') {
            try { return scene._spriteFor(battler); } catch (e) { return null; }
        }
        return null;
    }

    function anchorPos(scene, battler, anchorName, isOrigin) {
        var name = anchorName || 'chest';
        if (window.ParticleBeams && typeof window.ParticleBeams.getBattlerAnchor === 'function') {
            try {
                var pt = window.ParticleBeams.getBattlerAnchor(battler, scene, name, !!isOrigin);
                if (pt && typeof pt.x === 'number' && typeof pt.y === 'number') {
                    return { x: pt.x, y: pt.y };
                }
            } catch (e) { /* fallback below */ }
        }
        var spr = spriteFor(scene, battler);
        var gw = (typeof Graphics !== 'undefined' && Graphics.width) || 960;
        var gh = (typeof Graphics !== 'undefined' && Graphics.height) || 540;
        if (!spr) return { x: gw * 0.5, y: gh * 0.5 };
        var x = (spr.x != null ? spr.x : gw * 0.5) + (spr._shakeOffsetX || 0) + (spr._dashOffsetX || 0);
        var y = (spr.y != null ? spr.y : gh * 0.5) + (spr._shakeOffsetY || 0) + (spr._dashOffsetY || 0);
        if (name === 'head') y -= 84;
        else if (name === 'chest') y -= 44;
        else if (name === 'hand') { y -= 48; x += (battler && battler.isActor && battler.isActor()) ? 18 : -18; }
        return { x: x, y: y };
    }

    function sceneState(scene) {
        if (!scene) return null;
        if (!scene._particleBattleState) {
            scene._particleBattleState = {
                frame: 0,
                lastReconcile: -999,
                cast: {},          // uid -> handle
                auras: {},         // uid -> { tag -> handle }
                boss: {},          // uid -> handle
                counter: {},       // uid -> counter aura handle
                stun: {},          // uid -> stun star handle
                dashAuraSuppress: {}, // uid -> dash hide refcount
                residue: {},       // uid -> [handles]
                deathSeen: {},     // uid -> true
                tags: {},          // tag -> true (cleanup registry)
                activeProjectiles: 0,
                lastProjectileAction: null,
                lastProjectileFrame: -999
            };
        }
        if (!scene._particleBattleState.residue) scene._particleBattleState.residue = {};
        if (!scene._particleBattleState.counter) scene._particleBattleState.counter = {};
        if (!scene._particleBattleState.stun) scene._particleBattleState.stun = {};
        if (!scene._particleBattleState.dashAuraSuppress) {
            scene._particleBattleState.dashAuraSuppress = {};
        }
        return scene._particleBattleState;
    }

    function registerTag(scene, tag) {
        var st = sceneState(scene);
        if (st && tag) st.tags[tag] = true;
        return tag;
    }

    // ================================================================
    // Dash aura suppression (BattleDashFX)
    // While a battler dashes, every aura it carries is hidden: the
    // counter ring is pinned to home feet and would mark an empty
    // spot, stun/boss orbits would trail the travel, and generic
    // status emitters would stream along the dash path. Refcounted
    // per battler uid so overlapping dashes of the same battler
    // restore only after the last one concludes; different
    // battlers are independent. Event-driven only (C2/C3): the
    // per-frame cost is one map read in each aura update, and
    // handles created mid-dash are gated by that same read.
    // ================================================================
    function auraSuppressed(st, uid) {
        return !!(st && uid && st.dashAuraSuppress &&
            st.dashAuraSuppress[uid] > 0);
    }

    function setAuraLayerVisible(handle, visible) {
        if (!handle || handle.destroyed) return;
        if (handle.rear && handle.rear.visible !== visible) {
            handle.rear.visible = visible;
        }
        if (handle.front && handle.front.visible !== visible) {
            handle.front.visible = visible;
        }
    }

    // Generic status auras are ParticleCore emitters: no pause
    // exists (active=false unregisters the emitter), so hiding
    // stops the emitter and kills its live particles, and restore
    // recreates it on the same follow anchor. The handle itself
    // survives, so stop/death/clear during a dash still find and
    // remove it and restore never resurrects a stopped aura.
    function suspendGenericAura(handle) {
        if (!handle || handle._dashSuspended) return;
        handle._dashSuspended = true;
        var pc = core();
        if (handle.emitter && pc &&
                typeof pc.stopEmitter === 'function') {
            pc.stopEmitter(handle.emitter, true);
        }
        handle.emitter = null;
    }

    function resumeGenericAura(scene, handle) {
        if (!handle || !handle._dashSuspended) return;
        handle._dashSuspended = false;
        var pc = core();
        if (!pc || typeof pc.createEmitter !== 'function' ||
                !handle.anchor) return;
        var pos = anchorPos(scene, handle.battler,
            handle.anchorName, false);
        handle.anchor.x = pos.x;
        handle.anchor.y = pos.y;
        handle.emitter = pc.createEmitter(
            'particlebattle_status_' + handle.tag, {
                x: pos.x, y: pos.y, layer: 'world', space: 'world',
                tag: registerTag(scene,
                    'particlebattle:aura:' + handle.tag),
                follow: handle.anchor
            });
    }

    function setDashAuraSuppressed(scene, battler, suppressed) {
        scene = resolveScene(scene);
        if (!scene || !battler) return 0;
        var st = sceneState(scene);
        var uid = battlerUid(scene, battler);
        if (!uid) return 0;
        var prev = st.dashAuraSuppress[uid] || 0;
        var count = suppressed ? prev + 1 : Math.max(0, prev - 1);
        if (count > 0) st.dashAuraSuppress[uid] = count;
        else delete st.dashAuraSuppress[uid];
        var tag;
        if (suppressed) {
            setAuraLayerVisible(st.counter[uid], false);
            setAuraLayerVisible(st.stun[uid], false);
            setAuraLayerVisible(st.boss[uid], false);
            var generic = st.auras[uid];
            if (generic) {
                for (tag in generic) {
                    if (Object.prototype.hasOwnProperty.call(
                            generic, tag)) {
                        suspendGenericAura(generic[tag]);
                    }
                }
            }
        } else if (prev > 0 && count === 0) {
            // Restore only handles still registered: an aura that
            // ended or was destroyed mid-dash stays gone.
            setAuraLayerVisible(st.counter[uid], true);
            setAuraLayerVisible(st.stun[uid], true);
            setAuraLayerVisible(st.boss[uid], true);
            var held = st.auras[uid];
            if (held) {
                for (tag in held) {
                    if (Object.prototype.hasOwnProperty.call(
                            held, tag)) {
                        resumeGenericAura(scene, held[tag]);
                    }
                }
            }
        }
        return count;
    }

    // Stable depth bands for the three battler-straddling auras.
    // Exact adjacency (rear = battler-1, front = battler+1) cannot
    // hold for counter+stun+boss at once: each ensure pass used to
    // reparent against the others every frame. The invariant is
    // relative order only, with unrelated children allowed in gaps:
    //   bossRear < counterRear < stunRear < battler
    //     < counterFront < stunFront < bossFront
    // Steady state is an O(1) structural check of the cached slots;
    // a scan/repair runs only when parent, battler sprite, or a
    // cached slot actually changed.
    function auraLayerRank(handle, front) {
        if (handle.bossAura) return front ? 6 : 0;
        if (handle.counterAura) return front ? 4 : 1;
        return front ? 5 : 2; // stun
    }

    function ensureAuraLayers(scene, handle) {
        var spr = spriteFor(scene, handle.battler);
        var parent = (spr && spr.parent) || scene._battleField || scene;
        if (!parent) return null;
        if (!spr || spr.parent !== parent || !parent.children) {
            if (handle.rear.parent !== parent) parent.addChild(handle.rear);
            if (handle.front.parent !== parent) parent.addChild(handle.front);
            handle._layerParent = parent;
            handle._layerSprite = null;
            handle._layerRearIndex = -1;
            handle._layerFrontIndex = -1;
            handle._layerSprIndex = -1;
            return spr;
        }
        var children = parent.children;
        if (handle._layerParent === parent &&
                handle._layerSprite === spr &&
                children[handle._layerRearIndex] === handle.rear &&
                children[handle._layerFrontIndex] === handle.front &&
                children[handle._layerSprIndex] === spr) {
            return spr;
        }
        // Structural change: gather every registered aura for this
        // battler (plus this handle if unregistered) and validate
        // or repair the whole band in one pass, so sibling ensures
        // later this frame hit the O(1) path instead of fighting.
        var st = sceneState(scene);
        var uid = battlerUid(scene, handle.battler);
        var handles = [];
        var candidates = [st.boss[uid], st.counter[uid], st.stun[uid]];
        var i, cand;
        for (i = 0; i < candidates.length; i++) {
            cand = candidates[i];
            if (cand && !cand.destroyed && handles.indexOf(cand) < 0) {
                handles.push(cand);
            }
        }
        if (handles.indexOf(handle) < 0) handles.push(handle);
        var entries = [];
        for (i = 0; i < handles.length; i++) {
            cand = handles[i];
            entries.push({ obj: cand.rear, handle: cand, front: false,
                rank: auraLayerRank(cand, false), index: -1 });
            entries.push({ obj: cand.front, handle: cand, front: true,
                rank: auraLayerRank(cand, true), index: -1 });
        }
        entries.push({ obj: spr, handle: null, front: false,
            rank: 3, index: -1 });
        entries.sort(function(a, b) { return a.rank - b.rank; });
        var valid = true;
        var prevIndex = -1;
        for (i = 0; i < entries.length; i++) {
            var entry = entries[i];
            if (entry.obj.parent !== parent) { valid = false; break; }
            entry.index = children.indexOf(entry.obj);
            if (entry.index <= prevIndex) { valid = false; break; }
            prevIndex = entry.index;
        }
        if (!valid) {
            for (i = 0; i < entries.length; i++) {
                if (entries[i].handle && entries[i].obj.parent) {
                    entries[i].obj.parent.removeChild(entries[i].obj);
                }
            }
            var sprIndex = children.indexOf(spr);
            if (sprIndex < 0) sprIndex = children.length;
            var rearCount = 0;
            for (i = 0; i < entries.length; i++) {
                if (entries[i].handle && !entries[i].front) rearCount++;
            }
            var rearSlot = sprIndex;
            var frontSlot = sprIndex + rearCount + 1;
            for (i = 0; i < entries.length; i++) {
                entry = entries[i];
                if (!entry.handle) {
                    entry.index = sprIndex + rearCount;
                } else if (!entry.front) {
                    entry.index = rearSlot;
                    parent.addChildAt(entry.obj, rearSlot);
                    rearSlot++;
                } else {
                    entry.index = frontSlot;
                    parent.addChildAt(entry.obj, frontSlot);
                    frontSlot++;
                }
            }
        }
        var sprSlot = -1;
        for (i = 0; i < entries.length; i++) {
            if (!entries[i].handle) sprSlot = entries[i].index;
        }
        for (i = 0; i < entries.length; i++) {
            entry = entries[i];
            if (!entry.handle) continue;
            entry.handle._layerParent = parent;
            entry.handle._layerSprite = spr;
            entry.handle._layerSprIndex = sprSlot;
            if (entry.front) entry.handle._layerFrontIndex = entry.index;
            else entry.handle._layerRearIndex = entry.index;
        }
        return spr;
    }

    function clearAuraLayerCache(handle) {
        handle._layerParent = null;
        handle._layerSprite = null;
        handle._layerRearIndex = -1;
        handle._layerFrontIndex = -1;
        handle._layerSprIndex = -1;
    }

    // ================================================================
    // Action / element resolution
    // ================================================================
    function actionDbObject(action, attacker) {
        if (!action) return null;
        if (action.type === 'skill' && action.skillId && typeof $dataSkills !== 'undefined') {
            return $dataSkills[action.skillId] || null;
        }
        if (action.type === 'item' && action.itemId && typeof $dataItems !== 'undefined') {
            return $dataItems[action.itemId] || null;
        }
        if (typeof $dataSkills !== 'undefined') {
            var atkId = (attacker && attacker.attackSkillId) ? attacker.attackSkillId() : 1;
            return $dataSkills[atkId] || null;
        }
        return null;
    }

    function battlerNote(battler) {
        if (!battler) return '';
        if (battler.isEnemy && battler.isEnemy() && typeof $dataEnemies !== 'undefined' &&
            $dataEnemies[battler._enemyId]) {
            return noteOf($dataEnemies[battler._enemyId]);
        }
        if (battler.isActor && battler.isActor() && typeof $dataActors !== 'undefined' &&
            $dataActors[battler._actorId]) {
            return noteOf($dataActors[battler._actorId]);
        }
        return '';
    }

    function normalizeElement(raw) {
        var e = String(raw || '').toLowerCase().trim();
        if (ELEMENTS[e]) return e;
        if (ELEMENT_ALIASES[e]) return ELEMENT_ALIASES[e];
        return null;
    }

    function elementFromNote(note) {
        if (!note) return null;
        var m = note.match(/\$element:\s*([a-z]+)/i);
        if (m) {
            var named = normalizeElement(m[1]);
            if (named) return named;
        }
        var shorthand = ['fire', 'water', 'air', 'earth', 'holy', 'shadow',
            'poison', 'heal', 'physical', 'ice', 'lightning', 'light', 'dark', 'nature'];
        for (var i = 0; i < shorthand.length; i++) {
            var re = new RegExp('\\$' + shorthand[i] + '(?![\\w:])', 'i');
            if (re.test(note)) return normalizeElement(shorthand[i]);
        }
        return null;
    }

    function actionCategory(action, attacker) {
        if (window.BattleEngine && typeof BattleEngine.getActionCategory === 'function') {
            try { return BattleEngine.getActionCategory(action, attacker); } catch (e) { /* fallback */ }
        }
        var obj = actionDbObject(action, attacker);
        var dmgType = (obj && obj.damage) ? obj.damage.type : 1;
        var scope = obj ? (obj.scope != null ? obj.scope : 1) : 1;
        if ((scope === 9 || scope === 10) && dmgType === 3) return 'revive';
        if (dmgType === 3 || dmgType === 4) return 'heal';
        if (dmgType === 0 && scope >= 7) return 'buff';
        return 'damage';
    }

    function elementForAction(action, attacker) {
        var obj = actionDbObject(action, attacker);
        var note = noteOf(obj);
        var el = elementFromNote(note);
        if (el) return el;
        var category = actionCategory(action, attacker);
        if (category === 'heal' || category === 'revive') return 'heal';
        // Status-flavoured skills read through their status palette.
        if (/\$poison(?::|\b)/i.test(note)) return 'poison';
        if (/\$regen(?::|\b)/i.test(note)) return 'heal';
        if (/\$sleep(?::|\b)/i.test(note) || /\$blind(?::|\b)/i.test(note) ||
            /\$silence(?::|\b)/i.test(note)) return 'shadow';
        if (/\$fury(?::|\b)/i.test(note)) return 'fire';
        if (/\$haste(?::|\b)/i.test(note)) return 'air';
        if (/\$slow(?::|\b)/i.test(note)) return 'water';
        if (/\$immune(?::|\b)/i.test(note)) return 'holy';
        if (action && action.element) {
            var fromAction = normalizeElement(action.element);
            if (fromAction) return fromAction;
        }
        var battlerEl = elementFromNote(battlerNote(attacker));
        if (battlerEl) return battlerEl;
        return 'physical';
    }

    function isOptedOut(action, attacker) {
        var note = noteOf(actionDbObject(action, attacker));
        return /\$noparticles\b/i.test(note) || /\$particlebattle:\s*off\b/i.test(note);
    }

    function hasLegacyFx(action, attacker) {
        var note = noteOf(actionDbObject(action, attacker));
        if (/\$particlebattle:\s*on\b/i.test(note)) return false;
        return /\$fx:/i.test(note) || /\$beamfile:/i.test(note) || /\$beam:/i.test(note);
    }

    function overridePreset(action, attacker, tag) {
        var note = noteOf(actionDbObject(action, attacker));
        var m = note.match(new RegExp('\\$' + tag + ':\\s*([^\\s,;]+)', 'i'));
        if (!m) return null;
        var name = m[1].trim();
        var pc = core();
        if (pc && typeof pc.hasPreset === 'function' && !pc.hasPreset(name)) {
            if (!_warnedPresets[name]) {
                if (_warnedPresetCount >= 256) {
                    _warnedPresets = {};
                    _warnedPresetCount = 0;
                }
                _warnedPresets[name] = true;
                _warnedPresetCount++;
                console.warn('[ParticleBattle] Unknown preset "' + name + '" in $' + tag + '; using default.');
            }
            return null;
        }
        return name;
    }

    function isMagical(action, attacker) {
        return /\$magical\b/i.test(noteOf(actionDbObject(action, attacker)));
    }

    function isRanged(action, attacker) {
        return /\$ranged\b/i.test(noteOf(actionDbObject(action, attacker)));
    }

    function isMelee(action, attacker) {
        var note = noteOf(actionDbObject(action, attacker));
        return /\$melee\b/i.test(note) && !/\$ranged\b/i.test(note) && !/\$magical\b/i.test(note);
    }

    // ================================================================
    // Presets
    // ================================================================
    function ramp(def) {
        return {
            colorStart: def.colors[1] || def.colors[0],
            colorMid: def.colors[2] || def.colors[1],
            colorEnd: def.colors[3] || def.colors[2],
            colorMidPoint: 0.45
        };
    }

    function mergeInto(base, extra) {
        for (var k in extra) {
            if (Object.prototype.hasOwnProperty.call(extra, k)) base[k] = extra[k];
        }
        return base;
    }

    function registerPresets(force) {
        var pc = core();
        if (!pc || typeof pc.registerPreset !== 'function') return false;
        if (_presetsRegistered && !force) return true;
        var images = [];
        var elName;
        var i;

        for (elName in ELEMENTS) {
            if (!Object.prototype.hasOwnProperty.call(ELEMENTS, elName)) continue;
            var def = ELEMENTS[elName];
            images = images.concat(def.cast, def.head, def.impact, def.aura, [def.flip]);

            // Cast charge: motes spawn on a ring and converge on the caster.
            pc.registerPreset('particlebattle_' + elName + '_cast', mergeInto({
                images: def.cast.slice(), imageMode: 'random',
                layer: 'world', space: 'world', blend: def.blend,
                shape: 'ring', radius: 36, innerRadius: 27,
                interval: 3, burstCount: 1, duration: 300, maxParticles: 18,
                lifeMin: 28, lifeMax: 42, speedMin: 0.15, speedMax: 0.4,
                angleMin: 0, angleMax: 360, swirl: 0.045, gravityY: def.gravityY,
                scaleStart: 0.38, scaleEnd: 0.08,
                opacityStart: 205, opacityEnd: 0, easing: 'easeOut',
                onSpawn: function(p, emitter) {
                    if (emitter) {
                        var dx = emitter.x - p.x;
                        var dy = emitter.y - p.y;
                        var life = Math.max(10, p.maxLife || 30);
                        p.vx = dx / life * 1.15;
                        p.vy = dy / life * 1.15;
                    }
                }
            }, ramp(def)));

            // Projectile head: discrete orb with trail + spark sub-emitter.
            pc.registerPreset('particlebattle_' + elName + '_projectile', mergeInto({
                images: def.head.slice(), imageMode: 'random',
                layer: 'world', space: 'world', blend: def.blend,
                life: 26, scaleStart: 0.62, scaleEnd: 0.42,
                scalePulseAmp: 0.12, scalePulseFreq: 0.35,
                opacityStart: 255, opacityEnd: 220, easing: 'linear',
                trail: {
                    interval: 2, life: 16, images: def.aura.slice(),
                    blend: def.blend, scaleStart: 0.55, scaleEnd: 0.08,
                    opacityStart: 150, opacityEnd: 0, maxCount: 14,
                    inheritColor: true
                },
                subEmitters: [
                    { trigger: 'interval', interval: 4, count: 1, inheritColor: true,
                      config: { images: def.impact.slice(), blend: def.blend,
                                lifeMin: 10, lifeMax: 18, speedMin: 0.2, speedMax: 0.8,
                                angleMin: 0, angleMax: 360, scaleStart: 0.35, scaleEnd: 0.05,
                                opacityStart: 190, opacityEnd: 0 } },
                    { trigger: 'death', count: 6, inheritColor: true, inheritVelocity: 0.25,
                      config: { images: def.impact.slice(), blend: def.blend,
                                lifeMin: 12, lifeMax: 24, speedMin: 0.8, speedMax: 2.2,
                                angleMin: 0, angleMax: 360, damping: 0.92,
                                gravityY: def.impactGravityY,
                                scaleStart: 0.45, scaleEnd: 0.06,
                                opacityStart: 230, opacityEnd: 0 } }
                ]
            }, ramp(def)));

            // Impact burst: one-shot emitter, dissipates fully (no residue).
            pc.registerPreset('particlebattle_' + elName + '_impact', mergeInto({
                images: def.impact.slice(), imageMode: 'random',
                layer: 'world', space: 'world', blend: def.blend,
                shape: 'circle', radius: 9,
                interval: 999, burstCount: def.impactCount, duration: 2,
                maxParticles: 24, immediate: true,
                lifeMin: 20, lifeMax: 38, speedMin: 1.1, speedMax: 3.4,
                angleMin: 0, angleMax: 360, damping: 0.92,
                gravityY: def.impactGravityY,
                scaleStart: 0.46, scaleEnd: 0.06,
                opacityStart: 240, opacityEnd: 0, easing: 'easeOut',
                subEmitters: [
                    { trigger: 'death', count: 1, probability: 0.22, inheritColor: true,
                      config: { images: def.aura.slice(), blend: def.blend,
                                lifeMin: 12, lifeMax: 22, speedMin: 0.1, speedMax: 0.5,
                                angleMin: 0, angleMax: 360, gravityY: def.gravityY,
                                scaleStart: 0.4, scaleEnd: 0.08,
                                opacityStart: 130, opacityEnd: 0 } }
                ]
            }, ramp(def)));

            // Ambient elemental aura (also the base for status variants).
            pc.registerPreset('particlebattle_' + elName + '_aura', mergeInto({
                images: def.aura.slice(), imageMode: 'random',
                layer: 'world', space: 'world', blend: def.blend,
                shape: 'ring', radius: 30, innerRadius: 18,
                interval: 14, burstCount: 1, duration: -1, maxParticles: 7,
                lifeMin: 36, lifeMax: 58, speedMin: 0.1, speedMax: 0.45,
                angleMin: 0, angleMax: 360, gravityY: def.gravityY,
                waveAmp: 3, waveFreq: 0.07,
                scaleStart: 0.38, scaleEnd: 0.1,
                opacityStart: 150, opacityEnd: 0, easing: 'easeOut'
            }, ramp(def)));
        }

        for (var tag in STATUS_AURAS) {
            if (!Object.prototype.hasOwnProperty.call(STATUS_AURAS, tag)) continue;
            if (tag === 'counter' || tag === 'stun') continue; // custom presets below
            var sd = STATUS_AURAS[tag];
            images = images.concat(sd.images);
            pc.registerPreset('particlebattle_status_' + tag, {
                images: sd.images.slice(), imageMode: 'random',
                layer: 'world', space: 'world', blend: sd.blend,
                shape: 'ring', radius: 28, innerRadius: 15,
                interval: sd.interval, burstCount: 1, duration: -1, maxParticles: 7,
                lifeMin: sd.lifeMin, lifeMax: sd.lifeMax,
                speedMin: sd.speedMin != null ? sd.speedMin : 0.1,
                speedMax: sd.speedMax != null ? sd.speedMax : 0.45,
                angleMin: tag === 'haste' ? 160 : 0,
                angleMax: tag === 'haste' ? 200 : 360,
                gravityY: sd.gravityY || 0,
                swirl: sd.swirl || 0,
                waveAmp: sd.waveAmp || 0, waveFreq: sd.waveFreq || 0,
                scaleStart: sd.scaleStart != null ? sd.scaleStart : 0.4,
                scaleEnd: sd.scaleEnd != null ? sd.scaleEnd : 0.1,
                opacityStart: 165, opacityEnd: 0, easing: 'easeOut',
                colorStart: sd.colors[0], colorMid: sd.colors[1],
                colorEnd: sd.colors[2], colorMidPoint: 0.4
            });
        }

        for (var rName in ELEMENTS) {
            if (!Object.prototype.hasOwnProperty.call(ELEMENTS, rName)) continue;
            var rDef = ELEMENTS[rName];
            pc.registerPreset('particlebattle_' + rName + '_residue', mergeInto({
                images: rDef.impact.slice(), imageMode: 'random',
                layer: 'ground', space: 'world', blend: rDef.blend,
                interval: 8, burstCount: 2, duration: 300, maxParticles: 42,
                shape: 'ring', radius: 56, innerRadius: 8,
                lifeMin: 75, lifeMax: 155, speedMin: 0.08, speedMax: 0.42,
                angleMin: -115, angleMax: -65, gravityY: rDef.gravityY * 0.35,
                scaleStart: 0.52, scaleEnd: 1.18, opacityStart: 118, opacityEnd: 0,
                depthSort: true, depthScale: [0.75, 1.05], depthOpacity: [0.65, 1],
                fields: [{type:'damping', radius:95, strength:0.032, life:300}],
                subEmitters: [{trigger:'death',count:1,probability:0.18,inheritColor:true,
                    config:{images:['ring_a','ring_b'],blend:rDef.blend,life:34,
                        scaleXStart:0.25,scaleXEnd:1.05,scaleYStart:0.1,scaleYEnd:0.38,
                        opacityStart:105,opacityEnd:0}}]
            }, ramp(rDef)));
        }

        pc.registerPreset('particlebattle_heal_impact', mergeInto({
            images: ELEMENTS.heal.impact.slice(), imageMode: 'random',
            layer: 'world', space: 'world', blend: 'add',
            shape: 'circle', radius: 16,
            interval: 999, burstCount: 13, duration: 2, maxParticles: 20, immediate: true,
            lifeMin: 30, lifeMax: 50, speedMin: 0.3, speedMax: 1.1,
            angleMin: 235, angleMax: 305, gravityY: -0.045, waveAmp: 4, waveFreq: 0.09,
            scaleStart: 0.5, scaleEnd: 0.12,
            opacityStart: 235, opacityEnd: 0, easing: 'easeOut'
        }, ramp(ELEMENTS.heal)));

        pc.registerPreset('particlebattle_revive_impact', mergeInto({
            images: ['halo_a', 'halo_b', 'star_a', 'star_b', 'petal_a', 'rune_a'],
            imageMode: 'random',
            layer: 'world', space: 'world', blend: 'add',
            shape: 'ring', radius: 26, innerRadius: 10,
            interval: 999, burstCount: 18, duration: 2, maxParticles: 24, immediate: true,
            lifeMin: 36, lifeMax: 60, speedMin: 0.4, speedMax: 1.5,
            angleMin: 225, angleMax: 315, gravityY: -0.05, swirl: 0.03,
            scaleStart: 0.6, scaleEnd: 0.14,
            opacityStart: 250, opacityEnd: 0, easing: 'easeOut'
        }, ramp(ELEMENTS.heal)));

        pc.registerPreset('particlebattle_counter_queue', {
            images: ['diamond_a', 'diamond_b', 'star_b'], imageMode: 'random',
            layer: 'world', space: 'world', blend: 'add',
            shape: 'ring', radius: 24, innerRadius: 16,
            interval: 999, burstCount: 8, duration: 2, maxParticles: 12, immediate: true,
            lifeMin: 22, lifeMax: 36, speedMin: 0.2, speedMax: 0.7,
            angleMin: 0, angleMax: 360, swirl: 0.06, gravityY: -0.02,
            scaleStart: 0.55, scaleEnd: 0.12,
            opacityStart: 240, opacityEnd: 0, easing: 'easeOut',
            colorStart: '#f4f4f4', colorMid: '#fad38f', colorEnd: '#e59811', colorMidPoint: 0.35
        });

        pc.registerPreset('particlebattle_counter_execute', {
            images: ['slash_a', 'slash_b', 'diamond_a', 'spark_b'], imageMode: 'random',
            layer: 'world', space: 'world', blend: 'add',
            shape: 'circle', radius: 8,
            interval: 999, burstCount: 11, duration: 2, maxParticles: 16, immediate: true,
            lifeMin: 16, lifeMax: 30, speedMin: 1.2, speedMax: 3.0,
            angleMin: 0, angleMax: 360, damping: 0.9,
            scaleStart: 0.7, scaleEnd: 0.1,
            opacityStart: 250, opacityEnd: 0, easing: 'easeOut',
            colorStart: '#f4f4f4', colorMid: '#fad38f', colorEnd: '#b73a11', colorMidPoint: 0.3
        });

        pc.registerPreset('particlebattle_death_ally', {
            images: ['smoke_a', 'smoke_b', 'mote_a', 'star_b', 'petal_b'], imageMode: 'random',
            layer: 'world', space: 'world', blend: 'add',
            shape: 'circle', radius: 20,
            interval: 999, burstCount: 14, duration: 2, maxParticles: 18, immediate: true,
            lifeMin: 40, lifeMax: 70, speedMin: 0.2, speedMax: 0.9,
            angleMin: 230, angleMax: 310, gravityY: -0.03, waveAmp: 4, waveFreq: 0.06,
            scaleStart: 0.55, scaleEnd: 0.12,
            opacityStart: 190, opacityEnd: 0, easing: 'easeOut',
            colorStart: '#f4f4f4', colorMid: '#d4ddfa', colorEnd: '#637a92', colorMidPoint: 0.4
        });

        pc.registerPreset('particlebattle_death_enemy', {
            images: ['smoke_a', 'smoke_b', 'smoke_c', 'shard_a', 'shard_b', 'mote_b'],
            imageMode: 'random',
            layer: 'world', space: 'world', blend: 'add',
            shape: 'circle', radius: 24,
            interval: 999, burstCount: 26, duration: 2, maxParticles: 32, immediate: true,
            lifeMin: 30, lifeMax: 64, speedMin: 0.5, speedMax: 2.6,
            angleMin: 0, angleMax: 360, damping: 0.95, gravityY: -0.015, swirl: 0.025,
            scaleStart: 0.7, scaleEnd: 0.1,
            opacityStart: 235, opacityEnd: 0, easing: 'easeOut',
            colorStart: '#f4f4f4', colorMid: '#aaafe4', colorEnd: '#1c1f4b', colorMidPoint: 0.35,
            subEmitters: [
                { trigger: 'death', count: 1, probability: 0.3, inheritColor: true,
                  config: { images: ['mote_a', 'mote_b'], blend: 'add',
                            lifeMin: 16, lifeMax: 30, speedMin: 0.1, speedMax: 0.5,
                            angleMin: 0, angleMax: 360, gravityY: -0.03,
                            scaleStart: 0.4, scaleEnd: 0.06,
                            opacityStart: 150, opacityEnd: 0 } }
            ]
        });

        // Counter stance is likewise custom: a persistent ground ring
        // must track the battler bounds/home feet and fade with the
        // state. Registry entry keeps the preset name/preload/metadata
        // truthful; reconcileCounterAuras and
        // startAura(scene, battler, 'counter') own instantiation.
        pc.registerPreset('particlebattle_status_counter', {
            images: ['ring_a'], imageMode: 'random',
            layer: 'world', space: 'world', blend: 'add',
            shape: 'ring', radius: 56, innerRadius: 56,
            interval: 999, burstCount: 0, duration: -1,
            maxParticles: 3,
            lifeMin: COUNTER_AURA_PULSE_PERIOD,
            lifeMax: COUNTER_AURA_PULSE_PERIOD,
            speedMin: 0, speedMax: 0, gravityY: 0,
            scaleStart: 1, scaleEnd: 1,
            opacityStart: 175, opacityEnd: 175,
            colorStart: '#f4f4f4', colorMid: '#ef7d57',
            colorEnd: '#b13e53', colorMidPoint: 0.45
        });

        pc.registerPreset('particlebattle_status_stun', {
            images: ['star_b'], imageMode: 'random',
            layer: 'world', space: 'world', blend: 'normal',
            shape: 'ring', radius: 36, innerRadius: 36,
            interval: 999, burstCount: 0, duration: -1,
            maxParticles: STUN_STAR_COUNT,
            lifeMin: STUN_STAR_PERIOD, lifeMax: STUN_STAR_PERIOD,
            speedMin: 0, speedMax: 0, gravityY: 0,
            scaleStart: 1, scaleEnd: 1,
            opacityStart: 230, opacityEnd: 230,
            colorStart: '#f4f4f4', colorMid: '#ffcd75',
            colorEnd: '#ef7d57', colorMidPoint: 0.45
        });

        // The boss preset is a custom depth-sorted orbit (see
        // createBossRuneAura), not a ParticleCore emitter: rear/front
        // halves must straddle the battler sprite itself. This registry
        // entry keeps the preset name and preview
        // metadata truthful; reconcileBossAmbience owns instantiation.
        pc.registerPreset('particlebattle_boss_ambience', {
            images: ['rune_a'], imageMode: 'random',
            layer: 'world', space: 'world', blend: 'add',
            shape: 'ring', radius: 72, innerRadius: 72,
            interval: 999, burstCount: 0, duration: -1,
            maxParticles: BOSS_RUNE_COUNT,
            lifeMin: BOSS_RUNE_PERIOD, lifeMax: BOSS_RUNE_PERIOD,
            speedMin: 0, speedMax: 0, gravityY: 0,
            scaleStart: 1, scaleEnd: 1,
            opacityStart: 178, opacityEnd: 178,
            colorStart: '#ffcd75', colorMid: '#ffcd75',
            colorEnd: '#ffcd75', colorMidPoint: 0.5
        });

        images = images.concat(['ring_a', 'ring_b', 'ring_flip', 'rune_flip',
            'halo_a', 'halo_b', 'diamond_a', 'diamond_b', 'slash_a', 'slash_b',
            'petal_a', 'petal_b', 'flare_a', 'flare_b']);
        if (typeof pc.preloadImages === 'function') {
            var seen = {};
            var unique = [];
            for (i = 0; i < images.length; i++) {
                if (!seen[images[i]]) { seen[images[i]] = true; unique.push(images[i]); }
            }
            pc.preloadImages(unique);
        }
        _presetsRegistered = true;
        return true;
    }

    // ================================================================
    // Spawn primitives
    // ================================================================
    function burst(scene, presetName, x, y, count, tag, extra) {
        var pc = core();
        if (!pc || typeof pc.createEmitter !== 'function') return null;
        var opts = {
            x: x, y: y, layer: 'world', space: 'world',
            tag: registerTag(scene, tag),
            burstCount: Math.max(1, Math.floor(count)),
            interval: 999, duration: 2, immediate: true,
            maxParticles: Math.max(8, Math.floor(count) + 8)
        };
        if (extra) mergeInto(opts, extra);
        return pc.createEmitter(presetName, opts);
    }

    function ringPulse(scene, x, y, tag, colors, scaleEnd, life, flat) {
        var pc = core();
        if (!pc) return null;
        return pc.spawn({
            images: ['ring_a', 'ring_b'], imageMode: 'random',
            x: x, y: y, layer: 'world', space: 'world', blend: 'add',
            tag: registerTag(scene, tag),
            life: life || 24,
            scaleXStart: 0.25, scaleXEnd: scaleEnd || 1.5,
            scaleYStart: flat ? 0.1 : 0.25,
            scaleYEnd: flat ? (scaleEnd || 1.5) * 0.38 : (scaleEnd || 1.5),
            opacityStart: 210, opacityEnd: 0, easing: 'easeOut',
            colorStart: colors[0], colorMid: colors[1],
            colorEnd: colors[2] || colors[1], colorMidPoint: 0.35
        });
    }

    function flipbookAccent(scene, element, x, y, tag, scale) {
        var pc = core();
        var def = ELEMENTS[element] || ELEMENTS.physical;
        if (!pc || !def.flip) return null;
        return pc.spawn(mergeInto({
            image: def.flip, frameCols: 8, frameRows: 1,
            frameStart: 0, frameEnd: 7, frameMode: 'life',
            x: x, y: y, layer: 'world', space: 'world', blend: def.blend,
            tag: registerTag(scene, tag),
            life: 24, scaleStart: scale || 1.0, scaleEnd: (scale || 1.0) * 1.25,
            opacityStart: 235, opacityEnd: 0, easing: 'easeOut',
            rotMin: -14, rotMax: 14
        }, ramp(def)));
    }

    function stopHandle(handle, killOwned) {
        var pc = core();
        if (handle && handle.bossAura) {
            if (killOwned) destroyBossRuneAura(handle);
            else handle.dying = true;
            return;
        }
        if (handle && (handle.counterAura || handle.stunAura)) {
            if (killOwned) {
                if (handle.stunAura) destroyStunAura(handle);
                else destroyCounterAura(handle);
            }
            else handle.dying = true;
            return;
        }
        if (handle && handle.emitter && pc && typeof pc.stopEmitter === 'function') {
            pc.stopEmitter(handle.emitter, !!killOwned);
        }
    }

    function updateFollowAnchors(scene) {
        var st = sceneState(scene);
        if (!st) return;
        var uid, tag;
        for (uid in st.cast) {
            if (!Object.prototype.hasOwnProperty.call(st.cast, uid)) continue;
            var ch = st.cast[uid];
            var cp = anchorPos(scene, ch.battler, 'chest', true);
            if (ch.anchor.x !== cp.x) ch.anchor.x = cp.x;
            if (ch.anchor.y !== cp.y) ch.anchor.y = cp.y;
            if (st.frame >= ch.nextRingFrame) {
                ch.nextRingFrame = st.frame + CAST_RING_INTERVAL;
                var feet = anchorPos(scene, ch.battler, 'feet', true);
                var cdef = ELEMENTS[ch.element] || ELEMENTS.physical;
                ringPulse(scene, feet.x, feet.y + 2, 'particlebattle:cast', cdef.colors, 1.35, 30, true);
            }
        }
        for (uid in st.auras) {
            if (!Object.prototype.hasOwnProperty.call(st.auras, uid)) continue;
            for (tag in st.auras[uid]) {
                if (!Object.prototype.hasOwnProperty.call(st.auras[uid], tag)) continue;
                var ah = st.auras[uid][tag];
                var ap = anchorPos(scene, ah.battler, ah.anchorName, false);
                if (ah.anchor.x !== ap.x) ah.anchor.x = ap.x;
                if (ah.anchor.y !== ap.y) ah.anchor.y = ap.y;
            }
        }
    }

    // ================================================================
    // Cast charge / release
    // ================================================================
    function castCharge(scene, battler, action) {
        scene = resolveScene(scene);
        var pc = core();
        if (!scene || !battler || !pc) return null;
        if (action && isOptedOut(action, battler)) return null;
        registerPresets();
        var st = sceneState(scene);
        var uid = battlerUid(scene, battler);
        if (st.cast[uid]) return st.cast[uid];

        var element = elementForAction(action, battler);
        var def = ELEMENTS[element];
        var preset = overridePreset(action, battler, 'castfx') ||
            ('particlebattle_' + element + '_cast');
        var pos = anchorPos(scene, battler, 'chest', true);
        var anchor = { x: pos.x, y: pos.y };
        var emitter = pc.createEmitter(preset, {
            x: pos.x, y: pos.y, layer: 'world', space: 'world',
            tag: registerTag(scene, 'particlebattle:cast'),
            follow: anchor
        });
        if (!emitter) return null;
        var handle = {
            emitter: emitter, anchor: anchor, battler: battler,
            element: element, action: action || null,
            nextRingFrame: st.frame + CAST_RING_INTERVAL
        };
        st.cast[uid] = handle;
        _counters.cast++;

        var feet = anchorPos(scene, battler, 'feet', true);
        pc.spawn(mergeInto({
            image: 'rune_flip', frameCols: 8, frameRows: 1,
            frameStart: 0, frameEnd: 7, frameMode: 'life',
            x: feet.x, y: feet.y + 2, layer: 'world', space: 'world', blend: 'add',
            tag: registerTag(scene, 'particlebattle:cast'),
            life: 36, scaleXStart: 1.5, scaleXEnd: 1.7,
            scaleYStart: 0.55, scaleYEnd: 0.62,
            opacityStart: 200, opacityEnd: 0, easing: 'easeOut'
        }, ramp(def)));
        ringPulse(scene, feet.x, feet.y + 2, 'particlebattle:cast', def.colors, 1.35, 30, true);
        playSe(def.se, 34, 96 + Math.floor(Math.random() * 9));
        return handle;
    }

    function releaseCast(scene, battler, action) {
        scene = resolveScene(scene);
        if (!scene || !battler) return false;
        var st = sceneState(scene);
        var uid = battlerUid(scene, battler);
        var handle = st.cast[uid];
        if (!handle) return false;
        delete st.cast[uid];
        stopHandle(handle, false); // live motes finish their convergence

        var element = handle.element || elementForAction(action, battler);
        var def = ELEMENTS[element] || ELEMENTS.physical;
        var pos = anchorPos(scene, battler, 'hand', true);
        burst(scene, 'particlebattle_' + element + '_impact', pos.x, pos.y, 7,
            'particlebattle:cast', { speedMin: 0.6, speedMax: 1.8, lifeMin: 14, lifeMax: 24 });
        ringPulse(scene, pos.x, pos.y, 'particlebattle:cast', def.colors, 0.95, 20, false);
        return true;
    }

    // ================================================================
    // Projectile
    // ================================================================
    function projectile(scene, attacker, target, action, opts) {
        scene = resolveScene(scene);
        var pc = core();
        opts = opts || {};
        if (!scene || !attacker || !target || attacker === target || !pc) return null;
        if (action && isOptedOut(action, attacker)) return null;
        registerPresets();
        var st = sceneState(scene);
        if (st.activeProjectiles >= MAX_PROJECTILES) return null;

        var element = opts.element || elementForAction(action, attacker);
        var def = ELEMENTS[element] || ELEMENTS.physical;
        var preset = opts.preset || overridePreset(action, attacker, 'projectilefx') ||
            ('particlebattle_' + element + '_projectile');
        var start = anchorPos(scene, attacker, 'hand', true);
        var end = anchorPos(scene, target, 'chest', false);
        var dx = end.x - start.x;
        var dy = end.y - start.y;
        var dist = Math.sqrt(dx * dx + dy * dy);
        var duration = Math.floor(clamp(opts.duration || (16 + dist / 26), 18, 36));
        var arc = opts.arc != null ? Number(opts.arc)
            : clamp(dist * 0.16, 14, 64) * (dx >= 0 ? -1 : 1);
        var tag = registerTag(scene, 'particlebattle:projectile');
        var arrived = false;
        var counted = true;
        st.activeProjectiles++;
        _counters.projectile++;

        var particle = pc.spawn(preset, {
            x: start.x, y: start.y, layer: 'world', space: 'world',
            tag: tag, life: duration, easing: 'linear',
            onUpdate: function(p) {
                var t = clamp(p.age / Math.max(1, p.maxLife), 0, 1);
                var e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
                var liveEnd = anchorPos(scene, target, 'chest', false);
                var px = start.x + (liveEnd.x - start.x) * e;
                var py = start.y + (liveEnd.y - start.y) * e;
                var ddx = liveEnd.x - start.x;
                var ddy = liveEnd.y - start.y;
                var len = Math.sqrt(ddx * ddx + ddy * ddy) || 1;
                var lift = Math.sin(e * Math.PI) * arc;
                px += (-ddy / len) * lift;
                py += (ddx / len) * lift;
                var prevX = p.x;
                var prevY = p.y;
                p.x = px;
                p.y = py;
                p.vx = px - prevX;
                p.vy = py - prevY;
                if (Math.abs(p.vx) > 0.01 || Math.abs(p.vy) > 0.01) {
                    p.rotation = Math.atan2(p.vy, p.vx);
                }
                if (!arrived && p.age >= p.maxLife - 1) {
                    arrived = true;
                    // Arrival accent only; damage timing stays with the engine.
                    ringPulse(scene, liveEnd.x, liveEnd.y, 'particlebattle:projectile',
                        def.colors, 0.8, 18, false);
                    flipbookAccent(scene, element, liveEnd.x, liveEnd.y,
                        'particlebattle:projectile', 0.8);
                }
                if (counted && p.age >= p.maxLife - 1) {
                    counted = false;
                    st.activeProjectiles = Math.max(0, st.activeProjectiles - 1);
                }
            }
        });
        if (!particle) {
            st.activeProjectiles = Math.max(0, st.activeProjectiles - 1);
            return null;
        }
        return particle;
    }

    function projectileEligible(action, attacker) {
        if (!action || isOptedOut(action, attacker) || hasLegacyFx(action, attacker)) return false;
        if (isMelee(action, attacker)) return false;
        if (action.type === 'flee' || action.type === 'escape') return false;
        if (isMagical(action, attacker) || isRanged(action, attacker)) return true;
        var element = elementForAction(action, attacker);
        if (element !== 'physical') return true;
        var category = actionCategory(action, attacker);
        return category === 'heal' || category === 'revive';
    }

    function fireProjectilesForAction(scene, action, attacker) {
        if (!projectileEligible(action, attacker)) return 0;
        var targets = (action && Array.isArray(action.targets)) ? action.targets : [];
        if (!targets.length && scene && typeof scene._normalizeActionTargets === 'function') {
            try { targets = scene._normalizeActionTargets(attacker, action) || []; } catch (e) { targets = []; }
        }
        var fired = 0;
        for (var i = 0; i < targets.length; i++) {
            var target = targets[i];
            if (!target || target === attacker) continue;
            if (target.hasFled && target.hasFled()) continue;
            // Dead targets only receive revive projectiles.
            if (isDead(target) && actionCategory(action, attacker) !== 'revive') continue;
            if (projectile(scene, attacker, target, action)) fired++;
        }
        return fired;
    }

    function residueOptedOut(action, attacker) {
        var note = noteOf(actionDbObject(action, attacker));
        return isOptedOut(action, attacker) || /\$noresidue\b/i.test(note);
    }
    function pruneResidue(scene) {
        var st = sceneState(scene), total = 0;
        for (var uid in st.residue) {
            if (!Object.prototype.hasOwnProperty.call(st.residue, uid)) continue;
            st.residue[uid] = st.residue[uid].filter(function(h) {
                return h && h.emitter && h.emitter.active;
            });
            if (!st.residue[uid].length) delete st.residue[uid];
            else total += st.residue[uid].length;
        }
        return total;
    }
    function residue(scene, target, element, kind, action, attacker) {
        scene = resolveScene(scene);
        var pc = core();
        if (!scene || !target || !pc) return null;
        if (action && residueOptedOut(action, attacker)) return null;
        registerPresets();
        var st = sceneState(scene);
        var uid = battlerUid(scene, target);
        if (pruneResidue(scene) >= MAX_RESIDUE_GLOBAL) return null;
        if (!st.residue[uid]) st.residue[uid] = [];
        if (st.residue[uid].length >= MAX_RESIDUE_PER_BATTLER) return null;
        var el = ELEMENTS[element] ? element : 'physical';
        var def = ELEMENTS[el];
        var feet = anchorPos(scene, target, 'feet', false);
        var duration = kind === 'death' ? 420 : (kind === 'status' ? 360 : 300);
        var preset = overridePreset(action, attacker, 'residuefx') ||
            ('particlebattle_' + el + '_residue');
        var tag = registerTag(scene, 'particlebattle:residue:' + el);
        var emitter = pc.createEmitter(preset, {
            x: feet.x, y: feet.y + 3, layer: 'ground', space: 'world', tag: tag,
            duration: duration, interval: kind === 'death' ? 6 : 8,
            burstCount: kind === 'death' ? 3 : 2,
            maxParticles: kind === 'death' ? 52 : 42
        });
        if (!emitter) return null;
        // Ground pool/ring language under the fading emitter.
        pc.spawn(mergeInto({
            images:['ring_a','ring_b'], x:feet.x, y:feet.y + 4,
            layer:'ground', space:'world', blend:def.blend, tag:tag,
            life:duration, scaleXStart:0.45, scaleXEnd:1.55,
            scaleYStart:0.18, scaleYEnd:0.58,
            opacityStart:105, opacityEnd:0, easing:'easeOut', depthSort:true
        }, ramp(def)));
        var handle = {emitter:emitter, battler:target, element:el, kind:kind || 'impact', tag:tag};
        st.residue[uid].push(handle);
        _counters.residue++;
        return handle;
    }
    function stopResidue(scene, battler) {
        scene = resolveScene(scene);
        if (!scene) return;
        var st = sceneState(scene);
        var uid = battler ? battlerUid(scene, battler) : null;
        for (var u in st.residue) {
            if (!Object.prototype.hasOwnProperty.call(st.residue, u)) continue;
            if (uid && u !== uid) continue;
            for (var i = 0; i < st.residue[u].length; i++) stopHandle(st.residue[u][i], true);
            delete st.residue[u];
        }
    }

    // ================================================================
    // Impact / heal
    // ================================================================
    function impact(scene, attacker, target, action, style, hitIndex, totalHits, kind) {
        scene = resolveScene(scene);
        if (!scene || !target || !core()) return null;
        if (action && (isOptedOut(action, attacker) || hasLegacyFx(action, attacker))) return null;
        registerPresets();
        var element = elementForAction(action, attacker);
        var def = ELEMENTS[element] || ELEMENTS.physical;
        var pos = anchorPos(scene, target, 'chest', false);
        var total = Math.max(1, Math.floor(Number(totalHits) || 1));
        var idx = Math.max(0, Math.floor(Number(hitIndex) || 0));
        var scale = 1;
        if (style === 'crit') scale = 1.35;
        else if (style === 'graze') scale = 0.65;
        if (total > 1) scale *= (idx >= total - 1) ? 1.1 : 0.78;
        if (kind === 'status') scale *= 0.7;
        var count = Math.floor(clamp(def.impactCount * scale, 6, 22));
        var preset = overridePreset(action, attacker, 'impactfx') ||
            ('particlebattle_' + element + '_impact');
        var emitter = burst(scene, preset, pos.x, pos.y, count, 'particlebattle:impact', {
            speedMin: 1.0 * scale, speedMax: 3.4 * scale
        });
        if (total === 1 || idx === 0 || idx >= total - 1 || style === 'crit') {
            flipbookAccent(scene, element, pos.x, pos.y, 'particlebattle:impact', 0.72 * scale);
            ringPulse(scene, pos.x, pos.y, 'particlebattle:impact', def.colors,
                1.25 * scale, 22, false);
        }
        if (element === 'physical' && attacker) {
            var from = anchorPos(scene, attacker, 'chest', true);
            var pc = core();
            pc.spawn(mergeInto({
                images: ['slash_a', 'slash_b'], imageMode: 'random',
                x: pos.x, y: pos.y, layer: 'world', space: 'world', blend: 'add',
                tag: registerTag(scene, 'particlebattle:impact'),
                life: 16, scaleStart: 1.15 * scale, scaleEnd: 1.35 * scale,
                opacityStart: 245, opacityEnd: 0, easing: 'easeOut',
                rotation: Math.atan2(pos.y - from.y, pos.x - from.x) * 180 / Math.PI +
                    (Math.random() * 36 - 18)
            }, ramp(def)));
        }
        if (kind === 'status' || total === 1 || idx >= total - 1 || style === 'crit') {
            residue(scene, target, element, kind === 'status' ? 'status' : 'impact', action, attacker);
        }
        _counters.impact++;
        return emitter;
    }

    function healImpact(scene, attacker, target, action, kind) {
        scene = resolveScene(scene);
        if (!scene || !target || !core()) return null;
        if (action && (isOptedOut(action, attacker) || hasLegacyFx(action, attacker))) return null;
        registerPresets();
        var revive = kind === 'revive';
        var pos = anchorPos(scene, target, 'chest', false);
        var emitter = burst(scene,
            revive ? 'particlebattle_revive_impact' : 'particlebattle_heal_impact',
            pos.x, pos.y, revive ? 18 : 13, 'particlebattle:heal');
        var feet = anchorPos(scene, target, 'feet', false);
        ringPulse(scene, feet.x, feet.y + 2, 'particlebattle:heal',
            ELEMENTS.heal.colors, revive ? 1.7 : 1.3, 30, true);
        if (revive) {
            flipbookAccent(scene, 'holy', pos.x, pos.y, 'particlebattle:heal', 1.15);
        }
        residue(scene, target, revive ? 'holy' : 'heal', revive ? 'revive' : 'heal', action, attacker);
        _counters.heal++;
        return emitter;
    }

    // ================================================================
    // Counter-state aura (particlebattle_status_counter)
    // Secondary/state class: slow pulsing red/orange ground ring at
    // the battler's feet. Fake-isometric low top-down ellipse: rear
    // arc behind the battler, front arc over the feet, soft ground
    // glow beneath; border color and size pulse in phase. Ring
    // size/position derive from visible body bounds (width AND
    // height) and pin to the home feet position, so dash, shake and
    // recoil never drag or double-offset the ring. Geometry is
    // smoothed so animation-row bounds changes cannot jitter it.
    // Silent: stance application/counter execution own audio cues.
    // This preset never writes battler sprite state, frame, bitmap
    // or position; BattleSprite switching is untouched by it.
    // ================================================================
    function hasCounterStance(battler) {
        if (!battler) return false;
        var be = battleEngineApi();
        if (be) return be.hasCounterAuraStance(battler);
        if (typeof battler.states === 'function') {
            var optOutStates = battler.states() || [];
            for (var oi = 0; oi < optOutStates.length; oi++) {
                if (/\$nocounteraura(?![\w:])/i.test(
                        noteOf(optOutStates[oi]))) return false;
            }
        }
        if (battler._svStatusTurns) {
            for (var key in battler._svStatusTurns) {
                if (!Object.prototype.hasOwnProperty.call(
                        battler._svStatusTurns, key)) continue;
                if (key.indexOf('counter_stance_') === 0 &&
                        (battler._svStatusTurns[key] || 0) > 0) return true;
            }
        }
        if (typeof battler.states === 'function') {
            var states = battler.states() || [];
            for (var i = 0; i < states.length; i++) {
                var note = noteOf(states[i]);
                if (/\$counter:\s*(?:full|partial)(?![\w])/i.test(note)) {
                    return true;
                }
            }
        }
        return false;
    }

    function counterRingBucket(radiusX) {
        return clamp(Math.round(radiusX / COUNTER_RING_BUCKET_STEP) *
            COUNTER_RING_BUCKET_STEP, 32, 84);
    }

    function counterRingBucketRadiusY(bucket) {
        return Math.max(11, Math.round(bucket * COUNTER_AURA_ISO_RATIO));
    }

    // Evicted bitmaps may still be referenced by aura sprites until
    // their next update reassigns them, so destruction is deferred
    // to the start of updateCounterAuras: every live aura reassigns
    // its bitmaps during that pass, before the frame renders.
    function destroyEvictedCounterRingBitmaps() {
        for (var i = 0; i < _counterRingEvicted.length; i++) {
            var bmp = _counterRingEvicted[i];
            if (bmp._baseTexture &&
                    typeof bmp._baseTexture.destroy === 'function') {
                bmp._baseTexture.destroy();
            }
            if (bmp._canvas) {
                bmp._canvas.width = 0;
                bmp._canvas.height = 0;
            }
            bmp._baseTexture = null;
            bmp._canvas = null;
            bmp._context = null;
        }
        _counterRingEvicted.length = 0;
    }

    // part: 'glow' | 'rear' | 'front'. Rear/front are the two halves
    // of one authored ellipse, drawn as arcs so the battler feet sit
    // inside the ring plane; no texture is cut or reassembled.
    // bucket is a counterRingBucket radius; the caller scales the
    // sprite by exactRadius/bucket so geometry stays exact.
    function counterRingBitmap(bucket, part) {
        var rx = bucket;
        var ry = counterRingBucketRadiusY(bucket);
        var key = rx + ':' + part;
        var hit = _counterRingBitmaps[key];
        if (hit) {
            hit._counterRingLastUse = ++_counterRingUseSeq;
            return hit;
        }
        if (_counterRingBitmapCount >= COUNTER_RING_CACHE_MAX) {
            // True LRU: evict only the least-recently-used owned
            // bitmap (deferred disposal below), never the whole
            // cache. Bucket geometry bounds this to 42 entries in
            // practice, under the 64 cap, so eviction is a guard
            // against future bucket widening, not steady churn.
            var lruKey = null;
            var lruUse = Infinity;
            for (var oldKey in _counterRingBitmaps) {
                if (!Object.prototype.hasOwnProperty.call(
                        _counterRingBitmaps, oldKey)) continue;
                var use = _counterRingBitmaps[oldKey]
                    ._counterRingLastUse || 0;
                if (use < lruUse) { lruUse = use; lruKey = oldKey; }
            }
            if (lruKey != null) {
                _counterRingEvicted.push(_counterRingBitmaps[lruKey]);
                delete _counterRingBitmaps[lruKey];
                _counterRingBitmapCount--;
            }
        }
        var bmp = new Bitmap(rx * 2 + 16, ry * 2 + 16);
        bmp.smooth = true;
        var ctx = bmp._context;
        if (ctx) {
            var cx = rx + 8, cy = ry + 8;
            var i, step, a;
            if (part === 'glow') {
                var fills = [
                    {fx: 1.0, fy: 1.0, color: 'rgba(177,62,83,0.20)'},
                    {fx: 0.74, fy: 0.72, color: 'rgba(239,125,87,0.14)'}
                ];
                for (i = 0; i < fills.length; i++) {
                    ctx.fillStyle = fills[i].color;
                    ctx.beginPath();
                    for (step = 0; step <= 72; step++) {
                        a = step * Math.PI * 2 / 72;
                        var gx = cx + Math.cos(a) * rx * fills[i].fx;
                        var gy = cy + Math.sin(a) * ry * fills[i].fy;
                        if (step === 0) ctx.moveTo(gx, gy);
                        else ctx.lineTo(gx, gy);
                    }
                    ctx.closePath();
                    ctx.fill();
                }
            } else {
                var a0 = part === 'rear' ? Math.PI : 0;
                var a1 = part === 'rear' ? Math.PI * 2 : Math.PI;
                var rings = [
                    {dx: 3, dy: 2, color: 'rgba(239,125,87,0.20)', width: 6},
                    {dx: 0, dy: 0, color: '#b13e53', width: 3},
                    {dx: -4, dy: -2, color: '#ef7d57', width: 1}
                ];
                ctx.lineCap = 'round';
                for (i = 0; i < rings.length; i++) {
                    ctx.strokeStyle = rings[i].color;
                    ctx.lineWidth = rings[i].width;
                    ctx.beginPath();
                    for (step = 0; step <= 48; step++) {
                        a = a0 + (a1 - a0) * step / 48;
                        var px = cx + Math.cos(a) *
                            Math.max(8, rx + rings[i].dx);
                        var py = cy + Math.sin(a) *
                            Math.max(5, ry + rings[i].dy);
                        if (step === 0) ctx.moveTo(px, py);
                        else ctx.lineTo(px, py);
                    }
                    ctx.stroke();
                }
            }
        }
        if (bmp._setDirty) bmp._setDirty();
        bmp._counterRingLastUse = ++_counterRingUseSeq;
        _counterRingBitmaps[key] = bmp;
        _counterRingBitmapCount++;
        return bmp;
    }

    function createCounterAura(scene, battler, manual) {
        var spr = spriteFor(scene, battler);
        var parent = (spr && spr.parent) || scene._battleField || scene;
        if (!parent || typeof Sprite === 'undefined') return null;
        var rear = new Sprite();
        var front = new Sprite();
        rear._counterAuraLayer = 'rear';
        front._counterAuraLayer = 'front';
        var blend = (typeof PIXI !== 'undefined' && PIXI.BLEND_MODES) ?
            PIXI.BLEND_MODES.ADD : 1;
        function groundSprite(layer, additive) {
            var sp = new Sprite();
            sp.anchor.set(0.5, 0.5);
            // Rings use normal blend: additive red/orange
            // washes to pale white over bright battlebacks and the
            // stance stops reading. Only the glow is additive.
            sp.blendMode = additive ? blend : 0;
            sp.opacity = 0;
            layer.addChild(sp);
            return sp;
        }
        var glow = groundSprite(rear, true);
        var rearRing = groundSprite(rear, false);
        var frontRing = groundSprite(front, false);
        parent.addChild(rear);
        parent.addChild(front);
        return {
            counterAura: true,
            battler: battler,
            manual: !!manual,
            rear: rear, front: front,
            glow: glow, rearRing: rearRing, frontRing: frontRing,
            age: 0, fade: 0, dying: false, destroyed: false,
            geometryReady: false,
            centerX: 0, centerY: 0, feetY: 0,
            radiusX: 0, radiusY: 0,
            bodyWidth: 0, bodyHeight: 0,
            pulse: 0, pulseOpacity: 0, visibleTicks: 0, borderTint: 0xffffff,
            _layerParent: null, _layerSprite: null,
            _layerRearIndex: -1, _layerFrontIndex: -1, _layerSprIndex: -1
        };
    }

    function destroyCounterAura(handle) {
        if (!handle || handle.destroyed) return;
        handle.destroyed = true;
        clearAuraLayerCache(handle);
        var layers = [handle.rear, handle.front];
        for (var i = 0; i < layers.length; i++) {
            var layer = layers[i];
            if (!layer) continue;
            if (layer.parent) layer.parent.removeChild(layer);
            while (layer.children && layer.children.length) {
                layer.removeChild(layer.children[0]);
            }
        }
    }

    function ensureCounterAuraLayers(scene, handle) {
        return ensureAuraLayers(scene, handle);
    }

    function updateCounterAura(scene, handle, uid, st) {
        if (!handle || handle.destroyed) return false;
        handle.age++;
        var targetFade = handle.dying ? 0 : 1;
        var step = 1 / COUNTER_AURA_FADE_FRAMES;
        handle.fade = clamp(handle.fade +
            (targetFade > handle.fade ? step : -step), 0, 1);
        if (handle.dying && handle.fade <= 0) {
            destroyCounterAura(handle);
            return false;
        }
        // Dash hide: full update continues (fade/geometry/pulse)
        // so restore is seamless; only the layers are invisible.
        setAuraLayerVisible(handle, !auraSuppressed(st, uid));
        var spr = ensureCounterAuraLayers(scene, handle);
        var bounds = null;
        if (spr && window.DoctrineCore && DoctrineCore.anchor &&
                DoctrineCore.anchor.battlerBounds) {
            try { bounds = DoctrineCore.anchor.battlerBounds(spr); }
            catch (e) { bounds = null; }
        }
        // Dynamic feet geometry from visible bounds. Center/feet are
        // rebased onto the sprite home position (_targetX/_targetY):
        // bounds already include dash/shake/recoil through spr.x/y,
        // so adding those offsets again would double-displace the
        // ring, and a ground ring must stay planted while the
        // battler dashes out to counter and returns.
        var targetCenterX, targetFeetY, bodyW, bodyH;
        if (bounds && spr) {
            var homeX = spr._targetX != null ? spr._targetX :
                spr.x - (spr._dashOffsetX || 0);
            var homeY = spr._targetY != null ? spr._targetY :
                spr.y - (spr._dashOffsetY || 0);
            targetCenterX = homeX + (bounds.centerX - spr.x);
            targetFeetY = homeY + (bounds.bottom - spr.y);
            bodyW = bounds.width;
            bodyH = bounds.height;
        } else {
            var pos = anchorPos(scene, handle.battler, 'feet', false);
            targetCenterX = pos.x;
            targetFeetY = pos.y;
            bodyW = 72;
            bodyH = 96;
        }
        var targetRadiusX = clamp(
            Math.max(bodyW * 0.78, bodyH * 0.44), 32, 84);
        var targetRadiusY = Math.max(11,
            targetRadiusX * COUNTER_AURA_ISO_RATIO);
        var targetCenterY = targetFeetY - clamp(bodyH * 0.04, 2, 6);
        if (!handle.geometryReady) {
            handle.centerX = targetCenterX;
            handle.centerY = targetCenterY;
            handle.feetY = targetFeetY;
            handle.radiusX = targetRadiusX;
            handle.radiusY = targetRadiusY;
            handle.geometryReady = true;
        } else {
            // Smoothed: row switches (idle/status/damage/casting)
            // change alpha bounds; the planted ring eases to the new
            // measure instead of jittering frame to frame.
            handle.centerX += (targetCenterX - handle.centerX) * 0.16;
            handle.centerY += (targetCenterY - handle.centerY) * 0.12;
            handle.feetY += (targetFeetY - handle.feetY) * 0.12;
            handle.radiusX += (targetRadiusX - handle.radiusX) * 0.08;
            handle.radiusY += (targetRadiusY - handle.radiusY) * 0.08;
        }
        handle.bodyWidth = bodyW;
        handle.bodyHeight = bodyH;
        var dimFactor = 1;
        if (spr && spr.opacity != null && spr.opacity < 255 &&
                !(spr._flashTimer > 0)) {
            dimFactor = Math.max(0.35, spr.opacity / 255);
        }
        var ringBucket = counterRingBucket(handle.radiusX);
        var ringBucketRadiusY = counterRingBucketRadiusY(ringBucket);
        var glowBitmap = counterRingBitmap(ringBucket, 'glow');
        var rearBitmap = counterRingBitmap(ringBucket, 'rear');
        var frontBitmap = counterRingBitmap(ringBucket, 'front');
        if (handle.glow.bitmap !== glowBitmap) {
            handle.glow.bitmap = glowBitmap;
        }
        if (handle.rearRing.bitmap !== rearBitmap) {
            handle.rearRing.bitmap = rearBitmap;
        }
        if (handle.frontRing.bitmap !== frontBitmap) {
            handle.frontRing.bitmap = frontBitmap;
        }
        // Slow breath: 150f period, small radius swell, opacity
        // swell in phase. No separate expanding pulse ring.
        var pulse = 0.5 + 0.5 * Math.sin(
            handle.age * Math.PI * 2 / COUNTER_AURA_PULSE_PERIOD -
            Math.PI / 2);
        handle.pulse = pulse;
        var scale = 0.94 + pulse * 0.12;
        // Bucket correction: authored bucket radius scaled to the
        // exact smoothed radius (within ~6% of 1), composed with
        // the pulse swell the sprite already carried.
        var scaleX = scale * handle.radiusX / ringBucket;
        var scaleY = scale * handle.radiusY / ringBucketRadiusY;
        var glow = handle.glow;
        var rearRing = handle.rearRing;
        var frontRing = handle.frontRing;
        if (glow.x !== handle.centerX) glow.x = handle.centerX;
        if (glow.y !== handle.centerY) glow.y = handle.centerY;
        if (glow.scale.x !== scaleX) glow.scale.x = scaleX;
        if (glow.scale.y !== scaleY) glow.scale.y = scaleY;
        if (rearRing.x !== handle.centerX) rearRing.x = handle.centerX;
        if (rearRing.y !== handle.centerY) rearRing.y = handle.centerY;
        if (rearRing.scale.x !== scaleX) rearRing.scale.x = scaleX;
        if (rearRing.scale.y !== scaleY) rearRing.scale.y = scaleY;
        if (frontRing.x !== handle.centerX) frontRing.x = handle.centerX;
        if (frontRing.y !== handle.centerY) frontRing.y = handle.centerY;
        if (frontRing.scale.x !== scaleX) frontRing.scale.x = scaleX;
        if (frontRing.scale.y !== scaleY) frontRing.scale.y = scaleY;
        var glowOpacity = Math.round(
            (18 + pulse * 22) * handle.fade * dimFactor);
        if (glow.opacity !== glowOpacity) glow.opacity = glowOpacity;
        var rearOpacity = Math.round(
            (78 + pulse * 54) * handle.fade * dimFactor);
        if (rearRing.opacity !== rearOpacity) {
            rearRing.opacity = rearOpacity;
        }
        var frontOpacity = Math.round(
            (92 + pulse * 66) * handle.fade * dimFactor);
        if (frontRing.opacity !== frontOpacity) {
            frontRing.opacity = frontOpacity;
        }
        handle.pulseOpacity = handle.frontRing.opacity;
        // Border color pulse: deep red at rest to bright orange at
        // peak, in phase with the size swell. Tint multiplies the
        // authored red/orange arcs without redrawing bitmaps.
        var borderR = Math.round(205 + pulse * 50);
        var borderG = Math.round(118 + pulse * 82);
        var borderB = Math.round(118 + pulse * 42);
        handle.borderTint = (borderR << 16) | (borderG << 8) | borderB;
        if (rearRing.tint !== handle.borderTint) {
            rearRing.tint = handle.borderTint;
        }
        if (frontRing.tint !== handle.borderTint) {
            frontRing.tint = handle.borderTint;
        }

        return true;
    }

    function updateCounterAuras(scene) {
        destroyEvictedCounterRingBitmaps();
        var st = sceneState(scene);
        if (!st) return;
        for (var uid in st.counter) {
            if (!Object.prototype.hasOwnProperty.call(st.counter, uid)) {
                continue;
            }
            if (!updateCounterAura(scene, st.counter[uid], uid, st)) {
                delete st.counter[uid];
            }
        }
    }

    function startCounterAura(scene, battler, manual) {
        scene = resolveScene(scene);
        if (!scene || !battler || !core()) return null;
        registerPresets();
        var st = sceneState(scene);
        var uid = battlerUid(scene, battler);
        var existing = st.counter[uid];
        if (existing && !existing.dying) {
            if (!manual) existing.manual = false;
            return existing;
        }
        if (existing) {
            destroyCounterAura(existing);
            delete st.counter[uid];
        }
        var count = 0;
        for (var key in st.counter) {
            if (Object.prototype.hasOwnProperty.call(st.counter, key)) {
                count++;
            }
        }
        if (count >= MAX_COUNTER_AURAS) return null;
        var handle = createCounterAura(scene, battler, manual);
        if (!handle) return null;
        st.counter[uid] = handle;
        return handle;
    }

    function stopCounterAuras(scene, battler, immediate) {
        scene = resolveScene(scene);
        if (!scene) return;
        var st = sceneState(scene);
        var uid = battler ? battlerUid(scene, battler) : null;
        for (var key in st.counter) {
            if (!Object.prototype.hasOwnProperty.call(st.counter, key)) {
                continue;
            }
            if (uid && key !== uid) continue;
            stopHandle(st.counter[key], !!immediate);
            if (immediate) delete st.counter[key];
        }
        if (immediate && !uid) st.counter = {};
    }

    function reconcileCounterAuras(scene, battlersArg) {
        scene = resolveScene(scene);
        if (!scene || !core()) return;
        registerPresets();
        var st = sceneState(scene);
        var battlers = battlersArg || allBattlers(scene);
        var desired = {};
        var i;
        if (scene._phase !== 'end') {
            for (i = 0; i < battlers.length; i++) {
                if (isAlive(battlers[i]) &&
                        hasCounterStance(battlers[i])) {
                    desired[battlerUid(scene, battlers[i])] = battlers[i];
                }
            }
        }
        for (var uid in st.counter) {
            if (!Object.prototype.hasOwnProperty.call(st.counter, uid)) {
                continue;
            }
            var handle = st.counter[uid];
            if (desired[uid]) {
                handle.manual = false;
                handle.dying = false;
            } else if (!handle.manual) {
                handle.dying = true;
            }
        }
        for (uid in desired) {
            if (!Object.prototype.hasOwnProperty.call(desired, uid)) {
                continue;
            }
            if (!st.counter[uid]) {
                startCounterAura(scene, desired[uid], false);
            }
        }
    }


    // ================================================================
    // Stun stars (particlebattle_status_stun)
    // Four whole glowing egg-yellow stars orbit the head slowly on
    // a fake-3D ellipse, each trailing a short narrowing ribbon
    // sampled along a quadratic Bezier arc behind it. Like boss
    // runes, rear/front halves straddle the battler sprite: rear
    // stars remain visible at reduced scale/opacity, then recover
    // toward the front half. Each star also spins clockwise on its
    // own axis. On disappear the stars pop inside this preset:
    // staggered swell, twist, collapse, trail sucked in. Head
    // center/radii derive from visible alpha bounds (sprite height
    // positions the orbit dynamically).
    // ================================================================
    function hasStunStatus(battler) {
        if (!battler) return false;
        var be = battleEngineApi();
        if (be) return be.hasStunStatus(battler);
        if (typeof battler.states === 'function') {
            var states = battler.states() || [];
            for (var oi = 0; oi < states.length; oi++) {
                if (/\$nostunstars(?![\w:])/i.test(noteOf(states[oi]))) {
                    return false;
                }
            }
        }
        if (battler.hasSvStatus && battler.hasSvStatus('stun')) return true;
        if (typeof battler.states === 'function') {
            var list = battler.states() || [];
            for (var i = 0; i < list.length; i++) {
                if (/\$stun(?![\w:])/i.test(noteOf(list[i]))) return true;
            }
        }
        return false;
    }

    function stunStarBitmap() {
        if (_stunStarBitmap) return _stunStarBitmap;
        var bmp = new Bitmap(28, 28);
        bmp.smooth = true;
        var ctx = bmp._context;
        if (ctx) {
            // Reference form: a whole five-point egg-yellow star
            // with a soft yolk glow and pale core. Never
            // cut/reassembled.
            if (ctx.createRadialGradient) {
                var glow = ctx.createRadialGradient(14, 14, 1, 14, 14, 14);
                glow.addColorStop(0, 'rgba(255,224,102,0.55)');
                glow.addColorStop(0.45, 'rgba(255,201,60,0.26)');
                glow.addColorStop(1, 'rgba(255,201,60,0)');
                ctx.fillStyle = glow;
                ctx.fillRect(0, 0, 28, 28);
            }
            function star(cx, cy, outer, inner, color) {
                ctx.fillStyle = color;
                ctx.beginPath();
                for (var i = 0; i < 10; i++) {
                    var a = -Math.PI / 2 + i * Math.PI / 5;
                    var r = i % 2 === 0 ? outer : inner;
                    var x = cx + Math.cos(a) * r;
                    var y = cy + Math.sin(a) * r;
                    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
                }
                ctx.closePath();
                ctx.fill();
            }
            star(14, 14, 10.5, 4.6, '#f2b705');
            star(14, 14, 8.8, 3.8, '#ffd23f');
            star(14, 14, 4.4, 1.9, '#fff3b0');
        }
        if (bmp._setDirty) bmp._setDirty();
        _stunStarBitmap = bmp;
        return bmp;
    }

    function stunTrailBitmap() {
        if (_stunTrailBitmap) return _stunTrailBitmap;
        var bmp = new Bitmap(8, 8);
        bmp.smooth = true;
        var ctx = bmp._context;
        if (ctx) {
            // Soft egg-yellow disc; per-sample scale narrows the
            // Bezier trail from head to tail.
            ctx.fillStyle = 'rgba(255,201,60,0.42)';
            ctx.beginPath();
            ctx.arc(4, 4, 3.8, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#ffd23f';
            ctx.beginPath();
            ctx.arc(4, 4, 2.35, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#fff3b0';
            ctx.beginPath();
            ctx.arc(4, 4, 1.05, 0, Math.PI * 2);
            ctx.fill();
        }
        if (bmp._setDirty) bmp._setDirty();
        _stunTrailBitmap = bmp;
        return bmp;
    }

    function createStunAura(scene, battler, manual) {
        var spr = spriteFor(scene, battler);
        var parent = (spr && spr.parent) || scene._battleField || scene;
        if (!parent || typeof Sprite === 'undefined') return null;
        var rear = new Sprite();
        var front = new Sprite();
        rear._stunAuraLayer = 'rear';
        front._stunAuraLayer = 'front';
        var stars = [];
        var trails = [];
        var bitmap = stunStarBitmap();
        var trailBitmap = stunTrailBitmap();
        var i, j, sprite;
        for (i = 0; i < STUN_STAR_COUNT; i++) {
            for (j = 0; j < STUN_STAR_TRAIL_SAMPLES; j++) {
                sprite = new Sprite(trailBitmap);
                sprite.anchor.set(0.5, 0.5);
                sprite.opacity = 0;
                sprite.visible = false;
                rear.addChild(sprite);
                trails.push({
                    sprite: sprite, starIndex: i,
                    t: j / (STUN_STAR_TRAIL_SAMPLES - 1),
                    depth: 0, front: false
                });
            }
            sprite = new Sprite(bitmap);
            sprite.anchor.set(0.5, 0.5);
            sprite.opacity = 0;
            sprite.visible = false;
            rear.addChild(sprite);
            stars.push({
                sprite: sprite,
                phase: i * Math.PI * 2 / STUN_STAR_COUNT,
                spinPhase: i * Math.PI / 2,
                depth: 0, behind: true, front: false
            });
        }
        parent.addChild(rear);
        parent.addChild(front);
        return {
            stunAura: true, battler: battler, manual: !!manual,
            rear: rear, front: front, layer: front,
            stars: stars, trails: trails,
            age: 0, angle: 0, spinAngle: 0,
            fade: 0, dying: false, popAge: 0, destroyed: false,
            geometryReady: false, centerX: 0, centerY: 0,
            radiusX: 0, radiusY: 0, bodyWidth: 0, bodyHeight: 0,
            visibleStars: 0, behindStars: 0, frontStars: 0,
            _layerParent: null, _layerSprite: null,
            _layerRearIndex: -1, _layerFrontIndex: -1, _layerSprIndex: -1
        };
    }

    function destroyStunAura(handle) {
        if (!handle || handle.destroyed) return;
        handle.destroyed = true;
        clearAuraLayerCache(handle);
        var layers = [handle.rear, handle.front];
        for (var i = 0; i < layers.length; i++) {
            var layer = layers[i];
            if (!layer) continue;
            if (layer.parent) layer.parent.removeChild(layer);
            while (layer.children && layer.children.length) {
                layer.removeChild(layer.children[0]);
            }
        }
        handle.stars = [];
        handle.trails = [];
    }

    function ensureStunLayers(scene, handle) {
        return ensureAuraLayers(scene, handle);
    }

    function placeStunOrbitSprite(handle, item, front) {
        if (front === item.front) return;
        item.front = front;
        var from = front ? handle.rear : handle.front;
        var to = front ? handle.front : handle.rear;
        if (item.sprite.parent === from) from.removeChild(item.sprite);
        to.addChild(item.sprite);
    }

    function updateStunAura(scene, handle, uid, st) {
        if (!handle || handle.destroyed) return false;
        handle.age++;
        // Dash hide: orbit/pop keep advancing while invisible.
        setAuraLayerVisible(handle, !auraSuppressed(st, uid));
        if (handle.dying) {
            // Disappear pop, inside this preset: stars swell,
            // twist, and collapse staggered; no separate preset.
            handle.popAge++;
            if (handle.popAge > STUN_STAR_POP_FRAMES +
                    STUN_STAR_POP_STAGGER * (STUN_STAR_COUNT - 1)) {
                destroyStunAura(handle);
                return false;
            }
        } else if (handle.fade < 1) {
            handle.fade = clamp(handle.fade +
                1 / STUN_STAR_FADE_FRAMES, 0, 1);
        }
        var spr = ensureStunLayers(scene, handle);
        var bounds = null;
        if (spr && window.DoctrineCore && DoctrineCore.anchor &&
                DoctrineCore.anchor.battlerBounds) {
            try { bounds = DoctrineCore.anchor.battlerBounds(spr); }
            catch (e) { bounds = null; }
        }
        var targetX, targetY, bodyW, bodyH;
        if (bounds) {
            bodyW = bounds.width;
            bodyH = bounds.height;
            targetX = bounds.centerX;
            // Head orbit sits just inside the visible top, scaled
            // by sprite height so tall/short battlers differ.
            targetY = bounds.top + clamp(bodyH * 0.10, 6, 18);
        } else {
            var pos = anchorPos(scene, handle.battler, 'head', false);
            targetX = pos.x; targetY = pos.y;
            bodyW = 72; bodyH = 96;
        }
        var targetRadiusX = clamp(
            Math.max(bodyW * 0.58, bodyH * 0.30), 24, 54);
        var targetRadiusY = Math.max(7, targetRadiusX * 0.28);
        if (!handle.geometryReady) {
            handle.centerX = targetX;
            handle.centerY = targetY;
            handle.radiusX = targetRadiusX;
            handle.radiusY = targetRadiusY;
            handle.geometryReady = true;
        } else {
            handle.centerX += (targetX - handle.centerX) * 0.22;
            handle.centerY += (targetY - handle.centerY) * 0.22;
            handle.radiusX += (targetRadiusX - handle.radiusX) * 0.10;
            handle.radiusY += (targetRadiusY - handle.radiusY) * 0.10;
        }
        handle.bodyWidth = bodyW;
        handle.bodyHeight = bodyH;
        handle.angle += Math.PI * 2 / STUN_STAR_PERIOD;
        // Separate clockwise self-spin. Positive screen-space
        // rotation is clockwise; phase offsets keep stars distinct.
        handle.spinAngle = (handle.spinAngle +
            Math.PI * 2 / STUN_STAR_SPIN_PERIOD) % (Math.PI * 2);
        handle.visibleStars = 0;
        handle.behindStars = 0;
        handle.frontStars = 0;
        var i, item, angle, sin, depth, front, scale;
        var pop, popScale, popOpacity, trailShrink;
        for (i = 0; i < handle.stars.length; i++) {
            item = handle.stars[i];
            angle = handle.angle + item.phase;
            sin = Math.sin(angle);
            depth = (sin + 1) * 0.5;
            front = sin >= 0;
            item.depth = depth;
            item.behind = !front;
            // Per-star pop progress on disappear (0 while alive).
            pop = handle.dying ? clamp((handle.popAge -
                i * STUN_STAR_POP_STAGGER) / STUN_STAR_POP_FRAMES,
                0, 1) : 0;
            if (pop <= 0) {
                popScale = 1; popOpacity = 1; trailShrink = 1;
            } else if (pop < 0.35) {
                // Swell to 1.5x.
                popScale = 1 + 0.5 * Math.sin(
                    pop / 0.35 * Math.PI * 0.5);
                popOpacity = 1;
                trailShrink = 1 - pop * 0.8;
            } else {
                // Collapse to nothing, opacity trailing the scale.
                var collapse = (pop - 0.35) / 0.65;
                popScale = 1.5 * (1 - collapse * collapse);
                popOpacity = pop < 0.5 ? 1 :
                    1 - Math.pow((pop - 0.5) / 0.5, 1.5);
                trailShrink = Math.max(0, 0.72 - collapse * 0.72);
            }
            item.pop = pop;
            item.trailShrink = trailShrink;
            placeStunOrbitSprite(handle, item, front);
            var starX = handle.centerX +
                Math.cos(angle) * handle.radiusX;
            var starY = handle.centerY + sin * handle.radiusY;
            if (item.sprite.x !== starX) item.sprite.x = starX;
            if (item.sprite.y !== starY) item.sprite.y = starY;
            // Boss-rune depth language, gentler for stars: rear
            // center is smaller/dimmer, then scale and opacity
            // recover continuously through the side crossings into
            // the front half. Rear stars never vanish outright.
            scale = (0.66 + depth * 0.44) * popScale;
            if (item.sprite.scale.x !== scale) item.sprite.scale.x = scale;
            if (item.sprite.scale.y !== scale) item.sprite.scale.y = scale;
            var starRotation = handle.spinAngle + item.spinPhase +
                pop * pop * 1.2;
            if (item.sprite.rotation !== starRotation) {
                item.sprite.rotation = starRotation;
            }
            var starOpacity = Math.round(
                (118 + depth * 137) * handle.fade * popOpacity);
            if (item.sprite.opacity !== starOpacity) {
                item.sprite.opacity = starOpacity;
            }
            var starVisible = starOpacity > 0 && scale > 0.01;
            if (item.sprite.visible !== starVisible) {
                item.sprite.visible = starVisible;
            }
            if (item.behind) handle.behindStars++;
            else handle.frontStars++;
            if (item.sprite.visible) handle.visibleStars++;
        }
        // Short narrowing trails: samples along a quadratic Bezier
        // from the star (P0) through a control point pushed out to
        // hug the ellipse (P1) to the orbit point one trail-arc
        // behind (P2). Sample scale/opacity narrow toward the tail;
        // depth follows each sample's own orbit angle.
        for (i = 0; i < handle.trails.length; i++) {
            item = handle.trails[i];
            var star = handle.stars[item.starIndex];
            angle = handle.angle + star.phase;
            var arc = STUN_STAR_TRAIL_ARC * star.trailShrink;
            var ctrlPush = 2 - Math.cos(arc * 0.5);
            var tailAngle = angle - arc;
            var midAngle = angle - arc * 0.5;
            var p0x = handle.centerX +
                Math.cos(angle) * handle.radiusX;
            var p0y = handle.centerY +
                Math.sin(angle) * handle.radiusY;
            var p1x = handle.centerX + Math.cos(midAngle) *
                handle.radiusX * ctrlPush;
            var p1y = handle.centerY + Math.sin(midAngle) *
                handle.radiusY * ctrlPush;
            var p2x = handle.centerX +
                Math.cos(tailAngle) * handle.radiusX;
            var p2y = handle.centerY +
                Math.sin(tailAngle) * handle.radiusY;
            var t = item.t;
            var u = 1 - t;
            var sampleAngle = angle - arc * t;
            sin = Math.sin(sampleAngle);
            depth = (sin + 1) * 0.5;
            front = sin >= 0;
            item.depth = depth;
            placeStunOrbitSprite(handle, item, front);
            var trailX = u * u * p0x + 2 * u * t * p1x +
                t * t * p2x;
            var trailY = u * u * p0y + 2 * u * t * p1y +
                t * t * p2y;
            if (item.sprite.x !== trailX) item.sprite.x = trailX;
            if (item.sprite.y !== trailY) item.sprite.y = trailY;
            scale = (0.85 + depth * 0.45) *
                (Math.pow(u, 0.8) * 0.92 + 0.08) *
                star.trailShrink;
            if (item.sprite.scale.x !== scale) item.sprite.scale.x = scale;
            if (item.sprite.scale.y !== scale) item.sprite.scale.y = scale;
            var trailOpacity = Math.round(
                (96 + depth * 104) * (1 - t * 0.85) *
                handle.fade * star.trailShrink);
            if (item.sprite.opacity !== trailOpacity) {
                item.sprite.opacity = trailOpacity;
            }
            var trailVisible = trailOpacity > 0 && scale > 0.02;
            if (item.sprite.visible !== trailVisible) {
                item.sprite.visible = trailVisible;
            }
        }
        return true;
    }

    function updateStunAuras(scene) {
        var st = sceneState(scene);
        if (!st) return;
        for (var uid in st.stun) {
            if (!Object.prototype.hasOwnProperty.call(st.stun, uid)) continue;
            if (!updateStunAura(scene, st.stun[uid], uid, st)) {
                delete st.stun[uid];
            }
        }
    }

    function startStunAura(scene, battler, manual) {
        scene = resolveScene(scene);
        if (!scene || !battler || !core()) return null;
        registerPresets();
        var st = sceneState(scene);
        var uid = battlerUid(scene, battler);
        var existing = st.stun[uid];
        if (existing && !existing.dying) {
            if (!manual) existing.manual = false;
            return existing;
        }
        if (existing) {
            destroyStunAura(existing);
            delete st.stun[uid];
        }
        var count = 0;
        for (var key in st.stun) {
            if (Object.prototype.hasOwnProperty.call(st.stun, key)) count++;
        }
        if (count >= MAX_STUN_AURAS) return null;
        var handle = createStunAura(scene, battler, manual);
        if (!handle) return null;
        st.stun[uid] = handle;
        return handle;
    }

    function stopStunAuras(scene, battler, immediate) {
        scene = resolveScene(scene);
        if (!scene) return;
        var st = sceneState(scene);
        var uid = battler ? battlerUid(scene, battler) : null;
        for (var key in st.stun) {
            if (!Object.prototype.hasOwnProperty.call(st.stun, key)) continue;
            if (uid && key !== uid) continue;
            stopHandle(st.stun[key], !!immediate);
            if (immediate) delete st.stun[key];
        }
        if (immediate && !uid) st.stun = {};
    }

    function reconcileStunAuras(scene, battlersArg) {
        scene = resolveScene(scene);
        if (!scene || !core()) return;
        registerPresets();
        var st = sceneState(scene);
        var battlers = battlersArg || allBattlers(scene);
        var desired = {};
        if (scene._phase !== 'end') {
            for (var i = 0; i < battlers.length; i++) {
                if (isAlive(battlers[i]) && hasStunStatus(battlers[i])) {
                    desired[battlerUid(scene, battlers[i])] = battlers[i];
                }
            }
        }
        for (var uid in st.stun) {
            if (!Object.prototype.hasOwnProperty.call(st.stun, uid)) continue;
            var handle = st.stun[uid];
            if (desired[uid]) {
                handle.manual = false;
                handle.dying = false;
            } else if (!handle.manual) {
                handle.dying = true;
            }
        }
        for (uid in desired) {
            if (!Object.prototype.hasOwnProperty.call(desired, uid)) continue;
            if (!st.stun[uid]) startStunAura(scene, desired[uid], false);
        }
    }

    // ================================================================
    // Status auras
    // ================================================================
    function desiredAuraTags(battler) {
        var found = {};
        var i;
        if (battler._svStatusTurns) {
            for (var key in battler._svStatusTurns) {
                if (!Object.prototype.hasOwnProperty.call(battler._svStatusTurns, key)) continue;
                if ((battler._svStatusTurns[key] || 0) <= 0) continue;
                var tag = key.indexOf('counter_stance_') === 0 ? 'counter' : key;
                if (STATUS_AURAS[tag] && tag !== 'stun') found[tag] = true;
            }
        }
        if (typeof battler.states === 'function') {
            var states = battler.states() || [];
            for (i = 0; i < states.length; i++) {
                var note = noteOf(states[i]);
                if (!note) continue;
                if (/\$counter:(?:full|partial)/i.test(note)) found.counter = true;
                for (var t in STATUS_AURAS) {
                    if (!Object.prototype.hasOwnProperty.call(STATUS_AURAS, t) || t === 'counter' || t === 'stun') continue;
                    if (new RegExp('\\$' + t + '(?![\\w:])', 'i').test(note)) found[t] = true;
                }
            }
        }
        var tags = [];
        for (var k in found) {
            if (Object.prototype.hasOwnProperty.call(found, k)) tags.push(k);
        }
        tags.sort(function(a, b) {
            return STATUS_AURAS[b].priority - STATUS_AURAS[a].priority;
        });
        return tags.slice(0, MAX_AURAS_PER_BATTLER);
    }

    function startAura(scene, battler, tag) {
        scene = resolveScene(scene);
        var pc = core();
        if (!scene || !battler || !pc || !STATUS_AURAS[tag]) return null;
        if (tag === 'counter') {
            return startCounterAura(scene, battler,
                !hasCounterStance(battler));
        }
        if (tag === 'stun') {
            return startStunAura(scene, battler, !hasStunStatus(battler));
        }
        registerPresets();
        var st = sceneState(scene);
        var uid = battlerUid(scene, battler);
        if (!st.auras[uid]) st.auras[uid] = {};
        if (st.auras[uid][tag]) return st.auras[uid][tag];
        var def = STATUS_AURAS[tag];
        var pos = anchorPos(scene, battler, def.anchor, false);
        var anchor = { x: pos.x, y: pos.y };
        // Started mid-dash: register the handle suspended with no
        // emitter; dash restore creates it (resumeGenericAura).
        var suppressed = auraSuppressed(st, uid);
        var emitter = suppressed ? null :
            pc.createEmitter('particlebattle_status_' + tag, {
                x: pos.x, y: pos.y, layer: 'world', space: 'world',
                tag: registerTag(scene, 'particlebattle:aura:' + tag),
                follow: anchor
            });
        if (!suppressed && !emitter) return null;
        var handle = {
            emitter: emitter, anchor: anchor, battler: battler,
            tag: tag, anchorName: def.anchor,
            _dashSuspended: suppressed
        };
        st.auras[uid][tag] = handle;
        var statusElement = {poison:'poison',regen:'heal',fury:'fire',haste:'air',slow:'water',blind:'shadow',silence:'shadow'}[tag];
        if (statusElement) residue(scene, battler, statusElement, 'status', null, null);
        return handle;
    }

    function stopAura(scene, battler, tag) {
        scene = resolveScene(scene);
        if (!scene || !battler) return false;
        if (tag === 'stun') {
            var stunState = sceneState(scene);
            var stunUid = battlerUid(scene, battler);
            if (!stunState.stun[stunUid]) return false;
            stopStunAuras(scene, battler, false);
            return true;
        }
        if (tag === 'counter') {
            var counterState = sceneState(scene);
            var counterUid = battlerUid(scene, battler);
            if (!counterState.counter[counterUid]) return false;
            stopCounterAuras(scene, battler, false);
            return true;
        }
        var st = sceneState(scene);
        var uid = battlerUid(scene, battler);
        if (!st.auras[uid] || !st.auras[uid][tag]) return false;
        stopHandle(st.auras[uid][tag], true);
        delete st.auras[uid][tag];
        return true;
    }

    function stopAuras(scene, battler) {
        scene = resolveScene(scene);
        if (!scene) return;
        var st = sceneState(scene);
        var uid = battler ? battlerUid(scene, battler) : null;
        for (var u in st.auras) {
            if (!Object.prototype.hasOwnProperty.call(st.auras, u)) continue;
            if (uid && u !== uid) continue;
            for (var tag in st.auras[u]) {
                if (Object.prototype.hasOwnProperty.call(st.auras[u], tag)) {
                    stopHandle(st.auras[u][tag], true);
                }
            }
            delete st.auras[u];
        }
        stopCounterAuras(scene, battler, false);
        stopStunAuras(scene, battler, false);
    }

    function reconcileAuras(scene) {
        scene = resolveScene(scene);
        if (!scene || !core()) return;
        var st = sceneState(scene);
        var battlers = battlersArg || allBattlers(scene);
        var seen = {};
        var i, tag;
        for (i = 0; i < battlers.length; i++) {
            var battler = battlers[i];
            var uid = battlerUid(scene, battler);
            seen[uid] = true;
            var desired = isAlive(battler) ? desiredAuraTags(battler) : [];
            var current = st.auras[uid] || {};
            for (tag in current) {
                if (Object.prototype.hasOwnProperty.call(current, tag) &&
                    desired.indexOf(tag) < 0) {
                    stopAura(scene, battler, tag);
                }
            }
            for (var d = 0; d < desired.length; d++) {
                startAura(scene, battler, desired[d]);
            }
        }
        // Battlers that left the scene lose their auras.
        for (var u in st.auras) {
            if (Object.prototype.hasOwnProperty.call(st.auras, u) && !seen[u]) {
                for (tag in st.auras[u]) {
                    if (Object.prototype.hasOwnProperty.call(st.auras[u], tag)) {
                        stopHandle(st.auras[u][tag], true);
                    }
                }
                delete st.auras[u];
            }
        }
    }

    // ================================================================
    // Counter flash / death / boss ambience
    // ================================================================
    function counterFlash(scene, battler, phase) {
        scene = resolveScene(scene);
        if (!scene || !battler || !core()) return null;
        registerPresets();
        var execute = phase === 'execute';
        var pos = anchorPos(scene, battler, 'chest', false);
        var emitter = burst(scene,
            execute ? 'particlebattle_counter_execute' : 'particlebattle_counter_queue',
            pos.x, pos.y, execute ? 11 : 8, 'particlebattle:counter');
        ringPulse(scene, pos.x, pos.y, 'particlebattle:counter',
            ['#f4f4f4', '#fad38f', '#e59811'], execute ? 1.35 : 1.05, 22, false);
        if (!execute) {
            var feet = anchorPos(scene, battler, 'feet', false);
            ringPulse(scene, feet.x, feet.y + 2, 'particlebattle:counter',
                ['#f4f4f4', '#fad38f', '#e59811'], 1.25, 28, true);
        }
        playSe(execute ? 'Slash1' : 'Bell1', execute ? 42 : 30, execute ? 108 : 124);
        _counters.counter++;
        return emitter;
    }

    function deathDissolution(scene, battler) {
        scene = resolveScene(scene);
        if (!scene || !battler || !core()) return null;
        registerPresets();
        var st = sceneState(scene);
        var uid = battlerUid(scene, battler);
        if (st.deathSeen[uid]) return null;
        st.deathSeen[uid] = true;
        stopAuras(scene, battler);
        var ally = !!(battler.isActor && battler.isActor());
        var pos = anchorPos(scene, battler, 'chest', false);
        var emitter = burst(scene,
            ally ? 'particlebattle_death_ally' : 'particlebattle_death_enemy',
            pos.x, pos.y, ally ? 14 : 26, 'particlebattle:death');
        ringPulse(scene, pos.x, pos.y, 'particlebattle:death',
            ally ? ['#f4f4f4', '#d4ddfa', '#637a92'] : ['#f4f4f4', '#aaafe4', '#1c1f4b'],
            ally ? 1.15 : 1.6, 28, false);
        if (!ally) flipbookAccent(scene, 'shadow', pos.x, pos.y, 'particlebattle:death', 1.2);
        residue(scene, battler, ally ? 'holy' : 'shadow', 'death', null, null);
        playSe('Collapse1', ally ? 36 : 48, ally ? 92 : 100);
        _counters.death++;
        return emitter;
    }

    function reconcileDeaths(scene) {
        var st = sceneState(scene);
        if (!st) return;
        var battlers = allBattlers(scene);
        for (var i = 0; i < battlers.length; i++) {
            var battler = battlers[i];
            var uid = battlerUid(scene, battler);
            if (isAlive(battler)) {
                if (st.deathSeen[uid]) delete st.deathSeen[uid]; // revived
                continue;
            }
            if (!isDead(battler) || st.deathSeen[uid]) continue;
            var spr = spriteFor(scene, battler);
            var pending = !!(spr && (spr._pendingShatter || spr._deathStarted));
            // Augment vaporize/shatter when detectable; otherwise the dead
            // transition itself is the trigger. Either way: once per death.
            if (pending || scene._phase !== 'start') {
                deathDissolution(scene, battler);
            }
        }
    }

    function isBoss(battler) {
        var be = battleEngineApi();
        if (be) return !!be.isBossBattler(battler);
        return !!(battler && battler.isEnemy && battler.isEnemy() &&
            /\$boss(?![\w:])/i.test(battlerNote(battler)));
    }

    // ================================================================
    // Boss rune orbit (particlebattle_boss_ambience)
    // Ambient class: slow, low-opacity, silent. Twelve glyphs share one
    // elliptical orbit; sin(angle) is depth. Rear half (sin < 0) lives
    // in a container inserted immediately below the battler sprite,
    // front half (sin >= 0) immediately above it, so crossing either
    // side swaps depth against the battler itself. Scale and opacity
    // interpolate with depth. At the rear-center crossing an occlusion
    // notch fades the glyph to zero and its identity swaps there, so
    // the exchange is never visible.
    // ================================================================
    function bossRuneProceduralBitmaps() {
        // Clean stroke glyphs in an ancient Semitic idiom. Fully
        // procedural: rendered once, cached, no image asset.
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
            var bmp = new Bitmap(16, 16);
            bmp.smooth = false;
            var ctx = bmp._context;
            if (ctx) {
                ctx.strokeStyle = '#f4f4f4';
                ctx.lineWidth = 2;
                ctx.lineCap = 'square';
                ctx.beginPath();
                var pts = strokes[i];
                ctx.moveTo(pts[0][0], pts[0][1]);
                for (var j = 1; j < pts.length; j++) ctx.lineTo(pts[j][0], pts[j][1]);
                ctx.stroke();
            }
            if (bmp._setDirty) bmp._setDirty();
            out.push(bmp);
        }
        return out;
    }

    function bossRuneBitmaps() {
        if (!_bossRuneBitmaps) _bossRuneBitmaps = bossRuneProceduralBitmaps();
        return _bossRuneBitmaps;
    }

    function createBossRuneAura(scene, battler) {
        var spr = spriteFor(scene, battler);
        var parent = (spr && spr.parent) || scene._battleField || scene;
        if (!parent || typeof Sprite === 'undefined') return null;
        var rear = new Sprite();
        var front = new Sprite();
        rear._bossRuneLayer = 'rear';
        front._bossRuneLayer = 'front';
        var bitmaps = bossRuneBitmaps();
        var runes = [];
        for (var i = 0; i < BOSS_RUNE_COUNT; i++) {
            var glyph = new Sprite();
            glyph.anchor.set(0.5, 0.5);
            glyph.blendMode = (typeof PIXI !== 'undefined' && PIXI.BLEND_MODES) ?
                PIXI.BLEND_MODES.ADD : 1;
            glyph.tint = BOSS_RUNE_TINT;
            glyph.opacity = 0;
            var glyphIndex = Math.floor(i * bitmaps.length / BOSS_RUNE_COUNT) %
                bitmaps.length;
            glyph.bitmap = bitmaps[glyphIndex];
            rear.addChild(glyph);
            // Chromatic ghost: pooled, visible only during low-HP
            // glitch bursts, offset opposite the main glyph.
            var ghost = new Sprite();
            ghost.anchor.set(0.5, 0.5);
            ghost.blendMode = glyph.blendMode;
            ghost.bitmap = bitmaps[glyphIndex];
            ghost.opacity = 0;
            ghost.visible = false;
            rear.addChild(ghost);
            runes.push({
                sprite: glyph,
                ghost: ghost,
                phase: i * Math.PI * 2 / BOSS_RUNE_COUNT,
                glyphIndex: glyphIndex,
                front: false,
                prevAngle: null,
                swaps: 0,
                glitching: false,
                droppedOut: false,
                glitchNext: 60 + i * 45,
                glitchUntil: 0,
                dropoutStart: 0,
                dropoutUntil: 0
            });
        }
        parent.addChild(rear);
        parent.addChild(front);
        return {
            bossAura: true,
            battler: battler,
            rear: rear,
            front: front,
            runes: runes,
            age: 0,
            angle: 0,
            speed: 1,
            casting: false,
            lowHp: false,
            glitching: false,
            glitchBursts: 0,
            dying: false,
            fade: 0,
            swaps: 0,
            centerX: 0, centerY: 0, radiusX: 0, radiusY: 0,
            _layerParent: null, _layerSprite: null,
            _layerRearIndex: -1, _layerFrontIndex: -1, _layerSprIndex: -1
        };
    }

    function destroyBossRuneAura(handle) {
        if (!handle || handle.destroyed) return;
        handle.destroyed = true;
        clearAuraLayerCache(handle);
        var layers = [handle.rear, handle.front];
        for (var i = 0; i < layers.length; i++) {
            var layer = layers[i];
            if (!layer) continue;
            if (layer.parent) layer.parent.removeChild(layer);
            while (layer.children && layer.children.length) {
                layer.removeChild(layer.children[0]);
            }
        }
        handle.runes = [];
    }

    function ensureBossRuneLayers(scene, handle) {
        return ensureAuraLayers(scene, handle);
    }

    function swapBossRuneGlyph(handle, rune, bitmaps) {
        if (bitmaps.length < 2) return;
        var used = {};
        for (var i = 0; i < handle.runes.length; i++) {
            used[handle.runes[i].glyphIndex] = true;
        }
        var next = rune.glyphIndex;
        for (var tries = 0; tries < 24; tries++) {
            var candidate = Math.floor(Math.random() * bitmaps.length);
            if (candidate !== rune.glyphIndex && !used[candidate]) {
                next = candidate;
                break;
            }
        }
        if (next === rune.glyphIndex) {
            next = (rune.glyphIndex + 1) % bitmaps.length;
        }
        rune.glyphIndex = next;
        rune.sprite.bitmap = bitmaps[next];
        if (rune.ghost) rune.ghost.bitmap = bitmaps[next];
        rune.swaps++;
        handle.swaps++;
    }

    function updateBossRuneAura(scene, handle, uid, st) {
        if (!handle || handle.destroyed) return false;
        handle.age++;
        var targetFade = handle.dying ? 0 : 1;
        var step = 1 / BOSS_RUNE_FADE_FRAMES;
        handle.fade = clamp(handle.fade +
            (targetFade > handle.fade ? step : -step), 0, 1);
        if (handle.dying && handle.fade <= 0) {
            destroyBossRuneAura(handle);
            return false;
        }
        // Dash hide: orbit/fade keep advancing while invisible.
        setAuraLayerVisible(handle, !auraSuppressed(st, uid));
        var spr = ensureBossRuneLayers(scene, handle);
        var bitmaps = bossRuneBitmaps();
        var centerX, centerY, radiusX, radiusY;
        var bounds = null;
        if (spr && window.DoctrineCore && DoctrineCore.anchor &&
                DoctrineCore.anchor.battlerBounds) {
            try { bounds = DoctrineCore.anchor.battlerBounds(spr); } catch (e) { }
        }
        var offX = spr ? ((spr._shakeOffsetX || 0) + (spr._dashOffsetX || 0)) : 0;
        var offY = spr ? ((spr._shakeOffsetY || 0) + (spr._dashOffsetY || 0)) : 0;
        if (bounds) {
            centerX = bounds.centerX + offX;
            centerY = bounds.top + bounds.height * 0.55 + offY;
            radiusX = clamp(bounds.width * 0.72, 58, 104);
            radiusY = clamp(bounds.height * 0.30, 24, 48);
        } else {
            var pos = anchorPos(scene, handle.battler, 'chest', false);
            centerX = pos.x; centerY = pos.y + 14;
            radiusX = 72; radiusY = 30;
        }
        handle.centerX = centerX; handle.centerY = centerY;
        handle.radiusX = radiusX; handle.radiusY = radiusY;
        // Casting acceleration: speed ramps linearly to the cap while
        // the boss sprite plays its 'casting' row, then decelerates
        // back to normal. Angle integrates speed, so phase never jumps.
        handle.casting = !!(spr && spr._currentState === 'casting');
        var targetSpeed = handle.casting ? BOSS_RUNE_CAST_MAX_SPEED : 1;
        if (handle.speed < targetSpeed) {
            handle.speed = Math.min(targetSpeed, handle.speed +
                (BOSS_RUNE_CAST_MAX_SPEED - 1) / BOSS_RUNE_ACCEL_FRAMES);
        } else if (handle.speed > targetSpeed) {
            handle.speed = Math.max(targetSpeed, handle.speed -
                (BOSS_RUNE_CAST_MAX_SPEED - 1) / BOSS_RUNE_DECEL_FRAMES);
        }
        handle.angle += handle.speed * Math.PI * 2 / BOSS_RUNE_PERIOD;
        var baseAngle = handle.angle;
        // Low-HP glitches are scheduled per rune, never as one
        // synchronized aura-wide burst. Stronger as HP falls.
        var battler = handle.battler;
        var hpRate = (battler && battler.mhp > 0) ?
            battler.hp / battler.mhp : 1;
        var wasLowHp = !!handle.lowHp;
        handle.lowHp = hpRate <= BOSS_RUNE_LOW_HP_RATE && hpRate > 0;
        if (handle.lowHp && !wasLowHp) {
            for (var gi = 0; gi < handle.runes.length; gi++) {
                handle.runes[gi].glitchNext = handle.age + 45 +
                    gi * 37 + Math.round(Math.random() * 90);
                handle.runes[gi].glitchUntil = 0;
                handle.runes[gi].dropoutUntil = 0;
            }
        }
        var glitchIntensity = handle.lowHp ?
            clamp(1 - hpRate / BOSS_RUNE_LOW_HP_RATE, 0.15, 1) : 0;
        handle.glitching = false;
        handle.glitchRunes = 0;
        handle.dropoutRunes = 0;
        var dimmed = spr && spr.opacity != null && spr.opacity < 255;
        var dimFactor = dimmed ? Math.max(0.35, spr.opacity / 255) : 1;
        for (var i = 0; i < handle.runes.length; i++) {
            var rune = handle.runes[i];
            var angle = baseAngle + rune.phase;
            var sin = Math.sin(angle), cos = Math.cos(angle);
            var depth = (sin + 1) * 0.5; // 0 rear center, 1 front center
            var front = sin >= 0;
            if (front !== rune.front) {
                rune.front = front;
                var from = front ? handle.rear : handle.front;
                var to = front ? handle.front : handle.rear;
                if (rune.sprite.parent === from) from.removeChild(rune.sprite);
                to.addChild(rune.sprite);
                if (rune.ghost) {
                    if (rune.ghost.parent === from) from.removeChild(rune.ghost);
                    to.addChild(rune.ghost);
                }
            }
            // Glyph exchange at the rear-center crossing, inside the
            // occlusion notch below: identity changes unseen.
            var norm = angle % (Math.PI * 2);
            if (norm < 0) norm += Math.PI * 2;
            if (rune.prevAngle != null) {
                var rearCenter = Math.PI * 1.5;
                var crossed = rune.prevAngle < rearCenter && norm >= rearCenter;
                if (!crossed && norm < rune.prevAngle) {
                    crossed = rearCenter > rune.prevAngle || rearCenter <= norm;
                }
                if (crossed) swapBossRuneGlyph(handle, rune, bitmaps);
            }
            rune.prevAngle = norm;
            var rearDist = Math.abs(norm - Math.PI * 1.5);
            if (rearDist > Math.PI) rearDist = Math.PI * 2 - rearDist;
            var notch = clamp(rearDist / 0.38, 0, 1);
            notch = notch * notch * (3 - 2 * notch);
            var scale = 0.68 + depth * 0.32;
            var px = centerX + cos * radiusX;
            var py = centerY + sin * radiusY;
            var opacity = (72 + depth * 106) * notch *
                handle.fade * dimFactor;
            var scaleX = scale, scaleY = scale;
            // Deterministic per-rune/per-frame hash: glitch offsets
            // step digitally instead of drifting smoothly.
            var hash = Math.sin((handle.age * 12.9898) +
                i * 78.233) * 43758.5453;
            hash = hash - Math.floor(hash);
            var hash2 = Math.sin((handle.age * 26.651) +
                i * 14.317) * 28001.8384;
            hash2 = hash2 - Math.floor(hash2);
            if (!handle.lowHp) {
                rune.glitching = false;
                rune.droppedOut = false;
                rune.glitchUntil = 0;
                rune.dropoutUntil = 0;
                if (rune.glitchNext < handle.age + 60 + i * 31) {
                    rune.glitchNext = handle.age + 60 + i * 31;
                }
            } else if (handle.age >= rune.glitchNext &&
                    handle.age >= rune.glitchUntil) {
                var glitchDuration = Math.round(16 +
                    Math.random() * 16 + glitchIntensity * 12);
                rune.glitchUntil = handle.age + glitchDuration;
                rune.dropoutStart = handle.age + Math.max(3,
                    Math.round(glitchDuration *
                        (0.30 + Math.random() * 0.35)));
                rune.dropoutUntil = Math.min(rune.glitchUntil - 3,
                    rune.dropoutStart + Math.round(2 +
                        Math.random() * 4 + glitchIntensity * 3));
                rune.glitchNext = rune.glitchUntil + Math.round(
                    360 - glitchIntensity * 150 + Math.random() * 360);
                handle.glitchBursts++;
            }
            rune.glitching = handle.lowHp &&
                handle.age < rune.glitchUntil;
            rune.droppedOut = rune.glitching &&
                handle.age >= rune.dropoutStart &&
                handle.age < rune.dropoutUntil;
            if (rune.glitching) {
                handle.glitching = true;
                handle.glitchRunes++;
            }
            if (rune.droppedOut) handle.dropoutRunes++;
            var glitchThis = rune.glitching && !rune.droppedOut;
            if (rune.droppedOut) {
                // Instant disappearance; the same rune reappears in
                // its glitched state when the dropout window ends.
                opacity = 0;
            } else if (glitchThis) {
                var amp = 2 + glitchIntensity * 5;
                px += Math.round((hash - 0.5) * 2 * amp);
                py += Math.round((hash2 - 0.5) * amp);
                scaleX = scale * (0.7 + hash * 0.7);
                scaleY = scale * (hash2 < 0.3 ? 0.35 : 1);
                opacity *= 0.45 + hash2 * 0.9; // flicker
                var glitchTint = hash2 < 0.35 ?
                    BOSS_RUNE_GLITCH_TINTS[i % BOSS_RUNE_GLITCH_TINTS.length] :
                    BOSS_RUNE_TINT;
                if (rune.sprite.tint !== glitchTint) {
                    rune.sprite.tint = glitchTint;
                }
            } else if (rune.sprite.tint !== BOSS_RUNE_TINT) {
                rune.sprite.tint = BOSS_RUNE_TINT;
            }
            if (rune.sprite.x !== px) rune.sprite.x = px;
            if (rune.sprite.y !== py) rune.sprite.y = py;
            if (rune.sprite.scale.x !== scaleX) {
                rune.sprite.scale.x = scaleX;
            }
            if (rune.sprite.scale.y !== scaleY) {
                rune.sprite.scale.y = scaleY;
            }
            var runeRotation = cos * 0.08;
            if (rune.sprite.rotation !== runeRotation) {
                rune.sprite.rotation = runeRotation;
            }
            var runeVisible = !rune.droppedOut;
            if (rune.sprite.visible !== runeVisible) {
                rune.sprite.visible = runeVisible;
            }
            var runeOpacity = Math.round(opacity);
            if (rune.sprite.opacity !== runeOpacity) {
                rune.sprite.opacity = runeOpacity;
            }
            if (rune.ghost) {
                var showGhost = !!(glitchThis && opacity > 0);
                if (rune.ghost.visible !== showGhost) {
                    rune.ghost.visible = showGhost;
                }
                if (showGhost) {
                    var ghostX = px - Math.round((hash - 0.5) * 10) - 3;
                    var ghostY = py + Math.round((hash2 - 0.5) * 4);
                    if (rune.ghost.x !== ghostX) rune.ghost.x = ghostX;
                    if (rune.ghost.y !== ghostY) rune.ghost.y = ghostY;
                    if (rune.ghost.scale.x !== scaleX) {
                        rune.ghost.scale.x = scaleX;
                    }
                    if (rune.ghost.scale.y !== scaleY) {
                        rune.ghost.scale.y = scaleY;
                    }
                    if (rune.ghost.rotation !== runeRotation) {
                        rune.ghost.rotation = runeRotation;
                    }
                    var ghostTint = BOSS_RUNE_GLITCH_TINTS[
                        (i + 1) % BOSS_RUNE_GLITCH_TINTS.length];
                    if (rune.ghost.tint !== ghostTint) {
                        rune.ghost.tint = ghostTint;
                    }
                    var ghostOpacity = Math.round(opacity * 0.55);
                    if (rune.ghost.opacity !== ghostOpacity) {
                        rune.ghost.opacity = ghostOpacity;
                    }
                }
            }
            rune.depth = depth;
        }
        return true;
    }

    function updateBossAuras(scene) {
        var st = sceneState(scene);
        if (!st) return;
        for (var uid in st.boss) {
            if (!Object.prototype.hasOwnProperty.call(st.boss, uid)) continue;
            if (!updateBossRuneAura(scene, st.boss[uid], uid, st)) {
                delete st.boss[uid];
            }
        }
    }

    function reconcileBossAmbience(scene, battlersArg) {
        scene = resolveScene(scene);
        var pc = core();
        if (!scene || !pc) return;
        registerPresets();
        var st = sceneState(scene);
        var battlers = allBattlers(scene);
        var desired = {};
        var count = 0;
        var i;
        if (scene._phase !== 'end') {
            for (i = 0; i < battlers.length && count < MAX_BOSS_AMBIENCE; i++) {
                if (isBoss(battlers[i]) && isAlive(battlers[i])) {
                    desired[battlerUid(scene, battlers[i])] = battlers[i];
                    count++;
                }
            }
        }
        for (var uid in st.boss) {
            if (Object.prototype.hasOwnProperty.call(st.boss, uid) && !desired[uid]) {
                stopHandle(st.boss[uid], false); // fade out in update
            }
        }
        for (uid in desired) {
            if (!Object.prototype.hasOwnProperty.call(desired, uid)) continue;
            var existing = st.boss[uid];
            if (existing && !existing.dying) continue;
            if (existing) destroyBossRuneAura(existing);
            var handle = createBossRuneAura(scene, desired[uid]);
            if (handle) st.boss[uid] = handle;
        }
    }

    function stopBossAmbience(scene, immediate) {
        scene = resolveScene(scene);
        if (!scene) return;
        var st = sceneState(scene);
        for (var uid in st.boss) {
            if (Object.prototype.hasOwnProperty.call(st.boss, uid)) {
                stopHandle(st.boss[uid], !!immediate);
                if (immediate) delete st.boss[uid];
            }
        }
        if (immediate) st.boss = {};
    }

    // ================================================================
    // Cleanup / stats
    // ================================================================
    function clear(scene) {
        scene = resolveScene(scene);
        if (!scene) return;
        var st = sceneState(scene);
        var pc = core();
        var uid, tag;
        for (uid in st.cast) {
            if (Object.prototype.hasOwnProperty.call(st.cast, uid)) stopHandle(st.cast[uid], true);
        }
        st.cast = {};
        stopAuras(scene, null);
        stopCounterAuras(scene, null, true);
        stopStunAuras(scene, null, true);
        stopBossAmbience(scene, true);
        stopResidue(scene, null);
        if (pc && typeof pc.killByTag === 'function') {
            for (tag in st.tags) {
                if (Object.prototype.hasOwnProperty.call(st.tags, tag)) pc.killByTag(tag);
            }
        }
        st.tags = {};
        st.deathSeen = {};
        st.dashAuraSuppress = {};
        st.activeProjectiles = 0;
        st.lastProjectileAction = null;
    }

    function bossRuneStats(scene) {
        var st = scene ? sceneState(scene) : null;
        var out = {auras:0, runes:0, front:0, rear:0, swaps:0,
            speed:1, casting:false, lowHp:false, glitching:false,
            glitchBursts:0, glitchRunes:0, dropoutRunes:0,
            glyphPool:bossRuneBitmaps().length,
            authoredGlyphs:false};
        if (!st) return out;
        for (var uid in st.boss) {
            if (!Object.prototype.hasOwnProperty.call(st.boss, uid)) continue;
            var handle = st.boss[uid];
            out.auras++;
            out.swaps += handle.swaps || 0;
            out.speed = handle.speed || 1;
            out.casting = !!handle.casting;
            out.lowHp = !!handle.lowHp;
            out.glitching = !!handle.glitching;
            out.glitchBursts += handle.glitchBursts || 0;
            out.glitchRunes += handle.glitchRunes || 0;
            out.dropoutRunes += handle.dropoutRunes || 0;
            for (var i = 0; i < handle.runes.length; i++) {
                out.runes++;
                if (handle.runes[i].front) out.front++; else out.rear++;
            }
        }
        return out;
    }

    function getStats(scene) {
        scene = resolveScene(scene);
        var st = scene ? sceneState(scene) : null;
        var auraCount = 0;
        var castCount = 0;
        var bossCount = 0;
        var counterCount = 0;
        var stunCount = 0;
        var residueCount = 0;
        var uid, tag;
        if (st) {
            for (uid in st.cast) if (Object.prototype.hasOwnProperty.call(st.cast, uid)) castCount++;
            for (uid in st.boss) if (Object.prototype.hasOwnProperty.call(st.boss, uid)) bossCount++;
            for (uid in st.counter) if (Object.prototype.hasOwnProperty.call(st.counter, uid) && !st.counter[uid].dying) counterCount++;
            for (uid in st.stun) if (Object.prototype.hasOwnProperty.call(st.stun, uid) && !st.stun[uid].dying) stunCount++;
            for (uid in st.residue) if (Object.prototype.hasOwnProperty.call(st.residue, uid)) residueCount += st.residue[uid].length;
            for (uid in st.auras) {
                if (!Object.prototype.hasOwnProperty.call(st.auras, uid)) continue;
                for (tag in st.auras[uid]) {
                    if (Object.prototype.hasOwnProperty.call(st.auras[uid], tag)) auraCount++;
                }
            }
        }
        return {
            presetsRegistered: _presetsRegistered,
            castCharges: castCount,
            auras: auraCount,
            bossAmbience: bossCount,
            counterAuras: counterCount,
            stunAuras: stunCount,
            bossRunes: bossRuneStats(scene),
            residue: residueCount,
            activeProjectiles: st ? st.activeProjectiles : 0,
            frame: st ? st.frame : 0,
            totals: {
                cast: _counters.cast, projectile: _counters.projectile,
                impact: _counters.impact, heal: _counters.heal,
                counter: _counters.counter, death: _counters.death, residue: _counters.residue
            },
            core: (core() && typeof core().getStats === 'function') ? core().getStats() : null
        };
    }

    // ================================================================
    // Scene_Battle hooks (idempotent)
    // ================================================================
    function attackerFor(scene, action) {
        return (scene && scene._activeStep && scene._activeStep.battler) ||
            (action && action.attacker) ||
            (scene && scene._currentBattler) || null;
    }

    var _reconcileBattlers = [];
    var _reconcileSig = [];
    var _reconcileSigScratch = [];
    function reconcileSignature(scene, st, battlers) {
        var sig = _reconcileSigScratch;
        sig.length = 0;
        sig.push(scene._phase || '');
        var be = battleEngineApi();
        var i;
        if (be && typeof be.reconciliationSignatureInto === 'function') {
            var one = [];
            for (i = 0; i < battlers.length; i++) {
                be.reconciliationSignatureInto(battlers[i], one);
                for (var j = 0; j < one.length; j++) sig.push(one[j]);
            }
        } else {
            for (i = 0; i < battlers.length; i++) {
                sig.push(battlers[i], isAlive(battlers[i]) ? 1 : 0,
                    isBoss(battlers[i]) ? 1 : 0,
                    hasCounterStance(battlers[i]) ? 1 : 0,
                    hasStunStatus(battlers[i]) ? 1 : 0);
            }
        }
        var maps = [st.boss, st.counter, st.stun];
        for (var m = 0; m < maps.length; m++) {
            var map = maps[m] || {};
            for (var uid in map) {
                if (!Object.prototype.hasOwnProperty.call(map, uid)) continue;
                var handle = map[uid];
                sig.push(m, uid, handle && handle.manual ? 1 : 0,
                    handle && handle.dying ? 1 : 0);
            }
        }
        return sig;
    }
    function reconcileIfChanged(scene) {
        var st = sceneState(scene);
        var battlers = allBattlersInto(scene, _reconcileBattlers);
        var sig = reconcileSignature(scene, st, battlers);
        var prev = st._reconcileSig;
        var same = !!prev && prev.length === sig.length;
        if (same) {
            for (var i = 0; i < sig.length; i++) {
                if (prev[i] !== sig[i]) { same = false; break; }
            }
        }
        if (same) return;
        st._reconcileSig = sig.slice();
        reconcileBossAmbience(scene, battlers);
        reconcileCounterAuras(scene, battlers);
        reconcileStunAuras(scene, battlers);
        // Handles may have changed; refresh stored signature so the
        // next settled pass compares against post-reconcile state.
        st._reconcileSig = reconcileSignature(scene, st, battlers).slice();
    }

    function installHooks() {
        if (typeof Scene_Battle === 'undefined' || !Scene_Battle.prototype) return false;
        var proto = Scene_Battle.prototype;
        if (proto._particleBattleHooksInstalled) return true;
        proto._particleBattleHooksInstalled = true;

        // Automatic battle integration is intentionally limited to boss
        // ambience, counter-stance aura, stun stars, and cleanup. Skill/item tags
        // and other status effects are detached; their presets/APIs
        // remain for later manual authoring.
        if (typeof proto.update === 'function') {
            var origUpdate = proto.update;
            proto.update = function() {
                var st = sceneState(this);
                st.frame++;
                updateFollowAnchors(this);
                if (st.frame - st.lastReconcile >= RECONCILE_INTERVAL) {
                    st.lastReconcile = st.frame;
                    reconcileIfChanged(this);
                }
                var result = origUpdate.call(this);
                updateBossAuras(this);
                updateCounterAuras(this);
                updateStunAuras(this);
                if (this._phase === 'end') {
                    stopBossAmbience(this, false);
                    stopAuras(this, null);
                    stopResidue(this, null);
                }
                return result;
            };
        }

        if (typeof proto.terminate === 'function') {
            var origTerminate = proto.terminate;
            proto.terminate = function() {
                clear(this);
                return origTerminate.call(this);
            };
        }

        return true;
    }

    registerPresets();
    installHooks();

    window.ParticleBattle = {
        _installed: true,
        registerPresets: registerPresets,
        castCharge: castCharge,
        releaseCast: releaseCast,
        projectile: projectile,
        impact: impact,
        healImpact: healImpact,
        reconcileAuras: reconcileAuras,
        startAura: startAura,
        stopAura: stopAura,
        stopAuras: stopAuras,
        counterFlash: counterFlash,
        deathDissolution: deathDissolution,
        residue: residue,
        stopResidue: stopResidue,
        reconcileBossAmbience: reconcileBossAmbience,
        stopBossAmbience: stopBossAmbience,
        reconcileCounterAuras: reconcileCounterAuras,
        stopCounterAuras: stopCounterAuras,
        reconcileStunAuras: reconcileStunAuras,
        stopStunAuras: stopStunAuras,
        setDashAuraSuppressed: setDashAuraSuppressed,
        hasStunStatus: hasStunStatus,
        hasCounterStance: hasCounterStance,
        clear: clear,
        getStats: getStats,
        elementForAction: elementForAction,
        installHooks: installHooks
    };
})();
