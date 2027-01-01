/*:
 * @plugindesc v1.2.0 Distance-spaced footprint decals driven by Region IDs (255/254/253), layered below the player sprite, stamped 10px above the foot point. Params wired (MAJOR-05).
 * @author
 *
 * @param Image
 * @desc Image for Region 254 ring decals (255=footprint, 253=glow fixed).
 * @default ring
 * @param Step Spacing
 * @desc World pixels traveled per footprint stamp.
 * @default 28
 * @param Stride Offset
 * @desc Left/right foot separation in pixels.
 * @default 6
 * @param Ground Offset Y
 * @desc Stamp Y adjustment. Registered -4 is neutral: stamp sits exactly 10px above the foot point (OP spec). +1 moves stamp 1px down.
 * @default -4
 * @param Decal Life
 * @desc Total decal lifetime in frames (0 = until map/scene change).
 * @default 90
 * @param Max Decals
 * @desc Maximum active decals; oldest recycled when reached.
 * @default 96
 * @param Scale Start
 * @desc Decal scale at stamp time, easing to Scale End over life.
 * @default 0.35
 * @param Scale End
 * @desc Decal scale at end of life.
 * @default 0.25
 * @param Opacity Start
 * @desc Decal opacity (0-255) at stamp time, easing to Opacity End.
 * @default 150
 * @param Opacity End
 * @desc Decal opacity at end of life.
 * @default 0
 * @param Blend Mode
 * @desc normal | add | multiply | screen.
 * @default normal
 * @param Enable Player
 * @desc Player movement stamps decals on region tiles.
 * @type boolean
 * @default true
 * @param Enable Events by Default
 * @desc Map events stamp decals on region tiles.
 * @type boolean
 * @default true
 *
 * @help
 * ParticleDecals.js
 * ===================================
 * Phase 3 module: spawns distance-spaced footprint decals on map tiles using
 * Region IDs 255 (footprint.png), 254 (ring.png), and 253 (glow.png).
 *
 * Load order:
 *   ParticleCore.js -> ParticleBeams.js -> ParticleDecals.js
 *
 * Public API (window.ParticleDecals):
 *   clearDecals()
 *   stampFootprint(character, regionId)
 *   getStepDistance()
 */
