/*:
 * @plugindesc v1.0 CalicoPixelGrid: nearest textures, integer display scaling, render-only pixel-grid snapping without logical position mutation.
 * @author Calico
 *
 * @param Display Scaling
 * @type select
 * @option Integer when possible
 * @value integer
 * @option Fit viewport
 * @value fit
 * @option Stock MV
 * @value stock
 * @desc Integer uses the largest whole physical-pixel scale that fits. Below native size it falls back to fractional fit instead of cropping.
 * @default integer
 *
 * @param Texture Filtering
 * @type select
 * @option Nearest, respect smooth bitmaps
 * @value respect-smooth
 * @option Force nearest
 * @value force-nearest
 * @option Stock MV
 * @value stock
 * @desc Respect-smooth preserves deliberate Bitmap.smooth=true exceptions such as particles, vignettes, and hurt portraits.
 * @default respect-smooth
 *
 * @param Snap Render Transforms
 * @type boolean
 * @on On
 * @off Off
 * @desc Snap eligible sprite/window/tiling roots to the render pixel grid. Logical x/y and origin values are never rewritten.
 * @default true
 *
 * @param Snap Tilemap
 * @type boolean
 * @on On
 * @off Off
 * @desc Apply render snapping inside Tilemap. Tilemap origin itself remains fractional for camera logic; stock tile painting already floors it.
 * @default true
 *
 * @param Crisp CSS Scaling
 * @type boolean
 * @on On
 * @off Off
 * @desc Apply pixelated/crisp-edges image-rendering to game canvas, video, and upper canvas.
 * @default true
 *
 * @help
 * CalicoPixelGrid
 * ============================================================
 * Load immediately after DoctrineCore, before battle/menu/map
 * consumers. It replaces the former CrispPixelArt plugin.
 *
 * Doctrine fit:
 * - P2/S11: nearest-neighbor sampling and integer display
 *   scaling where the viewport permits it.
 * - S12: text bitmaps are never coordinate-rounded or resampled
 *   by this plugin; authored final-resolution text stays intact.
 * - S13: eligible unrotated, normal-blend, nearest-texture,
 *   integer-scale sprite roots land on whole render pixels.
 * - S23: no sprite is stretched or rescaled here.
 * - FramePacing: logical transforms remain authoritative. This
 *   plugin temporarily offsets x/y only while PIXI computes a
 *   render transform, then restores the exact logical values.
 *   It therefore composes with FramePacing interpolation and
 *   also works while FramePacing is disabled.
 * - Particles/Pixie: pooled particles, Pixie map/battle roots,
 *   additive glow, rotation, skew, fractional scale, masks,
 *   cache-as-bitmap nodes, and Bitmap.smooth=true art remain
 *   sub-pixel/smooth by design.
 *
 * Composite rule: the highest eligible Sprite root snaps once;
 * descendants inherit that translation and are not independently
 * rounded, preserving button slices, labels, gauges, battler
 * attachments, and other authored relative geometry.
 *
 * Script API:
 *   CalicoPixelGrid.snap(node)    force render snapping
 *   CalicoPixelGrid.smooth(node)  force sub-pixel exemption
 *   CalicoPixelGrid.auto(node)    restore automatic policy
 *   CalicoPixelGrid.continuousParallax(node)
 *                                 fractional TilingSprite origin
 *   CalicoPixelGrid.mark(node, 'snap'|'smooth'|'auto')
 *   CalicoPixelGrid.state()       display/filter diagnostics
 *   DoctrineCore.pixelGrid        same API, when DoctrineCore
 *                                 loaded first as required
 *
 * Explicit marks inherit through descendants unless a nearer
 * descendant carries its own mark. Automatic exemptions still
 * apply to a forced snap when rotation, skew, fractional world
 * scale, or a non-axis-aligned parent would make translation
 * snapping geometrically invalid.
 */
