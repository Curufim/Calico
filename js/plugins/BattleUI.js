/*:
 * @plugindesc v1.9.3 Battle UI: TP gauge, integrated actor plates, boss HP gauge, announcement banner, combo counter, diamond action menu, hover tooltips, and ally highlight/dimming.
 * @author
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
 * Actor note $portrait:<name> loads img/faces/<name>.png; at low HP
 * (30% or below, alive) it crossfades to img/faces/<name>_hurt.png
 * when present, otherwise the normal portrait remains.
 * Boss HP reveal duration/SE are top-of-code vars
 * BOSS_HP_REVEAL_SECONDS and BOSS_HP_REVEAL_SE.
 * The announcement banner shows "choose target" for the full duration of
 * party target selection. Pairs with BattleSubMenu.js and requires
 * BattleEngine.js. Requires DoctrineCore.js loaded before it;
 * load fails with a clear error when DoctrineCore is absent.
 */
(function() {
    'use strict';

    if (!window.DoctrineCore) {
        throw new Error('BattleUI.js requires DoctrineCore.js loaded before it (window.DoctrineCore missing).');
    }
    var DoctrineCore = window.DoctrineCore;

    var params = PluginManager.parameters('BattleUI');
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
    function screenWidth() {
        return Graphics.width || 960;
    }

    function screenHeight() {
        return Graphics.height || 540;
    }
    var BATTLE_SPRITE_DIR = 'img/battleui/';
    var SHARED_SPRITE_DIR = 'img/shared/';

    // Boss HP reveal tuning. Duration is authored in seconds;
    // set BOSS_HP_REVEAL_SE.name to '' for a silent reveal.
    var BOSS_HP_REVEAL_SECONDS = 5;
    var BOSS_HP_REVEAL_FRAMES = Math.max(1,
        Math.round(BOSS_HP_REVEAL_SECONDS * 60));
    var BOSS_HP_REVEAL_SE = {
        name: 'Darkness1',
        volume: 65,
        pitch: 85,
        pan: 0
    };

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

    // Bottom HUD layout: party plates bottom-left, stacked.
    // Plate span: portrait 48 + gauges to x353 (see row layout).
    // PARTY_H / PARTY_Y / PARTY_ROW_H are derived from the gauge
    // and status-icon geometry below (after STATUS_ICON_SIZE).
    var PARTY_X = 18;
    var PARTY_W = 215;
    var PARTY_MAX_MEMBERS = 3;

    var CMD_W = 220;
    var CMD_H = 168;
    var BOT_H = CMD_H;

    // Diamond action menu positioning: bottom-right ring per the
    // rearrangement screenshot (Attack top, Magic left, Special
    // right, Items bottom). Actions retain their original places
    // on the compass cardinals; the compass is a layer behind
    // them and the long needle is a layer above them. With the
    // shipped params the ring center is 700,437 with radii
    // 64x56: Attack anchor 700,381, Magic 636,437, Special
    // 764,437, Items 700,493.
    var DIAMOND_CENTER_X = Number(params['Diamond Center X'] || 480);
    var DIAMOND_CENTER_Y = Number(params['Diamond Center Y'] || 450);
    var DIAMOND_RADIUS_X = Number(params['Diamond Radius X'] || 64);
    var DIAMOND_RADIUS_Y = Number(params['Diamond Radius Y'] || 48) + 8;
    var DIAMOND_OFFSET_X = 240;
    var DIAMOND_OFFSET_Y = -13;

    var ACTION_MENU_FILE     = 'actionmenu';
    var ACTION_BODY_W        = 24;
    var ACTION_BORDER_W      = 8;
    var ACTION_SPRITE_H      = 32;
    var ACTION_TEXT_INNER_W  = 18;
    var ACTION_TEXT_PAD_X    = 3;
    var ACTION_NODE_FONT_SZ  = 15;
    var ACTION_TEXT_OFFSET_Y = 0;
    var FONT_SIZE_TOOLTIP    = 14;
    var TOOLTIP_HOVER_FRAMES = 60;

    var COMPASS_FILE                 = 'compass';
    var COMPASS_SIZE                 = 128;
    var COMPASS_POINTER_FILE         = 'compass_pointer';
    // Needle authored 28x88: tip reaches 68px from the pivot
    // (past the 64px compass radius), tail extends 19px behind it.
    // Anchor Y is the pivot row, so rotation is about compass center.
    var COMPASS_POINTER_W            = 28;
    var COMPASS_POINTER_H            = 88;
    var COMPASS_POINTER_PIVOT_Y      = 68;
    var ESCAPE_HINT_H                = 16;
    var ESCAPE_HINT_OFFSET_Y         = 24;

    var EMPTY_FRAME_FILE = 'empty_icon_frame';

    // Portrait frame 61x70, portrait 52x56 centered inside.
    // Gauges sit 2px right of the frame (OP gap order; gauges
    // move right, not left, so the frame-to-gauge gap grows).
    var FRAME_W           = 61;
    var GAUGE_X           = FRAME_W + 2; // 2px frame-to-gauge gap
    var FRAME_H           = 70;
    var PORTRAIT_W        = 52;
    var PORTRAIT_H        = 56;
    var PORTRAIT_SIZE     = 48;
    var PORTRAIT_SCALE_X  = 1.0;
    var PORTRAIT_SCALE_Y  = 1.0;
    var PORTRAIT_OFFSET_X = -1;
    var PORTRAIT_OFFSET_Y = -3;
    var GAUGE_OVERLAP_PX  = 1;

    // Gauge sizes (sprite HUD): HP 144x17 sprite gauge, action
    // 128x15 sprite gauge directly below, left edges aligned. Mana is
    // stars above HP, not a bar.
    var BAR_HP_W        = 144;
    var BAR_HP_H        = 17;
    var BAR_ACT_W       = 128;
    var BAR_ACT_H       = 15;
    // Mana stars 12px + 1px gap above HP; HP/action no gap.
    var BAR_HP_OFFSET_Y = 13;
    var BAR_GAP_Y       = 0;
    var MANA_STAR_SIZE  = 12;
    var MANA_STAR_PITCH = 14;
    var MANA_STAR_MAX   = 7;
    // HP/MP fills use the shared DoctrineCore palettes at their
    // original vivid shades (OP revert of the desaturated set):
    // hp ['#ee7c91', '#df4d67', '#5e1a26'],
    // mp ['#91f4fa', '#32e1ec', '#19545b'].
    var BAR_HP_PALETTE  = DoctrineCore.gauge.palettes.hp;
    var BAR_MP_PALETTE  = DoctrineCore.gauge.palettes.mp;

    // Gauge motion & pulse tuning
    var BAR_LERP_SPEED        = 0.18;
    var BAR_TRAIL_LERP_SPEED  = 0.06;
    var BAR_TRAIL_HOLD_FRAMES = 14;
    var BAR_TRAIL_OPACITY     = 130;
    var LOW_HP_PULSE_SPEED    = 0.10;
    var LOW_HP_OPACITY_DELTA  = 35;
    var HURT_PORTRAIT_FADE_FRAMES = 12; // 200ms standard transition

    // Action gauge soft flow: two translucent sine bands travel
    // left-to-right inside the fill (pre-rendered tiles on
    // TilingSprites, no per-frame redraw), speed rising near full
    // and stronger while casting; leading-edge glow pulses.
    // Full-charge falling particles removed (OP order).
    var ACTION_FLOW_TILE_W    = 64;
    // action_bar_full.png visible alpha bounds inside its
    // 128x15 canvas. Flow/glow stay inside this exact rect,
    // intersected with the fill sprite's current clip width.
    var ACTION_FILL_X = 7;
    var ACTION_FILL_Y = 5;
    var ACTION_FILL_W = 113;
    var ACTION_FILL_H = 4;
    var ACTION_FLOW_BASE_SPEED = 0.35; // px/frame
    var ACTION_FLOW_NEAR_FULL  = 1.10; // added at ratio 1 (cubed)
    var ACTION_FLOW_CAST_MULT  = 2.2;
    var _actionFlowTileCache = {};
    function actionFlowTile(height, phase) {
        var key = height + '|' + phase;
        if (_actionFlowTileCache[key]) return _actionFlowTileCache[key];
        var bmp = new Bitmap(ACTION_FLOW_TILE_W, height);
        var ctx = bmp._context;
        var img = ctx.createImageData(ACTION_FLOW_TILE_W, height);
        for (var x = 0; x < ACTION_FLOW_TILE_W; x++) {
            var wave = (Math.sin((x / ACTION_FLOW_TILE_W) *
                Math.PI * 2 + phase) + 1) * 0.5;
            var band = Math.pow(wave, 2.2);
            for (var y = 0; y < height; y++) {
                var vMask = Math.sin(Math.PI * (y + 0.5) / height);
                var i = (y * ACTION_FLOW_TILE_W + x) * 4;
                img.data[i] = 255; img.data[i + 1] = 255;
                img.data[i + 2] = 255;
                img.data[i + 3] = Math.round(255 * band * vMask);
            }
        }
        ctx.putImageData(img, 0, 0);
        bmp._setDirty();
        _actionFlowTileCache[key] = bmp;
        return bmp;
    }
    var _actionGlowBmp = null;
    function actionGlowBitmap(height) {
        if (_actionGlowBmp && _actionGlowBmp.height === height) {
            return _actionGlowBmp;
        }
        var bmp = new Bitmap(18, height);
        var ctx = bmp._context;
        var grad = ctx.createRadialGradient(9, height / 2, 0.5,
            9, height / 2, 9);
        grad.addColorStop(0, 'rgba(255,255,255,0.95)');
        grad.addColorStop(0.45, 'rgba(255,255,255,0.38)');
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 18, height);
        bmp._setDirty();
        _actionGlowBmp = bmp;
        return bmp;
    }
    var RATIO_EPSILON         = 0.001;

    // Status icons below action gauge at 24x24 (OP order; 32 was
    // too large, 16 too small). Cap 4 per page: span 4*24 + 3*2 = 102px. Overflow states
    // page-flip: current page hides, overflow page shows, repeat.
    var STATUS_ICON_SIZE = 24;
    var STATUS_ICON_GAP  = 2;
    var STATUS_OFFSET_X  = 0;
    var STATUS_OFFSET_Y  = 2;
    var STATUS_MAX_ICONS = 4;
    var STATUS_PAGE_FRAMES = 120;

    // Party row geometry (container-relative): mana stars 0..12,
    // HP 13..30, action 30..45, status row 47..71. Frame 61x70
    // at x0, gauges/status/mana at x63 (2px gap), HP ends x207.
    // Row pitch 74 = content 71 + 3 gap between party member
    // panels (OP order 2026-12-23, +1px). Window 215 wide
    // (contents 207 = HP right edge), height 227. Screen HP
    // right edge 225, 243 at full active slide: clear of the
    // diamond menu (Magic anchor x636, label extends left to
    // ~560) and the centered command window (x370..590).
    // Current-turn panel slides right (OP order 2026-12-24:
    // 18px, up from 6px) over 16f easeOutCubic (S1/S20,
    // between S19 standard 12f and emphasis 24f), interruptible
    // from the current amount (S5); the slide replaces the
    // former yellow snake around the portrait frame.
    var PARTY_ROW_CONTENT_H = BAR_HP_OFFSET_Y + BAR_HP_H + BAR_GAP_Y +
        BAR_ACT_H + STATUS_OFFSET_Y + STATUS_ICON_SIZE;
    var PARTY_ROW_H = PARTY_ROW_CONTENT_H + 3;
    var PARTY_H = 4 + (PARTY_MAX_MEMBERS - 1) * PARTY_ROW_H +
        PARTY_ROW_CONTENT_H + 4;
    var PARTY_ACTIVE_SLIDE_X = 18;
    var PARTY_ACTIVE_SLIDE_FRAMES = 16;

    var HUD_REVEAL_FADE_SPEED = 12;
    var _hudRevealAlpha = 0;

    var REQUIRED_BATTLE_PLUGINS = [
        { name: 'BattleEngine', beforeUI: true },
        'BattleDeathAnim',
        'BattleDashFX',
        'BattleSprite',
        'BattleEnemyRule',
        'BattleEnemyAI',
        'BattleSubMenu',
        'BattleStatus',
        'BattleDamage',
        'BattleEnemyHealth',
        'BattleTarget',
        'BattleBack',
        'BattleTransition',
        'BattleEndScreen'
    ];

    function validateRequiredBattlePlugins() {
        var errors = [];
        var battleUIIndex = -1;
        if (typeof $plugins === 'undefined' || !Array.isArray($plugins)) {
            errors.push('plugin registry is unavailable');
        } else {
            for (var i = 0; i < $plugins.length; i++) {
                if ($plugins[i] && $plugins[i].name === 'BattleUI') {
                    battleUIIndex = i;
                }
            }
            for (var j = 0; j < REQUIRED_BATTLE_PLUGINS.length; j++) {
                var requirement = REQUIRED_BATTLE_PLUGINS[j];
                var name = typeof requirement === 'string'
                    ? requirement : requirement.name;
                var found = false;
                var enabled = false;
                var index = -1;
                for (var k = 0; k < $plugins.length; k++) {
                    if ($plugins[k] && $plugins[k].name === name) {
                        found = true;
                        enabled = !!$plugins[k].status;
                        index = k;
                        break;
                    }
                }
                if (!found) {
                    errors.push(name + ' is missing');
                } else if (!enabled) {
                    errors.push(name + ' is disabled');
                } else if (battleUIIndex >= 0) {
                    if (requirement.beforeUI && index >= battleUIIndex) {
                        errors.push(name + ' must load before BattleUI');
                    } else if (typeof requirement === 'string' &&
                            index <= battleUIIndex) {
                        errors.push(name + ' must load after BattleUI');
                    }
                }
            }
        }

        if (errors.length > 0) {
            throw new Error(
                '[BattleUI] Required battle plugin contract failed:\n- ' +
                errors.join('\n- ')
            );
        }
    }

    validateRequiredBattlePlugins();

    // Open/close transition & mode tint tuning
    var PAGE_TRANS_SPEED = 0.085;
    var PAGE_SLIDE_X     = 24;
    var MODE_TINT_LERP   = 0.24;

    // Compass dial & needle motion tuning. Drift is zero: the
    // cardinal gems must stay aligned with the four action options.
    var COMPASS_DRIFT_SPEED       = 0;
    var COMPASS_BREATHE_SPEED     = 0.04;
    var COMPASS_BREATHE_MIN_ALPHA = 215;
    var COMPASS_BREATHE_MAX_ALPHA = 255;

    var POINTER_ROT_LERP       = 0.38;
    // Nudge/recoil scale the needle about its center pivot instead
    // of translating it, so the pivot never leaves compass center.
    var POINTER_NUDGE_SCALE    = 0.06;
    var POINTER_NUDGE_FRAMES   = 6;
    var POINTER_CONFIRM_RECOIL = 0.05;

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
    var NODE_UNSELECTED_TINT     = 0xc1d0da;
    var NODE_DISABLED_TINT       = 0x687f97;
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
    var CONFIRM_FLASH_COLOR = 'rgba(253,233,197,0.85)';
    // N43: node hit area is the visual node bounds
    // (getFocusBounds, current x/y/scale) plus this pad. Pad 4
    // keeps node hit boxes disjoint at shipped geometry and
    // clear of the Escape hint (Items bottom 509 + 4 = 513,
    // hint top 515).
    var NODE_HIT_PAD_X      = 4;
    var NODE_HIT_PAD_Y      = 4;

    // K3: flee key. F is unmapped in stock MV and unused by battle
    // plugins; diamond shows an Escape hint while escape is allowed.
    if (typeof Input !== 'undefined' && Input.keyMapper && !Input.keyMapper[70]) {
        Input.keyMapper[70] = 'flee';
    }

    var NODE_ACCENTS = {
        attack:  { rgb: [248, 136, 99],  hint: 'Standard strike' },
        magic:   { rgb: [102, 184, 249],  hint: 'Cast elemental magic' },
        special: { rgb: [247, 182, 67],  hint: 'Unleash Limit' },
        items:   { rgb: [116, 220, 152], hint: 'Use an item from bag' },
        escape:  { rgb: [195, 210, 219], hint: 'Escape battle (F)' }
    };

    // Turn-owner edge-glow snake (DoctrineCore contour snake, two
    // opposite snakes). Target snakes are created in BattleTarget:
    // red enemies, green allies.
    var EDGE_SNAKE_LENGTH    = 24;
    var EDGE_SNAKE_SPEED     = 2.0;
    var EDGE_SNAKE_THICKNESS = 2;
    var EDGE_SNAKE_HEAD_RGB  = [255, 242, 92]; // vivid yellow: taking turn
    var EDGE_SNAKE_TAIL_RGB  = [255, 190, 0];

    // Dimmed / desaturated state for unselected allies during an ally's turn
    var ALLY_DIM_FACTOR     = 0.9;
    var ALLY_DIM_OPACITY    = Math.round(255 * ALLY_DIM_FACTOR);
    var ALLY_DIM_DESAT      = 0.35;
    var ALLY_DIM_TINT       = 0xdfe5e9;
    var ALLY_DIM_LERP_SPEED = 0.25;
    // Target selection: caster + preselected/hovered target(s) stay
    // full; every other battler on both sides takes the strong dim
    // formerly applied only to non-selected enemies.
    var TARGET_DIM_FACTOR   = 170 / 255;
    var TARGET_DIM_OPACITY  = 170;
    var TARGET_DIM_DESAT    = 0.80;
    var TARGET_DIM_TINT     = 0x8a8a8a;

    // Selector phases 1-4: participant/dimming, turn-ownership,
    // target-selection, boss, gauge, status, command, preview,
    // announcement, combo, and escape interpretation lives in
    // BattleEngine. BattleUI consumes the resulting presentation
    // facts, sends command input as intents, and owns only layout,
    // animation, opacity/desaturation values, and rendering.
    function requireBattlePresentationSelector() {
        if (!window.BattlePresentationSelector ||
                typeof BattlePresentationSelector.select !== 'function' ||
                typeof BattlePresentationSelector.battler !== 'function' ||
                typeof BattlePresentationSelector.dispatchInputIntent !==
                    'function') {
            throw new Error('[BattleUI] BattlePresentationSelector ' +
                'is required; BattleEngine must load before BattleUI.');
        }
        return BattlePresentationSelector;
    }

    function battlePresentation(scene) {
        return requireBattlePresentationSelector().select(scene);
    }

    function battlerPresentation(battler) {
        return requireBattlePresentationSelector().battler(battler);
    }

    function dispatchBattleInputIntent(scene, intent) {
        return BattlePresentationSelector.dispatchInputIntent(
            scene, intent);
    }

    function targetDimContext(scene) {
        return battlePresentation(scene).participantDimming;
    }

    function isTargetDimParticipant(ctx, battler) {
        return BattlePresentationSelector.isParticipant(ctx, battler);
    }

    // Compatibility for BattleEnemyHealth/PixieBattle consumers.
    // New presentation code should consume BattlePresentationSelector
    // facts directly; these aliases preserve existing behavior while
    // later selector phases migrate remaining consumers.
    window.BattleTargetDimContext = targetDimContext;
    window.BattleTargetDimParticipant = isTargetDimParticipant;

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
        var scene = (typeof SceneManager !== 'undefined') ?
            SceneManager._scene : null;
        return battlePresentation(scene).comboTotal;
    }

    function updateHudRevealAlpha() {
        var scene = (typeof SceneManager !== 'undefined') ?
            SceneManager._scene : null;
        var ready = battlePresentation(scene).introRevealDone;
        if (!ready) {
            _hudRevealAlpha = 0;
        } else if (_hudRevealAlpha < 255) {
            _hudRevealAlpha = Math.min(255, _hudRevealAlpha + HUD_REVEAL_FADE_SPEED);
        }
        return _hudRevealAlpha;
    }

    function getBarSize(kind) {
        if (kind === 'action') return { w: BAR_ACT_W, h: BAR_ACT_H };
        return { w: BAR_HP_W, h: BAR_HP_H };
    }
    function hexToTint(hex) {
        return parseInt(String(hex).replace('#', ''), 16);
    }

    function getActorPortraitName(actor) {
        return battlerPresentation(actor).portraitName;
    }

    // Optional hurt art deliberately bypasses ImageManager's cache:
    // a missing _hurt file in that cache makes ImageManager.isReady()
    // throw and stalls transition readiness. Direct Bitmap.load
    // keeps the failure local to this portrait (normal-face fallback).
    var _hurtPortraitCache = {};
    function loadHurtPortrait(name) {
        if (!name) return null;
        if (!_hurtPortraitCache[name]) {
            var bmp = Bitmap.load('img/faces/' + encodeURIComponent(name + '_hurt') + '.png');
            bmp.smooth = true;
            _hurtPortraitCache[name] = bmp;
        }
        return _hurtPortraitCache[name];
    }

    function portraitBitmapReady(bmp) {
        return !!(bmp && bmp.isReady && bmp.isReady() &&
            !(bmp.isError && bmp.isError()) &&
            bmp.width > 0 && bmp.height > 0);
    }

    // Filter-area bounds for empty container sprites. Shipped PIXI
    // Sprite.getBounds measures only the sprite's own texture frame
    // and ignores children; a bitmap-less container (party plate
    // portrait/mana/HP-bar, diamond node) therefore reports 0x0.
    // WebGLFilterManager
    // uses getBounds as the filter area, so attaching the
    // DoctrineCore desaturation filter to such a container rendered
    // every child into a 0x0 filter texture: unselected diamond
    // options and non-turn party plates vanished, while the
    // selected/active one (desaturation 0, filter detached) stayed
    // visible. Override getBounds on those containers with the
    // recursive union of visible descendant leaf bounds so the
    // filter area covers the whole plate/node (S10: dimmed state
    // stays legible; S15: area stays element-sized, not fullscreen).
    function collectLeafBounds(node, acc) {
        if (!node || node.visible === false) return;
        var frame = node.texture && node.texture.frame;
        if (frame && frame.width > 0 && frame.height > 0 &&
                typeof PIXI !== 'undefined' && PIXI.Sprite) {
            var b = PIXI.Sprite.prototype.getBounds.call(node);
            var bx1 = Math.min(b.x, b.x + b.width);
            var bx2 = Math.max(b.x, b.x + b.width);
            var by1 = Math.min(b.y, b.y + b.height);
            var by2 = Math.max(b.y, b.y + b.height);
            // Shipped PIXI (2.2.9) Sprite.getBounds takes the
            // absolute value of a negative world scale in its
            // axis-aligned branch, so a flipped sprite (diamond
            // left cap, scale.x = -1, anchor 0) reports bounds
            // mirrored to the wrong side of its origin: the cap
            // renders at [tx - width, tx] but reports
            // [tx, tx + width]. The filter area then starts
            // inside the cap and clips its left edge while the
            // node is unselected/desaturated (selected nodes
            // detach the filter, so hover looked correct).
            // Mirror the reported interval back around the
            // world origin on any negative axis. The rotated
            // branch (b/c nonzero) already uses true corners.
            var wt = node.worldTransform;
            if (wt && wt.b === 0 && wt.c === 0) {
                if (wt.a < 0) {
                    var mx1 = 2 * wt.tx - bx2;
                    bx2 = 2 * wt.tx - bx1;
                    bx1 = mx1;
                }
                if (wt.d < 0) {
                    var my1 = 2 * wt.ty - by2;
                    by2 = 2 * wt.ty - by1;
                    by1 = my1;
                }
            }
            if (bx2 > bx1 && by2 > by1) {
                if (bx1 < acc.minX) acc.minX = bx1;
                if (by1 < acc.minY) acc.minY = by1;
                if (bx2 > acc.maxX) acc.maxX = bx2;
                if (by2 > acc.maxY) acc.maxY = by2;
            }
        }
        var kids = node.children || [];
        for (var i = 0; i < kids.length; i++) {
            collectLeafBounds(kids[i], acc);
        }
    }

    function installFilterBounds(sprite) {
        if (!sprite || sprite._battleUiUnionBounds) return;
        sprite._battleUiUnionBounds = true;
        sprite.getBounds = function() {
            var acc = { minX: Infinity, minY: Infinity,
                        maxX: -Infinity, maxY: -Infinity };
            collectLeafBounds(this, acc);
            var rect;
            if (acc.maxX > acc.minX && acc.maxY > acc.minY) {
                // Integer-snap (N60): fractional bounds oscillate
                // with animated leaf scale (mana-star glow), and
                // PIXI resamples the whole filtered row at that
                // sub-pixel offset each frame: gauge flicker on
                // dimmed rows. Floor min / ceil max, 2px pad.
                var snapMinX = Math.floor(acc.minX);
                var snapMinY = Math.floor(acc.minY);
                rect = { x: snapMinX - 2, y: snapMinY - 2,
                         width: Math.ceil(acc.maxX) - snapMinX + 4,
                         height: Math.ceil(acc.maxY) - snapMinY + 4 };
            } else {
                rect = { x: 0, y: 0, width: 0, height: 0 };
            }
            if (typeof PIXI !== 'undefined' && PIXI.Rectangle) {
                return new PIXI.Rectangle(rect.x, rect.y,
                    rect.width, rect.height);
            }
            return rect;
        };
    }

    // Desaturation via DoctrineCore.state, applied only on amount
    // change (discrete amounts; identity filter never attached).
    // Canvas fallback tone is cleared explicitly on return to 0.
    function applyDesaturation(sprite, cache, amount) {
        if (!sprite || !cache || cache.lastSat === amount) return;
        cache.lastSat = amount;
        cache.filter = DoctrineCore.state.setDesaturation(
            sprite, amount, cache.filter);
        if (amount <= 0.001 && !cache.filter) {
            DoctrineCore.state.clearDesaturation(sprite);
        }
    }

    var BAR_ASSETS = {
        hp: {
            empty: DoctrineCore.skin.load(BATTLE_SPRITE_DIR, 'health_bar_empty'),
            full:  DoctrineCore.skin.load(BATTLE_SPRITE_DIR, 'health_bar_full')
        },
        manaStar: DoctrineCore.skin.load(BATTLE_SPRITE_DIR, 'mana_star'),
        numerals: DoctrineCore.skin.load(BATTLE_SPRITE_DIR, 'numerals'),
        readyDiamond: DoctrineCore.skin.load(BATTLE_SPRITE_DIR, 'ready_diamond'),
        actionDiamond: DoctrineCore.skin.load(BATTLE_SPRITE_DIR, 'action_bar_diamond'),
        action: {
            empty: DoctrineCore.skin.load(BATTLE_SPRITE_DIR, 'action_bar_empty'),
            full:  DoctrineCore.skin.load(BATTLE_SPRITE_DIR, 'action_bar_full')
        }
    };

    window.BattleHUDSprites = BAR_ASSETS;

    // HP segment overlays (damage preview, impact flash, gain
    // edge) are tinted copies of health_bar_full.png alpha, not
    // solid rectangles: most of the 144x17 sprite is transparent
    // (visible fill is a thin band), so a rectangular segment
    // paints far outside the gauge. Mask bitmaps are cached per
    // color and rebuilt if the source bitmap object changes.
    var _hpMaskCache = {};
    function hpAlphaMaskBitmap(color) {
        var source = BAR_ASSETS.hp.full;
        if (!source || !source.isReady || !source.isReady() ||
                source.width <= 0 || source.height <= 0) {
            return null;
        }
        var cached = _hpMaskCache[color];
        if (cached && cached.source === source) return cached.bitmap;
        var bmp = new Bitmap(source.width, source.height);
        var ctx = bmp._context;
        if (!ctx) return null;
        ctx.save();
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, source.width, source.height);
        ctx.globalCompositeOperation = 'destination-in';
        var sourceImage = source._canvas || source._image;
        if (!sourceImage) {
            ctx.restore();
            return null;
        }
        ctx.drawImage(sourceImage, 0, 0);
        ctx.restore();
        bmp._setDirty();
        _hpMaskCache[color] = { source: source, bitmap: bmp };
        return bmp;
    }
    window.BattleHUDHpAlphaMaskBitmap = hpAlphaMaskBitmap;
    var EMPTY_ICON_FRAME_BMP  = DoctrineCore.skin.load(SHARED_SPRITE_DIR, EMPTY_FRAME_FILE);
    var ACTION_MENU_SHEET_BMP = DoctrineCore.skin.load(BATTLE_SPRITE_DIR, ACTION_MENU_FILE);
    var COMPASS_BMP           = DoctrineCore.skin.load(BATTLE_SPRITE_DIR, COMPASS_FILE);
    var COMPASS_POINTER_BMP   = DoctrineCore.skin.load(BATTLE_SPRITE_DIR, COMPASS_POINTER_FILE);
    var ACTION_ICON_BMPS = {
        1: DoctrineCore.skin.load(BATTLE_SPRITE_DIR, 'actionmenu_icon1'),
        2: DoctrineCore.skin.load(BATTLE_SPRITE_DIR, 'actionmenu_icon2'),
        3: DoctrineCore.skin.load(BATTLE_SPRITE_DIR, 'actionmenu_icon3'),
        4: DoctrineCore.skin.load(BATTLE_SPRITE_DIR, 'actionmenu_icon4')
    };


    // ================================================================
    // Battle HUD shared helpers
    // ================================================================
    function hudQueueRank(battler) {
        return battlerPresentation(battler).queueRank;
    }

    // Actor panels read formation order top-to-bottom (slot
    // 1,2,3), matching Scene_PartyMenu formation column. The
    // selector owns roster interpretation; BattleUI only lays
    // out the resulting members.
    function formationMembers() {
        return requireBattlePresentationSelector().partyMembers();
    }

    function isBossEnemy(enemy) {
        return requireBattlePresentationSelector().isBoss(enemy);
    }

    function findBossEnemy() {
        return requireBattlePresentationSelector().findBoss();
    }
    window.BattleHUDQueueRank = hudQueueRank;
    window.BattleHUDIsBoss = isBossEnemy;
    window.BattleHUDFindBoss = findBossEnemy;

    // Upcoming-turn queue diamonds are normalized everywhere: yellow
    // diamond, black roman numeral (I/II/III), for party and enemy
    // alike. The party plate already draws DoctrineCore's
    // queueBitmap; the enemy charge gauge (BattleEngine, loaded
    // before BattleUI) drew a black diamond with yellow outline and
    // numeral for ranks II/III, so its pip draw is replaced here
    // with the same shared queueBitmap.
    if (window.Sprite_ChargeGauge &&
            !window.Sprite_ChargeGauge.prototype._battleUiQueueNormalized) {
        window.Sprite_ChargeGauge.prototype._battleUiQueueNormalized = true;
        window.Sprite_ChargeGauge.prototype._drawQueuePip = function(rank) {
            if (battlerPresentation(this._battler).isPixie) rank = 0;
            if (this._lastQueueRank === rank) return;
            this._lastQueueRank = rank;
            if (!this._queueSprite) return;
            if (rank > 0 && rank <= 3) {
                this._queueSprite.bitmap = BAR_ASSETS.numerals;
                this._queueSprite.setFrame((rank - 1) * 24, 0, 24, 24);
                this._queueSprite.visible = true;
            } else {
                this._queueSprite.visible = false;
            }
        };
    }

    var ACTION_SPEED_PALETTES = {
        normal: DoctrineCore.gauge.palettes.action,
        haste: DoctrineCore.gauge.palettes.haste,
        slow: DoctrineCore.gauge.palettes.slow
    };
    function actionSpeedState(battler) {
        return battlerPresentation(battler).speedState;
    }
    window.BattleHUDActionSpeedState = actionSpeedState;
    window.BattleHUDActionSpeedPalettes = ACTION_SPEED_PALETTES;

    // ================================================================
    // Window_TPGauge - fully rendered 880x11 gauge, wider than the
    // 816px boss HP bar and thinner than its height (15px), same
    // top-center position. Drawn in the shared gauge language
    // (skewed polygon, #262b44 track, banded fill, #5c3021 outline)
    // with a premium gold palette, segment diamonds, specular line
    // and procedural shimmer marking TP as a special resource.
    // No tp_empty / tp_full / flowshader sprite dependency.
    // ================================================================
    var TP_BAR_W = 880;
    var TP_BAR_H = 11;
    var TP_TOP_MARGIN = 4;
    var TP_PALETTE = DoctrineCore.gauge.palettes.tp;
    var TP_SHIMMER_SPEED = 1.6;

    function Window_TPGauge() { this.initialize.apply(this, arguments); }
    Window_TPGauge.prototype = Object.create(Window_Base.prototype);
    Window_TPGauge.prototype.constructor = Window_TPGauge;

    Window_TPGauge.prototype.initialize = function() {
        var x = Math.floor((screenWidth() - TP_BAR_W) / 2);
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

        var partyTp = requireBattlePresentationSelector().partyTp();
        var tp = partyTp.value;
        var newSeg = partyTp.segments;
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
        this.x = Math.floor((screenWidth() - TP_BAR_W) / 2) + shakeX;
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
        this._currentRatio =
            requireBattlePresentationSelector().partyTp().ratio;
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
        DoctrineCore.gauge.polygon(ctx, 0, 0, TP_BAR_W, TP_BAR_H, 4);
        ctx.fillStyle = '#262b44';
        ctx.fill();
        ctx.save();
        ctx.clip();
        ctx.fillStyle = 'rgba(92,48,33,0.55)';
        ctx.fillRect(0, TP_BAR_H - 2, TP_BAR_W, 2);
        ctx.fillStyle = 'rgba(252,228,187,0.10)';
        ctx.fillRect(0, 1, TP_BAR_W, 1);
        ctx.restore();

        // Trail (recent loss) under the fill.
        if (trailW > fillW) {
            this._fillPath(ctx, trailW + 4);
            ctx.save();
            ctx.clip();
            ctx.fillStyle = 'rgba(252,228,187,0.40)';
            ctx.fillRect(0, 0, TP_BAR_W, TP_BAR_H);
            ctx.fillStyle = 'rgba(120,36,8,0.45)';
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
                ctx.fillStyle = 'rgba(254,244,226,' + pulse.toFixed(3) + ')';
                ctx.fillRect(0, 0, (TP_BAR_W / 3) * segLevel, TP_BAR_H);
            }
            // Procedural flow: diagonal shimmer bands replacing the
            // old flowshader pattern scroll.
            ctx.fillStyle = 'rgba(244,244,244,0.16)';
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
            ctx.fillStyle = 'rgba(244,244,244,0.90)';
            ctx.fillRect(0, 2, fillW + 4, 1);
            ctx.restore();
        }

        // Segment dividers + diamond markers at the thirds; filled
        // gold once that segment is complete, dark with gold edge
        // before, so state reads without color alone.
        for (var seg = 1; seg <= 2; seg++) {
            var segX = Math.round((TP_BAR_W / 3) * seg);
            ctx.fillStyle = 'rgba(38,43,68,0.78)';
            ctx.fillRect(segX - 1, 1, 2, TP_BAR_H - 2);
            ctx.fillStyle = 'rgba(252,228,187,0.40)';
            ctx.fillRect(segX + 1, 1, 1, TP_BAR_H - 2);
            this._drawSegmentDiamond(ctx, segX, segLevel >= seg);
        }
        // End caps with terminal diamonds (left origin, right full).
        this._drawSegmentDiamond(ctx, 9, true);
        this._drawSegmentDiamond(ctx, TP_BAR_W - 9, segLevel >= 3);

        // Outline identical to the other gauges, plus a gold
        // pinstripe along the top edge for weight.
        DoctrineCore.gauge.polygon(ctx, 0.5, 0.5, TP_BAR_W - 1, TP_BAR_H - 1, 4);
        ctx.strokeStyle = '#5c3021';
        ctx.lineWidth = 2;
        ctx.stroke();
        DoctrineCore.gauge.polygon(ctx, 1.5, 1.5, TP_BAR_W - 3, TP_BAR_H - 3, 3);
        ctx.strokeStyle = 'rgba(38,43,68,0.9)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(245,166,27,0.65)';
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
                ctx.fillStyle = 'rgba(251,216,154,' + alpha + ')';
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
        DoctrineCore.diamond.draw(ctx, cx, cy, 4, 4,
            filled ? TP_PALETTE[0] : '#262b44',
            filled ? '#262b44' : TP_PALETTE[1], filled ? 2 : 1);
        if (filled) {
            DoctrineCore.diamond.draw(ctx, cx, cy, 1.8, 1.8,
                TP_PALETTE[1], null, 1);
        }
    };


    // ================================================================
    // Sprite_BossHpGauge — bosshp.png frame + bosshp_full.png fill,
    // top-center directly below the TP gauge
    // ================================================================
    var BOSS_HP_EMPTY_BMP = DoctrineCore.skin.load(BATTLE_SPRITE_DIR, 'bosshp');
    var BOSS_HP_FULL_BMP = DoctrineCore.skin.load(BATTLE_SPRITE_DIR, 'bosshp_full');
    // Boss stack at the sprite feet (OP order 2026-12-24),
    // mirroring regular enemies: status row (24px, cap 4,
    // paging; BattleEnemyHealth) above the hidden hearts row,
    // boss name (15px) below the status row and above the
    // enemy action gauge, ??/?? always beside the name on the
    // right (exact HP stays hidden).
    // Hearts row top = feet + BattleEnemyHealth 'Hearts Y
    // Offset' (plugins.js 3 at head; code fallback -4 mirrors
    // BattleEnemyHealth). Status bottom = hearts top - 2
    // (24 icon + 2 gap above hearts). Action gauge top = feet
    // + BattleEngine 'Gauge Offset Y' (plugins.js 18 at head;
    // code fallback 11 mirrors BattleEngine). The 15px name
    // row centers in the status-to-action gap. Shipped
    // geometry: status feet-23..+1, name feet+2..+17, action
    // gauge feet+18, hearts (hidden) feet+3..+15: no visible
    // overlap. Supersedes the N42 name-below-sprite placement.
    var _bossHeartsOffsetRaw = (typeof PluginManager !== 'undefined')
        ? PluginManager.parameters('BattleEnemyHealth')['Hearts Y Offset']
        : null;
    var BOSS_HEARTS_OFFSET_Y = _bossHeartsOffsetRaw
        ? Number(_bossHeartsOffsetRaw) : -4;
    if (isNaN(BOSS_HEARTS_OFFSET_Y)) BOSS_HEARTS_OFFSET_Y = -4;
    var _bossActionOffsetRaw = (typeof PluginManager !== 'undefined')
        ? PluginManager.parameters('BattleEngine')['Gauge Offset Y']
        : null;
    var BOSS_ACTION_OFFSET_Y = _bossActionOffsetRaw
        ? Number(_bossActionOffsetRaw) : 11;
    if (isNaN(BOSS_ACTION_OFFSET_Y)) BOSS_ACTION_OFFSET_Y = 11;
    var BOSS_STATUS_BOTTOM_Y = BOSS_HEARTS_OFFSET_Y - 2;
    var BOSS_NAME_Y_OFFSET = BOSS_STATUS_BOTTOM_Y + Math.max(0,
        (BOSS_ACTION_OFFSET_Y - BOSS_STATUS_BOTTOM_Y - 15) / 2);
    var BOSS_NAME_NUMERIC_GAP = 6;

    function Sprite_BossHpGauge() { this.initialize.apply(this, arguments); }
    Sprite_BossHpGauge.prototype = Object.create(Sprite.prototype);
    Sprite_BossHpGauge.prototype.constructor = Sprite_BossHpGauge;

    Sprite_BossHpGauge.prototype.initialize = function() {
        Sprite.prototype.initialize.call(this);
        this.x = Math.floor((screenWidth() - 816) / 2);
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
        this._nameSprite.visible = false;
        this.addChild(this._nameSprite);
        this._nameTextW = 0;

        // ??/?? beside the name (positioned per-frame in update
        // from the measured name width), always shown with it.
        this._numericSprite = new Sprite(new Bitmap(64, 15));
        this._numericSprite.visible = false;
        this.addChild(this._numericSprite);
        this._numericTextW = 0;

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

    Sprite_BossHpGauge.prototype._refreshText = function(bossFacts) {
        var name = bossFacts ? bossFacts.name : '';
        if (name !== this._lastName) {
            this._lastName = name;
            var bmp = this._nameSprite.bitmap;
            bmp.clear();
            bmp.fontSize = 12;
            bmp.textColor = '#f4f4f4';
            bmp.outlineColor = 'rgba(38,43,68,0.95)';
            bmp.outlineWidth = 3;
            this._nameTextW = Math.min(220,
                Math.ceil(bmp.measureTextWidth(name)));
            bmp.drawText(name, 0, 0, 220, 15, 'center');
            bmp._setDirty();
        }
        var numeric = bossFacts ? bossFacts.numericLabel : '';
        if (numeric !== this._lastNumeric) {
            this._lastNumeric = numeric;
            var nbmp = this._numericSprite.bitmap;
            nbmp.clear();
            nbmp.fontSize = 11;
            nbmp.textColor = '#f4f4f4';
            nbmp.outlineColor = 'rgba(38,43,68,0.95)';
            nbmp.outlineWidth = 3;
            this._numericTextW = Math.ceil(
                nbmp.measureTextWidth(numeric));
            nbmp.drawText(numeric, 0, 0, 64, 15, 'left');
            nbmp._setDirty();
        }
    };

    Sprite_BossHpGauge.prototype.update = function() {
        Sprite.prototype.update.call(this);
        var scene0 = (typeof SceneManager !== 'undefined') ?
            SceneManager._scene : null;
        var bossFacts = battlePresentation(scene0).boss;
        var boss = bossFacts.battler;
        var hudAlpha = updateHudRevealAlpha();
        if (!boss) {
            this.visible = false;
            this._boss = null;
            this._resetEntrance();
            return;
        }
        if (this._boss !== boss) {
            this._boss = boss;
            this._displayRatio = bossFacts.hpRatio;
            this._trailRatio = this._displayRatio;
            this._lastName = '';
            this._lastNumeric = '';
            this._resetEntrance();
        }
        // Entrance waits until the battle has settled: HUD reveal
        // complete and start/transition phase finished. Starting the
        // expansion at scene creation burned it behind the transition.
        var transitionActive = !!(window.BattleTransition &&
            BattleTransition.isActive && BattleTransition.isActive());
        var settled = hudAlpha >= 255 && !transitionActive &&
            bossFacts.revealReady;
        if (!settled) {
            this.visible = false;
            this._resetEntrance();
            return;
        }
        // Dramatic entrance staged over BOSS_HP_REVEAL_SECONDS
        // (OP order): center diamond flash + hairline, frame draws
        // outward from center, fill sweeps in behind a bright
        // leading edge, name fades/slides in; gauge y is fixed.
        // Purely presentational: battle flow and input never wait on
        // it, and boss death / battle end resets it with no residue.
        var ENTRANCE_FRAMES = BOSS_HP_REVEAL_FRAMES;
        if (this._entranceFrame < ENTRANCE_FRAMES) this._entranceFrame++;
        var ef = this._entranceFrame;
        this._entrance = Math.min(1, ef / ENTRANCE_FRAMES);
        if (!this._entranceSePlayed && ef >= 1) {
            this._entranceSePlayed = true;
            if (BOSS_HP_REVEAL_SE && BOSS_HP_REVEAL_SE.name) {
                AudioManager.playSe({
                    name: BOSS_HP_REVEAL_SE.name,
                    volume: BOSS_HP_REVEAL_SE.volume,
                    pitch: BOSS_HP_REVEAL_SE.pitch,
                    pan: BOSS_HP_REVEAL_SE.pan
                });
            }
        }
        function stageT(startRatio, lenRatio) {
            var t = (ef - ENTRANCE_FRAMES * startRatio) /
                Math.max(1, ENTRANCE_FRAMES * lenRatio);
            return t < 0 ? 0 : t > 1 ? 1 : t;
        }
        var frameEase = DoctrineCore.motion.easeOutCubic(
            stageT(20 / 180, 100 / 180));
        var sweepEase = DoctrineCore.motion.easeOutCubic(
            stageT(80 / 180, 80 / 180));
        var nameEase = DoctrineCore.motion.easeOutCubic(
            stageT(107 / 180, 67 / 180));
        // OP order: no vertical settle drift. The former
        // fractional sine offset (up to 1.5px, non-integer y)
        // made the gauge bob up/down and resample sub-pixel
        // before snapping to its settled row at entrance end
        // (S13). The gauge now holds its settled integer y for
        // the whole 5s reveal; frame/sweep/name staging above
        // is unchanged.
        this.visible = true;
        this.opacity = hudAlpha;
        this.y = TP_TOP_MARGIN + TP_BAR_H + 2;

        var target = bossFacts.hpRatio;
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
            fctx.fillStyle = '#262b44';
            fctx.fillRect(clipLeft, 0, clipW, 15);
            if (fillRight > clipLeft) {
                fctx.fillStyle = '#b82c46';
                fctx.fillRect(clipLeft, 5, fillRight - clipLeft, 5);
            }
            fctx.strokeStyle = '#5c3021';
            fctx.lineWidth = 2;
            fctx.strokeRect(clipLeft + 1, 1, Math.max(0, clipW - 2), 13);
            fctx.restore();
            fbmp._setDirty();
            this._fallbackSprite.visible = true;
        } else {
            this._fallbackSprite.visible = false;
        }
        this._refreshText(bossFacts);
        var scene = (typeof SceneManager !== 'undefined') ? SceneManager._scene : null;
        var bossSprite = (scene && scene._spriteFor) ? scene._spriteFor(boss) : null;
        // OP order 2026-12-24: boss HP gauge, name and ??/??
        // are never participant-dimmed (same rule as hearts and
        // the enemy action gauge); HUD reveal + entrance fades
        // are distinct and retained. ??/?? is always beside the
        // name, superseding the hover/target-only doto display;
        // exact boss HP stays hidden.
        this.opacity = hudAlpha;
        if (bossSprite) {
            var groupW = this._nameTextW + BOSS_NAME_NUMERIC_GAP +
                this._numericTextW;
            var groupLeft = Math.round(bossSprite.x - groupW / 2);
            groupLeft = Math.max(4,
                Math.min(screenWidth() - groupW - 4, groupLeft));
            // Entrance slide is limited to the 1px clearance
            // above the settled name row so it never overlaps
            // the status row or action gauge while fading in.
            var nameY = Math.round(bossSprite.y +
                BOSS_NAME_Y_OFFSET - this.y - (1 - nameEase));
            this._nameSprite.visible = nameEase > 0;
            this._nameSprite.opacity = Math.round(255 * nameEase);
            // Name text is centered in its 220px bitmap; offset
            // so the measured text starts at the group left edge.
            this._nameSprite.x = Math.round(groupLeft - this.x -
                (220 - this._nameTextW) / 2);
            this._nameSprite.y = nameY;
            this._numericSprite.visible = nameEase > 0;
            this._numericSprite.opacity = Math.round(255 * nameEase);
            this._numericSprite.x = Math.round(groupLeft +
                this._nameTextW + BOSS_NAME_NUMERIC_GAP - this.x);
            this._numericSprite.y = nameY;
        } else {
            this._nameSprite.visible = false;
            this._numericSprite.visible = false;
        }
        this._drawEntranceFx(ef * 54 / ENTRANCE_FRAMES,
            clipLeft, clipRight, sweepW);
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
        var lineEase = DoctrineCore.motion.easeOutCubic(lineT);
        var lineHalf = 408 * lineEase;
        var lineAlpha = ef < 30 ? 0.85 : Math.max(0, 0.85 * (1 - (ef - 30) / 14));
        if (lineAlpha > 0) {
            ctx.fillStyle = 'rgba(254,242,221,' + lineAlpha.toFixed(3) + ')';
            ctx.fillRect(cx - lineHalf, 7, lineHalf * 2, 1);
        }
        // Center diamond flash: grows and fades as the frame opens.
        var diaT = Math.min(1, ef / 22);
        var diaR = 3 + 7 * DoctrineCore.motion.easeOutCubic(diaT);
        var diaAlpha = Math.max(0, 1 - diaT);
        if (diaAlpha > 0) {
            DoctrineCore.diamond.draw(ctx, cx, cy, diaR, diaR,
                'rgba(253,234,202,' + (0.9 * diaAlpha).toFixed(3) + ')',
                'rgba(184,44,70,' + diaAlpha.toFixed(3) + ')', 1);
        }
        // Edge diamonds ride the expanding frame ends.
        if (ef >= 6 && ef < 40 && clipRight > clipLeft) {
            var edgeAlpha = ef < 34 ? 0.9 : 0.9 * (1 - (ef - 34) / 6);
            var ends = [clipLeft + 2, clipRight - 2];
            for (var i = 0; i < ends.length; i++) {
                DoctrineCore.diamond.draw(ctx, ends[i], cy, 4, 4,
                    'rgba(253,234,202,' + edgeAlpha.toFixed(3) + ')', null, 1);
            }
        }
        // Bright leading edge on the fill sweep.
        if (ef >= 24 && ef < 50 && sweepW > 0 && sweepW < 816) {
            var sweepAlpha = ef < 44 ? 0.95 : 0.95 * (1 - (ef - 44) / 6);
            ctx.fillStyle = 'rgba(254,244,226,' + sweepAlpha.toFixed(3) + ')';
            ctx.fillRect(sweepW - 1, 1, 2, 13);
            ctx.fillStyle = 'rgba(246,189,199,' + (0.45 * sweepAlpha).toFixed(3) + ')';
            ctx.fillRect(sweepW - 4, 1, 3, 13);
        }
        ctx.restore();
        bmp._setDirty();
        spr.visible = true;
    };

    // ================================================================
    // Sprite_AnnouncementBanner – 73x32 3-slice announce.png banner
    // ================================================================
    var ANNOUNCE_BMP = DoctrineCore.skin.load(BATTLE_SPRITE_DIR, 'announce');

    function Sprite_AnnouncementBanner() { this.initialize.apply(this, arguments); }
    Sprite_AnnouncementBanner.prototype = Object.create(Sprite.prototype);
    Sprite_AnnouncementBanner.prototype.constructor = Sprite_AnnouncementBanner;

    Sprite_AnnouncementBanner.prototype.initialize = function() {
        Sprite.prototype.initialize.call(this);
        this.anchor.x = 0.5;
        this.anchor.y = 0;
        this.x = Math.floor(screenWidth() / 2);
        this.y = ANN_TOP_Y - 5;
        this.opacity = 0;
        this.visible = false;

        this._lastAction = '';
        this._lastAnnounceReady = false;
        this._bobPhase = 0;
        this._currentY = ANN_TOP_Y - 5;

        this._leftSprite = new Sprite(ANNOUNCE_BMP);
        this._leftSprite.setFrame(0, 0, ANN_LEFT_W, ANN_SLICE_H);
        this.addChild(this._leftSprite);

        this._midContainer = new Sprite();
        this.addChild(this._midContainer);
        this._midSprites = [];
        var maxMidSprites = Math.ceil(
            (ANN_MAX_W - ANN_LEFT_W - ANN_RIGHT_W) / ANN_MID_W);
        for (var i = 0; i < maxMidSprites; i++) {
            this._midSprites.push(new Sprite(ANNOUNCE_BMP));
        }

        this._rightSprite = new Sprite(ANNOUNCE_BMP);
        this._rightSprite.setFrame(ANN_LEFT_W + ANN_MID_W, 0, ANN_RIGHT_W, ANN_SLICE_H);
        this.addChild(this._rightSprite);

        this._textBitmap = new Bitmap(ANN_MAX_W, ANN_SLICE_H);
        this._textBitmap.fontSize = 14;
        this._textBitmap.textColor = '#f4f4f4';
        this._textBitmap.outlineColor = 'rgba(38,43,68,0.85)';
        this._textBitmap.outlineWidth = 3;
        this._textSprite = new Sprite(this._textBitmap);
        this._textSprite.anchor.x = 0.5;
        this._textSprite.anchor.y = 0.5;
        this._textSprite.x = 0;
        this._textSprite.y = ANN_SLICE_H * 0.5;
        this.addChild(this._textSprite);

        this._rebuildSlices(ANN_LEFT_W + ANN_MID_W + ANN_RIGHT_W);
    };

    Sprite_AnnouncementBanner.prototype._rebuildSlices = function(totalW) {
        var minW = ANN_LEFT_W + ANN_MIN_MID_W + ANN_RIGHT_W;
        var safeTotalW = Math.max(minW, Math.min(ANN_MAX_W, Math.round(totalW)));
        if (safeTotalW === this._sliceWidth) return safeTotalW;
        this._sliceWidth = safeTotalW;

        var innerW = Math.max(ANN_MIN_MID_W, safeTotalW - ANN_LEFT_W - ANN_RIGHT_W);
        var fullW = ANN_LEFT_W + innerW + ANN_RIGHT_W;
        var startX = -fullW * 0.5;

        this._leftSprite.x = startX;
        this._leftSprite.y = 0;

        var cursorX = startX + ANN_LEFT_W;
        var remaining = innerW;
        var index = 0;
        var needed = Math.min(this._midSprites.length,
            Math.ceil(innerW / ANN_MID_W));

        while (this._midContainer.children.length > needed) {
            this._midContainer.removeChildAt(
                this._midContainer.children.length - 1);
        }
        while (this._midContainer.children.length < needed) {
            this._midContainer.addChild(
                this._midSprites[this._midContainer.children.length]);
        }

        while (remaining > 0 && index < needed) {
            var segW = Math.min(ANN_MID_W, remaining);
            var midSpr = this._midSprites[index++];
            midSpr.setFrame(ANN_LEFT_W, 0, segW, ANN_SLICE_H);
            midSpr.x = cursorX;
            midSpr.y = 0;
            cursorX += segW;
            remaining -= segW;
        }

        this._rightSprite.x = cursorX;
        this._rightSprite.y = 0;
        return fullW;
    };

    Sprite_AnnouncementBanner.prototype._refreshText = function(actionText) {
        var minW = ANN_LEFT_W + ANN_MIN_MID_W + ANN_RIGHT_W;
        if (!actionText) {
            if (this._renderedText === '' && this._renderedWidth === minW) return;
            this._textBitmap.clear();
            this._renderedText = '';
            this._renderedWidth = this._rebuildSlices(minW);
            return;
        }

        var maxTextW = ANN_MAX_W - (ANN_LEFT_W + ANN_RIGHT_W) - ANN_PAD_X * 2;
        var displayText = DoctrineCore.text.truncate(actionText, 14, maxTextW);
        var textW = DoctrineCore.text.width(displayText, 14);
        var desiredW = ANN_LEFT_W + Math.max(ANN_MIN_MID_W, textW + ANN_PAD_X * 2) + ANN_RIGHT_W;
        desiredW = Math.max(minW, Math.min(ANN_MAX_W, Math.round(desiredW)));
        if (displayText === this._renderedText &&
                desiredW === this._renderedWidth) return;

        this._renderedWidth = this._rebuildSlices(desiredW);
        this._renderedText = displayText;
        this._textBitmap.clear();
        this._textBitmap.drawText(displayText,
            (ANN_MAX_W - desiredW) * 0.5, 0,
            desiredW, ANN_SLICE_H, 'center');
    };

    Sprite_AnnouncementBanner.prototype.update = function() {
        Sprite.prototype.update.call(this);
        var scene = (typeof SceneManager !== 'undefined') ? SceneManager._scene : null;
        var presentation = battlePresentation(scene);
        var ann = presentation.announcement;
        var introDone = presentation.introRevealDone;
        var partyChoosingTarget = !!(presentation &&
            presentation.partyChoosingTarget);
        var bossActive = !!(presentation && presentation.boss.active);
        var shouldShow = !!(introDone &&
            (partyChoosingTarget || (ann && ann.timer > 0 && ann.action)));
        var nextAction = partyChoosingTarget
            ? ANN_CHOOSE_TARGET_TEXT
            : (shouldShow ? String(ann.action) : '');

        // Refresh only when displayed text changes. The timer
        // decrements every frame and must not key layout/text
        // redraw. Slice sprites are pooled and the text Bitmap is
        // fixed-size; sheet loading refreshes existing frames via
        // Sprite._onBitmapLoad. A repeated identical action after
        // a gap still refreshes via the intervening '' text.
        if (nextAction !== this._lastAction) {
            this._lastAction = nextAction;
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
            this._currentY = ANN_TOP_Y - 5 + (bossActive ? 24 : 0);
            this.y = this._currentY;
            return;
        }

        this._bobPhase += ANN_BOB_SPEED;
        var bossOffset = bossActive ? 24 : 0;
        var targetY = ANN_TOP_Y + bossOffset + Math.sin(this._bobPhase) * ANN_BOB_AMP;
        this._currentY += (targetY - this._currentY) * ANN_SLIDE_LERP;
        this.y = this._currentY;
    };

    // ================================================================
    // Sprite_ComboFloating – floating digits from img/battleui/numbers.png
    // ================================================================
    // Nearest: skin.load is smooth, and linear filtering bleeds
    // neighbouring glyphs across the 24px cell boundary.
    var COMBO_NUMBERS_BMP = ImageManager.loadBitmap(
        BATTLE_SPRITE_DIR, 'numbers', 0, false);

    function Sprite_ComboFloating() { this.initialize.apply(this, arguments); }
    Sprite_ComboFloating.prototype = Object.create(Sprite.prototype);
    Sprite_ComboFloating.prototype.constructor = Sprite_ComboFloating;

    Sprite_ComboFloating.prototype.initialize = function() {
        Sprite.prototype.initialize.call(this);
        this.x = screenWidth() - 30;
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
        var scene = (typeof SceneManager !== 'undefined') ?
            SceneManager._scene : null;
        if (!battlePresentation(scene).introRevealDone) {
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

        this.x = screenWidth() - 30;
        this.y = COMBO_FLOAT_Y + bobY;
        var activeScale = COMBO_FLOAT_SCALE + popBoost;
        for (var i = 0; i < this._digitSprites.length; i++) {
            this._digitSprites[i].scale.x = activeScale;
            this._digitSprites[i].scale.y = activeScale;
        }
    };

    // ================================================================
    // Sprite_AllyBar — sprite HP gauge (144x17) over a sprite
    // action gauge (128x15), fill revealed by horizontal clipping,
    // with previews, impact and ghost FX.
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
        this._pulseFrame = 0;
        this._flowPhase = Math.random() * ACTION_FLOW_TILE_W;
        this._actorSprite = null;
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

        this._palette = kind === 'hp' ? BAR_HP_PALETTE :
            ACTION_SPEED_PALETTES[this._speedState];

        // Sprite gauges: empty sprite as background, full sprite
        // revealed by horizontal clipping (setFrame), never
        // stretched. Action fill/trail are tinted in game by speed
        // state; action_bar_empty keeps its authored colors.
        this._bgSprite = new Sprite(BAR_ASSETS[kind].empty);
        this.addChild(this._bgSprite);

        this._previewSprite = new Sprite(DoctrineCore.gauge.solid('#a7f5c2'));
        this._previewSprite.visible = false;
        // Added after trail/fill below (N44).

        this._trailSprite = new Sprite(BAR_ASSETS[kind].full);
        this._trailSprite.opacity = BAR_TRAIL_OPACITY;
        this._trailSprite.visible = false;
        this.addChild(this._trailSprite);

        this._fillSprite = new Sprite(BAR_ASSETS[kind].full);
        this.addChild(this._fillSprite);

        // N44: preview above trail and fill (a damage/cost
        // preview segment lies exactly over current fill and was
        // hidden under it), below impact/gain/ghost, the ready
        // diamond and FX. HP order: bg, trail, fill, preview,
        // impact, gain, ghost, fx. Action re-adds below keep
        // preview above fill and below ghost/ready/fx (impact
        // and gain never show on the action gauge).
        this.addChild(this._previewSprite);

        this._impactSprite = new Sprite(DoctrineCore.gauge.solid('#f4f4f4'));
        this._impactSprite.visible = false;
        this.addChild(this._impactSprite);

        this._gainSprite = new Sprite(DoctrineCore.gauge.solid('#f4f4f4'));
        this._gainSprite.visible = false;
        this.addChild(this._gainSprite);

        this._ghostSprite = new Sprite(DoctrineCore.gauge.solid('rgba(251,220,165,0.75)'));
        this._ghostSprite.visible = false;
        this.addChild(this._ghostSprite);

        if (kind === 'action') {
            // Re-adding moves a child to the top; keep the N44
            // order (preview above fill, below ghost/ready).
            this.addChild(this._trailSprite);
            this.addChild(this._fillSprite);
            this._flowSpriteA = new TilingSprite(
                actionFlowTile(ACTION_FILL_H, 0));
            this._flowSpriteB = new TilingSprite(
                actionFlowTile(ACTION_FILL_H, Math.PI));
            this._flowSpriteA.x = ACTION_FILL_X;
            this._flowSpriteA.y = ACTION_FILL_Y;
            this._flowSpriteB.x = ACTION_FILL_X;
            this._flowSpriteB.y = ACTION_FILL_Y;
            this._flowSpriteA.blendMode =
                (window.PIXI && PIXI.BLEND_MODES) ?
                PIXI.BLEND_MODES.ADD : 0;
            this._flowSpriteB.blendMode = this._flowSpriteA.blendMode;
            this._flowSpriteA.visible = false;
            this._flowSpriteB.visible = false;
            this.addChild(this._flowSpriteA);
            this.addChild(this._flowSpriteB);
            this._flowGlow = new Sprite(actionGlowBitmap(ACTION_FILL_H));
            this._flowGlow.y = ACTION_FILL_Y;
            this._flowGlow.blendMode = this._flowSpriteA.blendMode;
            this._flowGlow.visible = false;
            this.addChild(this._flowGlow);
            this.addChild(this._previewSprite);
            this.addChild(this._ghostSprite);
            // action_bar_diamond.png 15x15 authored sprite fitted
            // inside the action gauge right end, right edge flush
            // with the gauge. Not tinted: authored colors match
            // the frame ornaments.
            this._readyDiamond = new Sprite(BAR_ASSETS.actionDiamond);
            this._readyDiamond.anchor.x = 0.5;
            this._readyDiamond.anchor.y = 0.5;
            this._readyDiamond.x = this._barW - 7.5;
            this._readyDiamond.y = this._barH / 2;
            this._readyDiamond.visible = false;
            this.addChild(this._readyDiamond);
            this._applyActionTint();
        }

    };

    Sprite_AllyBar.prototype._applyActionTint = function() {
        if (this._kind !== 'action') return;
        var tint = hexToTint(ACTION_SPEED_PALETTES[this._speedState][1]);
        var prevTint = hexToTint(
            ACTION_SPEED_PALETTES[this._prevSpeedState][1]);
        this._bgSprite.tint = 0xffffff;
        this._fillSprite.tint = tint;
        this._trailSprite.tint = this._speedTransition > 0 ? prevTint : tint;
    };

    Sprite_AllyBar.prototype.setPreview = function(deltaRatio, frames) {
        this._previewDelta = Number(deltaRatio) || 0;
        this._previewTimer = Math.max(this._previewTimer, frames || 8);
    };

    Sprite_AllyBar.prototype._getTargetRatio = function() {
        var facts = battlerPresentation(this._actor);
        return this._kind === 'hp' ? facts.hpRatio : facts.chargeRatio;
    };

    Sprite_AllyBar.prototype._placeSegment = function(sprite, fromRatio, toRatio, inset) {
        var a = Math.max(0, Math.min(1, Math.min(fromRatio, toRatio)));
        var b = Math.max(0, Math.min(1, Math.max(fromRatio, toRatio)));
        var x = Math.round(a * this._barW);
        var w = Math.max(0, Math.round((b - a) * this._barW));
        sprite.x = x;
        sprite.y = inset || 2;
        sprite.scale.x = w;
        sprite.scale.y = Math.max(1, this._barH - (inset || 2) * 2);
        sprite.visible = w > 0;
        return w;
    };

    // Place an HP overlay segment clipped to health_bar_full.png
    // visible alpha. The mask is full-gauge sized; setFrame
    // reveals only the segment's x-range at native scale.
    Sprite_AllyBar.prototype._placeHpSegment = function(
            sprite, fromRatio, toRatio, color) {
        var mask = hpAlphaMaskBitmap(color);
        if (!mask) {
            sprite.visible = false;
            return 0;
        }
        var a = Math.max(0, Math.min(1, Math.min(fromRatio, toRatio)));
        var b = Math.max(0, Math.min(1, Math.max(fromRatio, toRatio)));
        var x = Math.round(a * this._barW);
        var w = Math.max(0, Math.round((b - a) * this._barW));
        sprite.bitmap = mask;
        sprite.setFrame(x, 0, w, this._barH);
        sprite.x = x;
        sprite.y = 0;
        sprite.scale.x = 1;
        sprite.scale.y = 1;
        sprite.visible = w > 0;
        return w;
    };

    Sprite_AllyBar.prototype.update = function() {
        Sprite.prototype.update.call(this);
        if (this._kind === 'action') {
            var nextSpeedState = actionSpeedState(this._actor);
            if (nextSpeedState !== this._speedState) {
                this._prevSpeedState = this._speedState;
                this._speedState = nextSpeedState;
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

        // Horizontal clipping of the full sprite at display ratio.
        var fillW = Math.round(this._barW * this._displayRatio);
        if (fillW > 0) {
            this._fillSprite.setFrame(0, 0, fillW, this._barH);
            this._fillSprite.visible = true;
        } else this._fillSprite.visible = false;

        var trailW = Math.round(this._barW * this._trailRatio);
        this._speedBlend = 1;
        if (this._kind === 'action' && this._speedTransition > 0) {
            this._speedTransition--;
            var blend = 1 - this._speedTransition / 12;
            this._speedBlend = blend;
            if (fillW > 0) this._trailSprite.setFrame(0, 0, fillW, this._barH);
            this._trailSprite.opacity = Math.round(255 * (1 - blend));
            this._trailSprite.visible = fillW > 0;
            this._fillSprite.opacity = Math.round(255 * blend);
        } else if (trailW > fillW && this._kind !== 'action') {
            this._trailSprite.opacity = BAR_TRAIL_OPACITY;
            this._trailSprite.setFrame(0, 0, trailW, this._barH);
            this._trailSprite.visible = true;
            this._fillSprite.opacity = 255;
        } else {
            this._trailSprite.visible = false;
            this._fillSprite.opacity = 255;
        }
        this._applyActionTint();

        if (this._previewTimer > 0) this._previewTimer--;
        else this._previewDelta = 0;
        if (this._previewDelta !== 0) {
            var previewTo = Math.max(0, Math.min(1, targetRatio + this._previewDelta));
            if (this._kind === 'hp') {
                this._placeHpSegment(this._previewSprite, targetRatio,
                    previewTo, this._previewDelta > 0
                        ? 'rgba(167,245,194,0.82)'
                        : 'rgba(244,244,244,0.72)');
            } else {
                this._previewSprite.bitmap = DoctrineCore.gauge.solid(
                    this._previewDelta > 0 ? 'rgba(167,245,194,0.82)' :
                    'rgba(244,244,244,0.72)');
                this._placeSegment(this._previewSprite, targetRatio,
                    previewTo, 2);
            }
            this._previewSprite.opacity = 255;
        } else this._previewSprite.visible = false;

        if (this._impactTimer > 0) {
            this._impactTimer--;
            if (this._kind === 'hp') {
                this._placeHpSegment(this._impactSprite, this._impactTo,
                    this._impactFrom, '#f4f4f4');
            } else {
                this._placeSegment(this._impactSprite, this._impactTo,
                    this._impactFrom, 2);
            }
            this._impactSprite.opacity = Math.round(255 * this._impactTimer / 12);
        } else this._impactSprite.visible = false;

        if (this._gainTimer > 0) {
            this._gainTimer--;
            var gainEdge = Math.max(this._gainFrom, this._displayRatio);
            if (this._kind === 'hp') {
                this._placeHpSegment(this._gainSprite,
                    Math.max(0, gainEdge - 0.018), gainEdge, '#cef9dd');
            } else {
                this._placeSegment(this._gainSprite,
                    Math.max(0, gainEdge - 0.018), gainEdge, 1);
                this._gainSprite.bitmap = DoctrineCore.gauge.solid(
                    '#cef9dd');
            }
            this._gainSprite.opacity = Math.round(255 * this._gainTimer / 12);
        } else this._gainSprite.visible = false;

        if (this._ghostTimer > 0) {
            this._ghostTimer--;
            this._placeSegment(this._ghostSprite, this._ghostFrom, this._ghostTo, 1);
            this._ghostSprite.bitmap = DoctrineCore.gauge.solid(ACTION_SPEED_PALETTES[this._speedState][0]);
            this._ghostSprite.opacity = Math.round(180 * this._ghostTimer / 12);
        } else this._ghostSprite.visible = false;

        var lowHp = this._kind === 'hp' &&
            battlerPresentation(this._actor).lowHp;
        if (lowHp) {
            // Borderless gauge: low-HP warning pulses fill opacity
            // instead of drawing an outline (S10; the portrait
            // icon pulses red as the paired marker).
            this._pulseFrame++;
            var wave = (Math.sin(this._pulseFrame * LOW_HP_PULSE_SPEED * 1.8) + 1) * 0.5;
            this._fillSprite.opacity = 255 - Math.round(LOW_HP_OPACITY_DELTA * wave);
        } else {
            this._pulseFrame = 0;
            if (this._kind !== 'action') this._fillSprite.opacity = 255;
        }

        if (this._kind === 'action') {
            // N53: ready diamond requires a living actor, not
            // charge alone. Soft flow bands + leading glow replace
            // the removed full-charge falling particles.
            var isFull = battlerPresentation(this._actor).ready;
            if (this._readyDiamond) {
                this._readyDiamond.visible = isFull;
                var diamondScale = isFull && this._wasFull ? 1 :
                    1 + Math.sin(Graphics.frameCount * 0.35) * 0.12;
                this._readyDiamond.scale.x = diamondScale;
                this._readyDiamond.scale.y = diamondScale;
            }
            this._wasFull = isFull;
            if (!this._actorSprite) {
                var scene = SceneManager && SceneManager._scene;
                var sprites = scene && scene._spriteset &&
                    scene._spriteset._actorSprites;
                if (sprites) {
                    for (var si = 0; si < sprites.length; si++) {
                        if (sprites[si] &&
                                sprites[si]._actor === this._actor) {
                            this._actorSprite = sprites[si];
                            break;
                        }
                    }
                }
            }
            var casting = !!(this._actorSprite &&
                this._actorSprite._currentState === 'casting');
            var ratio = Math.max(0, Math.min(1, this._displayRatio));
            var flowSpeed = ACTION_FLOW_BASE_SPEED +
                ACTION_FLOW_NEAR_FULL * ratio * ratio * ratio;
            if (casting) flowSpeed *= ACTION_FLOW_CAST_MULT;
            this._flowPhase += flowSpeed;
            var flowTint = hexToTint(
                ACTION_SPEED_PALETTES[this._speedState][0]);
            var visibleFillRight = Math.max(ACTION_FILL_X,
                Math.min(fillW, ACTION_FILL_X + ACTION_FILL_W));
            var visibleFillW = visibleFillRight - ACTION_FILL_X;
            var flowOn = visibleFillW > 0;
            this._flowSpriteA.visible = flowOn;
            this._flowSpriteB.visible = flowOn;
            if (flowOn) {
                this._flowSpriteA.width = visibleFillW;
                this._flowSpriteA.height = ACTION_FILL_H;
                this._flowSpriteB.width = visibleFillW;
                this._flowSpriteB.height = ACTION_FILL_H;
                this._flowSpriteA.origin.x = -this._flowPhase;
                this._flowSpriteB.origin.x =
                    -this._flowPhase * 0.55 - 21;
                this._flowSpriteA.tint = flowTint;
                this._flowSpriteB.tint = flowTint;
                this._flowSpriteA.opacity = casting ? 120 : 72;
                this._flowSpriteB.opacity = casting ? 80 : 46;
            }
            this._flowGlow.visible = flowOn;
            if (flowOn) {
                // Glow bitmap is 18px wide with its peak at x9.
                // Frame only the intersection with visible fill,
                // so neither halo side spills past the fill area.
                var glowLeft = Math.max(ACTION_FILL_X,
                    visibleFillRight - 9);
                this._flowGlow.setFrame(
                    glowLeft - (visibleFillRight - 9), 0,
                    visibleFillRight - glowLeft, ACTION_FILL_H);
                this._flowGlow.x = glowLeft;
                this._flowGlow.y = ACTION_FILL_Y;
                this._flowGlow.tint = flowTint;
                var glowPulse = 0.72 + 0.28 *
                    Math.sin(Graphics.frameCount * 0.16);
                this._flowGlow.opacity = Math.round(
                    (casting ? 215 : 150) * glowPulse *
                    (0.45 + 0.55 * ratio));
                this._flowGlow.scale.x = 1;
                this._flowGlow.scale.y = 1;
            }
        }
    };


    // ================================================================
    // Sprite_ManaStars — mana_star.png 36x12 (empty/half/full 12x12
    // each). Max 7 stars = 14 MP; MP above 14 keeps all stars full
    // until MP drops below 14. MMP below 14 removes stars rounded
    // up (slots = ceil(mmp/2)); row right-aligned to HP bar edge.
    // Full stars oscillate glow, half fainter. Charging pop differs
    // half (small) vs full (large + glow burst).
    // ================================================================
    var _manaGlowBmp = null;
    function manaGlowBitmap() {
        if (_manaGlowBmp) return _manaGlowBmp;
        var bmp = new Bitmap(24, 24);
        var ctx = bmp._context;
        var grad = ctx.createRadialGradient(12, 12, 1, 12, 12, 12);
        grad.addColorStop(0, 'rgba(116,190,249,0.85)');
        grad.addColorStop(0.5, 'rgba(79,117,236,0.35)');
        grad.addColorStop(1, 'rgba(60,150,255,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 24, 24);
        bmp._setDirty();
        _manaGlowBmp = bmp;
        return bmp;
    }
    function Sprite_ManaStars() { this.initialize.apply(this, arguments); }
    Sprite_ManaStars.prototype = Object.create(Sprite.prototype);
    Sprite_ManaStars.prototype.constructor = Sprite_ManaStars;
    Sprite_ManaStars.prototype.initialize = function(actor) {
        Sprite.prototype.initialize.call(this);
        this._actor = actor;
        this._stars = [];
        this._previewUnits = 0;
        this._previewTimer = 0;
        for (var i = 0; i < MANA_STAR_MAX; i++) {
            var glow = new Sprite(manaGlowBitmap());
            glow.anchor.x = 0.5; glow.anchor.y = 0.5;
            glow.visible = false;
            this.addChild(glow);
            var star = new Sprite(BAR_ASSETS.manaStar);
            star.anchor.x = 0.5; star.anchor.y = 0.5;
            this.addChild(star);
            this._stars.push({ glow: glow, star: star, state: -1,
                index: i, baseState: -1, frameState: -1,
                popTimer: 0, popKind: 0, pendingState: -1,
                pendingTimer: 0, drainTimer: 0, drainFrom: 0,
                drainBurst: 0, drainGhost: false, glowOpacity: 0 });
        }
        this._lastUnits = this._units();
        this._layout();
    };
    Sprite_ManaStars.prototype._slots = function() {
        var mmp = battlerPresentation(this._actor).mmp;
        return Math.max(0, Math.min(MANA_STAR_MAX, Math.ceil(mmp / 2)));
    };
    Sprite_ManaStars.prototype._units = function() {
        var mp = battlerPresentation(this._actor).mp;
        return Math.max(0, Math.min(MANA_STAR_MAX * 2, mp));
    };
    Sprite_ManaStars.prototype._layout = function() {
        var slots = this._slots();
        var span = slots > 0 ? slots * MANA_STAR_PITCH - 2 : 0;
        // Right-aligned: last star right edge at HP bar right edge
        // (container x = gauge x; HP width BAR_HP_W).
        var startX = BAR_HP_W - span;
        for (var i = 0; i < MANA_STAR_MAX; i++) {
            var cx = startX + i * MANA_STAR_PITCH + MANA_STAR_SIZE / 2;
            this._stars[i].star.x = cx;
            this._stars[i].star.y = MANA_STAR_SIZE / 2;
            this._stars[i].glow.x = cx;
            this._stars[i].glow.y = MANA_STAR_SIZE / 2;
            var vis = i < slots;
            this._stars[i].star.visible = vis;
            if (!vis) this._stars[i].glow.visible = false;
        }
        this._slotCount = slots;
    };
    Sprite_ManaStars.prototype.setPreview = function(deltaRatio, frames) {
        var mmp = battlerPresentation(this._actor).mmp;
        this._previewUnits = Math.round((Number(deltaRatio) || 0) * mmp);
        this._previewTimer = Math.max(this._previewTimer, frames || 8);
    };
    Sprite_ManaStars.prototype._stateFor = function(units, i) {
        return units >= (i + 1) * 2 ? 2 : units >= i * 2 + 1 ? 1 : 0;
    };
    Sprite_ManaStars.prototype._arrive = function(entry) {
        if (entry.pendingState < 0) return;
        var pending = entry.pendingState;
        entry.pendingState = -1;
        entry.pendingTimer = 0;
        // Spent while motes were travelling: the charge is gone, so
        // no pop or glow burst may land on the drained star.
        if (this._stateFor(this._units(), entry.index) < pending) {
            entry.baseState = this._stateFor(this._units(), entry.index);
            return;
        }
        entry.state = pending;
        entry.baseState = pending;
        entry.popTimer = pending === 2 ? 16 : 10;
        entry.popKind = pending;
    };
    Sprite_ManaStars.prototype._starScreenPos = function(entry) {
        var node = entry.star, x = 0, y = 0;
        while (node) { x += node.x || 0; y += node.y || 0; node = node.parent; }
        return { x: x, y: y };
    };
    Sprite_ManaStars.prototype.update = function() {
        Sprite.prototype.update.call(this);
        if (this._slots() !== this._slotCount) this._layout();
        var units = this._units();
        var prevUnits = this._lastUnits;
        this._lastUnits = units;
        if (this._previewTimer > 0) this._previewTimer--;
        else this._previewUnits = 0;
        var previewUnits = Math.max(0, Math.min(MANA_STAR_MAX * 2,
            units + this._previewUnits));
        var blink = (Graphics.frameCount % 12) < 6;

        // Refill: one mana_refill particle call for every star that
        // charged this frame; motes arc in from above the gauge and
        // each star pops (and changes frame) on mote arrival.
        if (units > prevUnits) {
            var charged = [];
            for (var c = 0; c < this._slotCount; c++) {
                var cs = this._stateFor(units, c);
                if (cs > this._stateFor(prevUnits, c)) {
                    if (this._stars[c].pendingState < 0) {
                        this._stars[c].baseState =
                            this._stateFor(prevUnits, c);
                    }
                    this._stars[c].pendingState = cs;
                    this._stars[c].pendingTimer = 66 + charged.length * 10;
                    charged.push(this._stars[c]);
                }
            }
            if (charged.length) {
                var self = this;
                var targets = charged.map(function(e) {
                    return self._starScreenPos(e);
                });
                var spawned = (window.ParticlePresets &&
                    window.ParticlePresets.spawn) ?
                    window.ParticlePresets.spawn('mana_refill',
                        targets[0].x, targets[0].y, {
                            targets: targets, space: 'screen',
                            onArrive: function(ti) {
                                if (charged[ti]) self._arrive(charged[ti]);
                            }
                        }) : null;
                if (!spawned) {
                    for (var k = 0; k < charged.length; k++) {
                        this._arrive(charged[k]);
                    }
                }
            }
        }

        for (var i = 0; i < MANA_STAR_MAX; i++) {
            var entry = this._stars[i];
            if (i >= this._slotCount) continue;
            var state = this._stateFor(units, i);
            var prevState = this._stateFor(prevUnits, i);
            // Drain: balloon pop. Star inflates holding its old frame,
            // then bursts down to the drained state with a glow flash.
            // Spending a charge that is still pending (motes in
            // flight) cancels the pending arrival for that star, so
            // no phantom charge pop lands after the spend; the
            // balloon plays from the pending (ghost) frame instead.
            if (units < prevUnits && state < prevState) {
                var drainFrom = prevState;
                entry.drainGhost = false;
                if (entry.pendingState >= 0 &&
                        state < entry.pendingState) {
                    drainFrom = Math.max(prevState, entry.pendingState);
                    // Charge above the settled base state only ever
                    // read as a translucent ghost; balloon inflates
                    // at ghost opacity (below).
                    entry.drainGhost = entry.pendingState >
                        entry.baseState;
                    entry.pendingState = -1;
                    entry.pendingTimer = 0;
                    entry.popTimer = 0;
                }
                entry.drainTimer = 14;
                entry.drainFrom = drainFrom;
                entry.drainBurst = 0;
                entry.baseState = state;
            }
            if (entry.pendingTimer > 0) {
                entry.pendingTimer--;
                if (entry.pendingTimer <= 0) this._arrive(entry);
            }
            // Pending charge ghost: MP is already granted and
            // spendable while motes travel, so the star blinks
            // between its settled frame and a translucent pending
            // frame. Cost preview blinks against the pending frame,
            // keeping the refilled portion of a cost visible.
            var pending = entry.pendingState >= 0;
            var settledState = pending ?
                (entry.baseState >= 0 ? entry.baseState :
                    Math.min(state, entry.pendingState - 1)) :
                entry.drainTimer > 6 ? entry.drainFrom : state;
            var pState = this._stateFor(previewUnits, i);
            var showState = settledState;
            var starOpacity = 255;
            // Single phase clock: ghost always occupies the blink
            // phase, preview frame the opposite phase. Preview
            // starting or ending never inverts ghost cadence.
            if (pending && blink) {
                showState = entry.pendingState;
                starOpacity = 150;
            } else if (!blink && this._previewUnits !== 0 &&
                    pState !== state) {
                showState = pState;
            }
            // Balloon from a ghost charge inflates translucent,
            // solidifying through burst and settle.
            if (entry.drainGhost && entry.drainTimer > 6) {
                starOpacity = 150;
            } else if (entry.drainGhost && entry.drainTimer > 0) {
                starOpacity = Math.round(150 +
                    105 * (1 - entry.drainTimer / 6));
            }
            entry.star.opacity = starOpacity;
            if (entry.frameState !== showState) {
                entry.frameState = showState;
                entry.state = showState;
                entry.star.setFrame(showState * MANA_STAR_SIZE, 0,
                    MANA_STAR_SIZE, MANA_STAR_SIZE);
            }
            var displayState = showState;
            var wave = (Math.sin(Graphics.frameCount * 0.08 + i * 0.9) + 1) / 2;
            var popScale = 1;
            var burst = 0;
            if (entry.popTimer > 0) {
                var total = entry.popKind === 2 ? 16 : 10;
                var t = 1 - entry.popTimer / total;
                var amp = entry.popKind === 2 ? 0.55 : 0.3;
                popScale = 1 + Math.sin(t * Math.PI) * amp;
                burst = (1 - t) * (entry.popKind === 2 ? 160 : 80);
                entry.popTimer--;
            }
            if (entry.drainTimer > 0) {
                var dt = entry.drainTimer;
                var inflate = entry.drainFrom === 2 && state === 0 ? 0.7 :
                    entry.drainFrom === 2 ? 0.45 : 0.6;
                if (dt > 6) {
                    // Inflate ease-out holding the old frame.
                    var it = 1 - (dt - 6) / 8;
                    popScale = 1 + (1 - Math.pow(1 - it, 3)) * inflate;
                } else if (dt > 3) {
                    // Burst: collapse past rest size, glow flash.
                    var bt = 1 - (dt - 3) / 3;
                    popScale = (1 + inflate) + (0.68 - (1 + inflate)) * bt;
                    burst = Math.max(burst, 190 * (1 - bt));
                } else {
                    // Settle back to rest.
                    var st = 1 - dt / 3;
                    popScale = 0.68 + 0.32 * (1 - Math.pow(1 - st, 2));
                    burst = Math.max(burst, 90 * (1 - st));
                }
                entry.drainTimer--;
            }
            entry.star.scale.x = popScale;
            entry.star.scale.y = popScale;
            // Glow target follows the displayed frame scaled by star
            // opacity, so a translucent ghost carries a translucent
            // glow; opacity then eases toward target (burst flash
            // rises immediately) instead of strobing with the blink.
            var glowTarget = 0;
            var glowScale = 1;
            if (displayState === 2) {
                glowTarget = 90 + wave * 110 + burst;
                glowScale = 1 + wave * 0.25 + burst / 300;
            } else if (displayState === 1) {
                glowTarget = 35 + wave * 45 + burst;
                glowScale = 0.8 + burst / 400;
            } else {
                glowTarget = burst;
                glowScale = 1 + burst / 220;
            }
            glowTarget = Math.min(255, glowTarget) *
                (starOpacity / 255);
            if (glowTarget > entry.glowOpacity && burst > 0) {
                entry.glowOpacity = glowTarget;
            } else if (glowTarget > entry.glowOpacity) {
                entry.glowOpacity = Math.min(glowTarget,
                    entry.glowOpacity + 18);
            } else {
                entry.glowOpacity = Math.max(glowTarget,
                    entry.glowOpacity - 18);
            }
            entry.glow.visible = entry.glowOpacity > 1;
            entry.glow.opacity = Math.round(entry.glowOpacity);
            entry.glow.scale.x = glowScale;
            entry.glow.scale.y = glowScale;
        }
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
        this._portraitBmp = this._portraitName ? DoctrineCore.skin.load('img/faces/', this._portraitName) : null;
        // Preload the hurt variant so crossing the low-HP threshold
        // can crossfade immediately. A missing file stays not-ready/
        // errored and update() falls back to the normal portrait.
        this._hurtPortraitBmp = loadHurtPortrait(this._portraitName);
        var initialFacts = battlerPresentation(actor);
        this._hurtBlend = initialFacts.lowHp &&
            portraitBitmapReady(this._hurtPortraitBmp) ? 1 : 0;
        this._lastHp = initialFacts.hp;
        this._lastCharge = initialFacts.charge;
        this._reactionTimer = 0;
        this._reactionKind = '';
        this._stateKey = '';
        this._hudActive = false;
        this._hudTargeted = false;
        this._hudQueueRank = 0;

        // Portrait below, empty_icon_frame layer above it (OP
        // order): frame ornaments overlap the portrait edges.
        this._faceSprite = new Sprite(this._portraitBmp);
        this._faceSprite.visible = false;
        this.addChild(this._faceSprite);

        this._hurtFaceSprite = new Sprite(this._hurtPortraitBmp);
        this._hurtFaceSprite.visible = false;
        this._hurtFaceSprite.opacity = 0;
        this.addChild(this._hurtFaceSprite);

        this._frameSprite = new Sprite(EMPTY_ICON_FRAME_BMP);
        this.addChild(this._frameSprite);

        this._overlaySprite = new Sprite(new Bitmap(FRAME_W + 8, FRAME_H + 8));
        this._overlaySprite.x = -4;
        this._overlaySprite.y = -4;
        this.addChild(this._overlaySprite);

        // No snake around the portrait frame (OP order
        // 2026-12-24): the current-turn panel slide marks the
        // turn owner in the HUD; target snakes (BattleTarget)
        // and the battler contour snake are retained.

        this._guardBadge = new Sprite(new Bitmap(16, 16));
        this._guardBadge.x = -3;
        this._guardBadge.y = FRAME_H - 18;
        this._guardBadge.visible = false;
        this._drawGuardBadge();
        this.addChild(this._guardBadge);

        this._readyDiamond = new Sprite(BAR_ASSETS.readyDiamond);
        this._readyDiamond.tint = 0xf6b544;
        this._readyDiamond.anchor.x = 0.5;
        this._readyDiamond.anchor.y = 0.5;
        this._readyDiamond.x = FRAME_W / 2;
        this._readyDiamond.y = FRAME_H - 12;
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
        ctx.fillStyle = '#c9d5dd';
        ctx.fill();
        ctx.strokeStyle = '#262b44';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = '#303a5d';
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
        // Active (current turn) is marked by the panel slide,
        // not by a snake/bracket/chevron around the portrait.
        if (targeted) {
            corner(6, 6, 1, 1, '#71ee9c');
            corner(FRAME_W + 2, 6, -1, 1, '#71ee9c');
            corner(6, FRAME_H + 2, 1, -1, '#71ee9c');
            corner(FRAME_W + 2, FRAME_H + 2, -1, -1, '#71ee9c');
        }
        if (dead) {
            ctx.strokeStyle = '#e95671';
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.moveTo(7, 7);
            ctx.lineTo(FRAME_W - 3, FRAME_H - 3);
            ctx.stroke();
            ctx.strokeStyle = '#262b44';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(7, 10);
            ctx.lineTo(FRAME_W - 6, FRAME_H - 3);
            ctx.stroke();
            ctx.strokeStyle = '#e95671';
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.moveTo(FRAME_W - 3, 7);
            ctx.lineTo(7, FRAME_H - 3);
            ctx.stroke();
            ctx.strokeStyle = '#262b44';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(FRAME_W - 6, 10);
            ctx.lineTo(7, FRAME_H - 3);
            ctx.stroke();
        }
        ctx.restore();
        bmp._setDirty();
    };

    Sprite_AllyPortrait.prototype.setHudState = function(active, targeted, queueRank) {
        this._hudActive = !!active;
        this._hudTargeted = !!targeted;
        this._hudQueueRank = Number(queueRank) || 0;
    };

    Sprite_AllyPortrait.prototype.update = function() {
        Sprite.prototype.update.call(this);
        var actor = this._actor;
        if (!actor) return;
        var portraitReady = portraitBitmapReady(this._portraitBmp);
        if (portraitReady) {
            this._faceSprite.bitmap = this._portraitBmp;
            this._faceSprite.setFrame(0, 0, this._portraitBmp.width, this._portraitBmp.height);
            this._faceSprite.visible = true;
        } else this._faceSprite.visible = false;

        var actorFacts = battlerPresentation(actor);
        var dead = actorFacts.dead;
        var lowHp = actorFacts.lowHp;
        var ready = actorFacts.ready;

        // Hurt portrait: $portrait:adam -> img/faces/adam_hurt.png.
        // Missing/errored/still-loading art leaves the normal face
        // fully visible. Blend reverses cleanly if HP crosses the
        // threshold again mid-fade (heal, damage, revive, death).
        var hurtReady = portraitBitmapReady(this._hurtPortraitBmp);
        var hurtTarget = lowHp && hurtReady ? 1 : 0;
        if (this._hurtBlend < hurtTarget) {
            this._hurtBlend = Math.min(hurtTarget,
                this._hurtBlend + 1 / HURT_PORTRAIT_FADE_FRAMES);
        } else if (this._hurtBlend > hurtTarget) {
            this._hurtBlend = Math.max(hurtTarget,
                this._hurtBlend - 1 / HURT_PORTRAIT_FADE_FRAMES);
        }
        if (hurtReady && this._hurtBlend > 0) {
            this._hurtFaceSprite.bitmap = this._hurtPortraitBmp;
            this._hurtFaceSprite.setFrame(0, 0,
                this._hurtPortraitBmp.width, this._hurtPortraitBmp.height);
            this._hurtFaceSprite.visible = true;
        } else {
            this._hurtFaceSprite.visible = false;
        }

        if (actorFacts.hp < this._lastHp) {
            this._reactionKind = 'damage';
            this._reactionTimer = 12;
        } else if (actorFacts.hp > this._lastHp) {
            this._reactionKind = 'heal';
            this._reactionTimer = 12;
        }
        if (ready && this._lastCharge < 1) {
            this._reactionKind = 'ready';
            this._reactionTimer = 12;
        }
        this._lastHp = actorFacts.hp;
        this._lastCharge = actorFacts.charge;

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
        this._faceSprite.x = Math.round((FRAME_W - PORTRAIT_W) / 2) +
            PORTRAIT_OFFSET_X + Math.round(offsetX);
        this._faceSprite.y = Math.round((FRAME_H - PORTRAIT_H) / 2) +
            PORTRAIT_OFFSET_Y + Math.round(offsetY);
        this._hurtFaceSprite.x = this._faceSprite.x;
        this._hurtFaceSprite.y = this._faceSprite.y;
        this._readyDiamond.x = FRAME_W / 2 + Math.round(offsetX);
        this._readyDiamond.y = FRAME_H - 12 + Math.round(offsetY);

        var faceTint = 0xffffff;
        var faceOpacity = 255;
        if (dead) {
            faceTint = 0x777777;
            faceOpacity = 150;
        } else if (lowHp) {
            // Low-HP marker retained with the hurt portrait: icon
            // pulses red (frame keeps authored colors; no red
            // outline, no heart badge).
            var pulse = (Math.sin(Graphics.frameCount * 0.18) + 1) * 0.5;
            var channel = Math.round(105 + 95 * pulse);
            faceTint = (255 << 16) | (channel << 8) | channel;
        }
        this._faceSprite.tint = faceTint;
        this._faceSprite.opacity = faceOpacity;
        this._hurtFaceSprite.tint = faceTint;
        var hurtEase = this._hurtBlend * this._hurtBlend *
            (3 - 2 * this._hurtBlend); // smoothstep, shared easing feel
        this._hurtFaceSprite.opacity = Math.round(faceOpacity * hurtEase);

        // N48: the 24x24 queue numeral at container (-10,-10)
        // entirely covers this 12x12 diamond at portrait (0,0)
        // (container (2,2)) whenever a rank I-III shows, so the
        // diamond contributes nothing then; suppress it. Ready
        // state stays legible via the numeral and the action
        // gauge diamond (S10). The ready reaction hop above
        // still keys on `ready` itself.
        var showReadyDiamond = ready &&
            !(this._hudQueueRank >= 1 && this._hudQueueRank <= 3);
        this._readyDiamond.visible = showReadyDiamond;
        if (showReadyDiamond) {
            var scale = 1 + Math.sin(Graphics.frameCount * 0.3) * 0.1;
            this._readyDiamond.scale.x = scale;
            this._readyDiamond.scale.y = scale;
        }

        this._guardBadge.visible = actorFacts.guarding && !dead;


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
        var partyY = screenHeight() - PARTY_H - 6;
        Window_Base.prototype.initialize.call(this, PARTY_X, partyY, PARTY_W, PARTY_H);
        this.padding = 4;
        this.createContents();
        this.openness = 255;
        this.opacity = 0;
        this.backOpacity = 0;
        this._lastFull = {};
        this._rowHeight = PARTY_ROW_H;
        this._rowSprites = [];
        this._lastStateSig = '';
        this._highlightedActor = null;
        this._manualPreviews = [];
        if (this._windowBackSprite) this._windowBackSprite.visible = false;
        if (this._windowFrameSprite) this._windowFrameSprite.visible = false;
        this._initRowSprites();
        this.refresh();
    };

    Window_PartyStatus.prototype._formationSignature =
            function(members, partyFacts) {
        var parts = [];
        for (var i = 0; i < members.length && i < PARTY_MAX_MEMBERS; i++) {
            if (partyFacts && partyFacts[i] &&
                    partyFacts[i].battler === members[i]) {
                parts.push(partyFacts[i].actorId);
            } else {
                parts.push(members[i] ?
                    battlerPresentation(members[i]).actorId : 0);
            }
        }
        return parts.join(',');
    };

    Window_PartyStatus.prototype._reconcileRows =
            function(members, partyFacts) {
        members = members || formationMembers();
        var signature = this._formationSignature(members, partyFacts);
        if (signature === this._rowFormationSignature) return;
        this._rowFormationSignature = signature;
        this._initRowSprites();
    };

    Window_PartyStatus.prototype.standardPadding = function() { return 4; };

    Window_PartyStatus.prototype._computeStatusSignature =
            function(partyFacts) {
        var parts = [];
        for (var i = 0; i < partyFacts.length &&
                i < PARTY_MAX_MEMBERS; i++) {
            var facts = partyFacts[i];
            var st = facts.states.map(function(state) {
                return state.id;
            }).join(',');
            parts.push(facts.actorId + ':' + facts.hp + '/' +
                facts.mhp + ':' + facts.mp + '/' + facts.mmp + ':' + st);
        }
        return parts.join('|');
    };

    Window_PartyStatus.prototype._initRowSprites = function() {
        for (var i = 0; i < this._rowSprites.length; i++) {
            this.removeChild(this._rowSprites[i].container);
        }
        this._rowSprites = [];
        var members = formationMembers();
        this._rowHeight = PARTY_ROW_H;

        for (var idx = 0; idx < members.length && idx < PARTY_MAX_MEMBERS; idx++) {
            var actor = members[idx];
            var rowTop = this.padding + idx * this._rowHeight;
            var container = new Sprite();
            container.x = 0;
            container.y = rowTop;
            container.z = 2;
            this.addChild(container);

            var portrait = new Sprite_AllyPortrait(actor);
            portrait.x = 0;
            portrait.y = 0;
            container.addChild(portrait);

            // Mana stars above health bar, right-aligned to its
            // right edge (indented right per example). No party
            // names, no MP/HP numerics.
            var manaStars = new Sprite_ManaStars(actor);
            manaStars.x = GAUGE_X;
            manaStars.y = 0;
            container.addChild(manaStars);

            var hpBar = new Sprite_AllyBar(actor, 'hp');
            hpBar.x = GAUGE_X;
            hpBar.y = BAR_HP_OFFSET_Y;
            container.addChild(hpBar);

            var actionBar = new Sprite_AllyBar(actor, 'action');
            actionBar.x = GAUGE_X;
            actionBar.y = BAR_HP_OFFSET_Y + BAR_HP_H + BAR_GAP_Y;
            container.addChild(actionBar);

            var queueSprite = new Sprite(BAR_ASSETS.numerals);
            queueSprite.setFrame(0, 0, 24, 24);
            queueSprite.visible = false;
            queueSprite.x = Math.round((FRAME_W - 24) / 2);
            // Bottom point flush with frame bottom, filling the
            // center gap between the frame bottom ornaments.
            queueSprite.y = FRAME_H - 24;
            container.addChild(queueSprite);

            // Status icons below the action gauge, 24x24.
            var statusW = STATUS_MAX_ICONS * STATUS_ICON_SIZE +
                (STATUS_MAX_ICONS - 1) * STATUS_ICON_GAP;
            var statusSprite = new Sprite(
                new Bitmap(statusW, STATUS_ICON_SIZE));
            statusSprite.x = GAUGE_X + STATUS_OFFSET_X;
            statusSprite.y = actionBar.y + BAR_ACT_H + STATUS_OFFSET_Y;
            container.addChild(statusSprite);

            // OP order: desaturation is never applied to
            // action_bar_full.png, only to the action frame.
            // Dimming therefore targets each plate part
            // individually instead of filtering the whole row
            // container (which desaturated the fill/trail with
            // everything else). Exempt: action fill + trail
            // (action_bar_full), and the preview/ghost/FX
            // segments riding over the fill. Desaturated:
            // portrait, mana stars, HP bar, action frame
            // (action_bar_empty) + its ready diamond, queue
            // pip and status icons. Container targets need
            // union filter bounds; leaf sprites use their own.
            // Targets/caches are built once per row rebuild;
            // the per-frame update only compares cached amounts.
            installFilterBounds(portrait);
            installFilterBounds(manaStars);
            installFilterBounds(hpBar);
            var desatTargets = [portrait, manaStars, hpBar,
                actionBar._bgSprite, actionBar._readyDiamond,
                queueSprite, statusSprite];
            var desatCaches = [];
            for (var di = 0; di < desatTargets.length; di++) {
                desatCaches.push({ lastSat: null, filter: null });
            }

            this._rowSprites.push({
                actor: actor,
                index: idx,
                container: container,
                portrait: portrait,
                hpBar: hpBar,
                manaStars: manaStars,
                actionBar: actionBar,
                queueSprite: queueSprite,
                statusSprite: statusSprite,
                desatTargets: desatTargets,
                desatCaches: desatCaches,
                baseX: 0,
                slideAmount: 0,
                slideFrom: 0,
                slideTo: 0,
                slideFrame: PARTY_ACTIVE_SLIDE_FRAMES,
                lastQueueRank: -1,
                lastStatusKey: ''
            });
        }
        this._rowFormationSignature = this._formationSignature(members);
    };

    Window_PartyStatus.prototype.previewGauge = function(actor, kind, delta, frames) {
        this._manualPreviews.push({
            actor: actor, kind: kind, delta: delta, frames: frames || 30
        });
    };

    Window_PartyStatus.prototype._applyPreviews =
            function(scene, presentation) {
        var self = this;
        function preview(actor, kind, delta) {
            if (!actor || !delta) return;
            var actorFacts = battlerPresentation(actor);
            self._rowSprites.forEach(function(row) {
                if (row.actor !== actor) return;
                var bar = kind === 'hp' ? row.hpBar : kind === 'mp' ? row.manaStars : row.actionBar;
                var max = kind === 'hp' ? actorFacts.mhp :
                    kind === 'mp' ? actorFacts.mmp : 1;
                if (bar && max > 0) bar.setPreview(delta / max, 8);
            });
        }

        this._manualPreviews = this._manualPreviews.filter(function(item) {
            preview(item.actor, item.kind, item.delta);
            item.frames--;
            return item.frames > 0;
        });

        if (!scene) return;
        presentation = presentation || battlePresentation(scene);
        var actor = presentation.turnOwner;
        var submenuPreview = presentation.submenuPreview;
        if (submenuPreview.active && submenuPreview.actor) {
            preview(submenuPreview.actor, 'mp',
                -submenuPreview.mpCost);
        }

        var targetSelection = presentation.targetSelection;
        var pending = targetSelection.action;
        if (targetSelection.active && pending) {
            var caster = targetSelection.caster || actor;
            if (pending.mpCost && caster) {
                preview(caster, 'mp', -pending.mpCost);
            }
            targetSelection.previews.forEach(function(item) {
                if (!item.isActor) return;
                preview(item.target, 'hp', item.hpDelta);
                preview(item.target, 'mp', item.mpDelta);
            });
        }
    };

    Window_PartyStatus.prototype._drawQueuePip = function(row, rank) {
        if (row.lastQueueRank === rank) return;
        row.lastQueueRank = rank;
        if (rank > 0 && rank <= 3) {
            row.queueSprite.setFrame((rank - 1) * 24, 0, 24, 24);
            row.queueSprite.visible = true;
        } else {
            row.queueSprite.visible = false;
        }
    };

    Window_PartyStatus.prototype._drawStatusIcons =
            function(row, actorFacts) {
        actorFacts = actorFacts || battlerPresentation(row.actor);
        var allIcons = actorFacts.partyStatusIcons;
        // Overflow page flip (OP order): cap 4 shown; when more
        // states exist, pages cycle every STATUS_PAGE_FRAMES:
        // current page hides (fade dip), overflow page shows,
        // repeat. Page derives from frameCount so all rows flip
        // in sync; the flip dip is applied in update().
        var pageCount = Math.max(1,
            Math.ceil(allIcons.length / STATUS_MAX_ICONS));
        var page = pageCount > 1
            ? Math.floor(Graphics.frameCount / STATUS_PAGE_FRAMES) %
                pageCount
            : 0;
        row.statusPageCount = pageCount;
        var iconStates = allIcons.slice(page * STATUS_MAX_ICONS,
            (page + 1) * STATUS_MAX_ICONS);
        var key = iconStates.join(',') + '|' + page + '/' + pageCount;
        if (key === row.lastStatusKey) return;
        var iconBmp = ImageManager.loadSystem('IconSet');
        if (iconStates.length > 0 && !(iconBmp && iconBmp.isReady())) return;
        row.lastStatusKey = key;
        var bmp = row.statusSprite.bitmap;
        bmp.clear();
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

        var scene = (typeof SceneManager !== 'undefined') ? SceneManager._scene : null;
        var presentation = battlePresentation(scene);
        var members = presentation.partyMembers;
        this._reconcileRows(members, presentation.party);
        var sig = this._computeStatusSignature(presentation.party);
        if (sig !== this._lastStateSig) {
            this._lastStateSig = sig;
            this.refresh();
        }

        var current = presentation.turnOwner;
        var currentFacts = presentation.turnOwnerFacts;
        var activeActor = this._highlightedActor ||
            (currentFacts.isActor && currentFacts.alive ? current : null);
        var targetActors = presentation.targetSelection.selectedTargets;
        var partyFactsByBattler = presentation.party;

        var self = this;
        this._rowSprites.forEach(function(row) {
            var actorFacts = null;
            for (var fi = 0; fi < partyFactsByBattler.length; fi++) {
                if (partyFactsByBattler[fi].battler === row.actor) {
                    actorFacts = partyFactsByBattler[fi];
                    break;
                }
            }
            actorFacts = actorFacts || battlerPresentation(row.actor);
            var active = row.actor === activeActor;
            var targeted = targetActors.indexOf(row.actor) >= 0;
            var slideTarget = active ? 1 : 0;
            if (slideTarget !== row.slideTo) {
                row.slideFrom = row.slideAmount;
                row.slideTo = slideTarget;
                row.slideFrame = 0;
            }
            if (row.slideFrame < PARTY_ACTIVE_SLIDE_FRAMES) {
                row.slideFrame++;
                var slideT = row.slideFrame /
                    PARTY_ACTIVE_SLIDE_FRAMES;
                row.slideAmount = row.slideFrom +
                    (row.slideTo - row.slideFrom) *
                    DoctrineCore.motion.easeOutCubic(slideT);
            } else {
                row.slideAmount = row.slideTo;
            }
            row.container.x = Math.round(row.baseX +
                row.slideAmount * PARTY_ACTIVE_SLIDE_X);
            var queueRank = actorFacts.queueRank;
            row.portrait.setHudState(active, targeted, queueRank);
            self._drawQueuePip(row, queueRank);
            self._drawStatusIcons(row, actorFacts);
            // Page-flip dip: fade out/in across the flip frame
            // when overflow pages exist (S1 ease, no hard cut).
            if (row.statusPageCount > 1) {
                var flipPhase = Graphics.frameCount %
                    STATUS_PAGE_FRAMES;
                var dip = Math.min(flipPhase,
                    STATUS_PAGE_FRAMES - flipPhase);
                row.statusSprite.opacity = dip >= 8 ? 255
                    : Math.round(40 + 215 * (dip / 8));
            } else {
                row.statusSprite.opacity = 255;
            }

            var dimCtx = presentation.participantDimming;
            var dimmed;
            var targetAlpha;
            var dimDesat;
            if (dimCtx.active) {
                dimmed = !isTargetDimParticipant(dimCtx, row.actor);
                targetAlpha = dimmed ? TARGET_DIM_OPACITY : 255;
                dimDesat = dimmed ? TARGET_DIM_DESAT : 0;
            } else {
                dimmed = !!(activeActor && !active && actorFacts.alive);
                targetAlpha = dimmed ? ALLY_DIM_OPACITY : 255;
                dimDesat = dimmed ? ALLY_DIM_DESAT : 0;
            }
            // Opacity dim still covers the whole plate (fill
            // included); only desaturation exempts the action
            // fill (see _initRowSprites target list).
            row.container.opacity += (targetAlpha - row.container.opacity) * ALLY_DIM_LERP_SPEED;
            if (Math.abs(targetAlpha - row.container.opacity) < 0.5) {
                row.container.opacity = targetAlpha;
            }
            for (var dti = 0; dti < row.desatTargets.length; dti++) {
                applyDesaturation(row.desatTargets[dti],
                    row.desatCaches[dti], dimDesat);
            }
        });

        this._applyPreviews(scene, presentation);

        for (var j = 0; j < presentation.party.length; j++) {
            var memberFacts = presentation.party[j];
            // N53: ready SE keys on the same living-and-full
            // state as the gauge marker (S9 pairing);
            // a revive at full charge replays it.
            var isFull = memberFacts.ready;
            var wasFull = !!this._lastFull[memberFacts.actorId];
            if (isFull && !wasFull) {
                AudioManager.playSe({
                    name: ALLY_READY_SE || 'Cursor2',
                    volume: ALLY_READY_SE ? 90 : 45,
                    pitch: 100,
                    pan: 0
                });
            }
            this._lastFull[memberFacts.actorId] = isFull;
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

    // ================================================================
    // Sprite_DiamondActionNode – 4-corner diamond sprite action item
    // ================================================================
    function Sprite_DiamondActionNode() { this.initialize.apply(this, arguments); }
    Sprite_DiamondActionNode.prototype = Object.create(Sprite.prototype);
    Sprite_DiamondActionNode.prototype.constructor = Sprite_DiamondActionNode;

    Sprite_DiamondActionNode.prototype.initialize = function(config) {
        Sprite.prototype.initialize.call(this);
        installFilterBounds(this);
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
        // N54: selection amount eases 0..1 over the DoctrineCore
        // standard timing (S19, 12f) with easeOutCubic (S1/S20);
        // radial offset, scale, tint and desaturation all read
        // this amount, so no selection state snaps in one frame.
        // Interruptible (S5/S16): a target flip mid-flight
        // restarts from the current amount.
        this._selAmount = 0;
        this._selAnimFrom = 0;
        this._selAnimTo = 0;
        this._selAnimFrame = 0;
        this._flashProgress = 0;
        this._vibrateFrames = 0;
        this._wiggleFrames = 0;
        this._bounceFrames = 0;
        this._popScale = 1.0;
        this._lastFilterSat = null;
        this._colorMatrixFilter = null;

        this._partsContainer = new Sprite();
        this.addChild(this._partsContainer);

        this._iconSprite = new Sprite(ACTION_ICON_BMPS[this._iconId] || DoctrineCore.skin.fallbackRect(24, 24, 'rgba(244,244,244,0.2)', '#f4f4f4'));
        this._iconSprite.anchor.x = 0.5;
        this._iconSprite.anchor.y = 0.5;
        this._iconSprite.scale.x = this._flipSide ? -1 : 1;
        this._iconSprite.scale.y = 1;
        this._iconSprite.x = 0;
        this._iconSprite.y = 0;
        this.addChild(this._iconSprite);

        // Resolved attack skill icon right on top of the diamond
        // icon, fully overlapping at the same center, native
        // IconSet cell. Shown always, default skill 1 included.
        this._skillIconSprite = new Sprite(ImageManager.loadSystem('IconSet'));
        this._skillIconSprite.anchor.x = 0.5;
        this._skillIconSprite.anchor.y = 0.5;
        this._skillIconSprite.x = 0;
        this._skillIconSprite.y = 0;
        this._skillIconSprite.visible = false;
        this.addChild(this._skillIconSprite);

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
        var clamped = Math.max(0, Math.min(1, satAmount));
        if (this._lastFilterSat === clamped) return;
        this._lastFilterSat = clamped;
        this._colorMatrixFilter = DoctrineCore.state.setDesaturation(
            this, clamped, this._colorMatrixFilter);
        if (clamped <= 0.001 && !this._colorMatrixFilter) {
            DoctrineCore.state.clearDesaturation(this);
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
        this._selAmount = 0;
        this._selAnimFrom = 0;
        this._selAnimTo = 0;
        this._selAnimFrame = 0;
        if (this._flashSprite) {
            this._flashSprite.opacity = 0;
            this._flashSprite.visible = false;
        }
        this.scale.x = 1;
        this.scale.y = 1;
        this.x = this._baseX;
        this.y = this._baseY;
    };

    // N45: the built key must be composed in exactly one place.
    // setEnabled compared label:flag while _rebuildBar stored
    // label:flag:repeatCount, so the guard never matched and
    // every per-frame _refreshNodeStates rebuilt all four nodes
    // (new label Bitmap each). The key also carries sheet
    // readiness: a node first built on the fallback rect before
    // actionmenu.png loads rebuilds once when the sheet arrives,
    // instead of latching the fallback (or rebuilding forever
    // if the sheet is missing).
    Sprite_DiamondActionNode.prototype._sheetReady = function() {
        return !!(ACTION_MENU_SHEET_BMP && ACTION_MENU_SHEET_BMP.isReady());
    };

    Sprite_DiamondActionNode.prototype._expectedBuiltKey = function(enabled, repeatCount) {
        return this._label + ':' + !!enabled + ':' + repeatCount +
            ':' + (this._sheetReady() ? 'sheet' : 'fallback');
    };

    Sprite_DiamondActionNode.prototype.setAttackSkill = function(skill) {
        // Label always reads 'Attack', never the override skill
        // name; only the database icon swaps with the resolved
        // attack skill, default skill 1 included.
        var label = 'Attack';
        var iconIndex = skill ? (skill.iconIndex || 0) : 0;
        var showIcon = !!skill;
        if (this._attackSkillId === (skill ? skill.id : 0) &&
                this._attackIconIndex === iconIndex &&
                this._label === label) return;
        this._attackSkillId = skill ? skill.id : 0;
        this._attackIconIndex = iconIndex;
        this._label = label;
        if (this._skillIconSprite) {
            this._skillIconSprite.setFrame(
                (iconIndex % 16) * 32, Math.floor(iconIndex / 16) * 32,
                32, 32);
            this._skillIconSprite.visible = showIcon;
        }
        this._repeatCount = this._computeRepeatCount();
        this._rebuildBar();
    };

    Sprite_DiamondActionNode.prototype.setEnabled = function(enabled) {
        var flag = !!enabled;
        var repeatCount = this._repeatCount || this._computeRepeatCount();
        if (this._enabled === flag &&
                this._builtKey === this._expectedBuiltKey(flag, repeatCount)) return;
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
        if (this._repeatCount === safeCount &&
                this._builtKey === this._expectedBuiltKey(this._enabled, safeCount)) {
            return;
        }
        this._repeatCount = safeCount;
        this._rebuildBar();
    };

    Sprite_DiamondActionNode.prototype._computeRepeatCount = function() {
        // Body tiles are ACTION_BODY_W wide; repeats must cover text
        // plus one pad at each end. Dividing by a smaller usable
        // width inflated every label by ~2 tiles of empty gap.
        var textW = DoctrineCore.text.width(this._label, ACTION_NODE_FONT_SZ);
        return Math.max(1, Math.ceil((textW + ACTION_TEXT_PAD_X * 2) / ACTION_BODY_W));
    };

    Sprite_DiamondActionNode.prototype._makeLabelBitmap = function(totalBodyW) {
        var bmp = new Bitmap(totalBodyW, ACTION_SPRITE_H);
        bmp.fontSize = ACTION_NODE_FONT_SZ;
        bmp.textColor = this._enabled ? '#f4f4f4' : '#87a2b6';
        bmp.outlineColor = 'rgba(38,43,68,0.85)';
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
        this._repeatCount = repeatCount;
        this._builtKey = this._expectedBuiltKey(this._enabled, repeatCount);

        var totalBodyW = repeatCount * ACTION_BODY_W;
        var halfIcon = ACTION_SPRITE_H * 0.5;
        var sheetBmp = this._sheetReady()
            ? ACTION_MENU_SHEET_BMP
            : DoctrineCore.skin.fallbackRect(ACTION_BODY_W + ACTION_BORDER_W, ACTION_SPRITE_H, 'rgba(40,51,98,0.9)', '#acb9e2');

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
        // N58: rebuilt body/label sprites have no canvas gray tone
        // yet. Force the current saturation through DoctrineCore
        // immediately; its structural reconciliation tones only
        // the replacement descendants in canvas mode.
        if (this._lastFilterSat != null) {
            var currentSat = this._lastFilterSat;
            this._lastFilterSat = null;
            this._applySaturationFilter(currentSat);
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
        // N54 selection easing (S1 ease-out, S7 hover lift reads
        // as the radial outward travel, S19 standard duration).
        var selTarget = (this._selected && this._enabled) ? 1 : 0;
        if (selTarget !== this._selAnimTo) {
            this._selAnimFrom = this._selAmount;
            this._selAnimTo = selTarget;
            this._selAnimFrame = 0;
        }
        var selDur = DoctrineCore.motion.STANDARD || 12;
        if (this._selAnimFrame < selDur) {
            this._selAnimFrame++;
            var selT = DoctrineCore.motion.easeOutCubic(
                this._selAnimFrame / selDur);
            this._selAmount = this._selAnimFrom +
                (this._selAnimTo - this._selAnimFrom) * selT;
        } else {
            this._selAmount = this._selAnimTo;
        }
        var selAmt = this._selAmount;
        var floatY = Math.sin(phase * (NODE_IDLE_FLOAT_SPEED / 0.14)) *
            NODE_IDLE_FLOAT_AMP * (1 - selAmt);
        var radialOffset = -NODE_UNSELECTED_INWARD +
            (NODE_SELECTED_OUTWARD + NODE_UNSELECTED_INWARD) * selAmt;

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

        var selScale = 1.0 + (NODE_SELECTED_SCALE - 1.0) * selAmt;
        var finalScale = selScale * bounceScale * this._popScale;
        this.scale.x = finalScale;
        this.scale.y = finalScale;

        var totalRadial = radialOffset + kick;
        this.x = Math.round(this._baseX + this._dirX * totalRadial + jx);
        this.y = Math.round(this._baseY + this._dirY * totalRadial + floatY + bounceY + jy);

        var targetOpacity;
        var baseTint;
        var baseDesat;

        if (!this._enabled) {
            targetOpacity = NODE_DISABLED_OPACITY;
            baseTint = NODE_DISABLED_TINT;
            baseDesat = NODE_DESATURATE_DISABLED;
        } else {
            targetOpacity = NODE_UNSELECTED_OPACITY +
                (NODE_SELECTED_OPACITY - NODE_UNSELECTED_OPACITY) * selAmt;
            baseTint = NODE_UNSELECTED_TINT;
            baseDesat = NODE_DESATURATE_UNSEL;
        }
        // Tint/desaturation ride the same eased amount toward
        // the selected state (white, no desaturation); quantized
        // desaturation bounds filter/tone updates per transition.
        var targetDesat = Math.round(baseDesat * (1 - selAmt) * 100) / 100;
        var targetTint = baseTint;
        if (selAmt > 0 && this._enabled) {
            var br = (baseTint >> 16) & 0xff;
            var bg = (baseTint >> 8) & 0xff;
            var bb = baseTint & 0xff;
            targetTint = (Math.round(br + (255 - br) * selAmt) << 16) |
                (Math.round(bg + (255 - bg) * selAmt) << 8) |
                Math.round(bb + (255 - bb) * selAmt);
        }

        this.opacity += (targetOpacity - this.opacity) * 0.35;
        this._partsContainer.tint = targetTint;
        this._iconSprite.tint = targetTint;
        if (this._skillIconSprite) this._skillIconSprite.tint = targetTint;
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
        Window_Selectable.prototype.initialize.call(this, 0, 0,
            screenWidth(), screenHeight());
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

        this._currentModeTint = [247, 182, 67];
        this._targetModeTint = [247, 182, 67];

        this._pointerInitialized = false;
        this._pointerCurrentRot = 0;
        this._lastPointerIndex = -1;
        this._pointerNudgeTimer = 0;
        this._pointerRecoilTimer = 0;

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
        this._diamondLeftExtent = rx;
        this._diamondRightExtent = rx;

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

        // Needle sprite is created here but added after the
        // action nodes below: compass behind actions, needle
        // above actions (OP layer order).
        this._pointerSprite = new Sprite(COMPASS_POINTER_BMP);
        this._pointerSprite.anchor.x = 0.5;
        this._pointerSprite.anchor.y =
            COMPASS_POINTER_PIVOT_Y / COMPASS_POINTER_H;
        this._pointerSprite.x = cx;
        this._pointerSprite.y = cy;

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
        this._nodesContainer.addChild(this._pointerSprite);

        this._tooltipSpr = DoctrineCore.tooltip.create({
            delay: TOOLTIP_HOVER_FRAMES,
            fontSize: FONT_SIZE_TOOLTIP,
            border: rgbToHex(this._currentModeTint)
        });
        this.addChild(this._tooltipSpr);

        this._escapeHintSpr = new Sprite(DoctrineCore.text.bitmap(
            160, ESCAPE_HINT_H, 'F \u2014 Escape', 12,
            'rgba(218,224,242,0.85)', 'center'));
        this._escapeHintSpr.anchor.x = 0.5;
        this._escapeHintSpr.x = cx;
        this._escapeHintSpr.y = cy + ry + ESCAPE_HINT_OFFSET_Y;
        this._escapeHintSpr.visible = false;
        this._nodesContainer.addChild(this._escapeHintSpr);

        this._syncEqualNodeLengths();
        this._layoutDiamondMenu(cx, cy, rx, ry);
        this._bindDocumentListeners();
        this.deactivate();
        this.close();
    };

    Window_BattleCommand.prototype._bindDocumentListeners = function() {
        if (this._listenersBound) return;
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
            document.addEventListener('mousedown', this._onDocMouseDown);
            document.addEventListener('wheel', this._onDocWheel, { passive: true });
            this._listenersBound = true;
        }
    };

    Window_BattleCommand.prototype.detachListeners = function() {
        if (!this._listenersBound) return;
        if (typeof document !== 'undefined' && document.removeEventListener) {
            if (this._onDocMouseDown) document.removeEventListener('mousedown', this._onDocMouseDown);
            if (this._onDocWheel) document.removeEventListener('wheel', this._onDocWheel);
        }
        this._listenersBound = false;
    };

    Window_BattleCommand.prototype._resetHoverTooltip = function() {
        if (this._tooltipSpr) this._tooltipSpr.hide();
    };

    Window_BattleCommand.prototype._getCursorXY = function() {
        var pos = DoctrineCore.pointer.pos();
        if (pos.x > -9999 && pos.y > -9999) return pos;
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
            DoctrineCore.audio.hover();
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

    // Original ring placement. No needle-driven radius floor
    // and no screen clamp: configured center/radii are used
    // verbatim so actions stay on the compass cardinals.
    // Runs once at init: no per-frame cost (S24).
    Window_BattleCommand.prototype._layoutDiamondMenu =
            function(cx, cy, rx, ry) {
        this._diamondCenterX = cx;
        this._diamondCenterY = cy;
        this._diamondRadiusX = rx;
        this._diamondRadiusY = ry;
        this._diamondLeftExtent = rx;
        this._diamondRightExtent = rx;
        this._compassSprite.x = cx;
        this._compassSprite.y = cy;
        this._pointerSprite.x = cx;
        this._pointerSprite.y = cy;
        var anchors = [
            [cx, cy - ry, ry], [cx - rx, cy, rx],
            [cx + rx, cy, rx], [cx, cy + ry, ry]
        ];
        for (var n = 0; n < this._nodes.length; n++) {
            var node = this._nodes[n];
            node._baseX = anchors[n][0];
            node._baseY = anchors[n][1];
            node.x = node._baseX;
            node.y = node._baseY;
            node._pointerRadius = anchors[n][2];
        }
        this._escapeHintSpr.x = cx;
        this._escapeHintSpr.y = cy + ry + ESCAPE_HINT_OFFSET_Y;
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
        var eased = DoctrineCore.motion.easeOutCubic(p);
        this._nodesContainer.opacity = Math.round(255 * eased);
        this._nodesContainer.x = Math.round(
            (1 - eased) * PAGE_SLIDE_X);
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

        var idx = this._selectedIndex;
        var node = this._nodes[idx] || this._nodes[0];
        var targetAngle = node ? node._pointerAngle : 0;

        if (idx !== this._lastPointerIndex) {
            this._lastPointerIndex = idx;
            this._pointerNudgeTimer = POINTER_NUDGE_FRAMES;
        }

        var scalePulse = 0;
        if (this._pointerNudgeTimer > 0) {
            this._pointerNudgeTimer--;
            var nt = this._pointerNudgeTimer / POINTER_NUDGE_FRAMES;
            scalePulse += Math.sin(nt * Math.PI) * POINTER_NUDGE_SCALE;
        }
        if (this._pointerRecoilTimer > 0) {
            this._pointerRecoilTimer--;
            var rt = this._pointerRecoilTimer / Math.max(1, CONFIRM_ANIM_FRAMES);
            scalePulse -= Math.sin(rt * Math.PI) * POINTER_CONFIRM_RECOIL;
        }

        if (!this._pointerInitialized) {
            this._pointerCurrentRot = targetAngle;
            this._pointerInitialized = true;
        } else {
            this._pointerCurrentRot += this._normalizeAngleDiff(targetAngle, this._pointerCurrentRot) * POINTER_ROT_LERP;
        }

        // Pivot fixed at compass center; only rotation and the
        // transient scale pulse move. Settled scale is native 1.0x
        // for the authored 28x88 needle.
        var baseScaleX = 1;
        var baseScaleY = 1;
        if (COMPASS_POINTER_BMP && COMPASS_POINTER_BMP.isReady() && COMPASS_POINTER_BMP.width > 0 && COMPASS_POINTER_BMP.height > 0) {
            baseScaleX = COMPASS_POINTER_W / COMPASS_POINTER_BMP.width;
            baseScaleY = COMPASS_POINTER_H / COMPASS_POINTER_BMP.height;
        }
        var pulseScale = 1 + scalePulse;
        this._pointerSprite.scale.x = baseScaleX * pulseScale;
        this._pointerSprite.scale.y = baseScaleY * pulseScale;
        this._pointerSprite.x = this._diamondCenterX;
        this._pointerSprite.y = this._diamondCenterY;
        this._pointerSprite.rotation = this._pointerCurrentRot;
    };

    Window_BattleCommand.prototype._hitTestAt = function(px, py) {
        var ox = this._nodesContainer ? (this._nodesContainer.x || 0) : 0;
        var oy = this._nodesContainer ? (this._nodesContainer.y || 0) : 0;
        for (var n = 0; n < this._nodes.length; n++) {
            var nd = this._nodes[n];
            if (!nd || !nd.visible) continue;
            // N43: test the visual node (icon + label body,
            // extending left for Attack/Magic, right for
            // Special/Items) at its current x/y/scale, so the
            // selected offset, wiggle and scale are honoured,
            // instead of a fixed 128x44 box on the anchor.
            var b = nd.getFocusBounds();
            var left = b.x + ox - NODE_HIT_PAD_X;
            var top = b.y + oy - NODE_HIT_PAD_Y;
            if (px >= left && px <= left + b.w + NODE_HIT_PAD_X * 2 &&
                    py >= top && py <= top + b.h + NODE_HIT_PAD_Y * 2) {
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

    Window_BattleCommand.prototype._updateHoverTooltip = function() {
        if (!this._active || !this._nodesContainer.visible || this._confirming) {
            this._resetHoverTooltip();
            return;
        }
        var pos = this._getCursorXY();
        var hit = this._hitTestAt(pos.x, pos.y);
        if (!hit || !hit.node) {
            this._resetHoverTooltip();
            return;
        }
        // Position in the hover key preserves the prior semantics:
        // any cursor movement restarts the dwell, so the tooltip
        // appears only after the cursor rests on a node.
        this._tooltipSpr._opts.border = rgbToHex(this._currentModeTint);
        this._tooltipSpr.updateHover(
            hit.node._symbol + '_' + hit.index + '|' + pos.x + ',' + pos.y,
            this._formatTooltipText(hit.node), pos.x, pos.y);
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
            DoctrineCore.audio.hover();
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
        var actorFacts = battlerPresentation(actor);
        var canAtk = !actor || actorFacts.canAttack;
        if (actor && this._nodes[0]) {
            this._nodes[0].setAttackSkill(
                actorFacts.basicAttackSkill);
        }
        var itemLocked = actorFacts.itemUsedThisTurn;
        if (this._nodes[0]) this._nodes[0].setEnabled(!!canAtk);
        if (this._nodes[1]) this._nodes[1].setEnabled(true);
        if (this._nodes[2]) this._nodes[2].setEnabled(true);
        if (this._nodes[3]) this._nodes[3].setEnabled(!itemLocked);
        if (this._escapeHintSpr) {
            var scene = (typeof SceneManager !== 'undefined') ?
                SceneManager._scene : null;
            this._escapeHintSpr.visible =
                battlePresentation(scene).canEscape;
        }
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
        this._pulseFrame += 0.14;

        if (Input.isTriggered('flee')) {
            this._resetHoverTooltip();
            var scene = (typeof SceneManager !== 'undefined') ?
                SceneManager._scene : null;
            if (!battlePresentation(scene).canEscape) {
                DoctrineCore.audio.buzzer();
                return;
            }
            this.deactivate();
            this.close();
            this.callHandler('escape');
            return;
        }

        if (this._pendingRightClickCancel || (TouchInput && TouchInput.isCancelled()) || Input.isTriggered('cancel') || Input.isTriggered('escape') || isExtraKeyPressed(EXTRA_CANCEL_CODES)) {
            this._pendingRightClickCancel = false;
            this._consumeTouchInput();
            this._resetHoverTooltip();
            DoctrineCore.audio.cancel();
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
                DoctrineCore.audio.hover();
            }
        } else if (Input.isRepeated('left')) {
            if (this._selectedIndex !== 1) {
                this._selectedIndex = 1;
                this._resetHoverTooltip();
                DoctrineCore.audio.hover();
            }
        } else if (Input.isRepeated('right')) {
            if (this._selectedIndex !== 2) {
                this._selectedIndex = 2;
                this._resetHoverTooltip();
                DoctrineCore.audio.hover();
            }
        } else if (Input.isRepeated('down')) {
            if (this._selectedIndex !== 3) {
                this._selectedIndex = 3;
                this._resetHoverTooltip();
                DoctrineCore.audio.hover();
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
            DoctrineCore.audio.buzzer();
            return;
        }
        DoctrineCore.audio.confirm();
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
        // Module-scoped reveal state belongs to one battle only.
        _hudRevealAlpha = 0;
        if (typeof _BUI_Scene_Battle_create === 'function') _BUI_Scene_Battle_create.call(this);
        this.addChild(this._tpGaugeWindow      = new Window_TPGauge());
        this.addChild(this._bossHpGauge        = new Sprite_BossHpGauge());
        this.addChild(this._announcementBanner = new Sprite_AnnouncementBanner());
        this.addChild(this._comboFloating      = new Sprite_ComboFloating());
        this.addChild(this._partyStatusWindow  = new Window_PartyStatus());
    };

    var _BUI_Scene_Battle_createBattlerSprites = Scene_Battle.prototype.createBattlerSprites;
    Scene_Battle.prototype.createBattlerSprites = function() {
        if (typeof _BUI_Scene_Battle_createBattlerSprites === 'function') {
            _BUI_Scene_Battle_createBattlerSprites.call(this);
        }
        this._turnEdgeSnake = DoctrineCore.snake.createContour({
            color: 'yellow',
            thickness: EDGE_SNAKE_THICKNESS,
            length: EDGE_SNAKE_LENGTH,
            speed: EDGE_SNAKE_SPEED
        });
        this._turnEdgeSnake.setSnakeColors(EDGE_SNAKE_HEAD_RGB, EDGE_SNAKE_TAIL_RGB);
        this._turnEdgeSnakeAttachedTo = null;
    };

    var _BUI_Scene_Battle_createCommandWindow = Scene_Battle.prototype.createCommandWindow;
    Scene_Battle.prototype.createCommandWindow = function() {
        if (typeof _BUI_Scene_Battle_createCommandWindow === 'function') {
            _BUI_Scene_Battle_createCommandWindow.call(this);
        }
        if (this._commandWindow) {
            var self = this;
            ['magic', 'special', 'items', 'cancel'].forEach(function(command) {
                self._commandWindow.setHandler(command, function() {
                    dispatchBattleInputIntent(self, {
                        type: 'command', command: command
                    });
                });
            });
        }
    };

    var _BUI_Scene_Battle_terminate = Scene_Battle.prototype.terminate;
    Scene_Battle.prototype.terminate = function() {
        if (this._commandWindow && typeof this._commandWindow.detachListeners === 'function') {
            this._commandWindow.detachListeners();
        }
        _hudRevealAlpha = 0;
        if (typeof _BUI_Scene_Battle_terminate === 'function') {
            _BUI_Scene_Battle_terminate.call(this);
        }
    };

    Scene_Battle.prototype.onCommandSubmenu = function(type) {
        var presentation = battlePresentation(this);
        if (type === 'items' &&
                presentation.turnOwnerFacts.itemUsedThisTurn) {
            DoctrineCore.audio.buzzer();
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
                factor: 1,
                satCache: { lastSat: null, filter: null }
            };
        }
        return sprite._allyDimState;
    };

    Scene_Battle.prototype._isAllySelectionActive = function() {
        return battlePresentation(this).allySelectionActive;
    };

    Scene_Battle.prototype._applyBattlerDim = function(sp, state, factor, desat, tint) {
        if (!sp || !state) return;
        applyDesaturation(sp, state.satCache, desat);
        if (state.originalTint == null) {
            state.originalTint = sp.tint;
        }
        if (factor < 1) {
            sp.tint = tint;
        } else if (state.originalTint != null) {
            sp.tint = state.originalTint;
        }
        state.factor = factor;
        state.wasDimmed = factor < 1;
        if (sp.visible && sp._scanlinePhase !== 'hidden') {
            var targetOpacity = Math.round(255 * factor);
            sp.opacity += (targetOpacity - sp.opacity) * ALLY_DIM_LERP_SPEED;
            if (Math.abs(targetOpacity - sp.opacity) < 0.5) {
                sp.opacity = targetOpacity;
            }
        }
    };

    Scene_Battle.prototype._updateAllyTurnHighlightAndDimming = function() {
        var presentation = battlePresentation(this);
        var activeHighlightAlly = presentation.activeHighlightAlly;
        var turnBattler = presentation.turnHighlightBattler;

        if (this._partyStatusWindow && this._partyStatusWindow.setHighlightedActor) {
            this._partyStatusWindow.setHighlightedActor(activeHighlightAlly);
        }

        var dimCtx = presentation.participantDimming;
        for (var i = 0; i < presentation.battleParty.length; i++) {
            var memberFacts = presentation.battleParty[i];
            var member = memberFacts.battler;
            var sp = (member && this._spriteFor) ? this._spriteFor(member) : null;
            if (!sp || sp._deathStarted || memberFacts.dead) continue;

            var dimState = this._ensureBattlerDimState(sp);
            if (dimCtx.active) {
                var participant = isTargetDimParticipant(dimCtx, member);
                this._applyBattlerDim(sp, dimState,
                    participant ? 1 : TARGET_DIM_FACTOR,
                    participant ? 0 : TARGET_DIM_DESAT,
                    TARGET_DIM_TINT);
            } else {
                var shouldDim = !!(activeHighlightAlly &&
                    member !== activeHighlightAlly && memberFacts.alive);
                this._applyBattlerDim(sp, dimState,
                    shouldDim ? ALLY_DIM_FACTOR : 1,
                    shouldDim ? ALLY_DIM_DESAT : 0,
                    ALLY_DIM_TINT);
            }
        }

        this._updateTurnEdgeSnake(turnBattler);
    };


    Scene_Battle.prototype._ensureEnemyTargetDimState = function(sprite) {
        if (!sprite) return null;
        if (!sprite._enemyTargetDimState) {
            sprite._enemyTargetDimState = {
                wasDimmed: false,
                factor: 1,
                satCache: { lastSat: null, filter: null }
            };
        }
        return sprite._enemyTargetDimState;
    };

    Scene_Battle.prototype._updateEnemyTargetDimming = function() {
        var presentation = battlePresentation(this);
        var dimCtx = presentation.participantDimming;
        for (var i = 0; i < presentation.troop.length; i++) {
            var enemyFacts = presentation.troop[i];
            var enemy = enemyFacts.battler;
            var sp = (enemy && this._spriteFor) ? this._spriteFor(enemy) : null;
            if (!sp || sp._deathStarted || enemyFacts.dead) continue;
            var state = this._ensureEnemyTargetDimState(sp);
            var participant = !dimCtx.active ||
                isTargetDimParticipant(dimCtx, enemy);
            this._applyBattlerDim(sp, state,
                participant ? 1 : TARGET_DIM_FACTOR,
                participant ? 0 : TARGET_DIM_DESAT,
                TARGET_DIM_TINT);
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
        if (typeof _BUI_Scene_Battle_update === 'function') _BUI_Scene_Battle_update.call(this);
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
    window.Sprite_BattlerEdgeSnake  = DoctrineCore.snake.ContourSnake;
    window.BattleUIDesaturationMatrix = DoctrineCore.state.desaturationMatrix;
})();