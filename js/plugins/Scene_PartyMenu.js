/*:
 * @plugindesc v1.3.1 Phase 2 Scene_PartyMenu: Dedicated sprite-driven party scene with 9-slice windows, tiled 3-slice buttons, breathing arrow.png tabs, 2px chasing snake focus, top-right coin HUD, and full mouse support.
 * @author
 *
 * @param Image Directory
 * @desc Folder path for party/battle UI sprites (with trailing slash).
 * @default img/battle/
 *
 * @param Left Arrow Key
 * @desc Keyboard key code for cycling to previous party member tab (default 81 = Q).
 * @default 81
 *
 * @param Right Arrow Key
 * @desc Keyboard key code for cycling to next party member tab (default 69 = E).
 * @default 69
 *
 * @help
 * Scene_PartyMenu.js (Phase 2)
 * ============================
 * Load AFTER RelicGridCore.js (and BattleSubMenu.js if using its style).
 *
 * SPRITES (in img/battle/ by default, with automatic fallbacks if missing):
 *   status_window.png - 96x96 px (32x32 corners)
 *   grid_window.png   - 96x96 px (32x32 corners)
 *   item_window.png   - 96x96 px (32x32 corners)
 *   button.png        - 42x22 px (12px left, 17px repeated middle, 12px right)
 *   arrow.png         - 22x16 px (left-pointing; mirrored for right arrow)
 *   coin.png          - gold currency icon shown at top-right beside gold amount
 *   party_menu_paper_bg.png - 960x540 light beige pixel-art paper texture
 *                             with gold border details; gradient fallback
 *                             remains if the image is absent
 *
 * OPENING THE SCENE (from Event Script or JS):
 *   Scene_PartyMenu.open();
 *
 * CONTROLS:
 *   Q / E or Left/Right Edge Arrows (or click) : Cycle party member tabs
 *   Up / Down / Left / Right or Mouse Hover   : Move selection between windows, buttons & arrows
 *   Enter / Left-Click                        : Activate/focus selected window, button, or arrow
 *   Esc / Cancel or Right-Click               : Return from sub-panel to main page, or exit to Map
 */
