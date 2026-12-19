/*:
 * @plugindesc v2.0.0 Map005 particle testing ground: Phase 1 + fields, collision, depth, presets, residue.
 * @author
 *
 * @help
 * ParticleTestGround.js
 * ===================================
 * Load after ParticleCore, ParticleDecals, ParticleAtmosphere,
 * ParticleEffects, ParticleBattle, and ParticlePresets.
 *
 * Public API (window.ParticleTestGround):
 *   station(name)       Run one named Map005 test station.
 *   cleanup(clearDecalsToo)
 *                       Stop test emitters/fields/presets and every toggled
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
 *   gallery, fields, atmosphere, godrays, effects, footprints, stress,
 *   collision, depth, presets, residue.
 * Region fields: 240 E wind, 241 W wind, 242 vortex, 243 attractor,
 * 244 repulsor, 245 turbulence, 246 updraft, 247 downdraft, 248 calm,
 * 249 N wind, 250 S wind, 251 clockwise vortex.
 *
 * Atmosphere, godrays, and effects stations advance through staged
 * combinations and then switch off, so every preserved feature can be
 * inspected alone and combined. All test particles use testground:*
 * tags and bounded counts/durations. Residue station demonstrates
 * fading lingering residue. Battle stations are authored as map Battle Processing
 * commands so escape/lose handling remains native MV behaviour.
 */
