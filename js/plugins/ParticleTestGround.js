/*:
 * @plugindesc v1.0.0 Map005 Phase 1 particle testing-ground stations.
 * @author
 *
 * @help
 * ParticleTestGround.js
 * ===================================
 * Load after ParticleCore, ParticleBeams, ParticleDecals,
 * ParticleAtmosphere, ParticleEffects, and ParticleBattle.
 *
 * Public API (window.ParticleTestGround):
 *   station(name)       Run one named Map005 test station.
 *   cleanup(clearDecalsToo)
 *                       Stop test emitters/beams and every toggled
 *                       atmosphere/effects feature. Footprint decals are
 *                       preserved unless clearDecalsToo is true.
 *   clearDecals()       Explicitly clear footprint/ring/glow decals.
 *   statsText()         One-line ParticleCore statistics summary.
 *   toggle(name)        Toggle mist/cloud/ripples/godrays/spotlight/
 *                       foliage/vignette/swarm individually.
 *   toggleState()       Clone of current toggle states.
 *   stationNames()      Station names accepted by station(name).
 *
 * Stations:
 *   help, cleanup, stats, variants, flipbooks, trails, subemitters,
 *   gallery, beams, atmosphere, godrays, effects, footprints, stress,
 *   legacy.
 *
 * Atmosphere, godrays, and effects stations advance through staged
 * combinations and then switch off, so every preserved feature can be
 * inspected alone and combined. All test particles use testground:*
 * tags and bounded counts/durations. No lingering-residue effect is
 * produced. Battle stations are authored as map Battle Processing
 * commands so escape/lose handling remains native MV behaviour.
 */
