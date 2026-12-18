/*:
 * @plugindesc v1.2 Phase 2 Scene_PartyMenu: Dedicated sprite-driven party scene with 9-slice windows, tiled 3-slice buttons, breathing arrow.png tabs, 2px chasing snake focus, top-right coin HUD, and full mouse support.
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
    var BOTTOM_Y        = SCREEN_H - BOTTOM_MARGIN_Y - BTN_RENDER_H;
    var TOP_Y           = Math.max(8, Math.floor((BOTTOM_Y - (STATUS_H + SECTION_GAP_Y + ITEM_H)) * 0.5));

    // Open animation tuning
    var OPEN_SLIDE_Y    = 14;

    // Doctrine S19/S20: one timing scale (100/200/400ms at 60fps) and one
    // easing family for all menu motion. S1: no linear UI motion.
    var TIME_FAST_FRAMES     = 6;   // 100ms
    var TIME_STANDARD_FRAMES = 12;  // 200ms
    var TIME_EMPHASIS_FRAMES = 24;  // 400ms
    var STAGGER_FRAMES       = 3;   // Doctrine S2: ~50ms grouped-entrance offset
    var HOVER_LIFT_PX        = 2;   // Doctrine S7
    var HOVER_BRIGHTNESS     = 13;  // Doctrine S7: +5% of 255, via color tone
    var PRESS_DEPTH_PX       = 3;   // Doctrine S6: 2-4px press depth

    function clamp01(v) { return Math.max(0, Math.min(1, v)); }
    function easeOutCubic(v) { var p = clamp01(v); return 1 - Math.pow(1 - p, 3); }
    function easeInCubic(v) { var p = clamp01(v); return p * p * p; }
    function easeInOutCubic(v) {
        var p = clamp01(v);
        return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
    }
    // Doctrine S3: small overshoot reserved for confirm settle.
    function easeOutBack(v) {
        var p = clamp01(v);
        var c = 1.70158;
        return 1 + (c + 1) * Math.pow(p - 1, 3) + c * Math.pow(p - 1, 2);
    }

    // Two chasing snakes selection highlight (2px thick, clean transparent track)
    var SNAKE_THICKNESS   = 2;
    var SNAKE_LENGTH      = 100;
    var SNAKE_SPEED       = 2.4;
    var SNAKE_PAD         = 0;
    var SNAKE_HEAD_RGB    = { r: 255, g: 216, b: 59 };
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
        // Doctrine S6/S7/S10 interaction state
        this._hoverAmt = 0;
        this._pressAmt = 0;
        this._pressed = false;
        this._pressT = 0;
        this._restY = null;
        this._entranceAlpha = 1;
        this._entranceOffsetY = 0;
        this._shadowBmp = new Bitmap(64, 8);
        this._shadowSpr = new Sprite(this._shadowBmp);
        this.addChild(this._shadowSpr);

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

    Sprite_ThreeSliceButton.prototype.computeRequiredRepeats = function() {
        var probe = new Bitmap(240, BTN_RENDER_H);
        probe.fontSize = BTN_FONT_SIZE;
        var textW = Math.ceil(probe.measureTextWidth(this._label));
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

    // Doctrine S6: press state, driven by mouse hold or confirm pulse.
    Sprite_ThreeSliceButton.prototype.setPressed = function(flag) {
        this._pressed = !!flag;
    };

    Sprite_ThreeSliceButton.prototype.triggerPress = function() {
        this._pressT = 1;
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
        var bmp = this._labelBmp;
        if (bmp.width !== this._btnW || bmp.height !== this._btnH) {
            bmp.resize(this._btnW, this._btnH);
        }
        bmp.clear();
        bmp.fontSize = BTN_FONT_SIZE;
        bmp.textColor = this._enabled ? '#ffffff' : '#9aa2b2';
        bmp.outlineColor = 'rgba(0, 0, 0, 0.85)';
        bmp.outlineWidth = 2;
        bmp.drawText(this._label, 0, Math.round(BTN_TEXT_OFFSET_Y), this._btnW, this._btnH, 'center');
        if (!this._enabled) {
            // Doctrine S10: disabled is marked by a strike line, not color alone.
            var tw = Math.round(bmp.measureTextWidth(this._label));
            bmp.fillRect(Math.round((this._btnW - tw) * 0.5), Math.round(this._btnH * 0.52),
                         tw, 1, 'rgba(154, 162, 178, 0.8)');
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
        if (this._restY === null) this._restY = this.y;
        // Doctrine S7/S16: hover response starts this frame, eases to lift.
        var hoverTarget = (this._enabled && this._focused) ? 1 : 0;
        this._hoverAmt += (hoverTarget - this._hoverAmt) * 0.45;
        if (Math.abs(hoverTarget - this._hoverAmt) < 0.01) this._hoverAmt = hoverTarget;
        // Doctrine S6: press depth with spring release (S3 settle).
        if (this._pressT > 0) this._pressT = Math.max(0, this._pressT - 1 / TIME_FAST_FRAMES);
        var pressTarget = this._pressed ? 1 : 0;
        this._pressAmt += (pressTarget - this._pressAmt) * 0.55;
        if (Math.abs(pressTarget - this._pressAmt) < 0.01) this._pressAmt = pressTarget;
        var pressCurve = Math.max(this._pressAmt, Math.sin(this._pressT * Math.PI));
        var lift = easeOutCubic(this._hoverAmt) * HOVER_LIFT_PX;
        var depth = pressCurve * PRESS_DEPTH_PX;
        // P2: resting position rounded; no fractional shimmer at rest.
        this.y = Math.round(this._restY - lift + depth + this._entranceOffsetY);
        if (this.setColorTone) {
            var tone = Math.round(HOVER_BRIGHTNESS * easeOutCubic(this._hoverAmt) * (1 - pressCurve * 0.5));
            this.setColorTone([tone, tone, tone, 0]);
        }
        // Doctrine S6: shadow shrinks as the button depresses.
        if (this._shadowBmp.width !== this._btnW) {
            this._shadowBmp.resize(this._btnW, 8);
            this._shadowBmp.clear();
            this._shadowBmp.fillRect(4, 2, Math.max(0, this._btnW - 8), 4, 'rgba(0, 0, 0, 0.55)');
            this._shadowBmp._setDirty();
        }
        this._shadowSpr.x = 0;
        this._shadowSpr.y = this._btnH - 2 + Math.round(lift - depth);
        this._shadowSpr.opacity = Math.round(150 * (1 - pressCurve * 0.6) * this._entranceAlpha);
        this.opacity = Math.round((this._enabled ? (this._focused ? 255 : 228) : 130) * this._entranceAlpha);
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
        this._activeSubPanel = null; // null | 'status' | 'grid' | 'item' | 'skills' | 'formation' | 'save'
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
        this._entranceT = 0;        // Doctrine S2 staggered entrance clock
        this._entranceDone = false;
        this._tabSlideT = 1;        // Doctrine S18 tab content travel
        this._tabSlideDir = 1;
        this._bannerT = 1;          // Doctrine S18 banner slide
        this._pressPanelKey = null; // Doctrine S3/S6 panel confirm pulse
        this._pressPanelT = 0;
        this._snakeHeadDist = 0;
        this._lastGold = null;
        this._lastMouseX = (typeof TouchInput !== 'undefined' && TouchInput) ? TouchInput.x : -1;
        this._lastMouseY = (typeof TouchInput !== 'undefined' && TouchInput) ? TouchInput.y : -1;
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
        this._registerEntranceItems();
        this._applyOpenAnimation(0);
        this._applyEntrance();
        this._refreshAll();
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
        this._statusPanel.x = rowLeft;
        this._statusPanel.y = TOP_Y;
        this._statusPanel.setSize(STATUS_W, STATUS_H);
        this._contentRoot.addChild(this._statusPanel);

        this._statusContentBmp = new Bitmap(STATUS_W - 24, STATUS_H - 24);
        this._statusContentSpr = new Sprite(this._statusContentBmp);
        this._statusContentSpr.x = rowLeft + 12;
        this._statusContentSpr.y = TOP_Y + 12;
        this._contentRoot.addChild(this._statusContentSpr);

        // Grid Window (top-right, uses grid_window.png)
        var gridLeft = rowLeft + STATUS_W + PANEL_GAP_X;
        this._gridPanel = new Sprite_PartyNineSlice('grid_window', 'grid');
        this._gridPanel.x = gridLeft;
        this._gridPanel.y = TOP_Y;
        this._gridPanel.setSize(GRID_W, GRID_H);
        this._contentRoot.addChild(this._gridPanel);

        this._gridPreviewBmp = new Bitmap(GRID_W - 24, GRID_H - 24);
        this._gridPreviewSpr = new Sprite(this._gridPreviewBmp);
        this._gridPreviewSpr.x = gridLeft + 12;
        this._gridPreviewSpr.y = TOP_Y + 12;
        this._contentRoot.addChild(this._gridPreviewSpr);

        // Item Window (middle full-width, uses item_window.png)
        var itemY = TOP_Y + STATUS_H + SECTION_GAP_Y;
        this._itemPanel = new Sprite_PartyNineSlice('item_window', 'item');
        this._itemPanel.x = rowLeft;
        this._itemPanel.y = itemY;
        this._itemPanel.setSize(ITEM_W, ITEM_H);
        this._contentRoot.addChild(this._itemPanel);

        this._itemPreviewBmp = new Bitmap(ITEM_W - 24, ITEM_H - 24);
        this._itemPreviewSpr = new Sprite(this._itemPreviewBmp);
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
        this._leftArrow.x = Math.max(Math.ceil(drawW * 0.5) + 4, Math.floor(this._panelBounds.status.x * 0.5));
        this._leftArrow.y = midY;
        this._leftArrow._baseScale = ARROW_SCALE;
        this._leftArrow._dirSign = 1; // arrow.png points left natively
        this._leftArrow._drawW = drawW;
        this._leftArrow._drawH = drawH;
        this._contentRoot.addChild(this._leftArrow);

        var rightSpaceStart = this._panelBounds.grid.x + this._panelBounds.grid.w;
        this._rightArrow = new Sprite();
        this._rightArrow.anchor.x = 0.5;
        this._rightArrow.anchor.y = 0.5;
        this._rightArrow.x = Math.min(SCREEN_W - Math.ceil(drawW * 0.5) - 4,
                                      rightSpaceStart + Math.floor((SCREEN_W - rightSpaceStart) * 0.5));
        this._rightArrow.y = midY;
        this._rightArrow._baseScale = ARROW_SCALE;
        this._rightArrow._dirSign = -1; // Flipped horizontally to point right
        this._rightArrow._drawW = drawW;
        this._rightArrow._drawH = drawH;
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
            b.x = startX + j * (equalW + BTN_GAP_X);
            b.y = BOTTOM_Y;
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

        var bmp = this._goldTextBmp;
        bmp.clear();
        bmp.fontSize = 18;
        bmp.textColor = '#ffd83b';
        bmp.outlineColor = 'rgba(0, 0, 0, 0.88)';
        bmp.outlineWidth = 3;

        var label = String(gold);
        var textW = Math.min(bmp.width - 8, Math.max(12, Math.round(bmp.measureTextWidth(label))));
        bmp.drawText(label, 0, 0, bmp.width, bmp.height, 'right');
        bmp._setDirty();

        this._goldCoinSpr.bitmap = coinBmp;
        if (coinBmp) {
            this._goldCoinSpr.setFrame(0, 0, coinBmp.width, coinBmp.height);
        }

        var totalW = textW + GOLD_HUD_COIN_GAP + coinW;
        var rowH = Math.max(bmp.height, coinH);

        this._goldHudContainer.x = Math.round(SCREEN_W - GOLD_HUD_RIGHT_MARGIN - totalW);
        this._goldHudContainer.y = Math.round(GOLD_HUD_TOP_MARGIN);

        this._goldTextSpr.x = Math.round(-(bmp.width - textW));
        this._goldTextSpr.y = Math.round((rowH - bmp.height) * 0.5);

        this._goldCoinSpr.x = Math.round(textW + GOLD_HUD_COIN_GAP);
        this._goldCoinSpr.y = Math.round((rowH - coinH) * 0.5);

        this._lastGold = gold;
        this._lastCoinReady = !!useCustomCoin;
    };

    Scene_PartyMenu.prototype._createSnakeCursor = function() {
        this._snakeSprite = new Sprite(new Bitmap(64, 32));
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

    // Doctrine S2/S18: grouped elements enter staggered; tab switches and
    // panel confirms reuse the same offset registry so elements travel.
    Scene_PartyMenu.prototype._registerEntranceItems = function() {
        var groups = [
            { sprs: [this._statusPanel, this._statusContentSpr], content: this._statusContentSpr, key: 'status' },
            { sprs: [this._gridPanel, this._gridPreviewSpr], content: this._gridPreviewSpr, key: 'grid' },
            { sprs: [this._itemPanel, this._itemPreviewSpr], content: this._itemPreviewSpr, key: 'item' },
            { sprs: [this._leftArrow], key: 'arrow_left' },
            { sprs: [this._rightArrow], key: 'arrow_right' },
            { sprs: [this._goldHudContainer], key: 'gold' }
        ];
        for (var i = 0; i < this._buttons.length; i++) {
            groups.push({ sprs: [this._buttons[i]], key: this._buttons[i]._keyName, button: this._buttons[i] });
        }
        this._entranceItems = [];
        for (var g = 0; g < groups.length; g++) {
            var item = groups[g];
            item.delay = g * STAGGER_FRAMES;
            item.rest = [];
            for (var s = 0; s < item.sprs.length; s++) {
                item.rest.push({ x: item.sprs[s].x, y: item.sprs[s].y });
            }
            this._entranceItems.push(item);
        }
    };

    Scene_PartyMenu.prototype._applyEntrance = function() {
        if (!this._entranceItems) return;
        var tabEased = easeOutCubic(this._tabSlideT);
        var tabOffsetX = Math.round(this._tabSlideDir * 14 * (1 - tabEased));
        for (var g = 0; g < this._entranceItems.length; g++) {
            var item = this._entranceItems[g];
            var local = clamp01((this._entranceT - item.delay) / TIME_STANDARD_FRAMES);
            var eased = easeOutCubic(local);
            var offsetY = Math.round((1 - eased) * 10);
            // Doctrine S3/S6: confirm pulse depresses the activated panel.
            if (this._pressPanelKey === item.key && this._pressPanelT > 0) {
                offsetY += Math.round(Math.sin(this._pressPanelT * Math.PI) * PRESS_DEPTH_PX);
            }
            for (var s = 0; s < item.sprs.length; s++) {
                var spr = item.sprs[s];
                var rest = item.rest[s];
                var extraX = (spr === item.content) ? tabOffsetX : 0;
                if (item.button) {
                    spr._entranceOffsetY = offsetY;
                    spr._entranceAlpha = eased;
                } else {
                    // Doctrine S7: focused arrow lifts 2px above its rest line.
                    var arrowLift = spr._focusAmt ? Math.round(HOVER_LIFT_PX * easeOutCubic(spr._focusAmt)) : 0;
                    spr.x = Math.round(rest.x + extraX);
                    spr.y = Math.round(rest.y + offsetY - arrowLift);
                    if (item.key !== 'arrow_left' && item.key !== 'arrow_right') {
                        spr.opacity = Math.round(255 * eased);
                    } else {
                        spr._entranceAlpha = eased;
                    }
                }
            }
        }
        var total = (this._entranceItems.length - 1) * STAGGER_FRAMES + TIME_STANDARD_FRAMES;
        this._entranceDone = this._entranceT >= total;
    };

    // Doctrine S5/S16: any input finishes the entrance immediately.
    Scene_PartyMenu.prototype._skipEntrance = function() {
        if (this._entranceDone) return;
        this._entranceT = 999;
        this._openProgress = 1;
        this._applyOpenAnimation(1);
        this._applyEntrance();
    };

    Scene_PartyMenu.prototype._applyOpenAnimation = function(progress) {
        var p = Math.max(0, Math.min(1, progress));
        var eased = easeOutCubic(p); // Doctrine S20 shared easing family
        var scale = 0.96 + 0.04 * eased;
        this._contentRoot.opacity = Math.round(255 * eased);
        this._contentRoot.scale.x = scale;
        this._contentRoot.scale.y = scale;
        this._contentRoot.x = Math.round((SCREEN_W * (1 - scale)) * 0.5);
        this._contentRoot.y = Math.round((SCREEN_H * (1 - scale)) * 0.5 + (1 - eased) * OPEN_SLIDE_Y);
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
        this._tabSlideDir = delta >= 0 ? 1 : -1;
        this._tabSlideT = 0;
        SoundManager.playCursor(); // Doctrine S9: paired with content travel
        this._refreshAll();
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
                // Doctrine S10: selection marked by an accent bar, not color alone.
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
        var startY = ITEM_PREVIEW_PAD_Y; // Shifted up now that header text is removed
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

            // Top-left quantity inside icon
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
        var bmp = this._subPanelBanner.bitmap;
        bmp.clear();
        if (!this._activeSubPanel) {
            this._subPanelBanner.visible = false;
            this._bannerT = 0;
            return;
        }
        if (!this._subPanelBanner.visible) this._bannerT = 0;
        this._subPanelBanner.visible = true;
        bmp.fillRect(0, 0, bmp.width, bmp.height, 'rgba(12, 16, 26, 0.92)');
        bmp.fontSize = 15;
        bmp.textColor = '#ffd83b';
        var labelMap = {
            status:    'Status Sub-View (Phase 3) — Press Esc to return',
            grid:      'Relic Grid Sub-View (Phase 4) — Press Esc to return',
            item:      'Item Grid Sub-View (Phase 3) — Press Esc to return',
            skills:    'Menu Skills Sub-View (Phase 3) — Press Esc to return',
            formation: 'Formation Sub-Menu (Stubbed for later) — Press Esc to return',
            save:      'Save Sub-Menu (Stubbed for later) — Press Esc to return'
        };
        bmp.drawText(labelMap[this._activeSubPanel] || this._activeSubPanel, 12, 5, bmp.width - 24, 24, 'center');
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
        if (key === 'arrow_left') {
            this._setFocusKey('arrow_left', true);
            this.cyclePartyTab(-1);
            return;
        }
        if (key === 'arrow_right') {
            this._setFocusKey('arrow_right', true);
            this.cyclePartyTab(1);
            return;
        }
        if (key === 'btn_exit') {
            SoundManager.playCancel();
            this.popScene();
            return;
        }

        SoundManager.playOk(); // Doctrine S9
        // Doctrine S3/S6: confirm depresses the activated element, then settles.
        for (var bi = 0; bi < this._buttons.length; bi++) {
            if (this._buttons[bi]._keyName === key) this._buttons[bi].triggerPress();
        }
        if (key === 'status' || key === 'grid' || key === 'item') {
            this._pressPanelKey = key;
            this._pressPanelT = 1;
        }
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

    Scene_PartyMenu.prototype._activateCurrentFocus = function() {
        this._activateTargetKey(this._currentFocusKey());
    };

    Scene_PartyMenu.prototype._handleCancel = function() {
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
    // Mouse Hit-Testing, Arrows & Two-Snake Focus Border (2px thick)
    // ================================================================
    Scene_PartyMenu.prototype._getFocusTargetBounds = function(key) {
        if (key === 'status') return this._panelBounds.status;
        if (key === 'grid')   return this._panelBounds.grid;
        if (key === 'item')   return this._panelBounds.item;

        if (key === 'arrow_left') {
            var lw = this._leftArrow._drawW;
            var lh = this._leftArrow._drawH;
            return {
                x: Math.round(this._leftArrow.x - lw * 0.5),
                y: Math.round(this._leftArrow.y - lh * 0.5),
                w: lw,
                h: lh
            };
        }
        if (key === 'arrow_right') {
            var rw = this._rightArrow._drawW;
            var rh = this._rightArrow._drawH;
            return {
                x: Math.round(this._rightArrow.x - rw * 0.5),
                y: Math.round(this._rightArrow.y - rh * 0.5),
                w: rw,
                h: rh
            };
        }

        var btnIdx = 0;
        if (key === 'btn_formation') btnIdx = 1;
        else if (key === 'btn_save') btnIdx = 2;
        else if (key === 'btn_exit') btnIdx = 3;
        var btn = this._buttons[btnIdx];
        return btn ? { x: btn.x, y: btn.y, w: btn._btnW, h: btn._btnH } : { x: 0, y: 0, w: 64, h: 30 };
    };

    Scene_PartyMenu.prototype._hitTestTargetAt = function(px, py) {
        // Arrows first (with generous hit padding)
        var arrowKeys = ['arrow_left', 'arrow_right'];
        for (var a = 0; a < arrowKeys.length; a++) {
            var ab = this._getFocusTargetBounds(arrowKeys[a]);
            if (px >= ab.x - ARROW_HIT_PAD && px <= ab.x + ab.w + ARROW_HIT_PAD &&
                py >= ab.y - ARROW_HIT_PAD && py <= ab.y + ab.h + ARROW_HIT_PAD) {
                return arrowKeys[a];
            }
        }

        // Bottom buttons
        for (var i = 0; i < this._buttons.length; i++) {
            var btn = this._buttons[i];
            if (px >= btn.x && px <= btn.x + btn._btnW &&
                py >= btn.y && py <= btn.y + btn._btnH) {
                return btn._keyName;
            }
        }

        // Main panels
        var panelKeys = ['status', 'grid', 'item'];
        for (var p = 0; p < panelKeys.length; p++) {
            var pb = this._panelBounds[panelKeys[p]];
            if (px >= pb.x && px <= pb.x + pb.w &&
                py >= pb.y && py <= pb.y + pb.h) {
                return panelKeys[p];
            }
        }

        return null;
    };

    Scene_PartyMenu.prototype._updateMouseInput = function() {
        if (this._activeSubPanel || typeof TouchInput === 'undefined' || !TouchInput) return;

        var mx = TouchInput.x;
        var my = TouchInput.y;
        var moved = (mx !== this._lastMouseX || my !== this._lastMouseY || (TouchInput.isMoved && TouchInput.isMoved()));
        this._lastMouseX = mx;
        this._lastMouseY = my;

        if (moved) {
            var hovered = this._hitTestTargetAt(mx, my);
            if (hovered && hovered !== this._currentFocusKey()) {
                this._setFocusKey(hovered, false);
            }
        }

        // Doctrine S6: holding the mouse on a button keeps it depressed.
        var heldKey = (TouchInput.isPressed && TouchInput.isPressed()) ? this._hitTestTargetAt(mx, my) : null;
        for (var hb = 0; hb < this._buttons.length; hb++) {
            this._buttons[hb].setPressed(heldKey === this._buttons[hb]._keyName);
        }

        if (TouchInput.isTriggered()) {
            var clicked = this._hitTestTargetAt(mx, my);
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
        // Doctrine S7/S16: focus lift starts this frame, eases in; +5% brightness.
        if (spr._focusAmt === undefined) spr._focusAmt = 0;
        if (spr._restY === undefined) spr._restY = spr.y;
        var focusTarget = focused ? 1 : 0;
        spr._focusAmt += (focusTarget - spr._focusAmt) * 0.45;
        if (Math.abs(focusTarget - spr._focusAmt) < 0.01) spr._focusAmt = focusTarget;
        var focusEased = easeOutCubic(spr._focusAmt);
        var focusBoost = focusEased * 0.10;
        var mag = spr._baseScale + focusBoost + breatheWave * ARROW_BREATHE_SCALE;

        spr.scale.x = spr._dirSign * mag;
        spr.scale.y = mag;
        if (spr.setColorTone) {
            var tone = Math.round(HOVER_BRIGHTNESS * focusEased);
            spr.setColorTone([tone, tone, tone, 0]);
        }
        var entranceAlpha = spr._entranceAlpha !== undefined ? spr._entranceAlpha : 1;
        spr.opacity = Math.round(Math.max(120, Math.min(255,
            (focused ? 255 : 225) + breatheWave * ARROW_BREATHE_ALPHA
        )) * entranceAlpha);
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
        if (this._activeSubPanel) {
            this._snakeSprite.visible = false;
            return;
        }

        var b = this._getFocusTargetBounds(this._currentFocusKey());
        if (!this._snakeRect.init) {
            this._snakeRect.x = b.x;
            this._snakeRect.y = b.y;
            this._snakeRect.w = b.w;
            this._snakeRect.h = b.h;
            this._snakeRect.init = true;
        } else {
            // Doctrine P3/S13: eased travel, exact snap at rest (no shimmer).
            this._snakeRect.x += (b.x - this._snakeRect.x) * 0.36;
            this._snakeRect.y += (b.y - this._snakeRect.y) * 0.36;
            this._snakeRect.w += (b.w - this._snakeRect.w) * 0.36;
            this._snakeRect.h += (b.h - this._snakeRect.h) * 0.36;
            if (Math.abs(b.x - this._snakeRect.x) < 0.5) this._snakeRect.x = b.x;
            if (Math.abs(b.y - this._snakeRect.y) < 0.5) this._snakeRect.y = b.y;
            if (Math.abs(b.w - this._snakeRect.w) < 0.5) this._snakeRect.w = b.w;
            if (Math.abs(b.h - this._snakeRect.h) < 0.5) this._snakeRect.h = b.h;
        }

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
        var tailRgb = desaturateRgb(SNAKE_HEAD_RGB, SNAKE_TAIL_DESAT, SNAKE_TAIL_DARKEN);

        var ctx = bmp._context;
        ctx.save();
        this._drawSingleSnake(ctx, this._snakeHeadDist, bw, bh, thick, SNAKE_HEAD_RGB, tailRgb);
        this._drawSingleSnake(ctx, this._snakeHeadDist + perim * 0.5, bw, bh, thick, SNAKE_HEAD_RGB, tailRgb);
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

    Scene_PartyMenu.prototype.update = function() {
        Scene_Base.prototype.update.call(this);
        this._pulseTick++;

        var curGold = ($gameParty && typeof $gameParty.gold === 'function') ? $gameParty.gold() : 0;
        var coinReady = !!(this._coinBmp && this._coinBmp.isReady() && this._coinBmp.width > 0);
        if (curGold !== this._lastGold || coinReady !== this._lastCoinReady) {
            this._refreshGoldHud();
        }

        // Doctrine S19: open animation runs on the standard 200ms step.
        if (this._openProgress < 1) {
            this._openProgress = Math.min(1, this._openProgress + 1 / TIME_STANDARD_FRAMES);
        }
        this._applyOpenAnimation(this._openProgress);
        if (!this._entranceDone) this._entranceT++;
        if (this._tabSlideT < 1) this._tabSlideT = Math.min(1, this._tabSlideT + 1 / TIME_STANDARD_FRAMES);
        if (this._pressPanelT > 0) this._pressPanelT = Math.max(0, this._pressPanelT - 1 / TIME_FAST_FRAMES);
        this._applyEntrance();
        // Doctrine P1/S18: sub-panel banner slides in, never cuts.
        if (this._subPanelBanner.visible && this._bannerT < 1) {
            this._bannerT = Math.min(1, this._bannerT + 1 / TIME_STANDARD_FRAMES);
        }
        if (this._subPanelBanner.visible) {
            var bannerEased = easeOutCubic(this._bannerT);
            this._subPanelBanner.y = Math.round(4 - (1 - bannerEased) * 38);
            this._subPanelBanner.opacity = Math.round(255 * bannerEased);
        }
        // Doctrine S5: first input skips entrance; control is never locked.
        if (!this._entranceDone &&
            (Input.isTriggered('ok') || Input.isTriggered('cancel') ||
             Input.isRepeated('up') || Input.isRepeated('down') ||
             Input.isRepeated('left') || Input.isRepeated('right') ||
             TouchInput.isTriggered())) {
            this._skipEntrance();
        }

        this._pollTabKeys();

        if (Input.isTriggered('cancel') || TouchInput.isCancelled()) {
            this._handleCancel();
            return;
        }

        if (!this._activeSubPanel) {
            if (Input.isRepeated('up'))    { this._handleDirectionalMove('up'); return; }
            if (Input.isRepeated('down'))  { this._handleDirectionalMove('down'); return; }
            if (Input.isRepeated('left'))  { this._handleDirectionalMove('left'); return; }
            if (Input.isRepeated('right')) { this._handleDirectionalMove('right'); return; }

            this._updateMouseInput();

            if (Input.isTriggered('ok')) {
                this._activateCurrentFocus();
                return;
            }
        }

        this._updateArrowsAndButtons();
        this._updateSnakeCursor();
    };

    window.Scene_PartyMenu = Scene_PartyMenu;
    window.Sprite_PartyNineSlice = Sprite_PartyNineSlice;
    window.Sprite_ThreeSliceButton = Sprite_ThreeSliceButton;
})();