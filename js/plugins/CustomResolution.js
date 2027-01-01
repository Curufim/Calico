/*:
 * @plugindesc v1.1.0 Sets a custom game resolution, optional fullscreen on start, window resizing, and a non-flickering top-right resolution readout.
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
 *   Bounded correction passes run during boot only; later user resizes
 *   and fullscreen are never fought or re-sized by this plugin.
 * - Resize/fullscreen layout is delayed until the viewport settles:
 *   stock MV's immediate per-event relayout is coalesced into one
 *   layout after two identical viewport samples (inner size, device
 *   pixel ratio, fullscreen state) 50 ms apart, with a bounded
 *   1500 ms maximum wait. A settled viewport identical to the last
 *   applied one skips layout entirely (no canvas reset churn).
 * - After each settled layout the game canvas, video, and upper
 *   canvas CSS boxes are aligned to whole physical pixels (same
 *   centering formula CalicoPixelGrid uses, so the two compose
 *   idempotently; this also aligns stock/fit scaling modes).
 * - Map camera render alignment: the tilemap origin is rounded to
 *   whole render pixels after stock Spriteset_Map.updateTilemap
 *   derives it from the fractional display position. Logical camera
 *   state ($gameMap display position, BetterCamera) is never
 *   mutated; character screen positions already round in stock MV,
 *   so tile layer and characters now share one rounding convention
 *   instead of floor-vs-round phase bias. At 960x540 with the camera
 *   at rest the origin is already integral and nothing changes.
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

    // ----------------------------------------------------------------
    // m16 settled layout + integer viewport alignment.
    //
    // Stock MV relayouts on every window resize event
    // (Graphics._onWindowResize -> _updateAllElements), so a drag
    // resize or an NW.js fullscreen transition runs the full element
    // layout (canvas backing-store resets, renderer resize, CSS
    // writes) against intermediate viewport sizes, and the previous
    // fixed 50 ms debounce here could still fire mid-transition.
    // Instead: resize/fullscreen events only arm a poller; layout
    // runs once, after the viewport signature (inner size, device
    // pixel ratio, fullscreen state) is identical across two samples
    // SETTLE_POLL_MS apart. The wait is bounded by poll count, not
    // wall clock, so behavior is deterministic: after
    // SETTLE_MAX_POLLS polls layout applies to the latest size even
    // if it is still changing (continuous drag), and the next event
    // re-arms. While a settle is pending, non-forced
    // Graphics._updateAllElements calls (stock resize handler, F3
    // stretch toggle, Graphics.scale setter, refreshDisplay) are
    // deferred into the same single settled layout, which reads the
    // then-current stretch/scale state. Boot and settled applies
    // force through. All state is scalar; nothing allocates or runs
    // per frame (C1/C3/C4, S24).
    // ----------------------------------------------------------------
    var SETTLE_POLL_MS = 50;
    var SETTLE_MAX_POLLS = 30; // 30 * 50 ms = 1500 ms maximum delay

    var _layoutTimer = null;
    var _layoutPending = false;
    var _layoutForceDepth = 0;
    var _settlePolls = 0;
    var _settleStableSamples = 0;
    var _sampleWidth = -1;
    var _sampleHeight = -1;
    var _sampleRatio = -1;
    var _sampleFullscreen = false;
    var _appliedValid = false;
    var _appliedWidth = -1;
    var _appliedHeight = -1;
    var _appliedRatio = -1;
    var _appliedFullscreen = false;
    var _settledLayoutCount = 0;
    var _skippedLayoutCount = 0;

    function viewportRatio() {
        var ratio = (typeof window !== 'undefined' &&
            Number(window.devicePixelRatio)) || 1;
        return isFinite(ratio) && ratio > 0 ? ratio : 1;
    }

    function sampleViewport() {
        _sampleWidth = (typeof window !== 'undefined' &&
            window.innerWidth) || TARGET_WIDTH;
        _sampleHeight = (typeof window !== 'undefined' &&
            window.innerHeight) || TARGET_HEIGHT;
        _sampleRatio = viewportRatio();
        _sampleFullscreen = isFullscreenActive(getNwWindow());
    }

    function recordAppliedViewport() {
        sampleViewport();
        _appliedWidth = _sampleWidth;
        _appliedHeight = _sampleHeight;
        _appliedRatio = _sampleRatio;
        _appliedFullscreen = _sampleFullscreen;
        _appliedValid = true;
    }

    function setStyleIfChanged(element, property, value) {
        if (element.style[property] !== value) {
            element.style[property] = value;
        }
    }

    // Align one game element's CSS box to whole physical pixels:
    // size rounded to the physical grid, centered with the leftover
    // floored to the physical grid. Identical formula to
    // CalicoPixelGrid._centerElement, so when that plugin already
    // aligned the element every write here is a same-value no-op;
    // when scaling is stock/fit (or PixelGrid is absent) this is
    // what keeps the viewport on integer physical pixels (S11/S13).
    // Graphics._realScale is owned by CalicoPixelGrid/stock and is
    // only read here, never written.
    function alignElementToIntegerPixels(element, ratio, scale) {
        if (!element || !element.style ||
                !(element.width > 0) || !(element.height > 0)) return;
        var innerW = (typeof window !== 'undefined' &&
            window.innerWidth) || element.width * scale;
        var innerH = (typeof window !== 'undefined' &&
            window.innerHeight) || element.height * scale;
        var cssWidth = Math.round(element.width * scale * ratio) / ratio;
        var cssHeight = Math.round(element.height * scale * ratio) / ratio;
        var left = Math.floor((innerW - cssWidth) * ratio / 2) / ratio;
        var top = Math.floor((innerH - cssHeight) * ratio / 2) / ratio;
        setStyleIfChanged(element, 'margin', '0px');
        setStyleIfChanged(element, 'left', left + 'px');
        setStyleIfChanged(element, 'top', top + 'px');
        setStyleIfChanged(element, 'right', 'auto');
        setStyleIfChanged(element, 'bottom', 'auto');
        setStyleIfChanged(element, 'width', cssWidth + 'px');
        setStyleIfChanged(element, 'height', cssHeight + 'px');
    }

    function alignViewportToIntegerPixels() {
        if (typeof Graphics === 'undefined') return;
        var ratio = viewportRatio();
        var scale = Number(Graphics._realScale) || 1;
        if (!isFinite(scale) || scale <= 0) scale = 1;
        alignElementToIntegerPixels(Graphics._canvas, ratio, scale);
        alignElementToIntegerPixels(Graphics._video, ratio, scale);
        alignElementToIntegerPixels(Graphics._upperCanvas, ratio, scale);
    }

    // Sync the logical resolution and, when forced or when the
    // backing store no longer matches the target, run one layout.
    // Fields are written directly (not via the Graphics.width/height
    // setters) so a size change cannot trigger a second, mid-sync
    // _updateAllElements; _updateAllElements itself resizes the
    // renderer, so no separate renderer.resize is needed. Settled
    // calls with an unchanged viewport skip before reaching here.
    function applyGameResolution(forceLayout) {
        var changed = false;
        if (typeof SceneManager !== 'undefined') {
            if (SceneManager._screenWidth !== TARGET_WIDTH) {
                SceneManager._screenWidth = TARGET_WIDTH;
                changed = true;
            }
            if (SceneManager._screenHeight !== TARGET_HEIGHT) {
                SceneManager._screenHeight = TARGET_HEIGHT;
                changed = true;
            }
            if (SceneManager._boxWidth !== TARGET_WIDTH) {
                SceneManager._boxWidth = TARGET_WIDTH;
                changed = true;
            }
            if (SceneManager._boxHeight !== TARGET_HEIGHT) {
                SceneManager._boxHeight = TARGET_HEIGHT;
                changed = true;
            }
        }

        if (typeof Graphics !== 'undefined') {
            if (Graphics._width !== TARGET_WIDTH) {
                Graphics._width = TARGET_WIDTH;
                changed = true;
            }
            if (Graphics._height !== TARGET_HEIGHT) {
                Graphics._height = TARGET_HEIGHT;
                changed = true;
            }
            if (Graphics._boxWidth !== TARGET_WIDTH) {
                Graphics._boxWidth = TARGET_WIDTH;
                changed = true;
            }
            if (Graphics._boxHeight !== TARGET_HEIGHT) {
                Graphics._boxHeight = TARGET_HEIGHT;
                changed = true;
            }
            var canvas = Graphics._canvas;
            var backingMismatch = !!(canvas &&
                (canvas.width !== TARGET_WIDTH ||
                 canvas.height !== TARGET_HEIGHT));
            if ((forceLayout || changed || backingMismatch) &&
                    typeof Graphics._updateAllElements === 'function') {
                _layoutForceDepth++;
                try {
                    Graphics._updateAllElements();
                } finally {
                    _layoutForceDepth--;
                }
                alignViewportToIntegerPixels();
                recordAppliedViewport();
                _settledLayoutCount++;
            }
        }
    }

    function applySettledLayout() {
        _layoutPending = false;
        sampleViewport();
        // Settled early-exit (C3): viewport signature unchanged since
        // the last applied layout and the backing store already at
        // target (e.g. resize away and back, duplicate fullscreen
        // events) -> no canvas reset, no CSS writes.
        if (_appliedValid &&
                _sampleWidth === _appliedWidth &&
                _sampleHeight === _appliedHeight &&
                _sampleRatio === _appliedRatio &&
                _sampleFullscreen === _appliedFullscreen &&
                typeof Graphics !== 'undefined' &&
                Graphics._width === TARGET_WIDTH &&
                Graphics._height === TARGET_HEIGHT &&
                (!Graphics._canvas ||
                 (Graphics._canvas.width === TARGET_WIDTH &&
                  Graphics._canvas.height === TARGET_HEIGHT))) {
            _skippedLayoutCount++;
            return;
        }
        applyGameResolution(true);
    }

    function pollSettledLayout() {
        _layoutTimer = null;
        _settlePolls++;
        var prevWidth = _sampleWidth;
        var prevHeight = _sampleHeight;
        var prevRatio = _sampleRatio;
        var prevFullscreen = _sampleFullscreen;
        sampleViewport();
        if (_sampleWidth === prevWidth &&
                _sampleHeight === prevHeight &&
                _sampleRatio === prevRatio &&
                _sampleFullscreen === prevFullscreen) {
            _settleStableSamples++;
        } else {
            _settleStableSamples = 0;
        }
        // Two identical consecutive samples = settled. Poll cap =
        // bounded delay during a continuous drag/transition.
        if (_settleStableSamples >= 1 ||
                _settlePolls >= SETTLE_MAX_POLLS) {
            applySettledLayout();
            return;
        }
        _layoutTimer = setTimeout(pollSettledLayout, SETTLE_POLL_MS);
    }

    function scheduleSettledLayout() {
        _layoutPending = true;
        if (_layoutTimer) return;
        _settlePolls = 0;
        _settleStableSamples = 0;
        _sampleWidth = -1;
        _sampleHeight = -1;
        _sampleRatio = -1;
        _sampleFullscreen = false;
        _layoutTimer = setTimeout(pollSettledLayout, SETTLE_POLL_MS);
    }

    // Replace the stock resize handler before Graphics.initialize
    // binds it (plugins load before SceneManager.run), and defer
    // any other non-forced layout while a settle is pending. The
    // second wrap also covers a stock handler bound before this
    // plugin loaded: its _updateAllElements call lands here.
    if (typeof Graphics !== 'undefined') {
        if (typeof Graphics._onWindowResize === 'function') {
            Graphics._onWindowResize = function() {
                scheduleSettledLayout();
            };
        }
        if (typeof Graphics._updateAllElements === 'function') {
            var _Graphics_updateAllElements = Graphics._updateAllElements;
            Graphics._updateAllElements = function() {
                if (_layoutPending && _layoutForceDepth === 0) {
                    scheduleSettledLayout();
                    return;
                }
                return _Graphics_updateAllElements.call(this);
            };
        }
    }

    // m16 camera integer alignment, render-only: stock
    // Spriteset_Map.updateTilemap sets tilemap.origin from the
    // fractional display position; Tilemap.updateTransform then
    // floors it for tile painting while character screen positions
    // round, a half-pixel phase bias that makes the tile layer and
    // characters jitter relative to each other during camera motion
    // (S13). Rounding the origin here puts both on one convention.
    // Logical display position and BetterCamera state are untouched
    // (C8: camera remains the single authority; this is presentation
    // only, like CalicoPixelGrid render snapping). Parallax already
    // rounds via TilingSprite tilePosition; weather particles stay
    // sub-pixel by design. Zoomed tilemap scale remains fractional
    // on screen, as with PixelGrid's fractional-scale exemption.
    // Per frame this is two scalar rounds and same-value-guarded
    // writes; an already-integral origin (camera at rest at
    // 960x540) writes nothing.
    if (typeof Spriteset_Map !== 'undefined' &&
            Spriteset_Map.prototype &&
            typeof Spriteset_Map.prototype.updateTilemap === 'function') {
        var _Spriteset_Map_updateTilemap =
            Spriteset_Map.prototype.updateTilemap;
        Spriteset_Map.prototype.updateTilemap = function() {
            _Spriteset_Map_updateTilemap.call(this);
            var tilemap = this._tilemap;
            if (tilemap && tilemap.origin) {
                var originX = Math.round(tilemap.origin.x);
                var originY = Math.round(tilemap.origin.y);
                if (tilemap.origin.x !== originX) {
                    tilemap.origin.x = originX;
                }
                if (tilemap.origin.y !== originY) {
                    tilemap.origin.y = originY;
                }
            }
        };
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
        applyGameResolution(true);
    };

    // Hook initNwjs because MV resizes/configures the desktop window here
    var _SceneManager_initNwjs = SceneManager.initNwjs;
    SceneManager.initNwjs = function() {
        _SceneManager_initNwjs.call(this);
        applyGameResolution(true);
        resizeDesktopWindow();
    };

    // m16: resize/fullscreen only arm the settle poller; layout is
    // delayed until the viewport signature is stable (see settled
    // layout block above). This never resizes the desktop window,
    // so it cannot create a resize loop. NW.js fullscreen may not
    // fire a DOM fullscreenchange; the accompanying resize arms the
    // same poller.
    if (typeof window !== 'undefined' && window.addEventListener) {
        window.addEventListener('resize', scheduleSettledLayout);
    }
    if (typeof document !== 'undefined' && document.addEventListener) {
        document.addEventListener('fullscreenchange',
            scheduleSettledLayout);
        document.addEventListener('webkitfullscreenchange',
            scheduleSettledLayout);
        document.addEventListener('mozfullscreenchange',
            scheduleSettledLayout);
        document.addEventListener('MSFullscreenChange',
            scheduleSettledLayout);
    }

    var _Scene_Boot_start = Scene_Boot.prototype.start;
    Scene_Boot.prototype.start = function() {
        applyGameResolution(true);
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
            var boxX = Math.max(0,
                Graphics.width - _resBoxBitmap.width - margin);
            if (_resBoxSprite.x !== boxX) _resBoxSprite.x = boxX;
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
                    correctionAttempts: _windowCorrectionAttempts,
                    layoutPending: _layoutPending,
                    appliedInnerWidth: _appliedValid ?
                        _appliedWidth : null,
                    appliedInnerHeight: _appliedValid ?
                        _appliedHeight : null,
                    appliedDevicePixelRatio: _appliedValid ?
                        _appliedRatio : null,
                    appliedFullscreen: _appliedValid ?
                        _appliedFullscreen : null,
                    settledLayoutCount: _settledLayoutCount,
                    skippedLayoutCount: _skippedLayoutCount
                };
            }
        };
    }

})();