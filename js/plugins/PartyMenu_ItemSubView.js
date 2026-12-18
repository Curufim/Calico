/*:
 * @plugindesc v1.3 Phase 3 (Part 1) Party Menu Item Sub-View: projected HP/MP delta gauge overlay, editable item_frame typography (white text), $portrait note-tag portraits in img/battle/, and 1px grid.
 * @author
 *
 * @param Image Directory
 * @desc Folder path for UI and portrait sprites (with trailing slash).
 * @default img/battle/
 *
 * @param Dim Opacity
 * @desc Background dim overlay opacity (0-255) while submenu is open.
 * @default 135
 *
 * @param Left Arrow Key
 * @desc Keyboard key code for cycling to previous actor tab (default 81 = Q).
 * @default 81
 *
 * @param Right Arrow Key
 * @desc Keyboard key code for cycling to next actor tab (default 69 = E).
 * @default 69
 *
 * @help
 * PartyMenu_ItemSubView.js (Phase 3 - Part 1)
 * ============================================
 * Load AFTER RelicGridCore.js and Scene_PartyMenu.js.
 *
 * ACTOR NOTE TAG:
 *   $portrait:actor1   -> loads img/battle/actor1.png
 *
 * SPRITES (in img/battle/ by default, with automatic fallbacks):
 *   item_window.png        - 96x96 px (32x32 corners)
 *   window_description.png - 96x96 px (32x32 corners)
 *   status_window.png      - 96x96 px (32x32 corners)
 *   item_frame.png         - 77x38 px (21 left, 35 middle, 21 right)
 *   empty_icon_frame.png - 48x48 px
 *   gauge_mini_empty.png   - 48x8 px
 *   hp_mini_full.png       - 48x8 px
 *   mp_mini_full.png       - 48x8 px
 */
