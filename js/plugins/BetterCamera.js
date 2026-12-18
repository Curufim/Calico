/*:
 * @plugindesc Smooth eased camera with pan, offset, easing, and zoom.
 * @author 
 *
 * @param Default Easing
 * @desc Camera catch-up rate per frame (0-1). Higher = snappier. 0.1 soft, 0.3 tight.
 * @default 0.12
 *
 * @param Default Zoom
 * @desc Default zoom. 1.0 = normal, >1.0 zoom in, <1.0 zoom out (see notes).
 * @default 1.0
 *
 * @help
 * ============================================================
 *  Smooth Camera for RPG Maker MV
 * ============================================================
 *
 * Replaces MV's default camera with a smoothly eased follow camera,
 * plus plugin commands for panning, offsetting, easing and zooming.
 *
 * ------------------------------------------------------------
 *  PLUGIN COMMANDS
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
 *   Camera zoom Z
 *     Smoothly changes zoom. 1.0 normal, 2.0 = 2x zoom-in.
 *
 *   Camera easing E
 *     Changes easing rate (0–1). 0.05 very soft, 0.5 very snappy.
 *
 *   Camera follow
 *     Resumes following player, clears offsets, resets to default zoom.
 *
 *   Camera instant
 *     Snaps camera to player (hard cut). Clears offsets and zoom.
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
 *  For a genuinely "wide" outdoor view (< 0.8), use a dedicated
 *  pixel-zoom plugin (Galv's, Altimit). This plugin will still
 *  handle smoothing if stacked under such a plugin.
 *
 *  A safe "indoor vs outdoor" framing WITHOUT zoom-out limits:
 *     Indoor : Camera zoom 1.15  + Camera offset 0 -1
 *     Outdoor: Camera zoom 0.95  + Camera offset 2 0  (look-ahead)
 *  Combined with different easings, this reads clearly as a framing
 *  shift while staying inside safe tilemap bounds.
 */
(function() {
    var params = PluginManager.parameters('BetterCamera');
    if (!params || Object.keys(params).length === 0) {
        params = PluginManager.parameters('SmoothCamera');
    }
    var defaultEasing = Number(params['Default Easing'] || 0.12);
    if (isNaN(defaultEasing) || defaultEasing <= 0 || defaultEasing > 1) defaultEasing = 0.12;
    var defaultZoom   = Number(params['Default Zoom']   || 1.0);
    if (isNaN(defaultZoom) || defaultZoom <= 0) defaultZoom = 1.0;
    defaultZoom = Math.max(0.5, Math.min(2.5, defaultZoom));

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
        cam.easing = defaultEasing;
    }
    cam.reset = resetCamera;

    // C11: camera state must not leak across save loads / new games.
    if (typeof DataManager !== 'undefined') {
        var _DataManager_loadGame = DataManager.loadGame;
        DataManager.loadGame = function(savefileId) {
            var result = _DataManager_loadGame.call(this, savefileId);
            if (result) resetCamera();
            return result;
        };
        var _DataManager_setupNewGame = DataManager.setupNewGame;
        DataManager.setupNewGame = function() {
            _DataManager_setupNewGame.call(this);
            resetCamera();
        };
    }

    // ----------------------------------------------------------------
    // Player scroll override — this is the camera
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
            cam.x += (cam.targetX - cam.x) * cam.easing;
            cam.y += (cam.targetY - cam.y) * cam.easing;
            if (Math.abs(cam.targetX - cam.x) < 0.002) cam.x = cam.targetX;
            if (Math.abs(cam.targetY - cam.y) < 0.002) cam.y = cam.targetY;
        }

        // Zoom easing (always)
        cam.zoom += (cam.targetZoom - cam.zoom) * cam.easing;
        if (Math.abs(cam.targetZoom - cam.zoom) < 0.0005) cam.zoom = cam.targetZoom;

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
    // Zoom via tilemap scale (characters live inside _tilemap)
    // ----------------------------------------------------------------
    var _Spriteset_Map_update = Spriteset_Map.prototype.update;
    Spriteset_Map.prototype.update = function() {
        _Spriteset_Map_update.call(this);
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

    // ----------------------------------------------------------------
    // Reset camera on map transfer
    // ----------------------------------------------------------------
    var _Game_Player_performTransfer = Game_Player.prototype.performTransfer;
    Game_Player.prototype.performTransfer = function() {
        _Game_Player_performTransfer.call(this);
        resetCamera();
    };

    // ----------------------------------------------------------------
    // Plugin command
    // ----------------------------------------------------------------
    var _Game_Interpreter_pluginCommand = Game_Interpreter.prototype.pluginCommand;
    Game_Interpreter.prototype.pluginCommand = function(command, args) {
        _Game_Interpreter_pluginCommand.call(this, command, args);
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
                cam.panStartX = cam.x;
                cam.panStartY = cam.y;
                cam.panEndX = tx + 0.5;
                cam.panEndY = ty + 0.5;
                cam.panTotalFrames = Math.max(1, frames);
                cam.panFramesLeft = frames > 0 ? frames : 0;
                break;
            }
            case 'offset':
                cam.offsetX = Number(args[1]) || 0;
                cam.offsetY = Number(args[2]) || 0;
                cam.manualPan = false;
                break;
            case 'zoom': {
                var z = Number(args[1]);
                if (!isNaN(z) && z > 0) {
                    cam.targetZoom = Math.max(0.5, Math.min(2.5, z));
                }
                break;
            }
            case 'easing': {
                var e = Number(args[1]);
                if (!isNaN(e) && e > 0 && e <= 1) cam.easing = e;
                break;
            }
            case 'follow':
                cam.manualPan = false;
                cam.offsetX = 0;
                cam.offsetY = 0;
                cam.targetZoom = defaultZoom;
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
                break;
            }
        }
    };
})();