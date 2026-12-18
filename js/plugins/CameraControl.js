/*:
 * @plugindesc Smooth camera movement and zooming for RPG Maker MV (map & zoom focus).
 * @author AI Collaborator
 *
 * @param FollowSmoothness
 * @type number
 * @decimals 3
 * @min 0.01
 * @max 1.00
 * @text Follow Smoothness
 * @desc Camera damping factor per frame (higher = snappier, lower = smoother/floatier).
 * @default 0.14
 *
 * @param ZoomSmoothness
 * @type number
 * @decimals 3
 * @min 0.01
 * @max 1.00
 * @text Zoom Smoothness
 * @desc Zoom interpolation speed per frame (higher = faster zoom, lower = smoother).
 * @default 0.12
 *
 * @param DefaultZoom
 * @type number
 * @decimals 2
 * @min 0.25
 * @max 4.00
 * @text Default Zoom
 * @desc Starting camera zoom level (1.00 = normal).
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
 * ============================================================================
 * CameraControl.js — Smooth Camera Movement & Zoom
 * ============================================================================
 * Keep filename as CameraControl.js in js/plugins/.
 * Place below resolution/pixel plugins in Plugin Manager.
 *
 * Plugin Commands:
 *   CameraZoom scale [durationFrames]
 *   CameraReset [durationFrames]
 *   CameraPanOffset tileX tileY
 *   CameraFollowPlayer
 *
 * Script Calls:
 *   CameraControl.setZoom(1.5, 20);
 *   CameraControl.snapZoom(1.25);
 *   CameraControl.reset(20);
 *   CameraControl.setOffset(0, 0);
 *   CameraControl.setTarget($gameMap.event(3));
 *   CameraControl.followPlayer();
 * ============================================================================
 */