(function() {
    'use strict';

    if (window.ParticleTestGround && window.ParticleTestGround._installed) return;

    var TAG_PREFIX = 'testground:';
    var _emitters = [];
    var _beamHandles = [];
    var _tags = Object.create(null);
    var _legacyRegistered = false;
    var _toggles = {
        mist: false, cloud: false, ripples: false,
        godrays: false, spotlight: false,
        foliage: false, vignette: false, swarm: false
    };
    var _stage = { atmosphere: 0, godrays: 0, effects: 0 };

    function core() {
        return (window.ParticleCore && typeof window.ParticleCore.spawn === 'function')
            ? window.ParticleCore : null;
    }

    function notify(lines, forceMessage) {
        var list = Object.prototype.toString.call(lines) === '[object Array]' ? lines : [lines];
        if (!forceMessage && list.length === 1 && window.FloatingDialogue &&
                typeof window.FloatingDialogue.toast === 'function') {
            window.FloatingDialogue.toast(String(list[0]));
            return;
        }
        if (typeof $gameMessage === 'undefined' || !$gameMessage) return;
        var i;
        for (i = 0; i < list.length; i++) $gameMessage.add(String(list[i]));
    }

    function playSe(name, volume, pitch) {
        if (typeof AudioManager === 'undefined' || !AudioManager.playSe) return;
        try {
            AudioManager.playSe({ name: name, volume: volume || 35, pitch: pitch || 100, pan: 0 });
        } catch (e) { /* test audio must never break a station */ }
    }

    function tileSize() {
        return {
            w: (typeof $gameMap !== 'undefined' && $gameMap && $gameMap.tileWidth) ? $gameMap.tileWidth() : 48,
            h: (typeof $gameMap !== 'undefined' && $gameMap && $gameMap.tileHeight) ? $gameMap.tileHeight() : 48
        };
    }

    function characterPoint(character, yRatio) {
        var ts = tileSize();
        if (!character) return { x: 480, y: 300 };
        var rx = character._realX != null ? character._realX : character.x;
        var ry = character._realY != null ? character._realY : character.y;
        return {
            x: rx * ts.w + ts.w * 0.5,
            y: ry * ts.h + ts.h * (yRatio != null ? yRatio : 0.5)
        };
    }

    function playerPoint() {
        return characterPoint(typeof $gamePlayer !== 'undefined' ? $gamePlayer : null, 0.45);
    }

    function dummyEvent() {
        if (typeof $gameMap === 'undefined' || !$gameMap || !$gameMap.events) return null;
        var events = $gameMap.events();
        var i;
        for (i = 0; i < events.length; i++) {
            var ev = events[i];
            if (ev && ev.event && ev.event() && ev.event().name === 'Particle Dummy') return ev;
        }
        return null;
    }

    function dummyPoint() {
        var ev = dummyEvent();
        if (ev) return characterPoint(ev, 0.45);
        var p = playerPoint();
        return { x: p.x + 192, y: p.y };
    }

    function tag(name) {
        var full = TAG_PREFIX + name;
        _tags[full] = true;
        return full;
    }

    function spawn(config, opts) {
        var pc = core();
        if (!pc) return null;
        return pc.spawn(config, opts || {});
    }

    function emitter(config, opts) {
        var pc = core();
        if (!pc || typeof pc.createEmitter !== 'function') return null;
        var handle = pc.createEmitter(config, opts || {});
        if (handle) _emitters.push(handle);
        return handle;
    }

    function delayed(frames, fn) {
        if (frames <= 0) { fn(); return; }
        var fired = false;
        spawn({
            tag: tag('conductor'), protected: true, image: 'glow',
            layer: 'overlay', space: 'screen', blend: 'add',
            x: -9999, y: -9999, speed: 0, life: frames,
            scaleStart: 0.01, scaleEnd: 0.01,
            opacityStart: 0, opacityEnd: 0,
            onUpdate: function(p) {
                if (!fired && p.age >= frames - 1) { fired = true; fn(); }
            }
        });
    }

    function statsText() {
        var pc = core();
        if (!pc || typeof pc.getStats !== 'function') return 'ParticleCore stats unavailable.';
        var s = pc.getStats() || {};
        return 'Particles ' + (s.activeParticles || 0) + '/' + (s.poolSize || 0) +
            ' | Emitters ' + (s.activeEmitters || 0) +
            ' | Queued ' + (s.queuedSpawns || 0) +
            ' | Spawned ' + (s.spawned || 0) +
            ' | Dropped ' + (s.dropped || 0);
    }

    function setToggle(name, enabled) {
        var on = !!enabled;
        if (_toggles[name] === on) return on;
        _toggles[name] = on;
        var atmo = window.ParticleAtmosphere;
        var fx = window.ParticleEffects;
        if (name === 'mist' && atmo) {
            if (on) atmo.StartMist(6); else atmo.stopCloudLayers();
            if (!on) _toggles.cloud = false;
        } else if (name === 'cloud' && atmo) {
            if (on) atmo.startCloudLayers(); else atmo.stopCloudLayers();
            if (!on) _toggles.mist = false;
        } else if (name === 'ripples' && atmo) {
            if (on) atmo.startWaterRipples(); else atmo.stopWaterRipples();
        } else if (name === 'godrays' && fx) {
            if (on) fx.startGodRays(); else fx.stopGodRays();
        } else if (name === 'spotlight' && fx) {
            if (on) fx.startSpotlight('player'); else fx.stopSpotlight();
        } else if (name === 'foliage' && fx) {
            if (on) fx.startWindFoliage(); else fx.stopWindFoliage();
        } else if (name === 'vignette' && fx) {
            if (on) fx.startVignette(); else fx.stopVignette();
        } else if (name === 'swarm' && fx) {
            if (on) fx.startSwarm('player', { count: 14, image: 'mote' }); else fx.stopSwarm();
        }
        return on;
    }

    function toggle(name) {
        name = String(name || '').toLowerCase();
        if (!Object.prototype.hasOwnProperty.call(_toggles, name)) return false;
        return setToggle(name, !_toggles[name]);
    }

    function toggleState() {
        var out = {};
        var key;
        for (key in _toggles) {
            if (Object.prototype.hasOwnProperty.call(_toggles, key)) out[key] = _toggles[key];
        }
        return out;
    }

    function clearDecals() {
        if (window.ParticleDecals && typeof window.ParticleDecals.clearDecals === 'function') {
            window.ParticleDecals.clearDecals();
        }
    }

    function cleanup(clearDecalsToo) {
        var pc = core();
        var i;
        for (i = 0; i < _emitters.length; i++) {
            if (pc && typeof pc.stopEmitter === 'function') pc.stopEmitter(_emitters[i], true);
        }
        _emitters.length = 0;
        if (window.ParticleBeams && typeof window.ParticleBeams.stopBeamEmitter === 'function') {
            for (i = 0; i < _beamHandles.length; i++) window.ParticleBeams.stopBeamEmitter(_beamHandles[i]);
        }
        _beamHandles.length = 0;
        if (pc && typeof pc.killByTag === 'function') {
            var key;
            for (key in _tags) {
                if (Object.prototype.hasOwnProperty.call(_tags, key)) pc.killByTag(key);
            }
            pc.killByTag('beam');
            pc.killByTag('mist');
            pc.killByTag('ripple');
        }
        _tags = Object.create(null);
        if (window.ParticleAtmosphere && window.ParticleAtmosphere.stopAll) {
            window.ParticleAtmosphere.stopAll();
        }
        if (window.ParticleEffects && window.ParticleEffects.stopAll) {
            window.ParticleEffects.stopAll();
        }
        var name;
        for (name in _toggles) {
            if (Object.prototype.hasOwnProperty.call(_toggles, name)) _toggles[name] = false;
        }
        _stage.atmosphere = 0;
        _stage.godrays = 0;
        _stage.effects = 0;
        if (clearDecalsToo) clearDecals();
        playSe('Cancel1', 30, 100);
        return true;
    }

    function stationHelp() {
        notify([
            'Particle Testing Ground: west stations test core features.',
            'Dummy target stands east of the station grid.',
            'Region 255 footprints, 254 ring/ripples, 253 glow are east.',
            'Cleanup preserves decals; Footprints station can clear them.',
            'Battle stations use cliffstream; escape and defeat are allowed.'
        ]);
    }

    function stationVariants() {
        var p = playerPoint();
        var families = [
            { images: ['smoke_a', 'smoke_b', 'smoke_c'], blend: 'normal', palette: [
                { start: '#ffffff', mid: '#ffb060', end: '#402020' },
                { start: '#e8dcff', mid: '#a678ff', end: '#241040' },
                { start: '#dcfff4', mid: '#7fe8d8', end: '#123a4a' }] },
            { images: ['spark_a', 'spark_b', 'spark_c'], blend: 'add', palette: [
                '#ffffff', '#ffd23e', '#7fe8d8', '#ff8ac2'] },
            { images: ['leaf_a', 'leaf_b', 'leaf_c'], blend: 'normal', palette: [
                { start: '#ffffff', mid: '#b8f04a', end: '#2e7a12' },
                { start: '#fff2d8', mid: '#ffb060', end: '#9a5a24' }] }
        ];
        var modes = ['random', 'cycle', 'weighted'];
        var i;
        for (i = 0; i < families.length; i++) {
            (function(index) {
                delayed(index * 24, function() {
                    emitter({
                        tag: tag('variants'), images: families[index].images,
                        imageMode: modes[index],
                        imageWeights: index === 2 ? [3, 2, 1] : null,
                        layer: 'world', space: 'world', blend: families[index].blend,
                        shape: 'circle', radius: 34,
                        angleMin: 0, angleMax: 360, speedMin: 0.4, speedMax: 1.7,
                        gravityY: index === 1 ? 0.035 : -0.012, damping: 0.985,
                        lifeMin: 55, lifeMax: 90, scaleStart: 0.55, scaleEnd: 1.15,
                        opacityStart: 215, opacityEnd: 0, easing: 'easeOut',
                        palette: families[index].palette, colorMidPoint: 0.42,
                        colorEasing: 'easeInOut', vRotMin: -3, vRotMax: 3
                    }, {
                        x: p.x + (index - 1) * 96, y: p.y - 24,
                        interval: 7, burstCount: 3, initialBurst: 8,
                        duration: 150, maxParticles: 42
                    });
                });
            })(i);
        }
        playSe('Magic1', 32, 105);
    }

    function stationFlipbooks() {
        var p = playerPoint();
        var sheets = ['flame_flip', 'smoke_flip', 'spark_flip', 'splash_flip', 'rune_flip', 'ring_flip'];
        var modes = ['loop', 'pingpong', 'life', 'once', 'random', 'loop'];
        var colors = ['#ff9a3e', '#b8a8d8', '#ffe98a', '#7fc4ff', '#d8b0ff', '#7fe8d8'];
        var i;
        for (i = 0; i < sheets.length; i++) {
            (function(index) {
                delayed(index * 18, function() {
                    spawn({
                        tag: tag('flipbooks'), image: sheets[index],
                        frameCols: 8, frameRows: 1, frameStart: 0, frameEnd: 7,
                        frameMode: modes[index], frameOffset: index === 4 ? 'random' : 0,
                        frameRate: 0.16, layer: 'world', space: 'world', blend: 'add',
                        x: p.x + (index % 3 - 1) * 96,
                        y: p.y - 72 + Math.floor(index / 3) * 96,
                        speed: 0, life: 120, scaleStart: 1.15, scaleEnd: 1.35,
                        opacityStart: 235, opacityEnd: 0, easing: 'easeInOut',
                        colorStart: '#ffffff', colorMid: colors[index], colorEnd: colors[index]
                    });
                });
            })(i);
        }
        // Grid-sheet proof: the same 8x1 art addressed as a 4x2 grid range.
        delayed(126, function() {
            spawn({
                tag: tag('flipbooks'), image: 'rune_flip',
                frameCols: 4, frameRows: 2, frameStart: 0, frameEnd: 7,
                frameMode: 'pingpong', frameRate: 0.12,
                layer: 'world', space: 'world', blend: 'add',
                x: p.x, y: p.y - 120, speed: 0, life: 150,
                scaleStart: 1.5, scaleEnd: 1.7, opacityStart: 220, opacityEnd: 0,
                colorStart: '#ffffff', colorEnd: '#f4c542'
            });
        });
        playSe('Magic2', 30, 110);
    }

    function projectileTo(from, to, config, frames) {
        var dx = to.x - from.x;
        var dy = to.y - from.y;
        config.x = from.x;
        config.y = from.y;
        config.vx = dx / frames;
        config.vy = dy / frames;
        config.life = frames;
        return spawn(config);
    }

    function stationTrails() {
        var p = playerPoint();
        var d = dummyPoint();
        projectileTo({ x: p.x, y: p.y - 36 }, { x: d.x, y: d.y - 36 }, {
            tag: tag('trails'), images: ['orb_a', 'orb_b'], imageMode: 'cycle',
            layer: 'world', space: 'world', blend: 'add', faceVelocity: true,
            scaleStart: 0.9, scaleEnd: 0.75, opacityStart: 255, opacityEnd: 230,
            colorStart: '#ffffff', colorMid: '#ffd23e', colorEnd: '#ff6a1a',
            trail: { interval: 2, life: 24, images: ['ember_a', 'ember_b'],
                blend: 'add', scaleStart: 0.8, scaleEnd: 0.1,
                opacityStart: 190, opacityEnd: 0, inheritVelocity: 0.08,
                inheritColor: true, maxCount: 24 },
            subEmitters: [{ trigger: 'death', count: 16, inheritColor: true,
                config: { images: ['spark_a', 'spark_b'], layer: 'world', space: 'world',
                    blend: 'add', angleMin: 0, angleMax: 360, speedMin: 1, speedMax: 3.4,
                    gravityY: 0.05, lifeMin: 18, lifeMax: 30, scaleStart: 0.8,
                    scaleEnd: 0.1, opacityStart: 240, opacityEnd: 0 } }]
        }, 54);

        delayed(24, function() {
            var i;
            for (i = 0; i < 5; i++) {
                spawn({
                    tag: tag('trails'), images: ['slash_a', 'slash_b'], imageMode: 'cycle',
                    layer: 'world', space: 'world', blend: 'add',
                    x: p.x + 36 + i * 10, y: p.y - 58 + i * 18,
                    vx: 4.6, vy: 1.15, life: 24, faceVelocity: true,
                    scaleXStart: 1.25, scaleXEnd: 0.7, scaleYStart: 0.55, scaleYEnd: 0.3,
                    opacityStart: 235, opacityEnd: 0,
                    colorStart: '#ffffff', colorEnd: '#93a5b8',
                    trail: { interval: 1, life: 14, image: 'spark_b', blend: 'add',
                        scaleStart: 0.55, scaleEnd: 0.05, opacityStart: 150,
                        opacityEnd: 0, inheritColor: true, maxCount: 14 }
                });
            }
        });

        delayed(60, function() {
            emitter({
                tag: tag('trails'), images: ['mote_a', 'mote_b'], imageMode: 'random',
                layer: 'world', space: 'world', blend: 'add',
                shape: 'ring', radius: 52, innerRadius: 44,
                angleMin: 0, angleMax: 360, speedMin: 0.25, speedMax: 0.65,
                waveAmp: 0.8, waveFreq: 0.1, lifeMin: 70, lifeMax: 105,
                scaleStart: 0.5, scaleEnd: 0.9, opacityStart: 190, opacityEnd: 0,
                palette: ['#ffffff', '#bcd4ff', '#7fe8d8'],
                trail: { interval: 4, life: 28, image: 'glow', blend: 'add',
                    scaleStart: 0.45, scaleEnd: 0.05, opacityStart: 95,
                    opacityEnd: 0, inheritColor: true, maxCount: 10 }
            }, { follow: 'player', followOffsetY: -28, interval: 12,
                burstCount: 2, duration: 180, maxParticles: 24 });
        });
        playSe('Wind1', 32, 115);
    }

    function stationSubEmitters() {
        var p = playerPoint();
        spawn({
            tag: tag('subemitters'), images: ['orb_a', 'orb_b'], imageMode: 'random',
            layer: 'world', space: 'world', blend: 'add',
            x: p.x, y: p.y - 84, vx: 0, vy: -0.35, life: 96,
            scaleStart: 1.05, scaleEnd: 0.8, opacityStart: 245, opacityEnd: 210,
            colorStart: '#ffffff', colorMid: '#a678ff', colorEnd: '#5a2ea6',
            subEmitters: [
                { trigger: 'birth', count: 14, inheritColor: true,
                    config: { images: ['rune_a', 'rune_b'], layer: 'ground', space: 'world',
                        blend: 'add', shape: 'ring', radius: 44, speed: 0,
                        life: 54, scaleStart: 0.5, scaleEnd: 1.15,
                        opacityStart: 190, opacityEnd: 0, vRot: 2 } },
                { trigger: 'interval', interval: 8, count: 2, inheritColor: true,
                    inheritVelocity: 0.25,
                    config: { images: ['spark_a', 'spark_b', 'spark_c'], layer: 'world',
                        space: 'world', blend: 'add', angleMin: 0, angleMax: 360,
                        speedMin: 0.5, speedMax: 1.5, lifeMin: 20, lifeMax: 34,
                        scaleStart: 0.65, scaleEnd: 0.1, opacityStart: 220, opacityEnd: 0 } },
                { trigger: 'lifeFraction', at: 0.5, count: 10, inheritColor: true,
                    config: { images: ['star_a', 'star_b'], layer: 'world', space: 'world',
                        blend: 'add', angleMin: 0, angleMax: 360, speedMin: 0.8,
                        speedMax: 2, life: 42, scaleStart: 0.55, scaleEnd: 1,
                        opacityStart: 230, opacityEnd: 0, vRotMin: -5, vRotMax: 5 } },
                { trigger: 'death', count: 18, inheritColor: true, inheritVelocity: 0.3,
                    config: { images: ['shard_a', 'shard_b', 'shard_c'], layer: 'world',
                        space: 'world', blend: 'add', angleMin: 0, angleMax: 360,
                        speedMin: 1.2, speedMax: 3.6, gravityY: 0.07,
                        lifeMin: 26, lifeMax: 44, scaleStart: 0.8, scaleEnd: 0.15,
                        opacityStart: 240, opacityEnd: 0, faceVelocity: true,
                        subEmitters: [{ trigger: 'death', count: 3, maxDepth: 3,
                            inheritColor: true,
                            config: { images: ['mote_a', 'mote_b'], layer: 'world',
                                space: 'world', blend: 'add', angleMin: 0, angleMax: 360,
                                speedMin: 0.2, speedMax: 0.8, life: 36,
                                scaleStart: 0.45, scaleEnd: 0.9,
                                opacityStart: 180, opacityEnd: 0 } }] } }
            ]
        });
        playSe('Darkness1', 30, 100);
    }

    function stationGallery() {
        var pc = core();
        var p = playerPoint();
        var d = dummyPoint();
        var elements = ['fire', 'water', 'earth', 'air', 'holy', 'shadow', 'poison', 'heal', 'physical'];
        var i;
        if (!pc || typeof pc.hasPreset !== 'function' || !pc.hasPreset('particlebattle_fire_cast')) {
            notify('ParticleBattle presets unavailable. Check plugin order.');
            return;
        }
        for (i = 0; i < elements.length; i++) {
            (function(index) {
                var element = elements[index];
                var row = index - 4;
                delayed(index * 42, function() {
                    emitter('particlebattle_' + element + '_cast', {
                        x: p.x, y: p.y - 28 + row * 4,
                        interval: 6, burstCount: 3, initialBurst: 8,
                        duration: 36, maxParticles: 28
                    });
                    delayed(30, function() {
                        var frames = 42;
                        spawn('particlebattle_' + element + '_projectile', {
                            x: p.x + 24, y: p.y - 36 + row * 4,
                            vx: (d.x - p.x - 24) / frames,
                            vy: (d.y - p.y) / frames,
                            life: frames
                        });
                    });
                    delayed(72, function() {
                        emitter('particlebattle_' + element + '_impact', {
                            x: d.x, y: d.y - 28 + row * 4,
                            interval: 4, burstCount: 6, initialBurst: 14,
                            duration: 20, maxParticles: 36
                        });
                    });
                });
            })(i);
        }
        notify('Elemental gallery: cast, projectile, impact at dummy.');
    }

    function stationBeams() {
        var beams = window.ParticleBeams;
        var p = playerPoint();
        var d = dummyPoint();
        var dummy = dummyEvent();
        if (!beams) { notify('ParticleBeams unavailable.'); return; }
        if (beams.registerScript) {
            beams.registerScript('testground_anchor', function(ctx) {
                if (!window.ParticleBeams) return;
                var from = ctx.startPt || p;
                var to = ctx.endPt || d;
                window.ParticleBeams.fireBeam(from, to, {
                    image: 'spark', blend: 'add', layer: 'world', space: 'world',
                    count: 28, life: 22, waveAmp: 7, waveFreq: 0.3,
                    ribbon: true, scaleStart: 0.9, scaleEnd: 0.25,
                    opacityStart: 240, opacityEnd: 0
                }, 0);
                window.ParticleBeams.fireBeam(
                    { x: from.x, y: from.y - 42 }, { x: to.x, y: to.y - 42 }, {
                        image: 'beam', blend: 'add', layer: 'world', space: 'world',
                        count: 22, life: 18, waveAmp: 0, taper: false,
                        faceVelocity: true, scaleStart: 0.75, scaleEnd: 0.45,
                        opacityStart: 235, opacityEnd: 0
                    }, 12);
            });
        }
        var handle = beams.startBeamEmitter('player', dummy ? dummy.eventId() : d, {
            image: 'spark', blend: 'add', layer: 'world', space: 'world',
            count: 26, life: 20, waveAmp: 8, waveFreq: 0.3,
            ribbon: true, duration: 72, interval: 3,
            scaleStart: 0.95, scaleEnd: 0.2, opacityStart: 245, opacityEnd: 0
        });
        if (handle) _beamHandles.push(handle);
        delayed(84, function() {
            beams.fireBeam({ x: p.x, y: p.y - 24 }, { x: d.x, y: d.y - 24 }, {
                image: 'beam', blend: 'add', layer: 'world', space: 'world',
                count: 24, life: 20, waveAmp: 0, taper: false, faceVelocity: true,
                scaleStart: 0.85, scaleEnd: 0.5, opacityStart: 250, opacityEnd: 0
            }, 0);
        });
        delayed(120, function() {
            // Script-shaped anchor beam: registered above, fired through the
            // same fireBeam path a js/beams script uses.
            beams.fireBeam({ x: p.x, y: p.y - 58 }, { x: d.x, y: d.y - 58 }, {
                image: 'spark', blend: 'add', layer: 'world', space: 'world',
                count: 30, life: 24, waveAmp: 10, waveFreq: 0.35,
                ribbon: true, scaleStart: 1, scaleEnd: 0.2,
                opacityStart: 250, opacityEnd: 0
            }, 24);
        });
        playSe('Thunder1', 28, 110);
    }

    function stationAtmosphere() {
        _stage.atmosphere = (_stage.atmosphere + 1) % 4;
        if (_stage.atmosphere === 1) {
            setToggle('cloud', false); setToggle('mist', true); setToggle('ripples', false);
            notify('Atmosphere: rolling mist ON.');
        } else if (_stage.atmosphere === 2) {
            setToggle('mist', false); setToggle('cloud', true);
            notify('Atmosphere: cloud layers ON.');
        } else if (_stage.atmosphere === 3) {
            setToggle('ripples', true);
            notify('Atmosphere: cloud layers + Region 254 ripples ON.');
        } else {
            setToggle('mist', false); setToggle('cloud', false); setToggle('ripples', false);
            notify('Atmosphere: OFF.');
        }
    }

    function stationGodRays() {
        _stage.godrays = (_stage.godrays + 1) % 3;
        if (_stage.godrays === 1) {
            setToggle('godrays', true); setToggle('spotlight', false);
            notify('Preserved god rays ON.');
        } else if (_stage.godrays === 2) {
            setToggle('spotlight', true);
            notify('God rays + player spotlight ON.');
        } else {
            setToggle('godrays', false); setToggle('spotlight', false);
            notify('God rays + spotlight OFF.');
        }
    }

    function stationEffects() {
        _stage.effects = (_stage.effects + 1) % 4;
        if (_stage.effects === 1) {
            setToggle('foliage', true); setToggle('vignette', false); setToggle('swarm', false);
            notify('Effects: wind foliage ON.');
        } else if (_stage.effects === 2) {
            setToggle('vignette', true);
            notify('Effects: foliage + pulse vignette ON.');
        } else if (_stage.effects === 3) {
            setToggle('swarm', true);
            notify('Effects: foliage + vignette + swarm ON.');
        } else {
            setToggle('foliage', false); setToggle('vignette', false); setToggle('swarm', false);
            notify('Effects: OFF.');
        }
    }

    function stationFootprints() {
        var decals = window.ParticleDecals;
        if (!decals || typeof decals.stampFootprint !== 'function') {
            notify('ParticleDecals unavailable.');
            return;
        }
        if (typeof $gamePlayer !== 'undefined' && $gamePlayer) {
            decals.stampFootprint($gamePlayer, 255);
            delayed(12, function() { decals.stampFootprint($gamePlayer, 254); });
            delayed(24, function() { decals.stampFootprint($gamePlayer, 253); });
        }
        notify([
            'Manual stamps: 255 footprint, 254 ring, 253 glow.',
            'Walk east through the preserved region rectangles.',
            'Cleanup preserves decals. Script clear:',
            'ParticleTestGround.clearDecals()'
        ]);
        playSe('Cursor1', 28, 100);
    }

    function stationStress() {
        var p = playerPoint();
        var families = [
            ['ember_a', 'ember_b', 'flame_a', 'flame_b'],
            ['droplet_a', 'droplet_b', 'bubble_a', 'bubble_b'],
            ['leaf_a', 'leaf_b', 'leaf_c', 'petal_a'],
            ['spark_a', 'spark_b', 'spark_c', 'star_a'],
            ['smoke_a', 'smoke_b', 'smoke_c', 'mote_b'],
            ['shard_a', 'shard_b', 'shard_c', 'dust_a']
        ];
        var palettes = [
            ['#ffffff', '#ffd23e', '#ff6a1a'], ['#ffffff', '#bfe9ff', '#2f7fe0'],
            ['#ffffff', '#b8f04a', '#2e7a12'], ['#ffffff', '#ffe98a', '#f4c542'],
            ['#e8dcff', '#a678ff', '#5a2ea6'], ['#fff2d8', '#e0a458', '#9a5a24']
        ];
        var i;
        for (i = 0; i < families.length; i++) {
            emitter({
                tag: tag('stress'), images: families[i], imageMode: 'random',
                layer: 'world', space: 'world', blend: i === 4 ? 'normal' : 'add',
                shape: 'circle', radius: 58, angleMin: 0, angleMax: 360,
                speedMin: 0.5, speedMax: 2.4, gravityY: i % 2 ? 0.035 : -0.025,
                damping: 0.986, waveAmp: 0.55, waveFreq: 0.09,
                lifeMin: 48, lifeMax: 84, scaleStart: 0.55, scaleEnd: 1.05,
                opacityStart: 215, opacityEnd: 0, palette: palettes[i],
                vRotMin: -4, vRotMax: 4,
                trail: { interval: 6, life: 14, image: 'glow', blend: 'add',
                    scaleStart: 0.4, scaleEnd: 0.05, opacityStart: 80,
                    opacityEnd: 0, inheritColor: true, maxCount: 2 },
                subEmitters: [{ trigger: 'death', count: 1, probability: 0.35,
                    inheritColor: true,
                    config: { image: 'mote_a', layer: 'world', space: 'world',
                        blend: 'add', speedMin: 0.1, speedMax: 0.5,
                        angleMin: 0, angleMax: 360, life: 30,
                        scaleStart: 0.4, scaleEnd: 0.8,
                        opacityStart: 150, opacityEnd: 0 } }]
            }, {
                x: p.x + (i % 3 - 1) * 112,
                y: p.y - 84 + Math.floor(i / 3) * 112,
                interval: 6, burstCount: 2, initialBurst: 8,
                duration: 600, maxParticles: 24
            });
        }
        notify(['Bounded stress: 6 emitters, cap 24 each plus capped trails, 10 seconds.', statsText()]);
        playSe('Magic3', 30, 95);
    }

    function registerLegacyPresets() {
        var pc = core();
        if (!pc || _legacyRegistered) return;
        _legacyRegistered = true;
        pc.registerPreset('testground_legacy_glow', {
            image: 'glow', frames: 1, layer: 'overlay', space: 'screen',
            blend: 'add', follow: 'camera', life: 90,
            scaleStart: 1.1, scaleEnd: 1.5, scalePulseAmp: 0.12,
            scalePulseFreq: 0.1, opacityStart: 70, opacityEnd: 0,
            opacityPulseAmp: 25, opacityPulseFreq: 0.12, easing: 'easeInOut'
        });
        pc.registerPreset('testground_legacy_spark', {
            image: 'spark', frames: 1, layer: 'world', space: 'world',
            blend: 'add', shape: 'arc', radius: 10, arcStart: -120, arcEnd: -60,
            angle: -90, angleSpread: 35, speedMin: 2, speedMax: 4.5,
            gravityY: 0.14, damping: 0.985, faceVelocity: true,
            lifeMin: 25, lifeMax: 45, scaleStart: 1, scaleEnd: 0.2,
            opacityStart: 255, opacityEnd: 0, easing: 'easeOut'
        });
        pc.registerPreset('testground_legacy_ring', {
            image: 'ring', frames: 1, layer: 'ground', space: 'world',
            blend: 'add', speed: 0, life: 45, scaleStart: 0.15,
            scaleEnd: 2.2, opacityStart: 210, opacityEnd: 0, easing: 'easeOut'
        });
    }

    function stationLegacy() {
        var p = playerPoint();
        registerLegacyPresets();
        emitter('testground_legacy_glow', {
            tag: tag('legacy'), interval: 25, burstCount: 2,
            maxParticles: 6, duration: 300
        });
        emitter('testground_legacy_spark', {
            tag: tag('legacy'), follow: 'player', followOffsetY: -24,
            interval: 6, burstMin: 2, burstMax: 5, initialBurst: 10,
            duration: 180, maxParticles: 36
        });
        emitter('testground_legacy_ring', {
            tag: tag('legacy'), x: p.x, y: p.y + 18, interval: 22,
            intervalJitter: 0.25, burstCount: 1, duration: 240, maxParticles: 12
        });
        // Remaining legacy shapes and physics in one bounded pass.
        var shapes = [
            { shape: 'point', image: 'star' },
            { shape: 'line', image: 'mote', width: 120, height: 0 },
            { shape: 'rect', image: 'leaf', width: 140, height: 36 },
            { shape: 'circle', image: 'smoke', radius: 52 },
            { shape: 'ring', image: 'shards', radius: 64, innerRadius: 48 }
        ];
        var i;
        for (i = 0; i < shapes.length; i++) {
            (function(index) {
                delayed(index * 30, function() {
                    var cfg = {
                        tag: tag('legacy'), layer: 'world', space: 'world',
                        blend: shapes[index].image === 'leaf' || shapes[index].image === 'smoke' ? 'normal' : 'add',
                        angleMin: 0, angleMax: 360, speedMin: 0.3, speedMax: 1.4,
                        gravityY: 0.025, damping: 0.99, tangentialAccel: 0.012,
                        waveAmp: 0.7, waveFreq: 0.08, lifeMin: 55, lifeMax: 90,
                        scaleStart: 0.55, scaleEnd: 1, opacityStart: 205,
                        opacityEnd: 0, vRotMin: -3, vRotMax: 3,
                        skewX: 0, skewY: 0, skewXEnd: 0.08, skewYEnd: -0.05
                    };
                    var key;
                    for (key in shapes[index]) {
                        if (Object.prototype.hasOwnProperty.call(shapes[index], key)) cfg[key] = shapes[index][key];
                    }
                    emitter(cfg, {
                        x: p.x + (index - 2) * 72, y: p.y - 54,
                        interval: 9, burstCount: 3, initialBurst: 8,
                        duration: 120, maxParticles: 28
                    });
                });
            })(i);
        }
        delayed(165, function() {
            emitter({
                tag: tag('legacy'), image: 'star', layer: 'world', space: 'world',
                blend: 'add', orbitCenterX: p.x, orbitCenterY: p.y - 54,
                orbitRadius: 64, orbitSpeed: 5, orbitRadiusRate: -0.3,
                vRot: 8, life: 80, scaleStart: 0.4, scaleEnd: 1.05,
                opacityStart: 235, opacityEnd: 0, easing: 'easeInOut'
            }, { x: p.x, y: p.y - 54, interval: 8, burstCount: 2,
                duration: 160, maxParticles: 24 });
        });
        playSe('Decision1', 30, 100);
    }

    var STATIONS = {
        help: stationHelp,
        cleanup: function() { cleanup(false); notify('Test particles and toggles cleared. Decals preserved.'); },
        stats: function() { notify(statsText(), true); },
        variants: stationVariants,
        flipbooks: stationFlipbooks,
        trails: stationTrails,
        subemitters: stationSubEmitters,
        gallery: stationGallery,
        beams: stationBeams,
        atmosphere: stationAtmosphere,
        godrays: stationGodRays,
        effects: stationEffects,
        footprints: stationFootprints,
        stress: stationStress,
        legacy: stationLegacy
    };

    function station(name) {
        var key = String(name || '').toLowerCase();
        if (!STATIONS[key]) {
            notify('Unknown particle station: ' + key);
            return false;
        }
        STATIONS[key]();
        return true;
    }

    function stationNames() {
        var out = [];
        var key;
        for (key in STATIONS) {
            if (Object.prototype.hasOwnProperty.call(STATIONS, key)) out.push(key);
        }
        out.sort();
        return out;
    }

    window.ParticleTestGround = {
        _installed: true,
        station: station,
        cleanup: cleanup,
        clearDecals: clearDecals,
        statsText: statsText,
        toggle: toggle,
        toggleState: toggleState,
        stationNames: stationNames
    };
})();