(function() {
    'use strict';

    var PLUGIN_NAME = 'Scene_PartyMenu';
    var params = PluginManager.parameters(PLUGIN_NAME);

    var IMG_DIR       = String(params['Image Directory'] || 'img/battle/');
    var KEY_LEFT_TAB  = Number(params['Left Arrow Key'] != null ? params['Left Arrow Key'] : 81); // Q
    var KEY_RIGHT_TAB = Number(params['Right Arrow Key'] != null ? params['Right Arrow Key'] : 69); // E

    // ================================================================
    // Layout, Slice, Snake & Animation Constants
    // ================================================================
    var SCREEN_W = Graphics.width || 960;
    var SCREEN_H = Graphics.height || 540;

    var NINE_SLICE_SIZE  = 96;
    var NINE_CORNER_SIZE = 32;

    // 3-way slice button: 12px left / 17px repeated middle / 12px right (42x22 source)
    var BTN_SRC_W       = 42;
    var BTN_SRC_H       = 22;
    var BTN_LEFT_W      = 12;
    var BTN_MID_W       = 17;
    var BTN_RIGHT_W     = 12;
    var BTN_RENDER_H    = 30;
    var BTN_MIN_INNER   = 51; // Multiple of 17px (3 * 17 = 51) for clean middle tiling
    var BTN_PAD_X       = 14;
    var BTN_GAP_X       = 10;
    var BTN_FONT_SIZE   = 15;
    var BTN_TEXT_OFFSET_Y = 0;

    // Tab arrow: single 22x16 px left-pointing sprite, flipped for right
    var ARROW_SRC_W     = 22;
    var ARROW_SRC_H     = 16;
    var ARROW_SCALE     = 1.5;
    var ARROW_HIT_PAD   = 8;
    var ARROW_BREATHE_SPD   = 0.08;
    var ARROW_BREATHE_SCALE = 0.07;
    var ARROW_BREATHE_ALPHA = 28;

    // Item preview grid constants (1px gaps, top-left count, no header text)
    var ITEM_PREVIEW_ICON_SIZE = 32;
    var ITEM_PREVIEW_GAP       = 1;
    var ITEM_PREVIEW_PAD_X     = 10;
    var ITEM_PREVIEW_PAD_Y     = 8;

    // Top-right gold + coin HUD constants
    var GOLD_HUD_RIGHT_MARGIN = 22;
    var GOLD_HUD_TOP_MARGIN   = 12;
    var GOLD_HUD_COIN_GAP     = 6;

    // Panel sizing & tighter spacing (slightly taller/wider panels, compact gaps)
    var PANEL_GAP_X     = 10;
    var SECTION_GAP_Y   = 8;
    var BOTTOM_MARGIN_Y = 12;

    var STATUS_W        = 342;
    var STATUS_H        = 236;
    var GRID_W          = 492;
    var GRID_H          = 236;
    var ITEM_W          = STATUS_W + PANEL_GAP_X + GRID_W;
    var ITEM_H          = 150;
    var BOTTOM_BUTTON_LIFT_Y = 8;
    var BOTTOM_Y        = SCREEN_H - BOTTOM_MARGIN_Y - BTN_RENDER_H - BOTTOM_BUTTON_LIFT_Y;
    var TOP_Y           = Math.max(8, Math.floor(((BOTTOM_Y + BOTTOM_BUTTON_LIFT_Y) - (STATUS_H + SECTION_GAP_Y + ITEM_H)) * 0.5));

    // Doctrine timing scale (S19, 60 FPS): fast 100ms, standard 200ms,
    // emphasis 400ms. Open entrance: 200ms per group, 50ms stagger (S2),
    // five groups, 400ms total. Tooltip delay remains a deliberate hover
    // dwell, not an animation duration.
    var TIME_FAST_FRAMES     = 6;
    var TIME_STANDARD_FRAMES = 12;
    var STAGGER_FRAMES       = 3;
    var OPEN_TOTAL_FRAMES    = TIME_STANDARD_FRAMES + STAGGER_FRAMES * 4;
    var PAGE_TRANS_SPEED  = 1 / OPEN_TOTAL_FRAMES;
    var OPEN_SLIDE_Y      = 14;
    var TAB_SLIDE_X       = 14;
    var POPOUT_SPEED      = 1 / TIME_STANDARD_FRAMES;
    var POPOUT_OFFSET_Y   = 36;
    var COLOR_LERP_SPD    = 0.26;
    var DIMMED_PANEL_OPAC = 148;
    var HOVER_LIFT_Y      = 2;
    var HOVER_TONE        = 13; // +5% brightness (S7)
    var PRESS_DEPTH_Y     = 3;

    var BTN_VIBRATE_FRAMES = TIME_FAST_FRAMES;
    var BTN_VIBRATE_AMP_X  = 2.2;
    var BTN_VIBRATE_AMP_Y  = 1.4;
    var WIGGLE_DURATION    = TIME_STANDARD_FRAMES;
    var WIGGLE_AMPLITUDE_X = 6;
    var WIGGLE_FREQ        = 1.25;

    var TOOLTIP_HOVER_MS     = 1000;
    var TOOLTIP_HOVER_FRAMES = 60;
    var TOOLTIP_FONT_SIZE    = 14;

    // Two chasing snakes selection highlight (2px thick, clean transparent track)
    var SNAKE_THICKNESS   = 2;
    var SNAKE_LENGTH      = 100;
    var SNAKE_SPEED       = 2.4;
    var SNAKE_PAD         = 0;
    var SNAKE_HEAD_RGB    = { r: 255, g: 216, b: 59 };
    var SNAKE_ACCENT_RGB  = { r: 120, g: 195, b: 255 };
    var SNAKE_TAIL_DESAT  = 0.55;
    var SNAKE_TAIL_DARKEN = 0.78;
    var SNAKE_MIN_ALPHA   = 0.14;
    var SNAKE_MAX_ALPHA   = 1.00;

    var FOCUS_TARGETS = [
        'status',
        'grid',
        'item',
        'btn_skills',
        'btn_formation',
        'btn_save',
        'btn_exit',
        'arrow_left',
        'arrow_right'
    ];

    // ================================================================
    // Bitmap Cache & Procedural Fallbacks
    // ================================================================
    var _bmpCache = {};
    var _fallbackCache = {};

    // Dogica is monospace: every glyph advances exactly 1em, so text
    // width is deterministic and must not depend on canvas font metrics
    // (font-load timing / fallback metrics mismatch variable containers).
    function dogicaTextWidth(text, fontSize) {
        var s = String(text == null ? '' : text);
        var icons = s.match(/\\I\[[^\]]*\]/gi);
        var iconCount = icons ? icons.length : 0;
        s = s.replace(/\\[A-Za-z](\[[^\]]*\])?/g, '');
        s = s.replace(/[\u0300-\u036f]/g, '');
        var count = 0;
        for (var i = 0; i < s.length; i++) {
            var code = s.charCodeAt(i);
            if (code >= 0xD800 && code <= 0xDBFF) i++;
            count++;
        }
        return count * fontSize + iconCount * 32;
    }

    function nowMs() {
        if (typeof performance !== 'undefined' && performance.now) {
            return performance.now();
        }
        return Date.now();
    }

    function clamp01(value) {
        return Math.max(0, Math.min(1, value));
    }

    // Shared easing family (S1, S20): ease-out cubic for entrances,
    // pop-outs, banner and tab travel.
    function easeOutCubic(value) {
        var t = clamp01(value);
        return 1 - Math.pow(1 - t, 3);
    }

    function loadUiBitmap(name) {
        if (_bmpCache[name]) return _bmpCache[name];
        var bmp = ImageManager.loadBitmap(IMG_DIR, name, 0, true);
        _bmpCache[name] = bmp;
        return bmp;
    }

    function getFallbackNineSlice(kind) {
        var key = 'ns_' + kind;
        if (_fallbackCache[key]) return _fallbackCache[key];
        var bmp = new Bitmap(NINE_SLICE_SIZE, NINE_SLICE_SIZE);
        var ctx = bmp._context;
        ctx.save();
        if (kind === 'status') {
            ctx.fillStyle = 'rgba(18, 24, 38, 0.92)';
            ctx.strokeStyle = 'rgba(120, 165, 235, 0.75)';
        } else if (kind === 'grid') {
            ctx.fillStyle = 'rgba(14, 24, 34, 0.92)';
            ctx.strokeStyle = 'rgba(92, 214, 152, 0.75)';
        } else {
            ctx.fillStyle = 'rgba(15, 19, 30, 0.92)';
            ctx.strokeStyle = 'rgba(180, 195, 220, 0.65)';
        }
        ctx.lineWidth = 3;
        ctx.strokeRect(1.5, 1.5, NINE_SLICE_SIZE - 3, NINE_SLICE_SIZE - 3);
        ctx.restore();
        bmp._setDirty();
        _fallbackCache[key] = bmp;
        return bmp;
    }

    function getFallbackButtonSheet() {
        if (_fallbackCache.btnSheet) return _fallbackCache.btnSheet;
        var bmp = new Bitmap(BTN_SRC_W, BTN_SRC_H);
        var ctx = bmp._context;
        ctx.save();
        ctx.fillStyle = 'rgba(28, 36, 54, 0.95)';
        ctx.fillRect(0, 0, BTN_SRC_W, BTN_SRC_H);
        ctx.strokeStyle = 'rgba(220, 230, 250, 0.8)';
        ctx.lineWidth = 2;
        ctx.strokeRect(1, 1, BTN_SRC_W - 2, BTN_SRC_H - 2);
        ctx.restore();
        bmp._setDirty();
        _fallbackCache.btnSheet = bmp;
        return bmp;
    }

    function getFallbackArrowSheet() {
        if (_fallbackCache.arrowSheet) return _fallbackCache.arrowSheet;
        var bmp = new Bitmap(ARROW_SRC_W, ARROW_SRC_H);
        var ctx = bmp._context;
        ctx.save();
        ctx.fillStyle = '#ffd83b';
        ctx.beginPath();
        ctx.moveTo(18, 2);
        ctx.lineTo(3, 8);
        ctx.lineTo(18, 14);
        ctx.lineTo(14, 8);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        bmp._setDirty();
        _fallbackCache.arrowSheet = bmp;
        return bmp;
    }

    function getFallbackCoinBitmap() {
        if (_fallbackCache.coin) return _fallbackCache.coin;
        var size = 18;
        var bmp = new Bitmap(size, size);
        var ctx = bmp._context;
        ctx.save();
        ctx.beginPath();
        ctx.arc(size / 2, size / 2, size / 2 - 2, 0, Math.PI * 2);
        ctx.fillStyle = '#ffd83b';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#b88214';
        ctx.stroke();
        ctx.restore();
        bmp._setDirty();
        _fallbackCache.coin = bmp;
        return bmp;
    }

    function desaturateRgb(rgb, amount, darkenFactor) {
        var sat = Math.max(0, Math.min(1, amount || 0));
        var shade = darkenFactor != null ? darkenFactor : 1;
        var lum = 0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b;
        return {
            r: Math.max(0, Math.min(255, (rgb.r * (1 - sat) + lum * sat) * shade)),
            g: Math.max(0, Math.min(255, (rgb.g * (1 - sat) + lum * sat) * shade)),
            b: Math.max(0, Math.min(255, (rgb.b * (1 - sat) + lum * sat) * shade))
        };
    }

    // ================================================================
    // Sprite_PartyNineSlice – 96x96 (32x32 corners) 9-slice panel
    // ================================================================
    function Sprite_PartyNineSlice() { this.initialize.apply(this, arguments); }
    Sprite_PartyNineSlice.prototype = Object.create(Sprite.prototype);
    Sprite_PartyNineSlice.prototype.constructor = Sprite_PartyNineSlice;

    Sprite_PartyNineSlice.prototype.initialize = function(sheetName, fallbackKind) {
        Sprite.prototype.initialize.call(this);
        this._sheetName = sheetName;
        this._fallbackKind = fallbackKind || 'item';
        this._srcBmp = loadUiBitmap(sheetName);
        this._winW = 128;
        this._winH = 96;
        this._parts = [];
        for (var i = 0; i < 9; i++) {
            var sp = new Sprite();
            this._parts.push(sp);
            this.addChild(sp);
        }
        this._dirty = true;
    };

    Sprite_PartyNineSlice.prototype.setSize = function(w, h) {
        var nw = Math.max(NINE_CORNER_SIZE * 2, Math.round(w));
        var nh = Math.max(NINE_CORNER_SIZE * 2, Math.round(h));
        if (nw !== this._winW || nh !== this._winH) {
            this._winW = nw;
            this._winH = nh;
            this._dirty = true;
        }
    };

    Sprite_PartyNineSlice.prototype._activeBitmap = function() {
        if (this._srcBmp && this._srcBmp.isReady() &&
            this._srcBmp.width >= NINE_SLICE_SIZE && this._srcBmp.height >= NINE_SLICE_SIZE) {
            return this._srcBmp;
        }
        return getFallbackNineSlice(this._fallbackKind);
    };

    Sprite_PartyNineSlice.prototype._syncSlices = function() {
        var bmp = this._activeBitmap();
        if (!bmp || !bmp.isReady()) return;

        var c = NINE_CORNER_SIZE;
        var midSrc = NINE_SLICE_SIZE - c * 2;
        var innerW = Math.max(0, this._winW - c * 2);
        var innerH = Math.max(0, this._winH - c * 2);
        var sxScale = innerW / midSrc;
        var syScale = innerH / midSrc;

        var defs = [
            { sx: 0,     sy: 0,     x: 0,          y: 0,          scX: 1,       scY: 1 },
            { sx: c,     sy: 0,     x: c,          y: 0,          scX: sxScale, scY: 1 },
            { sx: c * 2, sy: 0,     x: c + innerW, y: 0,          scX: 1,       scY: 1 },
            { sx: 0,     sy: c,     x: 0,          y: c,          scX: 1,       scY: syScale },
            { sx: c,     sy: c,     x: c,          y: c,          scX: sxScale, scY: syScale },
            { sx: c * 2, sy: c,     x: c + innerW, y: c,          scX: 1,       scY: syScale },
            { sx: 0,     sy: c * 2, x: 0,          y: c + innerH, scX: 1,       scY: 1 },
            { sx: c,     sy: c * 2, x: c,          y: c + innerH, scX: sxScale, scY: 1 },
            { sx: c * 2, sy: c * 2, x: c + innerW, y: c + innerH, scX: 1,       scY: 1 }
        ];

        for (var i = 0; i < 9; i++) {
            var sp = this._parts[i];
            var d = defs[i];
            sp.bitmap = bmp;
            sp.setFrame(d.sx, d.sy, c, c);
            sp.x = d.x;
            sp.y = d.y;
            sp.scale.x = d.scX;
            sp.scale.y = d.scY;
            sp.visible = (d.scX > 0 && d.scY > 0);
        }
        this._dirty = false;
    };

    Sprite_PartyNineSlice.prototype.update = function() {
        Sprite.prototype.update.call(this);
        var bmp = this._activeBitmap();
        if (bmp !== this._lastBmp) {
            this._lastBmp = bmp;
            this._dirty = true;
        }
        if (this._dirty) {
            this._syncSlices();
        }
    };

    // ================================================================
    // Sprite_ThreeSliceButton – 42x22 (12 left / 17 repeated mid / 12 right)
    // with base coordinates, press vibration & invalid wiggle
    // ================================================================
    function Sprite_ThreeSliceButton() { this.initialize.apply(this, arguments); }
    Sprite_ThreeSliceButton.prototype = Object.create(Sprite.prototype);
    Sprite_ThreeSliceButton.prototype.constructor = Sprite_ThreeSliceButton;

    Sprite_ThreeSliceButton.prototype.initialize = function(label, keyName) {
        Sprite.prototype.initialize.call(this);
        this._label = String(label || '');
        this._keyName = keyName || '';
        this._sheetBmp = loadUiBitmap('button');
        this._btnW = BTN_SRC_W;
        this._btnH = BTN_RENDER_H;
        this._repeats = Math.max(1, Math.round(BTN_MIN_INNER / BTN_MID_W));
        this._focused = false;
        this._enabled = true;
        this._anchorX = 0;
        this._anchorY = 0;
        this._vibrateFrames = 0;
        this._wiggleFrames = 0;
        this._pressFrames = 0;
        this._pressDepthY = 0;
        this._focusLift = 0;

        this._leftSpr = new Sprite();
        this._midContainer = new Sprite();
        this._midSprites = [];
        this._rightSpr = new Sprite();
        this.addChild(this._leftSpr);
        this.addChild(this._midContainer);
        this.addChild(this._rightSpr);

        this._labelBmp = new Bitmap(200, BTN_RENDER_H);
        this._labelSpr = new Sprite(this._labelBmp);
        this.addChild(this._labelSpr);

        this._dirty = true;
        this._redrawLabel();
    };

    Sprite_ThreeSliceButton.prototype.setBasePos = function(x, y) {
        this._anchorX = Math.round(x);
        this._anchorY = Math.round(y);
        if (this._vibrateFrames <= 0 && this._wiggleFrames <= 0 && this._pressFrames <= 0) {
            this.x = this._anchorX;
            this.y = this._anchorY - Math.round(this._focusLift);
        }
    };

    Sprite_ThreeSliceButton.prototype.triggerPressVibration = function() {
        // S6 press depth: depress over the fast timing tier, spring back.
        this._pressFrames = TIME_FAST_FRAMES;
        this._vibrateFrames = 0;
    };

    Sprite_ThreeSliceButton.prototype._doctrineOffsetY = function() {
        return -Math.round(this._focusLift) + Math.round(this._pressDepthY);
    };

    Sprite_ThreeSliceButton.prototype.triggerWiggle = function() {
        this._wiggleFrames = WIGGLE_DURATION;
    };

    Sprite_ThreeSliceButton.prototype.computeRequiredRepeats = function() {
        var textW = dogicaTextWidth(this._label, BTN_FONT_SIZE);
        var scaleY = this._btnH / BTN_SRC_H;
        var midUnitW = BTN_MID_W * scaleY;
        var neededInnerW = Math.max(BTN_MIN_INNER, textW + BTN_PAD_X * 2);
        return Math.max(1, Math.ceil(neededInnerW / midUnitW));
    };

    Sprite_ThreeSliceButton.prototype.widthForRepeats = function(repeats) {
        var rep = Math.max(1, repeats || 1);
        var scaleY = this._btnH / BTN_SRC_H;
        var leftDrawW = Math.round(BTN_LEFT_W * scaleY);
        var rightDrawW = Math.round(BTN_RIGHT_W * scaleY);
        var midUnitW = Math.round(BTN_MID_W * scaleY);
        return leftDrawW + rep * midUnitW + rightDrawW;
    };

    Sprite_ThreeSliceButton.prototype.applyRepeats = function(repeats) {
        var rep = Math.max(1, repeats || 1);
        var nw = this.widthForRepeats(rep);
        if (rep !== this._repeats || nw !== this._btnW) {
            this._repeats = rep;
            this._btnW = nw;
            this._dirty = true;
            this._redrawLabel();
        }
    };

    Sprite_ThreeSliceButton.prototype.setFocused = function(flag) {
        this._focused = !!flag;
    };

    Sprite_ThreeSliceButton.prototype.setEnabled = function(flag) {
        var next = !!flag;
        if (this._enabled !== next) {
            this._enabled = next;
            this._redrawLabel();
        }
    };

    Sprite_ThreeSliceButton.prototype._activeSheet = function() {
        if (this._sheetBmp && this._sheetBmp.isReady() &&
            this._sheetBmp.width >= BTN_SRC_W && this._sheetBmp.height >= BTN_SRC_H) {
            return this._sheetBmp;
        }
        return getFallbackButtonSheet();
    };

    Sprite_ThreeSliceButton.prototype._redrawLabel = function() {
        var bmp = new Bitmap(this._btnW, this._btnH);
        this._labelBmp = bmp;
        this._labelSpr.bitmap = bmp;
        bmp.fontSize = BTN_FONT_SIZE;
        bmp.textColor = this._enabled ? '#ffffff' : '#9aa2b2';
        bmp.outlineColor = 'rgba(0, 0, 0, 0.85)';
        bmp.outlineWidth = 2;
        bmp.drawText(this._label, 0, Math.round(BTN_TEXT_OFFSET_Y), this._btnW, this._btnH, 'center');
        if (!this._enabled) {
            // S10: disabled state legible without color alone.
            bmp.fillRect(8, Math.floor(this._btnH * 0.5), Math.max(0, this._btnW - 16), 2, 'rgba(154, 162, 178, 0.9)');
        }
        bmp._setDirty();
    };

    Sprite_ThreeSliceButton.prototype._clearMidSprites = function() {
        for (var i = 0; i < this._midSprites.length; i++) {
            this._midContainer.removeChild(this._midSprites[i]);
        }
        this._midSprites = [];
    };

    Sprite_ThreeSliceButton.prototype._syncSlices = function() {
        var sheet = this._activeSheet();
        if (!sheet || !sheet.isReady()) return;

        var scaleY = this._btnH / BTN_SRC_H;
        var leftDrawW = Math.round(BTN_LEFT_W * scaleY);
        var midUnitW = Math.round(BTN_MID_W * scaleY);
        var midScaleX = midUnitW / BTN_MID_W;

        this._leftSpr.bitmap = sheet;
        this._leftSpr.setFrame(0, 0, BTN_LEFT_W, BTN_SRC_H);
        this._leftSpr.x = 0;
        this._leftSpr.y = 0;
        this._leftSpr.scale.x = scaleY;
        this._leftSpr.scale.y = scaleY;

        this._clearMidSprites();
        var cursorX = leftDrawW;
        for (var r = 0; r < this._repeats; r++) {
            var mSpr = new Sprite(sheet);
            mSpr.setFrame(BTN_LEFT_W, 0, BTN_MID_W, BTN_SRC_H);
            mSpr.x = cursorX;
            mSpr.y = 0;
            mSpr.scale.x = midScaleX;
            mSpr.scale.y = scaleY;
            this._midContainer.addChild(mSpr);
            this._midSprites.push(mSpr);
            cursorX += midUnitW;
            this._lastTone = null;
        }

        this._rightSpr.bitmap = sheet;
        this._rightSpr.setFrame(BTN_LEFT_W + BTN_MID_W, 0, BTN_RIGHT_W, BTN_SRC_H);
        this._rightSpr.x = cursorX;
        this._rightSpr.y = 0;
        this._rightSpr.scale.x = scaleY;
        this._rightSpr.scale.y = scaleY;

        this._dirty = false;
    };

    Sprite_ThreeSliceButton.prototype.update = function() {
        Sprite.prototype.update.call(this);
        var sheet = this._activeSheet();
        if (sheet !== this._lastSheet) {
            this._lastSheet = sheet;
            this._dirty = true;
            this._redrawLabel();
        }
        if (this._dirty) {
            this._syncSlices();
        }
        this.opacity = this._enabled ? (this._focused ? 255 : 228) : 130;

        // S7 hover/focus lift, response starts within one frame (S16).
        var liftTarget = (this._focused && this._enabled) ? HOVER_LIFT_Y : 0;
        if (this._focusLift < liftTarget) this._focusLift = Math.min(liftTarget, this._focusLift + 1);
        else if (this._focusLift > liftTarget) this._focusLift = Math.max(liftTarget, this._focusLift - 1);

        // S6 press depth with spring return; tone darkens as the
        // shadow-reduction substitute (no shadow sprite in this design).
        if (this._pressFrames > 0) {
            this._pressFrames--;
            var pressT = 1 - (this._pressFrames / TIME_FAST_FRAMES);
            this._pressDepthY = Math.sin(pressT * Math.PI) * PRESS_DEPTH_Y;
            if (this._pressFrames === 0) this._pressDepthY = 0;
        } else {
            this._pressDepthY = 0;
        }
        var tone = (this._focused && this._enabled) ? HOVER_TONE : 0;
        tone -= Math.round(this._pressDepthY * 4);
        if (tone !== this._lastTone) {
            this._lastTone = tone;
            var toneParts = [this._leftSpr, this._rightSpr, this._labelSpr].concat(this._midSprites);
            for (var tp = 0; tp < toneParts.length; tp++) {
                if (toneParts[tp] && toneParts[tp].setColorTone) {
                    toneParts[tp].setColorTone([tone, tone, tone, 0]);
                }
            }
        }

        if (this._wiggleFrames > 0) {
            this._wiggleFrames--;
            var wDecay = this._wiggleFrames / Math.max(1, WIGGLE_DURATION);
            var wPhase = (WIGGLE_DURATION - this._wiggleFrames) * WIGGLE_FREQ;
            var dx = Math.sin(wPhase) * WIGGLE_AMPLITUDE_X * wDecay;
            this.x = Math.round(this._anchorX + dx);
            this.y = this._anchorY + this._doctrineOffsetY();
            if (this._wiggleFrames === 0) {
                this.x = this._anchorX;
                this.y = this._anchorY + this._doctrineOffsetY();
            }
        } else {
            this.x = this._anchorX;
            this.y = this._anchorY + this._doctrineOffsetY();
        }
    };

    // ================================================================
    // Scene_PartyMenu – Dedicated Multi-Panel Party Scene
    // ================================================================
    function Scene_PartyMenu() { this.initialize.apply(this, arguments); }
    Scene_PartyMenu.prototype = Object.create(Scene_Base.prototype);
    Scene_PartyMenu.prototype.constructor = Scene_PartyMenu;

    Scene_PartyMenu.open = function() {
        if ($gameParty && $gameParty.inBattle && $gameParty.inBattle()) return;
        SceneManager.push(Scene_PartyMenu);
    };

    Scene_PartyMenu.prototype.initialize = function() {
        Scene_Base.prototype.initialize.call(this);
        this._tabIndex = 0;
        this._focusIndex = 0;
        this._activeSubPanel = null;
        this._lastFocusBySubPanel = {
            status: 'status',
            grid: 'grid',
            item: 'item',
            skills: 'btn_skills',
            formation: 'btn_formation',
            save: 'btn_save'
        };
        this._pendingLeftFromFormation = false;
        this._pulseTick = 0;
        this._openProgress = 0;
        this._snakeHeadDist = 0;
        this._lastGold = null;
        this._lastMouseX = (typeof TouchInput !== 'undefined' && TouchInput) ? TouchInput.x : -1;
        this._lastMouseY = (typeof TouchInput !== 'undefined' && TouchInput) ? TouchInput.y : -1;
        this._prevLeftTabHeld = false;
        this._prevRightTabHeld = false;
        this._wheelDeltaAccum = 0;

        this._curSnakeRgb = { r: SNAKE_HEAD_RGB.r, g: SNAKE_HEAD_RGB.g, b: SNAKE_HEAD_RGB.b };
        this._popoutProgress = {
            status: 0,
            grid: 0,
            item: 0,
            btn_skills: 0,
            btn_formation: 0,
            btn_save: 0
        };
        this._popoutOffsetY = {};
        this._popoutOpacity = {};
        this._popoutHidden = {};
        this._tabSlideFrames = 0;
        this._tabSlideDir = 0;
        this._bannerProgress = 0;

        // Hover tooltip state
        this._hoverX = null;
        this._hoverY = null;
        this._hoverKey = '';
        this._hoverStartMs = 0;
        this._hoverFrames = 0;
        this._tooltipVisible = false;
        this._tooltipText = '';
        this._tooltipOpacity = 0;
        this._tooltipRenderKey = '';

        this._onHoverMove = function(event) {
            if (!event || !window.Graphics) return;
            this._hoverX = Graphics.pageToCanvasX(event.pageX);
            this._hoverY = Graphics.pageToCanvasY(event.pageY);
            this._resetHoverTooltip();
        }.bind(this);
        this._onMouseDown = function() {
            this._resetHoverTooltip();
        }.bind(this);
        this._onWheel = function(event) {
            if (!event) return;
            var deltaY = event.deltaY || 0;
            if (deltaY === 0) return;
            this._wheelDeltaAccum += deltaY;
            if (Math.abs(this._wheelDeltaAccum) >= 24) {
                var dir = this._wheelDeltaAccum > 0 ? 1 : -1;
                this._wheelDeltaAccum = 0;
                this._handleWheelScroll(dir);
            }
        }.bind(this);

        if (typeof document !== 'undefined' && document.addEventListener) {
            document.addEventListener('mousemove', this._onHoverMove);
            document.addEventListener('mousedown', this._onMouseDown);
            document.addEventListener('wheel', this._onWheel, { passive: true });
        }
    };

    Scene_PartyMenu.prototype._resetHoverTooltip = function() {
        this._hoverStartMs = nowMs();
        this._hoverFrames = 0;
        if (this._tooltipVisible) {
            this._tooltipVisible = false;
            if (this._tooltipSpr) this._tooltipSpr.visible = false;
        }
        this._tooltipOpacity = 0;
        this._tooltipRenderKey = '';
    };

    Scene_PartyMenu.prototype._getCursorXY = function() {
        if (this._hoverX != null && this._hoverY != null) {
            return { x: this._hoverX, y: this._hoverY };
        }
        if (typeof TouchInput !== 'undefined' && TouchInput) {
            return { x: TouchInput.x || 0, y: TouchInput.y || 0 };
        }
        return { x: 0, y: 0 };
    };

    Scene_PartyMenu.prototype.terminate = function() {
        if (typeof document !== 'undefined' && document.removeEventListener) {
            if (this._onHoverMove) document.removeEventListener('mousemove', this._onHoverMove);
            if (this._onMouseDown) document.removeEventListener('mousedown', this._onMouseDown);
            if (this._onWheel) document.removeEventListener('wheel', this._onWheel);
        }
        Scene_Base.prototype.terminate.call(this);
    };

    Scene_PartyMenu.prototype.create = function() {
        Scene_Base.prototype.create.call(this);
        this._clampTabIndex();
        this._createBackground();
        this._createContentRoot();
        this._createMainPanels();
        this._createTabArrows();
        this._createBottomButtons();
        this._createGoldHud();
        this._createSnakeCursor();
        this._createSubPanelBanner();
        this._createTooltip();
        this._refreshAll();
        this._applyOpenAnimation(0);
    };

    Scene_PartyMenu.prototype._partyMembers = function() {
        return ($gameParty && $gameParty.battleMembers) ? $gameParty.battleMembers() : [];
    };

    Scene_PartyMenu.prototype._clampTabIndex = function() {
        var list = this._partyMembers();
        if (list.length <= 0) {
            this._tabIndex = 0;
            return null;
        }
        this._tabIndex = ((this._tabIndex % list.length) + list.length) % list.length;
        return list[this._tabIndex];
    };

    Scene_PartyMenu.prototype.currentActor = function() {
        return this._clampTabIndex();
    };

    Scene_PartyMenu.prototype._createBackground = function() {
        var bgBmp = new Bitmap(SCREEN_W, SCREEN_H);
        bgBmp.gradientFillRect(0, 0, SCREEN_W, SCREEN_H, '#161b26', '#0a0d14', true);
        this._bgSprite = new Sprite(bgBmp);
        this.addChild(this._bgSprite);

        this._paperBgBmp = loadUiBitmap('party_menu_paper_bg');
        this._paperBgSprite = new Sprite(this._paperBgBmp);
        this._paperBgSprite.visible = false;
        this.addChild(this._paperBgSprite);

        var self = this;
        var syncPaperBackground = function() {
            var bmp = self._paperBgBmp;
            if (!bmp || !bmp.isReady() || bmp.width <= 0 || bmp.height <= 0) {
                self._paperBgSprite.visible = false;
                return;
            }
            self._paperBgSprite.bitmap = bmp;
            self._paperBgSprite.setFrame(0, 0, bmp.width, bmp.height);
            self._paperBgSprite.x = 0;
            self._paperBgSprite.y = 0;
            self._paperBgSprite.scale.x = SCREEN_W / bmp.width;
            self._paperBgSprite.scale.y = SCREEN_H / bmp.height;
            self._paperBgSprite.visible = true;
        };
        if (this._paperBgBmp && this._paperBgBmp.addLoadListener) {
            this._paperBgBmp.addLoadListener(syncPaperBackground);
        }
        syncPaperBackground();
    };

    Scene_PartyMenu.prototype._createContentRoot = function() {
        this._contentRoot = new Sprite();
        this.addChild(this._contentRoot);
    };

    Scene_PartyMenu.prototype._createMainPanels = function() {
        var totalRowW = STATUS_W + PANEL_GAP_X + GRID_W;
        var rowLeft = Math.floor((SCREEN_W - totalRowW) * 0.5);

        // Status Window (top-left)
        this._statusPanel = new Sprite_PartyNineSlice('status_window', 'status');
        this._statusPanel._anchorX = rowLeft;
        this._statusPanel._anchorY = TOP_Y;
        this._statusPanel.x = rowLeft;
        this._statusPanel.y = TOP_Y;
        this._statusPanel.setSize(STATUS_W, STATUS_H);
        this._contentRoot.addChild(this._statusPanel);

        this._statusContentBmp = new Bitmap(STATUS_W - 24, STATUS_H - 24);
        this._statusContentSpr = new Sprite(this._statusContentBmp);
        this._statusContentSpr._anchorX = rowLeft + 12;
        this._statusContentSpr._anchorY = TOP_Y + 12;
        this._statusContentSpr.x = rowLeft + 12;
        this._statusContentSpr.y = TOP_Y + 12;
        this._contentRoot.addChild(this._statusContentSpr);

        // Grid Window (top-right, uses grid_window.png)
        var gridLeft = rowLeft + STATUS_W + PANEL_GAP_X;
        this._gridPanel = new Sprite_PartyNineSlice('grid_window', 'grid');
        this._gridPanel._anchorX = gridLeft;
        this._gridPanel._anchorY = TOP_Y;
        this._gridPanel.x = gridLeft;
        this._gridPanel.y = TOP_Y;
        this._gridPanel.setSize(GRID_W, GRID_H);
        this._contentRoot.addChild(this._gridPanel);

        this._gridPreviewBmp = new Bitmap(GRID_W - 24, GRID_H - 24);
        this._gridPreviewSpr = new Sprite(this._gridPreviewBmp);
        this._gridPreviewSpr._anchorX = gridLeft + 12;
        this._gridPreviewSpr._anchorY = TOP_Y + 12;
        this._gridPreviewSpr.x = gridLeft + 12;
        this._gridPreviewSpr.y = TOP_Y + 12;
        this._contentRoot.addChild(this._gridPreviewSpr);

        // Item Window (middle full-width, uses item_window.png)
        var itemY = TOP_Y + STATUS_H + SECTION_GAP_Y;
        this._itemPanel = new Sprite_PartyNineSlice('item_window', 'item');
        this._itemPanel._anchorX = rowLeft;
        this._itemPanel._anchorY = itemY;
        this._itemPanel.x = rowLeft;
        this._itemPanel.y = itemY;
        this._itemPanel.setSize(ITEM_W, ITEM_H);
        this._contentRoot.addChild(this._itemPanel);

        this._itemPreviewBmp = new Bitmap(ITEM_W - 24, ITEM_H - 24);
        this._itemPreviewSpr = new Sprite(this._itemPreviewBmp);
        this._itemPreviewSpr._anchorX = rowLeft + 12;
        this._itemPreviewSpr._anchorY = itemY + 12;
        this._itemPreviewSpr.x = rowLeft + 12;
        this._itemPreviewSpr.y = itemY + 12;
        this._contentRoot.addChild(this._itemPreviewSpr);

        this._panelBounds = {
            status: { x: rowLeft, y: TOP_Y, w: STATUS_W, h: STATUS_H },
            grid:   { x: gridLeft, y: TOP_Y, w: GRID_W, h: GRID_H },
            item:   { x: rowLeft, y: itemY, w: ITEM_W, h: ITEM_H }
        };
    };

    Scene_PartyMenu.prototype._createTabArrows = function() {
        var drawW = Math.round(ARROW_SRC_W * ARROW_SCALE);
        var drawH = Math.round(ARROW_SRC_H * ARROW_SCALE);
        var midY = Math.floor(SCREEN_H * 0.5);

        this._arrowSheetBmp = loadUiBitmap('arrow');
        this._arrowFallbackBmp = getFallbackArrowSheet();

        this._leftArrow = new Sprite();
        this._leftArrow.anchor.x = 0.5;
        this._leftArrow.anchor.y = 0.5;
        this._leftArrow._anchorX = Math.max(Math.ceil(drawW * 0.5) + 4, Math.floor(this._panelBounds.status.x * 0.5));
        this._leftArrow._anchorY = midY;
        this._leftArrow.x = this._leftArrow._anchorX;
        this._leftArrow.y = this._leftArrow._anchorY;
        this._leftArrow._baseScale = ARROW_SCALE;
        this._leftArrow._dirSign = 1;
        this._leftArrow._drawW = drawW;
        this._leftArrow._drawH = drawH;
        this._leftArrow._vibrateFrames = 0;
        this._contentRoot.addChild(this._leftArrow);

        var rightSpaceStart = this._panelBounds.grid.x + this._panelBounds.grid.w;
        this._rightArrow = new Sprite();
        this._rightArrow.anchor.x = 0.5;
        this._rightArrow.anchor.y = 0.5;
        this._rightArrow._anchorX = Math.min(SCREEN_W - Math.ceil(drawW * 0.5) - 4,
                                            rightSpaceStart + Math.floor((SCREEN_W - rightSpaceStart) * 0.5));
        this._rightArrow._anchorY = midY;
        this._rightArrow.x = this._rightArrow._anchorX;
        this._rightArrow.y = this._rightArrow._anchorY;
        this._rightArrow._baseScale = ARROW_SCALE;
        this._rightArrow._dirSign = -1;
        this._rightArrow._drawW = drawW;
        this._rightArrow._drawH = drawH;
        this._rightArrow._vibrateFrames = 0;
        this._contentRoot.addChild(this._rightArrow);
    };

    Scene_PartyMenu.prototype._createBottomButtons = function() {
        var defs = [
            { key: 'btn_skills',    label: 'Skills' },
            { key: 'btn_formation', label: 'Formation' },
            { key: 'btn_save',      label: 'Save' },
            { key: 'btn_exit',      label: 'Exit' }
        ];

        this._buttons = [];
        var maxRepeats = 1;
        for (var i = 0; i < defs.length; i++) {
            var btn = new Sprite_ThreeSliceButton(defs[i].label, defs[i].key);
            var rep = btn.computeRequiredRepeats();
            if (rep > maxRepeats) maxRepeats = rep;
            this._buttons.push(btn);
            this._contentRoot.addChild(btn);
        }

        var equalW = this._buttons[0].widthForRepeats(maxRepeats);
        var rowW = equalW * this._buttons.length + BTN_GAP_X * (this._buttons.length - 1);
        var startX = Math.floor((SCREEN_W - rowW) * 0.5);

        for (var j = 0; j < this._buttons.length; j++) {
            var b = this._buttons[j];
            b.applyRepeats(maxRepeats);
            b.setBasePos(startX + j * (equalW + BTN_GAP_X), BOTTOM_Y);
        }
    };

    Scene_PartyMenu.prototype._createGoldHud = function() {
        this._coinBmp = loadUiBitmap('coin');
        this._goldHudContainer = new Sprite();
        this._goldTextBmp = new Bitmap(200, 28);
        this._goldTextSpr = new Sprite(this._goldTextBmp);
        this._goldCoinSpr = new Sprite();

        this._goldHudContainer.addChild(this._goldTextSpr);
        this._goldHudContainer.addChild(this._goldCoinSpr);
        this._contentRoot.addChild(this._goldHudContainer);
        this._refreshGoldHud();
    };

    Scene_PartyMenu.prototype._refreshGoldHud = function() {
        if (!this._goldHudContainer) return;

        var gold = ($gameParty && typeof $gameParty.gold === 'function') ? $gameParty.gold() : 0;
        var useCustomCoin = this._coinBmp && this._coinBmp.isReady() &&
                            this._coinBmp.width > 0 && this._coinBmp.height > 0;
        var coinBmp = useCustomCoin ? this._coinBmp : getFallbackCoinBitmap();
        var coinW = coinBmp ? coinBmp.width : 18;
        var coinH = coinBmp ? coinBmp.height : 18;

        var label = String(gold);
        var textW = Math.max(12, dogicaTextWidth(label, 18));
        var bmp = new Bitmap(textW, 28);
        this._goldTextBmp = bmp;
        this._goldTextSpr.bitmap = bmp;
        bmp.fontSize = 18;
        bmp.textColor = '#ffd83b';
        bmp.outlineColor = 'rgba(0, 0, 0, 0.88)';
        bmp.outlineWidth = 3;
        bmp.drawText(label, 0, 0, textW, bmp.height, 'right');
        bmp._setDirty();

        this._goldCoinSpr.bitmap = coinBmp;
        if (coinBmp) {
            this._goldCoinSpr.setFrame(0, 0, coinBmp.width, coinBmp.height);
        }

        var totalW = textW + GOLD_HUD_COIN_GAP + coinW;
        var rowH = Math.max(bmp.height, coinH);

        this._goldHudContainer.x = Math.round(SCREEN_W - GOLD_HUD_RIGHT_MARGIN - totalW);
        this._goldHudContainer.y = Math.round(GOLD_HUD_TOP_MARGIN);

        this._goldTextSpr.x = 0;
        this._goldTextSpr.y = Math.round((rowH - bmp.height) * 0.5);

        this._goldCoinSpr.x = Math.round(textW + GOLD_HUD_COIN_GAP);
        this._goldCoinSpr.y = Math.round((rowH - coinH) * 0.5);

        this._lastGold = gold;
        this._lastCoinReady = !!useCustomCoin;
    };

    Scene_PartyMenu.prototype._createSnakeCursor = function() {
        this._snakeSprite = new Sprite(new Bitmap(64, 32));
        this._snakeSprite.visible = false;
        this._contentRoot.addChild(this._snakeSprite);
        this._snakeRect = { x: 0, y: 0, w: 64, h: 32, init: false };
    };

    Scene_PartyMenu.prototype._createSubPanelBanner = function() {
        this._subPanelBanner = new Sprite(new Bitmap(SCREEN_W - 80, 34));
        this._subPanelBanner.x = 40;
        this._subPanelBanner.y = 4;
        this._subPanelBanner.visible = false;
        this.addChild(this._subPanelBanner);
    };

    Scene_PartyMenu.prototype._createTooltip = function() {
        this._tooltipBmp = new Bitmap(220, 22);
        this._tooltipSpr = new Sprite(this._tooltipBmp);
        this._tooltipSpr.visible = false;
        this.addChild(this._tooltipSpr);
    };

    Scene_PartyMenu.prototype._openGroupState = function(groupIndex) {
        var frames = this._openProgress * OPEN_TOTAL_FRAMES;
        var local = clamp01((frames - groupIndex * STAGGER_FRAMES) / TIME_STANDARD_FRAMES);
        var eased = easeOutCubic(local);
        return {
            offsetY: Math.round((1 - eased) * OPEN_SLIDE_Y),
            opacity: Math.round(255 * eased)
        };
    };

    Scene_PartyMenu.prototype._applyOpenAnimation = function(progress) {
        this._openProgress = clamp01(progress);
        this._contentRoot.opacity = 255;
        this._contentRoot.x = 0;
        this._contentRoot.y = 0;

        var focusKey = this._currentFocusKey();
        var tabOffsetX = 0;
        if (this._tabSlideFrames > 0) {
            tabOffsetX = Math.round(this._tabSlideDir * TAB_SLIDE_X *
                easeOutCubic(this._tabSlideFrames / TIME_STANDARD_FRAMES));
            this._tabSlideFrames--;
        }

        // S2 stagger / S4 hierarchy: panels first, then buttons, then
        // arrows and gold. S7 focus lift and +5% tone on focused panel.
        var panelDefs = [
            { key: 'status', group: 0, panel: this._statusPanel, content: this._statusContentSpr },
            { key: 'grid',   group: 1, panel: this._gridPanel,   content: this._gridPreviewSpr },
            { key: 'item',   group: 2, panel: this._itemPanel,   content: this._itemPreviewSpr }
        ];
        for (var i = 0; i < panelDefs.length; i++) {
            var def = panelDefs[i];
            if (!def.panel || !def.content) continue;
            var state = this._openGroupState(def.group);
            var popOffset = this._popoutOffsetY[def.key] || 0;
            var popOpacity = this._popoutOpacity[def.key] != null ? this._popoutOpacity[def.key] : 255;
            var lift = (!this._activeSubPanel && focusKey === def.key) ? HOVER_LIFT_Y : 0;
            var opacity = Math.min(popOpacity, state.opacity);
            var visible = !this._popoutHidden[def.key] && state.opacity > 0;
            def.panel.x = def.panel._anchorX + tabOffsetX;
            def.panel.y = def.panel._anchorY + popOffset + state.offsetY - lift;
            def.panel.opacity = opacity;
            def.panel.visible = visible;
            def.content.x = def.content._anchorX + tabOffsetX;
            def.content.y = def.content._anchorY + popOffset + state.offsetY - lift;
            def.content.opacity = opacity;
            def.content.visible = visible;
            var tone = lift ? HOVER_TONE : 0;
            if (def.panel._lastDoctrineTone !== tone) {
                def.panel._lastDoctrineTone = tone;
                if (def.content.setColorTone) def.content.setColorTone([tone, tone, tone, 0]);
                if (def.panel._parts) {
                    for (var pp = 0; pp < def.panel._parts.length; pp++) {
                        if (def.panel._parts[pp].setColorTone) {
                            def.panel._parts[pp].setColorTone([tone, tone, tone, 0]);
                        }
                    }
                }
            }
        }

        var btnState = this._openGroupState(3);
        if (this._buttons) {
            for (var b = 0; b < this._buttons.length; b++) {
                var btn = this._buttons[b];
                var btnPop = this._popoutOffsetY[btn._keyName] || 0;
                btn.y = btn._anchorY + btnPop + btn._doctrineOffsetY() + btnState.offsetY;
                btn.opacity = Math.min(btn.opacity, btnState.opacity);
                if (btnState.opacity <= 0) btn.visible = false;
                else if (!this._popoutHidden[btn._keyName]) btn.visible = true;
            }
        }

        var hudState = this._openGroupState(4);
        var arrows = [this._leftArrow, this._rightArrow];
        for (var a = 0; a < arrows.length; a++) {
            if (!arrows[a]) continue;
            arrows[a].y += hudState.offsetY;
            arrows[a].opacity = Math.min(arrows[a].opacity, hudState.opacity);
            arrows[a].visible = hudState.opacity > 0;
        }
        if (this._goldHudContainer) {
            this._goldHudContainer.y = Math.round(GOLD_HUD_TOP_MARGIN) + hudState.offsetY;
            this._goldHudContainer.opacity = hudState.opacity;
            this._goldHudContainer.visible = hudState.opacity > 0;
        }

        // Snake travels with its focus group (S18) and focus lift.
        if (this._snakeSprite && this._snakeSprite.visible) {
            var snakeGroup = 4;
            if (focusKey === 'status') snakeGroup = 0;
            else if (focusKey === 'grid') snakeGroup = 1;
            else if (focusKey === 'item') snakeGroup = 2;
            else if (focusKey.indexOf('btn_') === 0) snakeGroup = 3;
            var snakeState = this._openGroupState(snakeGroup);
            this._snakeSprite.y += snakeState.offsetY - HOVER_LIFT_Y;
            this._snakeSprite.x += (snakeGroup <= 2 ? tabOffsetX : 0);
            this._snakeSprite.opacity = snakeState.opacity;
        }

        // S18 banner travel/fade instead of instant visibility. Real
        // sub-views own their full-screen presentation and must not show
        // the stale phase banner; only Formation/Save stubs use it.
        var bannerTarget = (this._activeSubPanel === 'formation' ||
            this._activeSubPanel === 'save') ? 1 : 0;
        if (this._bannerProgress < bannerTarget) {
            this._bannerProgress = Math.min(bannerTarget, this._bannerProgress + 1 / TIME_STANDARD_FRAMES);
        } else if (this._bannerProgress > bannerTarget) {
            this._bannerProgress = Math.max(bannerTarget, this._bannerProgress - 1 / TIME_STANDARD_FRAMES);
        }
        if (this._subPanelBanner) {
            var bannerEased = easeOutCubic(this._bannerProgress);
            this._subPanelBanner.visible = this._bannerProgress > 0;
            this._subPanelBanner.opacity = Math.round(255 * bannerEased);
            this._subPanelBanner.y = 4 - Math.round((1 - bannerEased) * 8);
        }
    };

    // ================================================================
    // Window Pop-Out / Pop-In & Contextual Dimming
    // ================================================================
    Scene_PartyMenu.prototype._isTargetPoppedOut = function(key) {
        if (!this._activeSubPanel) return false;
        if (key === 'status' && this._activeSubPanel === 'status') return true;
        if (key === 'grid' && this._activeSubPanel === 'grid') return true;
        if (key === 'item' && this._activeSubPanel === 'item') return true;
        if (key === 'btn_skills' && this._activeSubPanel === 'skills') return true;
        if (key === 'btn_formation' && this._activeSubPanel === 'formation') return true;
        if (key === 'btn_save' && this._activeSubPanel === 'save') return true;
        return false;
    };

    Scene_PartyMenu.prototype._updateWindowPopoutsAndDimming = function() {
        var keys = ['status', 'grid', 'item', 'btn_skills', 'btn_formation', 'btn_save'];
        var anyPopped = false;

        for (var i = 0; i < keys.length; i++) {
            var k = keys[i];
            var target = this._isTargetPoppedOut(k) ? 1 : 0;
            var cur = this._popoutProgress[k] || 0;
            if (cur !== target) {
                if (target > cur) {
                    cur = Math.min(1, cur + POPOUT_SPEED);
                } else {
                    cur = Math.max(0, cur - POPOUT_SPEED);
                }
                this._popoutProgress[k] = cur;
            }
            if (cur > 0.001) anyPopped = true;
            var easedPop = easeOutCubic(cur);
            // Item window fades in place; downward travel read as a bug
            // because it crossed the button row while disappearing.
            var outOffsetY = (k === 'item') ? 0 :
                Math.round(easedPop * (SCREEN_H + POPOUT_OFFSET_Y));
            var baseOp = Math.round(255 * (1 - easedPop));
            var focusDim = (!this._activeSubPanel && anyPopped) ? DIMMED_PANEL_OPAC : 255;
            var finalOp = Math.min(baseOp, focusDim);
            var isHidden = cur >= 0.999;
            this._popoutOffsetY[k] = outOffsetY;
            this._popoutOpacity[k] = finalOp;
            this._popoutHidden[k] = isHidden;

            if (k === 'status') {
                this._statusPanel.x = this._statusPanel._anchorX;
                this._statusPanel.y = this._statusPanel._anchorY + outOffsetY;
                this._statusPanel.opacity = finalOp;
                this._statusPanel.visible = !isHidden;

                this._statusContentSpr.x = this._statusContentSpr._anchorX;
                this._statusContentSpr.y = this._statusContentSpr._anchorY + outOffsetY;
                this._statusContentSpr.opacity = finalOp;
                this._statusContentSpr.visible = !isHidden;
            } else if (k === 'grid') {
                this._gridPanel.x = this._gridPanel._anchorX;
                this._gridPanel.y = this._gridPanel._anchorY + outOffsetY;
                this._gridPanel.opacity = finalOp;
                this._gridPanel.visible = !isHidden;

                this._gridPreviewSpr.x = this._gridPreviewSpr._anchorX;
                this._gridPreviewSpr.y = this._gridPreviewSpr._anchorY + outOffsetY;
                this._gridPreviewSpr.opacity = finalOp;
                this._gridPreviewSpr.visible = !isHidden;
            } else if (k === 'item') {
                this._itemPanel.x = this._itemPanel._anchorX;
                this._itemPanel.y = this._itemPanel._anchorY + outOffsetY;
                this._itemPanel.opacity = finalOp;
                this._itemPanel.visible = !isHidden;

                this._itemPreviewSpr.x = this._itemPreviewSpr._anchorX;
                this._itemPreviewSpr.y = this._itemPreviewSpr._anchorY + outOffsetY;
                this._itemPreviewSpr.opacity = finalOp;
                this._itemPreviewSpr.visible = !isHidden;
            } else {
                var btn = this._findButtonByKey(k);
                if (btn) {
                    btn.y = btn._anchorY + outOffsetY + btn._doctrineOffsetY();
                    btn.visible = !isHidden;
                    if (isHidden) {
                        btn.opacity = 0;
                    } else if (finalOp < btn.opacity) {
                        btn.opacity = finalOp;
                    }
                }
            }
        }
    };

    Scene_PartyMenu.prototype._findButtonByKey = function(key) {
        for (var i = 0; i < this._buttons.length; i++) {
            if (this._buttons[i]._keyName === key) return this._buttons[i];
        }
        return null;
    };

    Scene_PartyMenu.prototype._triggerKeyFeedback = function(key, isInvalid) {
        if (key === 'arrow_left' && this._leftArrow) {
            this._leftArrow._vibrateFrames = BTN_VIBRATE_FRAMES;
        } else if (key === 'arrow_right' && this._rightArrow) {
            this._rightArrow._vibrateFrames = BTN_VIBRATE_FRAMES;
        } else if (key && key.indexOf('btn_') === 0) {
            var btn = this._findButtonByKey(key);
            if (btn) {
                if (isInvalid) btn.triggerWiggle();
                else btn.triggerPressVibration();
            }
        }
    };

    Scene_PartyMenu.prototype._currentFocusKey = function() {
        return FOCUS_TARGETS[this._focusIndex] || 'status';
    };

    Scene_PartyMenu.prototype._setFocusKey = function(key, silent) {
        var idx = FOCUS_TARGETS.indexOf(key);
        if (idx >= 0) {
            var changed = (this._focusIndex !== idx);
            this._focusIndex = idx;
            this._pendingLeftFromFormation = false;
            if (changed && !silent) {
                SoundManager.playCursor();
            }
            this._refreshAll();
        }
    };

    Scene_PartyMenu.prototype.cyclePartyTab = function(delta) {
        var list = this._partyMembers();
        if (list.length <= 1) return;
        this._tabIndex = (this._tabIndex + delta + list.length) % list.length;
        this._tabSlideDir = delta > 0 ? 1 : -1;
        this._tabSlideFrames = TIME_STANDARD_FRAMES;
        SoundManager.playCursor();
        this._refreshAll();
    };

    Scene_PartyMenu.prototype._handleWheelScroll = function(dir) {
        if (this._activeSubPanel) return;
        var list = this._partyMembers();
        if (list.length > 1) {
            this._tabIndex = (this._tabIndex + dir + list.length) % list.length;
            this._tabSlideDir = dir > 0 ? 1 : -1;
            this._tabSlideFrames = TIME_STANDARD_FRAMES;
            SoundManager.playCursor();
            this._refreshAll();
        }
    };

    Scene_PartyMenu.prototype._refreshAll = function() {
        this._refreshStatusWindow();
        this._refreshGridPreview();
        this._refreshItemPreview();
        this._refreshGoldHud();
        this._refreshSubPanelBanner();
    };

    Scene_PartyMenu.prototype._refreshStatusWindow = function() {
        var bmp = this._statusContentBmp;
        bmp.clear();

        var members = this._partyMembers();
        var activeActor = this.currentActor();
        var focusKey = this._currentFocusKey();

        bmp.fontSize = 15;
        bmp.textColor = focusKey === 'status' ? '#ffd83b' : '#dce6f7';
        bmp.drawText(activeActor ? ('Tab: ' + activeActor.name()) : 'No Party', 4, 0, bmp.width - 8, 22, 'left');

        var rowCount = Math.max(1, members.length);
        var areaTop = 26;
        var rowH = Math.floor((bmp.height - areaTop) / rowCount);

        for (var i = 0; i < members.length; i++) {
            var act = members[i];
            var isSelected = activeActor && act.actorId() === activeActor.actorId();
            var ry = areaTop + i * rowH;

            bmp.fillRect(2, ry + 2, bmp.width - 4, Math.max(20, rowH - 4),
                         isSelected ? 'rgba(255, 216, 59, 0.14)' : 'rgba(10, 14, 22, 0.45)');
            if (isSelected) {
                bmp.fillRect(2, ry + 2, 3, Math.max(20, rowH - 4), '#ffd83b');
            }

            bmp.fontSize = 14;
            bmp.textColor = isSelected ? '#ffffff' : '#8e98ab';
            bmp.drawText(act.name(), 10, ry + 4, 124, 20, 'left');

            bmp.fontSize = 13;
            bmp.textColor = isSelected ? '#ffd83b' : '#7a8496';
            bmp.drawText('Lv.' + act.level, 138, ry + 4, 56, 20, 'left');

            bmp.textColor = isSelected ? '#ff8a80' : '#7a6868';
            bmp.drawText('HP ' + act.hp + '/' + act.mhp, 10, ry + 26, 144, 18, 'left');

            bmp.textColor = isSelected ? '#82c4ff' : '#657285';
            bmp.drawText('MP ' + act.mp + '/' + act.mmp, 156, ry + 26, 144, 18, 'left');
        }
        bmp._setDirty();
    };

    Scene_PartyMenu.prototype._refreshGridPreview = function() {
        var bmp = this._gridPreviewBmp;
        bmp.clear();

        var actor = this.currentActor();
        var focusKey = this._currentFocusKey();
        var state = (window.RelicGridCore && actor) ? window.RelicGridCore.getActorState(actor) : null;
        var size = state ? state.size : 20;
        var pts = state ? state.unlockPoints : 0;

        bmp.fontSize = 14;
        bmp.textColor = focusKey === 'grid' ? '#ffd83b' : '#dce6f7';
        bmp.drawText(actor ? (actor.name() + ' Relic Grid (Pts: ' + pts + ')') : 'Relic Grid', 4, 0, bmp.width - 8, 20, 'left');

        var cellPx = 9;
        var gridW = size * cellPx;
        var gridH = size * cellPx;
        var gx = Math.floor((bmp.width - gridW) * 0.5);
        var gy = 22 + Math.max(0, Math.floor((bmp.height - 22 - gridH) * 0.5));

        for (var r = 0; r < size; r++) {
            for (var c = 0; c < size; c++) {
                var cell = state ? state.cells[r][c] : null;
                var unlocked = cell ? cell.unlocked : false;
                var occ = cell ? cell.occupantId : null;
                var fixedId = cell ? cell.fixedRelicId : null;

                var color = 'rgba(30, 36, 48, 0.55)';
                if (occ) {
                    color = '#ffd83b';
                } else if (fixedId && unlocked) {
                    color = '#43d668';
                } else if (fixedId && !unlocked) {
                    color = 'rgba(67, 214, 104, 0.30)';
                } else if (unlocked) {
                    color = 'rgba(130, 196, 255, 0.65)';
                }

                bmp.fillRect(gx + c * cellPx, gy + r * cellPx, cellPx - 1, cellPx - 1, color);
            }
        }
        bmp._setDirty();
    };

    Scene_PartyMenu.prototype._refreshItemPreview = function() {
        var bmp = this._itemPreviewBmp;
        bmp.clear();

        var items = ($gameParty && $gameParty.allItems) ? $gameParty.allItems() : [];
        var visibleItems = [];
        for (var i = 0; i < items.length; i++) {
            var candidate = items[i];
            if (candidate && candidate.name && $gameParty.numItems(candidate) > 0) {
                visibleItems.push(candidate);
            }
        }

        var iconSize = ITEM_PREVIEW_ICON_SIZE;
        var gap = ITEM_PREVIEW_GAP;
        var pitch = iconSize + gap;
        var startX = ITEM_PREVIEW_PAD_X;
        var startY = ITEM_PREVIEW_PAD_Y;
        var maxCols = Math.max(1, Math.floor((bmp.width - startX * 2 + gap) / pitch));
        var maxRows = Math.max(1, Math.floor((bmp.height - startY - ITEM_PREVIEW_PAD_Y + gap) / pitch));
        var iconSet = ImageManager.loadSystem('IconSet');

        var shown = 0;
        for (var j = 0; j < visibleItems.length && shown < maxCols * maxRows; j++) {
            var it = visibleItems[j];
            var col = shown % maxCols;
            var row = Math.floor(shown / maxCols);
            var ix = startX + col * pitch;
            var iy = startY + row * pitch;

            bmp.fillRect(ix, iy, iconSize, iconSize, 'rgba(255, 255, 255, 0.08)');
            if (iconSet && iconSet.isReady() && it.iconIndex > 0) {
                var sx = (it.iconIndex % 16) * 32;
                var sy = Math.floor(it.iconIndex / 16) * 32;
                bmp.blt(iconSet, sx, sy, 32, 32, ix, iy, iconSize, iconSize);
            }

            bmp.fontSize = 11;
            bmp.textColor = '#ffd83b';
            bmp.outlineColor = 'rgba(0, 0, 0, 0.92)';
            bmp.outlineWidth = 2;
            bmp.drawText(String($gameParty.numItems(it)), ix + 2, iy, iconSize - 4, 13, 'left');
            shown++;
        }
        bmp._setDirty();
    };

    Scene_PartyMenu.prototype._refreshSubPanelBanner = function() {
        if (!this._subPanelBanner) return;
        var bmp = this._subPanelBanner.bitmap;
        bmp.clear();
        if (this._activeSubPanel !== 'formation' &&
                this._activeSubPanel !== 'save') {
            this._bannerProgress = 0;
            this._subPanelBanner.visible = false;
            this._subPanelBanner.opacity = 0;
            bmp._setDirty();
            return;
        }
        bmp.fillRect(0, 0, bmp.width, bmp.height, 'rgba(12, 16, 26, 0.92)');
        bmp.fontSize = 15;
        bmp.textColor = '#ffd83b';
        var labelMap = {
            formation: 'Formation Sub-Menu (Stubbed for later) — Press Esc to return',
            save:      'Save Sub-Menu (Stubbed for later) — Press Esc to return'
        };
        bmp.drawText(labelMap[this._activeSubPanel], 12, 5, bmp.width - 24, 24, 'center');
        bmp._setDirty();
    };

    // ================================================================
    // Exact Directional Focus & Cancel Navigation Rules
    // ================================================================
    Scene_PartyMenu.prototype._handleDirectionalMove = function(dir) {
        if (this._activeSubPanel) return;

        var key = this._currentFocusKey();

        if (key === 'status') {
            this._pendingLeftFromFormation = false;
            if (dir === 'down') {
                this._setFocusKey('item');
            } else if (dir === 'right') {
                this._setFocusKey('grid');
            }
            return;
        }

        if (key === 'grid') {
            this._pendingLeftFromFormation = false;
            if (dir === 'left') {
                this._setFocusKey('status');
            } else if (dir === 'down') {
                this._setFocusKey('item');
            }
            return;
        }

        if (key === 'item') {
            this._pendingLeftFromFormation = false;
            if (dir === 'up') {
                if (this._snakeRect && this._snakeRect.x + this._snakeRect.w * 0.5 > SCREEN_W * 0.5) {
                    this._setFocusKey('grid');
                } else {
                    this._setFocusKey('status');
                }
            } else if (dir === 'down') {
                this._setFocusKey('btn_skills');
            }
            return;
        }

        if (key === 'arrow_left') {
            this._pendingLeftFromFormation = false;
            if (dir === 'right') {
                this._setFocusKey('status');
            } else if (dir === 'down') {
                this._setFocusKey('item');
            }
            return;
        }

        if (key === 'arrow_right') {
            this._pendingLeftFromFormation = false;
            if (dir === 'left') {
                this._setFocusKey('grid');
            } else if (dir === 'down') {
                this._setFocusKey('item');
            }
            return;
        }

        if (key.indexOf('btn_') === 0) {
            if (dir === 'up') {
                this._pendingLeftFromFormation = false;
                this._setFocusKey('item');
                return;
            }
            if (dir === 'right') {
                this._pendingLeftFromFormation = false;
                if (key === 'btn_skills') this._setFocusKey('btn_formation');
                else if (key === 'btn_formation') this._setFocusKey('btn_save');
                else if (key === 'btn_save') this._setFocusKey('btn_exit');
                return;
            }
            if (dir === 'left') {
                if (key === 'btn_formation') {
                    if (this._pendingLeftFromFormation) {
                        this._pendingLeftFromFormation = false;
                        this._setFocusKey('arrow_left');
                    } else {
                        this._pendingLeftFromFormation = true;
                        this._setFocusKey('btn_skills');
                    }
                    return;
                }
                this._pendingLeftFromFormation = false;
                if (key === 'btn_save') this._setFocusKey('btn_formation');
                else if (key === 'btn_exit') this._setFocusKey('btn_save');
                return;
            }
        }
    };

    Scene_PartyMenu.prototype._activateTargetKey = function(key) {
        this._resetHoverTooltip();
        if (key === 'arrow_left') {
            this._triggerKeyFeedback('arrow_left', false);
            this._setFocusKey('arrow_left', true);
            this.cyclePartyTab(-1);
            return;
        }
        if (key === 'arrow_right') {
            this._triggerKeyFeedback('arrow_right', false);
            this._setFocusKey('arrow_right', true);
            this.cyclePartyTab(1);
            return;
        }
        if (key === 'btn_exit') {
            this._triggerKeyFeedback('btn_exit', false);
            SoundManager.playCancel();
            this.popScene();
            return;
        }

        this._triggerKeyFeedback(key, false);
        SoundManager.playOk();
        if (key === 'status') {
            this._activeSubPanel = 'status';
        } else if (key === 'grid') {
            this._activeSubPanel = 'grid';
        } else if (key === 'item') {
            this._activeSubPanel = 'item';
        } else if (key === 'btn_skills') {
            this._activeSubPanel = 'skills';
        } else if (key === 'btn_formation') {
            this._activeSubPanel = 'formation';
        } else if (key === 'btn_save') {
            this._activeSubPanel = 'save';
        }
        this._refreshSubPanelBanner();
    };

    Scene_PartyMenu.prototype._activateFocus = function() {
        this._activateTargetKey(this._currentFocusKey());
    };

    Scene_PartyMenu.prototype._activateCurrentFocus = function() {
        this._activateFocus();
    };

    Scene_PartyMenu.prototype._handleCancel = function() {
        this._resetHoverTooltip();
        if (this._activeSubPanel) {
            var returnTarget = this._lastFocusBySubPanel[this._activeSubPanel] || 'status';
            this._activeSubPanel = null;
            this._refreshSubPanelBanner();
            this._setFocusKey(returnTarget);
            SoundManager.playCancel();
            return;
        }
        SoundManager.playCancel();
        this.popScene();
    };

    // ================================================================
    // Focus Bounds, Hit-Testing, Tooltip & Two-Snake Focus Border
    // ================================================================
    Scene_PartyMenu.prototype._getFocusBounds = function() {
        var key = this._currentFocusKey();
        if (key === 'status') return this._panelBounds.status;
        if (key === 'grid')   return this._panelBounds.grid;
        if (key === 'item')   return this._panelBounds.item;

        if (key === 'arrow_left') {
            var lw = this._leftArrow._drawW * Math.abs(this._leftArrow.scale.x || 1) / ARROW_SCALE;
            var lh = this._leftArrow._drawH * Math.abs(this._leftArrow.scale.y || 1) / ARROW_SCALE;
            return {
                x: this._leftArrow.x - lw * this._leftArrow.anchor.x,
                y: this._leftArrow.y - lh * this._leftArrow.anchor.y,
                w: lw,
                h: lh
            };
        }
        if (key === 'arrow_right') {
            var rw = this._rightArrow._drawW * Math.abs(this._rightArrow.scale.x || 1) / ARROW_SCALE;
            var rh = this._rightArrow._drawH * Math.abs(this._rightArrow.scale.y || 1) / ARROW_SCALE;
            return {
                x: this._rightArrow.x - rw * this._rightArrow.anchor.x,
                y: this._rightArrow.y - rh * this._rightArrow.anchor.y,
                w: rw,
                h: rh
            };
        }

        var btn = this._findButtonByKey(key) || this._buttons[0];
        var bw = (btn ? btn._btnW : 64) * (btn && btn.scale ? btn.scale.x : 1);
        var bh = (btn ? btn._btnH : 30) * (btn && btn.scale ? btn.scale.y : 1);
        var bx = btn ? btn.x : 0;
        var by = btn ? btn.y : 0;
        return { x: bx, y: by, w: bw, h: bh };
    };

    Scene_PartyMenu.prototype._hitTestAt = function(px, py) {
        var arrowKeys = ['arrow_left', 'arrow_right'];
        for (var a = 0; a < arrowKeys.length; a++) {
            var ak = arrowKeys[a];
            var asp = (ak === 'arrow_left') ? this._leftArrow : this._rightArrow;
            if (!asp || !asp.visible) continue;
            var aw = asp._drawW;
            var ah = asp._drawH;
            var ax = asp._anchorX - aw * 0.5;
            var ay = asp._anchorY - ah * 0.5;
            if (px >= ax - ARROW_HIT_PAD && px <= ax + aw + ARROW_HIT_PAD &&
                py >= ay - ARROW_HIT_PAD && py <= ay + ah + ARROW_HIT_PAD) {
                return ak;
            }
        }

        for (var i = 0; i < this._buttons.length; i++) {
            var btn = this._buttons[i];
            if (!btn || !btn.visible) continue;
            if (px >= btn._anchorX && px <= btn._anchorX + btn._btnW &&
                py >= btn._anchorY && py <= btn._anchorY + btn._btnH) {
                return btn._keyName;
            }
        }

        var panelKeys = ['status', 'grid', 'item'];
        for (var p = 0; p < panelKeys.length; p++) {
            var pk = panelKeys[p];
            if (this._isTargetPoppedOut(pk)) continue;
            var pb = this._panelBounds[pk];
            if (px >= pb.x && px <= pb.x + pb.w &&
                py >= pb.y && py <= pb.y + pb.h) {
                return pk;
            }
        }

        return null;
    };

    Scene_PartyMenu.prototype._formatTooltipText = function(key) {
        var actor = this.currentActor();
        var name = actor ? actor.name() : 'Party';
        if (key === 'status') return name + ' · Party Status';
        if (key === 'grid') return name + ' · Relic Grid';
        if (key === 'item') return 'Inventory · Items';
        if (key === 'arrow_left') return 'Previous Member';
        if (key === 'arrow_right') return 'Next Member';
        if (key === 'btn_skills') return name + ' · Skills';
        if (key === 'btn_formation') return 'Party Formation';
        if (key === 'btn_save') return 'Save Game';
        if (key === 'btn_exit') return 'Return to Field';
        return '';
    };

    Scene_PartyMenu.prototype._renderTooltip = function(text, px, py) {
        if (!text) {
            this._tooltipSpr.visible = false;
            return;
        }
        var renderKey = text + '|' + Math.round(px) + '|' + Math.round(py);
        if (this._tooltipSpr.visible && this._tooltipRenderKey === renderKey) {
            this._tooltipSpr.opacity = Math.round(this._tooltipOpacity);
            return;
        }
        this._tooltipRenderKey = renderKey;
        var bmp = this._tooltipBmp;
        var textW = dogicaTextWidth(text, TOOLTIP_FONT_SIZE);
        var boxW = Math.max(40, textW + 16);
        var boxH = Math.max(22, TOOLTIP_FONT_SIZE + 8);

        if (bmp.width !== boxW || bmp.height !== boxH) {
            bmp = new Bitmap(boxW, boxH);
            this._tooltipBmp = bmp;
            this._tooltipSpr.bitmap = bmp;
        }
        bmp.clear();
        bmp.fillRect(0, 0, boxW, boxH, 'rgba(10, 15, 24, 0.95)');
        bmp.fillRect(0, 0, boxW, 1, '#ffd83b');
        bmp.fillRect(0, boxH - 1, boxW, 1, '#ffd83b');
        bmp.fillRect(0, 0, 1, boxH, '#ffd83b');
        bmp.fillRect(boxW - 1, 0, 1, boxH, '#ffd83b');

        bmp.fontSize = TOOLTIP_FONT_SIZE;
        bmp.textColor = '#ffffff';
        bmp.outlineColor = 'rgba(0, 0, 0, 0.9)';
        bmp.outlineWidth = 2;
        bmp.drawText(text, 8, 2, boxW - 16, boxH - 4, 'center');
        bmp._setDirty();

        var tx = Math.max(8, Math.min(SCREEN_W - boxW - 8, Math.round(px + 10)));
        var ty = Math.max(8, Math.min(SCREEN_H - boxH - 8, Math.round(py - boxH - 6)));
        this._tooltipSpr.x = tx;
        this._tooltipSpr.y = ty;
        this._tooltipSpr.opacity = Math.round(this._tooltipOpacity);
        this._tooltipSpr.visible = true;
    };

    Scene_PartyMenu.prototype._updateHoverTooltip = function() {
        if (this._activeSubPanel) {
            this._resetHoverTooltip();
            return;
        }
        var pos = this._getCursorXY();
        var hovered = this._hitTestAt(pos.x, pos.y);
        if (!hovered) {
            this._hoverKey = '';
            this._resetHoverTooltip();
            return;
        }
        if (hovered !== this._hoverKey) {
            this._hoverKey = hovered;
            this._resetHoverTooltip();
            return;
        }

        this._hoverFrames += 1;
        var elapsedMs = nowMs() - this._hoverStartMs;
        if (!this._tooltipVisible && (elapsedMs >= TOOLTIP_HOVER_MS || this._hoverFrames >= TOOLTIP_HOVER_FRAMES)) {
            this._tooltipText = this._formatTooltipText(hovered);
            this._tooltipVisible = true;
        }
        if (this._tooltipVisible) {
            this._tooltipOpacity = Math.min(255, this._tooltipOpacity + 255 / TIME_FAST_FRAMES);
            this._renderTooltip(this._tooltipText, pos.x, pos.y);
        }
    };

    Scene_PartyMenu.prototype._updateMouseInput = function() {
        if (this._activeSubPanel || typeof TouchInput === 'undefined' || !TouchInput) return;

        var cursor = this._getCursorXY();
        var mx = cursor.x;
        var my = cursor.y;
        var moved = (mx !== this._lastMouseX || my !== this._lastMouseY || (TouchInput.isMoved && TouchInput.isMoved()));
        this._lastMouseX = mx;
        this._lastMouseY = my;

        if (moved) {
            var hovered = this._hitTestAt(mx, my);
            if (hovered && hovered !== this._currentFocusKey()) {
                this._setFocusKey(hovered, false);
            }
        }

        if (TouchInput.isTriggered()) {
            this._resetHoverTooltip();
            var clicked = this._hitTestAt(mx, my);
            if (clicked) {
                if (TouchInput._triggered !== undefined) TouchInput._triggered = false;
                if (TouchInput._released !== undefined) TouchInput._released = false;
                this._activateTargetKey(clicked);
            }
        }
    };

    Scene_PartyMenu.prototype._syncArrowSprite = function(spr, focused) {
        var useCustom = this._arrowSheetBmp && this._arrowSheetBmp.isReady() &&
                        this._arrowSheetBmp.width > 0 && this._arrowSheetBmp.height > 0;
        var srcBmp = useCustom ? this._arrowSheetBmp : this._arrowFallbackBmp;
        var sw = useCustom ? this._arrowSheetBmp.width : ARROW_SRC_W;
        var sh = useCustom ? this._arrowSheetBmp.height : ARROW_SRC_H;

        spr.bitmap = srcBmp;
        spr.setFrame(0, 0, sw, sh);

        var breatheWave = Math.sin(this._pulseTick * ARROW_BREATHE_SPD);
        var focusBoost = focused ? 0.10 : 0;
        var mag = spr._baseScale + focusBoost + breatheWave * ARROW_BREATHE_SCALE;

        spr.scale.x = spr._dirSign * mag;
        spr.scale.y = mag;
        var arrowTone = focused ? HOVER_TONE : 0;
        if (spr.setColorTone && spr._lastDoctrineTone !== arrowTone) {
            spr._lastDoctrineTone = arrowTone;
            spr.setColorTone([arrowTone, arrowTone, arrowTone, 0]);
        }
        spr.opacity = Math.max(120, Math.min(255, Math.round(
            (focused ? 255 : 225) + breatheWave * ARROW_BREATHE_ALPHA
        )));

        if (spr._vibrateFrames > 0) {
            spr._vibrateFrames--;
            var decay = spr._vibrateFrames / Math.max(1, BTN_VIBRATE_FRAMES);
            var step = BTN_VIBRATE_FRAMES - spr._vibrateFrames;
            var dir = (step % 2 === 0) ? 1 : -1;
            spr.x = Math.round(spr._anchorX + dir * BTN_VIBRATE_AMP_X * decay);
            spr.y = Math.round(spr._anchorY - (focused ? HOVER_LIFT_Y : 0) +
                Math.abs(decay) * BTN_VIBRATE_AMP_Y * 0.5);
        } else {
            spr.x = spr._anchorX;
            spr.y = spr._anchorY - (focused ? HOVER_LIFT_Y : 0);
        }
    };

    Scene_PartyMenu.prototype._updateArrowsAndButtons = function() {
        var focusKey = this._currentFocusKey();
        this._syncArrowSprite(this._leftArrow, !this._activeSubPanel && focusKey === 'arrow_left');
        this._syncArrowSprite(this._rightArrow, !this._activeSubPanel && focusKey === 'arrow_right');

        for (var i = 0; i < this._buttons.length; i++) {
            var b = this._buttons[i];
            b.setFocused(!this._activeSubPanel && focusKey === b._keyName);
        }
    };

    Scene_PartyMenu.prototype._snakePointAtDistance = function(dist, w, h, thick) {
        var perim = Math.max(4, 2 * (w + h));
        var d = ((dist % perim) + perim) % perim;
        var spanX = Math.max(1, w - thick);
        var spanY = Math.max(1, h - thick);

        if (d < w) {
            return { x: Math.min(spanX, Math.floor(d)), y: 0 };
        }
        d -= w;

        if (d < h) {
            return { x: spanX, y: Math.min(spanY, Math.floor(d)) };
        }
        d -= h;

        if (d < w) {
            return { x: Math.max(0, Math.min(spanX, w - 1 - Math.floor(d))), y: spanY };
        }
        d -= w;

        return { x: 0, y: Math.max(0, Math.min(spanY, h - 1 - Math.floor(d))) };
    };

    Scene_PartyMenu.prototype._drawSingleSnake = function(ctx, startDist, w, h, thick, headRgb, tailRgb) {
        var perim = Math.max(4, 2 * (w + h));
        var len = Math.max(1, Math.min(SNAKE_LENGTH, Math.floor(perim * 0.45)));

        for (var s = 0; s < len; s++) {
            var frac = len > 1 ? (s / (len - 1)) : 0;
            var alpha = SNAKE_MAX_ALPHA + (SNAKE_MIN_ALPHA - SNAKE_MAX_ALPHA) * frac;
            var r = Math.round(headRgb.r + (tailRgb.r - headRgb.r) * frac);
            var g = Math.round(headRgb.g + (tailRgb.g - headRgb.g) * frac);
            var b = Math.round(headRgb.b + (tailRgb.b - headRgb.b) * frac);

            var pt = this._snakePointAtDistance(startDist - s, w, h, thick);
            ctx.fillStyle = 'rgba(' + r + ',' + g + ',' + b + ',' + alpha.toFixed(3) + ')';
            ctx.fillRect(pt.x, pt.y, thick, thick);
        }
    };

    Scene_PartyMenu.prototype._updateSnakeCursor = function() {
        var key = this._currentFocusKey();
        if (this._activeSubPanel || this._isTargetPoppedOut(key)) {
            this._snakeSprite.visible = false;
            return;
        }

        var b = this._getFocusBounds();
        if (!this._snakeRect.init) {
            this._snakeRect.x = b.x;
            this._snakeRect.y = b.y;
            this._snakeRect.w = b.w;
            this._snakeRect.h = b.h;
            this._snakeRect.init = true;
        } else {
            this._snakeRect.x += (b.x - this._snakeRect.x) * 0.36;
            this._snakeRect.y += (b.y - this._snakeRect.y) * 0.36;
            this._snakeRect.w += (b.w - this._snakeRect.w) * 0.36;
            this._snakeRect.h += (b.h - this._snakeRect.h) * 0.36;
        }

        var targetRgb = (key.indexOf('btn_') === 0) ? SNAKE_ACCENT_RGB : SNAKE_HEAD_RGB;
        this._curSnakeRgb.r += (targetRgb.r - this._curSnakeRgb.r) * COLOR_LERP_SPD;
        this._curSnakeRgb.g += (targetRgb.g - this._curSnakeRgb.g) * COLOR_LERP_SPD;
        this._curSnakeRgb.b += (targetRgb.b - this._curSnakeRgb.b) * COLOR_LERP_SPD;

        var thick = Math.max(1, Math.round(SNAKE_THICKNESS));
        var bw = Math.max(12, Math.round(this._snakeRect.w + SNAKE_PAD * 2));
        var bh = Math.max(12, Math.round(this._snakeRect.h + SNAKE_PAD * 2));

        var bmp = this._snakeSprite.bitmap;
        if (!bmp || bmp.width !== bw || bmp.height !== bh) {
            this._snakeSprite.bitmap = new Bitmap(bw, bh);
            bmp = this._snakeSprite.bitmap;
        }
        bmp.clear();

        var perim = Math.max(4, 2 * (bw + bh));
        this._snakeHeadDist = (this._snakeHeadDist + SNAKE_SPEED) % perim;
        var tailRgb = desaturateRgb(this._curSnakeRgb, SNAKE_TAIL_DESAT, SNAKE_TAIL_DARKEN);

        var ctx = bmp._context;
        ctx.save();
        this._drawSingleSnake(ctx, this._snakeHeadDist, bw, bh, thick, this._curSnakeRgb, tailRgb);
        this._drawSingleSnake(ctx, this._snakeHeadDist + perim * 0.5, bw, bh, thick, this._curSnakeRgb, tailRgb);
        ctx.restore();
        bmp._setDirty();

        this._snakeSprite.visible = true;
        this._snakeSprite.x = Math.round(this._snakeRect.x - SNAKE_PAD);
        this._snakeSprite.y = Math.round(this._snakeRect.y - SNAKE_PAD);
    };

    Scene_PartyMenu.prototype._pollTabKeys = function() {
        if (Input.isTriggered('pageup')) {
            this.cyclePartyTab(-1);
            return;
        }
        if (Input.isTriggered('pagedown')) {
            this.cyclePartyTab(1);
            return;
        }
        if (Input._currentState) {
            if (Input._currentState[KEY_LEFT_TAB] && !this._prevLeftTabHeld) {
                this.cyclePartyTab(-1);
            }
            if (Input._currentState[KEY_RIGHT_TAB] && !this._prevRightTabHeld) {
                this.cyclePartyTab(1);
            }
            this._prevLeftTabHeld = !!Input._currentState[KEY_LEFT_TAB];
            this._prevRightTabHeld = !!Input._currentState[KEY_RIGHT_TAB];
        }
    };


    Scene_PartyMenu.prototype._updateSubViewGrayscale = function() {
        var active = this._activeSubPanel === 'item' ||
            this._activeSubPanel === 'skills' ||
            this._activeSubPanel === 'status';
        if (this._subViewGrayProgress == null) this._subViewGrayProgress = 0;
        if (active && this._subViewGrayProgress < 1) {
            this._subViewGrayProgress = Math.min(1, this._subViewGrayProgress + 1 / 12);
        } else if (!active && this._subViewGrayProgress > 0) {
            this._subViewGrayProgress = Math.max(0, this._subViewGrayProgress - 1 / 12);
        }
        var progress = this._subViewGrayProgress;
        var amount = active ? 1 - Math.pow(1 - progress, 3) : progress * progress * progress;
        this._subViewGrayAmount = amount;
        if (!(window.PIXI && PIXI.GrayFilter)) return;
        var foreground = [];
        if (this._itemSubView && this._itemSubView._root) foreground.push(this._itemSubView._root);
        if (this._skillsSubView && this._skillsSubView._rootLayer) foreground.push(this._skillsSubView._rootLayer);
        if (this._statusSubView && this._statusSubView._rootLayer) foreground.push(this._statusSubView._rootLayer);
        for (var i = 0; i < this.children.length; i++) {
            var child = this.children[i];
            if (!child || foreground.indexOf(child) >= 0) continue;
            if (!child._partySubViewGrayFilter) {
                child._partySubViewGrayFilter = new PIXI.GrayFilter();
                if (window.PIXI && PIXI.Rectangle) child.filterArea = new PIXI.Rectangle(0, 0, Graphics.width, Graphics.height);
                var filters = Array.isArray(child.filters) ? child.filters.slice() : [];
                filters.push(child._partySubViewGrayFilter);
                child.filters = filters;
                child._partySubViewGrayLast = -1;
            }
            if (child._partySubViewGrayLast !== amount) {
                child._partySubViewGrayLast = amount;
                child._partySubViewGrayFilter.gray = amount;
            }
        }
    };

    Scene_PartyMenu.prototype.update = function() {
        Scene_Base.prototype.update.call(this);
        this._pulseTick++;

        var curGold = ($gameParty && typeof $gameParty.gold === 'function') ? $gameParty.gold() : 0;
        var coinReady = !!(this._coinBmp && this._coinBmp.isReady() && this._coinBmp.width > 0);
        if (curGold !== this._lastGold || coinReady !== this._lastCoinReady) {
            this._refreshGoldHud();
        }

        if (this._openProgress < 1) {
            this._openProgress = Math.min(1, this._openProgress + PAGE_TRANS_SPEED);
        }

        if (typeof TouchInput !== 'undefined' && TouchInput && TouchInput.wheelY) {
            this._handleWheelScroll(TouchInput.wheelY > 0 ? 1 : -1);
        }

        this._pollTabKeys();

        if (Input.isTriggered('cancel') || TouchInput.isCancelled()) {
            this._handleCancel();
            return;
        }

        if (!this._activeSubPanel) {
            var moved = false;
            if (Input.isRepeated('up'))         { this._handleDirectionalMove('up'); moved = true; }
            else if (Input.isRepeated('down'))  { this._handleDirectionalMove('down'); moved = true; }
            else if (Input.isRepeated('left'))  { this._handleDirectionalMove('left'); moved = true; }
            else if (Input.isRepeated('right')) { this._handleDirectionalMove('right'); moved = true; }

            if (!moved) {
                this._updateMouseInput();
                if (Input.isTriggered('ok')) {
                    this._activateCurrentFocus();
                    if (!this._activeSubPanel) return;
                }
            }
        }

        this._updateWindowPopoutsAndDimming();
        this._updateArrowsAndButtons();
        this._updateSnakeCursor();
        this._updateHoverTooltip();
        this._applyOpenAnimation(this._openProgress);
        this._updateSubViewGrayscale();
    };

    // Map menu call (ESC / X / right-click cancel) opens the party
    // menu instead of the default MV Scene_Menu.
    Scene_Map.prototype.callMenu = function() {
        SoundManager.playOk();
        SceneManager.push(Scene_PartyMenu);
        $gameTemp.clearDestination();
        if (this._mapNameWindow) this._mapNameWindow.hide();
        this._waitCount = 2;
    };

    window.Scene_PartyMenu = Scene_PartyMenu;
    window.Sprite_PartyNineSlice = Sprite_PartyNineSlice;
    window.Sprite_ThreeSliceButton = Sprite_ThreeSliceButton;
})();