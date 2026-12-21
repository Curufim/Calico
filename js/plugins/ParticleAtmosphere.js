/*:
 * @plugindesc v1.1.0 Smooth 8-direction rolling mist (cloud1-3) via ParticleAtmosphere.StartMist(dir) and subtle Region 254 ripples.
 * @author
 *
 * @help
 * ParticleAtmosphere.js
 * ===================================
 * Phase 4 module built on ParticleCore.js:
 *  - ParticleAtmosphere.StartMist(direction): 8-direction rolling mist using
 *    cloud1.png, cloud2.png, and cloud3.png crossing toward the opposite direction
 *  - Region ID 254 subtle ground ripples using ring.png
 *
 * Supported directions for StartMist(direction):
 *   Numpad: 2 (S), 8 (N), 4 (W), 6 (E), 1 (SW), 3 (SE), 7 (NW), 9 (NE)
 *   Words:  'south'/'down', 'north'/'up', 'west'/'left', 'east'/'right',
 *           'southwest'/'down-left', 'southeast'/'down-right',
 *           'northwest'/'up-left', 'northeast'/'up-right'
 *
 * Public API (window.ParticleAtmosphere):
 *   StartMist(direction, opts)
 *   startCloudLayers(customLayers)
 *   stopCloudLayers()
 *   startWaterRipples(opts)
 *   stopWaterRipples()
 *   spawnRippleAt(worldX, worldY, opts)
 *   stopAll()
 */
