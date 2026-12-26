/*:
 * @plugindesc Sets a custom game resolution, optional fullscreen on start, window resizing, and a non-flickering top-right resolution readout.
 * @author AI Collaborator
 *
 * @param ScreenWidth
 * @type number
 * @min 320
 * @max 4096
 * @text Screen Width
 * @desc Game width in pixels (RPG Maker MV default is 816).
 * @default 960
 *
 * @param ScreenHeight
 * @type number
 * @min 240
 * @max 4096
 * @text Screen Height
 * @desc Height of the game screen in pixels (RPG Maker MV default is 624).
 * @default 540
 *
 * @param StartFullscreen
 * @type boolean
 * @text Start Fullscreen
 * @desc Launch playtest / game directly in fullscreen on startup.
 * @default false
 *
 * @param ShowResolutionBox
 * @type boolean
 * @text Show Resolution Box
 * @desc Show a small grey box in the top-right corner displaying only the current resolution.
 * @default false
 *
 * @help
 * ============================================================================
 * CustomResolution.js
 * ============================================================================
 * Place near the top of your plugin list (above UI, camera, and lighting
 * plugins).
 *
 * - Forces RPG Maker MV's screen, renderer, and NW.js desktop window to match
 *   ScreenWidth x ScreenHeight (default 960x540) on startup.
 * - Optionally enters fullscreen on startup via "Start Fullscreen".
 * - Displays a static, non-flickering grey box in the top-right corner with
 *   only the current resolution ("960 x 540").
 * - Battle formation/HUD layout adapts to ScreenWidth/ScreenHeight;
 *   960x540 remains the authored default.
 * ============================================================================
 */

