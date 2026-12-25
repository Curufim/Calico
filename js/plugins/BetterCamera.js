/*:
 * @plugindesc Smooth eased camera with pan, offset, easing, zoom, and CameraControl API/commands.
 * @author Ozma
 *
 * @param Default Easing
 * @desc Camera catch-up rate per frame (0-1). Higher = snappier. 0.1 soft, 0.3 tight.
 * @default 0.12
 *
 * @param Default Zoom
 * @desc Default zoom. 1.0 = normal, >1.0 zoom in, <1.0 zoom out (see notes).
 * @default 1.0
 *
 * @param FollowSmoothness
 * @type number
 * @decimals 3
 * @min 0.01
 * @max 1.00
 * @text Follow Smoothness (legacy)
 * @desc INERT legacy CameraControl parameter, retained only so existing configuration is not lost on re-register. Follow easing is governed by Default Easing (Camera easing command overrides at runtime).
 * @default 0.14
 *
 * @param ZoomSmoothness
 * @type number
 * @decimals 3
 * @min 0.01
 * @max 1.00
 * @text Zoom Smoothness (legacy)
 * @desc Zoom catch-up rate per frame for untimed zoom (setZoom without duration, Camera zoom). Timed zoom uses its exact frame duration instead.
 * @default 0.12
 *
 * @param DefaultZoom
 * @type number
 * @decimals 2
 * @min 0.25
 * @max 4.00
 * @text Default Zoom (legacy)
 * @desc INERT legacy CameraControl parameter, retained only so existing configuration is not lost on re-register. Default Zoom above governs.
 * @default 1.00
 *
 * @param MinZoom
 * @type number
 * @decimals 2
 * @min 0.25
 * @max 4.00
 * @text Minimum Zoom
 * @desc Lowest allowed zoom-out level.
 * @default 0.50
 *
 * @param MaxZoom
 * @type number
 * @decimals 2
 * @min 0.25
 * @max 4.00
 * @text Maximum Zoom
 * @desc Highest allowed zoom-in level.
 * @default 2.50
 *
 * @param SnapToPixel
 * @type boolean
 * @text Snap Camera to Whole Pixels
 * @desc Rounds final camera pixel offsets when true; disable for ultra-smooth sub-pixel glide.
 * @default false
 *
 * @help
 * ============================================================
 *  BetterCamera (merged BetterCamera + CameraControl)
 * ============================================================
 *
 * Single camera authority: smoothly eased follow camera with pan,
 * offset, easing and zoom. The former CameraControl plugin is folded
 * in; its plugin commands and CameraControl script API are preserved
 * and backed by the same camera state ($gameCamera). Load order:
 * below resolution/pixel plugins (CustomResolution, CalicoPixelGrid),
 * above TopMessageStrip (cutscene dialogue requests focus through
 * this API; no other plugin may write display position). Register
 * once only. Wrapper contract: captured previous methods are called
 * through a typeof guard; updateScroll/setDisplayPos are deliberate
 * single-authority replacements, not wrappers.
 *
 * ------------------------------------------------------------
 *  PLUGIN COMMANDS (BetterCamera)
 * ------------------------------------------------------------
 *
 *   Camera panTo X Y [frames]
 *     Pans the camera so tile (X,Y) is at the viewport center.
 *     - With frames: exact frame-accurate time-based pan.
 *     - Without frames: eased toward target at the current easing.
 *     While panning, camera does not follow the player.
 *     Call "Camera follow" afterward to resume follow mode.
 *
 *   Camera offset X Y
 *     Offsets camera from the player by X,Y tiles.
 *     Example: Camera offset 0 -2  (camera looks 2 tiles above player)
 *     Also exits manualPan mode.
 *
 *   Camera zoom Z [frames]
 *     Smoothly changes zoom. 1.0 normal, 2.0 = 2x zoom-in. With
 *     frames, zoom reaches Z in exactly that many frames (eased);
 *     without, it eases at ZoomSmoothness.
 *
 *   Camera easing E
 *     Changes easing rate (0-1). 0.05 very soft, 0.5 very snappy.
 *
 *   Camera follow
 *     Resumes following player, clears offsets, resets to default zoom.
 *
 *   Camera instant
 *     Snaps camera to player (hard cut). Clears offsets and zoom.
 *
 * ------------------------------------------------------------
 *  PLUGIN COMMANDS (legacy CameraControl, preserved)
 * ------------------------------------------------------------
 *
 *   CameraZoom scale [durationFrames]
 *   CameraReset [durationFrames]
 *   CameraPanOffset tileX tileY
 *   CameraFollowPlayer
 *
 * ------------------------------------------------------------
 *  SCRIPT CALLS (legacy CameraControl API, preserved)
 * ------------------------------------------------------------
 *
 *   CameraControl.setZoom(1.5, 20);   // exact 20-frame eased zoom
 *   CameraControl.setZoom(1.5);       // eased at ZoomSmoothness
 *   CameraControl.snapZoom(1.25);
 *   CameraControl.reset(20);          // offsets/target cleared, zoom
 *                                     // returns over 20 frames
 *   CameraControl.setOffset(0, 0);    // tiles; mirror fields synced
 *   CameraControl.setTarget($gameMap.event(3)); // map character
 *   CameraControl.setTarget(actor);   // actor battler -> its map
 *                                     // character (leader/follower)
 *   CameraControl.setTarget(enemy);   // no map character: explicit
 *                                     // no-op, console warning
 *   CameraControl.focusCharacter(ch, rate); // cutscene/dialogue focus
 *   CameraControl.releaseFocus();     // resume player follow
 *   CameraControl.followPlayer();
 *   CameraControl.zoom();
 *
 * ------------------------------------------------------------
 *  ZOOM NOTES (IMPORTANT)
 * ------------------------------------------------------------
 *  MV's tilemap only renders tiles that would be visible at
 *  zoom 1.0 plus a ~20px margin. Therefore:
 *
 *   - Zoom IN  (> 1.0): works. May be slightly blurry at high zoom.
 *   - Zoom OUT (< 1.0): works reliably down to ~0.95. Below that you
 *     will start to see empty/black areas around the map because
 *     MV hasn't rendered tiles there.
 *
 *  A safe "indoor vs outdoor" framing WITHOUT zoom-out limits:
 *     Indoor : Camera zoom 1.15  + Camera offset 0 -1
 *     Outdoor: Camera zoom 0.95  + Camera offset 2 0  (look-ahead)
 *  Combined with different easings, this reads clearly as a framing
 *  shift while staying inside safe tilemap bounds.
 */