(function() {
    'use strict';

    var PLUGIN_NAME = 'CalicoPixelGrid';
    var params = (typeof PluginManager !== 'undefined' &&
        PluginManager.parameters) ?
        PluginManager.parameters(PLUGIN_NAME) : {};

    function paramBool(name, def) {
        if (params[name] === undefined || params[name] === null) {
            return def;
        }
        return String(params[name]).toLowerCase() === 'true';
    }

    function paramSelect(name, def, allowed) {
        var value = String(params[name] || def).toLowerCase();
        return allowed.indexOf(value) >= 0 ? value : def;
    }

    var DISPLAY_SCALING = paramSelect('Display Scaling', 'integer',
        ['integer', 'fit', 'stock']);
    var TEXTURE_FILTERING = paramSelect('Texture Filtering',
        'respect-smooth', ['respect-smooth', 'force-nearest', 'stock']);
    var SNAP_TRANSFORMS = paramBool('Snap Render Transforms', true);
    var SNAP_TILEMAP = paramBool('Snap Tilemap', true);
    var CRISP_CSS = paramBool('Crisp CSS Scaling', true);
    var EPS = 0.0001;

    var stats = {
        snapped: 0,
        exempt: 0,
        inherited: 0,
        displayScale: 1,
        physicalScale: 1,
        integerDisplayScale: false
    };

    function nearestMode() {
        if (typeof PIXI === 'undefined') return 1;
        if (PIXI.scaleModes && PIXI.scaleModes.NEAREST !== undefined) {
            return PIXI.scaleModes.NEAREST;
        }
        if (PIXI.SCALE_MODES && PIXI.SCALE_MODES.NEAREST !== undefined) {
            return PIXI.SCALE_MODES.NEAREST;
        }
        return 1;
    }

    function linearMode() {
        if (typeof PIXI === 'undefined') return 0;
        if (PIXI.scaleModes && PIXI.scaleModes.LINEAR !== undefined) {
            return PIXI.scaleModes.LINEAR;
        }
        if (PIXI.SCALE_MODES && PIXI.SCALE_MODES.LINEAR !== undefined) {
            return PIXI.SCALE_MODES.LINEAR;
        }
        return 0;
    }

    function applyTextureDefaults() {
        if (TEXTURE_FILTERING === 'stock' ||
                typeof PIXI === 'undefined') return;
        var nearest = nearestMode();
        if (PIXI.scaleModes) PIXI.scaleModes.DEFAULT = nearest;
        if (PIXI.SCALE_MODES) PIXI.SCALE_MODES.DEFAULT = nearest;
        if (PIXI.settings) PIXI.settings.SCALE_MODE = nearest;
        if (PIXI.BaseTexture &&
                PIXI.BaseTexture.defaultTexScale !== undefined) {
            PIXI.BaseTexture.defaultTexScale = nearest;
        }
        if (PIXI.defaultRenderOptions) {
            // Antialiasing is a context-creation option. Setting it
            // here, before Graphics creates the renderer, is the
            // only point where it can take effect. PIXI's own
            // roundPixels stays off: global rounding would also
            // snap particles, Pixie, glow, and rotated effects.
            PIXI.defaultRenderOptions.antialias = false;
            PIXI.defaultRenderOptions.roundPixels = false;
        }
    }

    function sweepBaseTextureCache() {
        if (TEXTURE_FILTERING === 'stock' ||
                typeof PIXI === 'undefined' ||
                !PIXI.BaseTextureCache) return;
        var nearest = nearestMode();
        for (var key in PIXI.BaseTextureCache) {
            if (!Object.prototype.hasOwnProperty.call(
                    PIXI.BaseTextureCache, key)) continue;
            var texture = PIXI.BaseTextureCache[key];
            if (texture) texture.scaleMode = nearest;
        }
    }

    var IDENTITY_MATRIX = { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 };
    var _deltaScratch = { x: 0, y: 0 };

    function setContextSmoothing(bitmap, smooth) {
        var ctx = bitmap && bitmap._context;
        if (!ctx) return;
        var value = !!smooth;
        // C4: skip redundant DOM context writes when state already matches.
        if (bitmap._cpgSmoothCtx === ctx && bitmap._cpgSmoothVal === value) {
            return;
        }
        bitmap._cpgSmoothCtx = ctx;
        bitmap._cpgSmoothVal = value;
        ctx.imageSmoothingEnabled = value;
        ctx.mozImageSmoothingEnabled = value;
        ctx.webkitImageSmoothingEnabled = value;
        ctx.msImageSmoothingEnabled = value;
    }

    function bitmapSmooth(bitmap) {
        if (!bitmap) return false;
        if (TEXTURE_FILTERING === 'force-nearest') return false;
        return !!bitmap._smooth;
    }

    applyTextureDefaults();
    sweepBaseTextureCache();

    // -------------------------------------------------------------
    // Bitmap filtering. Stock MV already creates Bitmap textures
    // NEAREST; the important work is preserving explicit smooth
    // exceptions and making canvas blits follow the same policy
    // without rounding authored source/destination rectangles.
    // -------------------------------------------------------------
    if (typeof Bitmap !== 'undefined' && Bitmap.prototype) {
        var _Bitmap_initialize = Bitmap.prototype.initialize;
        Bitmap.prototype.initialize = function(width, height) {
            _Bitmap_initialize.call(this, width, height);
            if (TEXTURE_FILTERING !== 'stock' && this._baseTexture &&
                    !bitmapSmooth(this)) {
                this._baseTexture.scaleMode = nearestMode();
            }
            setContextSmoothing(this, bitmapSmooth(this));
        };

        var smoothDescriptor = Object.getOwnPropertyDescriptor(
            Bitmap.prototype, 'smooth');
        if (smoothDescriptor && smoothDescriptor.configurable &&
                smoothDescriptor.get && smoothDescriptor.set) {
            var _smoothGet = smoothDescriptor.get;
            var _smoothSet = smoothDescriptor.set;
            Object.defineProperty(Bitmap.prototype, 'smooth', {
                get: function() { return _smoothGet.call(this); },
                set: function(value) {
                    var next = TEXTURE_FILTERING === 'force-nearest' ?
                        false : !!value;
                    _smoothSet.call(this, next);
                    if (this._baseTexture) {
                        this._baseTexture.scaleMode = next ?
                            linearMode() : nearestMode();
                    }
                    setContextSmoothing(this, next);
                },
                configurable: true
            });
        }

        if (typeof Bitmap.prototype.blt === 'function') {
            var _Bitmap_blt = Bitmap.prototype.blt;
            Bitmap.prototype.blt = function(source, sx, sy, sw, sh,
                    dx, dy, dw, dh) {
                // Exact authored geometry. Smoothing follows the
                // source/destination exception state; coordinates
                // and sizes are deliberately not rounded.
                setContextSmoothing(this,
                    bitmapSmooth(this) || bitmapSmooth(source));
                return _Bitmap_blt.call(this, source, sx, sy, sw, sh,
                    dx, dy, dw, dh);
            };
        }
    }

    // -------------------------------------------------------------
    // Display scaling and CSS presentation.
    // -------------------------------------------------------------
    function devicePixelRatio() {
        var ratio = (typeof window !== 'undefined' &&
            Number(window.devicePixelRatio)) || 1;
        return isFinite(ratio) && ratio > 0 ? ratio : 1;
    }

    function applyIntegerRealScale() {
        if (typeof Graphics === 'undefined') return;
        var ratio = devicePixelRatio();
        var scale = Number(Graphics._realScale) || 1;
        stats.integerDisplayScale = false;
        if (DISPLAY_SCALING === 'integer' && scale >= 1) {
            var physical = Math.floor(scale * ratio + EPS);
            if (physical >= 1) {
                scale = physical / ratio;
                Graphics._realScale = scale;
                stats.integerDisplayScale = true;
            }
        }
        stats.displayScale = scale;
        stats.physicalScale = scale * ratio;
    }

    function isGameElement(element) {
        return !!element && typeof Graphics !== 'undefined' && (
            element === Graphics._canvas ||
            element === Graphics._video ||
            element === Graphics._upperCanvas);
    }

    function applyCrispCss(element) {
        if (!CRISP_CSS || !element || !element.style) return;
        if (element._cpgCrispApplied) return;
        element._cpgCrispApplied = true;
        // Invalid values are ignored by CSSOM, so this order gives
        // pixelated where supported and crisp-edges as fallback.
        element.style.imageRendering = 'crisp-edges';
        element.style.imageRendering = 'pixelated';
    }

    if (typeof Graphics !== 'undefined') {
        if (typeof Graphics._createRenderer === 'function') {
            var _Graphics_createRenderer = Graphics._createRenderer;
            Graphics._createRenderer = function() {
                applyTextureDefaults();
                sweepBaseTextureCache();
                return _Graphics_createRenderer.call(this);
            };
        }

        if (typeof Graphics._updateRealScale === 'function') {
            var _Graphics_updateRealScale = Graphics._updateRealScale;
            Graphics._updateRealScale = function() {
                _Graphics_updateRealScale.call(this);
                if (DISPLAY_SCALING !== 'stock' &&
                        typeof window !== 'undefined' &&
                        this._width > 0 && this._height > 0) {
                    // Integer/fit modes own viewport fitting. Stock
                    // MV leaves _realScale at 1 in a desktop browser
                    // until F3 stretch is toggled, which would crop
                    // below native size and never integer-upscale in
                    // a larger window. Stock mode preserves F3.
                    this._realScale = Math.min(
                        window.innerWidth / this._width,
                        window.innerHeight / this._height);
                }
                applyIntegerRealScale();
            };
        }

        if (typeof Graphics._centerElement === 'function') {
            var _Graphics_centerElement = Graphics._centerElement;
            Graphics._centerElement = function(element) {
                _Graphics_centerElement.call(this, element);
                if (!isGameElement(element) || !element.style) return;
                applyCrispCss(element);
                if (DISPLAY_SCALING === 'stock' ||
                        typeof window === 'undefined') return;
                var ratio = devicePixelRatio();
                var cssWidth = Math.round(
                    element.width * this._realScale * ratio) / ratio;
                var cssHeight = Math.round(
                    element.height * this._realScale * ratio) / ratio;
                var left = Math.floor(
                    (window.innerWidth - cssWidth) * ratio / 2) / ratio;
                var top = Math.floor(
                    (window.innerHeight - cssHeight) * ratio / 2) / ratio;
                element.style.margin = '0';
                element.style.left = left + 'px';
                element.style.top = top + 'px';
                element.style.right = 'auto';
                element.style.bottom = 'auto';
                element.style.width = cssWidth + 'px';
                element.style.height = cssHeight + 'px';
            };
        }

        ['_updateCanvas', '_updateVideo', '_updateUpperCanvas'].forEach(
            function(name) {
                if (typeof Graphics[name] !== 'function') return;
                var original = Graphics[name];
                Graphics[name] = function() {
                    var result = original.call(this);
                    applyCrispCss(this._canvas);
                    applyCrispCss(this._video);
                    applyCrispCss(this._upperCanvas);
                    return result;
                };
            });
    }

    // -------------------------------------------------------------
    // Selective render-transform snapping.
    // -------------------------------------------------------------
    function isSmoothConstructor(node) {
        var ctor = node && node.constructor;
        if (!ctor) return false;
        // C1: cache result on constructor to avoid string checks per frame.
        if (ctor._cpgSmooth !== undefined) return ctor._cpgSmooth;
        var name = ctor.name || '';
        var smooth = name === 'PooledParticleSprite' ||
            name === 'Sprite_PixieMap' ||
            name === 'Sprite_PixieBattle';
        ctor._cpgSmooth = smooth;
        return smooth;
    }

    function explicitMode(node) {
        var mode = node && node._pixelGridMode;
        return mode === 'snap' || mode === 'smooth' ? mode : null;
    }

    function nearInteger(value) {
        return isFinite(value) &&
            Math.abs(value - Math.round(value)) <= 0.001;
    }

    function nodeBitmap(node) {
        return node && (node._bitmap || node.bitmap || null);
    }

    function automaticExemption(node) {
        if (!node || node.visible === false) return true;
        if (node._pixelGridSmooth) return true;
        if (isSmoothConstructor(node)) return true;
        if (node.blendMode) return true;
        if (node.rotation && Math.abs(node.rotation) > EPS) return true;
        if (node.skew && (Math.abs(node.skew.x || 0) > EPS ||
                Math.abs(node.skew.y || 0) > EPS)) return true;
        if (node.mask || node._mask || node.cacheAsBitmap ||
                node._cacheAsBitmap) return true;
        var bitmap = nodeBitmap(node);
        if (bitmap && bitmapSmooth(bitmap)) return true;
        if (bitmap && bitmap._baseTexture &&
                TEXTURE_FILTERING !== 'stock' &&
                bitmap._baseTexture.scaleMode === linearMode() &&
                TEXTURE_FILTERING !== 'force-nearest') return true;
        return false;
    }

    function snapDecision(node, isSprite) {
        if (!SNAP_TRANSFORMS) return 'exempt';
        var own = explicitMode(node);
        if (own === 'smooth') return 'exempt';
        var checkTilemap = !SNAP_TILEMAP && typeof Tilemap !== 'undefined';
        if (checkTilemap && (node instanceof Tilemap)) return 'exempt';
        // C1/S24: single ancestor walk resolves tilemap containment,
        // inherited mode, and sprite-ancestor inheritance together.
        var checkSprite = !own && isSprite && typeof Sprite !== 'undefined';
        var inherited = null;
        var hasSprite = false;
        var current = node && node.parent;
        while (current) {
            if (checkTilemap && (current instanceof Tilemap)) return 'exempt';
            if (inherited === null) {
                var mode = explicitMode(current);
                if (mode) inherited = mode;
                else if (isSmoothConstructor(current)) inherited = 'smooth';
            }
            if (checkSprite && !hasSprite && (current instanceof Sprite)) {
                hasSprite = true;
            }
            if (!checkTilemap && inherited !== null &&
                    (!checkSprite || hasSprite)) {
                break;
            }
            current = current.parent;
        }
        if (!own && inherited === 'smooth') return 'exempt';
        if (!own && hasSprite) return 'inherited';
        if (automaticExemption(node)) return 'exempt';
        return 'snap';
    }

    function parentMatrix(node) {
        var parent = node && node.parent;
        if (parent && parent.worldTransform) {
            return parent.worldTransform;
        }
        return IDENTITY_MATRIX;
    }

    function frameSize(node) {
        var frame = node && node._frame;
        if (frame && isFinite(frame.width) && isFinite(frame.height)) {
            return frame;
        }
        var texture = node && node.texture;
        if (texture && texture.frame &&
                isFinite(texture.frame.width) &&
                isFinite(texture.frame.height)) {
            return texture.frame;
        }
        return null;
    }

    // Compute the local x/y delta that places the rendered visual
    // origin on a whole pixel. Returns null when the transform is
    // not axis-aligned integer-scale geometry.
    function snapDelta(node) {
        var pt = parentMatrix(node);
        if (!isFinite(pt.a) || !isFinite(pt.b) ||
                !isFinite(pt.c) || !isFinite(pt.d) ||
                !isFinite(pt.tx) || !isFinite(pt.ty)) return null;
        if (Math.abs(pt.b) > EPS || Math.abs(pt.c) > EPS) return null;
        if (Math.abs(pt.a) <= EPS || Math.abs(pt.d) <= EPS) return null;

        var scaleX = node.scale ? Number(node.scale.x) : 1;
        var scaleY = node.scale ? Number(node.scale.y) : 1;
        if (!isFinite(scaleX) || !isFinite(scaleY) ||
                Math.abs(scaleX) <= EPS || Math.abs(scaleY) <= EPS) {
            return null;
        }
        var worldScaleX = pt.a * scaleX;
        var worldScaleY = pt.d * scaleY;
        if (!nearInteger(worldScaleX) || !nearInteger(worldScaleY)) {
            return null;
        }

        var pivotX = node.pivot ? Number(node.pivot.x) || 0 : 0;
        var pivotY = node.pivot ? Number(node.pivot.y) || 0 : 0;
        var localTx = (Number(node.x) || 0) - pivotX * scaleX;
        var localTy = (Number(node.y) || 0) - pivotY * scaleY;
        var worldTx = localTx * pt.a + pt.tx;
        var worldTy = localTy * pt.d + pt.ty;

        var visualX = worldTx;
        var visualY = worldTy;
        var frame = frameSize(node);
        if (frame && node.anchor) {
            if (!nearInteger(frame.width) ||
                    !nearInteger(frame.height)) return null;
            visualX -= (Number(node.anchor.x) || 0) *
                frame.width * worldScaleX;
            visualY -= (Number(node.anchor.y) || 0) *
                frame.height * worldScaleY;
        }
        if (node._offset) {
            // MV Sprite.updateTransform adds _offset directly to
            // worldTransform after PIXI computes it.
            visualX += Number(node._offset.x) || 0;
            visualY += Number(node._offset.y) || 0;
        }
        if (!isFinite(visualX) || !isFinite(visualY)) return null;

        _deltaScratch.x = (Math.round(visualX) - visualX) / pt.a;
        _deltaScratch.y = (Math.round(visualY) - visualY) / pt.d;
        return _deltaScratch;
    }

    function withRenderSnap(node, isSprite, original) {
        var decision = snapDecision(node, isSprite);
        if (decision === 'inherited') {
            stats.inherited++;
            return original.call(node);
        }
        if (decision !== 'snap') {
            stats.exempt++;
            return original.call(node);
        }
        var delta = snapDelta(node);
        if (!delta) {
            stats.exempt++;
            return original.call(node);
        }
        // Copy scalars before recursing into original.call(node),
        // because descendants reuse _deltaScratch synchronously.
        var dx = delta.x;
        var dy = delta.y;
        if (Math.abs(dx) <= EPS && Math.abs(dy) <= EPS) {
            stats.snapped++;
            return original.call(node);
        }
        var logicalX = node.x;
        var logicalY = node.y;
        node.x = logicalX + dx;
        node.y = logicalY + dy;
        stats.snapped++;
        try {
            return original.call(node);
        } finally {
            // Render transform and descendants retain the snapped
            // world translation; authoritative logic coordinates
            // are restored before any update code can observe them.
            node.x = logicalX;
            node.y = logicalY;
        }
    }

    if (typeof Sprite !== 'undefined' && Sprite.prototype &&
            typeof Sprite.prototype.updateTransform === 'function') {
        var _Sprite_updateTransform = Sprite.prototype.updateTransform;
        Sprite.prototype.updateTransform = function() {
            return withRenderSnap(this, true, _Sprite_updateTransform);
        };
    }

    if (typeof TilingSprite !== 'undefined' &&
            TilingSprite.prototype &&
            typeof TilingSprite.prototype.updateTransform === 'function') {
        var _TilingSprite_updateTransform =
            TilingSprite.prototype.updateTransform;
        TilingSprite.prototype.updateTransform = function() {
            var result = withRenderSnap(this, false,
                _TilingSprite_updateTransform);
            if (this._continuousParallax && this.origin &&
                    this.tilePosition) {
                // Stock MV rounds tilePosition to whole pixels.
                // Continuous parallax restores the fractional phase
                // after transform calculation; renderers consume
                // tilePosition directly, so motion advances every
                // frame without allocation or texture churn (S24).
                var nx = -this.origin.x;
                var ny = -this.origin.y;
                if (this.tilePosition.x !== nx) this.tilePosition.x = nx;
                if (this.tilePosition.y !== ny) this.tilePosition.y = ny;
            }
            return result;
        };
    }

    if (typeof Window !== 'undefined' && Window.prototype &&
            typeof Window.prototype.updateTransform === 'function') {
        var _Window_updateTransform = Window.prototype.updateTransform;
        Window.prototype.updateTransform = function() {
            return withRenderSnap(this, false, _Window_updateTransform);
        };
    }

    if (typeof Tilemap !== 'undefined' && Tilemap.prototype &&
            typeof Tilemap.prototype.updateTransform === 'function') {
        var _Tilemap_updateTransform = Tilemap.prototype.updateTransform;
        Tilemap.prototype.updateTransform = function() {
            // Never mutate origin: camera, character screen
            // positions, parallax, and BetterCamera all consume
            // the fractional value. Stock Tilemap floors origin
            // for tile painting; character/layer sprite roots are
            // handled by the selective Sprite policy above.
            return withRenderSnap(this, false,
                _Tilemap_updateTransform);
        };
    }

    function mark(node, mode) {
        if (!node) return null;
        if (mode === 'snap' || mode === 'smooth') {
            node._pixelGridMode = mode;
        } else {
            node._pixelGridMode = null;
        }
        return node;
    }

    function continuousParallax(node) {
        if (!node) return null;
        node._continuousParallax = true;
        node._pixelGridMode = 'smooth';
        if (node.bitmap) node.bitmap.smooth = true;
        return node;
    }

    var api = {
        version: '1.0.0',
        mark: mark,
        continuousParallax: continuousParallax,
        snap: function(node) { return mark(node, 'snap'); },
        smooth: function(node) { return mark(node, 'smooth'); },
        auto: function(node) { return mark(node, 'auto'); },
        refreshDisplay: function() {
            if (typeof Graphics !== 'undefined' &&
                    typeof Graphics._updateAllElements === 'function') {
                Graphics._updateAllElements();
            }
        },
        state: function() {
            return {
                displayScaling: DISPLAY_SCALING,
                textureFiltering: TEXTURE_FILTERING,
                snapTransforms: SNAP_TRANSFORMS,
                snapTilemap: SNAP_TILEMAP,
                crispCss: CRISP_CSS,
                displayScale: stats.displayScale,
                physicalScale: stats.physicalScale,
                integerDisplayScale: stats.integerDisplayScale,
                snappedTransforms: stats.snapped,
                exemptTransforms: stats.exempt,
                inheritedTransforms: stats.inherited
            };
        }
    };

    if (typeof window !== 'undefined') {
        window.CalicoPixelGrid = api;
        if (window.DoctrineCore) {
            window.DoctrineCore.pixelGrid = api;
        }
    }
})();