(function() {
    'use strict';

    // ================================================================
    // Registered parameters (MAJOR-05: all 13 wired to code; the
    // registered values in js/plugins.js are the effective values)
    // ================================================================
    var _params = (typeof PluginManager !== 'undefined' &&
        PluginManager.parameters) ? PluginManager.parameters('ParticleDecals') : {};
    function paramNumber(name, fallback) {
        var v = _params[name];
        if (v == null || v === '') return fallback;
        var n = Number(v);
        return isFinite(n) ? n : fallback;
    }
    function paramBool(name, fallback) {
        var v = _params[name];
        if (v == null || v === '') return fallback;
        return String(v).toLowerCase() === 'true';
    }
    var DECAL_IMAGE_FOLDER     = 'img/particles/';
    var REGION_FOOTPRINT_ID    = 255; // -> footprint.png
    var REGION_RING_ID         = 254; // -> Image param (ring.png)
    var REGION_GLOW_ID         = 253; // -> glow.png

    var DECAL_IMAGES = Object.create(null);
    DECAL_IMAGES[REGION_FOOTPRINT_ID] = 'footprint';
    DECAL_IMAGES[REGION_RING_ID]      =
        String(_params['Image'] || 'ring').replace(/\.(png|jpg|jpeg)$/i, '');
    DECAL_IMAGES[REGION_GLOW_ID]      = 'glow';

    var STEP_DISTANCE          = Math.max(1, paramNumber('Step Spacing', 28));
    var STRIDE_LATERAL_OFFSET  = paramNumber('Stride Offset', 6);
    var MAX_ACTIVE_DECALS      = Math.max(1, Math.floor(paramNumber('Max Decals', 96)));
    var DECAL_DURATION         = Math.max(0, Math.floor(paramNumber('Decal Life', 90)));
    var DECAL_SCALE_START      = paramNumber('Scale Start', 0.35);
    var DECAL_SCALE_END        = paramNumber('Scale End', 0.25);
    var DECAL_OPACITY_START    = Math.max(0, Math.min(255, paramNumber('Opacity Start', 150)));
    var DECAL_OPACITY_END      = Math.max(0, Math.min(255, paramNumber('Opacity End', 0)));
    var DECAL_BLEND_MODE       = String(_params['Blend Mode'] || 'normal');
    var DECAL_SMOOTH_RENDERING = true;
    var ENABLE_PLAYER          = paramBool('Enable Player', true);
    var INCLUDE_EVENTS         = paramBool('Enable Events by Default', true);
    // Ground Offset Y: registered -4 is the neutral point. Effective
    // stamp offset = -10 + (param - (-4)), so the registered value
    // stamps exactly 10px above the foot point (OP spec, single -10;
    // the old code stacked foot-ref -10 and decal -10 for -20px)
    // and editing the parameter still moves the stamp 1:1.
    var GROUND_OFFSET_Y_PARAM  = paramNumber('Ground Offset Y', -4);
    var DECAL_Y_OFFSET         = -10 + (GROUND_OFFSET_Y_PARAM - (-4));

    // 64x64 frame reference: x = 31 measured from bottom-left corner
    var SPRITE_FRAME_WIDTH     = 64;
    var FOOT_REF_X_FROM_LEFT   = 31;
    var FOOT_OFFSET_X          = FOOT_REF_X_FROM_LEFT - (SPRITE_FRAME_WIDTH * 0.5); // -1 px from center

    var INCLUDE_FOLLOWERS      = false; // Party followers leave no footprints (no param)

    // ================================================================
    // Internal State & Pool
    // ================================================================
    var _bitmapCache = Object.create(null);
    var _decalPool = [];
    var _decalFree = [];
    var _lastStamp = null;
    var _activeDecals = [];
    var _decalLayer = null;
    var _attachedMapId = null;
    var _trackerMap = Object.create(null);
    var _regionScanCache = { mapId: null, hasRegions: false };
    var _decalStack = [];
    var _pendingDecals = null;
    var _decalInPush = false;

    function getRegionImageName(regionId) {
        var id = Number(regionId);
        return DECAL_IMAGES[id] || null;
    }

    function tilesetHasTargetRegions() {
        if (typeof $gameMap === 'undefined' || !$gameMap) return false;
        if (typeof $gameMap.tileset !== 'function' || !$gameMap.tileset()) return false;
        // M21: full-map region scan cached per map, not per frame.
        var mapId = $gameMap.mapId ? $gameMap.mapId() : null;
        if (_regionScanCache.mapId === mapId) return _regionScanCache.hasRegions;
        var w = $gameMap.width ? $gameMap.width() : 0;
        var h = $gameMap.height ? $gameMap.height() : 0;
        var found = false;
        for (var x = 0; x < w && !found; x++) {
            for (var y = 0; y < h; y++) {
                if (getRegionImageName($gameMap.regionId(x, y))) {
                    found = true;
                    break;
                }
            }
        }
        _regionScanCache.mapId = mapId;
        _regionScanCache.hasRegions = found;
        return found;
    }

    function resolveBlendMode(mode) {
        if (typeof PIXI === 'undefined' || !PIXI.BLEND_MODES) return 0;
        if (typeof mode === 'number') return mode;
        switch (String(mode || 'normal').toLowerCase().trim()) {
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

    function loadDecalBitmap(filename) {
        if (!filename) return null;
        var clean = String(filename).trim().replace(/\.(png|jpg|jpeg)$/i, '');
        if (!clean) return null;
        if (_bitmapCache[clean]) return _bitmapCache[clean];

        var bmp = (window.ParticleCore && typeof window.ParticleCore.loadBitmap === 'function')
            ? window.ParticleCore.loadBitmap(clean)
            : ImageManager.loadBitmap(DECAL_IMAGE_FOLDER, clean, 0, DECAL_SMOOTH_RENDERING);

        if (!DECAL_SMOOTH_RENDERING && bmp && bmp.baseTexture && typeof PIXI !== 'undefined') {
            bmp.baseTexture.scaleMode = PIXI.SCALE_MODES.NEAREST;
        }
        // m4: bound cache; decal image set is tiny by design.
        var cacheKeys = Object.keys(_bitmapCache);
        if (cacheKeys.length >= 32) {
            delete _bitmapCache[cacheKeys[0]];
        }
        _bitmapCache[clean] = bmp;
        return bmp;
    }

    function createDecalSpriteEntry() {
        var spr = new Sprite();
        spr.anchor.x = 0.5;
        spr.anchor.y = 0.5;
        spr.visible = false;
        return {
            sprite: spr,
            worldX: 0,
            worldY: 0,
            age: 0,
            maxLife: DECAL_DURATION,
            baseOpacity: DECAL_OPACITY_START,
            endOpacity: DECAL_OPACITY_END,
            scaleStart: DECAL_SCALE_START,
            scaleEnd: DECAL_SCALE_END,
            active: false
        };
    }

    function acquireDecalEntry() {
        if (_decalFree.length > 0) return _decalFree.pop();
        if (_activeDecals.length >= MAX_ACTIVE_DECALS && _activeDecals.length > 0) {
            var oldest = _activeDecals.shift();
            releaseDecalEntry(oldest, false);
            _decalFree.pop(); // recycled immediately, not free
            return oldest;
        }
        var created = createDecalSpriteEntry();
        _decalPool.push(created);
        return created;
    }

    function releaseDecalEntry(entry, removeFromActive) {
        if (!entry) return;
        if (entry.active) _decalFree.push(entry);
        entry.active = false;
        if (entry.sprite) {
            entry.sprite.visible = false;
            if (entry.sprite.parent) {
                entry.sprite.parent.removeChild(entry.sprite);
            }
        }
        if (removeFromActive !== false) {
            var idx = _activeDecals.indexOf(entry);
            if (idx >= 0) _activeDecals.splice(idx, 1);
        }
    }

    function clearDecals() {
        for (var i = _activeDecals.length - 1; i >= 0; i--) {
            releaseDecalEntry(_activeDecals[i], false);
        }
        _activeDecals = [];
        _trackerMap = Object.create(null);
    }

    // ================================================================
    // Layer Management: directly below the player sprite
    // ================================================================
    function findPlayerSprite(scene) {
        if (!scene || !scene._spriteset) return null;
        var charSprites = scene._spriteset._characterSprites;
        if (!Array.isArray(charSprites)) return null;
        for (var i = 0; i < charSprites.length; i++) {
            var cs = charSprites[i];
            if (cs && typeof $gamePlayer !== 'undefined' && cs._character === $gamePlayer) return cs;
        }
        return null;
    }

    // Tilemap sorts children by z, then y: half a step under the player
    // sprite keeps decals above the lower tile layer (z 0) and below the
    // player (z 3 at normal priority), following priority changes.
    function syncLayerBelowPlayer(scene) {
        if (!_decalLayer) return;
        var playerSprite = findPlayerSprite(scene);
        var playerZ = (playerSprite && typeof playerSprite.z === 'number') ? playerSprite.z : 3;
        _decalLayer.z = playerZ - 0.5;
    }

    function decalLayerPlacement(scene) {
        // Insert directly beneath the player sprite; z (synced in
        // syncLayerBelowPlayer) holds that order through tilemap sorting.
        var spriteset = scene._spriteset;
        var charSprites = spriteset._characterSprites;
        var playerSprite = findPlayerSprite(scene);

        if (playerSprite && playerSprite.parent) {
            return {
                parent: playerSprite.parent,
                index: Math.max(0,
                    playerSprite.parent.children.indexOf(playerSprite))
            };
        }
        if (Array.isArray(charSprites) && charSprites.length > 0 &&
                charSprites[0] && charSprites[0].parent) {
            var targetParent = charSprites[0].parent;
            var minCharIdx = targetParent.children.length;
            for (var i = 0; i < charSprites.length; i++) {
                var cs = charSprites[i];
                if (cs && cs.parent === targetParent) {
                    var idx = targetParent.children.indexOf(cs);
                    if (idx >= 0 && idx < minCharIdx) minCharIdx = idx;
                }
            }
            return {
                parent: targetParent,
                index: Math.max(0, minCharIdx)
            };
        }
        if (spriteset._tilemap && spriteset._tilemap.parent) {
            var tilemapParent = spriteset._tilemap.parent;
            var tmIdx = tilemapParent.children.indexOf(spriteset._tilemap);
            return {
                parent: tilemapParent,
                index: Math.max(0, tmIdx + 1)
            };
        }
        return { parent: spriteset, index: 0 };
    }

    function detachDecalLayer() {
        if (_decalLayer) {
            while (_decalLayer.children.length > 0) {
                _decalLayer.removeChildAt(_decalLayer.children.length - 1);
            }
            if (_decalLayer.parent) {
                _decalLayer.parent.removeChild(_decalLayer);
            }
        }
        _decalLayer = null;
        _attachedMapId = null;
    }

    function ensureDecalLayer(scene) {
        if (!scene || !scene._spriteset) return null;
        var mapId = (typeof $gameMap !== 'undefined' && $gameMap && $gameMap.mapId) ? $gameMap.mapId() : null;
        if (_attachedMapId !== null && mapId !== null && _attachedMapId !== mapId) {
            clearDecals();
        }
        _attachedMapId = mapId;

        if (!_decalLayer) {
            _decalLayer = new Sprite();
            _decalLayer.name = 'ParticleDecals_GroundLayer';
        }

        // Parent identity is part of validity. A same-scene spriteset
        // rebuild can leave the layer under a detached old tilemap;
        // move the existing layer and its live decal children to the
        // current player/tilemap parent.
        var placement = decalLayerPlacement(scene);
        if (_decalLayer.parent !== placement.parent) {
            if (_decalLayer.parent) {
                _decalLayer.parent.removeChild(_decalLayer);
            }
            placement.parent.addChildAt(_decalLayer,
                Math.min(placement.index, placement.parent.children.length));
        }
        syncLayerBelowPlayer(scene);
        return _decalLayer;
    }

    function worldToMapLayerCoords(worldX, worldY) {
        if (typeof $gameMap === 'undefined' || !$gameMap) {
            return { x: worldX, y: worldY };
        }
        var tw = $gameMap.tileWidth ? $gameMap.tileWidth() : 48;
        var th = $gameMap.tileHeight ? $gameMap.tileHeight() : 48;
        var sx = typeof $gameMap.adjustX === 'function' ? ($gameMap.adjustX(worldX / tw) * tw) : worldX;
        var sy = typeof $gameMap.adjustY === 'function' ? ($gameMap.adjustY(worldY / th) * th) : worldY;
        return { x: sx, y: sy };
    }

    // ================================================================
    // Character World Position & Foot Anchor Calculation
    // ================================================================
    function getCharacterWorldFeet(character, strideSign) {
        var tw = ($gameMap && $gameMap.tileWidth) ? $gameMap.tileWidth() : 48;
        var th = ($gameMap && $gameMap.tileHeight) ? $gameMap.tileHeight() : 48;
        var rx = character._realX != null ? character._realX : character.x;
        var ry = character._realY != null ? character._realY : character.y;

        // Bottom-center of character sprite in world pixel space
        var baseX = rx * tw + tw * 0.5;
        var baseY = ry * th + th;

        var dir = character.direction ? character.direction() : 2;
        var sign = strideSign || 1;

        // Lateral stride perpendicular to facing direction
        var perpX = 0;
        var perpY = 0;
        if (dir === 2 || dir === 8) {
            perpX = sign * STRIDE_LATERAL_OFFSET;
        } else if (dir === 4 || dir === 6) {
            perpY = sign * STRIDE_LATERAL_OFFSET;
        } else {
            perpX = sign * STRIDE_LATERAL_OFFSET * 0.7;
            perpY = sign * STRIDE_LATERAL_OFFSET * 0.7;
        }

        var fx = baseX + FOOT_OFFSET_X + perpX;
        // Single stamp offset: DECAL_Y_OFFSET (-10 at registered
        // params) above the foot point. Region sampling follows the
        // moved stamp point (visual position).
        var fy = baseY + DECAL_Y_OFFSET + perpY;

        var tileX = Math.floor(fx / tw);
        var tileY = Math.floor(fy / th);
        var regionId = ($gameMap && $gameMap.regionId) ? $gameMap.regionId(tileX, tileY) : 0;

        return {
            x: fx,
            y: fy,
            baseY: baseY,
            offsetY: DECAL_Y_OFFSET + perpY,
            direction: dir,
            regionId: regionId
        };
    }

    function directionToAngleDeg(dir) {
        switch (Number(dir)) {
            case 2: return 90;   // South (down)
            case 8: return -90;  // North (up)
            case 4: return 180;  // West (left)
            case 6: return 0;    // East (right)
            case 1: return 135;
            case 3: return 45;
            case 7: return -135;
            case 9: return -45;
            default: return 90;
        }
    }

    function stampFootprint(character, forcedRegionId) {
        if (!character) return false;
        var scene = SceneManager._scene;
        var layer = ensureDecalLayer(scene);
        if (!layer) return false;

        var key = character._eventId ? ('ev_' + character._eventId) :
                  (character === $gamePlayer ? 'player' :
                  (character._memberIndex != null ? ('fl_' + character._memberIndex) : 'char'));
        var tracker = _trackerMap[key] || { lastX: null, lastY: null, accumDist: 0, strideSign: 1 };
        // m10: candidate stride only; commit after validation so a
        // rejected stamp does not flip the foot for the next one.
        var candidateSign = -tracker.strideSign;

        var foot = getCharacterWorldFeet(character, candidateSign);
        var rid = forcedRegionId != null ? Number(forcedRegionId) : foot.regionId;
        var imgName = getRegionImageName(rid);
        if (!imgName) return false;
        // m10: region 254 is also the water-ripple region. While
        // ripples run, automatic stamps there would double-draw
        // rings; manual forced stamps still stamp.
        if (forcedRegionId == null && rid === REGION_RING_ID &&
                window.ParticleAtmosphere &&
                typeof window.ParticleAtmosphere.isWaterRipplesRunning === 'function' &&
                window.ParticleAtmosphere.isWaterRipplesRunning()) {
            return false;
        }
        // m10: duplicate stamp at (near) the same spot/region, e.g.
        // repeated manual calls without movement.
        var charX = character._realX != null ? character._realX : character.x;
        var charY = character._realY != null ? character._realY : character.y;
        if (tracker._lastStampX != null &&
                Math.abs(charX - tracker._lastStampX) < 0.01 &&
                Math.abs(charY - tracker._lastStampY) < 0.01 &&
                tracker._lastStampRegion === rid) {
            return false;
        }

        var bmp = loadDecalBitmap(imgName);
        if (!bmp) return false;
        tracker.strideSign = candidateSign;
        tracker._lastStampX = charX;
        tracker._lastStampY = charY;
        tracker._lastStampRegion = rid;

        var entry = acquireDecalEntry();
        var spr = entry.sprite;
        spr.bitmap = bmp;
        spr.blendMode = resolveBlendMode(DECAL_BLEND_MODE);
        spr.scale.x = DECAL_SCALE_START;
        spr.scale.y = DECAL_SCALE_START;
        spr.rotation = (directionToAngleDeg(foot.direction) * Math.PI) / 180;
        spr.opacity = Math.round(DECAL_OPACITY_START);
        spr.visible = true;

        entry.worldX = foot.x;
        entry.worldY = foot.y;
        entry.regionId = rid;
        entry.rotation = spr.rotation;
        entry.age = 0;
        entry.maxLife = DECAL_DURATION;
        entry.baseOpacity = DECAL_OPACITY_START;
        entry.endOpacity = DECAL_OPACITY_END;
        entry.scaleStart = DECAL_SCALE_START;
        entry.scaleEnd = DECAL_SCALE_END;
        entry.active = true;
        _lastStamp = {worldX: foot.x, worldY: foot.y, baseY: foot.baseY,
            offsetY: foot.offsetY, regionId: rid, image: imgName};

        var screenPt = worldToMapLayerCoords(entry.worldX, entry.worldY);
        spr.x = screenPt.x;
        spr.y = screenPt.y;

        if (!spr.parent) {
            layer.addChild(spr);
        }
        if (_activeDecals.indexOf(entry) === -1) {
            _activeDecals.push(entry);
        }

        _trackerMap[key] = tracker;
        return true;
    }

    // ================================================================
    // Distance-Based Movement Tracking & Decal Update
    // ================================================================
    function updateCharacterStepTracker(character, key) {
        if (!character) return;
        var tw = ($gameMap && $gameMap.tileWidth) ? $gameMap.tileWidth() : 48;
        var th = ($gameMap && $gameMap.tileHeight) ? $gameMap.tileHeight() : 48;
        var wx = (character._realX != null ? character._realX : character.x) * tw + tw * 0.5;
        var wy = (character._realY != null ? character._realY : character.y) * th + th;

        var tracker = _trackerMap[key];
        if (!tracker) {
            _trackerMap[key] = { lastX: wx, lastY: wy, accumDist: 0, strideSign: 1 };
            return;
        }

        if (tracker.lastX !== null && tracker.lastY !== null) {
            var dx = wx - tracker.lastX;
            var dy = wy - tracker.lastY;
            var moved = Math.sqrt(dx * dx + dy * dy);
            if (moved > STEP_DISTANCE * 4) {
                // m10: teleport / transfer jump, not walking. Reset
                // accumulation instead of stamping hundreds at once.
                tracker.accumDist = 0;
                tracker._lastStampX = null;
                tracker._lastStampY = null;
            } else if (moved > 0.0001) {
                tracker.accumDist += moved;
                var stampsThisFrame = 0;
                while (tracker.accumDist >= STEP_DISTANCE &&
                        stampsThisFrame < 4) {
                    tracker.accumDist -= STEP_DISTANCE;
                    stampFootprint(character);
                    stampsThisFrame++;
                }
                if (tracker.accumDist >= STEP_DISTANCE) {
                    tracker.accumDist = STEP_DISTANCE - 1;
                }
            }
        }

        tracker.lastX = wx;
        tracker.lastY = wy;
    }

    function updateDecals(scene) {
        if (!scene || !scene._spriteset || typeof $gameMap === 'undefined' || !$gameMap) return;
        if (_pendingDecals) {
            var pending = _pendingDecals;
            _pendingDecals = null;
            restoreDecals(pending);
        }
        // M21: manual decals age/fade even on region-free maps; only
        // step tracking requires target regions.
        var hasRegions = tilesetHasTargetRegions();

        var layer = ensureDecalLayer(scene);
        if (!layer) return;

        // Track player movement evenly across speeds
        if (hasRegions && ENABLE_PLAYER && typeof $gamePlayer !== 'undefined' && $gamePlayer) {
            updateCharacterStepTracker($gamePlayer, 'player');
            if (INCLUDE_FOLLOWERS && $gamePlayer.followers && typeof $gamePlayer.followers().forEach === 'function') {
                $gamePlayer.followers().forEach(function(fl, idx) {
                    if (fl) {
                        fl._memberIndex = idx;
                        updateCharacterStepTracker(fl, 'fl_' + idx);
                    }
                });
            }
        }

        if (hasRegions && INCLUDE_EVENTS && typeof $gameMap.events === 'function') {
            var events = $gameMap.events();
            for (var e = 0; e < events.length; e++) {
                var ev = events[e];
                if (ev) {
                    updateCharacterStepTracker(ev, 'ev_' + ev.eventId());
                }
            }
        }

        // Update active decals & scroll position
        for (var i = _activeDecals.length - 1; i >= 0; i--) {
            var entry = _activeDecals[i];
            if (!entry || !entry.active) {
                _activeDecals.splice(i, 1);
                continue;
            }

            entry.age++;
            if (entry.maxLife > 0 && entry.age >= entry.maxLife) {
                releaseDecalEntry(entry, true);
                continue;
            }

            var pt = worldToMapLayerCoords(entry.worldX, entry.worldY);
            entry.sprite.x = pt.x;
            entry.sprite.y = pt.y;

            if (entry.maxLife > 0) {
                var lifeT = Math.max(0, Math.min(1, entry.age / entry.maxLife));
                var scale = entry.scaleStart +
                    (entry.scaleEnd - entry.scaleStart) * lifeT;
                entry.sprite.scale.x = scale;
                entry.sprite.scale.y = scale;
                entry.sprite.opacity = Math.max(0, Math.min(255, Math.round(
                    entry.baseOpacity +
                    (entry.endOpacity - entry.baseOpacity) * lifeT)));
            }
        }
    }

    // ================================================================
    // M17/M24: decal snapshot across scene push/pop and save/load.
    // Versioned, bounded envelope; legacy raw-list saves read.
    // Unknown region ids and malformed/non-finite entries fail
    // closed (skipped) instead of stamping NaN sprites (C9).
    // A27: owner=this module; cleanup=Scene_Map terminate/load/
    // clearDecals; cap=MAX_ACTIVE_DECALS, 16 stack entries.
    // ================================================================
    var DECAL_SAVE_VERSION = 1;
    var MAX_DECAL_STACK = 16;
    function currentMapIdSafe() {
        return (typeof $gameMap !== 'undefined' && $gameMap && $gameMap.mapId)
            ? $gameMap.mapId() : null;
    }
    function captureDecals() {
        var list = [];
        for (var i = 0; i < _activeDecals.length &&
                list.length < MAX_ACTIVE_DECALS; i++) {
            var e = _activeDecals[i];
            if (!e || !e.active) continue;
            list.push({
                worldX: e.worldX, worldY: e.worldY, age: e.age,
                maxLife: e.maxLife, baseOpacity: e.baseOpacity,
                endOpacity: e.endOpacity, scaleStart: e.scaleStart,
                scaleEnd: e.scaleEnd,
                regionId: e.regionId || REGION_FOOTPRINT_ID,
                rotation: e.rotation || 0
            });
        }
        return {
            version: DECAL_SAVE_VERSION,
            mapId: currentMapIdSafe(),
            decals: list
        };
    }
    function cleanDecalNumber(value, min, max, fallback) {
        if (value == null || value === '') return fallback;
        var n = Number(value);
        if (!isFinite(n)) return fallback;
        return Math.max(min, Math.min(max, n));
    }
    function normalizeDecals(raw) {
        var list = null;
        var mapId = null;
        if (Object.prototype.toString.call(raw) === '[object Array]') {
            list = raw; // legacy pre-envelope save
        } else if (raw && typeof raw === 'object') {
            if (raw.version !== DECAL_SAVE_VERSION) {
                if (raw.version != null) {
                    console.warn('[ParticleDecals] Unsupported decal ' +
                        'save version "' + raw.version +
                        '"; restore skipped.');
                }
                return null;
            }
            list = raw.decals;
            mapId = raw.mapId != null && isFinite(Number(raw.mapId)) ?
                Math.floor(Number(raw.mapId)) : null;
        }
        if (!list ||
                Object.prototype.toString.call(list) !== '[object Array]') {
            return null;
        }
        var out = [];
        var limit = Math.min(list.length, MAX_ACTIVE_DECALS);
        for (var i = 0; i < limit; i++) {
            var d = list[i];
            if (!d || typeof d !== 'object') continue;
            var regionId = Math.floor(Number(d.regionId));
            if (!getRegionImageName(regionId)) {
                console.warn('[ParticleDecals] Unknown decal region "' +
                    d.regionId + '"; entry skipped.');
                continue;
            }
            var worldX = cleanDecalNumber(d.worldX, -1000000, 1000000, null);
            var worldY = cleanDecalNumber(d.worldY, -1000000, 1000000, null);
            if (worldX == null || worldY == null) continue;
            var maxLife = cleanDecalNumber(d.maxLife, 0, 360000,
                DECAL_DURATION);
            var age = cleanDecalNumber(d.age, 0, 360000, 0);
            if (maxLife > 0 && age >= maxLife) continue;
            out.push({
                worldX: worldX,
                worldY: worldY,
                age: age,
                maxLife: maxLife,
                baseOpacity: cleanDecalNumber(d.baseOpacity, 0, 255,
                    DECAL_OPACITY_START),
                endOpacity: cleanDecalNumber(d.endOpacity, 0, 255,
                    DECAL_OPACITY_END),
                scaleStart: cleanDecalNumber(d.scaleStart, 0, 100,
                    DECAL_SCALE_START),
                scaleEnd: cleanDecalNumber(d.scaleEnd, 0, 100,
                    DECAL_SCALE_END),
                regionId: regionId,
                rotation: cleanDecalNumber(d.rotation, -1000, 1000, 0)
            });
        }
        return {version: DECAL_SAVE_VERSION, mapId: mapId, decals: out};
    }
    function restoreDecals(snapshot) {
        var normalized = normalizeDecals(snapshot);
        if (!normalized || normalized.decals.length === 0) return;
        if (normalized.mapId != null && currentMapIdSafe() != null &&
                normalized.mapId !== currentMapIdSafe()) {
            return;
        }
        var list = normalized.decals;
        var scene = SceneManager._scene;
        var layer = ensureDecalLayer(scene);
        if (!layer) return;
        for (var i = 0; i < list.length; i++) {
            var d = list[i];
            var imgName = getRegionImageName(d.regionId);
            if (!imgName) continue;
            var bmp = loadDecalBitmap(imgName);
            if (!bmp) continue;
            var entry = acquireDecalEntry();
            var spr = entry.sprite;
            spr.bitmap = bmp;
            spr.blendMode = resolveBlendMode(DECAL_BLEND_MODE);
            spr.scale.x = d.scaleStart;
            spr.scale.y = spr.scale.x;
            spr.rotation = d.rotation;
            spr.opacity = Math.max(0, Math.min(255, Math.round(
                d.baseOpacity)));
            spr.visible = true;
            entry.worldX = d.worldX;
            entry.worldY = d.worldY;
            entry.age = d.age;
            entry.maxLife = d.maxLife;
            entry.baseOpacity = d.baseOpacity;
            entry.endOpacity = d.endOpacity;
            entry.scaleStart = d.scaleStart;
            entry.scaleEnd = d.scaleEnd;
            entry.regionId = d.regionId;
            entry.rotation = d.rotation;
            entry.active = true;
            var pt = worldToMapLayerCoords(entry.worldX, entry.worldY);
            spr.x = pt.x;
            spr.y = pt.y;
            if (!spr.parent) layer.addChild(spr);
            if (_activeDecals.indexOf(entry) === -1) _activeDecals.push(entry);
        }
    }

    if (typeof DataManager !== 'undefined') {
        var _PD_makeSaveContents = DataManager.makeSaveContents;
        DataManager.makeSaveContents = function() {
            var contents = _PD_makeSaveContents.call(this);
            var data = captureDecals();
            if (data.decals.length === 0 && _decalStack.length > 0) {
                data = _decalStack[_decalStack.length - 1].data;
            }
            contents.particleDecals = data;
            return contents;
        };
        var _PD_extractSaveContents = DataManager.extractSaveContents;
        DataManager.extractSaveContents = function(contents) {
            _PD_extractSaveContents.call(this, contents);
            _decalStack = [];
            clearDecals();
            _pendingDecals = normalizeDecals(contents ?
                contents.particleDecals : null);
            if (_pendingDecals && _pendingDecals.decals.length === 0) {
                _pendingDecals = null;
            }
        };
    }

    var _PD_goto = SceneManager.goto;
    SceneManager.goto = function(sceneClass) {
        if (!_decalInPush) {
            var top = _decalStack[_decalStack.length - 1];
            var mapId = currentMapIdSafe();
            if (top && top.sceneClass === sceneClass && top.mapId === mapId) {
                _pendingDecals = top.data;
                _decalStack.pop();
            } else if (top) {
                _decalStack = [];
                _pendingDecals = null;
            } else if (sceneClass &&
                    ((typeof Scene_Title === 'function' &&
                        sceneClass === Scene_Title) ||
                     (typeof Scene_Boot === 'function' &&
                        sceneClass === Scene_Boot) ||
                     (typeof Scene_Gameover === 'function' &&
                        sceneClass === Scene_Gameover))) {
                _pendingDecals = null;
            }
        }
        _PD_goto.call(this, sceneClass);
    };

    var _PD_push = SceneManager.push;
    SceneManager.push = function(sceneClass) {
        _decalStack.push({
            sceneClass: SceneManager._scene ? SceneManager._scene.constructor : null,
            mapId: currentMapIdSafe(),
            data: captureDecals()
        });
        while (_decalStack.length > MAX_DECAL_STACK) {
            _decalStack.shift();
        }
        _decalInPush = true;
        _PD_push.call(this, sceneClass);
        _decalInPush = false;
    };

    // ================================================================
    // Scene_Map Lifecycle Hooks
    // ================================================================
    if (typeof Scene_Map !== 'undefined' && Scene_Map.prototype) {
        var _SM_update = Scene_Map.prototype.update;
        if (typeof _SM_update === 'function') {
            Scene_Map.prototype.update = function() {
                _SM_update.call(this);
                if (SceneManager._scene === this) {
                    updateDecals(this);
                }
            };
        }

        var _SM_terminate = Scene_Map.prototype.terminate;
        if (typeof _SM_terminate === 'function') {
            Scene_Map.prototype.terminate = function() {
                clearDecals();
                // Remove the empty layer from its parent as well as
                // clearing the reference; retained scenes otherwise
                // accumulate one decal layer per terminate cycle.
                detachDecalLayer();
                _SM_terminate.call(this);
            };
        }
    }

    window.ParticleDecals = {
        clearDecals:    clearDecals,
        stampFootprint: stampFootprint,
        getStepDistance: function() { return STEP_DISTANCE; },
        getActiveCount: function() { return _activeDecals.length; },
        getLastStamp: function() { return _lastStamp; },
        getConfig: function() {
            return {
                image: DECAL_IMAGES[REGION_RING_ID],
                stepSpacing: STEP_DISTANCE,
                strideOffset: STRIDE_LATERAL_OFFSET,
                groundOffsetYParam: GROUND_OFFSET_Y_PARAM,
                stampOffsetY: DECAL_Y_OFFSET,
                decalLife: DECAL_DURATION,
                maxDecals: MAX_ACTIVE_DECALS,
                scaleStart: DECAL_SCALE_START,
                scaleEnd: DECAL_SCALE_END,
                opacityStart: DECAL_OPACITY_START,
                opacityEnd: DECAL_OPACITY_END,
                blendMode: DECAL_BLEND_MODE,
                enablePlayer: ENABLE_PLAYER,
                enableEvents: INCLUDE_EVENTS,
                regionImages: {253: DECAL_IMAGES[253],
                    254: DECAL_IMAGES[254], 255: DECAL_IMAGES[255]}
            };
        }
    };
})();