(function() {
    'use strict';

    var params = PluginManager.parameters('BetterCamera') || {};
    function clamp(val, min, max) {
        if (isNaN(val)) return min;
        return Math.max(min, Math.min(max, val));
    }

    var defaultEasing = Number(params['Default Easing'] || 0.12);
    if (isNaN(defaultEasing) || defaultEasing <= 0 || defaultEasing > 1) defaultEasing = 0.12;
    var MIN_ZOOM = clamp(Number(params['MinZoom'] || 0.50), 0.25, 4.00);
    var MAX_ZOOM = clamp(Number(params['MaxZoom'] || 2.50), 0.25, 4.00);
    if (MAX_ZOOM < MIN_ZOOM) MAX_ZOOM = MIN_ZOOM;
    var defaultZoom = Number(params['Default Zoom'] || 1.0);
    if (isNaN(defaultZoom) || defaultZoom <= 0) defaultZoom = 1.0;
    defaultZoom = clamp(defaultZoom, MIN_ZOOM, MAX_ZOOM);
    var SNAP_TO_PIXEL = String(params['SnapToPixel'] !== undefined ? params['SnapToPixel'] : 'false').toLowerCase() === 'true';
    // ZoomSmoothness is wired: untimed zoom eases at this rate. The
    // registered value equals Default Easing, so current feel is kept.
    var zoomSmoothness = clamp(Number(params['ZoomSmoothness'] || defaultEasing), 0.01, 1);
    if (isNaN(zoomSmoothness)) zoomSmoothness = defaultEasing;

    var cam = {
        x: 0, y: 0,
        targetX: 0, targetY: 0,
        zoom: defaultZoom, targetZoom: defaultZoom,
        offsetX: 0, offsetY: 0,
        easing: defaultEasing,
        manualPan: false,
        panFramesLeft: 0, panTotalFrames: 0,
        panStartX: 0, panStartY: 0,
        panEndX: 0, panEndY: 0,
        zoomFramesLeft: 0, zoomTotalFrames: 0,
        zoomStart: defaultZoom, zoomEnd: defaultZoom,
        focusRate: 0,
        _initialized: false
    };
    window.$gameCamera = cam;

    function resetCamera() {
        cam._initialized = false;
        cam.manualPan = false;
        cam.panFramesLeft = 0;
        cam.offsetX = 0;
        cam.offsetY = 0;
        cam.zoom = defaultZoom;
        cam.targetZoom = defaultZoom;
        cam.zoomFramesLeft = 0;
        cam.zoomTotalFrames = 0;
        cam.zoomStart = defaultZoom;
        cam.zoomEnd = defaultZoom;
        cam.focusRate = 0;
        cam.easing = defaultEasing;
        CameraControl._customTarget = null;
        CameraControl._offsetX = 0;
        CameraControl._offsetY = 0;
        CameraControl._zoom = defaultZoom;
        CameraControl._targetZoom = defaultZoom;
    }
    cam.reset = resetCamera;

    // Map character for a character or actor battler; null otherwise.
    function resolveMapCharacter(target) {
        if (!target) return null;
        if (typeof target._realX === 'number' && typeof target._realY === 'number') {
            return target;
        }
        if (typeof target.isActor === 'function' && target.isActor() &&
                typeof $gameParty !== 'undefined' && $gameParty &&
                typeof $gamePlayer !== 'undefined' && $gamePlayer) {
            var members = $gameParty.members();
            var index = members.indexOf(target);
            if (index === 0) return $gamePlayer;
            if (index > 0 && $gamePlayer.followers) {
                var follower = $gamePlayer.followers().follower(index - 1);
                if (follower) return follower;
            }
        }
        return null;
    }

    // ----------------------------------------------------------------
    // Legacy CameraControl API, backed by the single camera state.
    // ----------------------------------------------------------------
    var CameraControl = window.CameraControl = {
        _zoom: defaultZoom,
        _targetZoom: defaultZoom,
        _zoomStepPerFrame: null,
        _zoomCountdown: 0,
        _offsetX: 0,
        _offsetY: 0,
        _customTarget: null,
        _followSmooth: clamp(Number(params['FollowSmoothness'] || 0.14), 0.01, 1),
        _zoomSmooth: zoomSmoothness,

        zoom: function() {
            return cam.zoom;
        },

        // Mirror fields (_offsetX/_offsetY/_zoom/_targetZoom) are a
        // legacy read surface only; cam is the single authority and
        // every write path re-syncs the mirror from it.
        _syncMirror: function() {
            this._offsetX = cam.offsetX;
            this._offsetY = cam.offsetY;
            this._zoom = cam.zoom;
            this._targetZoom = cam.targetZoom;
        },

        setZoom: function(scale, durationFrames) {
            var clamped = clamp(Number(scale), MIN_ZOOM, MAX_ZOOM);
            var frames = Math.floor(Number(durationFrames) || 0);
            cam.targetZoom = clamped;
            if (frames > 0) {
                // Exact-duration eased zoom (same easing family as pan).
                cam.zoomStart = cam.zoom;
                cam.zoomEnd = clamped;
                cam.zoomTotalFrames = frames;
                cam.zoomFramesLeft = frames;
            } else {
                cam.zoomFramesLeft = 0;
                cam.zoomTotalFrames = 0;
                cam.zoomEnd = clamped;
            }
            this._syncMirror();
        },

        snapZoom: function(scale) {
            var clamped = clamp(Number(scale), MIN_ZOOM, MAX_ZOOM);
            cam.zoom = clamped;
            cam.targetZoom = clamped;
            cam.zoomFramesLeft = 0;
            cam.zoomTotalFrames = 0;
            cam.zoomStart = clamped;
            cam.zoomEnd = clamped;
            this._syncMirror();
            this.applyToCurrentSpriteset();
        },

        setOffset: function(tileX, tileY) {
            cam.offsetX = Number(tileX) || 0;
            cam.offsetY = Number(tileY) || 0;
            cam.manualPan = false;
            this._customTarget = null;
            cam.focusRate = 0;
            this._syncMirror();
        },

        setTarget: function(characterOrBattler) {
            if (!characterOrBattler) {
                this._customTarget = null;
                cam.focusRate = 0;
                return null;
            }
            var resolved = resolveMapCharacter(characterOrBattler);
            if (!resolved) {
                // Explicit documented no-op: enemy battlers and other
                // non-map objects have no map position to focus.
                if (window.console && console.warn) {
                    console.warn('[BetterCamera] setTarget: target has no map character; ignored.');
                }
                return null;
            }
            this._customTarget = resolved;
            return resolved;
        },

        // Cutscene/dialogue focus request. Dialogue never writes the
        // display position itself; this camera remains the authority.
        // rate: optional catch-up rate (1 = snap on next scroll update
        // via focusRate handling in updateScroll).
        focusCharacter: function(character, rate) {
            var resolved = this.setTarget(character);
            if (!resolved) return null;
            var r = Number(rate);
            cam.focusRate = (isNaN(r) || r <= 0) ? 0 : Math.min(1, r);
            cam.manualPan = true;
            cam.panFramesLeft = 0;
            cam.panEndX = resolved._realX + 0.5;
            cam.panEndY = resolved._realY + 0.5;
            if (cam.focusRate >= 1) {
                cam.x = cam.targetX = cam.panEndX;
                cam.y = cam.targetY = cam.panEndY;
                cam._initialized = true;
            }
            return resolved;
        },

        releaseFocus: function() {
            this._customTarget = null;
            cam.focusRate = 0;
            cam.manualPan = false;
            cam.panFramesLeft = 0;
            // Offsets/zoom preserved: follow resumes exactly as before
            // the focus request.
        },

        followPlayer: function() {
            this._customTarget = null;
            cam.focusRate = 0;
            cam.manualPan = false;
            cam.offsetX = 0;
            cam.offsetY = 0;
            this._syncMirror();
        },

        reset: function(durationFrames) {
            this._customTarget = null;
            cam.focusRate = 0;
            cam.manualPan = false;
            cam.offsetX = 0;
            cam.offsetY = 0;
            this.setZoom(defaultZoom, durationFrames || 0);
            this._syncMirror();
        },

        onMapSetup: function() {
            // Map setup alone does not reset the camera (transfer /
            // load / new game do, via resetCamera). Drop any character
            // focus (its map is gone) and re-sync the legacy mirror
            // from the authoritative state instead of zeroing it.
            this._customTarget = null;
            cam.focusRate = 0;
            if (cam.manualPan && cam.panFramesLeft <= 0) cam.manualPan = false;
            this._zoomCountdown = 0;
            this._zoomStepPerFrame = null;
            this._syncMirror();
        },

        updateZoom: function() {
            // Zoom easing runs in Game_Player.updateScroll.
        },

        applyToCurrentSpriteset: function() {
            var scene = SceneManager._scene;
            if (scene && scene._spriteset && typeof scene._spriteset.updateCameraZoom === 'function') {
                scene._spriteset.updateCameraZoom();
            }
        }
    };

    // C11: camera state must not leak across save loads / new games.
    if (typeof DataManager !== 'undefined') {
        var _DataManager_loadGame = DataManager.loadGame;
        DataManager.loadGame = function(savefileId) {
            var result = _DataManager_loadGame ? _DataManager_loadGame.call(this, savefileId) : false;
            if (result) resetCamera();
            return result;
        };
        var _DataManager_setupNewGame = DataManager.setupNewGame;
        DataManager.setupNewGame = function() {
            if (_DataManager_setupNewGame) _DataManager_setupNewGame.call(this);
            resetCamera();
        };
    }

    // ----------------------------------------------------------------
    // Player scroll override - this is the camera. Deliberate
    // single-authority replacement of stock updateScroll (not a
    // wrapper): calling the stock scroll would fight this camera.
    // ----------------------------------------------------------------
    Game_Player.prototype.updateScroll = function() {
        var map = $gameMap;
        var tileW = map.tileWidth();
        var tileH = map.tileHeight();

        if (!cam._initialized) {
            cam.x = cam.targetX = this._realX + 0.5;
            cam.y = cam.targetY = this._realY + 0.5;
            cam._initialized = true;
        }

        // Stock Scroll Map command: do not fight it. Sync to the scrolled
        // position and hold there (manualPan) when it finishes.
        if (typeof map.isScrolling === 'function' && map.isScrolling()) {
            cam.x = cam.targetX = map.displayX() + Graphics.width / tileW / 2;
            cam.y = cam.targetY = map.displayY() + Graphics.height / tileH / 2;
            cam.manualPan = true;
            cam.panFramesLeft = 0;
            cam.panEndX = cam.x;
            cam.panEndY = cam.y;
            return;
        }

        var skipEase = false;

        if (cam.manualPan) {
            if (cam.panFramesLeft > 0) {
                var t  = 1 - (cam.panFramesLeft / cam.panTotalFrames);
                var et = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
                cam.x = cam.panStartX + (cam.panEndX - cam.panStartX) * et;
                cam.y = cam.panStartY + (cam.panEndY - cam.panStartY) * et;
                cam.panFramesLeft--;
                skipEase = true;
            } else {
                cam.targetX = cam.panEndX;
                cam.targetY = cam.panEndY;
            }
        } else {
            cam.targetX = this._realX + 0.5 + cam.offsetX;
            cam.targetY = this._realY + 0.5 + cam.offsetY;
        }

        if (!skipEase) {
            var rate = (cam.manualPan && CameraControl._customTarget && cam.focusRate > 0)
                ? cam.focusRate : cam.easing;
            cam.x += (cam.targetX - cam.x) * rate;
            cam.y += (cam.targetY - cam.y) * rate;
            if (Math.abs(cam.targetX - cam.x) < 0.002) cam.x = cam.targetX;
            if (Math.abs(cam.targetY - cam.y) < 0.002) cam.y = cam.targetY;
        }

        // Zoom: exact-duration when timed, else ZoomSmoothness easing.
        if (cam.zoomFramesLeft > 0 && cam.zoomTotalFrames > 0) {
            var zt = 1 - (cam.zoomFramesLeft / cam.zoomTotalFrames);
            var zet = zt < 0.5 ? 2 * zt * zt : 1 - Math.pow(-2 * zt + 2, 2) / 2;
            cam.zoom = cam.zoomStart + (cam.zoomEnd - cam.zoomStart) * zet;
            cam.zoomFramesLeft--;
            if (cam.zoomFramesLeft <= 0) cam.zoom = cam.zoomEnd;
        } else {
            cam.zoom += (cam.targetZoom - cam.zoom) * zoomSmoothness;
            if (Math.abs(cam.targetZoom - cam.zoom) < 0.0005) cam.zoom = cam.targetZoom;
        }
        CameraControl._syncMirror();

        // Clamp camera center (zoom-aware; loop axes unclamped)
        var screenTilesX = Graphics.width  / tileW;
        var screenTilesY = Graphics.height / tileH;
        var viewTilesX = screenTilesX / cam.zoom;
        var viewTilesY = screenTilesY / cam.zoom;
        if (map.isLoopHorizontal()) {
            // no clamp: stock setDisplayPos mods the display position
        } else if (map.width() > viewTilesX) {
            cam.x = cam.x.clamp(viewTilesX / 2, map.width() - viewTilesX / 2);
            cam.targetX = cam.targetX.clamp(viewTilesX / 2, map.width() - viewTilesX / 2);
        } else {
            cam.x = cam.targetX = map.width() / 2;
        }
        if (map.isLoopVertical()) {
            // no clamp
        } else if (map.height() > viewTilesY) {
            cam.y = cam.y.clamp(viewTilesY / 2, map.height() - viewTilesY / 2);
            cam.targetY = cam.targetY.clamp(viewTilesY / 2, map.height() - viewTilesY / 2);
        } else {
            cam.y = cam.targetY = map.height() / 2;
        }

        $gameMap.setDisplayPos(cam.x - screenTilesX / 2, cam.y - screenTilesY / 2);
    };

    // ----------------------------------------------------------------
    // Game_Map: zoom-aware display position (single authority clamp),
    // map setup reset, custom target tracking.
    // ----------------------------------------------------------------
    var _Game_Map_setup = Game_Map.prototype.setup;
    Game_Map.prototype.setup = function(mapId) {
        CameraControl.onMapSetup();
        if (_Game_Map_setup) _Game_Map_setup.call(this, mapId);
        this._smoothDisplayX = this._displayX;
        this._smoothDisplayY = this._displayY;
    };

    Game_Map.prototype.visibleWidthTiles = function() {
        var zoom = cam.zoom || 1;
        return Graphics.width / (this.tileWidth() * zoom);
    };

    Game_Map.prototype.visibleHeightTiles = function() {
        var zoom = cam.zoom || 1;
        return Graphics.height / (this.tileHeight() * zoom);
    };

    Game_Map.prototype.clampCameraX = function(x) {
        var viewW = this.visibleWidthTiles();
        if (this.width() <= viewW) {
            return (this.width() - viewW) / 2;
        }
        if (this.isLoopHorizontal()) {
            return x.mod(this.width());
        }
        return clamp(x, 0, Math.max(0, this.width() - viewW));
    };

    Game_Map.prototype.clampCameraY = function(y) {
        var viewH = this.visibleHeightTiles();
        if (this.height() <= viewH) {
            return (this.height() - viewH) / 2;
        }
        if (this.isLoopVertical()) {
            return y.mod(this.height());
        }
        return clamp(y, 0, Math.max(0, this.height() - viewH));
    };

    // Deliberate single-authority replacement (not a wrapper).
    Game_Map.prototype.setDisplayPos = function(x, y) {
        // Single authority: apply once, zoom-aware clamp, loop mod.
        var screenTX = Graphics.width / this.tileWidth();
        var screenTY = Graphics.height / this.tileHeight();
        var viewTX = screenTX / (cam.zoom || 1);
        var viewTY = screenTY / (cam.zoom || 1);
        var fx, fy;
        if (this.isLoopHorizontal()) {
            fx = x.mod(this.width());
        } else if (this.width() > viewTX) {
            fx = clamp(x, (viewTX - screenTX) / 2,
                       this.width() - screenTX - (viewTX - screenTX) / 2);
        } else {
            fx = (this.width() - screenTX) / 2;
        }
        if (this.isLoopVertical()) {
            fy = y.mod(this.height());
        } else if (this.height() > viewTY) {
            fy = clamp(y, (viewTY - screenTY) / 2,
                       this.height() - screenTY - (viewTY - screenTY) / 2);
        } else {
            fy = (this.height() - screenTY) / 2;
        }
        if (SNAP_TO_PIXEL) {
            fx = Math.round(fx * this.tileWidth()) / this.tileWidth();
            fy = Math.round(fy * this.tileHeight()) / this.tileHeight();
        }
        this._displayX = fx;
        this._parallaxX = this.isLoopHorizontal() ? x : fx;
        this._displayY = fy;
        this._parallaxY = this.isLoopVertical() ? y : fy;
        this._smoothDisplayX = fx;
        this._smoothDisplayY = fy;
    };

    var _Game_Map_update = Game_Map.prototype.update;
    Game_Map.prototype.update = function(sceneActive) {
        if (_Game_Map_update) _Game_Map_update.call(this, sceneActive);

        if (sceneActive && CameraControl._customTarget && typeof CameraControl._customTarget._realX === 'number') {
            var chara = CameraControl._customTarget;
            cam.manualPan = true;
            cam.panFramesLeft = 0;
            cam.panEndX = chara._realX + 0.5;
            cam.panEndY = chara._realY + 0.5;
        }
    };

    // ----------------------------------------------------------------
    // Zoom via tilemap scale (characters live inside _tilemap).
    // Spriteset itself stays unscaled: pictures/weather unscaled.
    // ----------------------------------------------------------------
    Spriteset_Map.prototype.updateCameraZoom = function() {
        if (this.scale.x !== 1 || this.scale.y !== 1 || this.x !== 0 || this.y !== 0) {
            this.scale.x = 1;
            this.scale.y = 1;
            this.x = 0;
            this.y = 0;
        }
        if (!this._tilemap) return;
        var z = cam.zoom;
        if (Math.abs(z - 1.0) < 0.0001) {
            this._tilemap.pivot.x = 0; this._tilemap.pivot.y = 0;
            this._tilemap.x = 0;       this._tilemap.y = 0;
            this._tilemap.scale.x = 1; this._tilemap.scale.y = 1;
            return;
        }
        var cx = Graphics.width / 2;
        var cy = Graphics.height / 2;
        this._tilemap.pivot.x = cx; this._tilemap.pivot.y = cy;
        this._tilemap.x = cx;       this._tilemap.y = cy;
        this._tilemap.scale.x = z;  this._tilemap.scale.y = z;
    };

    var _Spriteset_Map_createLowerLayer = Spriteset_Map.prototype.createLowerLayer;
    Spriteset_Map.prototype.createLowerLayer = function() {
        if (_Spriteset_Map_createLowerLayer) _Spriteset_Map_createLowerLayer.call(this);
        this.updateCameraZoom();
    };

    var _Spriteset_Map_update = Spriteset_Map.prototype.update;
    Spriteset_Map.prototype.update = function() {
        if (_Spriteset_Map_update) _Spriteset_Map_update.call(this);
        this.updateCameraZoom();
    };

    var _Scene_Map_start = Scene_Map.prototype.start;
    Scene_Map.prototype.start = function() {
        if (_Scene_Map_start) _Scene_Map_start.call(this);
        CameraControl.applyToCurrentSpriteset();
    };

    // ----------------------------------------------------------------
    // Reset camera on map transfer
    // ----------------------------------------------------------------
    var _Game_Player_performTransfer = Game_Player.prototype.performTransfer;
    Game_Player.prototype.performTransfer = function() {
        if (_Game_Player_performTransfer) _Game_Player_performTransfer.call(this);
        resetCamera();
    };

    // ----------------------------------------------------------------
    // Plugin commands: Camera ... plus legacy CameraControl commands
    // ----------------------------------------------------------------
    var _Game_Interpreter_pluginCommand = Game_Interpreter.prototype.pluginCommand;
    Game_Interpreter.prototype.pluginCommand = function(command, args) {
        if (_Game_Interpreter_pluginCommand) _Game_Interpreter_pluginCommand.call(this, command, args);
        var cmd = String(command || '').toLowerCase();
        if (cmd === 'camerazoom') {
            CameraControl.setZoom(args[0], args[1]);
            return;
        } else if (cmd === 'camerareset') {
            CameraControl.reset(args[0]);
            return;
        } else if (cmd === 'camerapanoffset') {
            CameraControl.setOffset(args[0], args[1]);
            return;
        } else if (cmd === 'camerafollowplayer') {
            CameraControl.followPlayer();
            return;
        }
        if (command !== 'Camera') return;

        var sub = String(args[0] || '').toLowerCase();
        switch (sub) {
            case 'panto': {
                var tx = Number(args[1]);
                var ty = Number(args[2]);
                if (isNaN(tx) || isNaN(ty)) break;
                var frames = (args[3] !== undefined) ? Number(args[3]) : 0;
                if (isNaN(frames) || frames < 0) frames = 0;
                cam.manualPan = true;
                CameraControl._customTarget = null;
                cam.focusRate = 0;
                cam.panStartX = cam.x;
                cam.panStartY = cam.y;
                cam.panEndX = tx + 0.5;
                cam.panEndY = ty + 0.5;
                cam.panTotalFrames = Math.max(1, frames);
                cam.panFramesLeft = frames > 0 ? frames : 0;
                break;
            }
            case 'offset':
                CameraControl.setOffset(args[1], args[2]);
                break;
            case 'zoom': {
                var z = Number(args[1]);
                if (!isNaN(z) && z > 0) {
                    CameraControl.setZoom(z, args[2]);
                }
                break;
            }
            case 'easing': {
                var e = Number(args[1]);
                if (!isNaN(e) && e > 0 && e <= 1) cam.easing = e;
                break;
            }
            case 'follow':
                CameraControl.followPlayer();
                CameraControl.setZoom(defaultZoom, 0);
                break;
            case 'instant': {
                // Common events have no character: fall back to the player.
                var ch = (typeof this.character === 'function') ? this.character() : null;
                if (!ch && typeof $gamePlayer !== 'undefined') ch = $gamePlayer;
                cam.manualPan = false;
                cam.offsetX = 0;
                cam.offsetY = 0;
                if (ch) {
                    cam.x = cam.targetX = ch._realX + 0.5;
                    cam.y = cam.targetY = ch._realY + 0.5;
                    cam._initialized = true;
                } else {
                    cam._initialized = false;
                }
                cam.zoom = cam.targetZoom = defaultZoom;
                cam.zoomFramesLeft = 0;
                cam.zoomTotalFrames = 0;
                CameraControl._customTarget = null;
                cam.focusRate = 0;
                CameraControl._syncMirror();
                break;
            }
        }
    };
})();
