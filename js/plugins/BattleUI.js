/*:
 * @plugindesc v1.4 Battle UI: TP gauge, party status HUD, announcement banner, combo counter, diamond action menu, snake focus cursor, hover tooltips, and ally highlight/dimming.
 * @author
 *
 * @param Party Panel Background
 * @desc Optional background image (img/pictures/). Leave empty for none.
 * @default
 *
 * @param Ally Ready SE
 * @desc SE filename played when an ally gauge fills. Leave empty to disable.
 * @default
 *
 * @param Segment 1 SE
 * @desc SE played when TP gauge segment 1 fills. Leave empty for silent.
 * @default
 *
 * @param Segment 2 SE
 * @desc SE played when TP gauge segment 2 fills. Leave empty for silent.
 * @default
 *
 * @param Segment 3 SE
 * @desc SE played when TP gauge segment 3 fills. Leave empty for silent.
 * @default
 *
 * @param Diamond Center X
 * @desc X center of the 4-corner diamond action menu.
 * @default 480
 *
 * @param Diamond Center Y
 * @desc Y center of the 4-corner diamond action menu.
 * @default 450
 *
 * @param Diamond Radius X
 * @desc Horizontal distance from diamond center to Left/Right action corners (px).
 * @default 64
 *
 * @param Diamond Radius Y
 * @desc Vertical distance from diamond center to Top/Bottom action corners (px).
 * @default 48
 *
 * @param Extra Ok Key Codes
 * @desc Comma-separated extra keyboard keyCodes that act as Ok (e.g. 13, 32).
 * @default
 *
 * @param Extra Cancel Key Codes
 * @desc Comma-separated extra keyboard keyCodes that act as Cancel (e.g. 27, 88).
 * @default
 *
 * @help
 * BattleUI.js (v1.4)
 * ===================================
 * Home to HUD elements, diamond command UI, chasing snake focus cursor,
 * active-ally edge-glow snake, and dim/desaturation on unselected allies.
 * Pairs with BattleSubMenu.js and requires BattleEngine.js.
 */
