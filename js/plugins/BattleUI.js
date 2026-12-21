/*:
 * @plugindesc v1.9 Battle UI: TP gauge, integrated actor plates, boss HP gauge, announcement banner, combo counter, diamond action menu, hover tooltips, and ally highlight/dimming.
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
 * Home to HUD elements, diamond command UI,
 * active-ally edge-glow snake, and dim/desaturation on unselected allies.
 * The announcement banner shows "choose target" for the full duration of
 * party target selection. Pairs with BattleSubMenu.js and requires
 * BattleEngine.js.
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
    var ANN_CHOOSE_TARGET_TEXT = 'choose target';

    var COMBO_FLOAT_X         = SCREEN_W - 30;
    var COMBO_FLOAT_Y         = 72;
    var COMBO_GLYPH_W         = 24;
    var COMBO_GLYPH_H         = 32;
    var COMBO_GLYPH_ORDER     = '0123456789!+';
    var COMBO_GLYPH_SPACING   = -2;
    var COMBO_FLOAT_SCALE     = 1.25;
    var COMBO_POP_FRAMES      = 12;
    var COMBO_FLOAT_BOB_AMP   = 3;
    var COMBO_FLOAT_BOB_SPEED = 0.08;
    var COMBO_FADE_FRAMES     = 12;

    // Bottom HUD layout
    var PARTY_X = 12;
    var PARTY_W = 268;
    var PARTY_H = 230;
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
    var BAR_HP_W        = 152;
    var BAR_HP_H        = 14;
    var BAR_MP_W        = 152;
    var BAR_MP_H        = 12;
    var BAR_ACT_W       = 152;
    var BAR_ACT_H       = 8;
    var BAR_HP_OFFSET_Y = 14;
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
    var POINTER_NUDGE_FRAMES   = 6;
    var POINTER_CONFIRM_RECOIL = 4;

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

    var BTN_VIBRATE_FRAMES    = 6;
    var BTN_VIBRATE_AMP_X     = 2.2;
    var BTN_VIBRATE_AMP_Y     = 1.4;
    var WIGGLE_DURATION       = 12;
    var WIGGLE_AMPLITUDE_X    = 6;
    var WIGGLE_FREQ           = 1.25;
    var CONFIRM_BOUNCE_FRAMES = 12;

    var CONFIRM_ANIM_FRAMES = 6;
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

    // Turn-owner edge-glow snake (two opposite snakes). Target snakes
    // override these colors in BattleTarget: red enemies, green allies.
    var EDGE_SNAKE_LENGTH    = 24;
    var EDGE_SNAKE_SPEED     = 2.0;
    var EDGE_SNAKE_THICKNESS = 2;
    var EDGE_SNAKE_PAD       = 3;
    var EDGE_SNAKE_HEAD_RGB  = [255, 242, 92]; // vivid yellow: taking turn
    var EDGE_SNAKE_TAIL_RGB  = [255, 190, 0];
    var EDGE_SNAKE_MIN_ALPHA = 0.12;
    var EDGE_SNAKE_MAX_ALPHA = 1.0;

    // Dimmed / desaturated state for unselected allies during an ally's turn
    var ALLY_DIM_FACTOR     = 0.9;
    var ALLY_DIM_OPACITY    = Math.round(255 * ALLY_DIM_FACTOR);
    var ALLY_DIM_DESAT      = 0.35;
    var ALLY_DIM_TINT       = 0xDCE2EC;
    var ALLY_DIM_LERP_SPEED = 0.25;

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
    // Battle HUD shared helpers
    // ================================================================
    function hudQueueRank(battler) {
        if (window.BattleEngine && BattleEngine.queueRank) {
            return BattleEngine.queueRank(battler);
        }
        if (!battler || !battler.isAlive || !battler.isAlive()) return 0;
        var all = [];
        if (typeof $gameParty !== 'undefined' && $gameParty.battleMembers) {
            all = all.concat($gameParty.battleMembers());
        }
        if (typeof $gameTroop !== 'undefined' && $gameTroop.members) {
            all = all.concat($gameTroop.members());
        }
        all = all.filter(function(b) {
            return b && b.isAlive && b.isAlive() && (!b.hasFled || !b.hasFled());
        }).sort(function(a, b) { return (b._charge || 0) - (a._charge || 0); });
        var idx = all.indexOf(battler);
        return idx >= 0 && idx < 3 && (battler._charge || 0) >= 0.5 ? idx + 1 : 0;
    }

    function isBossEnemy(enemy) {
        if (!enemy || !enemy.isEnemy || !enemy.isEnemy()) return false;
        var data = (typeof $dataEnemies !== 'undefined' && enemy._enemyId)
            ? $dataEnemies[enemy._enemyId] : null;
        var note = data && data.note ? String(data.note) : '';
        return /\$boss\b/i.test(note);
    }

    function findBossEnemy() {
        if (typeof $gameTroop === 'undefined' || !$gameTroop.members) return null;
        var members = $gameTroop.members().filter(function(e) {
            return e && e.isAlive && e.isAlive() && isBossEnemy(e);
        });
        members.sort(function(a, b) { return (b.mhp || 0) - (a.mhp || 0); });
        return members[0] || null;
    }
    window.BattleHUDQueueRank = hudQueueRank;
    window.BattleHUDIsBoss = isBossEnemy;
    window.BattleHUDFindBoss = findBossEnemy;

    function makeHudTextBitmap(w, h, text, fontSize, color, align) {
        var bmp = new Bitmap(Math.max(1, w), Math.max(1, h));
        bmp.fontSize = fontSize || 12;
        bmp.textColor = color || '#ffffff';
        bmp.outlineColor = 'rgba(0,0,0,0.92)';
        bmp.outlineWidth = 3;
        bmp.drawText(String(text || ''), 0, 0, w, h, align || 'left');
        bmp._setDirty();
        return bmp;
    }

    function drawHudPolygon(ctx, x, y, w, h, skew) {
        ctx.beginPath();
        ctx.moveTo(x + skew, y);
        ctx.lineTo(x + w - 1, y);
        ctx.lineTo(x + w - 1 - skew, y + h - 1);
        ctx.lineTo(x, y + h - 1);
        ctx.closePath();
    }

    var ACTION_SPEED_PALETTES = {
        normal: ['#fff3a1', '#eed84c', '#8a7414'],
        haste: ['#ffd09a', '#ff8a2a', '#8a3d08'],
        slow: ['#e2c6ff', '#a45cff', '#4b2382']
    };
    function actionSpeedState(battler) {
        if (!battler || !battler.hasSvStatus) return 'normal';
        var modifier = 1;
        if (battler.hasSvStatus('haste')) modifier *= 1.3;
        if (battler.hasSvStatus('slow')) modifier *= 0.8;
        return modifier > 1.001 ? 'haste' : modifier < 0.999 ? 'slow' : 'normal';
    }
    window.BattleHUDActionSpeedState = actionSpeedState;
    window.BattleHUDActionSpeedPalettes = ACTION_SPEED_PALETTES;

    var _hudGaugeBitmapCache = {};
    function hudGaugeBitmap(kind, filled, speedState) {
        var size = getBarSize(kind);
        var key = kind + '|' + size.w + 'x' + size.h + '|' + (filled ? 'full' : 'empty') + '|' + (speedState || 'normal');
        if (_hudGaugeBitmapCache[key]) return _hudGaugeBitmapCache[key];
        var bmp = new Bitmap(size.w, size.h);
        var ctx = bmp._context;
        var colors = {
            hp: ['#ff6b72', '#f23a42', '#621618'],
            mp: ['#8cecff', '#37cbe7', '#18515c'],
            action: ACTION_SPEED_PALETTES[speedState] || ACTION_SPEED_PALETTES.normal
        }[kind] || ['#ffffff', '#cccccc', '#555555'];
        ctx.save();
        drawHudPolygon(ctx, 0, 0, size.w, size.h, 4);
        ctx.fillStyle = filled ? colors[1] : '#100e0e';
        ctx.fill();
        ctx.clip();
        if (filled) {
            ctx.fillStyle = colors[0];
            ctx.fillRect(0, 0, size.w, Math.max(2, Math.floor(size.h * 0.34)));
            ctx.fillStyle = colors[2];
            ctx.fillRect(0, size.h - Math.max(2, Math.floor(size.h * 0.28)), size.w, size.h);
        } else {
            ctx.fillStyle = 'rgba(73,61,52,0.55)';
            ctx.fillRect(0, size.h - 2, size.w, 2);
        }
        ctx.restore();
        ctx.save();
        drawHudPolygon(ctx, 0.5, 0.5, size.w - 1, size.h - 1, 4);
        ctx.strokeStyle = '#493d34';
        ctx.lineWidth = 2;
        ctx.stroke();
        drawHudPolygon(ctx, 1.5, 1.5, size.w - 3, size.h - 3, 3);
        ctx.strokeStyle = 'rgba(0,0,0,0.9)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
        bmp._setDirty();
        _hudGaugeBitmapCache[key] = bmp;
        return bmp;
    }

    // Action fill + arrowhead drawn as ONE path in one bitmap pass:
    // rectangle ending in a triangular point, banded fill clipped to
    // the path, outline stroked around the whole silhouette. No
    // separate tip sprite, so no junction seam can appear. At full
    // charge the point is replaced by the slanted end edge.
    // Returns the tip point x, or -1 when full/empty.
    function drawHudActionFill(bmp, fillW, palette, isFull) {
        var w = bmp.width;
        var h = bmp.height;
        var ctx = bmp._context;
        bmp.clear();
        if (fillW <= 0) {
            bmp._setDirty();
            return -1;
        }
        var tipX = -1;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(4, 0.5);
        if (isFull) {
            ctx.lineTo(Math.min(w - 1.5, fillW + 3.5), 0.5);
            ctx.lineTo(Math.max(0.5, fillW - 0.5), h - 0.5);
        } else {
            tipX = Math.min(w - 1.5, fillW + 6);
            var baseX = tipX - 6;
            ctx.lineTo(baseX, 0.5);
            ctx.lineTo(tipX, h / 2);
            ctx.lineTo(baseX, h - 0.5);
        }
        ctx.lineTo(0.5, h - 0.5);
        ctx.closePath();
        ctx.save();
        ctx.clip();
        ctx.fillStyle = palette[1];
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = palette[0];
        ctx.fillRect(0, 0, w, Math.max(2, Math.floor(h * 0.34)));
        ctx.fillStyle = palette[2];
        ctx.fillRect(0, h - Math.max(2, Math.floor(h * 0.28)), w, h);
        ctx.restore();
        ctx.strokeStyle = '#493d34';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(0,0,0,0.9)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
        bmp._setDirty();
        return tipX;
    }

    function hudGaugeCapBitmap(kind) {
        var size = getBarSize(kind);
        var key = 'cap|' + kind + '|' + size.h;
        if (_hudGaugeBitmapCache[key]) return _hudGaugeBitmapCache[key];
        var bmp = new Bitmap(9, size.h);
        var ctx = bmp._context;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(4, 0);
        ctx.lineTo(8, 0);
        ctx.lineTo(4, size.h - 1);
        ctx.lineTo(0, size.h - 1);
        ctx.closePath();
        ctx.fillStyle = '#100e0e';
        ctx.fill();
        ctx.strokeStyle = '#6b5847';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
        bmp._setDirty();
        _hudGaugeBitmapCache[key] = bmp;
        return bmp;
    }

    function hudTickBitmap(kind) {
        var size = getBarSize(kind);
        var key = 'ticks|' + kind + '|' + size.w + 'x' + size.h;
        if (_hudGaugeBitmapCache[key]) return _hudGaugeBitmapCache[key];
        var bmp = new Bitmap(size.w, size.h);
        var ctx = bmp._context;
        var ratios = kind === 'action' ? [0.5, 0.75, 0.9] : [];
        ctx.save();
        ctx.fillStyle = 'rgba(0,0,0,0.72)';
        ratios.forEach(function(r) {
            var x = Math.round(size.w * r);
            ctx.fillRect(x, 1, 1, size.h - 2);
            ctx.fillStyle = 'rgba(255,255,255,0.35)';
            ctx.fillRect(x + 1, 1, 1, size.h - 2);
            ctx.fillStyle = 'rgba(0,0,0,0.72)';
        });
        ctx.restore();
        bmp._setDirty();
        _hudGaugeBitmapCache[key] = bmp;
        return bmp;
    }

    function hudSolidBitmap(color) {
        var key = 'solid|' + color;
        if (_hudGaugeBitmapCache[key]) return _hudGaugeBitmapCache[key];
        var bmp = new Bitmap(1, 1);
        bmp.fillRect(0, 0, 1, 1, color);
        bmp._setDirty();
        _hudGaugeBitmapCache[key] = bmp;
        return bmp;
    }

    function hudDiamondBitmap(size, color, filled) {
        var key = 'diamond|' + size + '|' + color + '|' + filled;
        if (_hudGaugeBitmapCache[key]) return _hudGaugeBitmapCache[key];
        var bmp = new Bitmap(size, size);
        var ctx = bmp._context;
        var c = size / 2;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(c, 0.5);
        ctx.lineTo(size - 0.5, c);
        ctx.lineTo(c, size - 0.5);
        ctx.lineTo(0.5, c);
        ctx.closePath();
        if (filled) {
            ctx.fillStyle = color;
            ctx.fill();
        }
        ctx.strokeStyle = '#100e0e';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
        bmp._setDirty();
        _hudGaugeBitmapCache[key] = bmp;
        return bmp;
    }

    // ================================================================
    // Sprite_BattlerEdgeSnake – two snakes chasing around the outer
    // outline of the visible sprite area. Yellow marks the battler
    // taking the turn; BattleTarget overrides target colors. Path =
    // marching-squares contour of the current
    // frame alpha, cached per bitmap+frame; band drawn outward from the
    // boundary edge, flush against sprite pixels (no overlap, no gap).
    // ================================================================
    function Sprite_BattlerEdgeSnake() { this.initialize.apply(this, arguments); }
    Sprite_BattlerEdgeSnake.prototype = Object.create(Sprite.prototype);
    Sprite_BattlerEdgeSnake.prototype.constructor = Sprite_BattlerEdgeSnake;

    Sprite_BattlerEdgeSnake.prototype.initialize = function() {
        Sprite.prototype.initialize.call(this);
        this._headFrac = 0;
        this._boxW = 0;
        this._boxH = 0;
        this._contourCache = {};
        this.visible = false;
        this.opacity = 255;
    };

    Sprite_BattlerEdgeSnake.prototype.resetTrail = function() {
        this._headFrac = 0;
    };

    Sprite_BattlerEdgeSnake.prototype.setSnakeColors = function(headRgb, tailRgb) {
        this._headRgb = headRgb;
        this._tailRgb = tailRgb;
    };

    Sprite_BattlerEdgeSnake.prototype.setSnakeSize = function(thickness, length) {
        this._snakeThickness = thickness || EDGE_SNAKE_THICKNESS;
        this._snakeLength = length || EDGE_SNAKE_LENGTH;
    };

    Sprite_BattlerEdgeSnake.prototype._isSubmenuOpen = function() {
        var scene = SceneManager && SceneManager._scene;
        var sub = scene && scene._subMenuWindow;
        return !!(sub && sub.visible && (!sub.isOpen || sub.isOpen()));
    };

    Sprite_BattlerEdgeSnake.prototype._frameRect = function(battlerSprite) {
        if (battlerSprite && battlerSprite._frame &&
            battlerSprite._frame.width > 0 && battlerSprite._frame.height > 0) {
            var f = battlerSprite._frame;
            return { x: f.x, y: f.y, width: f.width, height: f.height };
        }
        if (battlerSprite && battlerSprite.bitmap && battlerSprite.bitmap.isReady() &&
            battlerSprite.bitmap.width > 0 && battlerSprite.bitmap.height > 0) {
            return { x: 0, y: 0, width: battlerSprite.bitmap.width, height: battlerSprite.bitmap.height };
        }
        return { x: 0, y: 0, width: 48, height: 48 };
    };

    Sprite_BattlerEdgeSnake.prototype._ensureBoxSize = function(frame) {
        var thick = Math.max(1, Math.round(this._snakeThickness || EDGE_SNAKE_THICKNESS));
        var pad = thick + 1;
        var w = Math.ceil(frame.width) + pad * 2;
        var h = Math.ceil(frame.height) + pad * 2;
        this.x = -Math.ceil(frame.width * 0.5) - pad;
        this.y = -Math.ceil(frame.height) - pad;
        this._pad = pad;
        if (!this.bitmap || this._boxW !== w || this._boxH !== h) {
            this._boxW = w;
            this._boxH = h;
            this.bitmap = new Bitmap(w, h);
        }
    };

    // Marching squares over frame alpha. Returns resampled 1px-spaced
    // points {x, y, nx, ny} on the outer boundary, normal pointing
    // outward, coordinates in frame space. Null on failure.
    Sprite_BattlerEdgeSnake.prototype._traceContour = function(battlerSprite, frame) {
        var bmp = battlerSprite && battlerSprite.bitmap;
        if (!bmp || !bmp.isReady() || !bmp._context) return null;
        var fw = Math.floor(frame.width), fh = Math.floor(frame.height);
        if (fw < 2 || fh < 2) return null;
        var data;
        try {
            data = bmp._context.getImageData(Math.floor(frame.x), Math.floor(frame.y), fw, fh).data;
        } catch (e) { return null; }
        var W = fw + 2, H = fh + 2; // transparent padding border
        var mask = new Array(W * H);
        var i, x, y;
        for (i = 0; i < W * H; i++) mask[i] = 0;
        for (y = 0; y < fh; y++) {
            for (x = 0; x < fw; x++) {
                if (data[(y * fw + x) * 4 + 3] > 16) mask[(y + 1) * W + (x + 1)] = 1;
            }
        }
        // Segment table: cell corners TL=1 TR=2 BR=4 BL=8.
        // Edges: 0 top, 1 right, 2 bottom, 3 left. Pairs per case.
        var table = {
            1: [[3,0]], 2: [[0,1]], 3: [[3,1]], 4: [[1,2]],
            5: [[3,0],[1,2]], 6: [[0,2]], 7: [[3,2]], 8: [[2,3]],
            9: [[0,2]], 10: [[0,1],[2,3]], 11: [[1,2]], 12: [[1,3]],
            13: [[0,1]], 14: [[3,0]]
        };
        function edgePoint(cx, cy, edge) {
            // Cell spans pixel centers (cx,cy)..(cx+1,cy+1) in padded
            // coords; convert to frame coords (subtract padding 1,
            // pixel center offset 0.5).
            if (edge === 0) return [cx + 0.5 - 0.5, cy - 0.5];
            if (edge === 1) return [cx + 1 - 0.5, cy + 0.5 - 0.5];
            if (edge === 2) return [cx + 0.5 - 0.5, cy + 1 - 0.5];
            return [cx - 0.5, cy + 0.5 - 0.5];
        }
        var segs = [];
        for (y = 0; y < H - 1; y++) {
            for (x = 0; x < W - 1; x++) {
                var idx = mask[y * W + x] | (mask[y * W + x + 1] << 1) |
                          (mask[(y + 1) * W + x + 1] << 2) | (mask[(y + 1) * W + x] << 3);
                var pairs = table[idx];
                if (!pairs) continue;
                for (i = 0; i < pairs.length; i++) {
                    segs.push([edgePoint(x, y, pairs[i][0]), edgePoint(x, y, pairs[i][1])]);
                }
            }
        }
        if (segs.length < 8) return null;
        // Chain segments by shared endpoints; keep longest loop (outer).
        function key(pt) { return Math.round(pt[0] * 2) + ',' + Math.round(pt[1] * 2); }
        var byEnd = {};
        for (i = 0; i < segs.length; i++) {
            var k0 = key(segs[i][0]), k1 = key(segs[i][1]);
            (byEnd[k0] = byEnd[k0] || []).push(i);
            (byEnd[k1] = byEnd[k1] || []).push(i);
        }
        var used = new Array(segs.length);
        var bestLoop = null;
        for (i = 0; i < segs.length; i++) {
            if (used[i]) continue;
            var loop = [segs[i][0], segs[i][1]];
            used[i] = 1;
            var guard = segs.length + 2;
            while (guard-- > 0) {
                var tail = loop[loop.length - 1];
                var cands = byEnd[key(tail)] || [];
                var next = -1;
                for (var c = 0; c < cands.length; c++) {
                    if (!used[cands[c]]) { next = cands[c]; break; }
                }
                if (next < 0) break;
                used[next] = 1;
                var s = segs[next];
                loop.push(key(s[0]) === key(tail) ? s[1] : s[0]);
            }
            if (!bestLoop || loop.length > bestLoop.length) bestLoop = loop;
        }
        if (!bestLoop || bestLoop.length < 8) return null;
        // Signed area decides winding; want interior on right of travel
        // (y-down), outward normal = left of direction... verified:
        // clockwise in y-down has positive shoelace sum; outward is
        // (dy, -dx) normalized for clockwise travel.
        var area = 0;
        for (i = 0; i < bestLoop.length - 1; i++) {
            area += bestLoop[i][0] * bestLoop[i + 1][1] - bestLoop[i + 1][0] * bestLoop[i][1];
        }
        if (area < 0) bestLoop.reverse();
        // Resample at 1px spacing with outward normals.
        var pts = [];
        var carry = 0;
        for (i = 0; i < bestLoop.length - 1; i++) {
            var ax = bestLoop[i][0], ay = bestLoop[i][1];
            var bx = bestLoop[i + 1][0], by = bestLoop[i + 1][1];
            var dx = bx - ax, dy = by - ay;
            var segLen = Math.sqrt(dx * dx + dy * dy);
            if (segLen < 0.001) continue;
            var nx = dy / segLen, ny = -dx / segLen;
            var d = carry;
            while (d < segLen) {
                var t = d / segLen;
                pts.push({ x: ax + dx * t, y: ay + dy * t, nx: nx, ny: ny });
                d += 1;
            }
            carry = d - segLen;
        }
        return pts.length >= 8 ? pts : null;
    };

    Sprite_BattlerEdgeSnake.prototype._getContour = function(battlerSprite, frame) {
        var bmp = battlerSprite && battlerSprite.bitmap;
        var url = bmp ? (bmp._url || bmp.url || '') : '';
        var cacheKey = url + '|' + frame.x + ',' + frame.y + ',' + frame.width + ',' + frame.height;
        if (this._contourCache.hasOwnProperty(cacheKey)) return this._contourCache[cacheKey];
        var pts = this._traceContour(battlerSprite, frame);
        if (!pts) {
            // Fallback: rectangle path around frame.
            pts = [];
            var fw = frame.width, fh = frame.height, x, y;
            for (x = 0; x < fw; x++) pts.push({ x: x, y: 0, nx: 0, ny: -1 });
            for (y = 0; y < fh; y++) pts.push({ x: fw, y: y, nx: 1, ny: 0 });
            for (x = fw; x > 0; x--) pts.push({ x: x, y: fh, nx: 0, ny: 1 });
            for (y = fh; y > 0; y--) pts.push({ x: 0, y: y, nx: -1, ny: 0 });
        }
        this._contourCache[cacheKey] = pts;
        return pts;
    };

    Sprite_BattlerEdgeSnake.prototype._drawSingleSnake = function(ctx, pts, headIndex, thick) {
        var perim = pts.length;
        var len = Math.max(1, Math.min(this._snakeLength || EDGE_SNAKE_LENGTH, Math.floor(perim * 0.45)));
        var pad = this._pad || 0;
        for (var s = 0; s < len; s++) {
            var frac = len > 1 ? (s / (len - 1)) : 0;
            var alpha = EDGE_SNAKE_MAX_ALPHA + (EDGE_SNAKE_MIN_ALPHA - EDGE_SNAKE_MAX_ALPHA) * frac;
            var headRgb = this._headRgb || EDGE_SNAKE_HEAD_RGB;
            var tailRgb = this._tailRgb || EDGE_SNAKE_TAIL_RGB;
            var r = Math.round(headRgb[0] + (tailRgb[0] - headRgb[0]) * frac);
            var g = Math.round(headRgb[1] + (tailRgb[1] - headRgb[1]) * frac);
            var b = Math.round(headRgb[2] + (tailRgb[2] - headRgb[2]) * frac);
            var idx = ((headIndex - s) % perim + perim) % perim;
            var pt = pts[idx];
            // Band flush outward from boundary: center offset by
            // normal * thick/2, rect spans [0, thick] outward.
            var cx = pt.x + pad + pt.nx * thick * 0.5;
            var cy = pt.y + pad + pt.ny * thick * 0.5;
            ctx.fillStyle = 'rgba(' + r + ',' + g + ',' + b + ',' + alpha.toFixed(3) + ')';
            ctx.fillRect(Math.round(cx - thick * 0.5), Math.round(cy - thick * 0.5), thick, thick);
        }
    };

    Sprite_BattlerEdgeSnake.prototype.updateSnake = function(battlerSprite, active, showDuringSubmenu) {
        if ((!showDuringSubmenu && this._isSubmenuOpen()) || !active || !battlerSprite || !battlerSprite.visible || battlerSprite.opacity <= 0) {
            this.visible = false;
            return;
        }
        var frame = this._frameRect(battlerSprite);
        this._ensureBoxSize(frame);
        if (!this.bitmap) {
            this.visible = false;
            return;
        }
        var pts = this._getContour(battlerSprite, frame);
        var perim = pts.length;
        var thick = Math.max(1, Math.round(this._snakeThickness || EDGE_SNAKE_THICKNESS));
        this._headFrac = (this._headFrac + EDGE_SNAKE_SPEED / perim) % 1;
        var headIndex = Math.floor(this._headFrac * perim);
        var bmp = this.bitmap;
        var ctx = bmp._context;
        bmp.clear();
        ctx.save();
        this._drawSingleSnake(ctx, pts, headIndex, thick);
        this._drawSingleSnake(ctx, pts, headIndex + Math.floor(perim * 0.5), thick);
        ctx.restore();
        bmp._setDirty();
        this.visible = true;
        this.opacity = 255;
    };

    // ================================================================
    // Window_TPGauge - fully rendered 880x11 gauge, wider than the
    // 816px boss HP bar and thinner than its height (15px), same
    // top-center position. Drawn in the shared gauge language
    // (skewed polygon, #100e0e track, banded fill, #493d34 outline)
    // with a premium gold palette, segment diamonds, specular line
    // and procedural shimmer marking TP as a special resource.
    // No tp_empty / tp_full / flowshader sprite dependency.
    // ================================================================
    var TP_BAR_W = 880;
    var TP_BAR_H = 11;
    var TP_TOP_MARGIN = 4;
    var TP_PALETTE = ['#fff6b8', '#f2b01e', '#7a4806'];
    var TP_SHIMMER_SPEED = 1.6;

    function Window_TPGauge() { this.initialize.apply(this, arguments); }
    Window_TPGauge.prototype = Object.create(Window_Base.prototype);
    Window_TPGauge.prototype.constructor = Window_TPGauge;

    Window_TPGauge.prototype.initialize = function() {
        var x = Math.floor((SCREEN_W - TP_BAR_W) / 2);
        Window_Base.prototype.initialize.call(this, x, TP_TOP_MARGIN, TP_BAR_W, TP_BAR_H);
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
        this._shimmerX = 0;
        this._pulseFrame = 0;
        this._currentRatio = 0;
        this._displayRatio = 0;
        this._trailRatio = 0;
        this._trailHoldTimer = 0;
        this._drawKey = '';

        this._gaugeSprite = new Sprite(new Bitmap(TP_BAR_W, TP_BAR_H));
        this._gaugeSprite.x = 0;
        this._gaugeSprite.y = 0;
        this.addChild(this._gaugeSprite);

        this.refresh();
        this._displayRatio = this._currentRatio;
        this._trailRatio = this._currentRatio;
        this._drawGauge(true);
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

        // Smooth fill + damage-style trail, matching the other gauges.
        var prevDisplay = this._displayRatio;
        var diff = this._currentRatio - this._displayRatio;
        if (Math.abs(diff) <= RATIO_EPSILON) this._displayRatio = this._currentRatio;
        else this._displayRatio += diff * BAR_LERP_SPEED;
        if (this._displayRatio < prevDisplay - RATIO_EPSILON) {
            this._trailHoldTimer = BAR_TRAIL_HOLD_FRAMES;
        } else if (this._displayRatio > this._trailRatio) {
            this._trailRatio = this._displayRatio;
            this._trailHoldTimer = 0;
        }
        if (this._trailHoldTimer > 0) this._trailHoldTimer--;
        else if (this._trailRatio > this._displayRatio) {
            var trailDiff = this._trailRatio - this._displayRatio;
            this._trailRatio = trailDiff <= RATIO_EPSILON
                ? this._displayRatio
                : this._trailRatio - trailDiff * BAR_TRAIL_LERP_SPEED;
        }

        this._shimmerX = (this._shimmerX + TP_SHIMMER_SPEED) % 72;
        this._pulseFrame++;

        var shakeX = 0;
        if (this._animFrame >= 0) {
            var t = this._animFrame / this._animDuration;
            shakeX = Math.sin(this._animFrame * 0.7) * 3 * (1 - t);
        }
        this.x = Math.floor((SCREEN_W - TP_BAR_W) / 2) + shakeX;
        this.y = TP_TOP_MARGIN;

        this._drawGauge(false);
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
        this._currentRatio = Math.max(0, Math.min(1, tp / 999));
    };

    // Slanted fill path ending at fillRight, echoing the gauge skew.
    Window_TPGauge.prototype._fillPath = function(ctx, fillRight) {
        ctx.beginPath();
        ctx.moveTo(4, 1);
        ctx.lineTo(fillRight, 1);
        ctx.lineTo(Math.max(0, fillRight - 4), TP_BAR_H - 1);
        ctx.lineTo(0, TP_BAR_H - 1);
        ctx.closePath();
    };

    Window_TPGauge.prototype._drawGauge = function(force) {
        if (!this._gaugeSprite || !this._gaugeSprite.bitmap) return;
        var fillW = Math.floor((TP_BAR_W - 5) * this._displayRatio);
        var trailW = Math.floor((TP_BAR_W - 5) * this._trailRatio);
        var segLevel = this._lastSegmentLevel;
        // Shimmer/pulse advance in 2-frame buckets; everything else
        // redraws only on change.
        var phaseBucket = Math.floor(this._pulseFrame / 2);
        var key = fillW + '|' + trailW + '|' + segLevel + '|' +
            (fillW > 0 ? phaseBucket : 0) + '|' + this._animFrame;
        if (!force && key === this._drawKey) return;
        this._drawKey = key;
        this._fillWidth = fillW;

        var bmp = this._gaugeSprite.bitmap;
        var ctx = bmp._context;
        bmp.clear();
        ctx.save();

        // Track, identical treatment to hudGaugeBitmap empty state.
        drawHudPolygon(ctx, 0, 0, TP_BAR_W, TP_BAR_H, 4);
        ctx.fillStyle = '#100e0e';
        ctx.fill();
        ctx.save();
        ctx.clip();
        ctx.fillStyle = 'rgba(73,61,52,0.55)';
        ctx.fillRect(0, TP_BAR_H - 2, TP_BAR_W, 2);
        ctx.fillStyle = 'rgba(255,246,184,0.10)';
        ctx.fillRect(0, 1, TP_BAR_W, 1);
        ctx.restore();

        // Trail (recent loss) under the fill.
        if (trailW > fillW) {
            this._fillPath(ctx, trailW + 4);
            ctx.save();
            ctx.clip();
            ctx.fillStyle = 'rgba(255,246,184,0.40)';
            ctx.fillRect(0, 0, TP_BAR_W, TP_BAR_H);
            ctx.fillStyle = 'rgba(122,72,6,0.45)';
            ctx.fillRect(0, TP_BAR_H - Math.max(2, Math.floor(TP_BAR_H * 0.28)), TP_BAR_W, TP_BAR_H);
            ctx.restore();
        }

        // Banded gold fill, same band proportions as HP/MP/action.
        if (fillW > 0) {
            this._fillPath(ctx, fillW + 4);
            ctx.save();
            ctx.clip();
            ctx.fillStyle = TP_PALETTE[1];
            ctx.fillRect(0, 0, TP_BAR_W, TP_BAR_H);
            ctx.fillStyle = TP_PALETTE[0];
            ctx.fillRect(0, 0, TP_BAR_W, Math.max(2, Math.floor(TP_BAR_H * 0.34)));
            ctx.fillStyle = TP_PALETTE[2];
            ctx.fillRect(0, TP_BAR_H - Math.max(2, Math.floor(TP_BAR_H * 0.28)), TP_BAR_W, TP_BAR_H);
            // Completed segments carry a slow rarity pulse.
            if (segLevel > 0) {
                var pulse = 0.10 + 0.08 * (Math.sin(this._pulseFrame * 0.09) + 1) * 0.5;
                ctx.fillStyle = 'rgba(255,252,230,' + pulse.toFixed(3) + ')';
                ctx.fillRect(0, 0, (TP_BAR_W / 3) * segLevel, TP_BAR_H);
            }
            // Procedural flow: diagonal shimmer bands replacing the
            // old flowshader pattern scroll.
            ctx.fillStyle = 'rgba(255,255,240,0.16)';
            for (var sx = -72 + this._shimmerX; sx < fillW + 4; sx += 72) {
                ctx.beginPath();
                ctx.moveTo(sx, TP_BAR_H);
                ctx.lineTo(sx + 10, 0);
                ctx.lineTo(sx + 26, 0);
                ctx.lineTo(sx + 16, TP_BAR_H);
                ctx.closePath();
                ctx.fill();
            }
            // Specular line, brighter than the other gauges.
            ctx.fillStyle = 'rgba(255,253,240,0.90)';
            ctx.fillRect(0, 2, fillW + 4, 1);
            ctx.restore();
        }

        // Segment dividers + diamond markers at the thirds; filled
        // gold once that segment is complete, dark with gold edge
        // before, so state reads without color alone.
        for (var seg = 1; seg <= 2; seg++) {
            var segX = Math.round((TP_BAR_W / 3) * seg);
            ctx.fillStyle = 'rgba(0,0,0,0.78)';
            ctx.fillRect(segX - 1, 1, 2, TP_BAR_H - 2);
            ctx.fillStyle = 'rgba(255,246,184,0.40)';
            ctx.fillRect(segX + 1, 1, 1, TP_BAR_H - 2);
            this._drawSegmentDiamond(ctx, segX, segLevel >= seg);
        }
        // End caps with terminal diamonds (left origin, right full).
        this._drawSegmentDiamond(ctx, 9, true);
        this._drawSegmentDiamond(ctx, TP_BAR_W - 9, segLevel >= 3);

        // Outline identical to the other gauges, plus a gold
        // pinstripe along the top edge for weight.
        drawHudPolygon(ctx, 0.5, 0.5, TP_BAR_W - 1, TP_BAR_H - 1, 4);
        ctx.strokeStyle = '#493d34';
        ctx.lineWidth = 2;
        ctx.stroke();
        drawHudPolygon(ctx, 1.5, 1.5, TP_BAR_W - 3, TP_BAR_H - 3, 3);
        ctx.strokeStyle = 'rgba(0,0,0,0.9)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(242,176,30,0.65)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(4.5, 1.5);
        ctx.lineTo(TP_BAR_W - 1.5, 1.5);
        ctx.stroke();

        // Segment-complete sparks, retained from the sprite version.
        if (this._animFrame >= 0) {
            var alpha = 1 - (this._animFrame / this._animDuration);
            var doneSeg = Math.max(1, Math.min(3, this._lastNewSegment)) - 1;
            var sparkX = (TP_BAR_W / 3) * (doneSeg + 0.5);
            for (var i = 0; i < this._sparks.length; i++) {
                var sp = this._sparks[i];
                var px = sparkX + sp.x + Math.sin(this._animFrame * 0.4 + sp.phase) * 6;
                var py = TP_BAR_H * 0.5 + sp.y * 0.25 + sp.vy * this._animFrame;
                ctx.fillStyle = 'rgba(255, 240, 150, ' + alpha + ')';
                ctx.beginPath();
                ctx.arc(px, py, sp.size, 0, Math.PI * 2);
                ctx.fill();
            }
        }

        ctx.restore();
        bmp._setDirty();
    };

    Window_TPGauge.prototype._drawSegmentDiamond = function(ctx, cx, filled) {
        var cy = TP_BAR_H / 2;
        var r = 4;
        ctx.beginPath();
        ctx.moveTo(cx, cy - r);
        ctx.lineTo(cx + r, cy);
        ctx.lineTo(cx, cy + r);
        ctx.lineTo(cx - r, cy);
        ctx.closePath();
        ctx.fillStyle = filled ? TP_PALETTE[0] : '#100e0e';
        ctx.fill();
        ctx.strokeStyle = filled ? '#100e0e' : TP_PALETTE[1];
        ctx.lineWidth = filled ? 2 : 1;
        ctx.stroke();
        if (filled) {
            ctx.beginPath();
            ctx.moveTo(cx, cy - 1.8);
            ctx.lineTo(cx + 1.8, cy);
            ctx.lineTo(cx, cy + 1.8);
            ctx.lineTo(cx - 1.8, cy);
            ctx.closePath();
            ctx.fillStyle = TP_PALETTE[1];
            ctx.fill();
        }
    };


    // ================================================================
    // Sprite_BossHpGauge — bosshp.png frame + bosshp_full.png fill,
    // top-center directly below the TP gauge
    // ================================================================
    var BOSS_HP_EMPTY_BMP = loadBattleSprite('bosshp');
    var BOSS_HP_FULL_BMP = loadBattleSprite('bosshp_full');

    function Sprite_BossHpGauge() { this.initialize.apply(this, arguments); }
    Sprite_BossHpGauge.prototype = Object.create(Sprite.prototype);
    Sprite_BossHpGauge.prototype.constructor = Sprite_BossHpGauge;

    Sprite_BossHpGauge.prototype.initialize = function() {
        Sprite.prototype.initialize.call(this);
        this.x = Math.floor((SCREEN_W - 816) / 2);
        this.y = TP_TOP_MARGIN + TP_BAR_H + 2;
        this.visible = false;
        this._boss = null;
        this._displayRatio = 1;
        this._trailRatio = 1;
        this._trailHoldTimer = 0;
        this._lastName = '';
        this._lastNumeric = '';
        this._entrance = 0;
        this._entranceFrame = 0;
        this._entranceSePlayed = false;

        this._fallbackSprite = new Sprite(new Bitmap(816, 15));
        this._fallbackSprite.visible = false;
        this.addChild(this._fallbackSprite);

        this._emptySprite = new Sprite(BOSS_HP_EMPTY_BMP);
        this.addChild(this._emptySprite);

        this._trailSprite = new Sprite(BOSS_HP_FULL_BMP);
        this._trailSprite.opacity = 130;
        this._trailSprite.visible = false;
        this.addChild(this._trailSprite);

        this._fullSprite = new Sprite(BOSS_HP_FULL_BMP);
        this.addChild(this._fullSprite);

        this._nameSprite = new Sprite(new Bitmap(220, 15));
        this._nameSprite.x = 298;
        this._nameSprite.y = 0;
        this.addChild(this._nameSprite);

        this._numericSprite = new Sprite(new Bitmap(130, 15));
        this._numericSprite.x = 676;
        this._numericSprite.y = 0;
        this._numericSprite.visible = false;
        this.addChild(this._numericSprite);

        // Dramatic-entrance overlay: center diamond flash, hairline,
        // fill-sweep leading edge. Cleared when the entrance ends.
        this._entranceFxSprite = new Sprite(new Bitmap(816, 15));
        this._entranceFxSprite.visible = false;
        this.addChild(this._entranceFxSprite);
    };

    Sprite_BossHpGauge.prototype._resetEntrance = function() {
        this._entrance = 0;
        this._entranceFrame = 0;
        this._entranceSePlayed = false;
        if (this._entranceFxSprite) {
            this._entranceFxSprite.visible = false;
            this._entranceFxSprite.bitmap.clear();
            this._entranceFxSprite.bitmap._setDirty();
        }
    };

    Sprite_BossHpGauge.prototype._refreshText = function(boss) {
        var name = boss && boss.name ? boss.name() : '';
        if (name !== this._lastName) {
            this._lastName = name;
            var bmp = this._nameSprite.bitmap;
            bmp.clear();
            bmp.fontSize = 12;
            bmp.textColor = '#ffffff';
            bmp.outlineColor = 'rgba(0,0,0,0.95)';
            bmp.outlineWidth = 3;
            bmp.drawText(name, 0, 0, 220, 15, 'center');
            bmp._setDirty();
        }
        var numeric = boss ? Math.max(0, boss.hp) + '/' + Math.max(0, boss.mhp) : '';
        if (numeric !== this._lastNumeric) {
            this._lastNumeric = numeric;
            var nbmp = this._numericSprite.bitmap;
            nbmp.clear();
            nbmp.fontSize = 11;
            nbmp.textColor = '#ffffff';
            nbmp.outlineColor = 'rgba(0,0,0,0.95)';
            nbmp.outlineWidth = 3;
            nbmp.drawText(numeric, 0, 0, 130, 15, 'right');
            nbmp._setDirty();
        }
    };

    Sprite_BossHpGauge.prototype.update = function() {
        Sprite.prototype.update.call(this);
        var boss = findBossEnemy();
        var hudAlpha = updateHudRevealAlpha();
        window._battleHudBossActive = !!boss;
        if (!boss) {
            this.visible = false;
            this._boss = null;
            this._resetEntrance();
            return;
        }
        if (this._boss !== boss) {
            this._boss = boss;
            this._displayRatio = boss.mhp > 0 ? boss.hp / boss.mhp : 0;
            this._trailRatio = this._displayRatio;
            this._lastName = '';
            this._lastNumeric = '';
            this._resetEntrance();
        }
        // Entrance waits until the battle has settled: HUD reveal
        // complete and start/transition phase finished. Starting the
        // expansion at scene creation burned it behind the transition.
        var scene0 = (typeof SceneManager !== 'undefined') ? SceneManager._scene : null;
        var transitionActive = !!(window.BattleTransition &&
            BattleTransition.isActive && BattleTransition.isActive());
        var settled = hudAlpha >= 255 && !transitionActive &&
            (!scene0 || !scene0._phase || scene0._phase !== 'start');
        if (!settled) {
            this.visible = false;
            this._resetEntrance();
            return;
        }
        // Dramatic entrance, 54 frames staged (OP order: slower than
        // the S19 emphasis scale): center diamond flash + hairline,
        // frame draws outward from center, fill sweeps in behind a
        // bright leading edge, name fades/slides in, gauge settles.
        // Purely presentational: battle flow and input never wait on
        // it, and boss death / battle end resets it with no residue.
        var ENTRANCE_FRAMES = 54;
        if (this._entranceFrame < ENTRANCE_FRAMES) this._entranceFrame++;
        var ef = this._entranceFrame;
        this._entrance = Math.min(1, ef / ENTRANCE_FRAMES);
        if (!this._entranceSePlayed && ef >= 1) {
            this._entranceSePlayed = true;
            AudioManager.playSe({ name: 'Darkness1', volume: 65, pitch: 85, pan: 0 });
        }
        function stageT(start, len) {
            var t = (ef - start) / len;
            return t < 0 ? 0 : t > 1 ? 1 : t;
        }
        function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
        var frameEase = easeOutCubic(stageT(6, 30));
        var sweepEase = easeOutCubic(stageT(24, 24));
        var nameEase = easeOutCubic(stageT(32, 20));
        var settleY = ef >= 44 && ef < ENTRANCE_FRAMES
            ? Math.sin((ef - 44) / 10 * Math.PI) * 1.5 : 0;
        this.visible = true;
        this.opacity = hudAlpha;
        this.y = TP_TOP_MARGIN + TP_BAR_H + 2 + settleY;

        var target = boss.mhp > 0 ? Math.max(0, Math.min(1, boss.hp / boss.mhp)) : 0;
        var prev = this._displayRatio;
        this._displayRatio += (target - this._displayRatio) * 0.18;
        if (Math.abs(target - this._displayRatio) < 0.001) this._displayRatio = target;
        if (this._displayRatio < prev - 0.001) this._trailHoldTimer = 14;
        else if (this._displayRatio > this._trailRatio) {
            this._trailRatio = this._displayRatio;
            this._trailHoldTimer = 0;
        }
        if (this._trailHoldTimer > 0) this._trailHoldTimer--;
        else if (this._trailRatio > this._displayRatio) {
            this._trailRatio -= (this._trailRatio - this._displayRatio) * 0.06;
        }

        var clipW = Math.max(0, Math.min(816, Math.round(816 * frameEase)));
        var clipLeft = Math.floor((816 - clipW) / 2);
        var clipRight = clipLeft + clipW;
        this._emptySprite.x = clipLeft;
        this._emptySprite.setFrame(clipLeft, 0, clipW, 15);
        this._emptySprite.visible = clipW > 0;
        this._clipWidth = clipW;
        var sweepW = Math.round(816 * sweepEase);
        this._sweepWidth = sweepW;
        var fillW = Math.floor(816 * this._displayRatio);
        var fillRight = Math.min(fillW, clipRight, sweepW);
        if (fillRight > clipLeft) {
            this._fullSprite.x = clipLeft;
            this._fullSprite.setFrame(clipLeft, 0, fillRight - clipLeft, 15);
            this._fullSprite.visible = true;
        } else this._fullSprite.visible = false;
        var trailW = Math.floor(816 * this._trailRatio);
        var trailRight = Math.min(trailW, clipRight, sweepW);
        if (trailW > fillW && trailRight > clipLeft) {
            this._trailSprite.x = clipLeft;
            this._trailSprite.setFrame(clipLeft, 0, trailRight - clipLeft, 15);
            this._trailSprite.visible = true;
        } else this._trailSprite.visible = false;
        // Procedural fallback: if either gauge bitmap is missing or
        // failed to load (git-ignored asset not extracted), draw the
        // frame/fill directly so the gauge is never absent.
        var bitmapsReady = BOSS_HP_EMPTY_BMP && BOSS_HP_EMPTY_BMP.isReady() &&
            BOSS_HP_EMPTY_BMP.width >= 816 && BOSS_HP_FULL_BMP &&
            BOSS_HP_FULL_BMP.isReady() && BOSS_HP_FULL_BMP.width >= 816;
        if (!bitmapsReady && clipW > 0) {
            var fbmp = this._fallbackSprite.bitmap;
            var fctx = fbmp._context;
            fbmp.clear();
            fctx.save();
            fctx.fillStyle = '#100e0e';
            fctx.fillRect(clipLeft, 0, clipW, 15);
            if (fillRight > clipLeft) {
                fctx.fillStyle = '#c42048';
                fctx.fillRect(clipLeft, 5, fillRight - clipLeft, 5);
            }
            fctx.strokeStyle = '#493d34';
            fctx.lineWidth = 2;
            fctx.strokeRect(clipLeft + 1, 1, Math.max(0, clipW - 2), 13);
            fctx.restore();
            fbmp._setDirty();
            this._fallbackSprite.visible = true;
        } else {
            this._fallbackSprite.visible = false;
        }
        this._refreshText(boss);
        var scene = (typeof SceneManager !== 'undefined') ? SceneManager._scene : null;
        var bossSprite = (scene && scene._spriteFor) ? scene._spriteFor(boss) : null;
        if (bossSprite) {
            this._nameSprite.visible = nameEase > 0;
            this._nameSprite.opacity = Math.round(255 * nameEase);
            this._nameSprite.x = Math.round(bossSprite.x - this.x - 110);
            this._nameSprite.y = Math.round(bossSprite.y + 3 - this.y +
                (1 - nameEase) * 6);
        } else this._nameSprite.visible = false;
        this._drawEntranceFx(ef, clipLeft, clipRight, sweepW);
    };

    Sprite_BossHpGauge.prototype._drawEntranceFx = function(ef, clipLeft, clipRight, sweepW) {
        var spr = this._entranceFxSprite;
        if (!spr) return;
        if (ef >= 54) {
            if (spr.visible) {
                spr.visible = false;
                spr.bitmap.clear();
                spr.bitmap._setDirty();
            }
            return;
        }
        var bmp = spr.bitmap;
        var ctx = bmp._context;
        bmp.clear();
        ctx.save();
        var cx = 408;
        var cy = 7.5;
        // Hairline shoots out from center ahead of the frame.
        var lineT = Math.min(1, ef / 18);
        var lineEase = 1 - Math.pow(1 - lineT, 3);
        var lineHalf = 408 * lineEase;
        var lineAlpha = ef < 30 ? 0.85 : Math.max(0, 0.85 * (1 - (ef - 30) / 14));
        if (lineAlpha > 0) {
            ctx.fillStyle = 'rgba(255,246,220,' + lineAlpha.toFixed(3) + ')';
            ctx.fillRect(cx - lineHalf, 7, lineHalf * 2, 1);
        }
        // Center diamond flash: grows and fades as the frame opens.
        var diaT = Math.min(1, ef / 22);
        var diaR = 3 + 7 * (1 - Math.pow(1 - diaT, 3));
        var diaAlpha = Math.max(0, 1 - diaT);
        if (diaAlpha > 0) {
            ctx.beginPath();
            ctx.moveTo(cx, cy - diaR);
            ctx.lineTo(cx + diaR, cy);
            ctx.lineTo(cx, cy + diaR);
            ctx.lineTo(cx - diaR, cy);
            ctx.closePath();
            ctx.fillStyle = 'rgba(255,240,200,' + (0.9 * diaAlpha).toFixed(3) + ')';
            ctx.fill();
            ctx.strokeStyle = 'rgba(196,32,72,' + diaAlpha.toFixed(3) + ')';
            ctx.lineWidth = 1;
            ctx.stroke();
        }
        // Edge diamonds ride the expanding frame ends.
        if (ef >= 6 && ef < 40 && clipRight > clipLeft) {
            var edgeAlpha = ef < 34 ? 0.9 : 0.9 * (1 - (ef - 34) / 6);
            ctx.fillStyle = 'rgba(255,240,200,' + edgeAlpha.toFixed(3) + ')';
            var ends = [clipLeft + 2, clipRight - 2];
            for (var i = 0; i < ends.length; i++) {
                ctx.beginPath();
                ctx.moveTo(ends[i], cy - 4);
                ctx.lineTo(ends[i] + 4, cy);
                ctx.lineTo(ends[i], cy + 4);
                ctx.lineTo(ends[i] - 4, cy);
                ctx.closePath();
                ctx.fill();
            }
        }
        // Bright leading edge on the fill sweep.
        if (ef >= 24 && ef < 50 && sweepW > 0 && sweepW < 816) {
            var sweepAlpha = ef < 44 ? 0.95 : 0.95 * (1 - (ef - 44) / 6);
            ctx.fillStyle = 'rgba(255,250,230,' + sweepAlpha.toFixed(3) + ')';
            ctx.fillRect(sweepW - 1, 1, 2, 13);
            ctx.fillStyle = 'rgba(255,180,190,' + (0.45 * sweepAlpha).toFixed(3) + ')';
            ctx.fillRect(sweepW - 4, 1, 3, 13);
        }
        ctx.restore();
        bmp._setDirty();
        spr.visible = true;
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

        var maxTextW = ANN_MAX_W - (ANN_LEFT_W + ANN_RIGHT_W) - ANN_PAD_X * 2;
        var displayText = actionText;
        if (dogicaTextWidth(displayText, 14) > maxTextW) {
            while (displayText.length > 3 && dogicaTextWidth(displayText + '…', 14) > maxTextW) {
                displayText = displayText.slice(0, -1);
            }
            displayText = displayText + '…';
        }

        var textW = dogicaTextWidth(displayText, 14);
        var desiredW = ANN_LEFT_W + Math.max(ANN_MIN_MID_W, textW + ANN_PAD_X * 2) + ANN_RIGHT_W;
        this._rebuildSlices(desiredW);

        bmp = new Bitmap(desiredW, ANN_SLICE_H);
        this._textBitmap = bmp;
        this._textSprite.bitmap = bmp;
        bmp.fontSize = 14;
        bmp.textColor = '#ffffff';
        bmp.outlineColor = 'rgba(0, 0, 0, 0.85)';
        bmp.outlineWidth = 3;
        bmp.drawText(displayText, 0, 0, desiredW, ANN_SLICE_H, 'center');
        bmp._setDirty();
    };

    Sprite_AnnouncementBanner.prototype.update = function() {
        Sprite.prototype.update.call(this);
        var ann = BattleManager.announcement ? BattleManager.announcement() : { name: '', action: '', timer: 0 };
        var introDone = !(BattleManager.isIntroRevealDone && !BattleManager.isIntroRevealDone());
        var scene = (typeof SceneManager !== 'undefined') ? SceneManager._scene : null;
        var selectingBattler = null;
        if (scene && scene._pendingTargetAction &&
                scene._targetPool && scene._targetPool.length > 0) {
            if (scene._phase === 'turn_queue' && scene._activeStep &&
                    scene._activeStep.kind === 'action_select_target') {
                selectingBattler = scene._activeStep.battler;
            } else if (scene._phase === 'target_select') {
                selectingBattler = scene._currentBattler;
            }
        }
        var partyChoosingTarget = !!(selectingBattler &&
            selectingBattler.isActor && selectingBattler.isActor());
        var shouldShow = !!(introDone &&
            (partyChoosingTarget || (ann && ann.timer > 0 && ann.action)));
        var nextAction = partyChoosingTarget
            ? ANN_CHOOSE_TARGET_TEXT
            : (shouldShow ? String(ann.action) : '');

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
            this._currentY = ANN_TOP_Y - 5 + (window._battleHudBossActive ? 24 : 0);
            this.y = this._currentY;
            return;
        }

        this._bobPhase += ANN_BOB_SPEED;
        var bossOffset = window._battleHudBossActive ? 24 : 0;
        var targetY = ANN_TOP_Y + bossOffset + Math.sin(this._bobPhase) * ANN_BOB_AMP;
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
    // Sprite_AllyBar — aligned 152px HP/MP/action gauges with numeric
    // readouts, persistent caps, ticks, previews, impact and ghost FX
    // ================================================================
    function Sprite_AllyBar() { this.initialize.apply(this, arguments); }
    Sprite_AllyBar.prototype = Object.create(Sprite.prototype);
    Sprite_AllyBar.prototype.constructor = Sprite_AllyBar;

    Sprite_AllyBar.prototype.initialize = function(actor, kind) {
        Sprite.prototype.initialize.call(this);
        this._actor = actor;
        this._kind = kind;
        var size = getBarSize(kind);
        this._barW = size.w;
        this._barH = size.h;
        var initialRatio = this._getTargetRatio();
        this._displayRatio = initialRatio;
        this._trailRatio = initialRatio;
        this._lastTargetRatio = initialRatio;
        this._trailHoldTimer = 0;
        this._wasFull = initialRatio >= 1.0;
        this._moteTimer = 0;
        this._pulseFrame = 0;
        this._particles = [];
        this._particleBmp = null;
        this._previewDelta = 0;
        this._previewTimer = 0;
        this._impactFrom = initialRatio;
        this._impactTo = initialRatio;
        this._impactTimer = 0;
        this._gainFrom = initialRatio;
        this._gainTimer = 0;
        this._ghostFrom = initialRatio;
        this._ghostTo = initialRatio;
        this._ghostTimer = 0;
        this._lastNumeric = '';
        this._speedState = kind === 'action' ? actionSpeedState(actor) : 'normal';
        this._prevSpeedState = this._speedState;
        this._speedTransition = 0;
        this._actionTipX = -1;

        this._bgSprite = new Sprite(hudGaugeBitmap(kind, false));
        this.addChild(this._bgSprite);

        this._previewSprite = new Sprite(hudSolidBitmap('#9dffb0'));
        this._previewSprite.visible = false;
        this.addChild(this._previewSprite);

        // Action fill is a private dynamic bitmap: fill + arrowhead
        // are one drawn shape (drawHudActionFill), redrawn on change.
        this._trailSprite = new Sprite(kind === 'action'
            ? new Bitmap(this._barW, this._barH)
            : hudGaugeBitmap(kind, true, this._speedState));
        this._trailSprite.opacity = BAR_TRAIL_OPACITY;
        this._trailSprite.visible = false;
        this.addChild(this._trailSprite);

        this._fillSprite = new Sprite(kind === 'action'
            ? new Bitmap(this._barW, this._barH)
            : hudGaugeBitmap(kind, true, this._speedState));
        this.addChild(this._fillSprite);

        this._impactSprite = new Sprite(hudSolidBitmap('#ffffff'));
        this._impactSprite.visible = false;
        this.addChild(this._impactSprite);

        this._gainSprite = new Sprite(hudSolidBitmap('#ffffff'));
        this._gainSprite.visible = false;
        this.addChild(this._gainSprite);

        this._ghostSprite = new Sprite(hudSolidBitmap('rgba(255,243,161,0.75)'));
        this._ghostSprite.visible = false;
        this.addChild(this._ghostSprite);

        this._tickSprite = new Sprite(hudTickBitmap(kind));
        this.addChild(this._tickSprite);

        this._capSprite = new Sprite(hudGaugeCapBitmap(kind));
        this._capSprite.x = this._barW - 9;
        this.addChild(this._capSprite);

        this._lowBorderSprite = new Sprite(new Bitmap(this._barW, this._barH));
        this._lowBorderSprite.visible = false;
        this.addChild(this._lowBorderSprite);

        if (kind === 'action') {
            // Raise fill above the end cap so the arrowhead point is
            // never covered; ghost/ticks stay above the fill.
            this.addChild(this._trailSprite);
            this.addChild(this._fillSprite);
            this.addChild(this._ghostSprite);
            this.addChild(this._tickSprite);
            this._readyDiamond = new Sprite(hudDiamondBitmap(12, ACTION_SPEED_PALETTES[this._speedState][1], true));
            this._readyDiamond.anchor.x = 0.5;
            this._readyDiamond.anchor.y = 0.5;
            this._readyDiamond.x = this._barW - 2;
            this._readyDiamond.y = this._barH / 2;
            this._readyDiamond.visible = false;
            this.addChild(this._readyDiamond);
        }

        if (kind === 'hp' || kind === 'mp') {
            this._numericSprite = new Sprite(new Bitmap(76, this._barH + 2));
            this._numericSprite.x = this._barW - 78;
            this._numericSprite.y = 0;
            this.addChild(this._numericSprite);
        }

        this._fxContainer = new Sprite();
        this.addChild(this._fxContainer);
        this._refreshNumeric(true);
    };

    Sprite_AllyBar.prototype.setPreview = function(deltaRatio, frames) {
        this._previewDelta = Number(deltaRatio) || 0;
        this._previewTimer = Math.max(this._previewTimer, frames || 8);
    };

    Sprite_AllyBar.prototype._getParticleBitmap = function() {
        if (!this._particleBmp) {
            this._particleBmp = new Bitmap(4, 4);
            this._particleBmp.fillRect(0, 0, 4, 4, ACTION_SPEED_PALETTES[this._speedState][1]);
            this._particleBmp._setDirty();
        }
        return this._particleBmp;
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
            pSpr.x = count === 1 ? Math.random() * this._barW :
                (i / Math.max(1, count - 1)) * this._barW;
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

    Sprite_AllyBar.prototype._placeSegment = function(sprite, fromRatio, toRatio, inset) {
        var a = Math.max(0, Math.min(1, Math.min(fromRatio, toRatio)));
        var b = Math.max(0, Math.min(1, Math.max(fromRatio, toRatio)));
        var x = Math.round(a * (this._barW - 5));
        var w = Math.max(0, Math.round((b - a) * (this._barW - 5)));
        sprite.x = x;
        sprite.y = inset || 2;
        sprite.scale.x = w;
        sprite.scale.y = Math.max(1, this._barH - (inset || 2) * 2);
        sprite.visible = w > 0;
        return w;
    };

    Sprite_AllyBar.prototype._refreshNumeric = function(force) {
        if (!this._numericSprite) return;
        var text = this._kind === 'hp'
            ? Math.max(0, this._actor.hp) + '/' + Math.max(0, this._actor.mhp)
            : Math.max(0, this._actor.mp) + '/' + Math.max(0, this._actor.mmp);
        if (!force && text === this._lastNumeric) return;
        this._lastNumeric = text;
        var bmp = this._numericSprite.bitmap;
        bmp.clear();
        bmp.fontSize = 11;
        bmp.textColor = '#ffffff';
        bmp.outlineColor = 'rgba(0,0,0,0.95)';
        bmp.outlineWidth = 3;
        bmp.drawText(text, 0, 1, 76, this._barH, 'right');
        bmp._setDirty();
    };

    Sprite_AllyBar.prototype._drawLowBorder = function(alpha) {
        var bmp = this._lowBorderSprite.bitmap;
        var ctx = bmp._context;
        bmp.clear();
        ctx.save();
        drawHudPolygon(ctx, 1, 1, this._barW - 2, this._barH - 2, 4);
        ctx.strokeStyle = 'rgba(255,64,72,' + alpha + ')';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
        bmp._setDirty();
    };

    Sprite_AllyBar.prototype.update = function() {
        Sprite.prototype.update.call(this);
        if (this._kind === 'action') {
            var nextSpeedState = actionSpeedState(this._actor);
            if (nextSpeedState !== this._speedState) {
                this._prevSpeedState = this._speedState;
                this._speedState = nextSpeedState;
                this._readyDiamond.bitmap = hudDiamondBitmap(12,
                    ACTION_SPEED_PALETTES[this._speedState][1], true);
                this._particleBmp = null;
                this._speedTransition = 12;
            }
        }
        var targetRatio = this._getTargetRatio();
        var targetDelta = targetRatio - this._lastTargetRatio;

        if (this._kind !== 'action' && targetDelta < -0.001) {
            this._impactFrom = this._lastTargetRatio;
            this._impactTo = targetRatio;
            this._impactTimer = 12;
        }
        if (this._kind !== 'action' && targetDelta > 0.001) {
            this._gainFrom = this._lastTargetRatio;
            this._gainTimer = 12;
        }
        if (this._kind === 'action' && Math.abs(targetDelta) > 0.035 &&
                this._lastTargetRatio > 0.001 && targetRatio > 0.001) {
            this._ghostFrom = this._lastTargetRatio;
            this._ghostTo = targetRatio;
            this._ghostTimer = 12;
        }
        this._lastTargetRatio = targetRatio;

        var prevDisplay = this._displayRatio;
        var diff = targetRatio - this._displayRatio;
        if (Math.abs(diff) <= RATIO_EPSILON) this._displayRatio = targetRatio;
        else this._displayRatio += diff * BAR_LERP_SPEED;

        if (this._displayRatio < prevDisplay - RATIO_EPSILON) {
            this._trailHoldTimer = BAR_TRAIL_HOLD_FRAMES;
        } else if (this._displayRatio > this._trailRatio) {
            this._trailRatio = this._displayRatio;
            this._trailHoldTimer = 0;
        }
        if (this._trailHoldTimer > 0) this._trailHoldTimer--;
        else if (this._trailRatio > this._displayRatio) {
            var trailDiff = this._trailRatio - this._displayRatio;
            this._trailRatio = trailDiff <= RATIO_EPSILON
                ? this._displayRatio
                : this._trailRatio - trailDiff * BAR_TRAIL_LERP_SPEED;
        }

        var fillW = Math.floor((this._barW - 5) * this._displayRatio);
        if (this._kind === 'action') {
            var actionFull = targetRatio >= 1.0;
            var fillKey = fillW + '|' + this._speedState + '|' + actionFull;
            if (this._fillDrawKey !== fillKey) {
                this._fillDrawKey = fillKey;
                this._actionTipX = drawHudActionFill(this._fillSprite.bitmap,
                    fillW, ACTION_SPEED_PALETTES[this._speedState], actionFull);
            }
            this._fillSprite.visible = fillW > 0;
        } else if (fillW > 0) {
            this._fillSprite.setFrame(0, 0, Math.max(1, fillW + 4), this._barH);
            this._fillSprite.visible = true;
        } else this._fillSprite.visible = false;

        var trailW = Math.floor((this._barW - 5) * this._trailRatio);
        this._speedBlend = 1;
        if (this._kind === 'action' && this._speedTransition > 0) {
            this._speedTransition--;
            var blend = 1 - this._speedTransition / 12;
            this._speedBlend = blend;
            var trailKey = fillW + '|' + this._prevSpeedState + '|' + (targetRatio >= 1.0);
            if (this._trailDrawKey !== trailKey) {
                this._trailDrawKey = trailKey;
                drawHudActionFill(this._trailSprite.bitmap, fillW,
                    ACTION_SPEED_PALETTES[this._prevSpeedState], targetRatio >= 1.0);
            }
            this._trailSprite.opacity = Math.round(255 * (1 - blend));
            this._trailSprite.visible = fillW > 0;
            this._fillSprite.opacity = Math.round(255 * blend);
        } else if (trailW > fillW && this._kind !== 'action') {
            this._trailSprite.opacity = BAR_TRAIL_OPACITY;
            this._trailSprite.setFrame(0, 0, Math.max(1, trailW + 4), this._barH);
            this._trailSprite.visible = true;
            this._fillSprite.opacity = 255;
        } else {
            this._trailSprite.visible = false;
            this._fillSprite.opacity = 255;
        }

        if (this._previewTimer > 0) this._previewTimer--;
        else this._previewDelta = 0;
        if (this._previewDelta !== 0) {
            var previewTo = Math.max(0, Math.min(1, targetRatio + this._previewDelta));
            this._previewSprite.bitmap = hudSolidBitmap(
                this._previewDelta > 0 ? 'rgba(157,255,176,0.82)' :
                (this._kind === 'mp' ? 'rgba(10,54,72,0.88)' : 'rgba(255,255,255,0.72)'));
            this._placeSegment(this._previewSprite, targetRatio, previewTo, 2);
            if (this._kind === 'mp' && this._previewDelta < 0 &&
                    this._actor.mp + this._previewDelta * this._actor.mmp < -0.5) {
                this._previewSprite.opacity = (Graphics.frameCount % 12 < 6) ? 255 : 90;
            } else this._previewSprite.opacity = 255;
        } else this._previewSprite.visible = false;

        if (this._impactTimer > 0) {
            this._impactTimer--;
            this._placeSegment(this._impactSprite, this._impactTo, this._impactFrom, 2);
            this._impactSprite.opacity = Math.round(255 * this._impactTimer / 12);
        } else this._impactSprite.visible = false;

        if (this._gainTimer > 0) {
            this._gainTimer--;
            var gainEdge = Math.max(this._gainFrom, this._displayRatio);
            this._placeSegment(this._gainSprite, Math.max(0, gainEdge - 0.018), gainEdge, 1);
            this._gainSprite.bitmap = hudSolidBitmap(
                this._kind === 'hp' ? '#c8ffd2' : '#c8f6ff');
            this._gainSprite.opacity = Math.round(255 * this._gainTimer / 12);
        } else this._gainSprite.visible = false;

        if (this._ghostTimer > 0) {
            this._ghostTimer--;
            this._placeSegment(this._ghostSprite, this._ghostFrom, this._ghostTo, 1);
            this._ghostSprite.bitmap = hudSolidBitmap(ACTION_SPEED_PALETTES[this._speedState][0]);
            this._ghostSprite.opacity = Math.round(180 * this._ghostTimer / 12);
        } else this._ghostSprite.visible = false;

        var lowHp = this._kind === 'hp' && targetRatio > 0 && targetRatio <= LOW_HP_THRESHOLD;
        if (lowHp) {
            this._pulseFrame++;
            var wave = (Math.sin(this._pulseFrame * LOW_HP_PULSE_SPEED * 1.8) + 1) * 0.5;
            this._drawLowBorder(0.45 + wave * 0.55);
            this._lowBorderSprite.visible = true;
            this._fillSprite.opacity = 255;
        } else {
            this._pulseFrame = 0;
            this._lowBorderSprite.visible = false;
            if (this._kind !== 'action') this._fillSprite.opacity = 255;
        }

        if (this._kind === 'action') {
            var isFull = targetRatio >= 1.0;
            if (this._readyDiamond) {
                this._readyDiamond.visible = isFull;
                var diamondScale = isFull && this._wasFull ? 1 :
                    1 + Math.sin(Graphics.frameCount * 0.35) * 0.12;
                this._readyDiamond.scale.x = diamondScale;
                this._readyDiamond.scale.y = diamondScale;
            }
            if (isFull && !this._wasFull) {
                this._spawnParticles(ACTION_PARTICLE_COUNT, 0.9, 2.3, ACTION_PARTICLE_LIFE);
                this._moteTimer = 0;
            } else if (isFull) {
                this._moteTimer++;
                if (this._moteTimer >= ACTION_MOTE_INTERVAL) {
                    this._moteTimer = 0;
                    this._spawnParticles(1, 0.5, 1.1, ACTION_MOTE_LIFE);
                }
            } else this._moteTimer = 0;
            this._wasFull = isFull;
            this._updateParticles();
        }
        this._refreshNumeric(false);
    };

    // ================================================================
    // Sprite_AllyPortrait — state frame, reactions, status/guard badges
    // ================================================================
    function Sprite_AllyPortrait() { this.initialize.apply(this, arguments); }
    Sprite_AllyPortrait.prototype = Object.create(Sprite.prototype);
    Sprite_AllyPortrait.prototype.constructor = Sprite_AllyPortrait;

    Sprite_AllyPortrait.prototype.initialize = function(actor) {
        Sprite.prototype.initialize.call(this);
        this._actor = actor;
        this._portraitName = getActorPortraitName(actor);
        this._portraitBmp = this._portraitName ? loadBattleSprite(this._portraitName) : null;
        this._lastHp = actor ? actor.hp : 0;
        this._lastCharge = actor ? (actor._charge || 0) : 0;
        this._reactionTimer = 0;
        this._reactionKind = '';
        this._stateKey = '';

        this._frameSprite = new Sprite(EMPTY_ICON_FRAME_BMP);
        this.addChild(this._frameSprite);

        this._faceSprite = new Sprite(this._portraitBmp);
        this._faceSprite.visible = false;
        this.addChild(this._faceSprite);

        this._overlaySprite = new Sprite(new Bitmap(56, 56));
        this._overlaySprite.x = -4;
        this._overlaySprite.y = -4;
        this.addChild(this._overlaySprite);


        this._guardBadge = new Sprite(new Bitmap(16, 16));
        this._guardBadge.x = -3;
        this._guardBadge.y = 34;
        this._guardBadge.visible = false;
        this._drawGuardBadge();
        this.addChild(this._guardBadge);

        this._readyDiamond = new Sprite(hudDiamondBitmap(12, '#eed84c', true));
        this._readyDiamond.anchor.x = 0.5;
        this._readyDiamond.anchor.y = 0.5;
        this._readyDiamond.x = 0;
        this._readyDiamond.y = 0;
        this._readyDiamond.visible = false;
        this.addChild(this._readyDiamond);
    };

    Sprite_AllyPortrait.prototype._drawGuardBadge = function() {
        var bmp = this._guardBadge.bitmap;
        var ctx = bmp._context;
        bmp.clear();
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(8, 1);
        ctx.lineTo(14, 3);
        ctx.lineTo(13, 10);
        ctx.lineTo(8, 15);
        ctx.lineTo(3, 10);
        ctx.lineTo(2, 3);
        ctx.closePath();
        ctx.fillStyle = '#cfd8dc';
        ctx.fill();
        ctx.strokeStyle = '#100e0e';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = '#37474f';
        ctx.fillRect(7, 4, 2, 7);
        ctx.restore();
        bmp._setDirty();
    };

    Sprite_AllyPortrait.prototype._drawOverlay = function(active, targeted, lowHp, dead, ready) {
        var bmp = this._overlaySprite.bitmap;
        var ctx = bmp._context;
        bmp.clear();
        ctx.save();
        function corner(x, y, dx, dy, color) {
            ctx.strokeStyle = color;
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(x + dx * 13, y);
            ctx.lineTo(x, y);
            ctx.lineTo(x, y + dy * 13);
            ctx.stroke();
        }
        if (active) {
            for (var ay = 3; ay <= 53; ay += 2) {
                var alpha = Math.abs(ay + 1 - 28) / 25;
                ctx.fillStyle = 'rgba(238,216,76,' + alpha.toFixed(3) + ')';
                ctx.fillRect(2, ay, 3, 2);
            }
            ctx.fillStyle = '#eed84c';
            ctx.fillRect(2, 2, 26, 3);
            ctx.fillRect(2, 51, 26, 3);
        }
        if (targeted) {
            corner(6, 6, 1, 1, '#60ff80');
            corner(50, 6, -1, 1, '#60ff80');
            corner(6, 50, 1, -1, '#60ff80');
            corner(50, 50, -1, -1, '#60ff80');
        }
        if (lowHp && !dead) {
            var pulse = 0.55 + Math.sin(Graphics.frameCount * 0.22) * 0.35;
            ctx.strokeStyle = 'rgba(255,64,72,' + pulse + ')';
            ctx.lineWidth = 2;
            ctx.strokeRect(5, 5, 46, 46);
            ctx.fillStyle = '#ff4048';
            ctx.beginPath();
            ctx.moveTo(10, 13);
            ctx.lineTo(7, 9);
            ctx.lineTo(4, 11);
            ctx.lineTo(4, 15);
            ctx.lineTo(10, 20);
            ctx.lineTo(16, 15);
            ctx.lineTo(16, 11);
            ctx.lineTo(13, 9);
            ctx.closePath();
            ctx.fill();
            ctx.strokeStyle = '#100e0e';
            ctx.lineWidth = 1;
            ctx.stroke();
        }
        if (dead) {
            ctx.strokeStyle = '#ff4048';
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.moveTo(7, 7);
            ctx.lineTo(49, 49);
            ctx.stroke();
            ctx.strokeStyle = '#100e0e';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(7, 10);
            ctx.lineTo(46, 49);
            ctx.stroke();
        }
        ctx.restore();
        bmp._setDirty();
    };

    Sprite_AllyPortrait.prototype.setHudState = function(active, targeted) {
        this._hudActive = !!active;
        this._hudTargeted = !!targeted;
    };

    Sprite_AllyPortrait.prototype.update = function() {
        Sprite.prototype.update.call(this);
        var actor = this._actor;
        if (!actor) return;
        if (this._portraitBmp && this._portraitBmp.isReady()) {
            this._faceSprite.bitmap = this._portraitBmp;
            this._faceSprite.setFrame(0, 0, this._portraitBmp.width, this._portraitBmp.height);
            this._faceSprite.visible = true;
        } else this._faceSprite.visible = false;

        var hpRatio = actor.mhp > 0 ? actor.hp / actor.mhp : 0;
        var dead = actor.isDead && actor.isDead();
        var lowHp = !dead && hpRatio > 0 && hpRatio <= LOW_HP_THRESHOLD;
        var ready = !dead && (actor._charge || 0) >= 1;

        if (actor.hp < this._lastHp) {
            this._reactionKind = 'damage';
            this._reactionTimer = 12;
        } else if (actor.hp > this._lastHp) {
            this._reactionKind = 'heal';
            this._reactionTimer = 12;
        }
        if (ready && this._lastCharge < 1) {
            this._reactionKind = 'ready';
            this._reactionTimer = 12;
        }
        this._lastHp = actor.hp;
        this._lastCharge = actor._charge || 0;

        var offsetX = 0;
        var offsetY = 0;
        if (this._reactionTimer > 0) {
            var t = this._reactionTimer / 12;
            var wave = Math.sin((1 - t) * Math.PI);
            if (this._reactionKind === 'damage') offsetX = -2 * wave;
            else if (this._reactionKind === 'heal') offsetY = -2 * wave;
            else if (this._reactionKind === 'ready') offsetY = -1 * wave;
            this._reactionTimer--;
        }
        this._frameSprite.x = Math.round(offsetX);
        this._frameSprite.y = Math.round(offsetY);
        this._faceSprite.x = Math.round(offsetX);
        this._faceSprite.y = Math.round(offsetY);

        if (dead) {
            this._faceSprite.tint = 0x777777;
            this._faceSprite.opacity = 150;
        } else if (lowHp) {
            var desat = Math.round(255 - (LOW_HP_THRESHOLD - hpRatio) / LOW_HP_THRESHOLD * 70);
            this._faceSprite.tint = (desat << 16) | (desat << 8) | desat;
            this._faceSprite.opacity = 255;
        } else {
            this._faceSprite.tint = 0xffffff;
            this._faceSprite.opacity = 255;
        }

        this._readyDiamond.visible = ready;
        if (ready) {
            var scale = 1 + Math.sin(Graphics.frameCount * 0.3) * 0.1;
            this._readyDiamond.scale.x = scale;
            this._readyDiamond.scale.y = scale;
        }

        var guarding = !!(actor._guarding || (actor.isGuard && actor.isGuard()));
        this._guardBadge.visible = guarding && !dead;


        var key = [this._hudActive, this._hudTargeted, lowHp, dead, ready,
            Math.floor(Graphics.frameCount / 4)].join('|');
        if (key !== this._stateKey) {
            this._stateKey = key;
            this._drawOverlay(this._hudActive, this._hudTargeted, lowHp, dead, ready);
        }
    };

    // ================================================================
    // Window_PartyStatus — background-free actor plates, no panel fill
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
        this.backOpacity = 0;
        this._lastFull = {};
        this._rowHeight = 74;
        this._rowSprites = [];
        this._lastStateSig = '';
        this._highlightedActor = null;
        this._manualPreviews = [];
        if (this._windowBackSprite) this._windowBackSprite.visible = false;
        if (this._windowFrameSprite) this._windowFrameSprite.visible = false;
        this._initRowSprites();
        this.refresh();
    };

    Window_PartyStatus.prototype.standardPadding = function() { return 4; };

    Window_PartyStatus.prototype._computeStatusSignature = function(members) {
        var parts = [];
        for (var i = 0; i < members.length && i < PARTY_MAX_MEMBERS; i++) {
            var a = members[i];
            var st = a.states().map(function(s) { return s.id; }).join(',');
            parts.push(a._actorId + ':' + a.hp + '/' + a.mhp + ':' + a.mp + '/' + a.mmp + ':' + st);
        }
        return parts.join('|');
    };

    Window_PartyStatus.prototype._initRowSprites = function() {
        for (var i = 0; i < this._rowSprites.length; i++) {
            this.removeChild(this._rowSprites[i].container);
        }
        this._rowSprites = [];
        var members = $gameParty.battleMembers();
        this._rowHeight = 74;

        for (var idx = 0; idx < members.length && idx < PARTY_MAX_MEMBERS; idx++) {
            var actor = members[idx];
            var rowTop = this.padding + idx * this._rowHeight;
            var container = new Sprite();
            container.x = 0;
            container.y = rowTop;
            container.z = 2;
            this.addChild(container);

            var portrait = new Sprite_AllyPortrait(actor);
            portrait.x = 2;
            portrait.y = 2;
            container.addChild(portrait);

            var nameSprite = new Sprite(makeHudTextBitmap(
                152, 14, actor.name(), 12, '#ffffff', 'left'));
            nameSprite.x = 54;
            nameSprite.y = 0;
            container.addChild(nameSprite);

            var hpBar = new Sprite_AllyBar(actor, 'hp');
            hpBar.x = 54;
            hpBar.y = 14;
            container.addChild(hpBar);

            var mpBar = new Sprite_AllyBar(actor, 'mp');
            mpBar.x = 54;
            mpBar.y = 28;
            container.addChild(mpBar);

            var actionBar = new Sprite_AllyBar(actor, 'action');
            actionBar.x = 54;
            actionBar.y = 40;
            container.addChild(actionBar);

            var queueSprite = new Sprite(new Bitmap(22, 22));
            queueSprite.x = -9;
            queueSprite.y = -9;
            container.addChild(queueSprite);

            var statusSprite = new Sprite(new Bitmap(112, 16));
            statusSprite.x = 54;
            statusSprite.y = 50;
            container.addChild(statusSprite);

            this._rowSprites.push({
                actor: actor,
                index: idx,
                container: container,
                portrait: portrait,
                nameSprite: nameSprite,
                hpBar: hpBar,
                mpBar: mpBar,
                actionBar: actionBar,
                queueSprite: queueSprite,
                statusSprite: statusSprite,
                baseX: 0,
                slideX: 0,
                lastQueueRank: -1,
                lastStatusKey: ''
            });
        }
    };

    Window_PartyStatus.prototype.previewGauge = function(actor, kind, delta, frames) {
        this._manualPreviews.push({
            actor: actor, kind: kind, delta: delta, frames: frames || 30
        });
    };

    Window_PartyStatus.prototype._estimateActionDelta = function(action, attacker, target) {
        var result = { hp: 0, mp: 0 };
        if (!action || !target) return result;
        var obj = action.type === 'item' ? $dataItems[action.itemId] :
            (action.type === 'skill' ? $dataSkills[action.skillId] :
            $dataSkills[attacker && attacker.attackSkillId ? attacker.attackSkillId() : 1]);
        if (!obj) return result;
        if (obj.damage && obj.damage.type > 0) {
            var formula = String(obj.damage.formula || '0');
            var value = 0;
            try {
                var a = attacker;
                var b = target;
                var v = $gameVariables ? $gameVariables._data : [];
                value = Number(eval(formula)) || 0;
            } catch (e) { value = 0; }
            if (obj.damage.type === 1) result.hp -= Math.max(0, value);
            else if (obj.damage.type === 2) result.mp -= Math.max(0, value);
            else if (obj.damage.type === 3) result.hp += Math.max(0, value);
            else if (obj.damage.type === 4) result.mp += Math.max(0, value);
        }
        (obj.effects || []).forEach(function(effect) {
            if (effect.code === 11) {
                result.hp += Math.round(target.mhp * (effect.value1 || 0) + (effect.value2 || 0));
            } else if (effect.code === 12) {
                result.mp += Math.round(target.mmp * (effect.value1 || 0) + (effect.value2 || 0));
            }
        });
        return result;
    };

    Window_PartyStatus.prototype._applyPreviews = function(scene) {
        var self = this;
        function preview(actor, kind, delta) {
            if (!actor || !delta) return;
            self._rowSprites.forEach(function(row) {
                if (row.actor !== actor) return;
                var bar = kind === 'hp' ? row.hpBar : kind === 'mp' ? row.mpBar : row.actionBar;
                var max = kind === 'hp' ? actor.mhp : kind === 'mp' ? actor.mmp : 1;
                if (bar && max > 0) bar.setPreview(delta / max, 8);
            });
        }

        this._manualPreviews = this._manualPreviews.filter(function(item) {
            preview(item.actor, item.kind, item.delta);
            item.frames--;
            return item.frames > 0;
        });

        if (!scene) return;
        var actor = scene._currentBattler;
        if (scene._subMenuWindow && scene._subMenuWindow.visible &&
                scene._subMenuWindow._getSelectedEntry && actor) {
            var entry = scene._subMenuWindow._getSelectedEntry();
            if (entry && entry.type === 'skill') {
                var skill = $dataSkills[entry.id];
                if (skill && skill.mpCost) preview(actor, 'mp', -skill.mpCost);
            }
        }

        var pending = scene._pendingTargetAction;
        if (pending && scene._targetPool && scene._targetPool.length > 0) {
            var targets = scene._targetAllMode ? scene._targetPool :
                [scene._targetPool[scene._targetIndex]].filter(Boolean);
            if (pending.mpCost && actor) preview(actor, 'mp', -pending.mpCost);
            targets.forEach(function(target) {
                if (!target || !target.isActor || !target.isActor()) return;
                var delta = self._estimateActionDelta(pending, actor, target);
                preview(target, 'hp', delta.hp);
                preview(target, 'mp', delta.mp);
            });
        }
    };

    Window_PartyStatus.prototype._drawQueuePip = function(row, rank) {
        if (row.lastQueueRank === rank) return;
        row.lastQueueRank = rank;
        var bmp = row.queueSprite.bitmap;
        bmp.clear();
        if (rank > 0) {
            var ctx = bmp._context;
            ctx.save();
            ctx.beginPath();
            ctx.moveTo(11, 1);
            ctx.lineTo(21, 11);
            ctx.lineTo(11, 21);
            ctx.lineTo(1, 11);
            ctx.closePath();
            ctx.fillStyle = '#eed84c';
            ctx.fill();
            ctx.strokeStyle = '#100e0e';
            ctx.lineWidth = 2;
            ctx.stroke();
            ctx.restore();
            bmp.fontSize = 9;
            bmp.textColor = '#100e0e';
            bmp.outlineWidth = 0;
            // Tight numeral kerning: II/III strokes 4px apart
            // instead of full monospace advance.
            var numeral = ['', 'I', 'II', 'III'][rank] || String(rank);
            var advance = 4;
            var startX = 11 - ((numeral.length - 1) * advance) / 2 - 4;
            for (var ni = 0; ni < numeral.length; ni++) {
                bmp.drawText(numeral.charAt(ni), startX + ni * advance,
                    4, 9, 14, 'center');
            }
        }
        bmp._setDirty();
    };

    Window_PartyStatus.prototype._drawStatusIcons = function(row) {
        var states = row.actor.states ? row.actor.states() : [];
        var iconStates = [];
        states.forEach(function(state) {
            if (state && state.iconIndex > 0 && state.id !== 1 &&
                    iconStates.length < STATUS_MAX_ICONS) {
                iconStates.push(state.iconIndex);
            }
        });
        var key = iconStates.join(',') + '|' + Math.max(0, states.length - iconStates.length);
        if (key === row.lastStatusKey) return;
        row.lastStatusKey = key;
        var bmp = row.statusSprite.bitmap;
        bmp.clear();
        var iconBmp = ImageManager.loadSystem('IconSet');
        if (iconBmp && iconBmp.isReady()) {
            iconStates.forEach(function(iconIndex, i) {
                bmp.blt(iconBmp, (iconIndex % 16) * 32,
                    Math.floor(iconIndex / 16) * 32, 32, 32,
                    i * (STATUS_ICON_SIZE + STATUS_ICON_GAP), 0,
                    STATUS_ICON_SIZE, STATUS_ICON_SIZE);
            });
        }
        bmp._setDirty();
    };

    Window_PartyStatus.prototype.update = function() {
        Window_Base.prototype.update.call(this);
        this.opacity = 0;
        this.backOpacity = 0;
        if (this._windowBackSprite) this._windowBackSprite.visible = false;
        if (this._windowFrameSprite) this._windowFrameSprite.visible = false;

        var members = $gameParty.battleMembers();
        var sig = this._computeStatusSignature(members);
        if (sig !== this._lastStateSig) {
            this._lastStateSig = sig;
            this.refresh();
        }

        var scene = (typeof SceneManager !== 'undefined') ? SceneManager._scene : null;
        var current = scene ? scene._currentBattler : null;
        var activeActor = this._highlightedActor ||
            (current && current.isActor && current.isActor() && current.isAlive() ? current : null);
        var targetActors = [];
        if (scene && scene._targetPool && scene._targetPool.length > 0) {
            targetActors = scene._targetAllMode ? scene._targetPool :
                [scene._targetPool[scene._targetIndex]].filter(Boolean);
        }

        var self = this;
        this._rowSprites.forEach(function(row) {
            var active = row.actor === activeActor;
            var targeted = targetActors.indexOf(row.actor) >= 0;
            var targetSlide = active ? 6 : 0;
            row.slideX += (targetSlide - row.slideX) * 0.35;
            if (Math.abs(targetSlide - row.slideX) < 0.1) row.slideX = targetSlide;
            row.container.x = Math.round(row.baseX + row.slideX);
            row.portrait.setHudState(active, targeted);
            self._drawQueuePip(row, hudQueueRank(row.actor));
            self._drawStatusIcons(row);

            self._ensureRowFilter(row);
            var dimmed = !!(activeActor && !active && row.actor.isAlive());
            var targetAlpha = dimmed ? ALLY_DIM_OPACITY : 255;
            row.container.opacity += (targetAlpha - row.container.opacity) * ALLY_DIM_LERP_SPEED;
            if (Math.abs(targetAlpha - row.container.opacity) < 0.5) {
                row.container.opacity = targetAlpha;
            }
            applyFilterSaturation(row._satFilter, row._satCache,
                dimmed ? ALLY_DIM_DESAT : 0);
        });

        this._applyPreviews(scene);

        for (var j = 0; j < members.length; j++) {
            var a = members[j];
            var isFull = (a._charge || 0) >= 1.0;
            var wasFull = !!this._lastFull[a._actorId];
            if (isFull && !wasFull) {
                AudioManager.playSe({
                    name: ALLY_READY_SE || 'Cursor2',
                    volume: ALLY_READY_SE ? 90 : 45,
                    pitch: 100,
                    pan: 0
                });
            }
            this._lastFull[a._actorId] = isFull;
        }
    };

    Window_PartyStatus.prototype.refresh = function() {
        this.contents.clear();
        this._rowSprites.forEach(function(row) {
            row.lastStatusKey = '';
            row.lastQueueRank = -1;
        });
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
        // Body tiles are ACTION_BODY_W wide; repeats must cover text
        // plus one pad at each end. Dividing by a smaller usable
        // width inflated every label by ~2 tiles of empty gap.
        var textW = dogicaTextWidth(this._label, ACTION_NODE_FONT_SZ);
        return Math.max(1, Math.ceil((textW + ACTION_TEXT_PAD_X * 2) / ACTION_BODY_W));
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
            jx = 0;
            jy = Math.sin((1 - vDecay) * Math.PI) * 3;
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
        var eased = 1 - Math.pow(1 - p, 3);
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
        var textW = dogicaTextWidth(text, FONT_SIZE_TOOLTIP);
        var boxW = Math.max(40, textW + 16);
        var boxH = Math.max(24, FONT_SIZE_TOOLTIP + 10);

        if (bmp.width !== boxW || bmp.height !== boxH) {
            bmp = new Bitmap(boxW, boxH);
            this._tooltipBmp = bmp;
            this._tooltipSpr.bitmap = bmp;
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
        this.addChild(this._bossHpGauge        = new Sprite_BossHpGauge());
        this.addChild(this._announcementBanner = new Sprite_AnnouncementBanner());
        this.addChild(this._comboFloating      = new Sprite_ComboFloating());
        this.addChild(this._partyStatusWindow  = new Window_PartyStatus());
    };

    var _BUI_Scene_Battle_createBattlerSprites = Scene_Battle.prototype.createBattlerSprites;
    Scene_Battle.prototype.createBattlerSprites = function() {
        _BUI_Scene_Battle_createBattlerSprites.call(this);
        this._turnEdgeSnake = new Sprite_BattlerEdgeSnake();
        this._turnEdgeSnake.setSnakeColors(EDGE_SNAKE_HEAD_RGB, EDGE_SNAKE_TAIL_RGB);
        this._turnEdgeSnakeAttachedTo = null;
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
        var turnBattler = (actor && this._phase !== 'end' &&
            (!actor.isAlive || actor.isAlive()) &&
            (!actor.hasFled || !actor.hasFled())) ? actor : null;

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

        this._updateTurnEdgeSnake(turnBattler);
    };


    Scene_Battle.prototype._ensureEnemyTargetDimState = function(sprite) {
        if (!sprite) return null;
        if (!sprite._enemyTargetDimState) {
            sprite._enemyTargetDimState = {
                wasDimmed: false,
                satCache: { lastSat: null },
                satFilter: createDesaturateFilter(sprite)
            };
        }
        return sprite._enemyTargetDimState;
    };

    Scene_Battle.prototype._updateEnemyTargetDimming = function() {
        var pool = this._targetPool || [];
        var selectingEnemy = pool.some(function(t) {
            return t && t.isEnemy && t.isEnemy();
        });
        var selected = [];
        if (selectingEnemy) {
            selected = this._targetAllMode ? pool :
                [pool[this._targetIndex]].filter(Boolean);
        }
        var enemies = ($gameTroop && $gameTroop.members) ? $gameTroop.members() : [];
        for (var i = 0; i < enemies.length; i++) {
            var enemy = enemies[i];
            var sp = (enemy && this._spriteFor) ? this._spriteFor(enemy) : null;
            if (!sp || sp._deathStarted) continue;
            var state = this._ensureEnemyTargetDimState(sp);
            var shouldDim = !!(selectingEnemy && enemy.isAlive() &&
                selected.indexOf(enemy) < 0);
            applyFilterSaturation(state.satFilter, state.satCache,
                shouldDim ? 0.72 : 0);
            if (shouldDim) {
                sp.tint = 0x8a8a8a;
                if (!state.wasDimmed && sp._scanlinePhase !== 'hidden' && sp.opacity > 0) {
                    sp.opacity = Math.max(0, Math.min(255, Math.round(sp.opacity * 0.55)));
                }
                state.wasDimmed = true;
            } else {
                if (sp.tint === 0x8a8a8a) sp.tint = 0xFFFFFF;
                if (state.wasDimmed && sp._scanlinePhase !== 'hidden' && sp.opacity > 0) {
                    sp.opacity = Math.max(0, Math.min(255, Math.round(sp.opacity / 0.55)));
                }
                state.wasDimmed = false;
            }
        }
    };

    Scene_Battle.prototype._updateTurnEdgeSnake = function(turnBattler) {
        if (!this._turnEdgeSnake) return;

        var targetSprite = (turnBattler && this._spriteFor) ? this._spriteFor(turnBattler) : null;
        if (!turnBattler || !targetSprite) {
            this._turnEdgeSnake.visible = false;
            this._turnEdgeSnake.resetTrail();
            if (this._turnEdgeSnake.parent) {
                this._turnEdgeSnake.parent.removeChild(this._turnEdgeSnake);
            }
            this._turnEdgeSnakeAttachedTo = null;
            return;
        }

        if (this._turnEdgeSnakeAttachedTo !== targetSprite || this._turnEdgeSnake.parent !== targetSprite) {
            if (this._turnEdgeSnake.parent) {
                this._turnEdgeSnake.parent.removeChild(this._turnEdgeSnake);
            }
            targetSprite.addChild(this._turnEdgeSnake);
            this._turnEdgeSnakeAttachedTo = targetSprite;
            this._turnEdgeSnake.resetTrail();
        }

        this._turnEdgeSnake.setSnakeColors(EDGE_SNAKE_HEAD_RGB, EDGE_SNAKE_TAIL_RGB);
        this._turnEdgeSnake.updateSnake(targetSprite, true, true);
    };

    var _BUI_Scene_Battle_update = Scene_Battle.prototype.update;
    Scene_Battle.prototype.update = function() {
        _BUI_Scene_Battle_update.call(this);
        this._updateAllyTurnHighlightAndDimming();
        this._updateEnemyTargetDimming();
    };

    window.Window_TPGauge           = Window_TPGauge;
    window.Sprite_BossHpGauge       = Sprite_BossHpGauge;
    window.BattleHUDPreview = function(actor, kind, delta, frames) {
        var scene = (typeof SceneManager !== 'undefined') ? SceneManager._scene : null;
        if (scene && scene._partyStatusWindow) {
            scene._partyStatusWindow.previewGauge(actor, kind, delta, frames);
        }
    };
    window.Sprite_AnnouncementBanner  = Sprite_AnnouncementBanner;
    window.Sprite_ComboFloating     = Sprite_ComboFloating;
    window.Sprite_AllyBar           = Sprite_AllyBar;
    window.Sprite_AllyPortrait      = Sprite_AllyPortrait;
    window.Window_PartyStatus       = Window_PartyStatus;
    window.Sprite_DiamondActionNode = Sprite_DiamondActionNode;
    window.Window_BattleCommand     = Window_BattleCommand;
    window.Sprite_BattlerEdgeSnake  = Sprite_BattlerEdgeSnake;
})();