(function() {
    'use strict';

    if (window.ParticleTestGround && window.ParticleTestGround._installed) return;

    var TAG_PREFIX = 'testground:';
    var _emitters = [];
    var _presetHandles = [];
    var _presetIndex = 0;
    var _tags = Object.create(null);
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
        return 'Particles ' + (s.activeParticles || 0) + ' | Fields ' + (s.activeFields || 0) + ' | Collisions ' + (s.collisions || 0) + ' | ' + + '/' + (s.poolSize || 0) +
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
        if (window.ParticlePresets && window.ParticlePresets.stop) {
            for (i = 0; i < _presetHandles.length; i++) window.ParticlePresets.stop(_presetHandles[i]);
        }
        _presetHandles.length = 0;
        if (pc && typeof pc.clearFields === 'function') pc.clearFields();
        if (pc && typeof pc.killByTag === 'function') {
            var key;
            for (key in _tags) {
                if (Object.prototype.hasOwnProperty.call(_tags, key)) pc.killByTag(key);
            }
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
            'Region fields 240-251 are painted in separated zones.',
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
        delayed(430, function() {
            emitter('particlebattle_fire_residue', {x:d.x,y:d.y+24,tag:tag('gallery-residue'),duration:300});
        });
        notify('Elemental gallery: cast, projectile, impact, residue at dummy.');
    }

    function stationFields() {
        var pc = core();
        var p = playerPoint();
        var d = dummyPoint();
        if (!pc || !pc.createField) { notify('ParticleCore fields unavailable.'); return; }
        pc.createField({id:'testground:vortex',type:'vortex',x:d.x,y:d.y-36,radius:150,
            strength:0.075,space:'world',tags:[tag('fields')],life:420});
        pc.createField({id:'testground:wind',type:'wind',x:p.x,y:p.y-30,width:360,height:220,
            angle:-12,strength:0.035,space:'world',tags:[tag('fields')],life:420});
        emitter({tag:tag('fields'),images:['leaf','leaf_a','leaf_b','mote','mote_a'],
            layer:'world',space:'world',blend:'screen',shape:'rect',width:420,height:180,
            lifeMin:180,lifeMax:320,vxMin:-0.2,vxMax:0.5,vyMin:-0.25,vyMax:0.25,
            waveAmp:12,waveFreq:0.035,vRotMin:-3,vRotMax:3,scaleStart:0.5,scaleEnd:0.75,
            opacityStart:215,opacityEnd:90,depthSort:true,
            shadow:{image:'glow',offsetY:28,scaleX:0.8,scaleY:0.25,opacity:55}},
            {x:(p.x+d.x)/2,y:p.y-42,interval:5,burstCount:3,initialBurst:24,duration:420,maxParticles:90});
        // Region-zone samplers: particles inherit painted region forces.
        var zones=[[3,5],[3,9],[3,13],[7,15],[11,15],[15,15],[27,5],[31,5],[31,15],[27,16],[19,18],[23,17]];
        var ts=tileSize();
        for(var i=0;i<zones.length;i++){
            emitter({tag:tag('region-fields'),images:['mote','leaf_a','spark_b'],
                layer:'world',space:'world',blend:'add',shape:'rect',width:110,height:110,
                lifeMin:150,lifeMax:260,speedMin:0.08,speedMax:0.35,angleMin:0,angleMax:360,
                scaleStart:0.42,scaleEnd:0.65,opacityStart:210,opacityEnd:70,depthSort:true},
                {x:(zones[i][0]+0.5)*ts.w,y:(zones[i][1]+0.5)*ts.h,interval:10,burstCount:2,initialBurst:8,duration:480,maxParticles:24});
        }
        notify(['Force fields: explicit vortex/wind plus region samplers.','Walk zones 240-251; leaves/motes respond by tile region.']);
        playSe('Wind1',30,105);
    }

    function stationCollision() {
        var p=playerPoint(), d=dummyPoint(), groundY=p.y+82;
        emitter({tag:tag('collision'),images:['droplet_a','droplet_b','bubble_a'],
            layer:'world',space:'world',blend:'screen',shape:'rect',width:300,height:16,
            lifeMin:130,lifeMax:220,vxMin:-1.1,vxMax:1.1,vyMin:0.4,vyMax:1.6,gravityY:0.11,
            scaleStart:0.5,scaleEnd:0.65,opacityStart:225,opacityEnd:120,depthSort:true,
            collide:{groundY:groundY,response:'splash',radius:3,cooldown:8},
            subEmitters:[{trigger:'collision',count:2,config:{images:['splash_a','splash_b','ring_a'],
                layer:'ground',space:'world',blend:'screen',life:24,scaleXStart:0.3,scaleXEnd:1,
                scaleYStart:0.14,scaleYEnd:0.38,opacityStart:180,opacityEnd:0}}]},
            {x:p.x,y:p.y-150,interval:4,burstCount:3,initialBurst:18,duration:360,maxParticles:90});
        emitter({tag:tag('collision'),images:['spark_a','spark_b','shard_a'],
            layer:'world',space:'world',blend:'add',lifeMin:150,lifeMax:240,
            speedMin:2.2,speedMax:4.2,angleMin:-35,angleMax:35,gravityY:0.12,damping:0.992,
            scaleStart:0.5,scaleEnd:0.22,opacityStart:255,opacityEnd:80,
            collide:{groundY:groundY,rects:[{x:d.x-42,y:groundY-96,width:84,height:96}],
                response:'bounce',restitution:0.58,friction:0.82,radius:3,cooldown:5},
            trail:{interval:3,life:12,opacityStart:110,opacityEnd:0,scaleStart:0.32,scaleEnd:0.05}},
            {x:p.x-120,y:p.y-70,interval:7,burstCount:3,initialBurst:12,duration:360,maxParticles:70});
        spawn({tag:tag('collision'),image:'ring_a',layer:'ground',space:'world',blend:'screen',
            x:p.x,y:groundY,life:360,scaleXStart:3.2,scaleXEnd:3.2,scaleYStart:0.28,scaleYEnd:0.28,
            opacityStart:120,opacityEnd:120,tint:0x7fd8ff});
        notify('Collision: droplet splash sub-emitters + spark bounce/blocker.');
        playSe('Water1',30,110);
    }

    function stationDepth() {
        var p=playerPoint();
        for(var row=0;row<5;row++){
            emitter({tag:tag('depth'),images:['mote','orb_a','leaf_a','star_a'],
                layer:'world',space:'world',blend:'add',shape:'rect',width:460,height:8,
                lifeMin:220,lifeMax:360,vxMin:0.25,vxMax:0.75,vyMin:-0.05,vyMax:0.08,
                waveAmp:8,waveFreq:0.03,scaleStart:0.62,scaleEnd:0.72,opacityStart:225,opacityEnd:130,
                depthSort:true,depthFarY:p.y-130,depthNearY:p.y+130,
                depthScale:[0.42,1.25],depthOpacity:[0.35,1],
                shadow:{image:'glow',offsetY:30,scaleX:0.95,scaleY:0.28,opacity:85}},
                {x:p.x-220,y:p.y-120+row*60,interval:9,burstCount:2,initialBurst:10,duration:420,maxParticles:36});
        }
        notify('Depth: Y-sort, depth scale/opacity, ground shadows by row.');
        playSe('Bell1',28,112);
    }

    function stationPresets() {
        var presets=window.ParticlePresets;
        var p=playerPoint(), d=dummyPoint();
        if(!presets||!presets.list){notify('ParticlePresets unavailable.');return;}
        var names=presets.list();
        var name=names[_presetIndex%names.length];_presetIndex++;
        var handle=presets.start(name,(p.x+d.x)/2,p.y-24,{tag:tag('presets'),duration:420});
        if(handle)_presetHandles.push(handle);
        notify('Preset ' + _presetIndex + '/' + names.length + ': ' + name + '. Activate again for next.');
        playSe('Magic1',28,108);
    }

    function stationResidue() {
        var p=playerPoint(), d=dummyPoint();
        var elements=['fire','water','earth','air','holy','shadow','poison','heal','physical'];
        for(var i=0;i<elements.length;i++){
            (function(index){
                delayed(index*48,function(){
                    emitter('particlebattle_'+elements[index]+'_residue',{
                        x:d.x+(index%3-1)*72,y:d.y+34+Math.floor(index/3)*34,
                        tag:tag('residue'),duration:360,interval:7,burstCount:2,maxParticles:42});
                });
            })(i);
        }
        if(window.ParticlePresets){
            var h=window.ParticlePresets.start('residue_poison',p.x,p.y+42,{tag:tag('residue'),duration:360});
            if(h)_presetHandles.push(h);
        }
        notify('Lingering residue: nine elements at dummy, fading over seconds.');
        playSe('Poison',28,96);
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

    var STATIONS = {
        help: stationHelp,
        cleanup: function() { cleanup(false); notify('Test particles and toggles cleared. Decals preserved.'); },
        stats: function() { notify(statsText(), true); },
        variants: stationVariants,
        flipbooks: stationFlipbooks,
        trails: stationTrails,
        subemitters: stationSubEmitters,
        gallery: stationGallery,
        fields: stationFields,
        atmosphere: stationAtmosphere,
        godrays: stationGodRays,
        effects: stationEffects,
        footprints: stationFootprints,
        stress: stationStress,
        collision: stationCollision,
        depth: stationDepth,
        presets: stationPresets,
        residue: stationResidue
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