(function() {
    'use strict';

    var PLUGIN_NAME = 'CustomResolution';
    var params = PluginManager.parameters(PLUGIN_NAME);

    function parseBool(val, def) {
        if (val === undefined || val === null) return def;
        return String(val).toLowerCase() === 'true';
    }

    function parseIntClamped(val, def, min, max) {
        var n = Number(val);
        if (isNaN(n) || n <= 0) n = def;
        return Math.max(min, Math.min(max, Math.floor(n)));
    }

    var TARGET_WIDTH     = parseIntClamped(params['ScreenWidth'], 960, 320, 4096);
    var TARGET_HEIGHT    = parseIntClamped(params['ScreenHeight'], 540, 240, 4096);
    var START_FULLSCREEN = parseBool(params['StartFullscreen'], false);
    var SHOW_RES_BOX     = parseBool(params['ShowResolutionBox'], false);

    var _fullscreenApplied = false;

    window.CustomResolution = {
        width: TARGET_WIDTH,
        height: TARGET_HEIGHT,
        apply: applyGameResolution
    };

    function isNwjsDesktop() {
        return typeof Utils !== 'undefined' && typeof Utils.isNwjs === 'function' && Utils.isNwjs();
    }

    function applyGameResolution() {
        if (typeof SceneManager !== 'undefined') {
            SceneManager._screenWidth  = TARGET_WIDTH;
            SceneManager._screenHeight = TARGET_HEIGHT;
            SceneManager._boxWidth     = TARGET_WIDTH;
            SceneManager._boxHeight    = TARGET_HEIGHT;
        }

        if (typeof Graphics !== 'undefined') {
            Graphics.width  = TARGET_WIDTH;
            Graphics.height = TARGET_HEIGHT;
            Graphics.boxWidth = TARGET_WIDTH;
            Graphics.boxHeight = TARGET_HEIGHT;
            if (Graphics._renderer && typeof Graphics._renderer.resize === 'function') {
                try {
                    Graphics._renderer.resize(TARGET_WIDTH, TARGET_HEIGHT);
                } catch (e) {
                    // Ignore renderer resize timing issues
                }
            }
            if (typeof Graphics._updateAllElements === 'function') {
                Graphics._updateAllElements();
            }
        }
    }

    function resizeDesktopWindow() {
        if (!isNwjsDesktop()) return;
        if (typeof nw === 'undefined' || !nw.Window) return;

        try {
            var win = nw.Window.get();
            if (!win) return;

            // Compute frame/chrome delta between outer window and inner viewport
            var innerW = (typeof window !== 'undefined' && window.innerWidth)  ? window.innerWidth  : TARGET_WIDTH;
            var innerH = (typeof window !== 'undefined' && window.innerHeight) ? window.innerHeight : TARGET_HEIGHT;
            var outerW = win.width  || TARGET_WIDTH;
            var outerH = win.height || TARGET_HEIGHT;

            var chromeW = Math.max(0, outerW - innerW);
            var chromeH = Math.max(0, outerH - innerH);

            var goalOuterW = TARGET_WIDTH + chromeW;
            var goalOuterH = TARGET_HEIGHT + chromeH;

            if (typeof win.resizeTo === 'function') {
                win.resizeTo(goalOuterW, goalOuterH);
            }

            // Re-measure inner viewport after resizeTo and fine-tune if needed
            var afterInnerW = (typeof window !== 'undefined' && window.innerWidth)  ? window.innerWidth  : goalOuterW;
            var afterInnerH = (typeof window !== 'undefined' && window.innerHeight) ? window.innerHeight : goalOuterH;
            var diffW = TARGET_WIDTH - afterInnerW;
            var diffH = TARGET_HEIGHT - afterInnerH;

            if ((Math.abs(diffW) >= 1 || Math.abs(diffH) >= 1) && typeof win.resizeBy === 'function') {
                win.resizeBy(diffW, diffH);
            }

            var finalW = win.width  || goalOuterW;
            var finalH = win.height || goalOuterH;
            if (typeof screen !== 'undefined' && screen.availWidth && screen.availHeight && typeof win.moveTo === 'function') {
                var cx = Math.max(0, Math.floor((screen.availWidth - finalW) / 2));
                var cy = Math.max(0, Math.floor((screen.availHeight - finalH) / 2));
                win.moveTo(cx, cy);
            }
        } catch (e) {
            // Ignore NW.js errors
        }
    }

    function applyStartupFullscreen() {
        if (!START_FULLSCREEN || _fullscreenApplied) return;
        _fullscreenApplied = true;

        try {
            if (typeof Graphics !== 'undefined' && typeof Graphics._requestFullScreen === 'function') {
                Graphics._requestFullScreen();
                return;
            }
        } catch (e) {
            // Fallback to NW.js below
        }

        if (isNwjsDesktop() && typeof nw !== 'undefined' && nw.Window) {
            try {
                var win = nw.Window.get();
                if (win && typeof win.enterFullscreen === 'function') {
                    win.enterFullscreen();
                }
            } catch (e) {
                // Ignore fullscreen errors
            }
        }
    }

    // Hook initGraphics so RPG Maker initializes with TARGET_WIDTH x TARGET_HEIGHT
    var _SceneManager_initGraphics = SceneManager.initGraphics;
    SceneManager.initGraphics = function() {
        this._screenWidth  = TARGET_WIDTH;
        this._screenHeight = TARGET_HEIGHT;
        this._boxWidth     = TARGET_WIDTH;
        this._boxHeight    = TARGET_HEIGHT;
        _SceneManager_initGraphics.call(this);
        applyGameResolution();
    };

    // Hook initNwjs because MV resizes/configures the desktop window here
    var _SceneManager_initNwjs = SceneManager.initNwjs;
    SceneManager.initNwjs = function() {
        _SceneManager_initNwjs.call(this);
        applyGameResolution();
        resizeDesktopWindow();
    };

    // m16: NW.js window setup / fullscreen can finish after the
    // boot second pass. Re-apply renderer resolution on resize /
    // fullscreen change (debounced; does not resize the desktop
    // window, so no resize loop).
    var _resSyncTimer = null;
    function scheduleResolutionSync() {
        if (_resSyncTimer) clearTimeout(_resSyncTimer);
        _resSyncTimer = setTimeout(function() {
            _resSyncTimer = null;
            applyGameResolution();
        }, 50);
    }
    if (typeof window !== 'undefined' && window.addEventListener) {
        window.addEventListener('resize', scheduleResolutionSync);
        document.addEventListener('fullscreenchange', scheduleResolutionSync);
        document.addEventListener('webkitfullscreenchange', scheduleResolutionSync);
    }

    var _Scene_Boot_start = Scene_Boot.prototype.start;
    Scene_Boot.prototype.start = function() {
        applyGameResolution();
        resizeDesktopWindow();
        _Scene_Boot_start.call(this);
        applyStartupFullscreen();
        // Second pass on next tick in case NW.js or playtest launcher finishes window setup slightly late
        setTimeout(function() {
            applyGameResolution();
            resizeDesktopWindow();
        }, 50);
    };

    // ------------------------------------------------------------------------
    // Small Top-Right Grey Box (Drawn Only When Text Changes — No Flicker)
    // ------------------------------------------------------------------------
    var _resBoxSprite = null;
    var _resBoxBitmap = null;
    var _resBoxScene  = null;
    var _lastResText  = '';

    function getCurrentResolutionText() {
        var w = (typeof Graphics !== 'undefined' && Graphics.width)  ? Graphics.width  : TARGET_WIDTH;
        var h = (typeof Graphics !== 'undefined' && Graphics.height) ? Graphics.height : TARGET_HEIGHT;
        return w + ' x ' + h;
    }

    function renderResolutionBitmap(text) {
        var boxW = 96;
        var boxH = 24;
        if (!_resBoxBitmap) {
            _resBoxBitmap = new Bitmap(boxW, boxH);
        }
        var bmp = _resBoxBitmap;
        bmp.clear();
        bmp.fillRect(0, 0, bmp.width, bmp.height, 'rgb(76,94,120)');
        bmp.fontSize = 14;
        bmp.textColor = '#f4f4f4';
        bmp.drawText(text, 0, 0, bmp.width, bmp.height, 'center');
        bmp._setDirty();
        return bmp;
    }

    function syncResolutionBox(scene, forceRedraw) {
        if (!SHOW_RES_BOX) {
            if (_resBoxSprite && _resBoxSprite.parent) {
                _resBoxSprite.parent.removeChild(_resBoxSprite);
            }
            _resBoxSprite = null;
            _resBoxScene  = null;
            return;
        }

        if (!scene || typeof scene.addChild !== 'function') return;

        var currentText = getCurrentResolutionText();
        var textChanged = (currentText !== _lastResText);

        if (!_resBoxBitmap || textChanged || forceRedraw) {
            _lastResText = currentText;
            renderResolutionBitmap(currentText);
        }

        if (!_resBoxSprite || _resBoxScene !== scene) {
            if (_resBoxSprite && _resBoxSprite.parent) {
                _resBoxSprite.parent.removeChild(_resBoxSprite);
            }
            _resBoxSprite = new Sprite(_resBoxBitmap);
            _resBoxSprite.z = 9999;
            scene.addChild(_resBoxSprite);
            _resBoxScene = scene;
        } else if (_resBoxSprite.bitmap !== _resBoxBitmap) {
            _resBoxSprite.bitmap = _resBoxBitmap;
        }

        var margin = 8;
        _resBoxSprite.x = Math.max(0, Graphics.width - _resBoxBitmap.width - margin);
        _resBoxSprite.y = margin;
    }

    var _Scene_Base_create = Scene_Base.prototype.create;
    Scene_Base.prototype.create = function() {
        _Scene_Base_create.call(this);
        syncResolutionBox(this, true);
    };

    var _Scene_Base_update = Scene_Base.prototype.update;
    Scene_Base.prototype.update = function() {
        _Scene_Base_update.call(this);
        if (_resBoxSprite && this === SceneManager._scene) {
            // Box is added in Scene_Base.create, before subclass windows;
            // keep it topmost so windows do not cover it.
            if (_resBoxSprite.parent === this &&
                this.children[this.children.length - 1] !== _resBoxSprite) {
                this.addChild(_resBoxSprite);
            }
            var margin = 8;
            _resBoxSprite.x = Math.max(0, Graphics.width - _resBoxBitmap.width - margin);
            _resBoxSprite.y = margin;
        }
    };

})();