(function() {
    'use strict';

    var PLUGIN_NAME = 'CameraControl';
    var params = PluginManager.parameters(PLUGIN_NAME);

    var DEFAULT_FOLLOW_SMOOTH = clamp(Number(params['FollowSmoothness'] || 0.14), 0.01, 1);
    var DEFAULT_ZOOM_SMOOTH   = clamp(Number(params['ZoomSmoothness'] || 0.12), 0.01, 1);
    var DEFAULT_ZOOM          = clamp(Number(params['DefaultZoom'] || 1.00), 0.25, 4.00);
    var MIN_ZOOM              = clamp(Number(params['MinZoom'] || 0.50), 0.25, 4.00);
    var MAX_ZOOM              = clamp(Number(params['MaxZoom'] || 2.50), 0.25, 4.00);
    var SNAP_TO_PIXEL         = String(params['SnapToPixel'] !== undefined ? params['SnapToPixel'] : 'false').toLowerCase() === 'true';

    function clamp(val, min, max) {
        if (isNaN(val)) return min;
        return Math.max(min, Math.min(max, val));
    }

    // C8: BetterCamera is the single camera authority when present.
    // CameraControl then only redirects its API/commands to $gameCamera
    // and passes display positions through (zoom-aware), instead of
    // double-applying zoom, offset and smoothing.
    function betterCam() {
        return (typeof window !== 'undefined' && window.$gameCamera) || null;
    }

    function lerp(current, target, factor) {
        if (Math.abs(target - current) < 0.0005) return target;
        return current + (target - current) * factor;
    }

    //-------------------------------------------------------------------------
    // Public Controller API (CameraControl)
    //-------------------------------------------------------------------------
    var CameraControl = window.CameraControl = {
        _zoom: DEFAULT_ZOOM,
        _targetZoom: DEFAULT_ZOOM,
        _zoomStepPerFrame: null,
        _zoomCountdown: 0,
        _offsetX: 0, // in tiles
        _offsetY: 0, // in tiles
        _customTarget: null,
        _followSmooth: DEFAULT_FOLLOW_SMOOTH,
        _zoomSmooth: DEFAULT_ZOOM_SMOOTH,

        zoom: function() {
            return this._zoom;
        },

        setZoom: function(scale, durationFrames) {
            var clamped = clamp(Number(scale), MIN_ZOOM, MAX_ZOOM);
            var bc = betterCam();
            if (bc) { bc.targetZoom = clamped; this._targetZoom = clamped; return; }
            this._targetZoom = clamped;
            var frames = Math.floor(Number(durationFrames) || 0);
            if (frames > 0) {
                this._zoomCountdown = frames;
                this._zoomStepPerFrame = (clamped - this._zoom) / frames;
            } else {
                this._zoomCountdown = 0;
                this._zoomStepPerFrame = null;
            }
        },

        snapZoom: function(scale) {
            var clamped = clamp(Number(scale), MIN_ZOOM, MAX_ZOOM);
            var bc = betterCam();
            if (bc) {
                bc.zoom = clamped; bc.targetZoom = clamped;
                this._zoom = clamped; this._targetZoom = clamped;
                return;
            }
            this._zoom = clamped;
            this._targetZoom = clamped;
            this._zoomCountdown = 0;
            this._zoomStepPerFrame = null;
            this.applyToCurrentSpriteset();
        },

        setOffset: function(tileX, tileY) {
            this._offsetX = Number(tileX) || 0;
            this._offsetY = Number(tileY) || 0;
            var bc = betterCam();
            if (bc) {
                bc.offsetX = this._offsetX;
                bc.offsetY = this._offsetY;
                bc.manualPan = false;
                this._offsetX = 0;
                this._offsetY = 0;
            }
        },

        setTarget: function(characterOrBattler) {
            this._customTarget = characterOrBattler || null;
        },

        followPlayer: function() {
            this._customTarget = null;
            this._offsetX = 0;
            this._offsetY = 0;
            var bc = betterCam();
            if (bc) { bc.manualPan = false; bc.offsetX = 0; bc.offsetY = 0; }
        },

        reset: function(durationFrames) {
            this._customTarget = null;
            this._offsetX = 0;
            this._offsetY = 0;
            var bc = betterCam();
            if (bc) { bc.manualPan = false; bc.offsetX = 0; bc.offsetY = 0; }
            this.setZoom(DEFAULT_ZOOM, durationFrames || 0);
        },

        onMapSetup: function() {
            this._customTarget = null;
            this._offsetX = 0;
            this._offsetY = 0;
            this._zoom = DEFAULT_ZOOM;
            this._targetZoom = DEFAULT_ZOOM;
            this._zoomCountdown = 0;
            this._zoomStepPerFrame = null;
        },

        updateZoom: function() {
            if (betterCam()) return; // BetterCamera eases its own zoom
            if (this._zoomCountdown > 0) {
                this._zoom = clamp(this._zoom + this._zoomStepPerFrame, MIN_ZOOM, MAX_ZOOM);
                this._zoomCountdown--;
                if (this._zoomCountdown <= 0) {
                    this._zoom = this._targetZoom;
                    this._zoomStepPerFrame = null;
                }
            } else {
                this._zoom = lerp(this._zoom, this._targetZoom, this._zoomSmooth);
            }
        },

        applyToCurrentSpriteset: function() {
            var scene = SceneManager._scene;
            if (scene && scene._spriteset && typeof scene._spriteset.updateCameraZoom === 'function') {
                scene._spriteset.updateCameraZoom();
            }
        }
    };

    //-------------------------------------------------------------------------
    // Plugin Commands
    //-------------------------------------------------------------------------
    var _Game_Interpreter_pluginCommand = Game_Interpreter.prototype.pluginCommand;
    Game_Interpreter.prototype.pluginCommand = function(command, args) {
        _Game_Interpreter_pluginCommand.call(this, command, args);
        var cmd = String(command || '').toLowerCase();
        if (cmd === 'camerazoom') {
            CameraControl.setZoom(args[0], args[1]);
        } else if (cmd === 'camerareset') {
            CameraControl.reset(args[0]);
        } else if (cmd === 'camerapanoffset') {
            CameraControl.setOffset(args[0], args[1]);
        } else if (cmd === 'camerafollowplayer') {
            CameraControl.followPlayer();
        }
    };

    //-------------------------------------------------------------------------
    // Game_Map: Smooth Camera Tracking & Zoom-Aware Bounds
    //-------------------------------------------------------------------------
    var _Game_Map_setup = Game_Map.prototype.setup;
    Game_Map.prototype.setup = function(mapId) {
        CameraControl.onMapSetup();
        _Game_Map_setup.call(this, mapId);
        this._smoothDisplayX = this._displayX;
        this._smoothDisplayY = this._displayY;
    };

    Game_Map.prototype.visibleWidthTiles = function() {
        var zoom = CameraControl.zoom() || 1;
        return Graphics.width / (this.tileWidth() * zoom);
    };

    Game_Map.prototype.visibleHeightTiles = function() {
        var zoom = CameraControl.zoom() || 1;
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

    var _Game_Map_setDisplayPos = Game_Map.prototype.setDisplayPos;
    Game_Map.prototype.setDisplayPos = function(x, y) {
        var bc = betterCam();
        if (bc) {
            // Single authority: apply once, zoom-aware clamp, loop mod.
            var screenTX = Graphics.width / this.tileWidth();
            var screenTY = Graphics.height / this.tileHeight();
            var viewTX = screenTX / (bc.zoom || 1);
            var viewTY = screenTY / (bc.zoom || 1);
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
            this._displayX = fx;
            this._parallaxX = this.isLoopHorizontal() ? x : fx;
            this._displayY = fy;
            this._parallaxY = this.isLoopVertical() ? y : fy;
            this._smoothDisplayX = fx;
            this._smoothDisplayY = fy;
            return;
        }
        var targetX = this.clampCameraX(x + CameraControl._offsetX);
        var targetY = this.clampCameraY(y + CameraControl._offsetY);

        if (this._smoothDisplayX === undefined || this._smoothDisplayY === undefined) {
            this._smoothDisplayX = targetX;
            this._smoothDisplayY = targetY;
        }

        if (this.isLoopHorizontal() && Math.abs(targetX - this._smoothDisplayX) > this.width() / 2) {
            this._smoothDisplayX = targetX;
        } else {
            this._smoothDisplayX = lerp(this._smoothDisplayX, targetX, CameraControl._followSmooth);
        }

        if (this.isLoopVertical() && Math.abs(targetY - this._smoothDisplayY) > this.height() / 2) {
            this._smoothDisplayY = targetY;
        } else {
            this._smoothDisplayY = lerp(this._smoothDisplayY, targetY, CameraControl._followSmooth);
        }

        var finalX = this._smoothDisplayX;
        var finalY = this._smoothDisplayY;

        if (SNAP_TO_PIXEL) {
            finalX = Math.round(finalX * this.tileWidth()) / this.tileWidth();
            finalY = Math.round(finalY * this.tileHeight()) / this.tileHeight();
        }

        _Game_Map_setDisplayPos.call(this, finalX, finalY);
    };

    // Snap immediately when Game_Player.locate teleports or transfers onto a map
    var _Game_Player_locate = Game_Player.prototype.locate;
    Game_Player.prototype.locate = function(x, y) {
        _Game_Player_locate.call(this, x, y);
        if ($gameMap && !betterCam()) {
            var snapX = $gameMap.clampCameraX(this._realX - this.centerX() + CameraControl._offsetX);
            var snapY = $gameMap.clampCameraY(this._realY - this.centerY() + CameraControl._offsetY);
            $gameMap._smoothDisplayX = snapX;
            $gameMap._smoothDisplayY = snapY;
            _Game_Map_setDisplayPos.call($gameMap, snapX, snapY);
        }
    };

    var _Game_Map_update = Game_Map.prototype.update;
    Game_Map.prototype.update = function(sceneActive) {
        CameraControl.updateZoom();
        _Game_Map_update.call(this, sceneActive);

        if (sceneActive && CameraControl._customTarget && typeof CameraControl._customTarget._realX === 'number') {
            var chara = CameraControl._customTarget;
            var bc = betterCam();
            if (bc) {
                bc.manualPan = true;
                bc.panFramesLeft = 0;
                bc.panEndX = chara._realX + 0.5;
                bc.panEndY = chara._realY + 0.5;
            } else {
                var centeredX = chara._realX - $gameMap.visibleWidthTiles() / 2 + 0.5;
                var centeredY = chara._realY - $gameMap.visibleHeightTiles() / 2 + 0.5;
                this.setDisplayPos(centeredX, centeredY);
            }
        }
    };

    var _Game_Player_centerX = Game_Player.prototype.centerX;
    Game_Player.prototype.centerX = function() {
        if (!betterCam() && CameraControl.zoom() !== 1) {
            return ($gameMap.visibleWidthTiles() - 1) / 2.0;
        }
        return _Game_Player_centerX.call(this);
    };

    var _Game_Player_centerY = Game_Player.prototype.centerY;
    Game_Player.prototype.centerY = function() {
        if (!betterCam() && CameraControl.zoom() !== 1) {
            return ($gameMap.visibleHeightTiles() - 1) / 2.0;
        }
        return _Game_Player_centerY.call(this);
    };

    //-------------------------------------------------------------------------
    // Spriteset_Map & Scene_Map: Apply Zoom Without Snapping Camera on Menu
    //-------------------------------------------------------------------------
    var _Spriteset_Map_createLowerLayer = Spriteset_Map.prototype.createLowerLayer;
    Spriteset_Map.prototype.createLowerLayer = function() {
        _Spriteset_Map_createLowerLayer.call(this);
        this.updateCameraZoom();
    };

    var _Spriteset_Map_update = Spriteset_Map.prototype.update;
    Spriteset_Map.prototype.update = function() {
        _Spriteset_Map_update.call(this);
        this.updateCameraZoom();
    };

    Spriteset_Map.prototype.updateCameraZoom = function() {
        if (betterCam()) {
            // BetterCamera zooms the tilemap only; pictures/weather unscaled.
            if (this.scale.x !== 1 || this.scale.y !== 1 || this.x !== 0 || this.y !== 0) {
                this.scale.x = 1;
                this.scale.y = 1;
                this.x = 0;
                this.y = 0;
            }
            return;
        }
        var z = CameraControl.zoom();
        var cx = Graphics.width / 2;
        var cy = Graphics.height / 2;

        this.scale.x = z;
        this.scale.y = z;
        this.x = cx - cx * z;
        this.y = cy - cy * z;
    };

    var _Scene_Map_start = Scene_Map.prototype.start;
    Scene_Map.prototype.start = function() {
        _Scene_Map_start.call(this);
        CameraControl.applyToCurrentSpriteset();
    };

})();