/*:
 * @plugindesc v1.1.0 Distance-spaced footprint decals driven by Region IDs (255/254/253), layered below the player sprite, stamped 10px above the foot point.
 * @author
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
    // Top-Level Tunable Parameters
    // ================================================================
    var DECAL_IMAGE_FOLDER     = 'img/particles/';
    var REGION_FOOTPRINT_ID    = 255; // -> footprint.png
    var REGION_RING_ID         = 254; // -> ring.png
    var REGION_GLOW_ID         = 253; // -> glow.png

    var DECAL_IMAGES = Object.create(null);
    DECAL_IMAGES[REGION_FOOTPRINT_ID] = 'footprint';
    DECAL_IMAGES[REGION_RING_ID]      = 'ring';
    DECAL_IMAGES[REGION_GLOW_ID]      = 'glow';

    var STEP_DISTANCE          = 24;   // World pixels traveled per footprint across any speed
    var STRIDE_LATERAL_OFFSET  = 4;    // Left/right foot separation in pixels
    var MAX_ACTIVE_DECALS      = 120;  // Oldest recycled when reached
    var DECAL_DURATION         = 240;  // Total lifetime in frames (0 = until map/scene change)
    var DECAL_FADE_FRAMES      = 60;   // Frames at end of life used to fade opacity to 0
    var DECAL_SCALE_X          = 0.8;
    var DECAL_SCALE_Y          = 0.8;
    var DECAL_OPACITY          = 170;  // 0..255
    var DECAL_BLEND_MODE       = 'normal'; // 'normal' | 'add' | 'multiply' | 'screen'
    var DECAL_SMOOTH_RENDERING = true;

    // 64x64 frame reference: x = 31, y = 10 measured from bottom-left corner
    var SPRITE_FRAME_WIDTH     = 64;
    var SPRITE_FRAME_HEIGHT    = 64;
    var FOOT_REF_X_FROM_LEFT   = 31;
    var FOOT_REF_Y_FROM_BOTTOM = 10;
    var FOOT_OFFSET_X          = FOOT_REF_X_FROM_LEFT - (SPRITE_FRAME_WIDTH * 0.5); // -1 px from center
    var FOOT_OFFSET_Y          = -FOOT_REF_Y_FROM_BOTTOM;                            // -10 px from bottom
    var DECAL_Y_OFFSET         = -10; // OP 2026-12-20: stamps sit 10px above the foot point

    var INCLUDE_FOLLOWERS      = false; // Set true if party followers should also leave footprints
    var INCLUDE_EVENTS         = false; // Set true if map events should also leave footprints

    // ================================================================
    // Internal State & Pool
    // ================================================================
    var _bitmapCache = Object.create(null);
    var _decalPool = [];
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
            baseOpacity: DECAL_OPACITY,
            active: false
        };
    }

    function acquireDecalEntry() {
        for (var i = 0; i < _decalPool.length; i++) {
            if (!_decalPool[i].active) {
                return _decalPool[i];
            }
        }
        if (_activeDecals.length >= MAX_ACTIVE_DECALS && _activeDecals.length > 0) {
            var oldest = _activeDecals.shift();
            releaseDecalEntry(oldest, false);
            return oldest;
        }
        var created = createDecalSpriteEntry();
        _decalPool.push(created);
        return created;
    }

    function releaseDecalEntry(entry, removeFromActive) {
        if (!entry) return;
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

    function ensureDecalLayer(scene) {
        if (!scene || !scene._spriteset) return null;
        var mapId = (typeof $gameMap !== 'undefined' && $gameMap && $gameMap.mapId) ? $gameMap.mapId() : null;
        if (_attachedMapId !== null && mapId !== null && _attachedMapId !== mapId) {
            clearDecals();
        }
        _attachedMapId = mapId;

        if (_decalLayer && _decalLayer.parent) {
            syncLayerBelowPlayer(scene);
            return _decalLayer;
        }

        var layer = new Sprite();
        layer.name = 'ParticleDecals_GroundLayer';

        // Insert directly beneath the player sprite; z (synced in
        // syncLayerBelowPlayer) holds that order through tilemap sorting.
        var spriteset = scene._spriteset;
        var charSprites = spriteset._characterSprites;
        var targetParent = null;
        var insertIndex = 0;
        var playerSprite = findPlayerSprite(scene);

        if (playerSprite && playerSprite.parent) {
            targetParent = playerSprite.parent;
            insertIndex = Math.max(0, targetParent.children.indexOf(playerSprite));
        } else if (Array.isArray(charSprites) && charSprites.length > 0 && charSprites[0] && charSprites[0].parent) {
            targetParent = charSprites[0].parent;
            var minCharIdx = targetParent.children.length;
            for (var i = 0; i < charSprites.length; i++) {
                var cs = charSprites[i];
                if (cs && cs.parent === targetParent) {
                    var idx = targetParent.children.indexOf(cs);
                    if (idx >= 0 && idx < minCharIdx) minCharIdx = idx;
                }
            }
            insertIndex = Math.max(0, minCharIdx);
        } else if (spriteset._tilemap && spriteset._tilemap.parent) {
            targetParent = spriteset._tilemap.parent;
            var tmIdx = targetParent.children.indexOf(spriteset._tilemap);
            insertIndex = Math.max(0, tmIdx + 1);
        } else {
            targetParent = spriteset;
            insertIndex = 0;
        }

        targetParent.addChildAt(layer, Math.min(insertIndex, targetParent.children.length));
        _decalLayer = layer;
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
        // Region sampling follows the moved stamp point (visual position).
        var fy = baseY + FOOT_OFFSET_Y + DECAL_Y_OFFSET + perpY;

        var tileX = Math.floor(fx / tw);
        var tileY = Math.floor(fy / th);
        var regionId = ($gameMap && $gameMap.regionId) ? $gameMap.regionId(tileX, tileY) : 0;

        return {
            x: fx,
            y: fy,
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
        tracker.strideSign = -tracker.strideSign;

        var foot = getCharacterWorldFeet(character, tracker.strideSign);
        var rid = forcedRegionId != null ? Number(forcedRegionId) : foot.regionId;
        var imgName = getRegionImageName(rid);
        if (!imgName) return false;

        var bmp = loadDecalBitmap(imgName);
        if (!bmp) return false;

        var entry = acquireDecalEntry();
        var spr = entry.sprite;
        spr.bitmap = bmp;
        spr.blendMode = resolveBlendMode(DECAL_BLEND_MODE);
        spr.scale.x = DECAL_SCALE_X;
        spr.scale.y = DECAL_SCALE_Y;
        spr.rotation = (directionToAngleDeg(foot.direction) * Math.PI) / 180;
        spr.opacity = Math.max(0, Math.min(255, Math.round(DECAL_OPACITY)));
        spr.visible = true;

        entry.worldX = foot.x;
        entry.worldY = foot.y;
        entry.regionId = rid;
        entry.rotation = spr.rotation;
        entry.age = 0;
        entry.maxLife = Math.max(0, Math.round(DECAL_DURATION));
        entry.baseOpacity = DECAL_OPACITY;
        entry.active = true;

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
            if (moved > 0.0001) {
                tracker.accumDist += moved;
                while (tracker.accumDist >= STEP_DISTANCE) {
                    tracker.accumDist -= STEP_DISTANCE;
                    stampFootprint(character);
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
        if (hasRegions && typeof $gamePlayer !== 'undefined' && $gamePlayer) {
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

            if (entry.maxLife > 0 && DECAL_FADE_FRAMES > 0) {
                var remaining = entry.maxLife - entry.age;
                if (remaining < DECAL_FADE_FRAMES) {
                    var fadeRatio = Math.max(0, remaining / DECAL_FADE_FRAMES);
                    entry.sprite.opacity = Math.max(0, Math.min(255, Math.round(entry.baseOpacity * fadeRatio)));
                }
            }
        }
    }

    // ================================================================
    // M17/M24: decal snapshot across scene push/pop and save/load
    // ================================================================
    function captureDecals() {
        var list = [];
        for (var i = 0; i < _activeDecals.length; i++) {
            var e = _activeDecals[i];
            if (!e || !e.active) continue;
            list.push({
                worldX: e.worldX, worldY: e.worldY, age: e.age,
                maxLife: e.maxLife, baseOpacity: e.baseOpacity,
                regionId: e.regionId || REGION_FOOTPRINT_ID,
                rotation: e.rotation || 0
            });
        }
        return list;
    }

    function restoreDecals(list) {
        if (!Array.isArray(list) || list.length === 0) return;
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
            spr.scale.x = DECAL_SCALE_X;
            spr.scale.y = DECAL_SCALE_Y;
            spr.rotation = d.rotation || 0;
            spr.opacity = Math.max(0, Math.min(255, Math.round(d.baseOpacity || DECAL_OPACITY)));
            spr.visible = true;
            entry.worldX = d.worldX;
            entry.worldY = d.worldY;
            entry.age = d.age || 0;
            entry.maxLife = d.maxLife != null ? d.maxLife : DECAL_DURATION;
            entry.baseOpacity = d.baseOpacity || DECAL_OPACITY;
            entry.regionId = d.regionId;
            entry.rotation = d.rotation || 0;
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
            var list = captureDecals();
            if (list.length === 0 && _decalStack.length > 0) {
                list = _decalStack[_decalStack.length - 1].data;
            }
            contents.particleDecals = list;
            return contents;
        };
        var _PD_extractSaveContents = DataManager.extractSaveContents;
        DataManager.extractSaveContents = function(contents) {
            _PD_extractSaveContents.call(this, contents);
            _decalStack = [];
            _pendingDecals = contents ? contents.particleDecals : null;
        };
    }

    var _PD_goto = SceneManager.goto;
    SceneManager.goto = function(sceneClass) {
        if (!_decalInPush) {
            var top = _decalStack[_decalStack.length - 1];
            var mapId = (typeof $gameMap !== 'undefined' && $gameMap && $gameMap.mapId)
                ? $gameMap.mapId() : null;
            if (top && top.sceneClass === sceneClass && top.mapId === mapId) {
                _pendingDecals = top.data;
                _decalStack.pop();
            } else if (top) {
                _decalStack = [];
            }
        }
        _PD_goto.call(this, sceneClass);
    };

    var _PD_push = SceneManager.push;
    SceneManager.push = function(sceneClass) {
        _decalStack.push({
            sceneClass: SceneManager._scene ? SceneManager._scene.constructor : null,
            mapId: (typeof $gameMap !== 'undefined' && $gameMap && $gameMap.mapId)
                ? $gameMap.mapId() : null,
            data: captureDecals()
        });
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
                _decalLayer = null;
                _attachedMapId = null;
                _SM_terminate.call(this);
            };
        }
    }

    window.ParticleDecals = {
        clearDecals:    clearDecals,
        stampFootprint: stampFootprint,
        getStepDistance: function() { return STEP_DISTANCE; }
    };
})();