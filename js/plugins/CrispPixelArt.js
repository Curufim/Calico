/*:
 * @plugindesc [legacy] Disables smoothing and keeps pixel art crisp, sharp, and aligned to the pixel grid (TDDP_PixelPerfect style).
 * @author AI Collaborator
 *
 * @param RoundSpritePositions
 * @type boolean
 * @text Round Sprite Positions
 * @desc Rounds character, battler, picture, and UI sprite x/y positions to whole pixels to prevent sub-pixel blur.
 * @default true
 *
 * @param SnapTilemapScroll
 * @type boolean
 * @text Snap Tilemap Scroll
 * @desc Rounds tilemap origin/scroll coordinates to whole pixels during map rendering.
 * @default true
 *
 * @param CrispCssScaling
 * @type boolean
 * @text Crisp CSS Scaling
 * @desc Applies pixelated / crisp-edges CSS rendering on the game canvas when scaled in browser or window.
 * @default true
 *
 * @help
 * ============================================================================
 * Crisp Pixel Art (RPG Maker MV)
 * ============================================================================
 * Keeps pixel art sharp and clean by:
 * - Setting PIXI / WebGL scale modes to NEAREST (no bilinear blur)
 * - Disabling imageSmoothingEnabled on 2D canvas contexts and Bitmaps
 * - Snapping sprite and tilemap coordinates to whole pixels
 *
 * Place near the top of your Plugin Manager list for best results.
 * ============================================================================
 */

(function() {
    'use strict';

    var params = PluginManager.parameters('CrispPixelArt');
    var roundSprites = String(params['RoundSpritePositions'] !== undefined ? params['RoundSpritePositions'] : 'true').toLowerCase() === 'true';
    var snapTilemap = String(params['SnapTilemapScroll'] !== undefined ? params['SnapTilemapScroll'] : 'true').toLowerCase() === 'true';
    var crispCss = String(params['CrispCssScaling'] !== undefined ? params['CrispCssScaling'] : 'true').toLowerCase() === 'true';

    function getNearestScaleMode() {
        if (typeof PIXI !== 'undefined' && PIXI.SCALE_MODES && PIXI.SCALE_MODES.NEAREST !== undefined) {
            return PIXI.SCALE_MODES.NEAREST;
        }
        return 1;
    }

    //-------------------------------------------------------------------------
    // 1. Force NEAREST scale mode on PIXI / WebGL & Canvas bitmaps
    //-------------------------------------------------------------------------
    function applyNearestScaleMode() {
        var nearest = getNearestScaleMode();
        if (typeof PIXI !== 'undefined' && PIXI.settings) {
            PIXI.settings.SCALE_MODE = nearest;
        }
        if (typeof PIXI !== 'undefined' && PIXI.BaseTexture && PIXI.BaseTexture.defaultTexScale !== undefined) {
            PIXI.BaseTexture.defaultTexScale = nearest;
        }
    }

    function disableContextSmoothing(ctx) {
        if (!ctx) return;
        ctx.imageSmoothingEnabled = false;
        ctx.mozImageSmoothingEnabled = false;
        ctx.webkitImageSmoothingEnabled = false;
        ctx.msImageSmoothingEnabled = false;
    }

    applyNearestScaleMode();

    var _Graphics_createRenderer = Graphics._createRenderer;
    Graphics._createRenderer = function() {
        applyNearestScaleMode();
        _Graphics_createRenderer.call(this);
        if (this._renderer && this._renderer.options) {
            this._renderer.options.antialias = false;
        }
    };

    var _Graphics_updateCanvas = Graphics._updateCanvas;
    Graphics._updateCanvas = function() {
        _Graphics_updateCanvas.call(this);
        if (crispCss && this._canvas) {
            this._canvas.style.imageRendering = 'pixelated';
            this._canvas.style.imageRendering = 'crisp-edges';
        }
    };

    // Ensure every newly created Bitmap uses NEAREST scaling and no smoothing
    var _Bitmap_initialize = Bitmap.prototype.initialize;
    Bitmap.prototype.initialize = function(width, height) {
        _Bitmap_initialize.call(this, width, height);
        applyNearestScaleMode();
        if (this._baseTexture) {
            this._baseTexture.scaleMode = getNearestScaleMode();
        }
        disableContextSmoothing(this._context);
    };

    var _Bitmap_blt = Bitmap.prototype.blt;
    Bitmap.prototype.blt = function(source, sx, sy, sw, sh, dx, dy, dw, dh) {
        disableContextSmoothing(this._context);
        _Bitmap_blt.call(
            this,
            source,
            Math.round(sx),
            Math.round(sy),
            Math.round(sw),
            Math.round(sh),
            Math.round(dx),
            Math.round(dy),
            Math.round(dw !== undefined ? dw : sw),
            Math.round(dh !== undefined ? dh : sh)
        );
    };

    var _Bitmap_bltImage = Bitmap.prototype.bltImage;
    Bitmap.prototype.bltImage = function(source, sx, sy, sw, sh, dx, dy, dw, dh) {
        disableContextSmoothing(this._context);
        _Bitmap_bltImage.call(
            this,
            source,
            Math.round(sx),
            Math.round(sy),
            Math.round(sw),
            Math.round(sh),
            Math.round(dx),
            Math.round(dy),
            Math.round(dw !== undefined ? dw : sw),
            Math.round(dh !== undefined ? dh : sh)
        );
    };

    //-------------------------------------------------------------------------
    // 2. Snap Sprite Positions to Whole Pixels (Prevents Sub-Pixel Shimmer)
    //-------------------------------------------------------------------------
    if (roundSprites) {
        var _Sprite_updateTransform = Sprite.prototype.updateTransform;
        Sprite.prototype.updateTransform = function() {
            this.x = Math.round(this.x);
            this.y = Math.round(this.y);
            _Sprite_updateTransform.call(this);
        };
    }

    //-------------------------------------------------------------------------
    // 3. Snap Tilemap Scroll to Whole Pixels
    //-------------------------------------------------------------------------
    if (snapTilemap) {
        var _Tilemap_updateTransform = Tilemap.prototype.updateTransform;
        Tilemap.prototype.updateTransform = function() {
            this.origin.x = Math.round(this.origin.x);
            this.origin.y = Math.round(this.origin.y);
            _Tilemap_updateTransform.call(this);
        };
    }

})();