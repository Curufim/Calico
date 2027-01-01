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
 *   ScreenWidth x ScreenHeight (default 960x540) on startup. The desktop
 *   window is sized so its inner viewport (window.innerWidth/innerHeight)
 *   equals the custom resolution; OS window chrome is added on top. The
 *   NW.js window is obtained via require('nw.gui') (the route stock MV
 *   itself uses; the bare `nw` global is not present in MV's NW.js).
 *   Bounded correction passes run during boot only; later user resizes,
 *   fullscreen, and CalicoPixelGrid display scaling are left alone.
 * - Optionally enters fullscreen on startup via "Start Fullscreen".
 * - Displays a static, non-flickering grey box in the top-right corner with
 *   only the current resolution ("960 x 540").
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
    var _nwWindow = null;
    var _windowCorrectionTimer = null;
    var _windowCorrectionAttempts = 0;

    function isNwjsDesktop() {
        return typeof Utils !== 'undefined' && typeof Utils.isNwjs === 'function' && Utils.isNwjs();
    }

    // MV's bundled NW.js does not expose the bare `nw` global; stock MV
    // reaches the window through require('nw.gui') (SceneManager.initNwjs,
    // Graphics error printer, SceneManager.showDevTools). The previous
    // `typeof nw === 'undefined'` guard therefore made every desktop
    // resize a silent no-op and the playtest window stayed at the MV
    // default 816x624. Resolve require('nw.gui') first, `nw` as fallback
    // for newer NW.js runtimes.
    function getNwWindow() {
        if (_nwWindow) return _nwWindow;
        if (!isNwjsDesktop()) return null;
        try {
            if (typeof require === 'function') {
                var gui = require('nw.gui');
                if (gui && gui.Window && typeof gui.Window.get === 'function') {
                    _nwWindow = gui.Window.get();
                }
            }
        } catch (e) {
            _nwWindow = null;
        }
        if (!_nwWindow) {
            try {
                if (typeof nw !== 'undefined' && nw.Window &&
                        typeof nw.Window.get === 'function') {
                    _nwWindow = nw.Window.get();
                }
            } catch (e2) {
                _nwWindow = null;
            }
        }
        return _nwWindow;
    }

    function isFullscreenActive(win) {
        if (typeof document !== 'undefined' &&
                (document.fullscreenElement ||
                 document.webkitFullscreenElement ||
                 document.mozFullScreenElement ||
                 document.msFullscreenElement)) {
            return true;
        }
        return !!(win && win.isFullscreen === true);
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

    // Size the NW.js window so the inner viewport equals the custom
    // resolution. resizeTo() takes outer (frame-included) dimensions, so
    // the current chrome delta (outer - inner) is added to the target.
    // DOM outerWidth/outerHeight are used for the delta: they are always
    // present, unlike win.width/win.height across NW.js versions.
    // NW.js window resizes are asynchronous: window.innerWidth does NOT
    // reflect resizeTo() synchronously, so no same-tick re-measure /
    // resizeBy correction is done here (that overshot by the full
    // default-to-target delta). scheduleWindowSizeCorrection() verifies
    // and corrects on later ticks instead.
    function resizeDesktopWindow() {
        var win = getNwWindow();
        if (!win || typeof window === 'undefined') return;
        if (isFullscreenActive(win)) return;

        try {
            var innerW = window.innerWidth  || TARGET_WIDTH;
            var innerH = window.innerHeight || TARGET_HEIGHT;
            if (innerW === TARGET_WIDTH && innerH === TARGET_HEIGHT) return;

            var outerW = window.outerWidth  || win.width  || innerW;
            var outerH = window.outerHeight || win.height || innerH;
            var chromeW = Math.max(0, outerW - innerW);
            var chromeH = Math.max(0, outerH - innerH);
            var goalOuterW = TARGET_WIDTH + chromeW;
            var goalOuterH = TARGET_HEIGHT + chromeH;

            if (typeof win.resizeTo === 'function') {
                win.resizeTo(goalOuterW, goalOuterH);
            } else if (typeof win.resizeBy === 'function') {
                win.resizeBy(TARGET_WIDTH - innerW, TARGET_HEIGHT - innerH);
            } else {
                return;
            }

            if (typeof screen !== 'undefined' && screen.availWidth &&
                    screen.availHeight && typeof win.moveTo === 'function') {
                var availLeft = screen.availLeft || 0;
                var availTop  = screen.availTop  || 0;
                var cx = availLeft + Math.max(0,
                    Math.floor((screen.availWidth - goalOuterW) / 2));
                var cy = availTop + Math.max(0,
                    Math.floor((screen.availHeight - goalOuterH) / 2));
                win.moveTo(cx, cy);
            }
        } catch (e) {
            // Ignore NW.js errors; correction passes retry during boot.
        }
    }

    // One async verification pass: if the settled inner viewport still
    // differs from the target (late chrome, launcher re-size, rounding),
    // nudge by the exact remaining delta. Returns true when settled.
    function correctDesktopWindowSize() {
        var win = getNwWindow();
        if (!win || typeof window === 'undefined') return true;
        if (isFullscreenActive(win)) return true;
        try {
            var diffW = TARGET_WIDTH - (window.innerWidth || TARGET_WIDTH);
            var diffH = TARGET_HEIGHT - (window.innerHeight || TARGET_HEIGHT);
            if (diffW === 0 && diffH === 0) return true;
            if (typeof win.resizeBy === 'function') {
                win.resizeBy(diffW, diffH);
            } else if (typeof win.resizeTo === 'function') {
                win.resizeTo((window.outerWidth || TARGET_WIDTH) + diffW,
                             (window.outerHeight || TARGET_HEIGHT) + diffH);
            } else {
                return true;
            }
        } catch (e) {
            return true;
        }
        return false;
    }

    // Bounded boot-only correction: at most 3 passes (50/200/500 ms
    // after Scene_Boot starts), then never again. This converges even if
    // an early pass measures a not-yet-settled resize, and it cannot
    // fight later user resizes, F4 fullscreen, or CalicoPixelGrid,
    // which owns display scaling inside whatever viewport it is given
    // (integer scale >= 1, fractional fit below native).
    function scheduleWindowSizeCorrection() {
        if (_windowCorrectionTimer || _windowCorrectionAttempts >= 3) return;
        if (!isNwjsDesktop()) return;
        var delays = [50, 150, 300];
        _windowCorrectionTimer = setTimeout(function() {
            _windowCorrectionTimer = null;
            _windowCorrectionAttempts++;
            if (!correctDesktopWindowSize()) {
                scheduleWindowSizeCorrection();
            }
        }, delays[_windowCorrectionAttempts]);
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

        var win = getNwWindow();
        if (win) {
            try {
                if (typeof win.enterFullscreen === 'function') {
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
    }
    if (typeof document !== 'undefined' && document.addEventListener) {
        document.addEventListener('fullscreenchange', scheduleResolutionSync);
        document.addEventListener('webkitfullscreenchange', scheduleResolutionSync);
    }

    var _Scene_Boot_start = Scene_Boot.prototype.start;
    Scene_Boot.prototype.start = function() {
        applyGameResolution();
        resizeDesktopWindow();
        _Scene_Boot_start.call(this);
        applyStartupFullscreen();
        // Async verification/correction in case NW.js or the playtest
        // launcher finishes window setup slightly late. Skipped while
        // fullscreen (including StartFullscreen), so it never fights
        // F4/fullscreen or CalicoPixelGrid scaling.
        scheduleWindowSizeCorrection();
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
        // P5/S14: PALETTE.slate background + PALETTE.ink outline.
        bmp.fillRect(0, 0, bmp.width, bmp.height, '#566c86');
        bmp.fontSize = 14;
        bmp.textColor = '#f4f4f4';
        bmp.outlineColor = 'rgba(38,43,68,0.92)';
        bmp.outlineWidth = 2;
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
                this.children && this.children.length > 0 &&
                this.children[this.children.length - 1] !== _resBoxSprite) {
                this.addChild(_resBoxSprite);
            }
            var margin = 8;
            var rx = Math.max(0, Graphics.width - _resBoxBitmap.width - margin);
            if (_resBoxSprite.x !== rx) _resBoxSprite.x = rx;
            if (_resBoxSprite.y !== margin) _resBoxSprite.y = margin;
        }
    };

    // Diagnostic / manual re-apply surface for native verification
    // (playtest console: CustomResolution.state()).
    if (typeof window !== 'undefined') {
        window.CustomResolution = {
            targetWidth: TARGET_WIDTH,
            targetHeight: TARGET_HEIGHT,
            resizeWindow: function() {
                _windowCorrectionAttempts = 0;
                resizeDesktopWindow();
                scheduleWindowSizeCorrection();
            },
            state: function() {
                var win = getNwWindow();
                return {
                    targetWidth: TARGET_WIDTH,
                    targetHeight: TARGET_HEIGHT,
                    innerWidth: window.innerWidth,
                    innerHeight: window.innerHeight,
                    outerWidth: window.outerWidth,
                    outerHeight: window.outerHeight,
                    devicePixelRatio: window.devicePixelRatio || 1,
                    nwjs: isNwjsDesktop(),
                    nwWindowResolved: !!win,
                    fullscreen: isFullscreenActive(win),
                    correctionAttempts: _windowCorrectionAttempts
                };
            }
        };
    }

})();