(function() {
    'use strict';

    var params = PluginManager.parameters('BattleUI');
    var PARTY_BG      = String(params['Party Panel Background'] || '');
    var ALLY_READY_SE = String(params['Ally Ready SE']          || '');
    var SEG1_SE       = String(params['Segment 1 SE']           || '');
    var SEG2_SE       = String(params['Segment 2 SE']           || '');
    var SEG3_SE       = String(params['Segment 3 SE']           || '');

    function parseKeyCodes(raw) {
        var out = [];
        if (!raw) return out;
        var parts = String(raw).split(',');
        for (var i = 0; i < parts.length; i++) {
            var n = Number(parts[i].trim());
            if (!isNaN(n) && n > 0 && out.indexOf(n) < 0) out.push(n);
        }
        return out;
    }

    var EXTRA_OK_CODES     = parseKeyCodes(params['Extra Ok Key Codes']);
    var EXTRA_CANCEL_CODES = parseKeyCodes(params['Extra Cancel Key Codes']);

    // ================================================================
    // Customization — Layout, Dimensions, Offsets, Colors & Effects
    // ================================================================
    var SCREEN_W = Graphics.width || 960;
    var SCREEN_H = Graphics.height || 540;
    var BATTLE_SPRITE_DIR = 'img/battle/';

    // Top HUD layout (960x540 base)
    var TP_X = 72,   TP_Y = 8,   TP_W = 816, TP_H = 24;

    var ANN_SLICE_H        = 32;
    var ANN_LEFT_W         = 10;
    var ANN_MID_W          = 53;
    var ANN_RIGHT_W        = 10;
    var ANN_MIN_MID_W      = 53;
    var ANN_MAX_W          = 440;
    var ANN_PAD_X          = 8;
    var ANN_TOP_Y          = TP_Y + TP_H + 8;
    var ANN_FADE_SPEED     = 14;
    var ANN_SLIDE_LERP     = 0.10;
    var ANN_BOB_AMP        = 1.5;
    var ANN_BOB_SPEED      = 0.035;

    var COMBO_FLOAT_X         = SCREEN_W - 30;
    var COMBO_FLOAT_Y         = 72;
    var COMBO_GLYPH_W         = 24;
    var COMBO_GLYPH_H         = 32;
    var COMBO_GLYPH_ORDER     = '0123456789!+';
    var COMBO_GLYPH_SPACING   = -2;
    var COMBO_FLOAT_SCALE     = 1.25;
    var COMBO_POP_FRAMES      = 10;
    var COMBO_FLOAT_BOB_AMP   = 3;
    var COMBO_FLOAT_BOB_SPEED = 0.08;
    var COMBO_FADE_FRAMES     = 12;

    // Bottom HUD layout
    var PARTY_X = 12;
    var PARTY_W = 340;
    var PARTY_H = 180;
    var PARTY_Y = SCREEN_H - PARTY_H - 6;
    var PARTY_MAX_MEMBERS = 3;

    var CMD_W = 220;
    var CMD_H = 168;
    var BOT_H = CMD_H;
    var CMD_X = Math.floor((SCREEN_W - CMD_W) / 2);
    var BOT_Y = SCREEN_H - BOT_H - 6;

    // Diamond action menu positioning
    var DIAMOND_CENTER_X = Number(params['Diamond Center X'] || (CMD_X + Math.floor(CMD_W / 2)));
    var DIAMOND_CENTER_Y = Number(params['Diamond Center Y'] || (BOT_Y + Math.floor(BOT_H / 2)));
    var DIAMOND_RADIUS_X = Number(params['Diamond Radius X'] || 64);
    var DIAMOND_RADIUS_Y = Number(params['Diamond Radius Y'] || 48);
    var DIAMOND_OFFSET_X = 0;
    var DIAMOND_OFFSET_Y = -30;

    var ACTION_MENU_FILE     = 'actionmenu';
    var ACTION_BODY_W        = 24;
    var ACTION_BORDER_W      = 8;
    var ACTION_SPRITE_H      = 32;
    var ACTION_TEXT_INNER_W  = 18;
    var ACTION_TEXT_PAD_X    = 3;
    var ACTION_NODE_FONT_SZ  = 15;
    var ACTION_TEXT_OFFSET_Y = 0;
    var FONT_SIZE_TOOLTIP    = 14;
    var TEXT_OUTLINE_WIDTH   = 2;
    var TOOLTIP_HOVER_MS     = 1000;
    var TOOLTIP_HOVER_FRAMES = 60;

    var COMPASS_FILE                 = 'compass';
    var COMPASS_SIZE                 = 128;
    var COMPASS_POINTER_FILE         = 'compass_pointer';
    var COMPASS_POINTER_W            = 28;
    var COMPASS_POINTER_H            = 32;
    var COMPASS_POINTER_REACH_OFFSET = 0;

    var EMPTY_FRAME_FILE = 'empty_icon_frame';

    // Portrait (48x48) & 1px overlap with gauges
    var PORTRAIT_SIZE     = 48;
    var PORTRAIT_SCALE_X  = 1.0;
    var PORTRAIT_SCALE_Y  = 1.0;
    var PORTRAIT_OFFSET_X = 2;
    var PORTRAIT_OFFSET_Y = 0;
    var GAUGE_OVERLAP_PX  = 1;

    // Gauge sizes: HP/MP = 128x12, Action = 96x8 (order: HP -> MP -> Action)
    var BAR_HP_W        = 128;
    var BAR_HP_H        = 12;
    var BAR_MP_W        = 128;
    var BAR_MP_H        = 12;
    var BAR_ACT_W       = 96;
    var BAR_ACT_H       = 8;
    var BAR_HP_OFFSET_Y = 1;
    var BAR_GAP_Y       = 2;

    // Gauge motion & pulse tuning
    var BAR_LERP_SPEED        = 0.18;
    var BAR_TRAIL_LERP_SPEED  = 0.06;
    var BAR_TRAIL_HOLD_FRAMES = 14;
    var BAR_TRAIL_OPACITY     = 130;
    var LOW_HP_THRESHOLD      = 0.25;
    var LOW_HP_PULSE_SPEED    = 0.10;
    var LOW_HP_OPACITY_DELTA  = 35;

    // Action gauge edge gleam, ready burst & ambient full motes
    var ACTION_TIP_COLOR      = '#fff3a1';
    var ACTION_TIP_WIDTH      = 2;
    var ACTION_PARTICLE_COLOR = '#ffcc44';
    var ACTION_PARTICLE_COUNT = 8;
    var ACTION_PARTICLE_LIFE  = 24;
    var ACTION_MOTE_INTERVAL  = 14;
    var ACTION_MOTE_LIFE      = 28;
    var RATIO_EPSILON         = 0.001;

    // Status icons below action gauge
    var STATUS_ICON_SIZE = 16;
    var STATUS_ICON_GAP  = 2;
    var STATUS_OFFSET_X  = 0;
    var STATUS_OFFSET_Y  = 2;
    var STATUS_MAX_ICONS = 6;

    var HUD_REVEAL_FADE_SPEED = 12;
    var _hudRevealAlpha = 0;

    // Open/close transition & mode tint tuning
    var PAGE_TRANS_SPEED = 0.085;
    var PAGE_SLIDE_X     = 24;
    var MODE_TINT_LERP   = 0.24;

    // Compass dial drift & pointer motion tuning
    var COMPASS_DRIFT_SPEED       = 0.0025;
    var COMPASS_BREATHE_SPEED     = 0.04;
    var COMPASS_BREATHE_MIN_ALPHA = 215;
    var COMPASS_BREATHE_MAX_ALPHA = 255;

    var POINTER_POS_LERP       = 0.36;
    var POINTER_ROT_LERP       = 0.38;
    var POINTER_NUDGE_DIST     = 4;
    var POINTER_NUDGE_FRAMES   = 7;
    var POINTER_CONFIRM_RECOIL = 4;

    // Snake focus cursor tuning
    var CURSOR_GLIDE_SPD    = 0.36;
    var SELECTION_PAD       = 4;
    var SNAKE_THICKNESS     = 2;
    var SNAKE_LENGTH        = 56;
    var SNAKE_SPEED         = 2.2;
    var SNAKE_TAIL_DESAT    = 0.55;
    var SNAKE_TAIL_DARKEN   = 0.78;
    var SNAKE_MIN_ALPHA     = 0.14;
    var SNAKE_MAX_ALPHA     = 1.00;

    // Node idle float, focus shift, vibration, bounce, wiggle, dim/desaturate & confirm
    var NODE_IDLE_FLOAT_AMP      = 1.25;
    var NODE_IDLE_FLOAT_SPEED    = 0.000;
    var NODE_UNSELECTED_INWARD   = 3;
    var NODE_SELECTED_OUTWARD    = 4;
    var NODE_SELECTED_SCALE      = 1.03;
    var NODE_SELECTED_OPACITY    = 255;
    var NODE_UNSELECTED_OPACITY  = 185;
    var NODE_DISABLED_OPACITY    = 112;
    var NODE_SELECTED_TINT       = 0xFFFFFF;
    var NODE_UNSELECTED_TINT     = 0xC6CEDB;
    var NODE_DISABLED_TINT       = 0x767C86;
    var NODE_DESATURATE_UNSEL    = 0.35;
    var NODE_DESATURATE_DISABLED = 0.90;

    var BTN_VIBRATE_FRAMES    = 7;
    var BTN_VIBRATE_AMP_X     = 2.2;
    var BTN_VIBRATE_AMP_Y     = 1.4;
    var WIGGLE_DURATION       = 18;
    var WIGGLE_AMPLITUDE_X    = 6;
    var WIGGLE_FREQ           = 1.25;
    var CONFIRM_BOUNCE_FRAMES = 10;

    var CONFIRM_ANIM_FRAMES = 8;
    var CONFIRM_KICK_DIST   = 6;
    var CONFIRM_FLASH_COLOR = 'rgba(255, 246, 195, 0.85)';
    var HOVER_HIT_HALF_W    = 64;
    var HOVER_HIT_HALF_H    = 22;

    var NODE_ACCENTS = {
        attack:  { rgb: [255, 118, 92],  hint: 'Standard strike' },
        magic:   { rgb: [96, 178, 255],  hint: 'Cast elemental magic' },
        special: { rgb: [255, 216, 59],  hint: 'Unleash Limit' },
        items:   { rgb: [112, 224, 144], hint: 'Use an item from bag' }
    };

    // Active ally edge-glow snake (3px perimeter trail, two opposite snakes)
    var EDGE_SNAKE_LENGTH    = 24;
    var EDGE_SNAKE_SPEED     = 2.0;
    var EDGE_SNAKE_THICKNESS = 2;
    var EDGE_SNAKE_PAD       = 3;
    var EDGE_SNAKE_HEAD_RGB  = [255, 224, 92];
    var EDGE_SNAKE_TAIL_RGB  = [235, 152, 24];
    var EDGE_SNAKE_MIN_ALPHA = 0.12;
    var EDGE_SNAKE_MAX_ALPHA = 1.0;

    // Dimmed / desaturated state for unselected allies during an ally's turn
    var ALLY_DIM_FACTOR     = 0.9;
    var ALLY_DIM_OPACITY    = Math.round(255 * ALLY_DIM_FACTOR);
    var ALLY_DIM_DESAT      = 0.35;
    var ALLY_DIM_TINT       = 0xDCE2EC;
    var ALLY_DIM_LERP_SPEED = 0.25;

    function nowMs() {
        if (typeof performance !== 'undefined' && performance.now) {
            return performance.now();
        }
        return Date.now();
    }

    function desaturateRgb(rgbArr, amount, darkenFactor) {
        var sat = Math.max(0, Math.min(1, amount || 0));
        var shade = darkenFactor != null ? darkenFactor : 1;
        var r0 = rgbArr[0], g0 = rgbArr[1], b0 = rgbArr[2];
        var lum = 0.299 * r0 + 0.587 * g0 + 0.114 * b0;
        return [
            Math.max(0, Math.min(255, Math.round((r0 * (1 - sat) + lum * sat) * shade))),
            Math.max(0, Math.min(255, Math.round((g0 * (1 - sat) + lum * sat) * shade))),
            Math.max(0, Math.min(255, Math.round((b0 * (1 - sat) + lum * sat) * shade)))
        ];
    }

    function rgbToHex(rgbArr) {
        var r = Math.max(0, Math.min(255, Math.round(rgbArr[0]))).toString(16);
        var g = Math.max(0, Math.min(255, Math.round(rgbArr[1]))).toString(16);
        var b = Math.max(0, Math.min(255, Math.round(rgbArr[2]))).toString(16);
        if (r.length < 2) r = '0' + r;
        if (g.length < 2) g = '0' + g;
        if (b.length < 2) b = '0' + b;
        return '#' + r + g + b;
    }

    function isExtraKeyPressed(codeList) {
        if (!codeList || codeList.length === 0 || !Input || !Input._currentState) return false;
        for (var i = 0; i < codeList.length; i++) {
            if (Input._currentState[codeList[i]]) return true;
        }
        return false;
    }

    function getActiveComboTotal() {
        if (window.BattleDamage && typeof window.BattleDamage.comboState === 'function') {
            var bd = window.BattleDamage.comboState();
            if (bd) {
                if (typeof bd.totalDamage === 'number') return bd.totalDamage;
                if (typeof bd.total === 'number') return bd.total;
            }
        }
        if (BattleManager && typeof BattleManager.comboState === 'function') {
            var bm = BattleManager.comboState();
            if (bm) {
                if (typeof bm.total === 'number') return bm.total;
                if (typeof bm.totalDamage === 'number') return bm.totalDamage;
            }
        }
        return 0;
    }

    function updateHudRevealAlpha() {
        var ready = !(BattleManager.isIntroRevealDone && !BattleManager.isIntroRevealDone());
        if (!ready) {
            _hudRevealAlpha = 0;
        } else if (_hudRevealAlpha < 255) {
            _hudRevealAlpha = Math.min(255, _hudRevealAlpha + HUD_REVEAL_FADE_SPEED);
        }
        return _hudRevealAlpha;
    }

    function getBarSize(kind) {
        if (kind === 'mp')     return { w: BAR_MP_W,  h: BAR_MP_H };
        if (kind === 'action') return { w: BAR_ACT_W, h: BAR_ACT_H };
        return { w: BAR_HP_W, h: BAR_HP_H };
    }

    function getActorPortraitName(actor) {
        if (!actor || !actor._actorId) return '';
        var dataActor = $dataActors[actor._actorId];
        if (!dataActor || !dataActor.note) return '';
        var m = dataActor.note.match(/\$portrait:([^\s]+)/i);
        return m ? m[1] : '';
    }

    var _battleSpriteCache = {};
    var _fallbackCache = {};
    function loadBattleSprite(filename) {
        if (!filename) return null;
        if (_battleSpriteCache[filename]) return _battleSpriteCache[filename];
        var bmp = ImageManager.loadBitmap(BATTLE_SPRITE_DIR, filename, 0, true);
        _battleSpriteCache[filename] = bmp;
        return bmp;
    }

    function getFallbackRectBitmap(w, h, fillStyle, strokeStyle) {
        var key = w + 'x' + h + '|' + fillStyle + '|' + (strokeStyle || '');
        if (_fallbackCache[key]) return _fallbackCache[key];
        var bmp = new Bitmap(Math.max(4, Math.round(w)), Math.max(4, Math.round(h)));
        var ctx = bmp._context;
        ctx.save();
        ctx.fillStyle = fillStyle;
        ctx.fillRect(0, 0, bmp.width, bmp.height);
        if (strokeStyle) {
            ctx.strokeStyle = strokeStyle;
            ctx.lineWidth = 2;
            ctx.strokeRect(1, 1, bmp.width - 2, bmp.height - 2);
        }
        ctx.restore();
        bmp._setDirty();
        _fallbackCache[key] = bmp;
        return bmp;
    }

    function createDesaturateFilter(targetSprite) {
        if (!targetSprite) return null;
        if (window.PIXI && PIXI.filters && PIXI.filters.ColorMatrixFilter && Graphics.isWebGL && Graphics.isWebGL()) {
            var filter = new PIXI.filters.ColorMatrixFilter();
            var existing = Array.isArray(targetSprite.filters) ? targetSprite.filters.slice() : [];
            existing.push(filter);
            targetSprite.filters = existing;
            return filter;
        }
        return null;
    }

    function applyFilterSaturation(filter, stateCache, satAmount) {
        if (!filter || !stateCache) return;
        var clamped = Math.max(0, Math.min(1, satAmount));
        if (stateCache.lastSat === clamped) return;
        stateCache.lastSat = clamped;
        filter.reset();
        if (clamped > 0.001) {
            filter.saturate(-clamped, false);
        }
    }

    var BAR_ASSETS = {
        hp: {
            empty: loadBattleSprite('health_bar_empty'),
            full:  loadBattleSprite('health_bar_full')
        },
        mp: {
            empty: loadBattleSprite('mana_bar_empty'),
            full:  loadBattleSprite('mana_bar_full')
        },
        action: {
            empty: loadBattleSprite('action_bar_empty'),
            full:  loadBattleSprite('action_bar_full')
        }
    };

    var EMPTY_ICON_FRAME_BMP  = loadBattleSprite(EMPTY_FRAME_FILE);
    var ACTION_MENU_SHEET_BMP = loadBattleSprite(ACTION_MENU_FILE);
    var COMPASS_BMP           = loadBattleSprite(COMPASS_FILE);
    var COMPASS_POINTER_BMP   = loadBattleSprite(COMPASS_POINTER_FILE);
    var ACTION_ICON_BMPS = {
        1: loadBattleSprite('actionmenu_icon1'),
        2: loadBattleSprite('actionmenu_icon2'),
        3: loadBattleSprite('actionmenu_icon3'),
        4: loadBattleSprite('actionmenu_icon4')
    };

    // ================================================================
    // Sprite_DiamondSnakeCursor – smooth snake border around _getFocusBounds()
    // ================================================================
    function Sprite_DiamondSnakeCursor() { this.initialize.apply(this, arguments); }
    Sprite_DiamondSnakeCursor.prototype = Object.create(Sprite.prototype);
    Sprite_DiamondSnakeCursor.prototype.constructor = Sprite_DiamondSnakeCursor;

    Sprite_DiamondSnakeCursor.prototype.initialize = function() {
        Sprite.prototype.initialize.call(this);
        this._rect = { x: 0, y: 0, w: 64, h: 32, init: false };
        this._snakeHeadDist = 0;
        this._bmp = new Bitmap(72, 40);
        this.bitmap = this._bmp;
        this.visible = false;
    };

    Sprite_DiamondSnakeCursor.prototype.reset = function() {
        this._rect.init = false;
        this._snakeHeadDist = 0;
        this.visible = false;
    };

    Sprite_DiamondSnakeCursor.prototype._pointAtDistance = function(dist, w, h, thick) {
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

    Sprite_DiamondSnakeCursor.prototype._drawSingleSnake = function(ctx, startDist, w, h, thick, headRgb, tailRgb) {
        var perim = Math.max(4, 2 * (w + h));
        var len = Math.max(1, Math.min(SNAKE_LENGTH, Math.floor(perim * 0.45)));
        for (var s = 0; s < len; s++) {
            var frac = len > 1 ? (s / (len - 1)) : 0;
            var alpha = SNAKE_MAX_ALPHA + (SNAKE_MIN_ALPHA - SNAKE_MAX_ALPHA) * frac;
            var r = Math.round(headRgb[0] + (tailRgb[0] - headRgb[0]) * frac);
            var g = Math.round(headRgb[1] + (tailRgb[1] - headRgb[1]) * frac);
            var b = Math.round(headRgb[2] + (tailRgb[2] - headRgb[2]) * frac);
            var pt = this._pointAtDistance(startDist - s, w, h, thick);
            ctx.fillStyle = 'rgba(' + r + ',' + g + ',' + b + ',' + alpha.toFixed(3) + ')';
            ctx.fillRect(pt.x, pt.y, thick, thick);
        }
    };

    Sprite_DiamondSnakeCursor.prototype.updateCursor = function(bounds, headRgb, instant) {
        if (!bounds || bounds.w <= 0 || bounds.h <= 0) {
            this.visible = false;
            return;
        }
        this.visible = true;
        if (instant || !this._rect.init) {
            this._rect.x = bounds.x;
            this._rect.y = bounds.y;
            this._rect.w = bounds.w;
            this._rect.h = bounds.h;
            this._rect.init = true;
        } else {
            this._rect.x += (bounds.x - this._rect.x) * CURSOR_GLIDE_SPD;
            this._rect.y += (bounds.y - this._rect.y) * CURSOR_GLIDE_SPD;
            this._rect.w += (bounds.w - this._rect.w) * CURSOR_GLIDE_SPD;
            this._rect.h += (bounds.h - this._rect.h) * CURSOR_GLIDE_SPD;
        }

        var thick = Math.max(1, Math.round(SNAKE_THICKNESS));
        var bw = Math.max(16, Math.round(this._rect.w + SELECTION_PAD * 2));
        var bh = Math.max(16, Math.round(this._rect.h + SELECTION_PAD * 2));
        if (this._bmp.width !== bw || this._bmp.height !== bh) {
            this._bmp = new Bitmap(bw, bh);
            this.bitmap = this._bmp;
        }
        var ctx = this._bmp._context;
        this._bmp.clear();
        var perim = Math.max(4, 2 * (bw + bh));
        this._snakeHeadDist = (this._snakeHeadDist + SNAKE_SPEED) % perim;
        var safeHead = headRgb || [255, 216, 59];
        var tailRgb = desaturateRgb(safeHead, SNAKE_TAIL_DESAT, SNAKE_TAIL_DARKEN);

        ctx.save();
        this._drawSingleSnake(ctx, this._snakeHeadDist, bw, bh, thick, safeHead, tailRgb);
        this._drawSingleSnake(ctx, this._snakeHeadDist + perim * 0.5, bw, bh, thick, safeHead, tailRgb);
        ctx.restore();
        this._bmp._setDirty();

        this.x = Math.round(this._rect.x - SELECTION_PAD);
        this.y = Math.round(this._rect.y - SELECTION_PAD);
    };

    // ================================================================
    // Sprite_BattlerEdgeSnake – two 3px golden snakes chasing around
    // the visible sprite frame during ally action & target selection
    // ================================================================
    function Sprite_BattlerEdgeSnake() { this.initialize.apply(this, arguments); }
    Sprite_BattlerEdgeSnake.prototype = Object.create(Sprite.prototype);
    Sprite_BattlerEdgeSnake.prototype.constructor = Sprite_BattlerEdgeSnake;

    Sprite_BattlerEdgeSnake.prototype.initialize = function() {
        Sprite.prototype.initialize.call(this);
        this._headDist = 0;
        this._boxW = 0;
        this._boxH = 0;
        this.visible = false;
        this.opacity = 255;
    };

    Sprite_BattlerEdgeSnake.prototype.resetTrail = function() {
        this._headDist = 0;
    };

    Sprite_BattlerEdgeSnake.prototype._isSubmenuOpen = function() {
        var scene = SceneManager && SceneManager._scene;
        var sub = scene && scene._subMenuWindow;
        return !!(sub && sub.visible && (!sub.isOpen || sub.isOpen()));
    };

    Sprite_BattlerEdgeSnake.prototype._ensureBoxSize = function(battlerSprite) {
        var fw = 48;
        var fh = 48;
        if (battlerSprite) {
            if (battlerSprite._frame && battlerSprite._frame.width > 0 && battlerSprite._frame.height > 0) {
                fw = battlerSprite._frame.width;
                fh = battlerSprite._frame.height;
            } else if (battlerSprite.bitmap && battlerSprite.bitmap.isReady() &&
                       battlerSprite.bitmap.width > 0 && battlerSprite.bitmap.height > 0) {
                fw = battlerSprite.bitmap.width;
                fh = battlerSprite.bitmap.height;
            }
        }

        var thick = Math.max(1, Math.round(EDGE_SNAKE_THICKNESS));
        var pad = Math.max(EDGE_SNAKE_PAD, thick);
        var w = Math.max(thick * 2 + 2, Math.ceil(fw) + pad * 2);
        var h = Math.max(thick * 2 + 2, Math.ceil(fh) + pad * 2);

        this.x = -Math.ceil(fw * 0.5) - pad;
        this.y = -Math.ceil(fh) - pad;

        if (!this.bitmap || this._boxW !== w || this._boxH !== h) {
            this._boxW = w;
            this._boxH = h;
            this.bitmap = new Bitmap(w, h);
        }
    };

    Sprite_BattlerEdgeSnake.prototype._perimeterLength = function() {
        return Math.max(4, 2 * (this._boxW + this._boxH));
    };

    Sprite_BattlerEdgeSnake.prototype._pointAtDistance = function(dist, perim, thick) {
        var d = ((dist % perim) + perim) % perim;
        var w = this._boxW;
        var h = this._boxH;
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

    Sprite_BattlerEdgeSnake.prototype._drawSingleSnake = function(ctx, startDist, perim, thick) {
        var len = Math.max(1, Math.min(EDGE_SNAKE_LENGTH, Math.floor(perim * 0.45)));
        for (var s = 0; s < len; s++) {
            var frac = len > 1 ? (s / (len - 1)) : 0;
            var alpha = EDGE_SNAKE_MAX_ALPHA + (EDGE_SNAKE_MIN_ALPHA - EDGE_SNAKE_MAX_ALPHA) * frac;
            var r = Math.round(EDGE_SNAKE_HEAD_RGB[0] + (EDGE_SNAKE_TAIL_RGB[0] - EDGE_SNAKE_HEAD_RGB[0]) * frac);
            var g = Math.round(EDGE_SNAKE_HEAD_RGB[1] + (EDGE_SNAKE_TAIL_RGB[1] - EDGE_SNAKE_HEAD_RGB[1]) * frac);
            var b = Math.round(EDGE_SNAKE_HEAD_RGB[2] + (EDGE_SNAKE_TAIL_RGB[2] - EDGE_SNAKE_HEAD_RGB[2]) * frac);

            var pt = this._pointAtDistance(startDist - s, perim, thick);
            ctx.fillStyle = 'rgba(' + r + ',' + g + ',' + b + ',' + alpha.toFixed(3) + ')';
            ctx.fillRect(pt.x, pt.y, thick, thick);
        }
    };

    Sprite_BattlerEdgeSnake.prototype.updateSnake = function(battlerSprite, active) {
        if (this._isSubmenuOpen() || !active || !battlerSprite || !battlerSprite.visible || battlerSprite.opacity <= 0) {
            this.visible = false;
            return;
        }

        this._ensureBoxSize(battlerSprite);
        if (!this.bitmap) {
            this.visible = false;
            return;
        }

        var thick = Math.max(1, Math.round(EDGE_SNAKE_THICKNESS));
        var perim = this._perimeterLength();
        this._headDist = (this._headDist + EDGE_SNAKE_SPEED) % perim;

        var bmp = this.bitmap;
        var ctx = bmp._context;
        bmp.clear();

        ctx.save();
        this._drawSingleSnake(ctx, this._headDist, perim, thick);
        this._drawSingleSnake(ctx, this._headDist + perim * 0.5, perim, thick);
        ctx.restore();
        bmp._setDirty();

        this.visible = true;
        this.opacity = 255;
    };

    // ================================================================
    // Window_TPGauge – 816x12 tp_empty / tp_full + permanent flow
    // ================================================================
    var TP_BAR_W = 816;
    var TP_BAR_H = 12;
    var TP_TOP_MARGIN = 4;
    var TP_FLOW_FILE = 'flowshader';

    var TP_EMPTY_BMP = loadBattleSprite('tp_empty');
    var TP_FULL_BMP  = loadBattleSprite('tp_full');
    var TP_FLOW_BMP  = loadBattleSprite(TP_FLOW_FILE);

    var TP_FLOW_SCROLL_SPEED = 0.3;
    var TP_FLOW_TINT_MODE    = 'source-over';
    var TP_FLOW_TINT_ALPHA   = 0.35;

    function Window_TPGauge() { this.initialize.apply(this, arguments); }
    Window_TPGauge.prototype = Object.create(Window_Base.prototype);
    Window_TPGauge.prototype.constructor = Window_TPGauge;

    Window_TPGauge.prototype.initialize = function() {
        var x = Math.floor((SCREEN_W - TP_BAR_W) / 2);
        var y = TP_TOP_MARGIN;
        Window_Base.prototype.initialize.call(this, x, y, TP_BAR_W, TP_BAR_H);
        this.padding = 0;
        this.opacity = 0;
        this.backOpacity = 0;
        this.contentsOpacity = 255;
        this.openness = 255;
        this.visible = true;

        if (this._windowBackSprite)   this._windowBackSprite.visible   = false;
        if (this._windowFrameSprite)  this._windowFrameSprite.visible  = false;
        if (this._windowContentsSprite) {
            this._windowContentsSprite.visible = true;
            this._windowContentsSprite.alpha = 1;
        }

        this._lastTp = -1;
        this._lastSegmentLevel = 0;
        this._animFrame = -1;
        this._animDuration = 20;
        this._lastNewSegment = 0;
        this._sparks = [];
        this._flowScrollX = 0;
        this._currentRatio = 0;

        this._emptySprite = new Sprite(TP_EMPTY_BMP);
        this._emptySprite.x = 0;
        this._emptySprite.y = 0;
        this.addChild(this._emptySprite);

        this._fullSprite = new Sprite(TP_FULL_BMP);
        this._fullSprite.x = 0;
        this._fullSprite.y = 0;
        this._fullSprite.visible = false;
        this.addChild(this._fullSprite);

        this._fxSprite = new Sprite(new Bitmap(TP_BAR_W, TP_BAR_H));
        this._fxSprite.x = 0;
        this._fxSprite.y = 0;
        this.addChild(this._fxSprite);

        this._syncSpriteSizes();
        this.refresh();
    };

    Window_TPGauge.prototype._syncSpriteSizes = function() {
        if (TP_EMPTY_BMP && TP_EMPTY_BMP.isReady() && TP_EMPTY_BMP.width > 0) {
            this._emptySprite.scale.x = TP_BAR_W / TP_EMPTY_BMP.width;
            this._emptySprite.scale.y = TP_BAR_H / TP_EMPTY_BMP.height;
        }
        if (TP_FULL_BMP && TP_FULL_BMP.isReady() && TP_FULL_BMP.width > 0) {
            this._fullSprite.scale.x = TP_BAR_W / TP_FULL_BMP.width;
            this._fullSprite.scale.y = TP_BAR_H / TP_FULL_BMP.height;
        }
    };

    Window_TPGauge.prototype.update = function() {
        Window_Base.prototype.update.call(this);
        this.visible = true;
        this.alpha = 1;

        var hudAlpha = updateHudRevealAlpha();
        this.visible = hudAlpha > 0;
        this.opacity = 0;
        this.contentsOpacity = hudAlpha;
        if (!this.visible) return;

        var tp = $gameParty.groupTp();
        var newSeg = tp >= 999 ? 3 : tp >= 666 ? 2 : tp >= 333 ? 1 : 0;
        if (newSeg > this._lastSegmentLevel) {
            this._triggerSegmentAnim(newSeg);
            this._lastSegmentLevel = newSeg;
        } else if (newSeg < this._lastSegmentLevel) {
            this._lastSegmentLevel = newSeg;
        }

        if (this._animFrame >= 0) {
            this._animFrame++;
            if (this._animFrame >= this._animDuration) this._animFrame = -1;
        }

        if (tp !== this._lastTp) {
            this._lastTp = tp;
            this.refresh();
        }

        var flowW = (TP_FLOW_BMP && TP_FLOW_BMP.isReady() && TP_FLOW_BMP.width > 0)
            ? TP_FLOW_BMP.width : 64;
        this._flowScrollX = (this._flowScrollX + TP_FLOW_SCROLL_SPEED) % flowW;

        this._drawFX();

        if (this._emptySprite) this._emptySprite.update();
        if (this._fullSprite)  this._fullSprite.update();
    };

    Window_TPGauge.prototype._triggerSegmentAnim = function(level) {
        this._animFrame = 0;
        this._lastNewSegment = level;
        this._sparks = [];
        for (var i = 0; i < 14; i++) {
            this._sparks.push({
                x: Math.random() * 50 - 25,
                y: Math.random() * TP_BAR_H,
                vy: -0.6 - Math.random() * 1.1,
                size: 1 + Math.random() * 2,
                phase: Math.random() * Math.PI * 2
            });
        }
        var se = level === 1 ? SEG1_SE : level === 2 ? SEG2_SE : SEG3_SE;
        if (se) AudioManager.playSe({ name: se, volume: 90, pitch: 100, pan: 0 });
    };

    Window_TPGauge.prototype.refresh = function() {
        var tp = $gameParty.groupTp();
        var ratio = Math.max(0, Math.min(1, tp / 999));
        this._currentRatio = ratio;
        this._syncSpriteSizes();

        var bmpReady = TP_FULL_BMP && TP_FULL_BMP.isReady() &&
                       TP_FULL_BMP.width > 0 && TP_FULL_BMP.height > 0;
        var srcW = bmpReady ? TP_FULL_BMP.width  : TP_BAR_W;
        var srcH = bmpReady ? TP_FULL_BMP.height : TP_BAR_H;
        var clipW = Math.floor(srcW * ratio);

        if (clipW > 0) {
            this._fullSprite.setFrame(0, 0, clipW, srcH);
            this._fullSprite.visible = true;
        } else {
            this._fullSprite.visible = false;
        }

        var shakeX = 0;
        if (this._animFrame >= 0) {
            var t = this._animFrame / this._animDuration;
            shakeX = Math.sin(this._animFrame * 0.7) * 3 * (1 - t);
        }
        var baseX = Math.floor((SCREEN_W - TP_BAR_W) / 2);
        this.x = baseX + shakeX;
    };

    Window_TPGauge.prototype._drawFX = function() {
        if (!this._fxSprite || !this._fxSprite.bitmap) return;
        var bmp = this._fxSprite.bitmap;
        var ctx = bmp._context;
        bmp.clear();

        var ratio    = Math.max(0, Math.min(1, this._currentRatio));
        var drawW    = Math.floor(TP_BAR_W * ratio);

        var bmpReady = TP_FULL_BMP && TP_FULL_BMP.isReady() &&
                       TP_FULL_BMP.width > 0 && TP_FULL_BMP.height > 0;
        var clipSrcW = bmpReady ? Math.floor(TP_FULL_BMP.width * ratio) : 0;

        var flowReady = TP_FLOW_BMP && TP_FLOW_BMP.isReady() &&
                        TP_FLOW_BMP.width > 0 && TP_FLOW_BMP.height > 0;

        if (drawW > 0 && flowReady) {
            ctx.save();
            ctx.beginPath();
            ctx.rect(0, 0, drawW, TP_BAR_H);
            ctx.clip();

            var pattern = null;
            try {
                pattern = ctx.createPattern(TP_FLOW_BMP._canvas, 'repeat');
            } catch (e) {
                pattern = null;
            }
            if (pattern) {
                ctx.globalCompositeOperation = TP_FLOW_TINT_MODE;
                ctx.globalAlpha = TP_FLOW_TINT_ALPHA;
                ctx.translate(-this._flowScrollX, 0);
                ctx.fillStyle = pattern;
                ctx.fillRect(this._flowScrollX, 0, drawW + TP_FLOW_BMP.width, TP_BAR_H);
            }
            ctx.restore();
        }

        if (drawW > 0 && bmpReady && clipSrcW > 0) {
            ctx.save();
            ctx.globalCompositeOperation = 'destination-in';
            ctx.drawImage(
                TP_FULL_BMP._canvas,
                0, 0, clipSrcW, TP_FULL_BMP.height,
                0, 0, drawW,   TP_BAR_H
            );
            ctx.restore();
        }

        if (this._animFrame >= 0) {
            var alpha = 1 - (this._animFrame / this._animDuration);
            var seg   = Math.max(1, Math.min(3, this._lastNewSegment)) - 1;
            var segX  = (TP_BAR_W / 3) * (seg + 0.5);
            for (var i = 0; i < this._sparks.length; i++) {
                var sp = this._sparks[i];
                var sx = segX + sp.x + Math.sin(this._animFrame * 0.4 + sp.phase) * 6;
                var sy = TP_BAR_H * 0.5 + sp.y * 0.25 + sp.vy * this._animFrame;
                ctx.fillStyle = 'rgba(255, 240, 150, ' + alpha + ')';
                ctx.beginPath();
                ctx.arc(sx, sy, sp.size, 0, Math.PI * 2);
                ctx.fill();
            }
        }

        bmp._setDirty();
    };

    // ================================================================
    // Sprite_AnnouncementBanner – 73x32 3-slice announce.png banner
    // ================================================================
    var ANNOUNCE_BMP = loadBattleSprite('announce');

    function Sprite_AnnouncementBanner() { this.initialize.apply(this, arguments); }
    Sprite_AnnouncementBanner.prototype = Object.create(Sprite.prototype);
    Sprite_AnnouncementBanner.prototype.constructor = Sprite_AnnouncementBanner;

    Sprite_AnnouncementBanner.prototype.initialize = function() {
        Sprite.prototype.initialize.call(this);
        this.anchor.x = 0.5;
        this.anchor.y = 0;
        this.x = Math.floor(SCREEN_W / 2);
        this.y = ANN_TOP_Y - 5;
        this.opacity = 0;
        this.visible = false;

        this._lastTimer = -1;
        this._lastAction = '';
        this._bobPhase = 0;
        this._currentY = ANN_TOP_Y - 5;

        this._leftSprite = new Sprite(ANNOUNCE_BMP);
        this._leftSprite.setFrame(0, 0, ANN_LEFT_W, ANN_SLICE_H);
        this.addChild(this._leftSprite);

        this._midContainer = new Sprite();
        this.addChild(this._midContainer);
        this._midSprites = [];

        this._rightSprite = new Sprite(ANNOUNCE_BMP);
        this._rightSprite.setFrame(ANN_LEFT_W + ANN_MID_W, 0, ANN_RIGHT_W, ANN_SLICE_H);
        this.addChild(this._rightSprite);

        this._textBitmap = new Bitmap(ANN_MAX_W, ANN_SLICE_H);
        this._textSprite = new Sprite(this._textBitmap);
        this._textSprite.anchor.x = 0.5;
        this._textSprite.anchor.y = 0.5;
        this._textSprite.x = 0;
        this._textSprite.y = ANN_SLICE_H * 0.5;
        this.addChild(this._textSprite);

        this._rebuildSlices(ANN_LEFT_W + ANN_MID_W + ANN_RIGHT_W);
    };

    Sprite_AnnouncementBanner.prototype._clearMidSlices = function() {
        for (var i = 0; i < this._midSprites.length; i++) {
            this._midContainer.removeChild(this._midSprites[i]);
        }
        this._midSprites = [];
    };

    Sprite_AnnouncementBanner.prototype._rebuildSlices = function(totalW) {
        var minW = ANN_LEFT_W + ANN_MIN_MID_W + ANN_RIGHT_W;
        var safeTotalW = Math.max(minW, Math.min(ANN_MAX_W, Math.round(totalW)));
        var innerW = Math.max(ANN_MIN_MID_W, safeTotalW - ANN_LEFT_W - ANN_RIGHT_W);
        var fullW = ANN_LEFT_W + innerW + ANN_RIGHT_W;
        var startX = -fullW * 0.5;

        this._leftSprite.x = startX;
        this._leftSprite.y = 0;

        this._clearMidSlices();
        var cursorX = startX + ANN_LEFT_W;
        var remaining = innerW;

        while (remaining > 0) {
            var segW = Math.min(ANN_MID_W, remaining);
            var midSpr = new Sprite(ANNOUNCE_BMP);
            midSpr.setFrame(ANN_LEFT_W, 0, segW, ANN_SLICE_H);
            midSpr.x = cursorX;
            midSpr.y = 0;
            this._midContainer.addChild(midSpr);
            this._midSprites.push(midSpr);
            cursorX += segW;
            remaining -= segW;
        }

        this._rightSprite.x = cursorX;
        this._rightSprite.y = 0;
    };

    Sprite_AnnouncementBanner.prototype._refreshText = function(actionText) {
        var bmp = this._textBitmap;
        bmp.clear();
        if (!actionText) {
            this._rebuildSlices(ANN_LEFT_W + ANN_MID_W + ANN_RIGHT_W);
            return;
        }

        bmp.fontSize = 14;
        bmp.textColor = '#ffffff';
        bmp.outlineColor = 'rgba(0, 0, 0, 0.85)';
        bmp.outlineWidth = 3;

        var maxTextW = ANN_MAX_W - (ANN_LEFT_W + ANN_RIGHT_W) - ANN_PAD_X * 2;
        var displayText = actionText;
        if (bmp.measureTextWidth(displayText) > maxTextW) {
            while (displayText.length > 3 && bmp.measureTextWidth(displayText + '…') > maxTextW) {
                displayText = displayText.slice(0, -1);
            }
            displayText = displayText + '…';
        }

        var textW = Math.ceil(bmp.measureTextWidth(displayText));
        var desiredW = ANN_LEFT_W + Math.max(ANN_MIN_MID_W, textW + ANN_PAD_X * 2) + ANN_RIGHT_W;
        this._rebuildSlices(desiredW);

        bmp.clear();
        bmp.drawText(displayText, 0, 0, bmp.width, ANN_SLICE_H, 'center');
        bmp._setDirty();
    };

    Sprite_AnnouncementBanner.prototype.update = function() {
        Sprite.prototype.update.call(this);
        var ann = BattleManager.announcement ? BattleManager.announcement() : { name: '', action: '', timer: 0 };
        var introDone = !(BattleManager.isIntroRevealDone && !BattleManager.isIntroRevealDone());
        var shouldShow = !!(introDone && ann && ann.timer > 0 && ann.action);
        var nextAction = shouldShow ? String(ann.action) : '';

        if (nextAction !== this._lastAction || (ann && ann.timer !== this._lastTimer && ANNOUNCE_BMP && ANNOUNCE_BMP.isReady())) {
            this._lastAction = nextAction;
            this._lastTimer = ann ? ann.timer : -1;
            this._refreshText(nextAction);
        }

        var targetOpacity = shouldShow ? 255 : 0;
        if (this.opacity < targetOpacity) {
            this.opacity = Math.min(targetOpacity, this.opacity + ANN_FADE_SPEED);
        } else if (this.opacity > targetOpacity) {
            this.opacity = Math.max(targetOpacity, this.opacity - ANN_FADE_SPEED);
        }

        this.visible = this.opacity > 0;
        if (!this.visible) {
            this._currentY = ANN_TOP_Y - 5;
            this.y = this._currentY;
            return;
        }

        this._bobPhase += ANN_BOB_SPEED;
        var targetY = ANN_TOP_Y + Math.sin(this._bobPhase) * ANN_BOB_AMP;
        this._currentY += (targetY - this._currentY) * ANN_SLIDE_LERP;
        this.y = this._currentY;
    };

    // ================================================================
    // Sprite_ComboFloating – floating digits from img/battle/numbers.png
    // ================================================================
    var COMBO_NUMBERS_BMP = loadBattleSprite('numbers');

    function Sprite_ComboFloating() { this.initialize.apply(this, arguments); }
    Sprite_ComboFloating.prototype = Object.create(Sprite.prototype);
    Sprite_ComboFloating.prototype.constructor = Sprite_ComboFloating;

    Sprite_ComboFloating.prototype.initialize = function() {
        Sprite.prototype.initialize.call(this);
        this.x = COMBO_FLOAT_X;
        this.y = COMBO_FLOAT_Y;
        this.visible = false;
        this._lastTotal = -1;
        this._popTimer = 0;
        this._bobPhase = 0;
        this._digitSprites = [];
    };

    Sprite_ComboFloating.prototype._clearDigits = function() {
        for (var i = 0; i < this._digitSprites.length; i++) {
            this.removeChild(this._digitSprites[i]);
        }
        this._digitSprites = [];
    };

    Sprite_ComboFloating.prototype._rebuildDigits = function(total) {
        this._clearDigits();
        if (!COMBO_NUMBERS_BMP || !COMBO_NUMBERS_BMP.isReady() || COMBO_NUMBERS_BMP.width < COMBO_GLYPH_W) {
            return;
        }

        var text = String(Math.max(0, Math.floor(Number(total) || 0)));
        var validChars = [];
        for (var i = 0; i < text.length; i++) {
            var ch = text.charAt(i);
            if (COMBO_GLYPH_ORDER.indexOf(ch) >= 0) {
                validChars.push(ch);
            }
        }
        if (validChars.length === 0) return;

        var stepX = (COMBO_GLYPH_W + COMBO_GLYPH_SPACING) * COMBO_FLOAT_SCALE;
        var totalW = COMBO_GLYPH_W * COMBO_FLOAT_SCALE + Math.max(0, validChars.length - 1) * stepX;

        for (var j = 0; j < validChars.length; j++) {
            var idx = COMBO_GLYPH_ORDER.indexOf(validChars[j]);
            var sp = new Sprite(COMBO_NUMBERS_BMP);
            sp.anchor.x = 0;
            sp.anchor.y = 0.5;
            sp.setFrame(idx * COMBO_GLYPH_W, 0, COMBO_GLYPH_W, COMBO_GLYPH_H);
            sp.scale.x = COMBO_FLOAT_SCALE;
            sp.scale.y = COMBO_FLOAT_SCALE;
            sp.x = -totalW + j * stepX;
            sp.y = 0;
            this.addChild(sp);
            this._digitSprites.push(sp);
        }
    };

    Sprite_ComboFloating.prototype.update = function() {
        if (BattleManager.isIntroRevealDone && !BattleManager.isIntroRevealDone()) {
            this.visible = false;
            this._fadeTimer = 0;
            return;
        }
        Sprite.prototype.update.call(this);
        var total = getActiveComboTotal();

        if (total <= 0) {
            if (this._lastTotal !== 0) {
                this._lastTotal = 0;
                if (this.visible && this._digitSprites.length > 0) {
                    this._fadeTimer = COMBO_FADE_FRAMES;
                } else {
                    this._clearDigits();
                    this.visible = false;
                }
            }
            if (this._fadeTimer > 0) {
                this._fadeTimer--;
                var fadeT = 1 - (this._fadeTimer / COMBO_FADE_FRAMES);
                this.opacity = Math.max(0, Math.round(255 * (1 - fadeT)));
                this._bobPhase += COMBO_FLOAT_BOB_SPEED;
                this.y = COMBO_FLOAT_Y + Math.sin(this._bobPhase) * COMBO_FLOAT_BOB_AMP;
                if (this._fadeTimer <= 0) {
                    this._clearDigits();
                    this.visible = false;
                    this.opacity = 255;
                }
            } else {
                this.visible = false;
            }
            return;
        }

        this._fadeTimer = 0;
        this.opacity = 255;
        this.visible = true;

        if (total !== this._lastTotal || this._digitSprites.length === 0) {
            if (total !== this._lastTotal) {
                this._popTimer = COMBO_POP_FRAMES;
            }
            this._lastTotal = total;
            this._rebuildDigits(total);
        }

        this._bobPhase += COMBO_FLOAT_BOB_SPEED;
        var bobY = Math.sin(this._bobPhase) * COMBO_FLOAT_BOB_AMP;
        var popBoost = 0;
        if (this._popTimer > 0) {
            this._popTimer--;
            popBoost = 0.20 * (this._popTimer / COMBO_POP_FRAMES);
        }

        this.x = COMBO_FLOAT_X;
        this.y = COMBO_FLOAT_Y + bobY;
        var activeScale = COMBO_FLOAT_SCALE + popBoost;
        for (var i = 0; i < this._digitSprites.length; i++) {
            this._digitSprites[i].scale.x = activeScale;
            this._digitSprites[i].scale.y = activeScale;
        }
    };

    // ================================================================
    // Sprite_AllyBar — 128x12 HP/MP, 96x8 Action, smooth fill & FX
    // ================================================================
    function Sprite_AllyBar() { this.initialize.apply(this, arguments); }
    Sprite_AllyBar.prototype = Object.create(Sprite.prototype);
    Sprite_AllyBar.prototype.constructor = Sprite_AllyBar;

    Sprite_AllyBar.prototype.initialize = function(actor, kind) {
        Sprite.prototype.initialize.call(this);
        this._actor = actor;
        this._kind = kind;
        this._assets = BAR_ASSETS[kind];
        var size = getBarSize(kind);
        this._barW = size.w;
        this._barH = size.h;

        var initialRatio = this._getTargetRatio();
        this._displayRatio = initialRatio;
        this._trailRatio = initialRatio;
        this._trailHoldTimer = 0;
        this._lastRenderedFillClip = -1;
        this._lastRenderedTrailClip = -1;

        this._wasFull = initialRatio >= 1.0;
        this._moteTimer = 0;
        this._pulseFrame = 0;
        this._particles = [];
        this._particleBmp = null;
        this._tipBmp = null;

        this._bgSprite = new Sprite(this._assets.empty);
        this.addChild(this._bgSprite);

        this._trailSprite = new Sprite(this._assets.full);
        this._trailSprite.opacity = BAR_TRAIL_OPACITY;
        this._trailSprite.visible = false;
        this.addChild(this._trailSprite);

        this._fillSprite = new Sprite(this._assets.full);
        this.addChild(this._fillSprite);

        if (this._kind === 'action') {
            this._tipSprite = new Sprite(this._getTipBitmap());
            this._tipSprite.visible = false;
            this.addChild(this._tipSprite);
        }

        this._fxContainer = new Sprite();
        this.addChild(this._fxContainer);
    };

    Sprite_AllyBar.prototype._syncScale = function() {
        var emptyBmp = this._assets.empty;
        var fullBmp = this._assets.full;
        if (emptyBmp && emptyBmp.isReady() && emptyBmp.width > 0 && emptyBmp.height > 0) {
            this._bgSprite.scale.x = this._barW / emptyBmp.width;
            this._bgSprite.scale.y = this._barH / emptyBmp.height;
        }
        if (fullBmp && fullBmp.isReady() && fullBmp.width > 0 && fullBmp.height > 0) {
            this._fillSprite.scale.x = this._barW / fullBmp.width;
            this._fillSprite.scale.y = this._barH / fullBmp.height;
            this._trailSprite.scale.x = this._barW / fullBmp.width;
            this._trailSprite.scale.y = this._barH / fullBmp.height;
        }
    };

    Sprite_AllyBar.prototype._getParticleBitmap = function() {
        if (!this._particleBmp) {
            this._particleBmp = new Bitmap(4, 4);
            this._particleBmp.fillRect(0, 0, 4, 4, ACTION_PARTICLE_COLOR);
        }
        return this._particleBmp;
    };

    Sprite_AllyBar.prototype._getTipBitmap = function() {
        if (!this._tipBmp) {
            this._tipBmp = new Bitmap(ACTION_TIP_WIDTH, this._barH);
            this._tipBmp.fillRect(0, 0, ACTION_TIP_WIDTH, this._barH, ACTION_TIP_COLOR);
        }
        return this._tipBmp;
    };

    Sprite_AllyBar.prototype._getTargetRatio = function() {
        if (!this._actor) return 0;
        if (this._kind === 'hp') {
            return this._actor.mhp > 0 ? Math.max(0, Math.min(1, this._actor.hp / this._actor.mhp)) : 0;
        }
        if (this._kind === 'mp') {
            return this._actor.mmp > 0 ? Math.max(0, Math.min(1, this._actor.mp / this._actor.mmp)) : 0;
        }
        return Math.max(0, Math.min(1, this._actor._charge || 0));
    };

    Sprite_AllyBar.prototype._spawnParticles = function(count, speedYMin, speedYMax, life) {
        var bmp = this._getParticleBitmap();
        for (var i = 0; i < count; i++) {
            var pSpr = new Sprite(bmp);
            pSpr.x = count === 1
                ? Math.random() * this._barW
                : (i / Math.max(1, count - 1)) * this._barW;
            pSpr.y = this._barH * 0.5;
            this._fxContainer.addChild(pSpr);
            this._particles.push({
                sprite: pSpr,
                vx: (Math.random() - 0.5) * 1.4,
                vy: speedYMin - Math.random() * (speedYMax - speedYMin),
                life: 0,
                maxLife: life
            });
        }
    };

    Sprite_AllyBar.prototype._updateParticles = function() {
        for (var i = this._particles.length - 1; i >= 0; i--) {
            var p = this._particles[i];
            p.life++;
            p.sprite.x += p.vx;
            p.sprite.y += p.vy;
            p.sprite.opacity = Math.max(0, Math.floor(255 * (1 - p.life / p.maxLife)));
            if (p.life >= p.maxLife) {
                this._fxContainer.removeChild(p.sprite);
                this._particles.splice(i, 1);
            }
        }
    };

    Sprite_AllyBar.prototype._updateFillAndTrail = function(targetRatio, srcW, srcH) {
        var prevDisplay = this._displayRatio;
        var diff = targetRatio - this._displayRatio;

        if (Math.abs(diff) <= RATIO_EPSILON) {
            this._displayRatio = targetRatio;
        } else {
            this._displayRatio += diff * BAR_LERP_SPEED;
        }

        if (this._displayRatio < prevDisplay - RATIO_EPSILON) {
            this._trailHoldTimer = BAR_TRAIL_HOLD_FRAMES;
        } else if (this._displayRatio > this._trailRatio) {
            this._trailRatio = this._displayRatio;
            this._trailHoldTimer = 0;
        }

        if (this._trailHoldTimer > 0) {
            this._trailHoldTimer--;
        } else if (this._trailRatio > this._displayRatio) {
            var trailDiff = this._trailRatio - this._displayRatio;
            this._trailRatio = trailDiff <= RATIO_EPSILON
                ? this._displayRatio
                : this._trailRatio - trailDiff * BAR_TRAIL_LERP_SPEED;
        }

        var fillClipW = Math.floor(srcW * this._displayRatio);
        if (fillClipW !== this._lastRenderedFillClip) {
            this._lastRenderedFillClip = fillClipW;
            if (fillClipW > 0) {
                this._fillSprite.setFrame(0, 0, fillClipW, srcH);
                this._fillSprite.visible = true;
            } else {
                this._fillSprite.visible = false;
            }
        }

        var trailClipW = Math.floor(srcW * this._trailRatio);
        if (trailClipW !== this._lastRenderedTrailClip || fillClipW !== this._lastRenderedFillClip) {
            this._lastRenderedTrailClip = trailClipW;
            if (trailClipW > fillClipW && this._kind !== 'action') {
                this._trailSprite.setFrame(0, 0, trailClipW, srcH);
                this._trailSprite.visible = true;
            } else {
                this._trailSprite.visible = false;
            }
        }

        if (this._tipSprite) {
            var scaledFillW = this._displayRatio * this._barW;
            if (fillClipW > 0 && this._displayRatio < 1.0) {
                this._tipSprite.x = Math.max(0, scaledFillW - ACTION_TIP_WIDTH);
                this._tipSprite.visible = true;
            } else {
                this._tipSprite.visible = false;
            }
        }
    };

    Sprite_AllyBar.prototype._updateWarningPulse = function(targetRatio) {
        if (this._kind === 'hp' && targetRatio > 0 && targetRatio <= LOW_HP_THRESHOLD) {
            this._pulseFrame++;
            var wave = (Math.sin(this._pulseFrame * LOW_HP_PULSE_SPEED) + 1) * 0.5;
            this._fillSprite.opacity = Math.max(60, Math.min(255, Math.round(255 - wave * LOW_HP_OPACITY_DELTA)));
        } else {
            this._pulseFrame = 0;
            if (this._fillSprite.opacity !== 255) {
                this._fillSprite.opacity = 255;
            }
        }
    };

    Sprite_AllyBar.prototype.update = function() {
        Sprite.prototype.update.call(this);
        this._syncScale();
        var targetRatio = this._getTargetRatio();
        var fullBmp = this._assets.full;
        var srcW = (fullBmp && fullBmp.isReady() && fullBmp.width > 0) ? fullBmp.width : this._barW;
        var srcH = (fullBmp && fullBmp.isReady() && fullBmp.height > 0) ? fullBmp.height : this._barH;

        this._updateFillAndTrail(targetRatio, srcW, srcH);
        this._updateWarningPulse(targetRatio);

        if (this._kind === 'action') {
            var isFull = targetRatio >= 1.0;
            if (isFull && !this._wasFull) {
                this._spawnParticles(ACTION_PARTICLE_COUNT, 0.9, 2.3, ACTION_PARTICLE_LIFE);
                this._moteTimer = 0;
            } else if (isFull) {
                this._moteTimer++;
                if (this._moteTimer >= ACTION_MOTE_INTERVAL) {
                    this._moteTimer = 0;
                    this._spawnParticles(1, 0.5, 1.1, ACTION_MOTE_LIFE);
                }
            } else {
                this._moteTimer = 0;
            }
            this._wasFull = isFull;
            this._updateParticles();
        }
    };

    // ================================================================
    // Sprite_AllyPortrait — 48x48 empty_icon_frame + $portrait:<name>
    // ================================================================
    function Sprite_AllyPortrait() { this.initialize.apply(this, arguments); }
    Sprite_AllyPortrait.prototype = Object.create(Sprite.prototype);
    Sprite_AllyPortrait.prototype.constructor = Sprite_AllyPortrait;

    Sprite_AllyPortrait.prototype.initialize = function(actor) {
        Sprite.prototype.initialize.call(this);
        this._actor = actor;
        this._portraitName = getActorPortraitName(actor);
        this._portraitBmp = this._portraitName ? loadBattleSprite(this._portraitName) : null;

        this._frameSprite = new Sprite(EMPTY_ICON_FRAME_BMP);
        this._frameSprite.scale.x = PORTRAIT_SCALE_X;
        this._frameSprite.scale.y = PORTRAIT_SCALE_Y;
        this.addChild(this._frameSprite);

        this._faceSprite = new Sprite(this._portraitBmp);
        this._faceSprite.scale.x = PORTRAIT_SCALE_X;
        this._faceSprite.scale.y = PORTRAIT_SCALE_Y;
        this._faceSprite.visible = false;
        this.addChild(this._faceSprite);
    };

    Sprite_AllyPortrait.prototype.update = function() {
        Sprite.prototype.update.call(this);
        if (this._portraitBmp && this._portraitBmp.isReady()) {
            this._faceSprite.bitmap = this._portraitBmp;
            this._faceSprite.setFrame(0, 0, this._portraitBmp.width, this._portraitBmp.height);
            this._faceSprite.visible = true;
        } else {
            this._faceSprite.visible = false;
        }
    };

    // ================================================================
    // Window_PartyStatus – 1px overlap gauges (HP -> MP -> Action)
    // ================================================================
    function Window_PartyStatus() { this.initialize.apply(this, arguments); }
    Window_PartyStatus.prototype = Object.create(Window_Base.prototype);
    Window_PartyStatus.prototype.constructor = Window_PartyStatus;

    Window_PartyStatus.prototype.initialize = function() {
        Window_Base.prototype.initialize.call(this, PARTY_X, PARTY_Y, PARTY_W, PARTY_H);
        this.padding = 4;
        this.createContents();
        this.openness = 255;
        this.opacity = 0;
        this._lastFull = {};
        this._rowHeight = 0;
        this._rowSprites = [];
        this._lastStateSig = '';
        this._highlightedActor = null;
        if (PARTY_BG) {
            this._bgBitmap = ImageManager.loadBitmap('img/pictures/', PARTY_BG, 0, true);
        }
        this._initRowSprites();
        this.refresh();
    };

    Window_PartyStatus.prototype.standardPadding = function() { return 4; };

    Window_PartyStatus.prototype._computeStatusSignature = function(members) {
        var parts = [];
        for (var i = 0; i < members.length && i < PARTY_MAX_MEMBERS; i++) {
            var a = members[i];
            var st = a.states().map(function(s) { return s.id; }).join(',');
            parts.push(a._actorId + ':' + a.hp + '/' + a.mhp + ':' + st);
        }
        return parts.join('|');
    };

    Window_PartyStatus.prototype._initRowSprites = function() {
        for (var i = 0; i < this._rowSprites.length; i++) {
            this.removeChild(this._rowSprites[i].container);
        }
        this._rowSprites = [];

        var members = $gameParty.battleMembers();
        var n = Math.max(1, Math.min(PARTY_MAX_MEMBERS, members.length));
        this._rowHeight = Math.floor(this.contents.height / n);

        var portraitLeft = this.padding + PORTRAIT_OFFSET_X;
        var barX = portraitLeft + Math.ceil(PORTRAIT_SIZE * PORTRAIT_SCALE_X) - GAUGE_OVERLAP_PX;

        for (var idx = 0; idx < members.length && idx < PARTY_MAX_MEMBERS; idx++) {
            var actor = members[idx];
            var rowTop = this.padding + idx * this._rowHeight;

            var container = new Sprite();
            container.z = 2;
            this.addChild(container);

            var portrait = new Sprite_AllyPortrait(actor);
            portrait.x = portraitLeft;
            portrait.y = rowTop + PORTRAIT_OFFSET_Y;
            container.addChild(portrait);

            var hpBar = new Sprite_AllyBar(actor, 'hp');
            hpBar.x = barX;
            hpBar.y = rowTop + BAR_HP_OFFSET_Y;
            container.addChild(hpBar);

            var mpBar = new Sprite_AllyBar(actor, 'mp');
            mpBar.x = barX;
            mpBar.y = hpBar.y + BAR_HP_H + BAR_GAP_Y;
            container.addChild(mpBar);

            var actionBar = new Sprite_AllyBar(actor, 'action');
            actionBar.x = barX;
            actionBar.y = mpBar.y + BAR_MP_H + BAR_GAP_Y;
            container.addChild(actionBar);

            var statusYInRow = (actionBar.y - this.padding) + BAR_ACT_H + STATUS_OFFSET_Y - idx * this._rowHeight;

            this._rowSprites.push({
                actor: actor,
                index: idx,
                container: container,
                portrait: portrait,
                hpBar: hpBar,
                mpBar: mpBar,
                actionBar: actionBar,
                barX: barX,
                statusYInRow: statusYInRow
            });
        }
    };

    Window_PartyStatus.prototype.update = function() {
        Window_Base.prototype.update.call(this);
        var members = $gameParty.battleMembers();
        var sig = this._computeStatusSignature(members);
        var bgReady = !this._bgBitmap || this._bgBitmap.isReady();
        if (sig !== this._lastStateSig || (bgReady && !this._bgDrawn)) {
            this._lastStateSig = sig;
            if (bgReady) this._bgDrawn = true;
            this.refresh();
        }
        this._updateRowDimming();
        for (var j = 0; j < members.length; j++) {
            var a = members[j];
            var isFull = (a._charge || 0) >= 1.0;
            var wasFull = !!this._lastFull[a._actorId];
            if (isFull && !wasFull && ALLY_READY_SE) {
                AudioManager.playSe({ name: ALLY_READY_SE, volume: 90, pitch: 100, pan: 0 });
            }
            this._lastFull[a._actorId] = isFull;
        }
    };

    Window_PartyStatus.prototype.refresh = function() {
        this.contents.clear();
        if (this._bgBitmap && this._bgBitmap.isReady()) {
            this.contents.blt(this._bgBitmap, 0, 0, this._bgBitmap.width, this._bgBitmap.height,
                              0, 0, this.contents.width, this.contents.height);
        }
        var members = $gameParty.battleMembers();
        var n = Math.max(1, Math.min(PARTY_MAX_MEMBERS, members.length));
        this._rowHeight = Math.floor(this.contents.height / n);
        for (var i = 0; i < members.length && i < PARTY_MAX_MEMBERS; i++) {
            this._drawRowStatusIcons(members[i], i);
        }
    };

    Window_PartyStatus.prototype._drawRowStatusIcons = function(actor, index) {
        var rowInfo = this._rowSprites[index];
        if (!rowInfo) return;

        var rowY = index * this._rowHeight;
        var iconY = rowY + rowInfo.statusYInRow;
        var iconXStart = (rowInfo.barX - this.padding) + STATUS_OFFSET_X;

        var states = actor.states();
        var shown = 0;
        var iconBmp = ImageManager.loadSystem('IconSet');
        for (var i = 0; i < states.length && shown < STATUS_MAX_ICONS; i++) {
            var state = states[i];
            if (!state || state.iconIndex <= 0) continue;
            var ix = iconXStart + shown * (STATUS_ICON_SIZE + STATUS_ICON_GAP);
            if (iconBmp && iconBmp.isReady()) {
                var ix0 = (state.iconIndex % 16) * 32;
                var iy0 = Math.floor(state.iconIndex / 16) * 32;
                this.contents.blt(iconBmp, ix0, iy0, 32, 32, ix, iconY, STATUS_ICON_SIZE, STATUS_ICON_SIZE);
            }
            shown++;
        }
        if (states.length > STATUS_MAX_ICONS) {
            this.contents.textColor = '#ffffff';
            this.contents.fontSize = 10;
            this.contents.drawText(
                '+' + (states.length - STATUS_MAX_ICONS),
                iconXStart + STATUS_MAX_ICONS * (STATUS_ICON_SIZE + STATUS_ICON_GAP),
                iconY,
                20,
                STATUS_ICON_SIZE,
                'left'
            );
        }
    };

    Window_PartyStatus.prototype.setHighlightedActor = function(actor) {
        this._highlightedActor = actor || null;
    };

    Window_PartyStatus.prototype._ensureRowFilter = function(rowInfo) {
        if (!rowInfo || !rowInfo.container) return;
        if (rowInfo._filterChecked) return;
        rowInfo._filterChecked = true;
        rowInfo._satCache = { lastSat: null };
        rowInfo._satFilter = createDesaturateFilter(rowInfo.container);
    };

    Window_PartyStatus.prototype._updateRowDimming = function() {
        var activeAlly = this._highlightedActor;
        var hasHighlight = !!(activeAlly && activeAlly.isActor && activeAlly.isActor() && activeAlly.isAlive());

        for (var i = 0; i < this._rowSprites.length; i++) {
            var rowInfo = this._rowSprites[i];
            if (!rowInfo || !rowInfo.container) continue;

            this._ensureRowFilter(rowInfo);

            var isDimmed = hasHighlight && rowInfo.actor !== activeAlly && rowInfo.actor.isAlive();
            var targetAlpha = isDimmed ? ALLY_DIM_OPACITY : 255;
            var targetDesat = isDimmed ? ALLY_DIM_DESAT : 0;

            rowInfo.container.opacity += (targetAlpha - rowInfo.container.opacity) * ALLY_DIM_LERP_SPEED;
            if (Math.abs(targetAlpha - rowInfo.container.opacity) < 0.5) {
                rowInfo.container.opacity = targetAlpha;
            }
            applyFilterSaturation(rowInfo._satFilter, rowInfo._satCache, targetDesat);
        }
    };

    // ================================================================
    // Sprite_DiamondActionNode – 4-corner diamond sprite action item
    // ================================================================
    function Sprite_DiamondActionNode() { this.initialize.apply(this, arguments); }
    Sprite_DiamondActionNode.prototype = Object.create(Sprite.prototype);
    Sprite_DiamondActionNode.prototype.constructor = Sprite_DiamondActionNode;

    Sprite_DiamondActionNode.prototype.initialize = function(config) {
        Sprite.prototype.initialize.call(this);
        this._symbol   = config.symbol;
        this._label    = config.label || '';
        this._iconId   = config.iconId || 1;
        this._flipSide = !!config.flipSide;
        this._enabled  = true;
        this._selected = false;
        this._builtKey = '';

        this._baseX = config.x || 0;
        this._baseY = config.y || 0;
        this.x = this._baseX;
        this.y = this._baseY;

        var angle = typeof config.angle === 'number' ? config.angle : 0;
        this._dirX = Math.sin(angle);
        this._dirY = -Math.cos(angle);
        this._idlePhase = (config.idlePhase !== undefined) ? config.idlePhase : 0;

        this._confirmKickOffset = 0;
        this._flashProgress = 0;
        this._vibrateFrames = 0;
        this._wiggleFrames = 0;
        this._bounceFrames = 0;
        this._popScale = 1.0;
        this._lastFilterSat = null;
        this._colorMatrixFilter = null;
        if (window.PIXI && PIXI.filters && PIXI.filters.ColorMatrixFilter && Graphics.isWebGL && Graphics.isWebGL()) {
            this._colorMatrixFilter = new PIXI.filters.ColorMatrixFilter();
            this.filters = [this._colorMatrixFilter];
        }

        this._partsContainer = new Sprite();
        this.addChild(this._partsContainer);

        this._iconSprite = new Sprite(ACTION_ICON_BMPS[this._iconId] || getFallbackRectBitmap(24, 24, 'rgba(255,255,255,0.2)', '#ffffff'));
        this._iconSprite.anchor.x = 0.5;
        this._iconSprite.anchor.y = 0.5;
        this._iconSprite.scale.x = this._flipSide ? -1 : 1;
        this._iconSprite.scale.y = 1;
        this._iconSprite.x = 0;
        this._iconSprite.y = 0;
        this.addChild(this._iconSprite);

        this._flashSprite = new Sprite();
        this._flashSprite.blendMode = (window.PIXI && PIXI.BLEND_MODES) ? PIXI.BLEND_MODES.ADD : 0;
        this._flashSprite.opacity = 0;
        this._flashSprite.visible = false;
        this.addChild(this._flashSprite);

        this._rebuildBar();
    };

    Sprite_DiamondActionNode.prototype.triggerPressVibration = function() {
        this._vibrateFrames = BTN_VIBRATE_FRAMES;
    };

    Sprite_DiamondActionNode.prototype.triggerWiggle = function() {
        this._wiggleFrames = WIGGLE_DURATION;
    };

    Sprite_DiamondActionNode.prototype.triggerPop = function(scaleVal) {
        this._popScale = scaleVal || 1.18;
    };

    Sprite_DiamondActionNode.prototype.triggerConfirmEffect = function(durationFrames) {
        var dur = Math.max(1, durationFrames || CONFIRM_ANIM_FRAMES);
        this._confirmDuration = dur;
        this._confirmFrame = 0;
        this._bounceFrames = CONFIRM_BOUNCE_FRAMES;
        this._vibrateFrames = BTN_VIBRATE_FRAMES;
        this._flashProgress = 1.0;
        this._refreshFlashBitmap();
    };

    Sprite_DiamondActionNode.prototype._refreshFlashBitmap = function() {
        if (!this._flashSprite) return;
        var repeatCount = this._repeatCount || this._computeRepeatCount();
        var bodyW = repeatCount * ACTION_BODY_W + ACTION_BORDER_W;
        var halfIcon = ACTION_SPRITE_H * 0.5;
        var totalW = ACTION_SPRITE_H + bodyW;
        var totalH = ACTION_SPRITE_H;

        if (!this._flashSprite.bitmap || this._flashSprite.bitmap.width !== totalW || this._flashSprite.bitmap.height !== totalH) {
            this._flashSprite.bitmap = new Bitmap(totalW, totalH);
        }
        this._flashSprite.bitmap.clear();
        this._flashSprite.bitmap.fillRect(0, 0, totalW, totalH, CONFIRM_FLASH_COLOR);
        this._flashSprite.bitmap._setDirty();

        if (this._flipSide) {
            this._flashSprite.x = halfIcon - totalW;
        } else {
            this._flashSprite.x = -halfIcon;
        }
        this._flashSprite.y = -halfIcon;
    };

    Sprite_DiamondActionNode.prototype._applySaturationFilter = function(satAmount) {
        if (!this._colorMatrixFilter) return;
        var clamped = Math.max(0, Math.min(1, satAmount));
        if (this._lastFilterSat === clamped) return;
        this._lastFilterSat = clamped;
        this._colorMatrixFilter.reset();
        if (clamped > 0.001) {
            this._colorMatrixFilter.saturate(-clamped, false);
        }
    };

    Sprite_DiamondActionNode.prototype.resetTransientEffects = function() {
        this._confirmFrame = -1;
        this._confirmDuration = CONFIRM_ANIM_FRAMES;
        this._confirmKickOffset = 0;
        this._flashProgress = 0;
        this._vibrateFrames = 0;
        this._wiggleFrames = 0;
        this._bounceFrames = 0;
        this._popScale = 1.0;
        if (this._flashSprite) {
            this._flashSprite.opacity = 0;
            this._flashSprite.visible = false;
        }
        this.scale.x = 1;
        this.scale.y = 1;
        this.x = this._baseX;
        this.y = this._baseY;
    };

    Sprite_DiamondActionNode.prototype.setEnabled = function(enabled) {
        var flag = !!enabled;
        if (this._enabled === flag && this._builtKey === this._label + ':' + flag) return;
        this._enabled = flag;
        this._rebuildBar();
    };

    Sprite_DiamondActionNode.prototype.setSelected = function(selected) {
        this._selected = !!selected;
    };

    Sprite_DiamondActionNode.prototype._clearParts = function() {
        while (this._partsContainer.children.length > 0) {
            this._partsContainer.removeChildAt(0);
        }
    };

    Sprite_DiamondActionNode.prototype.setRepeatCount = function(count) {
        var safeCount = Math.max(1, count || 1);
        if (this._repeatCount === safeCount && this._builtKey === this._label + ':' + this._enabled + ':' + safeCount) {
            return;
        }
        this._repeatCount = safeCount;
        this._rebuildBar();
    };

    Sprite_DiamondActionNode.prototype._computeRepeatCount = function() {
        var probe = new Bitmap(240, ACTION_SPRITE_H);
        probe.fontSize = ACTION_NODE_FONT_SZ;
        var textW = probe.measureTextWidth(this._label);
        var innerBudget = Math.max(8, ACTION_TEXT_INNER_W);
        if (textW <= innerBudget) return 1;
        var usablePerRepeat = Math.max(10, ACTION_BODY_W - ACTION_TEXT_PAD_X * 2);
        return Math.max(1, Math.ceil((textW + ACTION_TEXT_PAD_X * 2) / usablePerRepeat));
    };

    Sprite_DiamondActionNode.prototype._makeLabelBitmap = function(totalBodyW) {
        var bmp = new Bitmap(totalBodyW, ACTION_SPRITE_H);
        bmp.fontSize = ACTION_NODE_FONT_SZ;
        bmp.textColor = this._enabled ? '#ffffff' : '#9aa0a6';
        bmp.outlineColor = 'rgba(0, 0, 0, 0.85)';
        bmp.outlineWidth = 3;
        bmp.drawText(
            this._label,
            ACTION_TEXT_PAD_X,
            ACTION_TEXT_OFFSET_Y,
            Math.max(4, totalBodyW - ACTION_TEXT_PAD_X * 2),
            ACTION_SPRITE_H,
            'center'
        );
        return bmp;
    };

    Sprite_DiamondActionNode.prototype._rebuildBar = function() {
        this._clearParts();
        var repeatCount = this._repeatCount || this._computeRepeatCount();
        this._builtKey = this._label + ':' + this._enabled + ':' + repeatCount;

        var totalBodyW = repeatCount * ACTION_BODY_W;
        var halfIcon = ACTION_SPRITE_H * 0.5;
        var sheetBmp = (ACTION_MENU_SHEET_BMP && ACTION_MENU_SHEET_BMP.isReady())
            ? ACTION_MENU_SHEET_BMP
            : getFallbackRectBitmap(ACTION_BODY_W + ACTION_BORDER_W, ACTION_SPRITE_H, 'rgba(22, 28, 42, 0.9)', '#b0c4de');

        if (this._flipSide) {
            var rightEdge = -halfIcon;
            var bodyLeftEdge = rightEdge - totalBodyW;

            for (var i = 0; i < repeatCount; i++) {
                var bSprL = new Sprite(sheetBmp);
                bSprL.setFrame(0, 0, ACTION_BODY_W, ACTION_SPRITE_H);
                bSprL.x = bodyLeftEdge + i * ACTION_BODY_W;
                bSprL.y = -halfIcon;
                this._partsContainer.addChild(bSprL);
            }

            var borderSprL = new Sprite(sheetBmp);
            borderSprL.setFrame(ACTION_BODY_W, 0, ACTION_BORDER_W, ACTION_SPRITE_H);
            borderSprL.scale.x = -1;
            borderSprL.x = bodyLeftEdge;
            borderSprL.y = -halfIcon;
            this._partsContainer.addChild(borderSprL);

            var textSprL = new Sprite(this._makeLabelBitmap(totalBodyW));
            textSprL.x = bodyLeftEdge;
            textSprL.y = -halfIcon;
            this._partsContainer.addChild(textSprL);
        } else {
            var leftEdge = halfIcon;

            for (var j = 0; j < repeatCount; j++) {
                var bSprR = new Sprite(sheetBmp);
                bSprR.setFrame(0, 0, ACTION_BODY_W, ACTION_SPRITE_H);
                bSprR.x = leftEdge + j * ACTION_BODY_W;
                bSprR.y = -halfIcon;
                this._partsContainer.addChild(bSprR);
            }

            var borderSprR = new Sprite(sheetBmp);
            borderSprR.setFrame(ACTION_BODY_W, 0, ACTION_BORDER_W, ACTION_SPRITE_H);
            borderSprR.scale.x = 1;
            borderSprR.x = leftEdge + totalBodyW;
            borderSprR.y = -halfIcon;
            this._partsContainer.addChild(borderSprR);

            var textSprR = new Sprite(this._makeLabelBitmap(totalBodyW));
            textSprR.x = leftEdge;
            textSprR.y = -halfIcon;
            this._partsContainer.addChild(textSprR);
        }
    };

    Sprite_DiamondActionNode.prototype.getFocusBounds = function() {
        var repeatCount = this._repeatCount || this._computeRepeatCount();
        var bodyW = repeatCount * ACTION_BODY_W + ACTION_BORDER_W;
        var halfIcon = ACTION_SPRITE_H * 0.5;
        var sx = this.scale ? this.scale.x : 1.0;
        var sy = this.scale ? this.scale.y : 1.0;

        var leftLocal = this._flipSide ? (halfIcon - ACTION_SPRITE_H - bodyW) : -halfIcon;
        var totalW = ACTION_SPRITE_H + bodyW;
        var totalH = ACTION_SPRITE_H;

        return {
            x: this.x + leftLocal * sx,
            y: this.y - halfIcon * sy,
            w: totalW * sx,
            h: totalH * sy
        };
    };

    Sprite_DiamondActionNode.prototype.updateVisual = function(pulsePhase) {
        if (!this.visible) return;

        var phase = (typeof pulsePhase === 'number' ? pulsePhase : 0) + this._idlePhase;
        var floatY = this._selected ? 0 : Math.sin(phase * (NODE_IDLE_FLOAT_SPEED / 0.14)) * NODE_IDLE_FLOAT_AMP;
        var radialOffset;

        if (!this._enabled) {
            radialOffset = -NODE_UNSELECTED_INWARD;
        } else if (this._selected) {
            radialOffset = NODE_SELECTED_OUTWARD;
        } else {
            radialOffset = -NODE_UNSELECTED_INWARD;
        }

        var kick = 0;
        var bounceScale = 1.0;
        var bounceY = 0;
        if (this._confirmFrame !== undefined && this._confirmFrame >= 0) {
            this._confirmFrame++;
            var dur = this._confirmDuration || CONFIRM_ANIM_FRAMES;
            var t = Math.min(1, this._confirmFrame / dur);
            kick = Math.sin(t * Math.PI) * CONFIRM_KICK_DIST;
            this._flashProgress = Math.max(0, 1 - t);
            if (this._confirmFrame >= dur) {
                this._confirmFrame = -1;
                this._flashProgress = 0;
            }
        }
        if (this._bounceFrames > 0) {
            this._bounceFrames--;
            var bPhase = 1.0 - (this._bounceFrames / CONFIRM_BOUNCE_FRAMES);
            var spring = Math.sin(bPhase * Math.PI) * (1.0 - bPhase * 0.5);
            bounceScale = 1.0 + spring * 0.08;
            bounceY = -spring * 3.0;
        }

        if (this._popScale > 1.0) {
            this._popScale = Math.max(1.0, this._popScale - 0.04);
        }

        var jx = 0;
        var jy = 0;
        if (this._wiggleFrames > 0) {
            this._wiggleFrames--;
            var wDecay = this._wiggleFrames / Math.max(1, WIGGLE_DURATION);
            var wPhase = (WIGGLE_DURATION - this._wiggleFrames) * WIGGLE_FREQ;
            jx = Math.sin(wPhase) * WIGGLE_AMPLITUDE_X * wDecay;
        } else if (this._vibrateFrames > 0) {
            this._vibrateFrames--;
            var vDecay = this._vibrateFrames / Math.max(1, BTN_VIBRATE_FRAMES);
            var step = BTN_VIBRATE_FRAMES - this._vibrateFrames;
            var dir = (step % 2 === 0) ? 1 : -1;
            jx = dir * BTN_VIBRATE_AMP_X * vDecay;
            jy = Math.abs(vDecay) * BTN_VIBRATE_AMP_Y * 0.6;
        }

        var selScale = (this._selected && this._enabled) ? NODE_SELECTED_SCALE : 1.0;
        var finalScale = selScale * bounceScale * this._popScale;
        this.scale.x = finalScale;
        this.scale.y = finalScale;

        var totalRadial = radialOffset + kick;
        this.x = Math.round(this._baseX + this._dirX * totalRadial + jx);
        this.y = Math.round(this._baseY + this._dirY * totalRadial + floatY + bounceY + jy);

        var targetOpacity;
        var targetTint;
        var targetDesat;

        if (!this._enabled) {
            targetOpacity = NODE_DISABLED_OPACITY;
            targetTint = NODE_DISABLED_TINT;
            targetDesat = NODE_DESATURATE_DISABLED;
        } else if (this._selected) {
            targetOpacity = NODE_SELECTED_OPACITY;
            targetTint = NODE_SELECTED_TINT;
            targetDesat = 0;
        } else {
            targetOpacity = NODE_UNSELECTED_OPACITY;
            targetTint = NODE_UNSELECTED_TINT;
            targetDesat = NODE_DESATURATE_UNSEL;
        }

        this.opacity += (targetOpacity - this.opacity) * 0.35;
        this._partsContainer.tint = targetTint;
        this._iconSprite.tint = targetTint;
        this._applySaturationFilter(targetDesat);

        if (this._flashSprite) {
            if (this._flashProgress > 0.01) {
                this._flashSprite.visible = true;
                this._flashSprite.opacity = Math.round(this._flashProgress * 220);
            } else {
                this._flashSprite.visible = false;
                this._flashSprite.opacity = 0;
            }
        }
    };

    // ================================================================
    // Window_BattleCommand – 4-corner diamond sprite action selector
    // ================================================================
    function Window_BattleCommand() { this.initialize.apply(this, arguments); }
    Window_BattleCommand.prototype = Object.create(Window_Selectable.prototype);
    Window_BattleCommand.prototype.constructor = Window_BattleCommand;

    Window_BattleCommand.prototype.initialize = function() {
        Window_Selectable.prototype.initialize.call(this, 0, 0, SCREEN_W, SCREEN_H);
        this.padding = 0;
        this.opacity = 0;
        this.backOpacity = 0;
        this.contentsOpacity = 0;
        if (this._windowBackSprite)   this._windowBackSprite.visible   = false;
        if (this._windowFrameSprite)  this._windowFrameSprite.visible  = false;
        if (this._windowCursorSprite) this._windowCursorSprite.visible = false;

        this._handlers = {};
        this._selectedIndex = 0;
        this._active = false;
        this._openProgress = 0;
        this._pulseFrame = 0;
        this._compassBreathePhase = 0;

        this._currentModeTint = [255, 216, 59];
        this._targetModeTint = [255, 216, 59];

        this._pointerInitialized = false;
        this._pointerCurrentX = 0;
        this._pointerCurrentY = 0;
        this._pointerCurrentRot = 0;
        this._lastPointerIndex = -1;
        this._pointerNudgeTimer = 0;
        this._pointerRecoilTimer = 0;

        this._hoverX = null;
        this._hoverY = null;
        this._hoverKey = '';
        this._hoverNode = null;
        this._hoverStartMs = 0;
        this._hoverFrames = 0;
        this._tooltipVisible = false;
        this._tooltipText = '';
        this._wheelDeltaAccum = 0;
        this._hiddenSceneSprites = [];

        this._lastHoverX = (typeof TouchInput !== 'undefined' && TouchInput) ? TouchInput.x : 0;
        this._lastHoverY = (typeof TouchInput !== 'undefined' && TouchInput) ? TouchInput.y : 0;

        this._confirming = false;
        this._confirmTimer = 0;
        this._confirmFromTouch = false;

        this._nodesContainer = new Sprite();
        this._nodesContainer.visible = false;
        this.addChild(this._nodesContainer);

        var cx = DIAMOND_CENTER_X + DIAMOND_OFFSET_X;
        var cy = DIAMOND_CENTER_Y + DIAMOND_OFFSET_Y;
        var rx = DIAMOND_RADIUS_X;
        var ry = DIAMOND_RADIUS_Y;
        this._diamondCenterX = cx;
        this._diamondCenterY = cy;
        this._diamondRadiusX = rx;
        this._diamondRadiusY = ry;

        this._compassSprite = new Sprite(COMPASS_BMP);
        this._compassSprite.anchor.x = 0.5;
        this._compassSprite.anchor.y = 0.5;
        this._compassSprite.x = cx;
        this._compassSprite.y = cy;
        if (COMPASS_BMP && COMPASS_BMP.isReady() && COMPASS_BMP.width > 0 && COMPASS_BMP.height > 0) {
            this._compassSprite.scale.x = COMPASS_SIZE / COMPASS_BMP.width;
            this._compassSprite.scale.y = COMPASS_SIZE / COMPASS_BMP.height;
        }
        this._nodesContainer.addChild(this._compassSprite);

        var nodeDefs = [
            { symbol: 'attack',  label: 'Attack',  iconId: 1, flipSide: true,  x: cx,      y: cy - ry, angle: 0,               radius: ry, idlePhase: 0 },
            { symbol: 'magic',   label: 'Magic',   iconId: 2, flipSide: true,  x: cx - rx, y: cy,      angle: -Math.PI * 0.5,  radius: rx, idlePhase: Math.PI * 0.5 },
            { symbol: 'special', label: 'Special', iconId: 3, flipSide: false, x: cx + rx, y: cy,      angle: Math.PI * 0.5,   radius: rx, idlePhase: Math.PI },
            { symbol: 'items',   label: 'Items',   iconId: 4, flipSide: false, x: cx,      y: cy + ry, angle: Math.PI,         radius: ry, idlePhase: Math.PI * 1.5 }
        ];

        var self = this;
        this._nodes = [];
        for (var i = 0; i < nodeDefs.length; i++) {
            var cfg = nodeDefs[i];
            var n = new Sprite_DiamondActionNode(cfg);
            n._pointerAngle = cfg.angle;
            n._pointerRadius = cfg.radius;
            self._nodesContainer.addChild(n);
            self._nodes.push(n);
        }

        this._snakeCursor = new Sprite_DiamondSnakeCursor();
        this._nodesContainer.addChild(this._snakeCursor);

        this._pointerSprite = new Sprite(COMPASS_POINTER_BMP);
        this._pointerSprite.anchor.x = 0.5;
        this._pointerSprite.anchor.y = 1.0;
        this._nodesContainer.addChild(this._pointerSprite);

        this._tooltipBmp = new Bitmap(200, 24);
        this._tooltipSpr = new Sprite(this._tooltipBmp);
        this._tooltipSpr.visible = false;
        this.addChild(this._tooltipSpr);

        this._syncEqualNodeLengths();
        this._bindDocumentListeners();
        this.deactivate();
        this.close();
    };

    Window_BattleCommand.prototype._bindDocumentListeners = function() {
        if (this._listenersBound) return;
        this._onDocMouseMove = function(event) {
            if (!event || !window.Graphics) return;
            this._hoverX = Graphics.pageToCanvasX(event.pageX);
            this._hoverY = Graphics.pageToCanvasY(event.pageY);
            this._resetHoverTooltip();
        }.bind(this);
        this._onDocMouseDown = function(event) {
            this._resetHoverTooltip();
            if (!this._nodesContainer.visible || !this._active || !event) return;
            if (event.button === 2) {
                this._pendingRightClickCancel = true;
            }
        }.bind(this);
        this._onDocWheel = function(event) {
            if (!this._nodesContainer.visible || !this._active || !event) return;
            var deltaY = event.deltaY || 0;
            if (deltaY === 0) return;
            this._wheelDeltaAccum += deltaY;
            if (Math.abs(this._wheelDeltaAccum) >= 24) {
                var dir = this._wheelDeltaAccum > 0 ? 1 : -1;
                this._wheelDeltaAccum = 0;
                this._cycleSelection(dir);
            }
        }.bind(this);

        if (typeof document !== 'undefined' && document.addEventListener) {
            document.addEventListener('mousemove', this._onDocMouseMove);
            document.addEventListener('mousedown', this._onDocMouseDown);
            document.addEventListener('wheel', this._onDocWheel, { passive: true });
            this._listenersBound = true;
        }
    };

    Window_BattleCommand.prototype.detachListeners = function() {
        if (!this._listenersBound) return;
        if (typeof document !== 'undefined' && document.removeEventListener) {
            if (this._onDocMouseMove) document.removeEventListener('mousemove', this._onDocMouseMove);
            if (this._onDocMouseDown) document.removeEventListener('mousedown', this._onDocMouseDown);
            if (this._onDocWheel) document.removeEventListener('wheel', this._onDocWheel);
        }
        this._listenersBound = false;
    };

    Window_BattleCommand.prototype._resetHoverTooltip = function() {
        this._hoverStartMs = nowMs();
        this._hoverFrames = 0;
        if (this._tooltipVisible) {
            this._tooltipVisible = false;
            if (this._tooltipSpr) this._tooltipSpr.visible = false;
        }
    };

    Window_BattleCommand.prototype._getCursorXY = function() {
        if (this._hoverX != null && this._hoverY != null) {
            return { x: this._hoverX, y: this._hoverY };
        }
        if (typeof TouchInput !== 'undefined' && TouchInput) {
            return { x: TouchInput.x || 0, y: TouchInput.y || 0 };
        }
        return { x: 0, y: 0 };
    };

    Window_BattleCommand.prototype._hideUnderlyingCursors = function() {
        this._restoreUnderlyingCursors();
        var scene = this.parent || SceneManager._scene;
        if (!scene || !scene.children) return;
        for (var i = 0; i < scene.children.length; i++) {
            var ch = scene.children[i];
            if (!ch || ch === this || !ch.visible) continue;
            var cname = ch.constructor && ch.constructor.name;
            if (cname === 'Sprite_CommandCursor' || cname === 'Window_SkillList' || cname === 'Window_ItemList') {
                ch.visible = false;
                this._hiddenSceneSprites.push(ch);
            }
        }
    };

    Window_BattleCommand.prototype._restoreUnderlyingCursors = function() {
        if (!this._hiddenSceneSprites) return;
        for (var i = 0; i < this._hiddenSceneSprites.length; i++) {
            var sp = this._hiddenSceneSprites[i];
            if (sp) sp.visible = true;
        }
        this._hiddenSceneSprites = [];
    };

    Window_BattleCommand.prototype._cycleSelection = function(delta) {
        if (!this._nodes || this._nodes.length === 0) return;
        var len = this._nodes.length;
        var next = (this._selectedIndex + delta + len) % len;
        if (next !== this._selectedIndex) {
            this._selectedIndex = next;
            this._resetHoverTooltip();
            SoundManager.playCursor();
        }
    };

    Window_BattleCommand.prototype._syncEqualNodeLengths = function() {
        if (!this._nodes || !this._nodes.length) return;
        var maxRepeats = 1;
        for (var i = 0; i < this._nodes.length; i++) {
            var r = this._nodes[i]._computeRepeatCount();
            if (r > maxRepeats) maxRepeats = r;
        }
        for (var j = 0; j < this._nodes.length; j++) {
            this._nodes[j].setRepeatCount(maxRepeats);
        }
    };

    Window_BattleCommand.prototype._normalizeAngleDiff = function(target, current) {
        var diff = (target - current) % (Math.PI * 2);
        if (diff > Math.PI) diff -= Math.PI * 2;
        if (diff < -Math.PI) diff += Math.PI * 2;
        return diff;
    };

    Window_BattleCommand.prototype._updateModeTint = function() {
        var node = this._nodes[this._selectedIndex] || this._nodes[0];
        var sym = node ? node._symbol : 'attack';
        var acc = NODE_ACCENTS[sym] || NODE_ACCENTS.attack;
        this._targetModeTint = acc.rgb;
        this._currentModeTint[0] += (this._targetModeTint[0] - this._currentModeTint[0]) * MODE_TINT_LERP;
        this._currentModeTint[1] += (this._targetModeTint[1] - this._currentModeTint[1]) * MODE_TINT_LERP;
        this._currentModeTint[2] += (this._targetModeTint[2] - this._currentModeTint[2]) * MODE_TINT_LERP;
    };

    Window_BattleCommand.prototype._applyOpenTransition = function() {
        if (this._openProgress < 1) {
            this._openProgress = Math.min(1, this._openProgress + PAGE_TRANS_SPEED);
        }
        var p = this._openProgress;
        var eased = 1 - Math.pow(1 - p, 4);
        this._nodesContainer.opacity = Math.round(255 * eased);
        this._nodesContainer.x = Math.round((1 - eased) * PAGE_SLIDE_X);
    };

    Window_BattleCommand.prototype._updateCompassDial = function() {
        if (!this._compassSprite) return;
        if (COMPASS_BMP && COMPASS_BMP.isReady() && COMPASS_BMP.width > 0 && COMPASS_BMP.height > 0) {
            this._compassSprite.scale.x = COMPASS_SIZE / COMPASS_BMP.width;
            this._compassSprite.scale.y = COMPASS_SIZE / COMPASS_BMP.height;
        }
        this._compassSprite.rotation = (this._compassSprite.rotation + COMPASS_DRIFT_SPEED) % (Math.PI * 2);
        this._compassBreathePhase += COMPASS_BREATHE_SPEED;
        var wave = (Math.sin(this._compassBreathePhase) + 1) * 0.5;
        this._compassSprite.opacity = Math.round(
            COMPASS_BREATHE_MIN_ALPHA + wave * (COMPASS_BREATHE_MAX_ALPHA - COMPASS_BREATHE_MIN_ALPHA)
        );
    };

    Window_BattleCommand.prototype._getFocusBounds = function() {
        var node = this._nodes[this._selectedIndex] || this._nodes[0];
        if (node && node.visible && typeof node.getFocusBounds === 'function') {
            var b = node.getFocusBounds();
            return {
                x: b.x + (this._nodesContainer.x || 0),
                y: b.y + (this._nodesContainer.y || 0),
                w: b.w,
                h: b.h
            };
        }
        return { x: this._diamondCenterX - 32, y: this._diamondCenterY - 16, w: 64, h: 32 };
    };

    Window_BattleCommand.prototype._updateCompassPointer = function() {
        if (!this._pointerSprite) return;
        if (COMPASS_POINTER_BMP && COMPASS_POINTER_BMP.isReady() && COMPASS_POINTER_BMP.width > 0 && COMPASS_POINTER_BMP.height > 0) {
            this._pointerSprite.scale.x = COMPASS_POINTER_W / COMPASS_POINTER_BMP.width;
            this._pointerSprite.scale.y = COMPASS_POINTER_H / COMPASS_POINTER_BMP.height;
        }

        var idx = this._selectedIndex;
        var node = this._nodes[idx] || this._nodes[0];
        var targetAngle = node ? node._pointerAngle : 0;
        var targetRad = node ? node._pointerRadius : this._diamondRadiusY;

        if (idx !== this._lastPointerIndex) {
            this._lastPointerIndex = idx;
            this._pointerNudgeTimer = POINTER_NUDGE_FRAMES;
        }

        var nudgeOffset = 0;
        if (this._pointerNudgeTimer > 0) {
            this._pointerNudgeTimer--;
            var nt = this._pointerNudgeTimer / POINTER_NUDGE_FRAMES;
            nudgeOffset = Math.sin(nt * Math.PI) * POINTER_NUDGE_DIST;
        }

        var recoilOffset = 0;
        if (this._pointerRecoilTimer > 0) {
            this._pointerRecoilTimer--;
            var rt = this._pointerRecoilTimer / Math.max(1, CONFIRM_ANIM_FRAMES);
            recoilOffset = -Math.sin(rt * Math.PI) * POINTER_CONFIRM_RECOIL;
        }

        var baseDist = Math.max(0, targetRad - COMPASS_POINTER_H + COMPASS_POINTER_REACH_OFFSET + nudgeOffset + recoilOffset);
        var dx = Math.sin(targetAngle);
        var dy = -Math.cos(targetAngle);
        var goalX = this._diamondCenterX + dx * baseDist;
        var goalY = this._diamondCenterY + dy * baseDist;

        if (!this._pointerInitialized) {
            this._pointerCurrentX = goalX;
            this._pointerCurrentY = goalY;
            this._pointerCurrentRot = targetAngle;
            this._pointerInitialized = true;
        } else {
            this._pointerCurrentX += (goalX - this._pointerCurrentX) * POINTER_POS_LERP;
            this._pointerCurrentY += (goalY - this._pointerCurrentY) * POINTER_POS_LERP;
            this._pointerCurrentRot += this._normalizeAngleDiff(targetAngle, this._pointerCurrentRot) * POINTER_ROT_LERP;
        }

        this._pointerSprite.x = this._pointerCurrentX;
        this._pointerSprite.y = this._pointerCurrentY;
        this._pointerSprite.rotation = this._pointerCurrentRot;
    };

    Window_BattleCommand.prototype._hitTestAt = function(px, py) {
        var ox = this._nodesContainer ? (this._nodesContainer.x || 0) : 0;
        var oy = this._nodesContainer ? (this._nodesContainer.y || 0) : 0;
        for (var n = 0; n < this._nodes.length; n++) {
            var nd = this._nodes[n];
            if (!nd || !nd.visible) continue;
            var nx = nd._baseX + ox;
            var ny = nd._baseY + oy;
            if (Math.abs(px - nx) <= HOVER_HIT_HALF_W && Math.abs(py - ny) <= HOVER_HIT_HALF_H) {
                return { index: n, node: nd };
            }
        }
        return null;
    };

    Window_BattleCommand.prototype._hitTestNodeAt = function(px, py) {
        var hit = this._hitTestAt(px, py);
        return hit ? hit.index : -1;
    };

    Window_BattleCommand.prototype._formatTooltipText = function(node) {
        if (!node) return '';
        var acc = NODE_ACCENTS[node._symbol] || NODE_ACCENTS.attack;
        var parts = [node._label];
        if (acc.hint) parts.push(acc.hint);
        if (!node._enabled) parts.push('Unavailable');
        return parts.join(' — ');
    };

    Window_BattleCommand.prototype._renderTooltip = function(text, px, py) {
        if (!text || !this._tooltipSpr || !this._tooltipBmp) {
            if (this._tooltipSpr) this._tooltipSpr.visible = false;
            return;
        }
        var bmp = this._tooltipBmp;
        bmp.fontSize = FONT_SIZE_TOOLTIP;
        bmp.outlineWidth = TEXT_OUTLINE_WIDTH;
        var textW = Math.ceil(bmp.measureTextWidth(text));
        var boxW = Math.max(40, textW + 16);
        var boxH = Math.max(24, FONT_SIZE_TOOLTIP + 10);

        if (bmp.width !== boxW || bmp.height !== boxH) {
            bmp.resize(boxW, boxH);
        }
        bmp.clear();
        var borderHex = rgbToHex(this._currentModeTint);
        bmp.fillRect(0, 0, boxW, boxH, 'rgba(10, 15, 24, 0.96)');
        bmp.fillRect(0, 0, boxW, 1, borderHex);
        bmp.fillRect(0, boxH - 1, boxW, 1, borderHex);
        bmp.fillRect(0, 0, 1, boxH, borderHex);
        bmp.fillRect(boxW - 1, 0, 1, boxH, borderHex);

        bmp.fontSize = FONT_SIZE_TOOLTIP;
        bmp.textColor = '#ffffff';
        bmp.outlineColor = 'rgba(0, 0, 0, 0.92)';
        bmp.outlineWidth = TEXT_OUTLINE_WIDTH;
        bmp.drawText(text, 8, 2, boxW - 16, boxH - 4, 'center');
        bmp._setDirty();

        var tx = Math.max(8, Math.min(SCREEN_W - boxW - 8, Math.round(px + 12)));
        var ty = Math.max(8, Math.min(SCREEN_H - boxH - 8, Math.round(py - boxH - 8)));
        this._tooltipSpr.x = tx;
        this._tooltipSpr.y = ty;
        this._tooltipSpr.visible = true;
    };

    Window_BattleCommand.prototype._updateHoverTooltip = function() {
        if (!this._active || !this._nodesContainer.visible || this._confirming) {
            this._resetHoverTooltip();
            return;
        }
        var pos = this._getCursorXY();
        var hit = this._hitTestAt(pos.x, pos.y);
        if (!hit || !hit.node) {
            this._hoverKey = '';
            this._hoverNode = null;
            this._resetHoverTooltip();
            return;
        }
        var key = hit.node._symbol + '_' + hit.index;
        if (key !== this._hoverKey) {
            this._hoverKey = key;
            this._hoverNode = hit.node;
            this._resetHoverTooltip();
            return;
        }

        this._hoverFrames += 1;
        var elapsedMs = nowMs() - this._hoverStartMs;
        if (!this._tooltipVisible && (elapsedMs >= TOOLTIP_HOVER_MS || this._hoverFrames >= TOOLTIP_HOVER_FRAMES)) {
            this._tooltipText = this._formatTooltipText(this._hoverNode);
            this._tooltipVisible = true;
        }
        if (this._tooltipVisible) {
            this._renderTooltip(this._tooltipText, pos.x, pos.y);
        }
    };

    Window_BattleCommand.prototype._updateHoverAndTouch = function() {
        if (!TouchInput) return;
        var pos = this._getCursorXY();
        var tx = pos.x;
        var ty = pos.y;
        var moved = (tx !== this._lastHoverX || ty !== this._lastHoverY || (TouchInput.isMoved && TouchInput.isMoved()));
        this._lastHoverX = tx;
        this._lastHoverY = ty;

        var hit = this._hitTestAt(tx, ty);
        if (moved && hit && hit.index !== this._selectedIndex) {
            this._selectedIndex = hit.index;
            this._resetHoverTooltip();
            SoundManager.playCursor();
        }

        if (TouchInput.isTriggered()) {
            this._resetHoverTooltip();
            if (hit) {
                this._selectedIndex = hit.index;
                this._consumeTouchInput();
                this._activateFocus(true);
            }
        }
    };

    Window_BattleCommand.prototype.maxItems = function() { return 4; };
    Window_BattleCommand.prototype.isOkEnabled = function() { return false; };
    Window_BattleCommand.prototype.isCancelEnabled = function() { return false; };

    Window_BattleCommand.prototype.setHandler = function(symbol, method) {
        this._handlers[symbol] = method;
    };

    Window_BattleCommand.prototype.isHandled = function(symbol) {
        return !!this._handlers[symbol];
    };

    Window_BattleCommand.prototype.callHandler = function(symbol) {
        if (this.isHandled(symbol)) {
            this._handlers[symbol]();
        }
    };

    Window_BattleCommand.prototype.setup = function(actor) {
        this._actor = actor;
        this._selectedIndex = 0;
        this._refreshNodeStates();
    };

    Window_BattleCommand.prototype._refreshNodeStates = function() {
        var actor = this._actor;
        var canAtk = !actor || !actor.canAttack || actor.canAttack();
        var itemLocked = !!(actor && actor.hasUsedItemThisTurn && actor.hasUsedItemThisTurn());
        if (this._nodes[0]) this._nodes[0].setEnabled(!!canAtk);
        if (this._nodes[1]) this._nodes[1].setEnabled(true);
        if (this._nodes[2]) this._nodes[2].setEnabled(true);
        if (this._nodes[3]) this._nodes[3].setEnabled(!itemLocked);
    };

    Window_BattleCommand.prototype.open = function() {
        this._refreshNodeStates();
        this._confirming = false;
        this._confirmTimer = 0;
        this._confirmFromTouch = false;
        this._pendingRightClickCancel = false;
        this._openProgress = 0;
        this._openness = 255;
        this._closing = false;
        this._opening = false;
        this._nodesContainer.visible = true;
        this._nodesContainer.opacity = 0;
        this._nodesContainer.x = PAGE_SLIDE_X;
        this._hideUnderlyingCursors();
        if (this._snakeCursor) this._snakeCursor.reset();
        for (var i = 0; i < this._nodes.length; i++) {
            this._nodes[i].visible = true;
            this._nodes[i].resetTransientEffects();
        }
        this._applyOpenTransition();
    };

    Window_BattleCommand.prototype.close = function() {
        this._confirming = false;
        this._confirmTimer = 0;
        this._pendingRightClickCancel = false;
        this._openProgress = 0;
        this._openness = 0;
        this._closing = false;
        this._opening = false;
        this._active = false;
        this._nodesContainer.visible = false;
        this._nodesContainer.opacity = 0;
        this._nodesContainer.x = 0;
        this._resetHoverTooltip();
        this._restoreUnderlyingCursors();
        if (this._snakeCursor) this._snakeCursor.reset();
        for (var i = 0; i < this._nodes.length; i++) {
            this._nodes[i].visible = false;
            this._nodes[i].resetTransientEffects();
        }
    };

    Window_BattleCommand.prototype.activate = function() {
        Window_Selectable.prototype.activate.call(this);
        this._refreshNodeStates();
        this._active = true;
        this._nodesContainer.visible = true;
        this._hideUnderlyingCursors();
    };

    Window_BattleCommand.prototype.deactivate = function() {
        Window_Selectable.prototype.deactivate.call(this);
        this._active = false;
    };

    Window_BattleCommand.prototype.select = function(index) {
        if (typeof index === 'number' && index >= 0 && index < this._nodes.length) {
            this._selectedIndex = index;
        }
    };

    Window_BattleCommand.prototype.isOpenAndActive = function() {
        return this._nodesContainer.visible && this._active;
    };

    Window_BattleCommand.prototype._consumeOkInput = function() {
        if (Input._pressedButtons && Input._pressedButtons['ok']) {
            delete Input._pressedButtons['ok'];
        }
        if (Input._currentState && Input._currentState['ok']) {
            Input._currentState['ok'] = false;
        }
        if (Input._latestButton === 'ok') {
            Input._latestButton = null;
        }
        Input._pressedTime = 0;
    };

    Window_BattleCommand.prototype._consumeTouchInput = function() {
        if (TouchInput) {
            TouchInput._triggered = false;
            TouchInput._released = false;
            TouchInput._cancelled = false;
        }
    };

    Window_BattleCommand.prototype._activateFocus = function(fromTouch) {
        this._confirmNode(fromTouch);
    };

    Window_BattleCommand.prototype.update = function() {
        if (this._windowBackSprite)   this._windowBackSprite.visible   = false;
        if (this._windowFrameSprite)  this._windowFrameSprite.visible  = false;
        if (this._windowCursorSprite) this._windowCursorSprite.visible = false;

        if (!this._nodesContainer.visible) {
            return;
        }

        this._applyOpenTransition();
        this._updateCompassDial();
        this._updateModeTint();

        if (!this._active) {
            if (this._snakeCursor) this._snakeCursor.visible = false;
            return;
        }

        this._refreshNodeStates();
        this._syncEqualNodeLengths();
        this._pulseFrame += 0.14;

        if (this._pendingRightClickCancel || (TouchInput && TouchInput.isCancelled()) || Input.isTriggered('cancel') || Input.isTriggered('escape') || isExtraKeyPressed(EXTRA_CANCEL_CODES)) {
            this._pendingRightClickCancel = false;
            this._consumeTouchInput();
            this._resetHoverTooltip();
            SoundManager.playCancel();
            this.callHandler('cancel');
            return;
        }

        if (this._confirming) {
            this._confirmTimer++;
            for (var c = 0; c < this._nodes.length; c++) {
                this._nodes[c].setSelected(c === this._selectedIndex);
                this._nodes[c].updateVisual(this._pulseFrame);
            }
            if (this._snakeCursor) {
                this._snakeCursor.updateCursor(this._getFocusBounds(), this._currentModeTint, false);
            }
            this._updateCompassPointer();

            if (this._confirmTimer >= CONFIRM_ANIM_FRAMES) {
                var node = this._nodes[this._selectedIndex];
                var fromTouch = this._confirmFromTouch;
                this._confirming = false;
                this._confirmTimer = 0;
                this.deactivate();
                this.close();
                if (fromTouch) {
                    this._consumeTouchInput();
                } else {
                    this._consumeOkInput();
                }
                if (node) {
                    this.callHandler(node._symbol);
                }
            }
            return;
        }

        if (typeof TouchInput !== 'undefined' && TouchInput && TouchInput.wheelY) {
            this._cycleSelection(TouchInput.wheelY > 0 ? 1 : -1);
        } else if (Input.isTriggered('pageup') || Input.isTriggered('pagedown')) {
            this._cycleSelection(Input.isTriggered('pageup') ? -1 : 1);
        }

        if (Input.isRepeated('up')) {
            if (this._selectedIndex !== 0) {
                this._selectedIndex = 0;
                this._resetHoverTooltip();
                SoundManager.playCursor();
            }
        } else if (Input.isRepeated('left')) {
            if (this._selectedIndex !== 1) {
                this._selectedIndex = 1;
                this._resetHoverTooltip();
                SoundManager.playCursor();
            }
        } else if (Input.isRepeated('right')) {
            if (this._selectedIndex !== 2) {
                this._selectedIndex = 2;
                this._resetHoverTooltip();
                SoundManager.playCursor();
            }
        } else if (Input.isRepeated('down')) {
            if (this._selectedIndex !== 3) {
                this._selectedIndex = 3;
                this._resetHoverTooltip();
                SoundManager.playCursor();
            }
        }

        this._updateHoverAndTouch();
        if (this._confirming) {
            return;
        }

        if (Input.isTriggered('ok') || isExtraKeyPressed(EXTRA_OK_CODES)) {
            this._activateFocus(false);
        }

        for (var i = 0; i < this._nodes.length; i++) {
            this._nodes[i].setSelected(i === this._selectedIndex);
            this._nodes[i].updateVisual(this._pulseFrame);
        }
        if (this._snakeCursor) {
            this._snakeCursor.updateCursor(this._getFocusBounds(), this._currentModeTint, this._openProgress <= PAGE_TRANS_SPEED);
        }
        this._updateCompassPointer();
        this._updateHoverTooltip();
    };

    Window_BattleCommand.prototype._confirmNode = function(fromTouch) {
        if (this._confirming) return;
        this._refreshNodeStates();
        var node = this._nodes[this._selectedIndex];
        if (!node || !node._enabled) {
            if (node && typeof node.triggerWiggle === 'function') {
                node.triggerWiggle();
            }
            SoundManager.playBuzzer();
            return;
        }
        SoundManager.playOk();
        this._confirming = true;
        this._confirmTimer = 0;
        this._confirmFromTouch = !!fromTouch;
        this._pointerRecoilTimer = CONFIRM_ANIM_FRAMES;
        node.triggerConfirmEffect(CONFIRM_ANIM_FRAMES);
    };

    // ================================================================
    // Scene_Battle UI Hooks – HUD, submenus, edge snake & 0.9 dim
    // ================================================================
    var _BUI_Scene_Battle_create = Scene_Battle.prototype.create;
    Scene_Battle.prototype.create = function() {
        _BUI_Scene_Battle_create.call(this);
        this.addChild(this._tpGaugeWindow      = new Window_TPGauge());
        this.addChild(this._announcementBanner = new Sprite_AnnouncementBanner());
        this.addChild(this._comboFloating      = new Sprite_ComboFloating());
        this.addChild(this._partyStatusWindow  = new Window_PartyStatus());
    };

    var _BUI_Scene_Battle_createBattlerSprites = Scene_Battle.prototype.createBattlerSprites;
    Scene_Battle.prototype.createBattlerSprites = function() {
        _BUI_Scene_Battle_createBattlerSprites.call(this);
        this._allyEdgeSnake = new Sprite_BattlerEdgeSnake();
        this._allyEdgeSnakeAttachedTo = null;
    };

    var _BUI_Scene_Battle_createCommandWindow = Scene_Battle.prototype.createCommandWindow;
    Scene_Battle.prototype.createCommandWindow = function() {
        _BUI_Scene_Battle_createCommandWindow.call(this);
        if (this._commandWindow) {
            this._commandWindow.setHandler('magic',   this.onCommandSubmenu.bind(this, 'magic'));
            this._commandWindow.setHandler('special', this.onCommandSubmenu.bind(this, 'special'));
            this._commandWindow.setHandler('items',   this.onCommandSubmenu.bind(this, 'items'));
        }
    };

    var _BUI_Scene_Battle_terminate = Scene_Battle.prototype.terminate;
    Scene_Battle.prototype.terminate = function() {
        if (this._commandWindow && typeof this._commandWindow.detachListeners === 'function') {
            this._commandWindow.detachListeners();
        }
        if (typeof _BUI_Scene_Battle_terminate === 'function') {
            _BUI_Scene_Battle_terminate.call(this);
        }
    };

    Scene_Battle.prototype.onCommandSubmenu = function(type) {
        var actor = this._currentBattler;
        if (type === 'items' && actor && actor.hasUsedItemThisTurn && actor.hasUsedItemThisTurn()) {
            SoundManager.playBuzzer();
            if (typeof this.openCommandMenu === 'function') {
                this.openCommandMenu();
            } else if (this._commandWindow) {
                this._commandWindow.open();
                this._commandWindow.activate();
            }
            return;
        }
        if (this._commandWindow) {
            this._commandWindow.deactivate();
            this._commandWindow.close();
        }
        if (type === 'magic' && typeof this.openMagicSubmenu === 'function') {
            this.openMagicSubmenu();
        } else if (type === 'special' && typeof this.openSpecialSubmenu === 'function') {
            this.openSpecialSubmenu();
        } else if (type === 'items' && typeof this.openItemSubmenu === 'function') {
            this.openItemSubmenu();
        } else if (typeof this._openActionSubmenu === 'function') {
            this._openActionSubmenu(type === 'items' ? 'item' : type);
        }
    };

    Scene_Battle.prototype.onSubMenuClose = function() {
        if (this._subMenuWindow && typeof this._subMenuWindow.close === 'function') {
            this._subMenuWindow.close();
        }
        if (typeof this.openCommandMenu === 'function') {
            this.openCommandMenu();
        } else if (this._commandWindow) {
            this._commandWindow.open();
            this._commandWindow.activate();
        }
    };

    Scene_Battle.prototype._ensureBattlerDimState = function(sprite) {
        if (!sprite) return null;
        if (!sprite._allyDimState) {
            sprite._allyDimState = {
                wasDimmed: false,
                satCache: { lastSat: null },
                satFilter: createDesaturateFilter(sprite)
            };
        }
        return sprite._allyDimState;
    };

    Scene_Battle.prototype._isAllySelectionActive = function() {
        if (this._phase === 'command' || this._phase === 'target_select') {
            return true;
        }
        return this._phase === 'turn_queue' &&
            !!(this._activeStep && this._activeStep.kind === 'action_select_target');
    };

    Scene_Battle.prototype._updateAllyTurnHighlightAndDimming = function() {
        var actor = this._currentBattler;
        var isAllyTurn = !!(actor && actor.isActor && actor.isActor() && actor.isAlive());
        var inSelectionPhase = this._isAllySelectionActive();
        var activeHighlightAlly = (isAllyTurn && inSelectionPhase) ? actor : null;

        if (this._partyStatusWindow && this._partyStatusWindow.setHighlightedActor) {
            this._partyStatusWindow.setHighlightedActor(activeHighlightAlly);
        }

        var members = $gameParty.battleMembers ? $gameParty.battleMembers() : [];
        for (var i = 0; i < members.length; i++) {
            var member = members[i];
            var sp = (member && this._spriteFor) ? this._spriteFor(member) : null;
            if (!sp || sp._deathStarted) continue;

            var dimState = this._ensureBattlerDimState(sp);
            var shouldDim = !!(activeHighlightAlly && member !== activeHighlightAlly && member.isAlive());

            applyFilterSaturation(dimState.satFilter, dimState.satCache, shouldDim ? ALLY_DIM_DESAT : 0);

            if (shouldDim) {
                sp.tint = ALLY_DIM_TINT;
                if (!dimState.wasDimmed && sp._scanlinePhase !== 'hidden' && sp.opacity > 0) {
                    sp.opacity = Math.max(0, Math.min(255, Math.round(sp.opacity * ALLY_DIM_FACTOR)));
                }
                dimState.wasDimmed = true;
            } else {
                if (sp.tint === ALLY_DIM_TINT) {
                    sp.tint = 0xFFFFFF;
                }
                if (dimState.wasDimmed && sp._scanlinePhase !== 'hidden' && sp.opacity > 0 && ALLY_DIM_FACTOR > 0) {
                    sp.opacity = Math.max(0, Math.min(255, Math.round(sp.opacity / ALLY_DIM_FACTOR)));
                }
                dimState.wasDimmed = false;
            }
        }

        this._updateActiveAllyEdgeSnake(activeHighlightAlly);
    };

    Scene_Battle.prototype._updateActiveAllyEdgeSnake = function(activeHighlightAlly) {
        if (!this._allyEdgeSnake) return;

        var targetSprite = (activeHighlightAlly && this._spriteFor) ? this._spriteFor(activeHighlightAlly) : null;
        if (!activeHighlightAlly || !targetSprite) {
            this._allyEdgeSnake.visible = false;
            this._allyEdgeSnake.resetTrail();
            if (this._allyEdgeSnake.parent) {
                this._allyEdgeSnake.parent.removeChild(this._allyEdgeSnake);
            }
            this._allyEdgeSnakeAttachedTo = null;
            return;
        }

        if (this._allyEdgeSnakeAttachedTo !== targetSprite || this._allyEdgeSnake.parent !== targetSprite) {
            if (this._allyEdgeSnake.parent) {
                this._allyEdgeSnake.parent.removeChild(this._allyEdgeSnake);
            }
            targetSprite.addChild(this._allyEdgeSnake);
            this._allyEdgeSnakeAttachedTo = targetSprite;
            this._allyEdgeSnake.resetTrail();
        }

        this._allyEdgeSnake.updateSnake(targetSprite, true);
    };

    var _BUI_Scene_Battle_update = Scene_Battle.prototype.update;
    Scene_Battle.prototype.update = function() {
        _BUI_Scene_Battle_update.call(this);
        this._updateAllyTurnHighlightAndDimming();
    };

    window.Window_TPGauge           = Window_TPGauge;
    window.Sprite_AnnouncementBanner  = Sprite_AnnouncementBanner;
    window.Sprite_ComboFloating     = Sprite_ComboFloating;
    window.Sprite_AllyBar           = Sprite_AllyBar;
    window.Sprite_AllyPortrait      = Sprite_AllyPortrait;
    window.Window_PartyStatus       = Window_PartyStatus;
    window.Sprite_DiamondActionNode = Sprite_DiamondActionNode;
    window.Window_BattleCommand     = Window_BattleCommand;
    window.Sprite_BattlerEdgeSnake  = Sprite_BattlerEdgeSnake;
    window.Sprite_DiamondSnakeCursor = Sprite_DiamondSnakeCursor;
})();