(function() {
    'use strict';

    // ================================================================
    // Top-Level Tunable Parameters (Calibrated for Slow, Smooth Motion)
    // ================================================================
    var CLOUD_SPRITES          = ['cloud1', 'cloud2', 'cloud3'];

    // Mist crossing settings (designed to traverse full screen smoothly)
    var MIST_SPEED             = 0.28;   // Slow world/screen drift speed (px/frame)
    var MIST_LIFE              = 3000;    // Long life so mist crosses the screen
    var MIST_INTERVAL          = 90;     // Frames between mist spawns
    var MIST_BURST_COUNT       = 1;
    var MIST_SCALE_START       = 1.15;
    var MIST_SCALE_END         = 1.38;
    var MIST_OPACITY_START     = 64;
    var MIST_OPACITY_END       = 0;
    var MIST_LAYER             = 'overlay';
    var MIST_SPACE             = 'screen';
    var MIST_BLEND_MODE        = 'normal';
    var MIST_EASING            = 'easeInOut';

    // Default multi-band config (also used by startCloudLayers)
    var CLOUD_LAYERS_CONFIG = [
        {
            name: 'far_mist',
            layer: 'ground',
            space: 'screen',
            blend: 'normal',
            speed: 0.18,
            interval: 85,
            burstCount: 1,
            life: 1100,
            scaleStart: 1.35,
            scaleEnd: 1.55,
            opacityStart: 42,
            opacityEnd: 0
        },
        {
            name: 'mid_mist',
            layer: 'overlay',
            space: 'screen',
            blend: 'normal',
            speed: 0.28,
            interval: 65,
            burstCount: 1,
            life: 920,
            scaleStart: 1.1,
            scaleEnd: 1.32,
            opacityStart: 62,
            opacityEnd: 0
        }
    ];

    // Subtle Region 254 water ripple settings
    var WATER_REGION_ID        = 254;
    var RIPPLE_SPRITE          = 'ring';
    var RIPPLE_INTERVAL        = 38;     // Slower, gentler cadence (frames)
    var RIPPLE_MAX_PER_WAVE    = 2;      // Fewer simultaneous ripples
    var RIPPLE_LIFE            = 72;     // Slower expansion over 72 frames
    var RIPPLE_SCALE_START     = 0.08;   // Smaller initial size
    var RIPPLE_SCALE_END       = 0.65;   // Compact max ripple radius
    var RIPPLE_OPACITY_START   = 145;
    var RIPPLE_OPACITY_END     = 0;
    var RIPPLE_BLEND_MODE      = 'add';
    var RIPPLE_LAYER           = 'ground';
    var RIPPLE_SPACE           = 'world';
    var RIPPLE_EASING          = 'easeOut';

    // ================================================================
    // Internal State
    // ================================================================
    var _cloudTimers = [];
    var _cloudRunning = false;

    // m12: NaN opts must not poison timers (Math.max(10, NaN) is
    // NaN and a NaN timer never fires / never stops).
    function finiteNum(val, fallback) {
        if (val == null || val === '') return fallback;
        var n = Number(val);
        return isFinite(n) ? n : fallback;
    }

    var _waterRunning = false;
    var _rippleTimer = 0;
    var _waterTilesCache = null;
    var _waterCacheMapId = null;

    function getViewportSize() {
        return {
            w: (typeof Graphics !== 'undefined' && Graphics.width) ? Graphics.width : 960,
            h: (typeof Graphics !== 'undefined' && Graphics.height) ? Graphics.height : 540
        };
    }

    function pickCloudImage(indexHint) {
        if (!CLOUD_SPRITES || CLOUD_SPRITES.length === 0) return 'glow';
        if (typeof indexHint === 'number') {
            return CLOUD_SPRITES[Math.abs(indexHint) % CLOUD_SPRITES.length];
        }
        return CLOUD_SPRITES[Math.floor(Math.random() * CLOUD_SPRITES.length)];
    }

    // ================================================================
    // 8-Direction Vector Helper
    // ================================================================
    // Normalizes direction into a unit movement vector (dx, dy)
    // "Start on given direction and cross toward the opposite direction":
    //   e.g., direction = 'right' (6) -> spawns on right / moves toward left (-1, 0),
    //   or if you think of "from left to right" vs "from direction to opposite":
    //   Below, `dir` is the starting side/direction (e.g. 'left'/4 starts on left and
    //   moves right (+1, 0) toward the opposite side; 'right'/6 starts on right and
    //   moves left (-1, 0) toward the opposite side).
    //   m11: vertical/diagonal use the same origin-side rule:
    //   'south'/2 starts at the bottom and moves up; 'north'/8
    //   starts at the top and moves down. (Previously vertical was
    //   movement-direction while horizontal was origin-side.)
    function resolveEightDirection(dirInput) {
        var norm = String(dirInput == null ? 'left' : dirInput).toLowerCase().trim().replace(/[\s_]+/g, '-');
        var map = {
            '2': { x: 0, y: -1 },
            'down': { x: 0, y: -1 },
            'south': { x: 0, y: -1 },
            's': { x: 0, y: -1 },

            '8': { x: 0, y: 1 },
            'up': { x: 0, y: 1 },
            'north': { x: 0, y: 1 },
            'n': { x: 0, y: 1 },

            '4': { x: 1, y: 0 },
            'left': { x: 1, y: 0 },
            'west': { x: 1, y: 0 },
            'w': { x: 1, y: 0 },

            '6': { x: -1, y: 0 },
            'right': { x: -1, y: 0 },
            'east': { x: -1, y: 0 },
            'e': { x: -1, y: 0 },

            '1': { x: 1, y: -1 },
            'down-left': { x: 1, y: -1 },
            'bottom-left': { x: 1, y: -1 },
            'southwest': { x: 1, y: -1 },
            'sw': { x: 1, y: -1 },

            '3': { x: -1, y: -1 },
            'down-right': { x: -1, y: -1 },
            'bottom-right': { x: -1, y: -1 },
            'southeast': { x: -1, y: -1 },
            'se': { x: -1, y: -1 },

            '7': { x: 1, y: 1 },
            'up-left': { x: 1, y: 1 },
            'top-left': { x: 1, y: 1 },
            'northwest': { x: 1, y: 1 },
            'nw': { x: 1, y: 1 },

            '9': { x: -1, y: 1 },
            'up-right': { x: -1, y: 1 },
            'top-right': { x: -1, y: 1 },
            'northeast': { x: -1, y: 1 },
            'ne': { x: -1, y: 1 }
        };

        var raw = map[norm] || { x: 1, y: 0 };
        var len = Math.sqrt(raw.x * raw.x + raw.y * raw.y) || 1;
        return {
            moveX: raw.x / len,
            moveY: raw.y / len,
            rawX: raw.x,
            rawY: raw.y
        };
    }

    function computeStartPositionForDirection(dirVec, vp, margin) {
        var m = margin != null ? margin : 110;
        var x;
        var y;

        // Horizontal start edge based on moveX (moveX > 0 means starting on left edge)
        if (dirVec.moveX > 0.1) {
            x = -m;
        } else if (dirVec.moveX < -0.1) {
            x = vp.w + m;
        } else {
            x = Math.random() * vp.w;
        }

        // Vertical start edge based on moveY (moveY > 0 means starting on top edge)
        if (dirVec.moveY > 0.1) {
            y = -m;
        } else if (dirVec.moveY < -0.1) {
            y = vp.h + m;
        } else {
            y = Math.random() * vp.h;
        }

        // For pure horizontal drift, scatter vertically across the screen
        if (Math.abs(dirVec.moveX) > 0.9 && Math.abs(dirVec.moveY) < 0.01) {
            y = vp.h * 0.08 + Math.random() * (vp.h * 0.84);
        }
        // For pure vertical drift, scatter horizontally across the screen
        if (Math.abs(dirVec.moveY) > 0.9 && Math.abs(dirVec.moveX) < 0.01) {
            x = vp.w * 0.08 + Math.random() * (vp.w * 0.84);
        }

        return { x: x, y: y };
    }

    // ================================================================
    // 1 & 2. Layered Fog & 8-Direction Rolling Mist (cloud1-3.png)
    // ================================================================
    function spawnMistParticle(cfg, spriteIndex, seedProgress) {
        if (!window.ParticleCore || typeof window.ParticleCore.spawn !== 'function') return;
        var vp = getViewportSize();
        var dirVec = resolveEightDirection(cfg.direction);
        var speed = finiteNum(cfg.speed, MIST_SPEED);
        var life = Math.max(60, finiteNum(cfg.life, MIST_LIFE));

        var startPt = computeStartPositionForDirection(dirVec, vp, 110);
        var vx = dirVec.moveX * speed;
        var vy = dirVec.moveY * speed;

        var x = startPt.x;
        var y = startPt.y;
        var ageOffset = 0;

        if (typeof seedProgress === 'number' && seedProgress > 0 && seedProgress < 1) {
            ageOffset = Math.floor(life * seedProgress);
            x += vx * ageOffset;
            y += vy * ageOffset;
        }

        var p = window.ParticleCore.spawn({
            tag: 'mist',
            priority: 'ambient',
            image: pickCloudImage(spriteIndex),
            frames: 1,
            layer: cfg.layer || MIST_LAYER,
            space: cfg.space || MIST_SPACE,
            blend: cfg.blend || MIST_BLEND_MODE,
            x: x,
            y: y,
            vx: vx,
            vy: vy,
            life: Math.max(30, life - ageOffset),
            // m11: seeded particles start at the opacity/scale
            // their age implies, not full start values (pop).
            scaleStart: (function() {
                var a = finiteNum(cfg.scaleStart, MIST_SCALE_START);
                var b = finiteNum(cfg.scaleEnd, MIST_SCALE_END);
                var t = seedProgress > 0 ? seedProgress : 0;
                return a + (b - a) * t;
            })(),
            scaleEnd: finiteNum(cfg.scaleEnd, MIST_SCALE_END),
            opacityStart: (function() {
                var a = finiteNum(cfg.opacityStart, MIST_OPACITY_START);
                var b = finiteNum(cfg.opacityEnd, MIST_OPACITY_END);
                var t = seedProgress > 0 ? seedProgress : 0;
                var eased = t * t * (3 - 2 * t);
                return Math.round(a + (b - a) * eased);
            })(),
            opacityEnd: finiteNum(cfg.opacityEnd, MIST_OPACITY_END),
            easing: cfg.easing || MIST_EASING
        });

        return p;
    }

    function StartMist(direction, opts) {
        stopCloudLayers();
        var o = opts || {};
        var dir = direction != null ? direction : (o.direction != null ? o.direction : 'left');
        var cfg = {
            name: 'mist_8dir',
            direction: dir,
            layer: o.layer || MIST_LAYER,
            space: o.space || MIST_SPACE,
            blend: o.blend || MIST_BLEND_MODE,
            speed: finiteNum(o.speed, MIST_SPEED),
            interval: Math.max(10, finiteNum(o.interval, MIST_INTERVAL)),
            burstCount: Math.max(1, Math.min(16, Math.floor(finiteNum(o.burstCount, MIST_BURST_COUNT)))),
            life: Math.max(60, finiteNum(o.life, MIST_LIFE)),
            scaleStart: finiteNum(o.scaleStart, MIST_SCALE_START),
            scaleEnd: finiteNum(o.scaleEnd, MIST_SCALE_END),
            opacityStart: finiteNum(o.opacityStart, MIST_OPACITY_START),
            opacityEnd: finiteNum(o.opacityEnd, MIST_OPACITY_END),
            easing: o.easing || MIST_EASING
        };

        _cloudRunning = true;

        // Seed mist along the path so the screen already has drifting clouds immediately
        var seeds = [0.15, 0.4, 0.65, 0.85];
        for (var s = 0; s < seeds.length; s++) {
            spawnMistParticle(cfg, s, seeds[s]);
        }
        spawnMistParticle(cfg, 0, 0);

        _cloudTimers.push({
            cfg: cfg,
            timer: cfg.interval,
            counter: seeds.length + 1
        });
        syncAmbientSaveState();
    }

    function startCloudLayers(customLayers) {
        stopCloudLayers();
        var list = Array.isArray(customLayers) && customLayers.length > 0 ? customLayers : CLOUD_LAYERS_CONFIG;
        _cloudRunning = true;

        for (var i = 0; i < list.length; i++) {
            var cfg = {
                name: list[i].name || ('band_' + i),
                direction: list[i].direction || 'left',
                layer: list[i].layer || MIST_LAYER,
                space: list[i].space || MIST_SPACE,
                blend: list[i].blend || MIST_BLEND_MODE,
                speed: finiteNum(list[i].speed, finiteNum(list[i].speedX, MIST_SPEED)),
                interval: Math.max(10, finiteNum(list[i].interval, MIST_INTERVAL)),
                burstCount: Math.max(1, Math.min(16, Math.floor(finiteNum(list[i].burstCount, MIST_BURST_COUNT)))),
                life: Math.max(60, finiteNum(list[i].life, MIST_LIFE)),
                scaleStart: finiteNum(list[i].scaleStart, MIST_SCALE_START),
                scaleEnd: finiteNum(list[i].scaleEnd, MIST_SCALE_END),
                opacityStart: finiteNum(list[i].opacityStart, MIST_OPACITY_START),
                opacityEnd: finiteNum(list[i].opacityEnd, MIST_OPACITY_END),
                easing: list[i].easing || MIST_EASING
            };

            spawnMistParticle(cfg, i, 0.25);
            spawnMistParticle(cfg, i + 1, 0.65);
            spawnMistParticle(cfg, i + 2, 0);

            _cloudTimers.push({
                cfg: cfg,
                timer: cfg.interval,
                counter: i + 3
            });
        }
        syncAmbientSaveState();
    }

    function stopCloudLayers() {
        _cloudRunning = false;
        _cloudTimers = [];
        // M22: stop kills live mist particles, not only the timers.
        if (window.ParticleCore && typeof window.ParticleCore.killByTag === 'function') {
            window.ParticleCore.killByTag('mist');
        }
        syncAmbientSaveState();
    }

    function updateCloudLayers() {
        if (!_cloudRunning) return;
        for (var i = 0; i < _cloudTimers.length; i++) {
            var entry = _cloudTimers[i];
            entry.timer--;
            if (entry.timer <= 0) {
                var count = Math.max(1, Math.min(16, Math.floor(finiteNum(entry.cfg.burstCount, 1))));
                for (var c = 0; c < count; c++) {
                    entry.counter++;
                    spawnMistParticle(entry.cfg, entry.counter, 0);
                }
                entry.timer = Math.max(10, finiteNum(entry.cfg.interval, MIST_INTERVAL));
            }
        }
    }

    // ================================================================
    // 3. Subtle Animated Water Surface Ripples (Region ID 254 Only)
    // ================================================================
    function collectWaterRegionTiles() {
        if (typeof $gameMap === 'undefined' || !$gameMap) return [];
        var mapId = $gameMap.mapId ? $gameMap.mapId() : 0;
        if (_waterCacheMapId === mapId && _waterTilesCache) {
            return _waterTilesCache;
        }

        var tiles = [];
        var w = $gameMap.width ? $gameMap.width() : 0;
        var h = $gameMap.height ? $gameMap.height() : 0;
        for (var x = 0; x < w; x++) {
            for (var y = 0; y < h; y++) {
                if ($gameMap.regionId(x, y) === WATER_REGION_ID) {
                    tiles.push({ x: x, y: y });
                }
            }
        }

        _waterCacheMapId = mapId;
        _waterTilesCache = tiles;
        return tiles;
    }

    function spawnRippleAt(worldX, worldY, opts) {
        if (!window.ParticleCore || typeof window.ParticleCore.spawn !== 'function') return;
        var o = opts || {};
        window.ParticleCore.spawn({
            tag: 'ripple',
            priority: 'ambient',
            image: o.image || RIPPLE_SPRITE,
            frames: 1,
            layer: o.layer || RIPPLE_LAYER,
            space: o.space || RIPPLE_SPACE,
            blend: o.blend || RIPPLE_BLEND_MODE,
            x: worldX,
            y: worldY,
            speed: 0,
            life: Math.max(1, finiteNum(o.life, RIPPLE_LIFE)),
            scaleStart: finiteNum(o.scaleStart, RIPPLE_SCALE_START),
            scaleEnd: finiteNum(o.scaleEnd, RIPPLE_SCALE_END),
            opacityStart: finiteNum(o.opacityStart, RIPPLE_OPACITY_START),
            opacityEnd: finiteNum(o.opacityEnd, RIPPLE_OPACITY_END),
            easing: o.easing || RIPPLE_EASING
        });
    }

    function startWaterRipples(opts) {
        stopWaterRipples();
        var tiles = collectWaterRegionTiles();
        if (!tiles || tiles.length === 0) {
            return false;
        }
        _waterRunning = true;
        _rippleTimer = 1;
        syncAmbientSaveState();
        return true;
    }

    function stopWaterRipples() {
        _waterRunning = false;
        _rippleTimer = 0;
        if (window.ParticleCore && typeof window.ParticleCore.killByTag === 'function') {
            window.ParticleCore.killByTag('ripple');
        }
        syncAmbientSaveState();
    }

    function updateWaterRipples() {
        if (!_waterRunning) return;
        if (typeof $gameMap === 'undefined' || !$gameMap) return;

        var tiles = collectWaterRegionTiles();
        if (!tiles || tiles.length === 0) {
            _waterRunning = false;
            return;
        }

        _rippleTimer--;
        if (_rippleTimer > 0) return;
        _rippleTimer = Math.max(1, RIPPLE_INTERVAL);

        var tw = $gameMap.tileWidth ? $gameMap.tileWidth() : 48;
        var th = $gameMap.tileHeight ? $gameMap.tileHeight() : 48;
        var spawns = Math.min(RIPPLE_MAX_PER_WAVE, tiles.length);

        for (var i = 0; i < spawns; i++) {
            var tile = tiles[Math.floor(Math.random() * tiles.length)];
            if ($gameMap.regionId(tile.x, tile.y) !== WATER_REGION_ID) continue;

            var jitterX = (Math.random() - 0.5) * tw * 0.5;
            var jitterY = (Math.random() - 0.5) * th * 0.5;
            var wx = tile.x * tw + tw * 0.5 + jitterX;
            var wy = tile.y * th + th * 0.5 + jitterY;

            spawnRippleAt(wx, wy);
        }
    }

    function stopAll() {
        stopCloudLayers();
        stopWaterRipples();
        _waterTilesCache = null;
        _waterCacheMapId = null;
    }

    // ================================================================
    // M17/M24: ambient snapshot across scene push/pop and save/load
    // ================================================================
    var _ambientStack = [];
    var _pendingAmbient = null;
    var _suspendingAmbient = false;
    var _ambientInPush = false;

    function captureAmbient() {
        var cloud = null;
        if (_cloudRunning && _cloudTimers.length > 0) {
            cloud = [];
            for (var i = 0; i < _cloudTimers.length; i++) {
                cloud.push(JSON.parse(JSON.stringify(_cloudTimers[i].cfg)));
            }
        }
        return { cloud: cloud, water: !!_waterRunning };
    }

    function ambientIsActive(data) {
        return !!(data && (data.cloud || data.water));
    }

    function applyAmbient(data) {
        if (!ambientIsActive(data)) return;
        if (data.cloud) startCloudLayers(data.cloud);
        if (data.water) startWaterRipples();
    }

    function syncAmbientSaveState() {
        if (_suspendingAmbient) return;
        if (typeof $gameSystem !== 'undefined' && $gameSystem) {
            $gameSystem._particleAmbientAtmosphere = captureAmbient();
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
        var _PA_makeSaveContents = DataManager.makeSaveContents;
        DataManager.makeSaveContents = function() {
            var contents = _PA_makeSaveContents.call(this);
            var data = captureAmbient();
            if (!ambientIsActive(data) && _ambientStack.length > 0) {
                data = _ambientStack[_ambientStack.length - 1].data;
            }
            contents.particleAmbientAtmosphere = data;
            return contents;
        };
        var _PA_extractSaveContents = DataManager.extractSaveContents;
        DataManager.extractSaveContents = function(contents) {
            _PA_extractSaveContents.call(this, contents);
            _ambientStack = [];
            _pendingAmbient = contents ? contents.particleAmbientAtmosphere : null;
        };
    }

    // ================================================================
    // Scene Hooks (Ephemeral Cleanup on Scene / Map Change)
    // ================================================================
    if (typeof Scene_Base !== 'undefined' && Scene_Base.prototype) {
        var _PA_update = Scene_Base.prototype.update;
        Scene_Base.prototype.update = function() {
            _PA_update.call(this);
            if (SceneManager._scene === this) {
                if (_pendingAmbient) {
                    var pending = _pendingAmbient;
                    _pendingAmbient = null;
                    applyAmbient(pending);
                }
                updateCloudLayers();
                updateWaterRipples();
            }
        };

        var _PA_terminate = Scene_Base.prototype.terminate;
        Scene_Base.prototype.terminate = function() {
            suspendAmbient();
            _PA_terminate.call(this);
        };
    }

    var _PA_goto = SceneManager.goto;
    SceneManager.goto = function(sceneClass) {
        // SceneManager.push internally calls goto; that is not a return.
        if (_ambientInPush) {
            suspendAmbient();
            _PA_goto.call(this, sceneClass);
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
        _PA_goto.call(this, sceneClass);
    };

    var _PA_push = SceneManager.push;
    SceneManager.push = function(sceneClass) {
        _ambientStack.push({
            sceneClass: SceneManager._scene ? SceneManager._scene.constructor : null,
            mapId: currentMapId(),
            data: captureAmbient()
        });
        suspendAmbient();
        _ambientInPush = true;
        _PA_push.call(this, sceneClass);
        _ambientInPush = false;
    };

    window.ParticleAtmosphere = {
        StartMist:        StartMist,
        startCloudLayers: startCloudLayers,
        stopCloudLayers:  stopCloudLayers,
        startWaterRipples: startWaterRipples,
        stopWaterRipples:  stopWaterRipples,
        spawnRippleAt:    spawnRippleAt,
        stopAll:          stopAll,
        isWaterRipplesRunning: function() { return !!_waterRunning; }
    };
})();