(function() {
    'use strict';

    var PLUGIN_NAME   = 'PartyMenu_ItemSubView';
    var params        = PluginManager.parameters(PLUGIN_NAME);
    var IMG_DIR       = String(params['Image Directory'] || 'img/battle/');
    var DIM_OPACITY   = Math.max(0, Math.min(255, Number(params['Dim Opacity'] != null ? params['Dim Opacity'] : 135)));
    var KEY_LEFT_TAB  = Number(params['Left Arrow Key'] != null ? params['Left Arrow Key'] : 81);  // Q
    var KEY_RIGHT_TAB = Number(params['Right Arrow Key'] != null ? params['Right Arrow Key'] : 69); // E

    // Nine-slice & layout constants
    var SLICE_SHEET_SIZE        = 96;
    var CORNER_SIZE             = 32;

    var PANEL_WIDTH             = 560;
    var DESC_WIDTH_RATIO        = 0.80;
    var DESC_HEIGHT             = 76;
    var DESC_MIN_WIDTH          = 220;
    var DESC_MIN_HEIGHT         = 64; // 2 x 32px nine-slice corners
    var DESC_MAX_HEIGHT         = 148;
    var DESC_TEXT_PAD_X         = 10;
    var DESC_TEXT_PAD_Y         = 16;
    var DESC_LINE_H             = 18;
    var VERTICAL_OFFSET_Y       = -48;
    var HORIZONTAL_OFFSET_X     = 0;

    var ICON_SIZE               = 32;
    var CELL_GAP_X              = 1;
    var CELL_GAP_Y              = 1;
    var MAX_VISIBLE_ROWS        = 4;
    var MAIN_PAD_X              = 26;
    var MAIN_PAD_Y              = 20;

    // item_frame.png (77x38 px: 21 left / 35 middle / 21 right) & typography tuning
    var ITEM_FRAME_SRC_W        = 77;
    var ITEM_FRAME_SRC_H        = 38;
    var FRAME_LEFT_W            = 21;
    var FRAME_MID_W             = 35;
    var FRAME_RIGHT_W           = 21;
    var FRAME_SIDE_PAD          = 6;
    var FRAME_MAX_WIDTH         = 544; // PANEL_WIDTH - 16
    var FRAME_TEXT_ALLOWANCE    = 4;   // outline width on both sides
    var FRAME_VERT_PAD          = 5;
    var BADGE_GAP_Y             = 4;

    // Typography — Font Sizes & Text X/Y Offsets
    var ITEM_FRAME_FONT_SIZE     = 15;
    var DESC_FONT_SIZE           = 14;
    var SCROLL_HINT_FONT_SIZE    = 13;
    var ITEM_COUNT_FONT_SIZE     = 11;
    var TOOLTIP_FONT_SIZE        = 14;
    var TEXT_OUTLINE_WIDTH       = 2;
    var COUNT_OUTLINE_WIDTH      = 2;
    var SMALL_OUTLINE_WIDTH      = 2;

    var ITEM_FRAME_TEXT_OFFSET_X = 0;
    var ITEM_FRAME_TEXT_OFFSET_Y = 0;
    var ITEM_FRAME_TEXT_COLOR    = '#ffffff';
    var DESC_TEXT_OFFSET_X       = 1;
    var DESC_TEXT_OFFSET_Y       = 0;
    var ITEM_COUNT_OFFSET_X      = 2;
    var ITEM_COUNT_OFFSET_Y      = 0;
    var SCROLL_HINT_OFFSET_X     = -138;
    var SCROLL_HINT_OFFSET_Y     = -22;

    // Actor popup card constants (48x48 portrait + 48x8 HP + 48x8 MP, zero vertical gap)
    var POPUP_PORTRAIT_SIZE     = 48;
    var POPUP_GAUGE_W           = 48;
    var POPUP_GAUGE_H           = 8;
    var POPUP_CARD_W            = 48;
    var POPUP_CARD_H            = POPUP_PORTRAIT_SIZE + POPUP_GAUGE_H * 2;
    var POPUP_CARD_GAP_X        = 4;
    var POPUP_PAD_X             = 20;
    var POPUP_PAD_Y             = 18;

    // Animation, tactile feedback, dimming & two-snake cursor constants
    var PAGE_TRANS_SPEED        = 1 / 12; // 200ms (S19)
    var PAGE_SLIDE_X            = 28;
    var WINDOW_RESIZE_SPEED     = 0.35;
    var CURSOR_GLIDE_SPD        = 0.36;
    var COLOR_LERP_SPD          = 0.26;

    var POPUP_BACK_DIM_OPACITY  = 140;
    var DISABLED_CELL_OPACITY   = 130;

    var BTN_VIBRATE_FRAMES      = 6; // 100ms press (S6/S19)
    var BTN_VIBRATE_AMP_X       = 2.2;
    var BTN_VIBRATE_AMP_Y       = 1.4;
    var WIGGLE_DURATION         = 12; // 200ms (S19)
    var WIGGLE_AMPLITUDE_X      = 6;
    var WIGGLE_FREQ             = 1.25;

    var TOOLTIP_HOVER_MS        = 1000;
    var TOOLTIP_HOVER_FRAMES    = 60;

    var SELECTION_PAD           = 1;
    var SNAKE_THICKNESS         = 2;
    var SNAKE_LENGTH            = 32;
    var SNAKE_SPEED             = 0.8;
    var SNAKE_TAIL_DESAT        = 0.55;
    var SNAKE_TAIL_DARKEN       = 0.78;
    var SNAKE_MIN_ALPHA         = 0.14;
    var SNAKE_MAX_ALPHA         = 1.00;
    var SNAKE_HEAD_RGB          = { r: 255, g: 216, b: 59 };
    var SNAKE_DIM_RGB           = { r: 155, g: 165, b: 185 };

    var _cache = {};
    var _fallbackCache = {};

    function nowMs() {
        if (typeof performance !== 'undefined' && performance.now) {
            return performance.now();
        }
        return Date.now();
    }

    function loadUiSprite(name) {
        var key = 'ui_' + name;
        if (_cache[key]) return _cache[key];
        var bmp = ImageManager.loadBitmap(IMG_DIR, name, 0, true);
        _cache[key] = bmp;
        return bmp;
    }

    function resolveActorPortraitName(actor) {
        if (!actor) return 'actor1';
        var dataActor = actor.actor ? actor.actor() : null;
        var note = dataActor && dataActor.note ? String(dataActor.note) : '';
        var match = note.match(/\$portrait\s*:\s*([^\s\r\n<>]+)/i);
        if (match && match[1]) {
            return match[1].replace(/\.png$/i, '').trim();
        }
        var id = actor.actorId ? actor.actorId() : 1;
        return 'actor' + id;
    }

    function loadPortraitBitmap(actor) {
        var primary = resolveActorPortraitName(actor);
        var candidates = [primary];
        if (primary !== 'actor1') candidates.push('actor1');

        for (var i = 0; i < candidates.length; i++) {
            var name = candidates[i];
            var key = 'pt_' + name;
            if (!_cache[key]) {
                _cache[key] = ImageManager.loadBitmap(IMG_DIR, name, 0, true);
            }
            var bmp = _cache[key];
            if (!bmp.isReady()) return bmp;
            if (bmp.width > 0 && bmp.height > 0) return bmp;
        }
        return null;
    }

    function estimateItemRecovery(item, actor) {
        var result = { hp: 0, mp: 0 };
        if (!item || !actor) return result;

        var recRate = actor.rec != null ? actor.rec : 1;
        var hpGain = 0;
        var mpGain = 0;

        var effects = item.effects || [];
        for (var i = 0; i < effects.length; i++) {
            var ef = effects[i];
            if (!ef) continue;
            if (ef.code === 11) {
                hpGain += (actor.mhp * (ef.value1 || 0) + (ef.value2 || 0)) * recRate;
            } else if (ef.code === 12) {
                mpGain += (actor.mmp * (ef.value1 || 0) + (ef.value2 || 0)) * recRate;
            }
        }

        if (item.damage && (item.damage.type === 3 || item.damage.type === 4)) {
            try {
                var action = new Game_Action(actor);
                action.setItemObject(item);
                var baseVal = action.evalDamageFormula(actor);
                if (typeof baseVal === 'number' && !isNaN(baseVal) && baseVal > 0) {
                    var elemRate = action.calcElementRate(actor);
                    var healed = baseVal * elemRate * recRate;
                    if (item.damage.type === 3) hpGain += healed;
                    if (item.damage.type === 4) mpGain += healed;
                }
            } catch (e) {}
        }

        result.hp = Math.max(0, Math.round(hpGain));
        result.mp = Math.max(0, Math.round(mpGain));
        return result;
    }

    function wrapDescriptionLines(bmp, text, maxWidth) {
        var out = [];
        var paragraphs = String(text || '').split(/\r?\n/);
        for (var pi = 0; pi < paragraphs.length; pi++) {
            var words = paragraphs[pi].split(/\s+/).filter(Boolean);
            if (!words.length) { out.push(''); continue; }
            var line = words[0];
            for (var wi = 1; wi < words.length; wi++) {
                var trial = line + ' ' + words[wi];
                if (bmp.measureTextWidth(trial) <= maxWidth) { line = trial; }
                else { out.push(line); line = words[wi]; }
            }
            out.push(line);
        }
        return out.length ? out : [''];
    }

    function getFallbackSlice(isDesc) {
        var key = isDesc ? 'desc' : 'main';
        if (_fallbackCache[key]) return _fallbackCache[key];
        var bmp = new Bitmap(SLICE_SHEET_SIZE, SLICE_SHEET_SIZE);
        var ctx = bmp._context;
        ctx.save();
        ctx.fillStyle = isDesc ? 'rgba(16, 20, 30, 0.92)' : 'rgba(12, 16, 24, 0.94)';
        ctx.strokeStyle = 'rgba(215, 225, 245, 0.65)';
        ctx.lineWidth = 3;
        ctx.strokeRect(2, 2, SLICE_SHEET_SIZE - 4, SLICE_SHEET_SIZE - 4);
        ctx.restore();
        bmp._setDirty();
        _fallbackCache[key] = bmp;
        return bmp;
    }

    function getFallbackItemFrame() {
        if (_fallbackCache.itemFrame) return _fallbackCache.itemFrame;
        var bmp = new Bitmap(ITEM_FRAME_SRC_W, ITEM_FRAME_SRC_H);
        var ctx = bmp._context;
        ctx.save();
        ctx.fillStyle = 'rgba(18, 24, 38, 0.94)';
        ctx.fillRect(0, 0, ITEM_FRAME_SRC_W, ITEM_FRAME_SRC_H);
        ctx.strokeStyle = 'rgba(255, 216, 59, 0.85)';
        ctx.lineWidth = 2;
        ctx.strokeRect(1, 1, ITEM_FRAME_SRC_W - 2, ITEM_FRAME_SRC_H - 2);
        ctx.restore();
        bmp._setDirty();
        _fallbackCache.itemFrame = bmp;
        return bmp;
    }

    function getFallbackIconFrame() {
        if (_fallbackCache.iconFrame) return _fallbackCache.iconFrame;
        var bmp = new Bitmap(POPUP_PORTRAIT_SIZE, POPUP_PORTRAIT_SIZE);
        var ctx = bmp._context;
        ctx.save();
        ctx.fillStyle = 'rgba(20, 26, 38, 0.92)';
        ctx.fillRect(0, 0, POPUP_PORTRAIT_SIZE, POPUP_PORTRAIT_SIZE);
        ctx.strokeStyle = 'rgba(200, 214, 238, 0.55)';
        ctx.lineWidth = 2;
        ctx.strokeRect(1, 1, POPUP_PORTRAIT_SIZE - 2, POPUP_PORTRAIT_SIZE - 2);
        ctx.restore();
        bmp._setDirty();
        _fallbackCache.iconFrame = bmp;
        return bmp;
    }

    function getFallbackGauge(isEmpty, isHp) {
        var key = 'g_' + (isEmpty ? 'empty' : (isHp ? 'hp' : 'mp'));
        if (_fallbackCache[key]) return _fallbackCache[key];
        var bmp = new Bitmap(POPUP_GAUGE_W, POPUP_GAUGE_H);
        var ctx = bmp._context;
        ctx.save();
        if (isEmpty) {
            ctx.fillStyle = 'rgba(22, 26, 34, 0.95)';
            ctx.fillRect(0, 0, POPUP_GAUGE_W, POPUP_GAUGE_H);
        } else {
            ctx.fillStyle = isHp ? '#52d669' : '#4aa3ff';
            ctx.fillRect(0, 0, POPUP_GAUGE_W, POPUP_GAUGE_H);
        }
        ctx.restore();
        bmp._setDirty();
        _fallbackCache[key] = bmp;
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
    // Sprite_SubViewNineSlice – 96x96 (32x32 corners) panel
    // ================================================================
    function Sprite_SubViewNineSlice() { this.initialize.apply(this, arguments); }
    Sprite_SubViewNineSlice.prototype = Object.create(Sprite.prototype);
    Sprite_SubViewNineSlice.prototype.constructor = Sprite_SubViewNineSlice;

    Sprite_SubViewNineSlice.prototype.initialize = function(sheetName, isDesc) {
        Sprite.prototype.initialize.call(this);
        this._sheetName = sheetName;
        this._isDesc = !!isDesc;
        this._srcBmp = loadUiSprite(sheetName);
        this._winW = 256;
        this._winH = 96;
        this._parts = [];
        for (var i = 0; i < 9; i++) {
            var sp = new Sprite();
            this._parts.push(sp);
            this.addChild(sp);
        }
        this._dirty = true;
    };

    Sprite_SubViewNineSlice.prototype.setSize = function(w, h) {
        var nw = Math.max(CORNER_SIZE * 2, Math.round(w));
        var nh = Math.max(CORNER_SIZE * 2, Math.round(h));
        if (nw !== this._winW || nh !== this._winH) {
            this._winW = nw;
            this._winH = nh;
            this._dirty = true;
        }
    };

    Sprite_SubViewNineSlice.prototype._activeBitmap = function() {
        if (this._srcBmp && this._srcBmp.isReady() &&
            this._srcBmp.width >= SLICE_SHEET_SIZE && this._srcBmp.height >= SLICE_SHEET_SIZE) {
            return this._srcBmp;
        }
        return getFallbackSlice(this._isDesc);
    };

    Sprite_SubViewNineSlice.prototype._syncSlices = function() {
        var bmp = this._activeBitmap();
        if (!bmp || !bmp.isReady()) return;

        var c = CORNER_SIZE;
        var midSrc = SLICE_SHEET_SIZE - c * 2;
        var innerW = Math.max(0, this._winW - c * 2);
        var innerH = Math.max(0, this._winH - c * 2);
        var sxScale = innerW / midSrc;
        var syScale = innerH / midSrc;

        var layout = [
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
            var p = this._parts[i];
            var cfg = layout[i];
            p.bitmap = bmp;
            p.setFrame(cfg.sx, cfg.sy, c, c);
            p.x = cfg.x;
            p.y = cfg.y;
            p.scale.x = cfg.scX;
            p.scale.y = cfg.scY;
            p.visible = (cfg.scX > 0 && cfg.scY > 0);
        }
        this._dirty = false;
    };

    Sprite_SubViewNineSlice.prototype.update = function() {
        Sprite.prototype.update.call(this);
        var bmp = this._activeBitmap();
        if (bmp !== this._lastAppliedBmp) {
            this._lastAppliedBmp = bmp;
            this._dirty = true;
        }
        if (this._dirty) {
            this._syncSlices();
        }
    };

    // ================================================================
    // Sprite_ItemNameDivider – 77x38 (21 left / 35 mid / 21 right) item_frame.png
    // ================================================================
    function Sprite_ItemNameDivider() { this.initialize.apply(this, arguments); }
    Sprite_ItemNameDivider.prototype = Object.create(Sprite.prototype);
    Sprite_ItemNameDivider.prototype.constructor = Sprite_ItemNameDivider;

    Sprite_ItemNameDivider.prototype.initialize = function() {
        Sprite.prototype.initialize.call(this);
        this._srcBmp = loadUiSprite('item_frame');
        this._badgeW = ITEM_FRAME_SRC_W;
        this._badgeH = ITEM_FRAME_SRC_H;
        this._text = '';

        this._leftSpr  = new Sprite();
        this._midSpr   = new Sprite();
        this._rightSpr = new Sprite();
        this.addChild(this._leftSpr);
        this.addChild(this._midSpr);
        this.addChild(this._rightSpr);

        this._textBmp = new Bitmap(ITEM_FRAME_SRC_W, ITEM_FRAME_SRC_H);
        this._textSpr = new Sprite(this._textBmp);
        this.addChild(this._textSpr);

        this._dirty = true;
    };

    Sprite_ItemNameDivider.prototype.setItemName = function(nameText) {
        var next = String(nameText || '');
        var probe = new Bitmap(420, ITEM_FRAME_SRC_H);
        probe.fontSize = ITEM_FRAME_FONT_SIZE;
        probe.outlineWidth = TEXT_OUTLINE_WIDTH;
        var textW = Math.ceil(probe.measureTextWidth(next)) + FRAME_TEXT_ALLOWANCE;
        var desiredW = Math.round(Math.max(ITEM_FRAME_SRC_W, Math.min(FRAME_MAX_WIDTH,
            textW + FRAME_LEFT_W + FRAME_RIGHT_W + FRAME_SIDE_PAD * 2)));

        if (next !== this._text || desiredW !== this._badgeW) {
            this._text = next;
            this._badgeW = desiredW;
            this._dirty = true;
        }
    };

    Sprite_ItemNameDivider.prototype.badgeWidth = function() {
        return this._badgeW;
    };

    Sprite_ItemNameDivider.prototype.badgeHeight = function() {
        return this._badgeH;
    };

    Sprite_ItemNameDivider.prototype._activeBitmap = function() {
        if (this._srcBmp && this._srcBmp.isReady() &&
            this._srcBmp.width >= ITEM_FRAME_SRC_W && this._srcBmp.height >= ITEM_FRAME_SRC_H) {
            return this._srcBmp;
        }
        return getFallbackItemFrame();
    };

    Sprite_ItemNameDivider.prototype._redrawText = function() {
        var bmp = this._textBmp;
        if (bmp.width !== this._badgeW || bmp.height !== this._badgeH) {
            bmp.resize(this._badgeW, this._badgeH);
        }
        bmp.clear();

        var innerW = Math.max(8, this._badgeW - FRAME_LEFT_W - FRAME_RIGHT_W - FRAME_SIDE_PAD * 2);

        bmp.fontSize = ITEM_FRAME_FONT_SIZE;
        bmp.textColor = ITEM_FRAME_TEXT_COLOR;
        bmp.outlineColor = 'rgba(0, 0, 0, 0.88)';
        bmp.outlineWidth = TEXT_OUTLINE_WIDTH;

        var measured = bmp.measureTextWidth(this._text);
        if (measured > innerW && measured > 0) {
            bmp.fontSize = Math.max(10, Math.floor(ITEM_FRAME_FONT_SIZE * (innerW / measured)));
        }

        // Center in the full final frame, both axes (offsets remain OP tuning).
        bmp.drawText(this._text, Math.round(ITEM_FRAME_TEXT_OFFSET_X),
            Math.round(ITEM_FRAME_TEXT_OFFSET_Y), Math.round(this._badgeW),
            Math.round(this._badgeH), 'center');
        bmp._setDirty();
    };

    Sprite_ItemNameDivider.prototype._syncSlices = function() {
        var bmp = this._activeBitmap();
        if (!bmp || !bmp.isReady()) return;

        var scaleY = this._badgeH / ITEM_FRAME_SRC_H;
        var leftDrawW = Math.round(FRAME_LEFT_W * scaleY);
        var rightDrawW = Math.round(FRAME_RIGHT_W * scaleY);
        var midDrawW = Math.max(2, this._badgeW - leftDrawW - rightDrawW);
        var midScaleX = midDrawW / FRAME_MID_W;

        this._leftSpr.bitmap = bmp;
        this._leftSpr.setFrame(0, 0, FRAME_LEFT_W, ITEM_FRAME_SRC_H);
        this._leftSpr.x = 0;
        this._leftSpr.y = 0;
        this._leftSpr.scale.x = scaleY;
        this._leftSpr.scale.y = scaleY;

        this._midSpr.bitmap = bmp;
        this._midSpr.setFrame(FRAME_LEFT_W, 0, FRAME_MID_W, ITEM_FRAME_SRC_H);
        this._midSpr.x = leftDrawW;
        this._midSpr.y = 0;
        this._midSpr.scale.x = midScaleX;
        this._midSpr.scale.y = scaleY;

        this._rightSpr.bitmap = bmp;
        this._rightSpr.setFrame(FRAME_LEFT_W + FRAME_MID_W, 0, FRAME_RIGHT_W, ITEM_FRAME_SRC_H);
        this._rightSpr.x = leftDrawW + midDrawW;
        this._rightSpr.y = 0;
        this._rightSpr.scale.x = scaleY;
        this._rightSpr.scale.y = scaleY;

        this._redrawText();
        this._dirty = false;
    };

    Sprite_ItemNameDivider.prototype.update = function() {
        Sprite.prototype.update.call(this);
        var bmp = this._activeBitmap();
        if (bmp !== this._lastAppliedBmp) {
            this._lastAppliedBmp = bmp;
            this._dirty = true;
        }
        if (this._dirty) {
            this._syncSlices();
        }
    };

    // ================================================================
    // Sprite_ItemCell – Item icon cell with separate base coords,
    // press vibration & invalid wiggle
    // ================================================================
    function Sprite_ItemCell() { this.initialize.apply(this, arguments); }
    Sprite_ItemCell.prototype = Object.create(Sprite.prototype);
    Sprite_ItemCell.prototype.constructor = Sprite_ItemCell;

    Sprite_ItemCell.prototype.initialize = function(entryIndex, usable) {
        Sprite.prototype.initialize.call(this);
        this._entryIndex = entryIndex;
        this._usable = !!usable;
        this._anchorX = 0;
        this._anchorY = 0;
        this._vibrateFrames = 0;
        this._wiggleFrames = 0;
        this._targetOpacity = this._usable ? 255 : DISABLED_CELL_OPACITY;
        this.opacity = this._targetOpacity;
    };

    Sprite_ItemCell.prototype.setBasePos = function(x, y) {
        this._anchorX = Math.round(x);
        this._anchorY = Math.round(y);
        if (this._vibrateFrames <= 0 && this._wiggleFrames <= 0) {
            this.x = this._anchorX;
            this.y = this._anchorY;
        }
    };

    Sprite_ItemCell.prototype.triggerPressVibration = function() {
        this._vibrateFrames = BTN_VIBRATE_FRAMES;
    };

    Sprite_ItemCell.prototype.triggerWiggle = function() {
        this._wiggleFrames = WIGGLE_DURATION;
    };

    Sprite_ItemCell.prototype.setTargetOpacity = function(op) {
        this._targetOpacity = Math.max(0, Math.min(255, Math.round(op)));
    };

    Sprite_ItemCell.prototype.update = function() {
        Sprite.prototype.update.call(this);

        if (this.opacity !== this._targetOpacity) {
            this.opacity += Math.sign(this._targetOpacity - this.opacity) *
                            Math.min(Math.abs(this._targetOpacity - this.opacity), 24);
        }

        if (this._wiggleFrames > 0) {
            this._wiggleFrames--;
            var wDecay = this._wiggleFrames / Math.max(1, WIGGLE_DURATION);
            var wPhase = (WIGGLE_DURATION - this._wiggleFrames) * WIGGLE_FREQ;
            var dx = Math.sin(wPhase) * WIGGLE_AMPLITUDE_X * wDecay;
            this.x = Math.round(this._anchorX + dx);
            this.y = this._anchorY;
            if (this._wiggleFrames === 0) {
                this.x = this._anchorX;
                this.y = this._anchorY;
            }
        } else if (this._vibrateFrames > 0) {
            this._vibrateFrames--;
            var vDecay = this._vibrateFrames / Math.max(1, BTN_VIBRATE_FRAMES);
            var step = BTN_VIBRATE_FRAMES - this._vibrateFrames;
            var dir = (step % 2 === 0) ? 1 : -1;
            var pressT = step / Math.max(1, BTN_VIBRATE_FRAMES);
            var jx = 0;
            var jy = Math.sin(pressT * Math.PI) * 3; // 3px depress (S6)
            this.x = Math.round(this._anchorX + jx);
            this.y = Math.round(this._anchorY + jy);
            if (this._vibrateFrames === 0) {
                this.x = this._anchorX;
                this.y = this._anchorY;
            }
        } else {
            this.x = this._anchorX;
            this.y = this._anchorY;
        }
    };

    // ================================================================
    // Sprite_ActorPopupCard – 48x48 frame + $portrait, 48x8 HP/MP + delta preview
    // with separate base coords, press vibration & invalid wiggle
    // ================================================================
    function Sprite_ActorPopupCard() { this.initialize.apply(this, arguments); }
    Sprite_ActorPopupCard.prototype = Object.create(Sprite.prototype);
    Sprite_ActorPopupCard.prototype.constructor = Sprite_ActorPopupCard;

    Sprite_ActorPopupCard.prototype.initialize = function(actor) {
        Sprite.prototype.initialize.call(this);
        this._actor = actor;
        this._previewHpGain = 0;
        this._previewMpGain = 0;
        this._pulsePhase = 0;
        this._anchorX = 0;
        this._anchorY = 0;
        this._vibrateFrames = 0;
        this._wiggleFrames = 0;

        this._frameBmp = loadUiSprite('empty_icon_frame');
        this._hpEmptyBmp = loadUiSprite('gauge_mini_empty');
        this._hpFullBmp = loadUiSprite('hp_mini_full');
        this._mpEmptyBmp = loadUiSprite('gauge_mini_empty');
        this._mpFullBmp = loadUiSprite('mp_mini_full');

        this._frameSpr = new Sprite();
        this._frameSpr.x = 0;
        this._frameSpr.y = 0;
        this.addChild(this._frameSpr);

        this._portraitSpr = new Sprite();
        this._portraitSpr.x = 0;
        this._portraitSpr.y = 0;
        this.addChild(this._portraitSpr);

        this._hpBgSpr = new Sprite();
        this._hpBgSpr.x = 0;
        this._hpBgSpr.y = POPUP_PORTRAIT_SIZE;
        this.addChild(this._hpBgSpr);

        this._hpPreviewSpr = new Sprite();
        this._hpPreviewSpr.x = 0;
        this._hpPreviewSpr.y = POPUP_PORTRAIT_SIZE;
        this._hpPreviewSpr.tint = 0x9bffb8;
        this.addChild(this._hpPreviewSpr);

        this._hpFillSpr = new Sprite();
        this._hpFillSpr.x = 0;
        this._hpFillSpr.y = POPUP_PORTRAIT_SIZE;
        this.addChild(this._hpFillSpr);

        this._mpBgSpr = new Sprite();
        this._mpBgSpr.x = 0;
        this._mpBgSpr.y = POPUP_PORTRAIT_SIZE + POPUP_GAUGE_H;
        this.addChild(this._mpBgSpr);

        this._mpPreviewSpr = new Sprite();
        this._mpPreviewSpr.x = 0;
        this._mpPreviewSpr.y = POPUP_PORTRAIT_SIZE + POPUP_GAUGE_H;
        this._mpPreviewSpr.tint = 0x99dcff;
        this.addChild(this._mpPreviewSpr);

        this._mpFillSpr = new Sprite();
        this._mpFillSpr.x = 0;
        this._mpFillSpr.y = POPUP_PORTRAIT_SIZE + POPUP_GAUGE_H;
        this.addChild(this._mpFillSpr);

        this.refresh();
    };

    Sprite_ActorPopupCard.prototype.setBasePos = function(x, y) {
        this._anchorX = Math.round(x);
        this._anchorY = Math.round(y);
        if (this._vibrateFrames <= 0 && this._wiggleFrames <= 0) {
            this.x = this._anchorX;
            this.y = this._anchorY;
        }
    };

    Sprite_ActorPopupCard.prototype.triggerPressVibration = function() {
        this._vibrateFrames = BTN_VIBRATE_FRAMES;
    };

    Sprite_ActorPopupCard.prototype.triggerWiggle = function() {
        this._wiggleFrames = WIGGLE_DURATION;
    };

    Sprite_ActorPopupCard.prototype.setPreviewRecovery = function(hpGain, mpGain) {
        this._previewHpGain = Math.max(0, Number(hpGain) || 0);
        this._previewMpGain = Math.max(0, Number(mpGain) || 0);
    };

    Sprite_ActorPopupCard.prototype.refresh = function() {
        var actor = this._actor;
        if (!actor) return;

        var frameBmp = (this._frameBmp && this._frameBmp.isReady() && this._frameBmp.width > 0)
            ? this._frameBmp
            : getFallbackIconFrame();
        this._frameSpr.bitmap = frameBmp;
        this._frameSpr.setFrame(0, 0, frameBmp.width, frameBmp.height);
        this._frameSpr.scale.x = POPUP_PORTRAIT_SIZE / frameBmp.width;
        this._frameSpr.scale.y = POPUP_PORTRAIT_SIZE / frameBmp.height;

        var ptBmp = loadPortraitBitmap(actor);
        if (ptBmp && ptBmp.isReady() && ptBmp.width > 0 && ptBmp.height > 0) {
            this._portraitSpr.bitmap = ptBmp;
            this._portraitSpr.setFrame(0, 0, ptBmp.width, ptBmp.height);
            var fitScale = Math.min(POPUP_PORTRAIT_SIZE / ptBmp.width, POPUP_PORTRAIT_SIZE / ptBmp.height);
            var drawW = ptBmp.width * fitScale;
            var drawH = ptBmp.height * fitScale;
            this._portraitSpr.scale.x = fitScale;
            this._portraitSpr.scale.y = fitScale;
            this._portraitSpr.x = Math.round((POPUP_PORTRAIT_SIZE - drawW) * 0.5);
            this._portraitSpr.y = Math.round((POPUP_PORTRAIT_SIZE - drawH) * 0.5);
            this._portraitSpr.visible = true;
        } else {
            this._portraitSpr.visible = false;
        }

        this._pulsePhase = (this._pulsePhase + 0.14) % (Math.PI * 2);
        var pulseAlpha = Math.round(135 + 85 * Math.sin(this._pulsePhase));

        var hpEmpty = (this._hpEmptyBmp && this._hpEmptyBmp.isReady() && this._hpEmptyBmp.width > 0)
            ? this._hpEmptyBmp
            : getFallbackGauge(true, true);
        var hpFull = (this._hpFullBmp && this._hpFullBmp.isReady() && this._hpFullBmp.width > 0)
            ? this._hpFullBmp
            : getFallbackGauge(false, true);

        this._hpBgSpr.bitmap = hpEmpty;
        this._hpBgSpr.setFrame(0, 0, hpEmpty.width, hpEmpty.height);
        this._hpBgSpr.scale.x = POPUP_GAUGE_W / hpEmpty.width;
        this._hpBgSpr.scale.y = POPUP_GAUGE_H / hpEmpty.height;

        var hpScaleX = POPUP_GAUGE_W / Math.max(1, hpFull.width);
        var hpScaleY = POPUP_GAUGE_H / Math.max(1, hpFull.height);
        var hpRate = actor.mhp > 0 ? Math.max(0, Math.min(1, actor.hp / actor.mhp)) : 0;
        var hpSrcW = Math.max(0, Math.floor(hpFull.width * hpRate));

        this._hpFillSpr.bitmap = hpFull;
        this._hpFillSpr.setFrame(0, 0, hpSrcW, hpFull.height);
        this._hpFillSpr.scale.x = hpScaleX;
        this._hpFillSpr.scale.y = hpScaleY;
        this._hpFillSpr.visible = hpSrcW > 0;

        var projHp = actor.mhp > 0 ? Math.min(actor.mhp, actor.hp + this._previewHpGain) : actor.hp;
        var projHpRate = actor.mhp > 0 ? Math.max(0, Math.min(1, projHp / actor.mhp)) : 0;
        var projHpSrcW = Math.max(0, Math.floor(hpFull.width * projHpRate));
        if (this._previewHpGain > 0 && projHpSrcW > hpSrcW) {
            this._hpPreviewSpr.bitmap = hpFull;
            this._hpPreviewSpr.setFrame(hpSrcW, 0, projHpSrcW - hpSrcW, hpFull.height);
            this._hpPreviewSpr.x = Math.round(hpSrcW * hpScaleX);
            this._hpPreviewSpr.scale.x = hpScaleX;
            this._hpPreviewSpr.scale.y = hpScaleY;
            this._hpPreviewSpr.opacity = pulseAlpha;
            this._hpPreviewSpr.visible = true;
        } else {
            this._hpPreviewSpr.visible = false;
        }

        var mpEmpty = (this._mpEmptyBmp && this._mpEmptyBmp.isReady() && this._mpEmptyBmp.width > 0)
            ? this._mpEmptyBmp
            : getFallbackGauge(true, false);
        var mpFull = (this._mpFullBmp && this._mpFullBmp.isReady() && this._mpFullBmp.width > 0)
            ? this._mpFullBmp
            : getFallbackGauge(false, false);

        this._mpBgSpr.bitmap = mpEmpty;
        this._mpBgSpr.setFrame(0, 0, mpEmpty.width, mpEmpty.height);
        this._mpBgSpr.scale.x = POPUP_GAUGE_W / mpEmpty.width;
        this._mpBgSpr.scale.y = POPUP_GAUGE_H / mpEmpty.height;

        var mpScaleX = POPUP_GAUGE_W / Math.max(1, mpFull.width);
        var mpScaleY = POPUP_GAUGE_H / Math.max(1, mpFull.height);
        var mpRate = actor.mmp > 0 ? Math.max(0, Math.min(1, actor.mp / actor.mmp)) : 0;
        var mpSrcW = Math.max(0, Math.floor(mpFull.width * mpRate));

        this._mpFillSpr.bitmap = mpFull;
        this._mpFillSpr.setFrame(0, 0, mpSrcW, mpFull.height);
        this._mpFillSpr.scale.x = mpScaleX;
        this._mpFillSpr.scale.y = mpScaleY;
        this._mpFillSpr.visible = mpSrcW > 0;

        var projMp = actor.mmp > 0 ? Math.min(actor.mmp, actor.mp + this._previewMpGain) : actor.mp;
        var projMpRate = actor.mmp > 0 ? Math.max(0, Math.min(1, projMp / actor.mmp)) : 0;
        var projMpSrcW = Math.max(0, Math.floor(mpFull.width * projMpRate));
        if (this._previewMpGain > 0 && projMpSrcW > mpSrcW) {
            this._mpPreviewSpr.bitmap = mpFull;
            this._mpPreviewSpr.setFrame(mpSrcW, 0, projMpSrcW - mpSrcW, mpFull.height);
            this._mpPreviewSpr.x = Math.round(mpSrcW * mpScaleX);
            this._mpPreviewSpr.scale.x = mpScaleX;
            this._mpPreviewSpr.scale.y = mpScaleY;
            this._mpPreviewSpr.opacity = pulseAlpha;
            this._mpPreviewSpr.visible = true;
        } else {
            this._mpPreviewSpr.visible = false;
        }
    };

    Sprite_ActorPopupCard.prototype.update = function() {
        Sprite.prototype.update.call(this);
        this.refresh();

        if (this._wiggleFrames > 0) {
            this._wiggleFrames--;
            var wDecay = this._wiggleFrames / Math.max(1, WIGGLE_DURATION);
            var wPhase = (WIGGLE_DURATION - this._wiggleFrames) * WIGGLE_FREQ;
            var dx = Math.sin(wPhase) * WIGGLE_AMPLITUDE_X * wDecay;
            this.x = Math.round(this._anchorX + dx);
            this.y = this._anchorY;
            if (this._wiggleFrames === 0) {
                this.x = this._anchorX;
                this.y = this._anchorY;
            }
        } else if (this._vibrateFrames > 0) {
            this._vibrateFrames--;
            var vDecay = this._vibrateFrames / Math.max(1, BTN_VIBRATE_FRAMES);
            var step = BTN_VIBRATE_FRAMES - this._vibrateFrames;
            var dir = (step % 2 === 0) ? 1 : -1;
            var pressT = step / Math.max(1, BTN_VIBRATE_FRAMES);
            var jx = 0;
            var jy = Math.sin(pressT * Math.PI) * 3; // 3px depress (S6)
            this.x = Math.round(this._anchorX + jx);
            this.y = Math.round(this._anchorY + jy);
            if (this._vibrateFrames === 0) {
                this.x = this._anchorX;
                this.y = this._anchorY;
            }
        } else {
            this.x = this._anchorX;
            this.y = this._anchorY;
        }
    };

    // ================================================================
    // PartyMenu_ItemSubViewController
    // ================================================================
    function PartyMenu_ItemSubViewController(scene) {
        this._scene = scene;
        this._visible = false;
        this._openProgress = 0;
        this._selectedIndex = 0;
        this._scrollRow = 0;
        this._snakeHeadDist = 0;
        this._popupSnakeDist = 0;
        this._dropdownOpen = false;
        this._dropdownIndex = 0;
        this._lastMouseX = -1;
        this._lastMouseY = -1;
        this._prevLeftHeld = false;
        this._prevRightHeld = false;
        this._wheelDeltaAccum = 0;
        this._panelBaseX = 0;
        this._panelBaseY = 0;
        this._panelOpacityEase = 255;

        // Hover tooltip state
        this._hoverX = null;
        this._hoverY = null;
        this._hoverKey = '';
        this._hoverPayload = null;
        this._hoverStartMs = 0;
        this._hoverFrames = 0;
        this._tooltipVisible = false;
        this._tooltipText = '';

        this._descW = Math.round(PANEL_WIDTH * DESC_WIDTH_RATIO);
        this._descH = DESC_HEIGHT;
        this._descLines = [];
        this._descTextLeftInset = CORNER_SIZE + DESC_TEXT_PAD_X;
        this._descTextRightInset = CORNER_SIZE + DESC_TEXT_PAD_X;
        this._dividerZoneH = BADGE_GAP_Y * 2 + ITEM_FRAME_SRC_H;

        this._curMainW = PANEL_WIDTH;
        this._curMainH = 120;
        this._targetMainW = PANEL_WIDTH;
        this._targetMainH = 120;
        this._selRect = { x: 0, y: 0, w: ICON_SIZE, h: ICON_SIZE, init: false };
        this._popupSelRect = { x: 0, y: 0, w: POPUP_CARD_W, h: POPUP_CARD_H, init: false };
        this._curSnakeRgb = { r: SNAKE_HEAD_RGB.r, g: SNAKE_HEAD_RGB.g, b: SNAKE_HEAD_RGB.b };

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
            if (!this._visible || !event) return;
            var deltaY = event.deltaY || 0;
            if (deltaY === 0) return;
            this._wheelDeltaAccum += deltaY;
            if (Math.abs(this._wheelDeltaAccum) >= 24) {
                var dir = this._wheelDeltaAccum > 0 ? 1 : -1;
                this._wheelDeltaAccum = 0;
                this._scrollByWheel(dir);
            }
        }.bind(this);

        if (typeof document !== 'undefined' && document.addEventListener) {
            document.addEventListener('mousemove', this._onHoverMove);
            document.addEventListener('mousedown', this._onMouseDown);
            document.addEventListener('wheel', this._onWheel, { passive: true });
        }

        this._createLayers();
    }

    PartyMenu_ItemSubViewController.prototype._resetHoverTooltip = function() {
        this._hoverStartMs = nowMs();
        this._hoverFrames = 0;
        if (this._tooltipVisible) {
            this._tooltipVisible = false;
            if (this._tooltipSpr) this._tooltipSpr.visible = false;
        }
    };

    PartyMenu_ItemSubViewController.prototype._getCursorXY = function() {
        if (this._hoverX != null && this._hoverY != null) {
            return { x: this._hoverX, y: this._hoverY };
        }
        if (typeof TouchInput !== 'undefined' && TouchInput) {
            return { x: TouchInput.x || 0, y: TouchInput.y || 0 };
        }
        return { x: 0, y: 0 };
    };

    PartyMenu_ItemSubViewController.prototype.detachListeners = function() {
        if (typeof document !== 'undefined' && document.removeEventListener) {
            if (this._onHoverMove) document.removeEventListener('mousemove', this._onHoverMove);
            if (this._onMouseDown) document.removeEventListener('mousedown', this._onMouseDown);
            if (this._onWheel) document.removeEventListener('wheel', this._onWheel);
        }
    };

    PartyMenu_ItemSubViewController.prototype._createLayers = function() {
        this._root = new Sprite();
        this._root.visible = false;
        this._scene.addChild(this._root);

        var dimBmp = new Bitmap(Graphics.width, Graphics.height);
        dimBmp.fillRect(0, 0, Graphics.width, Graphics.height, '#000000');
        this._dimSprite = new Sprite(dimBmp);
        this._dimSprite.opacity = 0;
        this._root.addChild(this._dimSprite);

        this._panelRoot = new Sprite();
        this._root.addChild(this._panelRoot);

        this._descWindow = new Sprite_SubViewNineSlice('window_description', true);
        this._descWindow.setSize(this._descW, this._descH);
        this._panelRoot.addChild(this._descWindow);

        var descTextW = Math.max(48, this._descW - this._descTextLeftInset - this._descTextRightInset);
        var descTextH = Math.max(20, DESC_HEIGHT - DESC_TEXT_PAD_Y * 2);
        this._descTextSprite = new Sprite(new Bitmap(descTextW + 2, descTextH));
        this._panelRoot.addChild(this._descTextSprite);

        this._itemDivider = new Sprite_ItemNameDivider();
        this._panelRoot.addChild(this._itemDivider);

        this._mainWindow = new Sprite_SubViewNineSlice('item_window', false);
        this._panelRoot.addChild(this._mainWindow);

        this._cellContainer = new Sprite();
        this._panelRoot.addChild(this._cellContainer);
        this._cellSprites = [];

        this._snakeBorder = new Sprite();
        this._snakeBorder._bmp = new Bitmap(ICON_SIZE + SELECTION_PAD * 2, ICON_SIZE + SELECTION_PAD * 2);
        this._snakeBorder.bitmap = this._snakeBorder._bmp;
        this._panelRoot.addChild(this._snakeBorder);

        this._scrollHintSprite = new Sprite(new Bitmap(120, 20));
        this._panelRoot.addChild(this._scrollHintSprite);

        this._dropdownContainer = new Sprite();
        this._dropdownContainer.visible = false;
        this._dropdownBg = new Sprite_SubViewNineSlice('status_window', false);
        this._dropdownCardsContainer = new Sprite();
        this._dropdownCards = [];
        this._popupSnakeBorder = new Sprite();
        this._popupSnakeBorder._bmp = new Bitmap(POPUP_CARD_W + SELECTION_PAD * 2, POPUP_CARD_H + SELECTION_PAD * 2);
        this._popupSnakeBorder.bitmap = this._popupSnakeBorder._bmp;

        this._dropdownContainer.addChild(this._dropdownBg);
        this._dropdownContainer.addChild(this._dropdownCardsContainer);
        this._dropdownContainer.addChild(this._popupSnakeBorder);
        this._root.addChild(this._dropdownContainer);

        this._tooltipBmp = new Bitmap(220, 22);
        this._tooltipSpr = new Sprite(this._tooltipBmp);
        this._tooltipSpr.visible = false;
        this._root.addChild(this._tooltipSpr);
    };

    PartyMenu_ItemSubViewController.prototype.isVisible = function() {
        return !!this._visible;
    };

    PartyMenu_ItemSubViewController.prototype.open = function() {
        this._visible = true;
        this._root.visible = true;
        this._openProgress = 0;
        this._dropdownOpen = false;
        this._dropdownContainer.visible = false;
        this._selectedIndex = 0;
        this._scrollRow = 0;
        this._wheelDeltaAccum = 0;
        this._panelOpacityEase = 255;
        this._curSnakeRgb = { r: SNAKE_HEAD_RGB.r, g: SNAKE_HEAD_RGB.g, b: SNAKE_HEAD_RGB.b };
        this._selRect.init = false;
        this._popupSelRect.init = false;
        this._snakeHeadDist = 0;
        this._popupSnakeDist = 0;
        this._hoverKey = '';
        this._hoverPayload = null;
        this._resetHoverTooltip();

        if (this._scene._subPanelBanner) this._scene._subPanelBanner.visible = false;
        if (this._scene._snakeSprite) this._scene._snakeSprite.visible = false;

        var items = this._items();
        this._index = items.length > 0 ? 0 : -1;
        this._computeTargetDimensions();
        this._curMainW = this._targetMainW;
        this._curMainH = this._targetMainH;

        this._applyLayout(0);
        this._refreshDescription();
        this._refreshCells();
        this._refreshDropdown();
        this._syncSnakeCursor(true);
    };

    PartyMenu_ItemSubViewController.prototype.close = function() {
        this._visible = false;
        this._root.visible = false;
        this._openProgress = 0;
        this._dropdownOpen = false;
        this._dropdownContainer.visible = false;
        this._resetHoverTooltip();

        if (this._scene._snakeSprite) this._scene._snakeSprite.visible = true;
    };

    PartyMenu_ItemSubViewController.prototype._items = function() {
        if (!$gameParty || !$gameParty.allItems) return [];
        return $gameParty.allItems().filter(function(it) {
            return it && it.name && $gameParty.numItems(it) > 0;
        });
    };

    PartyMenu_ItemSubViewController.prototype._isUsableInMenu = function(item) {
        if (!item || !DataManager.isItem(item)) return false;
        if (item.occasion === 1 || item.occasion === 3) return false;
        if (!$gameParty.canUse(item)) return false;
        if (window.RelicGridCore && window.RelicGridCore.isRelicItem(item)) return false;
        return true;
    };

    PartyMenu_ItemSubViewController.prototype._computeTargetDimensions = function() {
        var items = this._items();
        var innerW = PANEL_WIDTH - MAIN_PAD_X * 2;
        var slotW = ICON_SIZE + CELL_GAP_X;
        var cols = Math.max(1, Math.floor((innerW + CELL_GAP_X) / slotW));
        var count = Math.max(1, items.length);
        var totalRows = Math.ceil(count / cols);
        var visRows = Math.max(1, Math.min(MAX_VISIBLE_ROWS, totalRows));
        var rowPitch = ICON_SIZE + CELL_GAP_Y;

        this._activeCols = cols;
        this._totalRows = totalRows;
        this._visibleRows = visRows;
        this._rowPitch = rowPitch;
        this._slotW = slotW;
        this._targetMainW = PANEL_WIDTH;
        this._targetMainH = MAIN_PAD_Y * 2 + visRows * rowPitch - CELL_GAP_Y;
    };

    PartyMenu_ItemSubViewController.prototype._cellGeometry = function(visSlot) {
        var cols = this._activeCols || 1;
        var row = Math.floor(visSlot / cols);
        var col = visSlot % cols;
        var innerW = this._curMainW - MAIN_PAD_X * 2;
        var gridSpanW = cols * this._slotW - CELL_GAP_X;
        var startX = MAIN_PAD_X + Math.max(0, Math.floor((innerW - gridSpanW) * 0.5));
        var startY = this._mainWindow.y + MAIN_PAD_Y;

        return {
            x: Math.round(startX + col * this._slotW),
            y: Math.round(startY + row * this._rowPitch),
            w: ICON_SIZE,
            h: ICON_SIZE
        };
    };

    PartyMenu_ItemSubViewController.prototype._clearCells = function() {
        while (this._cellContainer.children.length > 0) {
            this._cellContainer.removeChildAt(0);
        }
        this._cellSprites = [];
    };

    PartyMenu_ItemSubViewController.prototype._refreshCells = function() {
        this._clearCells();
        var items = this._items();
        if (items.length <= 0) {
            this._scrollHintSprite.bitmap.clear();
            return;
        }

        var cols = this._activeCols || 1;
        this._selectedIndex = Math.max(0, Math.min(items.length - 1, this._selectedIndex));
        var selRow = Math.floor(this._selectedIndex / cols);
        if (selRow < this._scrollRow) {
            this._scrollRow = selRow;
        } else if (selRow >= this._scrollRow + this._visibleRows) {
            this._scrollRow = selRow - this._visibleRows + 1;
        }
        this._scrollRow = Math.max(0, Math.min(Math.max(0, this._totalRows - this._visibleRows), this._scrollRow));

        var iconSet = ImageManager.loadSystem('IconSet');
        var startIdx = this._scrollRow * cols;
        var capacity = cols * this._visibleRows;

        for (var slot = 0; slot < capacity; slot++) {
            var idx = startIdx + slot;
            if (idx >= items.length) break;

            var item = items[idx];
            var usable = this._isUsableInMenu(item);
            var geom = this._cellGeometry(slot);

            var cellSpr = new Sprite_ItemCell(idx, usable);
            cellSpr.setBasePos(geom.x, geom.y);

            var iconSpr = new Sprite(iconSet);
            if (iconSet && iconSet.isReady() && item.iconIndex > 0) {
                var sx = (item.iconIndex % 16) * 32;
                var sy = Math.floor(item.iconIndex / 16) * 32;
                iconSpr.setFrame(sx, sy, 32, 32);
            }
            iconSpr.scale.x = ICON_SIZE / 32;
            iconSpr.scale.y = ICON_SIZE / 32;
            cellSpr.addChild(iconSpr);

            var cntBmp = new Bitmap(ICON_SIZE, 13);
            cntBmp.fontSize = ITEM_COUNT_FONT_SIZE;
            cntBmp.textColor = usable ? '#ffd83b' : '#b0b8c8';
            cntBmp.outlineColor = 'rgba(0, 0, 0, 0.92)';
            cntBmp.outlineWidth = COUNT_OUTLINE_WIDTH;
            cntBmp.drawText(
                String($gameParty.numItems(item)),
                Math.round(ITEM_COUNT_OFFSET_X),
                Math.round(ITEM_COUNT_OFFSET_Y),
                Math.max(8, ICON_SIZE - Math.round(ITEM_COUNT_OFFSET_X) - 2),
                13,
                'left'
            );
            cntBmp._setDirty();
            var cntSpr = new Sprite(cntBmp);
            cntSpr.x = 0;
            cntSpr.y = 0;
            cellSpr.addChild(cntSpr);

            this._cellContainer.addChild(cellSpr);
            this._cellSprites.push(cellSpr);
        }

        var sb = this._scrollHintSprite.bitmap;
        sb.clear();
        if (this._totalRows > this._visibleRows) {
            sb.fontSize = SCROLL_HINT_FONT_SIZE;
            sb.outlineWidth = TEXT_OUTLINE_WIDTH;
            sb.textColor = 'rgba(230, 238, 255, 0.75)';
            var upA = this._scrollRow > 0 ? '▲ ' : '';
            var dnA = (this._scrollRow + this._visibleRows < this._totalRows) ? ' ▼' : '';
            sb.drawText(upA + (this._scrollRow + 1) + '/' + (this._totalRows - this._visibleRows + 1) + dnA, 0, 0, sb.width, sb.height, 'right');
            sb._setDirty();
        }
    };

    PartyMenu_ItemSubViewController.prototype._refreshDescription = function() {
        var items = this._items();
        var item = items[this._selectedIndex] || null;
        var bmp = this._descTextSprite.bitmap;
        bmp.clear();

        if (!item) {
            this._itemDivider.visible = false;
            return;
        }

        this._itemDivider.visible = true;
        this._itemDivider.setItemName(item.name);

        bmp.fontSize = DESC_FONT_SIZE;
        bmp.outlineWidth = TEXT_OUTLINE_WIDTH;
        bmp.textColor = '#e6ecf7';
        var maxDescW = Math.round(PANEL_WIDTH * DESC_WIDTH_RATIO);
        var maxTextW = Math.max(48, maxDescW - this._descTextLeftInset - this._descTextRightInset);
        var lines = wrapDescriptionLines(bmp, item.description || '', maxTextW);
        var longest = 0;
        for (var li = 0; li < lines.length; li++) {
            longest = Math.max(longest, Math.ceil(bmp.measureTextWidth(lines[li])));
        }
        this._descLines = lines;
        this._descW = Math.round(Math.max(DESC_MIN_WIDTH, Math.min(maxDescW,
            longest + this._descTextLeftInset + this._descTextRightInset + 2)));
        this._descH = Math.round(Math.max(DESC_MIN_HEIGHT, Math.min(DESC_MAX_HEIGHT,
            DESC_TEXT_PAD_Y * 2 + lines.length * DESC_LINE_H)));
        var textW2 = Math.max(48, this._descW - this._descTextLeftInset - this._descTextRightInset);
        var textH2 = Math.max(DESC_LINE_H, this._descH - DESC_TEXT_PAD_Y * 2);
        if (bmp.width !== textW2 + 2 || bmp.height !== textH2) bmp.resize(textW2 + 2, textH2);
        bmp.clear();
        bmp.fontSize = DESC_FONT_SIZE;
        bmp.outlineWidth = TEXT_OUTLINE_WIDTH;
        bmp.textColor = '#e6ecf7';
        var yPos = Math.round(DESC_TEXT_OFFSET_Y);
        var drawX = Math.round(DESC_TEXT_OFFSET_X);
        var drawW = Math.max(20, bmp.width - drawX - 2);
        for (var i = 0; i < lines.length && yPos + DESC_LINE_H <= bmp.height + 2; i++) {
            bmp.drawText(lines[i] || '', drawX, yPos, drawW, DESC_LINE_H, 'left');
            yPos += DESC_LINE_H;
        }
        bmp._setDirty();
    };

    PartyMenu_ItemSubViewController.prototype._clearPopupCards = function() {
        while (this._dropdownCardsContainer.children.length > 0) {
            this._dropdownCardsContainer.removeChildAt(0);
        }
        this._dropdownCards = [];
    };

    PartyMenu_ItemSubViewController.prototype._syncPopupPreview = function() {
        if (!this._dropdownOpen || !this._dropdownCards.length) return;
        var members = $gameParty ? $gameParty.battleMembers() : [];
        var item = this._items()[this._selectedIndex] || null;
        var isPartyScope = item && item.scope === 2;

        for (var i = 0; i < this._dropdownCards.length; i++) {
            var card = this._dropdownCards[i];
            var actor = members[i];
            if (item && actor && (isPartyScope || i === this._dropdownIndex)) {
                var rec = estimateItemRecovery(item, actor);
                card.setPreviewRecovery(rec.hp, rec.mp);
            } else {
                card.setPreviewRecovery(0, 0);
            }
        }
    };

    PartyMenu_ItemSubViewController.prototype._refreshDropdown = function() {
        if (!this._dropdownOpen) {
            this._dropdownContainer.visible = false;
            return;
        }
        var members = $gameParty ? $gameParty.battleMembers() : [];
        if (members.length <= 0) {
            this._dropdownOpen = false;
            this._dropdownContainer.visible = false;
            return;
        }

        this._dropdownIndex = Math.max(0, Math.min(members.length - 1, this._dropdownIndex));
        this._clearPopupCards();

        var cardsSpanW = members.length * POPUP_CARD_W + Math.max(0, members.length - 1) * POPUP_CARD_GAP_X;
        var boxW = Math.max(CORNER_SIZE * 2, POPUP_PAD_X * 2 + cardsSpanW);
        var boxH = Math.max(CORNER_SIZE * 2, POPUP_PAD_Y * 2 + POPUP_CARD_H);
        var boxX = Math.floor((Graphics.width - boxW) * 0.5 + HORIZONTAL_OFFSET_X);
        var boxY = Math.floor((Graphics.height - boxH) * 0.5 + VERTICAL_OFFSET_Y);

        this._dropdownContainer.visible = true;
        this._dropdownContainer.x = boxX;
        this._dropdownContainer.y = boxY;
        this._dropdownBg.setSize(boxW, boxH);

        var startX = Math.floor((boxW - cardsSpanW) * 0.5);
        var startY = Math.floor((boxH - POPUP_CARD_H) * 0.5);

        for (var i = 0; i < members.length; i++) {
            var card = new Sprite_ActorPopupCard(members[i]);
            card.setBasePos(startX + i * (POPUP_CARD_W + POPUP_CARD_GAP_X), startY);
            this._dropdownCardsContainer.addChild(card);
            this._dropdownCards.push(card);
        }

        this._syncPopupPreview();
        this._syncPopupSnakeCursor(true);
    };

    PartyMenu_ItemSubViewController.prototype._applyLayout = function(openProgress) {
        var p = Math.max(0, Math.min(1, openProgress != null ? openProgress : 1));
        var eased = 1 - Math.pow(1 - p, 3); // easeOutCubic (S1/S20)

        var hasDesc = this._items().length > 0 && this._selectedIndex >= 0;
        var topH = hasDesc ? (this._descH + this._dividerZoneH) : 0;
        var totalH = topH + this._curMainH;

        this._panelBaseX = Math.round((Graphics.width - PANEL_WIDTH) * 0.5 + HORIZONTAL_OFFSET_X);
        this._panelBaseY = Math.round((Graphics.height - totalH) * 0.5 + VERTICAL_OFFSET_Y);

        var slideOffset = Math.round((1 - eased) * PAGE_SLIDE_X);
        this._panelRoot.x = this._panelBaseX + slideOffset;
        this._panelRoot.y = this._panelBaseY;

        var targetPanelOp = this._dropdownOpen ? POPUP_BACK_DIM_OPACITY : 255;
        if (this._panelOpacityEase !== targetPanelOp) {
            this._panelOpacityEase += Math.sign(targetPanelOp - this._panelOpacityEase) *
                                      Math.min(Math.abs(targetPanelOp - this._panelOpacityEase), 18);
        }
        this._panelRoot.opacity = Math.round(this._panelOpacityEase * eased);
        this._dimSprite.opacity = Math.round(DIM_OPACITY * eased);

        var descX = Math.round((PANEL_WIDTH - this._descW) * 0.5);
        this._descWindow.visible = hasDesc;
        this._descTextSprite.visible = hasDesc;
        if (hasDesc) {
            this._descWindow.x = descX;
            this._descWindow.y = 0;
            this._descWindow.setSize(this._descW, this._descH);
            this._descTextSprite.x = Math.round(descX + this._descTextLeftInset);
            this._descTextSprite.y = Math.round(DESC_TEXT_PAD_Y);
        }

        this._itemDivider.update();
        var badgeW = this._itemDivider.badgeWidth();
        var badgeH = this._itemDivider.badgeHeight();
        var gapCenterY = hasDesc
            ? (this._descH + this._dividerZoneH * 0.5)
            : (this._dividerZoneH * 0.5);
        this._itemDivider.x = Math.round((PANEL_WIDTH - badgeW) * 0.5);
        this._itemDivider.y = Math.round(gapCenterY - badgeH * 0.5);

        var mainY = Math.round(topH);
        this._mainWindow.x = 0;
        this._mainWindow.y = mainY;
        this._mainWindow.setSize(this._curMainW, this._curMainH);

        this._scrollHintSprite.x = Math.round(PANEL_WIDTH + SCROLL_HINT_OFFSET_X);
        this._scrollHintSprite.y = Math.round(mainY + this._curMainH + SCROLL_HINT_OFFSET_Y);

        for (var i = 0; i < this._cellSprites.length; i++) {
            var sp = this._cellSprites[i];
            var g = this._cellGeometry(i);
            var lifted = (sp._entryIndex === this._selectedIndex);
            sp.setBasePos(g.x, g.y - (lifted ? 2 : 0)); // S7 hover lift
            if (sp._liftTone !== lifted) {
                sp._liftTone = lifted;
                sp.setColorTone(lifted ? [13, 13, 13, 0] : [0, 0, 0, 0]); // +5%
            }
        }
    };

    // ================================================================
    // Live Focus Bounds & Two-Snake Perimeter Focus Cursor
    // ================================================================
    PartyMenu_ItemSubViewController.prototype._getFocusBounds = function() {
        var cols = this._activeCols || 1;
        var visSlot = Math.max(0, this._selectedIndex - this._scrollRow * cols);
        var geom = this._cellGeometry(visSlot);
        for (var i = 0; i < this._cellSprites.length; i++) {
            var sp = this._cellSprites[i];
            if (sp && sp._entryIndex === this._selectedIndex) {
                var sx = sp.scale ? sp.scale.x : 1;
                var sy = sp.scale ? sp.scale.y : 1;
                var w = geom.w * sx;
                var h = geom.h * sy;
                var ax = sp.anchor ? sp.anchor.x : 0;
                var ay = sp.anchor ? sp.anchor.y : 0;
                return {
                    x: sp.x - ax * w,
                    y: sp.y - ay * h,
                    w: w,
                    h: h
                };
            }
        }
        return geom;
    };

    PartyMenu_ItemSubViewController.prototype._snakePointAtDistance = function(dist, w, h, thick) {
        var perim = Math.max(4, 2 * (w + h));
        var d = ((dist % perim) + perim) % perim;
        var spanX = Math.max(1, w - thick);
        var spanY = Math.max(1, h - thick);

        if (d < w) return { x: Math.min(spanX, Math.floor(d)), y: 0 };
        d -= w;
        if (d < h) return { x: spanX, y: Math.min(spanY, Math.floor(d)) };
        d -= h;
        if (d < w) return { x: Math.max(0, Math.min(spanX, w - 1 - Math.floor(d))), y: spanY };
        d -= w;
        return { x: 0, y: Math.max(0, Math.min(spanY, h - 1 - Math.floor(d))) };
    };

    PartyMenu_ItemSubViewController.prototype._drawSingleSnake = function(ctx, startDist, w, h, thick, headRgb, tailRgb) {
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

    PartyMenu_ItemSubViewController.prototype._syncSnakeCursor = function(instant) {
        var items = this._items();
        if (items.length <= 0 || this._selectedIndex < 0) {
            this._snakeBorder.visible = false;
            return;
        }

        var g = this._getFocusBounds();

        if (instant || !this._selRect.init) {
            this._selRect.x = g.x;
            this._selRect.y = g.y;
            this._selRect.w = g.w;
            this._selRect.h = g.h;
            this._selRect.init = true;
        } else {
            this._selRect.x += (g.x - this._selRect.x) * CURSOR_GLIDE_SPD;
            this._selRect.y += (g.y - this._selRect.y) * CURSOR_GLIDE_SPD;
            this._selRect.w += (g.w - this._selRect.w) * CURSOR_GLIDE_SPD;
            this._selRect.h += (g.h - this._selRect.h) * CURSOR_GLIDE_SPD;
        }

        var targetRgb = this._dropdownOpen ? SNAKE_DIM_RGB : SNAKE_HEAD_RGB;
        this._curSnakeRgb.r += (targetRgb.r - this._curSnakeRgb.r) * COLOR_LERP_SPD;
        this._curSnakeRgb.g += (targetRgb.g - this._curSnakeRgb.g) * COLOR_LERP_SPD;
        this._curSnakeRgb.b += (targetRgb.b - this._curSnakeRgb.b) * COLOR_LERP_SPD;

        var thick = Math.max(1, Math.round(SNAKE_THICKNESS));
        var bw = Math.max(16, Math.round(this._selRect.w + SELECTION_PAD * 2));
        var bh = Math.max(16, Math.round(this._selRect.h + SELECTION_PAD * 2));

        if (!this._snakeBorder._bmp || this._snakeBorder._bmp.width !== bw || this._snakeBorder._bmp.height !== bh) {
            this._snakeBorder._bmp = new Bitmap(bw, bh);
            this._snakeBorder.bitmap = this._snakeBorder._bmp;
        }

        var bmp = this._snakeBorder._bmp;
        var ctx = bmp._context;
        bmp.clear();

        var perim = Math.max(4, 2 * (bw + bh));
        this._snakeHeadDist = (this._snakeHeadDist + SNAKE_SPEED) % perim;
        var tailRgb = desaturateRgb(this._curSnakeRgb, SNAKE_TAIL_DESAT, SNAKE_TAIL_DARKEN);

        ctx.save();
        this._drawSingleSnake(ctx, this._snakeHeadDist, bw, bh, thick, this._curSnakeRgb, tailRgb);
        this._drawSingleSnake(ctx, this._snakeHeadDist + perim * 0.5, bw, bh, thick, this._curSnakeRgb, tailRgb);
        ctx.restore();
        bmp._setDirty();

        this._snakeBorder.visible = true;
        this._snakeBorder.x = Math.round(this._selRect.x - SELECTION_PAD);
        this._snakeBorder.y = Math.round(this._selRect.y - SELECTION_PAD);
    };

    PartyMenu_ItemSubViewController.prototype._syncPopupSnakeCursor = function(instant) {
        if (!this._dropdownOpen || !this._dropdownCards.length) {
            this._popupSnakeBorder.visible = false;
            return;
        }
        var card = this._dropdownCards[this._dropdownIndex] || this._dropdownCards[0];
        var tx = card._anchorX;
        var ty = card._anchorY;
        var tw = POPUP_CARD_W;
        var th = POPUP_CARD_H;

        if (instant || !this._popupSelRect.init) {
            this._popupSelRect.x = tx;
            this._popupSelRect.y = ty;
            this._popupSelRect.w = tw;
            this._popupSelRect.h = th;
            this._popupSelRect.init = true;
        } else {
            this._popupSelRect.x += (tx - this._popupSelRect.x) * CURSOR_GLIDE_SPD;
            this._popupSelRect.y += (ty - this._popupSelRect.y) * CURSOR_GLIDE_SPD;
            this._popupSelRect.w += (tw - this._popupSelRect.w) * CURSOR_GLIDE_SPD;
            this._popupSelRect.h += (th - this._popupSelRect.h) * CURSOR_GLIDE_SPD;
        }

        var thick = Math.max(1, Math.round(SNAKE_THICKNESS));
        var bw = Math.max(16, Math.round(this._popupSelRect.w + SELECTION_PAD * 2));
        var bh = Math.max(16, Math.round(this._popupSelRect.h + SELECTION_PAD * 2));

        if (!this._popupSnakeBorder._bmp || this._popupSnakeBorder._bmp.width !== bw || this._popupSnakeBorder._bmp.height !== bh) {
            this._popupSnakeBorder._bmp = new Bitmap(bw, bh);
            this._popupSnakeBorder.bitmap = this._popupSnakeBorder._bmp;
        }

        var bmp = this._popupSnakeBorder._bmp;
        var ctx = bmp._context;
        bmp.clear();

        var perim = Math.max(4, 2 * (bw + bh));
        this._popupSnakeDist = (this._popupSnakeDist + SNAKE_SPEED) % perim;
        var tailRgb = desaturateRgb(SNAKE_HEAD_RGB, SNAKE_TAIL_DESAT, SNAKE_TAIL_DARKEN);

        ctx.save();
        this._drawSingleSnake(ctx, this._popupSnakeDist, bw, bh, thick, SNAKE_HEAD_RGB, tailRgb);
        this._drawSingleSnake(ctx, this._popupSnakeDist + perim * 0.5, bw, bh, thick, SNAKE_HEAD_RGB, tailRgb);
        ctx.restore();
        bmp._setDirty();

        this._popupSnakeBorder.visible = true;
        this._popupSnakeBorder.x = Math.round(this._popupSelRect.x - SELECTION_PAD);
        this._popupSnakeBorder.y = Math.round(this._popupSelRect.y - SELECTION_PAD);
    };

    // ================================================================
    // Delayed Dynamic-Width Hover Tooltip (Fixed Font Size)
    // ================================================================
    PartyMenu_ItemSubViewController.prototype._getHoveredTargetAt = function(px, py) {
        if (this._dropdownOpen && this._dropdownContainer.visible) {
            var dMembers = $gameParty ? $gameParty.battleMembers() : [];
            var dropLocalX = px - this._dropdownContainer.x;
            var dropLocalY = py - this._dropdownContainer.y;
            for (var i = 0; i < this._dropdownCards.length; i++) {
                var card = this._dropdownCards[i];
                if (dropLocalX >= card._anchorX - 2 && dropLocalX <= card._anchorX + POPUP_CARD_W + 2 &&
                    dropLocalY >= card._anchorY - 2 && dropLocalY <= card._anchorY + POPUP_CARD_H + 2) {
                    var actor = dMembers[i];
                    if (actor) {
                        return { key: 'popup_' + i + '_' + actor.actorId(), kind: 'actor', actor: actor };
                    }
                }
            }
            return null;
        }

        var items = this._items();
        var localX = px - this._panelRoot.x;
        var localY = py - this._panelRoot.y;
        for (var c = 0; c < this._cellSprites.length; c++) {
            var sp = this._cellSprites[c];
            if (localX >= sp._anchorX - 2 && localX <= sp._anchorX + ICON_SIZE + 2 &&
                localY >= sp._anchorY - 2 && localY <= sp._anchorY + ICON_SIZE + 2) {
                var item = items[sp._entryIndex];
                if (item) {
                    return {
                        key: 'item_' + sp._entryIndex + '_' + item.id,
                        kind: 'item',
                        item: item,
                        usable: this._isUsableInMenu(item)
                    };
                }
            }
        }
        return null;
    };

    PartyMenu_ItemSubViewController.prototype._formatTooltipText = function(payload) {
        if (!payload) return '';
        if (payload.kind === 'actor' && payload.actor) {
            var a = payload.actor;
            if (a.isDead && a.isDead()) {
                return a.name() + ' · KO';
            }
            return a.name() + ' · HP ' + a.hp + '/' + a.mhp + ' · MP ' + a.mp + '/' + a.mmp;
        }
        if (payload.kind === 'item' && payload.item) {
            var count = ($gameParty && $gameParty.numItems) ? $gameParty.numItems(payload.item) : 0;
            var parts = [payload.item.name, 'x' + count];
            if (!payload.usable) parts.push('Unavailable');
            return parts.join(' · ');
        }
        return '';
    };

    PartyMenu_ItemSubViewController.prototype._renderTooltip = function(text, px, py) {
        if (!text) {
            this._tooltipSpr.visible = false;
            return;
        }
        var bmp = this._tooltipBmp;
        bmp.fontSize = TOOLTIP_FONT_SIZE;
        bmp.outlineWidth = SMALL_OUTLINE_WIDTH;
        var textW = Math.ceil(bmp.measureTextWidth(text));
        var boxW = Math.max(40, textW + 16);
        var boxH = Math.max(22, TOOLTIP_FONT_SIZE + 8);

        if (bmp.width !== boxW || bmp.height !== boxH) {
            bmp.resize(boxW, boxH);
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
        bmp.outlineWidth = SMALL_OUTLINE_WIDTH;
        bmp.drawText(text, 8, 2, boxW - 16, boxH - 4, 'center');
        bmp._setDirty();

        var tx = Math.max(8, Math.min(Graphics.width - boxW - 8, Math.round(px + 10)));
        var ty = Math.max(8, Math.min(Graphics.height - boxH - 8, Math.round(py - boxH - 6)));
        this._tooltipSpr.x = tx;
        this._tooltipSpr.y = ty;
        this._tooltipSpr.visible = true;
    };

    PartyMenu_ItemSubViewController.prototype._updateHoverTooltip = function() {
        var pos = this._getCursorXY();
        var hovered = this._getHoveredTargetAt(pos.x, pos.y);
        if (!hovered) {
            this._hoverKey = '';
            this._hoverPayload = null;
            this._resetHoverTooltip();
            return;
        }
        if (hovered.key !== this._hoverKey) {
            this._hoverKey = hovered.key;
            this._hoverPayload = hovered;
            this._resetHoverTooltip();
            return;
        }

        this._hoverFrames += 1;
        var elapsedMs = nowMs() - this._hoverStartMs;
        if (!this._tooltipVisible && (elapsedMs >= TOOLTIP_HOVER_MS || this._hoverFrames >= TOOLTIP_HOVER_FRAMES)) {
            this._tooltipText = this._formatTooltipText(this._hoverPayload);
            this._tooltipVisible = true;
        }
        if (this._tooltipVisible) {
            this._renderTooltip(this._tooltipText, pos.x, pos.y);
        }
    };

    // ================================================================
    // Navigation, Wheel Scrolling, Actor Tab Keys & Unified Hit-Testing
    // ================================================================
    PartyMenu_ItemSubViewController.prototype._scrollByWheel = function(dir) {
        if (this._dropdownOpen) {
            var members = $gameParty ? $gameParty.battleMembers() : [];
            if (members.length > 1) {
                this._dropdownIndex = (this._dropdownIndex + dir + members.length) % members.length;
                SoundManager.playCursor();
                this._syncPopupPreview();
            }
            return;
        }
        if (this._totalRows > this._visibleRows) {
            var maxScroll = this._totalRows - this._visibleRows;
            var nextRow = Math.max(0, Math.min(maxScroll, this._scrollRow + dir));
            if (nextRow !== this._scrollRow) {
                this._scrollRow = nextRow;
                var cols = this._activeCols || 1;
                this._selectedIndex = Math.max(0, Math.min(this._items().length - 1, this._scrollRow * cols));
                SoundManager.playCursor();
                this._refreshCells();
                this._refreshDescription();
            }
        } else if (this._items().length > 1) {
            this._moveSelection(0, dir);
        }
    };

    PartyMenu_ItemSubViewController.prototype._cycleActorTab = function(delta) {
        if (!this._scene || typeof this._scene.cyclePartyTab !== 'function') return;
        this._resetHoverTooltip();
        this._scene.cyclePartyTab(delta);
        if (this._dropdownOpen) {
            var members = $gameParty ? $gameParty.battleMembers() : [];
            var activeActor = this._scene.currentActor ? this._scene.currentActor() : null;
            if (activeActor && members.length > 0) {
                for (var i = 0; i < members.length; i++) {
                    if (members[i].actorId() === activeActor.actorId()) {
                        this._dropdownIndex = i;
                        break;
                    }
                }
            }
            this._syncPopupPreview();
        }
    };

    PartyMenu_ItemSubViewController.prototype._pollActorTabKeys = function() {
        if (Input.isTriggered('pageup')) {
            this._cycleActorTab(-1);
            return;
        }
        if (Input.isTriggered('pagedown')) {
            this._cycleActorTab(1);
            return;
        }
        if (Input._currentState) {
            var lHeld = !!Input._currentState[KEY_LEFT_TAB];
            var rHeld = !!Input._currentState[KEY_RIGHT_TAB];
            if (lHeld && !this._prevLeftHeld) this._cycleActorTab(-1);
            if (rHeld && !this._prevRightHeld) this._cycleActorTab(1);
            this._prevLeftHeld = lHeld;
            this._prevRightHeld = rHeld;
        }
    };

    PartyMenu_ItemSubViewController.prototype._findCellSprite = function(entryIndex) {
        for (var i = 0; i < this._cellSprites.length; i++) {
            if (this._cellSprites[i]._entryIndex === entryIndex) {
                return this._cellSprites[i];
            }
        }
        return null;
    };

    PartyMenu_ItemSubViewController.prototype._moveSelection = function(dCol, dRow) {
        var items = this._items();
        var count = items.length;
        if (count <= 1) return;

        var cols = this._activeCols || 1;
        var row = Math.floor(this._selectedIndex / cols);
        var col = this._selectedIndex % cols;
        var maxRow = Math.ceil(count / cols) - 1;

        if (dCol !== 0) {
            col = (col + dCol + cols) % cols;
            var cand = row * cols + col;
            if (cand >= count) cand = count - 1;
            this._selectedIndex = cand;
        }
        if (dRow !== 0) {
            row = (row + dRow + (maxRow + 1)) % (maxRow + 1);
            var cand2 = row * cols + col;
            if (cand2 >= count) cand2 = count - 1;
            this._selectedIndex = cand2;
        }

        SoundManager.playCursor();
        this._refreshCells();
        this._refreshDescription();
    };

    PartyMenu_ItemSubViewController.prototype._applyItemToActor = function(item, actor, cardIndex) {
        var card = (typeof cardIndex === 'number') ? this._dropdownCards[cardIndex] : null;
        if (!item || !actor || !this._isUsableInMenu(item)) {
            if (card) card.triggerWiggle();
            SoundManager.playBuzzer();
            return;
        }
        var targets = item.scope === 2 ? $gameParty.members() : [actor];
        var action = new Game_Action(actor);
        action.setItemObject(item);
        var used = false;
        for (var i = 0; i < targets.length; i++) {
            var t = targets[i];
            if (t && action.testApply(t)) {
                action.apply(t);
                used = true;
            }
        }
        if (used) {
            if (card) card.triggerPressVibration();
            $gameParty.consumeItem(item);
            if (window.RelicGridCore) window.RelicGridCore.refreshActorGrants(actor);
            SoundManager.playUseItem();
            this._dropdownOpen = false;
            this._dropdownContainer.visible = false;
            this._resetHoverTooltip();
            this._computeTargetDimensions();
            this._refreshCells();
            this._refreshDescription();
            if (this._scene && typeof this._scene._refreshAll === 'function') {
                this._scene._refreshAll();
            }
        } else {
            if (card) card.triggerWiggle();
            SoundManager.playBuzzer();
        }
    };

    PartyMenu_ItemSubViewController.prototype._activateFocus = function() {
        var items = this._items();
        var item = items[this._selectedIndex];
        var cellSpr = this._findCellSprite(this._selectedIndex);
        if (!item || !this._isUsableInMenu(item)) {
            if (cellSpr) cellSpr.triggerWiggle();
            SoundManager.playBuzzer();
            return;
        }
        if (cellSpr) cellSpr.triggerPressVibration();

        var members = $gameParty ? $gameParty.battleMembers() : [];
        if (members.length <= 0) {
            if (cellSpr) cellSpr.triggerWiggle();
            SoundManager.playBuzzer();
            return;
        }
        var activeActor = this._scene.currentActor ? this._scene.currentActor() : null;
        var idx = 0;
        if (activeActor) {
            for (var i = 0; i < members.length; i++) {
                if (members[i].actorId() === activeActor.actorId()) {
                    idx = i;
                    break;
                }
            }
        }
        this._dropdownIndex = idx;
        this._dropdownOpen = true;
        this._resetHoverTooltip();
        SoundManager.playOk();
        this._refreshDropdown();
    };

    PartyMenu_ItemSubViewController.prototype._hitTestAt = function(px, py) {
        if (this._dropdownOpen && this._dropdownContainer.visible) {
            var dropLocalX = px - this._dropdownContainer.x;
            var dropLocalY = py - this._dropdownContainer.y;
            for (var i = 0; i < this._dropdownCards.length; i++) {
                var card = this._dropdownCards[i];
                if (dropLocalX >= card._anchorX - 2 && dropLocalX <= card._anchorX + POPUP_CARD_W + 2 &&
                    dropLocalY >= card._anchorY - 2 && dropLocalY <= card._anchorY + POPUP_CARD_H + 2) {
                    return { target: 'popup_card', index: i };
                }
            }
            return { target: 'popup_outside' };
        }

        var localX = px - this._panelRoot.x;
        var localY = py - this._panelRoot.y;
        for (var c = 0; c < this._cellSprites.length; c++) {
            var sp = this._cellSprites[c];
            if (localX >= sp._anchorX - 2 && localX <= sp._anchorX + ICON_SIZE + 2 &&
                localY >= sp._anchorY - 2 && localY <= sp._anchorY + ICON_SIZE + 2) {
                return { target: 'item_cell', index: sp._entryIndex };
            }
        }
        return null;
    };

    PartyMenu_ItemSubViewController.prototype._updateInput = function() {
        if (typeof TouchInput !== 'undefined' && TouchInput && TouchInput.wheelY) {
            this._scrollByWheel(TouchInput.wheelY > 0 ? 1 : -1);
        }

        if (Input.isTriggered('cancel') || TouchInput.isCancelled()) {
            if (TouchInput && TouchInput._cancelled !== undefined) TouchInput._cancelled = false;
            if (this._dropdownOpen) {
                this._dropdownOpen = false;
                this._dropdownContainer.visible = false;
                this._resetHoverTooltip();
                SoundManager.playCancel();
                return;
            }
            this._scene._handleCancel();
            return;
        }

        this._pollActorTabKeys();

        if (this._dropdownOpen) {
            var members = $gameParty ? $gameParty.battleMembers() : [];
            if (Input.isRepeated('left') || Input.isRepeated('up')) {
                this._dropdownIndex = (this._dropdownIndex - 1 + members.length) % members.length;
                SoundManager.playCursor();
                this._syncPopupPreview();
            } else if (Input.isRepeated('right') || Input.isRepeated('down')) {
                this._dropdownIndex = (this._dropdownIndex + 1) % members.length;
                SoundManager.playCursor();
                this._syncPopupPreview();
            } else if (Input.isTriggered('ok')) {
                this._applyItemToActor(this._items()[this._selectedIndex], members[this._dropdownIndex], this._dropdownIndex);
            }
        } else {
            if (Input.isRepeated('left'))       { this._moveSelection(-1, 0); }
            else if (Input.isRepeated('right')) { this._moveSelection(1, 0); }
            else if (Input.isRepeated('up'))    { this._moveSelection(0, -1); }
            else if (Input.isRepeated('down'))  { this._moveSelection(0, 1); }

            if (Input.isTriggered('ok')) {
                this._activateFocus();
            }
        }

        if (typeof TouchInput !== 'undefined' && TouchInput) {
            var cursor = this._getCursorXY();
            var mx = cursor.x;
            var my = cursor.y;
            var moved = (mx !== this._lastMouseX || my !== this._lastMouseY || (TouchInput.isMoved && TouchInput.isMoved()));
            this._lastMouseX = mx;
            this._lastMouseY = my;

            var hit = this._hitTestAt(mx, my);
            if (moved && hit) {
                if (hit.target === 'popup_card' && this._dropdownIndex !== hit.index) {
                    this._dropdownIndex = hit.index;
                    SoundManager.playCursor();
                    this._syncPopupPreview();
                } else if (hit.target === 'item_cell' && this._selectedIndex !== hit.index) {
                    this._selectedIndex = hit.index;
                    SoundManager.playCursor();
                    this._refreshDescription();
                }
            }

            if (TouchInput.isTriggered()) {
                this._resetHoverTooltip();
                if (TouchInput._triggered !== undefined) TouchInput._triggered = false;
                if (TouchInput._released !== undefined) TouchInput._released = false;
                if (hit) {
                    if (hit.target === 'popup_card') {
                        var dMembers = $gameParty ? $gameParty.battleMembers() : [];
                        this._dropdownIndex = hit.index;
                        this._applyItemToActor(this._items()[this._selectedIndex], dMembers[hit.index], hit.index);
                    } else if (hit.target === 'popup_outside') {
                        this._dropdownOpen = false;
                        this._dropdownContainer.visible = false;
                        SoundManager.playCancel();
                    } else if (hit.target === 'item_cell') {
                        this._selectedIndex = hit.index;
                        this._refreshDescription();
                        this._activateFocus();
                    }
                }
            }
        }
    };

    PartyMenu_ItemSubViewController.prototype.update = function() {
        if (!this._visible) return;

        if (this._openProgress < 1) {
            this._openProgress = Math.min(1, this._openProgress + PAGE_TRANS_SPEED);
        }

        this._curMainW += (this._targetMainW - this._curMainW) * WINDOW_RESIZE_SPEED;
        this._curMainH += (this._targetMainH - this._curMainH) * WINDOW_RESIZE_SPEED;

        this._applyLayout(this._openProgress);
        this._syncSnakeCursor(false);
        this._syncPopupSnakeCursor(false);
        this._updateInput();
        this._updateHoverTooltip();
    };

    // ================================================================
    // Hook Scene_PartyMenu for 'item' Sub-Panel
    // ================================================================
    var _PMIS_Scene_PartyMenu_create = Scene_PartyMenu.prototype.create;
    Scene_PartyMenu.prototype.create = function() {
        _PMIS_Scene_PartyMenu_create.call(this);
        this._itemSubView = new PartyMenu_ItemSubViewController(this);
    };

    var _PMIS_Scene_PartyMenu_terminate = Scene_PartyMenu.prototype.terminate;
    Scene_PartyMenu.prototype.terminate = function() {
        if (this._itemSubView && typeof this._itemSubView.detachListeners === 'function') {
            this._itemSubView.detachListeners();
        }
        _PMIS_Scene_PartyMenu_terminate.call(this);
    };

    var _PMIS_Scene_PartyMenu_activateTargetKey = Scene_PartyMenu.prototype._activateTargetKey;
    Scene_PartyMenu.prototype._activateTargetKey = function(key) {
        if (key === 'item') {
            this._setFocusKey('item', true);
            SoundManager.playOk();
            this._activeSubPanel = 'item';
            if (this._subPanelBanner) this._subPanelBanner.visible = false;
            if (this._itemSubView) this._itemSubView.open();
            return;
        }
        _PMIS_Scene_PartyMenu_activateTargetKey.call(this, key);
    };

    var _PMIS_Scene_PartyMenu_handleCancel = Scene_PartyMenu.prototype._handleCancel;
    Scene_PartyMenu.prototype._handleCancel = function() {
        if (this._activeSubPanel === 'item' && this._itemSubView && this._itemSubView.isVisible()) {
            this._itemSubView.close();
            this._activeSubPanel = null;
            this._refreshSubPanelBanner();
            this._setFocusKey('item', true);
            SoundManager.playCancel();
            return;
        }
        _PMIS_Scene_PartyMenu_handleCancel.call(this);
    };

    var _PMIS_Scene_PartyMenu_update = Scene_PartyMenu.prototype.update;
    Scene_PartyMenu.prototype.update = function() {
        if (this._activeSubPanel === 'item' && this._itemSubView && this._itemSubView.isVisible()) {
            Scene_Base.prototype.update.call(this);
            this._itemSubView.update();
            return;
        }
        _PMIS_Scene_PartyMenu_update.call(this);
    };
})();