/*:
 * @plugindesc v1.9.8 Battle UI: TP gauge, integrated actor plates, boss HP gauge, announcement banner, combo counter, diamond action menu, hover tooltips, and ally highlight/dimming.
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
 * Layout is authored at 960x540 and derived from the active
 * Graphics size (see battleLayout): top gauges center, party
 * plates anchor bottom-left, the diamond menu anchors
 * bottom-right, and every component repositions (the TP gauge
 * rebuilds) only when the active size changes.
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
    // N56: layout derives from the active Graphics size, never
    // from a size captured at plugin load. BattleUI loads before
    // CustomResolution in plugins.js, so at load time Graphics
    // still holds the MV default (816x624); CustomResolution
    // applies its target in SceneManager.initGraphics, before
    // any battle scene constructs HUD components. Every HUD
    // component therefore reads the live size through the
    // cached battleLayout() derivation below (defined after
    // the geometry constants it consumes) and repositions or
    // rebuilds only when that size actually changes.
    // AUTHORED_W/H is the 960x540 space every constant in this
    // file was tuned in; derivation reproduces it exactly.
    var AUTHORED_W = 960;
    var AUTHORED_H = 540;

    function screenWidth() {
        return Graphics.width || AUTHORED_W;
    }

    function screenHeight() {
        return Graphics.height || AUTHORED_H;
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

    // Top HUD layout (960x540 authored base). TP_Y/TP_H only
    // anchor the announcement row below the TP/boss stack.
    // The TP bar is procedural, so its width derives from the
    // active size up to the authored maximum (880 = 960 - 80,
    // 40px side margins); it is redrawn at the derived width,
    // never stretched (S23). The boss gauge is an authored
    // 816x15 sprite pair and always renders native (S23),
    // centered; below 816px screen width its ends crop
    // symmetrically instead of scaling.
    var TP_Y = 8,   TP_H = 24;
    var TP_BAR_MAX_W = 880;
    var TP_SIDE_MARGIN = 40;
    var BOSS_BAR_W = 816;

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
    // them and the long needle is a layer above them. The
    // params plus offsets name the ring center in authored
    // 960x540 space: shipped 480+240, 450-13 = 720,437 with
    // radii 64x56 (Attack anchor 720,381, Magic 656,437,
    // Special 784,437, Items 720,493). battleLayout re-anchors
    // that center to the active screen's bottom-right corner,
    // preserving its authored distances from the right and
    // bottom edges (240 and 103) at any other size.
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

    // ================================================================
    // N56 active-size layout derivation (C1/C2/C3).
    //
    // One cached scalar record, recomputed only when the live
    // Graphics size differs from the cached key; the steady
    // state is two scalar reads and two compares per caller,
    // no allocation. Components compare their applied fields
    // against the record and reposition/rebuild only on a
    // change, so a mid-battle size change (CustomResolution
    // re-apply, another plugin resizing Graphics) settles in
    // one frame and then costs nothing.
    //
    // Anchoring rules, all exact at the authored 960x540:
    // - TP bar: centered, width = min(880, w - 80) so the
    //   authored 40px side margins hold on narrower screens
    //   and the bar stops growing past its authored width on
    //   wider ones (keeping its +64px relationship to the
    //   native 816px boss gauge).
    // - Boss gauge: native 816px sprite, centered (x may go
    //   negative below 816px wide: symmetric crop, no stretch).
    // - Announcement: centered; max width capped to w - 16 so
    //   the banner never clips on narrow screens.
    // - Combo counter: right-anchored (w - 30), top row fixed.
    // - Party plates: left edge fixed at PARTY_X, bottom edge
    //   anchored 6px above the active height. Plate count and
    //   row geometry are size-independent (max 3 heroes).
    // - Diamond menu: center keeps its authored distances
    //   from the right/bottom edges, then clamps so the full
    //   ring (node labels included) stays on screen at small
    //   sizes; the clamp is inactive at 960x540 and 816x624.
    // ================================================================
    var _layout = {
        w: 0, h: 0,
        tpW: TP_BAR_MAX_W, tpX: TP_SIDE_MARGIN,
        bossX: 72, centerX: 480, annMaxW: ANN_MAX_W,
        comboX: 930, partyY: 307,
        diamondCx: 720, diamondCy: 437
    };

    function battleLayout() {
        var w = screenWidth();
        var h = screenHeight();
        if (w === _layout.w && h === _layout.h) return _layout;
        _layout.w = w;
        _layout.h = h;

        _layout.tpW = Math.min(TP_BAR_MAX_W,
            Math.max(120, w - TP_SIDE_MARGIN * 2));
        _layout.tpX = Math.max(0,
            Math.floor((w - _layout.tpW) / 2));
        _layout.bossX = Math.floor((w - BOSS_BAR_W) / 2);
        _layout.centerX = Math.floor(w / 2);
        _layout.annMaxW = Math.min(ANN_MAX_W, Math.max(
            ANN_LEFT_W + ANN_MIN_MID_W + ANN_RIGHT_W, w - 16));
        _layout.comboX = w - 30;
        _layout.partyY = Math.max(0, h - PARTY_H - 6);

        // Authored center distances from the right/bottom
        // edges, preserved at the active size.
        var cx = w - (AUTHORED_W -
            (DIAMOND_CENTER_X + DIAMOND_OFFSET_X));
        var cy = h - (AUTHORED_H -
            (DIAMOND_CENTER_Y + DIAMOND_OFFSET_Y));
        // Ring extents: label body is at most 3 tiles + border
        // past the icon half-width (equalized node lengths for
        // the four fixed labels); bottom extent includes the
        // escape hint below the Items node. 4px pad matches
        // the node hit pad.
        var sideExtent = DIAMOND_RADIUS_X + ACTION_SPRITE_H / 2 +
            3 * ACTION_BODY_W + ACTION_BORDER_W + 4;
        var topExtent = DIAMOND_RADIUS_Y + ACTION_SPRITE_H / 2 + 4;
        var bottomExtent = DIAMOND_RADIUS_Y +
            ESCAPE_HINT_OFFSET_Y + ESCAPE_HINT_H + 4;
        _layout.diamondCx = w < sideExtent * 2
            ? Math.floor(w / 2)
            : Math.max(sideExtent, Math.min(w - sideExtent, cx));
        _layout.diamondCy = h < topExtent + bottomExtent
            ? Math.floor(h / 2)
            : Math.max(topExtent,
                Math.min(h - bottomExtent, cy));
        return _layout;
    }

    // Diagnostic surface (playtest console: BattleHUDLayout()).
    // Returns the live cache record; read-only by convention.
    window.BattleHUDLayout = battleLayout;

    // Release a bitmap solely owned by the caller (layout
    // rebuild replacement). MV Bitmap has no dispose();
    // destroying the PIXI base texture releases the GPU
    // upload. Never call on shared/handed-out bitmaps.
    function disposeOwnedBitmap(bmp) {
        if (bmp && bmp._baseTexture &&
                typeof bmp._baseTexture.destroy === 'function') {
            bmp._baseTexture.destroy();
        }
    }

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
                typeof BattlePresentationSelector.dimming !== 'function' ||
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

    // Post-phase dimming/highlight facts only. Unlike
    // battlePresentation(), this never forces the full HUD fact
    // graph to rebuild after Scene_Battle's phase mutation.
    function battleDimming(scene) {
        return requireBattlePresentationSelector().dimming(scene);
    }

    function battlerPresentation(battler) {
        return requireBattlePresentationSelector().battler(battler);
    }

    function dispatchBattleInputIntent(scene, intent) {
        return BattlePresentationSelector.dispatchInputIntent(
            scene, intent);
    }

    function targetDimContext(scene) {
        return battleDimming(scene).participantDimming;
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
    // group/mana stars, diamond node) therefore reports 0x0.
    // WebGLFilterManager uses getBounds as the filter area, so
    // attaching the DoctrineCore desaturation filter to such a
    // container rendered every child into a 0x0 filter texture:
    // unselected diamond options and non-turn party plates
    // vanished, while the selected/active one (desaturation 0,
    // filter detached) stayed visible. Override getBounds on
    // those containers so the filter area covers the whole
    // plate/node (S10: dimmed state stays legible; S15: area
    // stays element-sized, not fullscreen).
    //
    // S24 (item 05): containers with fixed authored geometry pass
    // a local rect; getBounds then transforms its four corners by
    // worldTransform only -- no descendant traversal, no per-leaf
    // PIXI.Rectangle allocation. The rect object is read live, so
    // owners with rebuildable geometry (diamond node label width)
    // mutate it in place. Containers with genuinely dynamic
    // extents (mana-star glow scale) keep the recursive union,
    // computed analytically from frame/anchor/worldTransform
    // instead of PIXI.Sprite.prototype.getBounds (one Rectangle
    // allocation per leaf per call, plus a negative-scale mirror
    // correction: shipped PIXI 2.2.9 takes abs() of a negative
    // world scale in its axis-aligned branch, so a flipped sprite
    // reports bounds mirrored to the wrong side of its origin.
    // True-corner transform below is exact for flipped and
    // rotated leaves alike).
    function collectLeafBounds(node, acc) {
        if (!node || node.visible === false) return;
        var frame = node.texture && node.texture.frame;
        var wt = node.worldTransform;
        if (frame && frame.width > 0 && frame.height > 0 && wt) {
            var anchor = node.anchor;
            var x1 = -(anchor ? anchor.x : 0) * frame.width;
            var x2 = x1 + frame.width;
            var y1 = -(anchor ? anchor.y : 0) * frame.height;
            var y2 = y1 + frame.height;
            var cx, cy;
            cx = wt.a * x1 + wt.c * y1 + wt.tx;
            cy = wt.b * x1 + wt.d * y1 + wt.ty;
            if (cx < acc.minX) acc.minX = cx;
            if (cx > acc.maxX) acc.maxX = cx;
            if (cy < acc.minY) acc.minY = cy;
            if (cy > acc.maxY) acc.maxY = cy;
            cx = wt.a * x2 + wt.c * y1 + wt.tx;
            cy = wt.b * x2 + wt.d * y1 + wt.ty;
            if (cx < acc.minX) acc.minX = cx;
            if (cx > acc.maxX) acc.maxX = cx;
            if (cy < acc.minY) acc.minY = cy;
            if (cy > acc.maxY) acc.maxY = cy;
            cx = wt.a * x2 + wt.c * y2 + wt.tx;
            cy = wt.b * x2 + wt.d * y2 + wt.ty;
            if (cx < acc.minX) acc.minX = cx;
            if (cx > acc.maxX) acc.maxX = cx;
            if (cy < acc.minY) acc.minY = cy;
            if (cy > acc.maxY) acc.maxY = cy;
            cx = wt.a * x1 + wt.c * y2 + wt.tx;
            cy = wt.b * x1 + wt.d * y2 + wt.ty;
            if (cx < acc.minX) acc.minX = cx;
            if (cx > acc.maxX) acc.maxX = cx;
            if (cy < acc.minY) acc.minY = cy;
            if (cy > acc.maxY) acc.maxY = cy;
        }
        var kids = node.children || [];
        for (var i = 0; i < kids.length; i++) {
            collectLeafBounds(kids[i], acc);
        }
    }

    function installFilterBounds(sprite, fixedLocalBounds) {
        if (!sprite || sprite._battleUiUnionBounds) return;
        sprite._battleUiUnionBounds = true;
        // Reused accumulator: getBounds runs per filtered container
        // per render; the only allocation left is the returned
        // Rectangle, which PIXI may retain for the filter pass.
        var acc = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
        sprite.getBounds = function() {
            acc.minX = Infinity;
            acc.minY = Infinity;
            acc.maxX = -Infinity;
            acc.maxY = -Infinity;
            if (fixedLocalBounds && this.worldTransform) {
                var wt = this.worldTransform;
                var fx1 = fixedLocalBounds.x;
                var fy1 = fixedLocalBounds.y;
                var fx2 = fx1 + fixedLocalBounds.width;
                var fy2 = fy1 + fixedLocalBounds.height;
                var cx, cy;
                cx = wt.a * fx1 + wt.c * fy1 + wt.tx;
                cy = wt.b * fx1 + wt.d * fy1 + wt.ty;
                acc.minX = acc.maxX = cx;
                acc.minY = acc.maxY = cy;
                cx = wt.a * fx2 + wt.c * fy1 + wt.tx;
                cy = wt.b * fx2 + wt.d * fy1 + wt.ty;
                if (cx < acc.minX) acc.minX = cx;
                if (cx > acc.maxX) acc.maxX = cx;
                if (cy < acc.minY) acc.minY = cy;
                if (cy > acc.maxY) acc.maxY = cy;
                cx = wt.a * fx2 + wt.c * fy2 + wt.tx;
                cy = wt.b * fx2 + wt.d * fy2 + wt.ty;
                if (cx < acc.minX) acc.minX = cx;
                if (cx > acc.maxX) acc.maxX = cx;
                if (cy < acc.minY) acc.minY = cy;
                if (cy > acc.maxY) acc.maxY = cy;
                cx = wt.a * fx1 + wt.c * fy2 + wt.tx;
                cy = wt.b * fx1 + wt.d * fy2 + wt.ty;
                if (cx < acc.minX) acc.minX = cx;
                if (cx > acc.maxX) acc.maxX = cx;
                if (cy < acc.minY) acc.minY = cy;
                if (cy > acc.maxY) acc.maxY = cy;
            } else {
                collectLeafBounds(this, acc);
            }
            var rx = 0, ry = 0, rw = 0, rh = 0;
            if (acc.maxX > acc.minX && acc.maxY > acc.minY) {
                // Integer-snap (N60): fractional bounds oscillate
                // with animated leaf scale (mana-star glow), and
                // PIXI resamples the whole filtered row at that
                // sub-pixel offset each frame: gauge flicker on
                // dimmed rows. Floor min / ceil max, 2px pad.
                var snapMinX = Math.floor(acc.minX);
                var snapMinY = Math.floor(acc.minY);
                rx = snapMinX - 2;
                ry = snapMinY - 2;
                rw = Math.ceil(acc.maxX) - snapMinX + 4;
                rh = Math.ceil(acc.maxY) - snapMinY + 4;
            }
            if (typeof PIXI !== 'undefined' && PIXI.Rectangle) {
                return new PIXI.Rectangle(rx, ry, rw, rh);
            }
            return { x: rx, y: ry, width: rw, height: rh };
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
    // Window_TPGauge - fully rendered gauge, 880x11 at the
    // authored 960x540 (wider than the 816px boss HP bar and
    // thinner than its height (15px), same top-center
    // position), narrower on narrower screens per battleLayout.
    // Drawn in the shared gauge language (skewed polygon,
    // #262b44 track, banded fill, #5c3021 outline) with a
    // premium gold palette, segment diamonds, specular line
    // and procedural shimmer marking TP as a special resource.
    // No tp_empty / tp_full / flowshader sprite dependency.
    // ================================================================
    var TP_BAR_H = 11;
    var TP_TOP_MARGIN = 4;
    var TP_PALETTE = DoctrineCore.gauge.palettes.tp;
    var TP_SHIMMER_SPEED = 1.6;

    function Window_TPGauge() { this.initialize.apply(this, arguments); }
    Window_TPGauge.prototype = Object.create(Window_Base.prototype);
    Window_TPGauge.prototype.constructor = Window_TPGauge;

    Window_TPGauge.prototype.initialize = function() {
        var layout = battleLayout();
        this._barW = layout.tpW;
        Window_Base.prototype.initialize.call(this, layout.tpX,
            TP_TOP_MARGIN, layout.tpW, TP_BAR_H);
        this.padding = 0;
        this.opacity = 0;
        this.backOpacity = 0;
        this.contentsOpacity = 255;
        this.openness = 255;
        this.visible = true;
        this._hideWindowChrome();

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
        // S24 item 13 scalar dirty fields: the static base/top
        // layers redraw only when fill/trail/segment values
        // change; shimmer and segment pulse are moving clipped
        // overlays updated on the former 2-frame bucket, so no
        // 880x11 canvas redraws or texture uploads occur while
        // TP merely shimmers.
        this._baseFillW = -1;
        this._baseTrailW = -1;
        this._topFillW = -1;
        this._topSegLevel = -1;
        this._maskFillW = -1;
        this._lastPhaseBucket = -1;
        this._lastSparkFrame = -2;
        this._fillWidth = 0;

        this._gaugeSprite = new Sprite();
        this._gaugeSprite.x = 0;
        this._gaugeSprite.y = 0;
        this.addChild(this._gaugeSprite);

        // Segment rarity pulse: solid overlay, alpha carries the
        // former rgba pulse value; frame width carries the
        // completed-segment span (its right edge sits under the
        // segment divider drawn in the top layer).
        this._pulseSprite = new Sprite();
        this._pulseSprite.visible = false;
        this.addChild(this._pulseSprite);

        // Shimmer: pre-rendered diagonal band pattern one period
        // wider than the bar; the sprite translates by the
        // bucketed shimmer phase instead of redrawing bands.
        this._shimmerSprite = new Sprite();
        this._shimmerSprite.x = -72;
        this._shimmerSprite.visible = false;
        this.addChild(this._shimmerSprite);

        // Fill-path clip shared by pulse + shimmer, rebuilt only
        // when the fill width changes. The mask graphics must be
        // in the display tree for its transform to track.
        this._fillMask = (typeof PIXI !== 'undefined' &&
            PIXI.Graphics) ? new PIXI.Graphics() : null;
        if (this._fillMask) {
            this.addChild(this._fillMask);
            this._pulseSprite.mask = this._fillMask;
            this._shimmerSprite.mask = this._fillMask;
        }

        // Static top layer: specular line, dividers, diamonds,
        // outlines -- above pulse/shimmer exactly as the former
        // single-canvas draw order.
        this._gaugeTopSprite = new Sprite();
        this.addChild(this._gaugeTopSprite);
        this._buildBarBitmaps(this._barW);

        // Segment-complete sparks on their own small overlay,
        // redrawn only while the 20f animation runs.
        this._sparkSprite = new Sprite(new Bitmap(96, TP_BAR_H));
        this._sparkSprite.visible = false;
        this.addChild(this._sparkSprite);

        this.refresh();
        this._displayRatio = this._currentRatio;
        this._trailRatio = this._currentRatio;
        this._drawGauge(true);
    };

    Window_TPGauge.prototype._hideWindowChrome = function() {
        if (this._windowBackSprite)   this._windowBackSprite.visible   = false;
        if (this._windowFrameSprite)  this._windowFrameSprite.visible  = false;
        if (this._windowContentsSprite) {
            this._windowContentsSprite.visible = true;
            this._windowContentsSprite.alpha = 1;
        }
    };

    // (Re)build the four width-dependent bitmaps at barW.
    // Runs at construction and on active-size change only;
    // replaced bitmaps are solely owned here, so their GPU
    // uploads are released (C5). The pulse frame is reset to
    // the full bitmap: _drawGauge re-frames it to the
    // completed-segment span on the same frame via the dirty
    // fields _syncLayout resets.
    Window_TPGauge.prototype._buildBarBitmaps = function(barW) {
        var oldGauge = this._gaugeSprite.bitmap;
        var oldPulse = this._pulseSprite.bitmap;
        var oldShimmer = this._shimmerSprite.bitmap;
        var oldTop = this._gaugeTopSprite.bitmap;

        this._gaugeSprite.bitmap = new Bitmap(barW, TP_BAR_H);

        var pulseBmp = new Bitmap(barW, TP_BAR_H);
        pulseBmp.fillRect(0, 0, barW, TP_BAR_H, '#fef4e2');
        this._pulseSprite.bitmap = pulseBmp;
        this._pulseSprite.setFrame(0, 0, barW, TP_BAR_H);

        var shimmerBmp = new Bitmap(barW + 72, TP_BAR_H);
        var sctx = shimmerBmp._context;
        sctx.save();
        sctx.fillStyle = 'rgba(244,244,244,0.16)';
        for (var sx0 = 0; sx0 < barW + 72; sx0 += 72) {
            sctx.beginPath();
            sctx.moveTo(sx0, TP_BAR_H);
            sctx.lineTo(sx0 + 10, 0);
            sctx.lineTo(sx0 + 26, 0);
            sctx.lineTo(sx0 + 16, TP_BAR_H);
            sctx.closePath();
            sctx.fill();
        }
        sctx.restore();
        shimmerBmp._setDirty();
        this._shimmerSprite.bitmap = shimmerBmp;

        this._gaugeTopSprite.bitmap = new Bitmap(barW, TP_BAR_H);

        disposeOwnedBitmap(oldGauge);
        disposeOwnedBitmap(oldPulse);
        disposeOwnedBitmap(oldShimmer);
        disposeOwnedBitmap(oldTop);
    };

    // N56: apply the active-size layout. Steady state is one
    // scalar compare; a width change rebuilds bitmaps and
    // resets every draw-dirty field so base/top/mask/pulse/
    // shimmer repaint at the new width on this frame. The
    // window width setter refreshes window parts, so chrome
    // hiding is reapplied after it.
    Window_TPGauge.prototype._syncLayout = function(layout) {
        if (layout.tpW !== this._barW) {
            this._barW = layout.tpW;
            this.width = layout.tpW;
            this._hideWindowChrome();
            this._buildBarBitmaps(layout.tpW);
            this._baseFillW = -1;
            this._baseTrailW = -1;
            this._topFillW = -1;
            this._topSegLevel = -1;
            this._maskFillW = -1;
            this._lastPhaseBucket = -1;
            this._phaseSegLevel = -1;
            this._lastSparkFrame = -2;
        }
        if (this.x !== layout.tpX) this.x = layout.tpX;
        if (this.y !== TP_TOP_MARGIN) this.y = TP_TOP_MARGIN;
    };

    Window_TPGauge.prototype.update = function() {
        Window_Base.prototype.update.call(this);
        if (this.alpha !== 1) this.alpha = 1;

        var hudAlpha = updateHudRevealAlpha();
        var hudVisible = hudAlpha > 0;
        if (this.visible !== hudVisible) this.visible = hudVisible;
        if (this.opacity !== 0) this.opacity = 0;
        if (this.contentsOpacity !== hudAlpha) {
            this.contentsOpacity = hudAlpha;
        }
        // Layout sync runs even while hidden so a size change
        // during the intro reveal is already settled when the
        // gauge fades in; steady state is scalar compares.
        var layout = battleLayout();
        this._syncLayout(layout);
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
        var gaugeX = layout.tpX + shakeX;
        if (this.x !== gaugeX) this.x = gaugeX;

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

    // Layered gauge (S24 item 13). Draw order and sampled
    // values are identical to the former single-canvas redraw:
    // base (track/trail/banded fill) -> segment pulse ->
    // shimmer -> top (specular/dividers/diamonds/outlines) ->
    // sparks. Base/top/mask rebuild only on value change;
    // pulse alpha and shimmer x advance on the same 2-frame
    // bucket the former redraw used, reading the same
    // _pulseFrame/_shimmerX samples.
    Window_TPGauge.prototype._drawGauge = function(force) {
        if (!this._gaugeSprite || !this._gaugeSprite.bitmap) return;
        var barW = this._barW;
        var fillW = Math.floor((barW - 5) * this._displayRatio);
        var trailW = Math.floor((barW - 5) * this._trailRatio);
        var segLevel = this._lastSegmentLevel;
        this._fillWidth = fillW;

        var baseDirty = force || fillW !== this._baseFillW ||
            trailW !== this._baseTrailW;
        if (baseDirty) {
            this._baseFillW = fillW;
            this._baseTrailW = trailW;
            this._drawGaugeBase(fillW, trailW);
        }
        if (force || fillW !== this._maskFillW) {
            this._maskFillW = fillW;
            this._rebuildFillMask(fillW);
        }
        if (force || fillW !== this._topFillW ||
                segLevel !== this._topSegLevel) {
            this._topFillW = fillW;
            this._topSegLevel = segLevel;
            this._drawGaugeTop(fillW, segLevel);
        }

        // Pulse/shimmer overlays: visibility is value-driven;
        // phase syncs on bucket change and on any value change
        // (the former redraw sampled current phase then too).
        var pulseVisible = segLevel > 0 && fillW > 0;
        if (this._pulseSprite.visible !== pulseVisible) {
            this._pulseSprite.visible = pulseVisible;
        }
        var shimmerVisible = fillW > 0;
        if (this._shimmerSprite.visible !== shimmerVisible) {
            this._shimmerSprite.visible = shimmerVisible;
        }
        var phaseBucket = Math.floor(this._pulseFrame / 2);
        if (force || baseDirty || segLevel !== this._phaseSegLevel ||
                (fillW > 0 && phaseBucket !== this._lastPhaseBucket)) {
            this._lastPhaseBucket = phaseBucket;
            this._phaseSegLevel = segLevel;
            if (pulseVisible) {
                var pulse = 0.10 + 0.08 *
                    (Math.sin(this._pulseFrame * 0.09) + 1) * 0.5;
                this._pulseSprite.alpha = pulse;
                this._pulseSprite.setFrame(0, 0,
                    Math.floor((barW / 3) * segLevel), TP_BAR_H);
            }
            if (shimmerVisible) {
                this._shimmerSprite.x = -72 + this._shimmerX;
            }
        }

        // Sparks overlay redraws only on animation frames.
        if (this._animFrame !== this._lastSparkFrame) {
            this._lastSparkFrame = this._animFrame;
            this._drawSparks();
        }
    };

    Window_TPGauge.prototype._rebuildFillMask = function(fillW) {
        if (!this._fillMask) return;
        var mask = this._fillMask;
        mask.clear();
        if (fillW <= 0) return;
        mask.beginFill(0xffffff, 1);
        mask.drawPolygon([4, 1, fillW + 4, 1,
            Math.max(0, fillW), TP_BAR_H - 1, 0, TP_BAR_H - 1]);
        mask.endFill();
    };

    Window_TPGauge.prototype._drawGaugeBase = function(fillW, trailW) {
        var barW = this._barW;
        var bmp = this._gaugeSprite.bitmap;
        var ctx = bmp._context;
        bmp.clear();
        ctx.save();

        // Track, identical treatment to hudGaugeBitmap empty state.
        DoctrineCore.gauge.polygon(ctx, 0, 0, barW, TP_BAR_H, 4);
        ctx.fillStyle = '#262b44';
        ctx.fill();
        ctx.save();
        ctx.clip();
        ctx.fillStyle = 'rgba(92,48,33,0.55)';
        ctx.fillRect(0, TP_BAR_H - 2, barW, 2);
        ctx.fillStyle = 'rgba(252,228,187,0.10)';
        ctx.fillRect(0, 1, barW, 1);
        ctx.restore();

        // Trail (recent loss) under the fill.
        if (trailW > fillW) {
            this._fillPath(ctx, trailW + 4);
            ctx.save();
            ctx.clip();
            ctx.fillStyle = 'rgba(252,228,187,0.40)';
            ctx.fillRect(0, 0, barW, TP_BAR_H);
            ctx.fillStyle = 'rgba(120,36,8,0.45)';
            ctx.fillRect(0, TP_BAR_H - Math.max(2, Math.floor(TP_BAR_H * 0.28)), barW, TP_BAR_H);
            ctx.restore();
        }

        // Banded gold fill, same band proportions as HP/MP/action.
        // Segment pulse, shimmer and specular ride in overlays /
        // the top layer (see _drawGauge).
        if (fillW > 0) {
            this._fillPath(ctx, fillW + 4);
            ctx.save();
            ctx.clip();
            ctx.fillStyle = TP_PALETTE[1];
            ctx.fillRect(0, 0, barW, TP_BAR_H);
            ctx.fillStyle = TP_PALETTE[0];
            ctx.fillRect(0, 0, barW, Math.max(2, Math.floor(TP_BAR_H * 0.34)));
            ctx.fillStyle = TP_PALETTE[2];
            ctx.fillRect(0, TP_BAR_H - Math.max(2, Math.floor(TP_BAR_H * 0.28)), barW, TP_BAR_H);
            ctx.restore();
        }

        ctx.restore();
        bmp._setDirty();
    };

    Window_TPGauge.prototype._drawGaugeTop = function(fillW, segLevel) {
        var barW = this._barW;
        var bmp = this._gaugeTopSprite.bitmap;
        var ctx = bmp._context;
        bmp.clear();
        ctx.save();

        // Specular line, brighter than the other gauges; drawn
        // over the shimmer overlay as in the former order.
        if (fillW > 0) {
            this._fillPath(ctx, fillW + 4);
            ctx.save();
            ctx.clip();
            ctx.fillStyle = 'rgba(244,244,244,0.90)';
            ctx.fillRect(0, 2, fillW + 4, 1);
            ctx.restore();
        }

        // Segment dividers + diamond markers at the thirds; filled
        // gold once that segment is complete, dark with gold edge
        // before, so state reads without color alone.
        for (var seg = 1; seg <= 2; seg++) {
            var segX = Math.round((barW / 3) * seg);
            ctx.fillStyle = 'rgba(38,43,68,0.78)';
            ctx.fillRect(segX - 1, 1, 2, TP_BAR_H - 2);
            ctx.fillStyle = 'rgba(252,228,187,0.40)';
            ctx.fillRect(segX + 1, 1, 1, TP_BAR_H - 2);
            this._drawSegmentDiamond(ctx, segX, segLevel >= seg);
        }
        // End caps with terminal diamonds (left origin, right full).
        this._drawSegmentDiamond(ctx, 9, true);
        this._drawSegmentDiamond(ctx, barW - 9, segLevel >= 3);

        // Outline identical to the other gauges, plus a gold
        // pinstripe along the top edge for weight.
        DoctrineCore.gauge.polygon(ctx, 0.5, 0.5, barW - 1, TP_BAR_H - 1, 4);
        ctx.strokeStyle = '#5c3021';
        ctx.lineWidth = 2;
        ctx.stroke();
        DoctrineCore.gauge.polygon(ctx, 1.5, 1.5, barW - 3, TP_BAR_H - 3, 3);
        ctx.strokeStyle = 'rgba(38,43,68,0.9)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(245,166,27,0.65)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(4.5, 1.5);
        ctx.lineTo(barW - 1.5, 1.5);
        ctx.stroke();

        ctx.restore();
        bmp._setDirty();
    };

    Window_TPGauge.prototype._drawSparks = function() {
        var spr = this._sparkSprite;
        if (this._animFrame < 0) {
            if (spr.visible) spr.visible = false;
            return;
        }
        var doneSeg = Math.max(1, Math.min(3, this._lastNewSegment)) - 1;
        var sparkX = (this._barW / 3) * (doneSeg + 0.5);
        spr.x = Math.round(sparkX - 48);
        spr.y = 0;
        var bmp = spr.bitmap;
        var ctx = bmp._context;
        bmp.clear();
        ctx.save();
        var alpha = 1 - (this._animFrame / this._animDuration);
        ctx.fillStyle = 'rgba(251,216,154,' + alpha + ')';
        for (var i = 0; i < this._sparks.length; i++) {
            var sp = this._sparks[i];
            var px = sparkX + sp.x +
                Math.sin(this._animFrame * 0.4 + sp.phase) * 6 -
                spr.x;
            var py = TP_BAR_H * 0.5 + sp.y * 0.25 +
                sp.vy * this._animFrame;
            ctx.beginPath();
            ctx.arc(px, py, sp.size, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();
        bmp._setDirty();
        spr.visible = true;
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
        this.x = battleLayout().bossX;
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

        this._fallbackSprite = new Sprite(new Bitmap(BOSS_BAR_W, 15));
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

        this._nameSprite = new Sprite(new Bitmap(360, 15));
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
        this._entranceFxSprite = new Sprite(new Bitmap(BOSS_BAR_W, 15));
        this._entranceFxSprite.visible = false;
        this.addChild(this._entranceFxSprite);
    };

    Sprite_BossHpGauge.prototype._resetEntrance = function() {
        this._entrance = 0;
        this._entranceFrame = 0;
        this._entranceSePlayed = false;
        // Called every frame while no boss / unsettled: clear
        // the FX canvas only when it actually holds a frame.
        if (this._entranceFxSprite && this._entranceFxSprite.visible) {
            this._entranceFxSprite.visible = false;
            this._entranceFxSprite.bitmap.clear();
            this._entranceFxSprite.bitmap._setDirty();
        }
        this._fallbackClipW = -1;
        this._fallbackFillRight = -1;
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
            this._nameTextW = Math.min(360,
                Math.ceil(bmp.measureTextWidth(name)));
            bmp.drawText(name, 0, 0, 360, 15, 'center');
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
            if (this.visible) this.visible = false;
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
            if (this.visible) this.visible = false;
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
        if (!this.visible) this.visible = true;
        if (this.opacity !== hudAlpha) this.opacity = hudAlpha;
        // N56: native-width gauge recenters on the active
        // size; the name group below offsets from this.x, so
        // sync before it is computed.
        var bossX = battleLayout().bossX;
        if (this.x !== bossX) this.x = bossX;
        var bossGaugeY = TP_TOP_MARGIN + TP_BAR_H + 2;
        if (this.y !== bossGaugeY) this.y = bossGaugeY;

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

        var clipW = Math.max(0, Math.min(BOSS_BAR_W,
            Math.round(BOSS_BAR_W * frameEase)));
        var clipLeft = Math.floor((BOSS_BAR_W - clipW) / 2);
        var clipRight = clipLeft + clipW;
        this._emptySprite.x = clipLeft;
        this._emptySprite.setFrame(clipLeft, 0, clipW, 15);
        this._emptySprite.visible = clipW > 0;
        this._clipWidth = clipW;
        var sweepW = Math.round(BOSS_BAR_W * sweepEase);
        this._sweepWidth = sweepW;
        var fillW = Math.floor(BOSS_BAR_W * this._displayRatio);
        var fillRight = Math.min(fillW, clipRight, sweepW);
        if (fillRight > clipLeft) {
            this._fullSprite.x = clipLeft;
            this._fullSprite.setFrame(clipLeft, 0, fillRight - clipLeft, 15);
            this._fullSprite.visible = true;
        } else this._fullSprite.visible = false;
        var trailW = Math.floor(BOSS_BAR_W * this._trailRatio);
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
            BOSS_HP_EMPTY_BMP.width >= BOSS_BAR_W && BOSS_HP_FULL_BMP &&
            BOSS_HP_FULL_BMP.isReady() && BOSS_HP_FULL_BMP.width >= BOSS_BAR_W;
        if (!bitmapsReady && clipW > 0) {
            // Fallback canvas redraws only when its geometry
            // changes (entrance sweep / fill step), not per
            // frame while settled (C4).
            if (clipW !== this._fallbackClipW ||
                    fillRight !== this._fallbackFillRight) {
                this._fallbackClipW = clipW;
                this._fallbackFillRight = fillRight;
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
            }
            if (!this._fallbackSprite.visible) {
                this._fallbackSprite.visible = true;
            }
        } else if (this._fallbackSprite.visible) {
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
        if (this.opacity !== hudAlpha) this.opacity = hudAlpha;
        if (bossSprite) {
            var groupW = this._nameTextW + BOSS_NAME_NUMERIC_GAP +
                this._numericTextW;
            var groupLeft = Math.round(bossSprite.x - groupW / 2);
            groupLeft = Math.max(4,
                Math.min(battleLayout().w - groupW - 4, groupLeft));
            // Entrance slide is limited to the 1px clearance
            // above the settled name row so it never overlaps
            // the status row or action gauge while fading in.
            var nameY = Math.round(bossSprite.y +
                BOSS_NAME_Y_OFFSET - this.y - (1 - nameEase));
            this._nameSprite.visible = nameEase > 0;
            this._nameSprite.opacity = Math.round(255 * nameEase);
            // Name text is centered in its 360px bitmap; offset
            // so the measured text starts at the group left edge.
            this._nameSprite.x = Math.round(groupLeft - this.x -
                (360 - this._nameTextW) / 2);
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
        var cx = BOSS_BAR_W / 2;
        var cy = 7.5;
        // Hairline shoots out from center ahead of the frame.
        var lineT = Math.min(1, ef / 18);
        var lineEase = DoctrineCore.motion.easeOutCubic(lineT);
        var lineHalf = (BOSS_BAR_W / 2) * lineEase;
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
        if (ef >= 24 && ef < 50 && sweepW > 0 && sweepW < BOSS_BAR_W) {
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
        var layout = battleLayout();
        this.x = layout.centerX;
        this._annMaxW = layout.annMaxW;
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

        var maxTextW = this._annMaxW - (ANN_LEFT_W + ANN_RIGHT_W) - ANN_PAD_X * 2;
        var displayText = DoctrineCore.text.truncate(actionText, 14, maxTextW);
        var textW = DoctrineCore.text.width(displayText, 14);
        var desiredW = ANN_LEFT_W + Math.max(ANN_MIN_MID_W, textW + ANN_PAD_X * 2) + ANN_RIGHT_W;
        desiredW = Math.max(minW, Math.min(this._annMaxW, Math.round(desiredW)));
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
        // N56: recenter on the active size; a changed width
        // cap forces one text/slice refresh through the
        // _lastAction gate below (null never equals a string).
        var layout = battleLayout();
        if (this.x !== layout.centerX) this.x = layout.centerX;
        if (this._annMaxW !== layout.annMaxW) {
            this._annMaxW = layout.annMaxW;
            this._lastAction = null;
        }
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
            : (shouldShow ? (ann.name ? String(ann.name) + ': ' + String(ann.action) : String(ann.action)) : '');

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
        this.x = battleLayout().comboX;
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
        // N56: right anchor follows the active size in every
        // branch (intro hold, fade-out, active).
        var comboX = battleLayout().comboX;
        if (this.x !== comboX) this.x = comboX;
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

    // Speed-state tints parsed once (item 38): _applyActionTint
    // formerly re-parsed hex strings and rewrote tints on every
    // frame for every action gauge.
    var ACTION_SPEED_TINTS = {
        normal: hexToTint(ACTION_SPEED_PALETTES.normal[1]),
        haste: hexToTint(ACTION_SPEED_PALETTES.haste[1]),
        slow: hexToTint(ACTION_SPEED_PALETTES.slow[1])
    };
    // Solid segment bitmaps cached by color (DoctrineCore
    // lookup avoided per frame; assignment identity-guarded).
    var _segmentSolidCache = {};
    function segmentSolid(color) {
        if (!_segmentSolidCache[color]) {
            _segmentSolidCache[color] =
                DoctrineCore.gauge.solid(color);
        }
        return _segmentSolidCache[color];
    }
    function assignBitmapIfChanged(sprite, bmp) {
        if (sprite.bitmap !== bmp) sprite.bitmap = bmp;
    }

    Sprite_AllyBar.prototype._applyActionTint = function() {
        if (this._kind !== 'action') return;
        var transitioning = this._speedTransition > 0;
        if (this._appliedTintState === this._speedState &&
                this._appliedPrevTintState === this._prevSpeedState &&
                this._appliedTintTransition === transitioning) {
            return;
        }
        this._appliedTintState = this._speedState;
        this._appliedPrevTintState = this._prevSpeedState;
        this._appliedTintTransition = transitioning;
        var tint = ACTION_SPEED_TINTS[this._speedState];
        var prevTint = ACTION_SPEED_TINTS[this._prevSpeedState];
        if (this._bgSprite.tint !== 0xffffff) {
            this._bgSprite.tint = 0xffffff;
        }
        if (this._fillSprite.tint !== tint) {
            this._fillSprite.tint = tint;
        }
        var trailTint = transitioning ? prevTint : tint;
        if (this._trailSprite.tint !== trailTint) {
            this._trailSprite.tint = trailTint;
        }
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
        assignBitmapIfChanged(sprite, mask);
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
        // setFrame no-ops on same frame in MV core; visible and
        // opacity writes are guarded here (item 38).
        if (fillW > 0) {
            this._fillSprite.setFrame(0, 0, fillW, this._barH);
            if (!this._fillSprite.visible) {
                this._fillSprite.visible = true;
            }
        } else if (this._fillSprite.visible) {
            this._fillSprite.visible = false;
        }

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
            if (this._trailSprite.opacity !== BAR_TRAIL_OPACITY) {
                this._trailSprite.opacity = BAR_TRAIL_OPACITY;
            }
            this._trailSprite.setFrame(0, 0, trailW, this._barH);
            if (!this._trailSprite.visible) {
                this._trailSprite.visible = true;
            }
            // Low-HP pulse below overrides this same frame.
            if (this._fillSprite.opacity !== 255) {
                this._fillSprite.opacity = 255;
            }
        } else {
            if (this._trailSprite.visible) {
                this._trailSprite.visible = false;
            }
            if (this._fillSprite.opacity !== 255 &&
                    this._kind === 'action') {
                this._fillSprite.opacity = 255;
            }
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
                assignBitmapIfChanged(this._previewSprite,
                    segmentSolid(this._previewDelta > 0 ?
                        'rgba(167,245,194,0.82)' :
                        'rgba(244,244,244,0.72)'));
                this._placeSegment(this._previewSprite, targetRatio,
                    previewTo, 2);
            }
            if (this._previewSprite.opacity !== 255) {
                this._previewSprite.opacity = 255;
            }
        } else if (this._previewSprite.visible) {
            this._previewSprite.visible = false;
        }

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
        } else if (this._impactSprite.visible) {
            this._impactSprite.visible = false;
        }

        if (this._gainTimer > 0) {
            this._gainTimer--;
            var gainEdge = Math.max(this._gainFrom, this._displayRatio);
            if (this._kind === 'hp') {
                this._placeHpSegment(this._gainSprite,
                    Math.max(0, gainEdge - 0.018), gainEdge, '#cef9dd');
            } else {
                this._placeSegment(this._gainSprite,
                    Math.max(0, gainEdge - 0.018), gainEdge, 1);
                assignBitmapIfChanged(this._gainSprite,
                    segmentSolid('#cef9dd'));
            }
            this._gainSprite.opacity = Math.round(255 * this._gainTimer / 12);
        } else if (this._gainSprite.visible) {
            this._gainSprite.visible = false;
        }

        if (this._ghostTimer > 0) {
            this._ghostTimer--;
            this._placeSegment(this._ghostSprite, this._ghostFrom, this._ghostTo, 1);
            assignBitmapIfChanged(this._ghostSprite,
                segmentSolid(ACTION_SPEED_PALETTES[this._speedState][0]));
            this._ghostSprite.opacity = Math.round(180 * this._ghostTimer / 12);
        } else if (this._ghostSprite.visible) {
            this._ghostSprite.visible = false;
        }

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
            if (this._kind !== 'action' &&
                    this._fillSprite.opacity !== 255) {
                this._fillSprite.opacity = 255;
            }
        }

        if (this._kind === 'action') {
            // N53: ready diamond requires a living actor, not
            // charge alone. Action-gauge flow bands and leading
            // glow removed (OP order 2027-01-01).
            var isFull = battlerPresentation(this._actor).ready;
            if (this._readyDiamond) {
                if (this._readyDiamond.visible !== isFull) {
                    this._readyDiamond.visible = isFull;
                }
                var diamondScale = isFull && this._wasFull ? 1 :
                    1 + Math.sin(Graphics.frameCount * 0.35) * 0.12;
                if (this._readyDiamond.scale.x !== diamondScale) {
                    this._readyDiamond.scale.x = diamondScale;
                }
                if (this._readyDiamond.scale.y !== diamondScale) {
                    this._readyDiamond.scale.y = diamondScale;
                }
            }
            this._wasFull = isFull;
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
        this._overlayTargeted = null;
        this._overlayDead = null;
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
            // Bitmap/frame assignment only on change (item 38);
            // the bitmap object is fixed per portrait, so this
            // fires once when the sheet finishes loading.
            if (this._faceSprite.bitmap !== this._portraitBmp) {
                this._faceSprite.bitmap = this._portraitBmp;
            }
            if (this._faceFrameW !== this._portraitBmp.width ||
                    this._faceFrameH !== this._portraitBmp.height) {
                this._faceFrameW = this._portraitBmp.width;
                this._faceFrameH = this._portraitBmp.height;
                this._faceSprite.setFrame(0, 0,
                    this._faceFrameW, this._faceFrameH);
            }
            if (!this._faceSprite.visible) {
                this._faceSprite.visible = true;
            }
        } else if (this._faceSprite.visible) {
            this._faceSprite.visible = false;
        }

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
            if (this._hurtFaceSprite.bitmap !==
                    this._hurtPortraitBmp) {
                this._hurtFaceSprite.bitmap = this._hurtPortraitBmp;
            }
            if (this._hurtFrameW !== this._hurtPortraitBmp.width ||
                    this._hurtFrameH !==
                        this._hurtPortraitBmp.height) {
                this._hurtFrameW = this._hurtPortraitBmp.width;
                this._hurtFrameH = this._hurtPortraitBmp.height;
                this._hurtFaceSprite.setFrame(0, 0,
                    this._hurtFrameW, this._hurtFrameH);
            }
            if (!this._hurtFaceSprite.visible) {
                this._hurtFaceSprite.visible = true;
            }
        } else if (this._hurtFaceSprite.visible) {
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
        var roundOffsetX = Math.round(offsetX);
        var roundOffsetY = Math.round(offsetY);
        if (this._frameSprite.x !== roundOffsetX) {
            this._frameSprite.x = roundOffsetX;
        }
        if (this._frameSprite.y !== roundOffsetY) {
            this._frameSprite.y = roundOffsetY;
        }
        var faceX = Math.round((FRAME_W - PORTRAIT_W) / 2) +
            PORTRAIT_OFFSET_X + roundOffsetX;
        var faceY = Math.round((FRAME_H - PORTRAIT_H) / 2) +
            PORTRAIT_OFFSET_Y + roundOffsetY;
        if (this._faceSprite.x !== faceX) this._faceSprite.x = faceX;
        if (this._faceSprite.y !== faceY) this._faceSprite.y = faceY;
        if (this._hurtFaceSprite.x !== faceX) {
            this._hurtFaceSprite.x = faceX;
        }
        if (this._hurtFaceSprite.y !== faceY) {
            this._hurtFaceSprite.y = faceY;
        }
        var diamondX = FRAME_W / 2 + roundOffsetX;
        var diamondY = FRAME_H - 12 + roundOffsetY;
        if (this._readyDiamond.x !== diamondX) {
            this._readyDiamond.x = diamondX;
        }
        if (this._readyDiamond.y !== diamondY) {
            this._readyDiamond.y = diamondY;
        }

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
        if (this._faceSprite.tint !== faceTint) {
            this._faceSprite.tint = faceTint;
        }
        if (this._faceSprite.opacity !== faceOpacity) {
            this._faceSprite.opacity = faceOpacity;
        }
        if (this._hurtFaceSprite.tint !== faceTint) {
            this._hurtFaceSprite.tint = faceTint;
        }
        var hurtEase = this._hurtBlend * this._hurtBlend *
            (3 - 2 * this._hurtBlend); // smoothstep, shared easing feel
        var hurtOpacity = Math.round(faceOpacity * hurtEase);
        if (this._hurtFaceSprite.opacity !== hurtOpacity) {
            this._hurtFaceSprite.opacity = hurtOpacity;
        }

        // N48: the 24x24 queue numeral at container (-10,-10)
        // entirely covers this 12x12 diamond at portrait (0,0)
        // (container (2,2)) whenever a rank I-III shows, so the
        // diamond contributes nothing then; suppress it. Ready
        // state stays legible via the numeral and the action
        // gauge diamond (S10). The ready reaction hop above
        // still keys on `ready` itself.
        var showReadyDiamond = ready &&
            !(this._hudQueueRank >= 1 && this._hudQueueRank <= 3);
        if (this._readyDiamond.visible !== showReadyDiamond) {
            this._readyDiamond.visible = showReadyDiamond;
        }
        if (showReadyDiamond) {
            var scale = 1 + Math.sin(Graphics.frameCount * 0.3) * 0.1;
            this._readyDiamond.scale.x = scale;
            this._readyDiamond.scale.y = scale;
        }

        var guardVisible = actorFacts.guarding && !dead;
        if (this._guardBadge.visible !== guardVisible) {
            this._guardBadge.visible = guardVisible;
        }

        // Item 23: the overlay drawing depends only on
        // targeted/dead. The former key carried a 4-frame
        // bucket (plus unused active/lowHp/ready), redrawing
        // the overlay canvas every 4 frames forever; it now
        // redraws only when a drawn input changes.
        if (this._hudTargeted !== this._overlayTargeted ||
                dead !== this._overlayDead) {
            this._overlayTargeted = this._hudTargeted;
            this._overlayDead = dead;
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
        Window_Base.prototype.initialize.call(this, PARTY_X,
            battleLayout().partyY, PARTY_W, PARTY_H);
        this.padding = 4;
        this.createContents();
        this.openness = 255;
        this.opacity = 0;
        this.backOpacity = 0;
        this._lastFull = {};
        this._rowHeight = PARTY_ROW_H;
        this._rowSprites = [];
        this._rowActorIds = [-1, -1, -1];
        this._rowActorCount = -1;
        this._highlightedActor = null;
        this._manualPreviews = [];
        if (this._windowBackSprite) this._windowBackSprite.visible = false;
        if (this._windowFrameSprite) this._windowFrameSprite.visible = false;
        this._initRowSprites();
        this.refresh();
    };

    // Scalar formation identity (S24 item 24): actor ids in a
    // preallocated row, compared in place. The former string
    // signature allocated an array + join every frame, and the
    // former HP/MP/state signature forced refresh() -- which
    // reset status-icon and queue dirty state -- on any HP/MP
    // change. Each segment now dirties independently: bars and
    // stars self-update, status icons and queue pips carry
    // their own scalar dirty fields, formation rebuilds rows.
    Window_PartyStatus.prototype._memberActorId =
            function(members, partyFacts, i) {
        if (partyFacts && partyFacts[i] &&
                partyFacts[i].battler === members[i]) {
            return partyFacts[i].actorId;
        }
        return members[i] ?
            battlerPresentation(members[i]).actorId : 0;
    };

    Window_PartyStatus.prototype._storeFormation =
            function(members, partyFacts) {
        var count = Math.min(members.length, PARTY_MAX_MEMBERS);
        this._rowActorCount = count;
        for (var i = 0; i < PARTY_MAX_MEMBERS; i++) {
            this._rowActorIds[i] = i < count ?
                this._memberActorId(members, partyFacts, i) : -1;
        }
    };

    Window_PartyStatus.prototype._reconcileRows =
            function(members, partyFacts) {
        members = members || formationMembers();
        var count = Math.min(members.length, PARTY_MAX_MEMBERS);
        if (count === this._rowActorCount) {
            var same = true;
            for (var i = 0; i < count; i++) {
                if (this._memberActorId(members, partyFacts, i) !==
                        this._rowActorIds[i]) {
                    same = false;
                    break;
                }
            }
            if (same) return;
        }
        this._initRowSprites();
    };

    Window_PartyStatus.prototype.standardPadding = function() { return 4; };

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

            // Desaturation groups (S24 item 05): four filter
            // roots per row instead of seven. Left group =
            // portrait + queue pip (pip lies inside the frame
            // bounds); right group = HP bar + action frame +
            // status icons; mana stars keep their own root
            // (dynamic glow bounds); the action ready diamond
            // stays a leaf root because it must render above
            // the exempt action fill. Group children keep
            // row-relative coordinates (groups sit at 0,0), and
            // no grouped part overlaps an exempt part, so the
            // container order left < mana < right < action
            // preserves every previous overlap: portrait
            // overlay sliver under the gauges, mana glow under
            // the HP bar, action frame under fill/trail/
            // preview/ghost, queue pip over the portrait.
            var desatLeft = new Sprite();
            container.addChild(desatLeft);
            var desatRight = new Sprite();
            var portrait = new Sprite_AllyPortrait(actor);
            portrait.x = 0;
            portrait.y = 0;
            desatLeft.addChild(portrait);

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
            container.addChild(desatRight);
            desatRight.addChild(hpBar);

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
            desatLeft.addChild(queueSprite);

            // Status icons below the action gauge, 24x24.
            var statusW = STATUS_MAX_ICONS * STATUS_ICON_SIZE +
                (STATUS_MAX_ICONS - 1) * STATUS_ICON_GAP;
            var statusSprite = new Sprite(
                new Bitmap(statusW, STATUS_ICON_SIZE));
            statusSprite.x = GAUGE_X + STATUS_OFFSET_X;
            statusSprite.y = actionBar.y + BAR_ACT_H + STATUS_OFFSET_Y;
            desatRight.addChild(statusSprite);

            // OP order: desaturation is never applied to
            // action_bar_full.png, only to the action frame.
            // Filtering the whole row container would
            // desaturate the fill/trail with everything else,
            // so the exempt parts (action fill + trail, and
            // the preview/ghost/FX segments riding over the
            // fill) stay outside every group. The action frame
            // (action_bar_empty) moves from the action bar into
            // the right group at the same row-relative position;
            // Sprite_AllyBar only tints it (white), never
            // repositions it. Desaturated leaf set is identical
            // to the former seven-target list: portrait, queue
            // pip, mana stars, HP bar, action frame, status
            // icons, ready diamond. The desaturation matrix is
            // linear with unit row sums and identity alpha, so
            // applying it after group compositing equals
            // applying it per part before compositing (modulo
            // 8-bit render-target rounding); the canvas
            // fallback tones the same descendant leaf set via
            // the group roots. Fixed group bounds cover the
            // portrait overlay/guard badge/reaction offsets
            // (left) and HP/action-frame/status extents
            // (right); mana bounds stay recursive for the
            // animated glow. Targets/caches are built once per
            // row rebuild; the per-frame update only compares
            // cached amounts.
            actionBar._bgSprite.x = GAUGE_X;
            actionBar._bgSprite.y = actionBar.y;
            desatRight.addChild(actionBar._bgSprite);
            // Exact authored extents; installFilterBounds adds
            // the standard integer snap + 2px pad. Left: the
            // portrait overlay bitmap (FRAME_W+8 x FRAME_H+8 at
            // -4,-4) already covers frame/face/guard badge/
            // ready diamond/reaction offsets and the queue pip.
            installFilterBounds(desatLeft, {
                x: -4, y: -4,
                width: FRAME_W + 8, height: FRAME_H + 8
            });
            installFilterBounds(manaStars);
            installFilterBounds(desatRight, {
                x: GAUGE_X, y: BAR_HP_OFFSET_Y,
                width: BAR_HP_W,
                height: PARTY_ROW_CONTENT_H - BAR_HP_OFFSET_Y
            });
            var desatTargets = [desatLeft, manaStars, desatRight,
                actionBar._readyDiamond];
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
                desatLeft: desatLeft,
                desatRight: desatRight,
                desatTargets: desatTargets,
                desatCaches: desatCaches,
                baseX: 0,
                slideAmount: 0,
                slideFrom: 0,
                slideTo: 0,
                slideFrame: PARTY_ACTIVE_SLIDE_FRAMES,
                lastQueueRank: -1,
                lastStatusPage: -1,
                lastStatusPageCount: -1,
                lastStatusIcons: [-1, -1, -1, -1],
                lastStatusIconLen: -1,
                statusIconBmp: null
            });
        }
        this._storeFormation(members);
    };

    Window_PartyStatus.prototype.previewGauge = function(actor, kind, delta, frames) {
        this._manualPreviews.push({
            actor: actor, kind: kind, delta: delta, frames: frames || 30
        });
    };

    Window_PartyStatus.prototype._applyPreviews =
            function(scene, presentation) {
        // Idle gate (item 24): no manual previews, no submenu
        // cost preview, no target-selection preview means no
        // work and no closure/filter allocation this frame.
        var submenuPreview = presentation ?
            presentation.submenuPreview : null;
        var targetSelection = presentation ?
            presentation.targetSelection : null;
        var hasSubmenu = !!(submenuPreview &&
            submenuPreview.active && submenuPreview.actor);
        var hasTarget = !!(targetSelection &&
            targetSelection.active && targetSelection.action);
        if (this._manualPreviews.length === 0 &&
                !hasSubmenu && !hasTarget) return;

        var self = this;
        function preview(actor, kind, delta) {
            if (!actor || !delta) return;
            var actorFacts = battlerPresentation(actor);
            for (var ri = 0; ri < self._rowSprites.length; ri++) {
                var row = self._rowSprites[ri];
                if (row.actor !== actor) continue;
                var bar = kind === 'hp' ? row.hpBar : kind === 'mp' ? row.manaStars : row.actionBar;
                var max = kind === 'hp' ? actorFacts.mhp :
                    kind === 'mp' ? actorFacts.mmp : 1;
                if (bar && max > 0) bar.setPreview(delta / max, 8);
            }
        }

        if (this._manualPreviews.length > 0) {
            var kept = [];
            for (var mi = 0; mi < this._manualPreviews.length; mi++) {
                var item = this._manualPreviews[mi];
                preview(item.actor, item.kind, item.delta);
                item.frames--;
                if (item.frames > 0) kept.push(item);
            }
            this._manualPreviews = kept;
        }

        if (!scene) return;
        presentation = presentation || battlePresentation(scene);
        var actor = presentation.turnOwner;
        if (hasSubmenu) {
            preview(submenuPreview.actor, 'mp',
                -submenuPreview.mpCost);
        }

        if (hasTarget) {
            var pending = targetSelection.action;
            var caster = targetSelection.caster || actor;
            if (pending.mpCost && caster) {
                preview(caster, 'mp', -pending.mpCost);
            }
            var previews = targetSelection.previews;
            for (var ti = 0; ti < previews.length; ti++) {
                if (!previews[ti].isActor) continue;
                preview(previews[ti].target, 'hp',
                    previews[ti].hpDelta);
                preview(previews[ti].target, 'mp',
                    previews[ti].mpDelta);
            }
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
        // Scalar dirty (item 24): compare visible page ids in
        // place; no slice/join string per row per frame.
        var pageStart = page * STATUS_MAX_ICONS;
        var pageLen = Math.min(STATUS_MAX_ICONS,
            allIcons.length - pageStart);
        if (pageLen < 0) pageLen = 0;
        var dirty = page !== row.lastStatusPage ||
            pageCount !== row.lastStatusPageCount ||
            pageLen !== row.lastStatusIconLen;
        if (!dirty) {
            for (var ci = 0; ci < pageLen; ci++) {
                if (allIcons[pageStart + ci] !==
                        row.lastStatusIcons[ci]) {
                    dirty = true;
                    break;
                }
            }
        }
        if (!dirty) return;
        if (!row.statusIconBmp) {
            row.statusIconBmp = ImageManager.loadSystem('IconSet');
        }
        var iconBmp = row.statusIconBmp;
        if (pageLen > 0 && !(iconBmp && iconBmp.isReady())) return;
        row.lastStatusPage = page;
        row.lastStatusPageCount = pageCount;
        row.lastStatusIconLen = pageLen;
        for (var li = 0; li < pageLen; li++) {
            row.lastStatusIcons[li] = allIcons[pageStart + li];
        }
        var bmp = row.statusSprite.bitmap;
        bmp.clear();
        if (iconBmp && iconBmp.isReady()) {
            for (var i = 0; i < pageLen; i++) {
                var iconIndex = allIcons[pageStart + i];
                bmp.blt(iconBmp, (iconIndex % 16) * 32,
                    Math.floor(iconIndex / 16) * 32, 32, 32,
                    i * (STATUS_ICON_SIZE + STATUS_ICON_GAP), 0,
                    STATUS_ICON_SIZE, STATUS_ICON_SIZE);
            }
        }
        bmp._setDirty();
    };

    Window_PartyStatus.prototype.update = function() {
        Window_Base.prototype.update.call(this);
        // N56: bottom anchor follows the active height; row
        // geometry and the 3-hero cap are size-independent.
        var partyY = battleLayout().partyY;
        if (this.y !== partyY) this.y = partyY;
        if (this.opacity !== 0) this.opacity = 0;
        if (this.backOpacity !== 0) this.backOpacity = 0;
        if (this._windowBackSprite &&
                this._windowBackSprite.visible) {
            this._windowBackSprite.visible = false;
        }
        if (this._windowFrameSprite &&
                this._windowFrameSprite.visible) {
            this._windowFrameSprite.visible = false;
        }

        var scene = (typeof SceneManager !== 'undefined') ? SceneManager._scene : null;
        var presentation = battlePresentation(scene);
        var members = presentation.partyMembers;
        this._reconcileRows(members, presentation.party);
        // No HP/MP signature refresh (item 24): each segment
        // (bars, stars, status icons, queue) dirties on its own
        // inputs, so an HP/MP change no longer forces status
        // and queue redraws.

        var current = presentation.turnOwner;
        var currentFacts = presentation.turnOwnerFacts;
        var activeActor = this._highlightedActor ||
            (currentFacts.isActor && currentFacts.alive ? current : null);
        var targetActors = presentation.targetSelection.selectedTargets;
        var partyFactsByBattler = presentation.party;

        for (var rowIdx = 0; rowIdx < this._rowSprites.length;
                rowIdx++) {
            var row = this._rowSprites[rowIdx];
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
            var containerX = Math.round(row.baseX +
                row.slideAmount * PARTY_ACTIVE_SLIDE_X);
            if (row.container.x !== containerX) {
                row.container.x = containerX;
            }
            var queueRank = actorFacts.queueRank;
            row.portrait.setHudState(active, targeted, queueRank);
            this._drawQueuePip(row, queueRank);
            this._drawStatusIcons(row, actorFacts);
            // Page-flip dip: fade out/in across the flip frame
            // when overflow pages exist (S1 ease, no hard cut).
            var statusOpacity = 255;
            if (row.statusPageCount > 1) {
                var flipPhase = Graphics.frameCount %
                    STATUS_PAGE_FRAMES;
                var dip = Math.min(flipPhase,
                    STATUS_PAGE_FRAMES - flipPhase);
                statusOpacity = dip >= 8 ? 255
                    : Math.round(40 + 215 * (dip / 8));
            }
            if (row.statusSprite.opacity !== statusOpacity) {
                row.statusSprite.opacity = statusOpacity;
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
            if (row.container.opacity !== targetAlpha) {
                row.container.opacity += (targetAlpha -
                    row.container.opacity) * ALLY_DIM_LERP_SPEED;
                if (Math.abs(targetAlpha -
                        row.container.opacity) < 0.5) {
                    row.container.opacity = targetAlpha;
                }
            }
            for (var dti = 0; dti < row.desatTargets.length; dti++) {
                applyDesaturation(row.desatTargets[dti],
                    row.desatCaches[dti], dimDesat);
            }
        }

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
        for (var i = 0; i < this._rowSprites.length; i++) {
            var row = this._rowSprites[i];
            row.lastStatusPage = -1;
            row.lastStatusPageCount = -1;
            row.lastStatusIconLen = -1;
            row.lastQueueRank = -1;
        }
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
        // Fixed local filter bounds, mutated by _rebuildBar when
        // the label width changes (S24 item 05): getBounds then
        // transforms four corners instead of traversing parts.
        this._filterLocalBounds = { x: -ACTION_SPRITE_H / 2,
            y: -ACTION_SPRITE_H / 2,
            width: ACTION_SPRITE_H, height: ACTION_SPRITE_H };
        installFilterBounds(this, this._filterLocalBounds);
        this._symbol   = config.symbol;
        this._label    = config.label || '';
        this._iconId   = config.iconId || 1;
        this._flipSide = !!config.flipSide;
        this._enabled  = true;
        this._selected = false;
        this._builtLabel = null;
        this._builtEnabled = null;
        this._builtRepeat = -1;
        this._builtSheetReady = null;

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

    // Scalar built-state comparison (item 26): the N45 key
    // fields compared in place, no string built per call.
    Sprite_DiamondActionNode.prototype._builtMatches =
            function(enabled, repeatCount) {
        return this._builtLabel === this._label &&
            this._builtEnabled === !!enabled &&
            this._builtRepeat === repeatCount &&
            this._builtSheetReady === this._sheetReady();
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
            if (this._skillIconSprite.visible !== showIcon) {
                this._skillIconSprite.visible = showIcon;
            }
        }
        this._repeatCount = this._computeRepeatCount();
        this._rebuildBar();
    };

    Sprite_DiamondActionNode.prototype.setEnabled = function(enabled) {
        var flag = !!enabled;
        var repeatCount = this._repeatCount || this._computeRepeatCount();
        if (this._enabled === flag &&
                this._builtMatches(flag, repeatCount)) return;
        this._enabled = flag;
        this._rebuildBar();
    };

    Sprite_DiamondActionNode.prototype.setSelected = function(selected) {
        var flag = !!selected;
        if (this._selected !== flag) this._selected = flag;
    };

    Sprite_DiamondActionNode.prototype._clearParts = function() {
        while (this._partsContainer.children.length > 0) {
            this._partsContainer.removeChildAt(0);
        }
    };

    Sprite_DiamondActionNode.prototype.setRepeatCount = function(count) {
        var safeCount = Math.max(1, count || 1);
        if (this._repeatCount === safeCount &&
                this._builtMatches(this._enabled, safeCount)) {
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
        this._builtLabel = this._label;
        this._builtEnabled = !!this._enabled;
        this._builtRepeat = repeatCount;
        this._builtSheetReady = this._sheetReady();

        var totalBodyW = repeatCount * ACTION_BODY_W;
        var halfIcon = ACTION_SPRITE_H * 0.5;
        // Icon/skill/flash span the centered ACTION_SPRITE_H
        // square; body tiles + border extend one side. Matches
        // getFocusBounds geometry.
        if (this._filterLocalBounds) {
            this._filterLocalBounds.x = this._flipSide
                ? -(halfIcon + totalBodyW + ACTION_BORDER_W)
                : -halfIcon;
            this._filterLocalBounds.y = -halfIcon;
            this._filterLocalBounds.width = ACTION_SPRITE_H +
                totalBodyW + ACTION_BORDER_W;
            this._filterLocalBounds.height = ACTION_SPRITE_H;
        }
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
        if (this.scale.x !== finalScale) this.scale.x = finalScale;
        if (this.scale.y !== finalScale) this.scale.y = finalScale;

        var totalRadial = radialOffset + kick;
        var nodeX = Math.round(this._baseX +
            this._dirX * totalRadial + jx);
        var nodeY = Math.round(this._baseY +
            this._dirY * totalRadial + floatY + bounceY + jy);
        if (this.x !== nodeX) this.x = nodeX;
        if (this.y !== nodeY) this.y = nodeY;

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

        if (this.opacity !== targetOpacity) {
            this.opacity += (targetOpacity - this.opacity) * 0.35;
            if (Math.abs(targetOpacity - this.opacity) < 0.5) {
                this.opacity = targetOpacity;
            }
        }
        if (this._lastNodeTint !== targetTint) {
            this._lastNodeTint = targetTint;
            this._partsContainer.tint = targetTint;
            this._iconSprite.tint = targetTint;
            if (this._skillIconSprite) {
                this._skillIconSprite.tint = targetTint;
            }
        }
        this._applySaturationFilter(targetDesat);

        if (this._flashSprite) {
            if (this._flashProgress > 0.01) {
                if (!this._flashSprite.visible) {
                    this._flashSprite.visible = true;
                }
                this._flashSprite.opacity = Math.round(this._flashProgress * 220);
            } else {
                if (this._flashSprite.visible) {
                    this._flashSprite.visible = false;
                }
                if (this._flashSprite.opacity !== 0) {
                    this._flashSprite.opacity = 0;
                }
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
        var layout = battleLayout();
        this._layoutW = layout.w;
        this._layoutH = layout.h;
        Window_Selectable.prototype.initialize.call(this, 0, 0,
            layout.w, layout.h);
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

        // N56: center derives from the active size (authored
        // bottom-right anchoring in battleLayout); radii are
        // size-independent authored geometry.
        var cx = layout.diamondCx;
        var cy = layout.diamondCy;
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

    // Cursor position in scalar fields (item 26): no object
    // allocation per hover/tooltip call.
    Window_BattleCommand.prototype._readCursor = function() {
        var pos = DoctrineCore.pointer.pos();
        if (pos.x > -9999 && pos.y > -9999) {
            this._cursorX = pos.x;
            this._cursorY = pos.y;
        } else if (typeof TouchInput !== 'undefined' && TouchInput) {
            this._cursorX = TouchInput.x || 0;
            this._cursorY = TouchInput.y || 0;
        } else {
            this._cursorX = 0;
            this._cursorY = 0;
        }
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

    // Ring placement on the compass cardinals around the
    // layout-derived center; radii are the configured authored
    // values verbatim (no needle-driven radius floor). The
    // small-screen clamp lives in battleLayout, not here.
    // Runs at init and on active-size change only (S24):
    // scalar writes, no allocation. Node x/y snap to the new
    // bases; updateVisual re-derives them from _baseX/_baseY
    // plus selection/float offsets on the next active frame.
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
        var nodes = this._nodes;
        nodes[0]._baseX = cx;      nodes[0]._baseY = cy - ry;
        nodes[1]._baseX = cx - rx; nodes[1]._baseY = cy;
        nodes[2]._baseX = cx + rx; nodes[2]._baseY = cy;
        nodes[3]._baseX = cx;      nodes[3]._baseY = cy + ry;
        nodes[0]._pointerRadius = ry;
        nodes[1]._pointerRadius = rx;
        nodes[2]._pointerRadius = rx;
        nodes[3]._pointerRadius = ry;
        for (var n = 0; n < nodes.length; n++) {
            nodes[n].x = nodes[n]._baseX;
            nodes[n].y = nodes[n]._baseY;
        }
        this._escapeHintSpr.x = cx;
        this._escapeHintSpr.y = cy + ry + ESCAPE_HINT_OFFSET_Y;
    };

    // N56: follow active-size changes. Steady state is two
    // scalar compares; on change the full-screen window
    // resizes (move refreshes window parts, so chrome hiding
    // is reapplied; contents are never drawn), the ring
    // re-anchors, and any hover tooltip at the old geometry
    // is dropped. Called from update (before the closed-menu
    // early return) and open, so the menu is never shown at
    // stale geometry.
    Window_BattleCommand.prototype._syncLayout = function() {
        var layout = battleLayout();
        if (layout.w === this._layoutW &&
                layout.h === this._layoutH) return;
        this._layoutW = layout.w;
        this._layoutH = layout.h;
        this.move(0, 0, layout.w, layout.h);
        if (this._windowBackSprite)   this._windowBackSprite.visible   = false;
        if (this._windowFrameSprite)  this._windowFrameSprite.visible  = false;
        if (this._windowCursorSprite) this._windowCursorSprite.visible = false;
        this._layoutDiamondMenu(layout.diamondCx,
            layout.diamondCy,
            this._diamondRadiusX, this._diamondRadiusY);
        this._resetHoverTooltip();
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
        for (var ci = 0; ci < 3; ci++) {
            var diff = this._targetModeTint[ci] -
                this._currentModeTint[ci];
            if (diff !== 0) {
                this._currentModeTint[ci] += diff * MODE_TINT_LERP;
                if (Math.abs(this._targetModeTint[ci] -
                        this._currentModeTint[ci]) < 0.5) {
                    this._currentModeTint[ci] =
                        this._targetModeTint[ci];
                }
            }
        }
    };

    Window_BattleCommand.prototype._applyOpenTransition = function() {
        if (this._openProgress >= 1 && this._openSettled) return;
        if (this._openProgress < 1) {
            this._openProgress = Math.min(1, this._openProgress + PAGE_TRANS_SPEED);
        }
        var p = this._openProgress;
        var eased = DoctrineCore.motion.easeOutCubic(p);
        var containerOpacity = Math.round(255 * eased);
        var containerX = Math.round((1 - eased) * PAGE_SLIDE_X);
        if (this._nodesContainer.opacity !== containerOpacity) {
            this._nodesContainer.opacity = containerOpacity;
        }
        if (this._nodesContainer.x !== containerX) {
            this._nodesContainer.x = containerX;
        }
        this._openSettled = this._openProgress >= 1;
    };

    Window_BattleCommand.prototype._updateCompassDial = function() {
        if (!this._compassSprite) return;
        if (!this._compassScaleSet && COMPASS_BMP &&
                COMPASS_BMP.isReady() && COMPASS_BMP.width > 0 &&
                COMPASS_BMP.height > 0) {
            this._compassScaleSet = true;
            this._compassSprite.scale.x = COMPASS_SIZE / COMPASS_BMP.width;
            this._compassSprite.scale.y = COMPASS_SIZE / COMPASS_BMP.height;
        }
        if (COMPASS_DRIFT_SPEED !== 0) {
            this._compassSprite.rotation =
                (this._compassSprite.rotation +
                    COMPASS_DRIFT_SPEED) % (Math.PI * 2);
        }
        this._compassBreathePhase += COMPASS_BREATHE_SPEED;
        var wave = (Math.sin(this._compassBreathePhase) + 1) * 0.5;
        var compassOpacity = Math.round(
            COMPASS_BREATHE_MIN_ALPHA + wave * (COMPASS_BREATHE_MAX_ALPHA - COMPASS_BREATHE_MIN_ALPHA)
        );
        if (this._compassSprite.opacity !== compassOpacity) {
            this._compassSprite.opacity = compassOpacity;
        }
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
            var rotDiff = this._normalizeAngleDiff(
                targetAngle, this._pointerCurrentRot);
            if (rotDiff !== 0) {
                this._pointerCurrentRot += rotDiff * POINTER_ROT_LERP;
                if (Math.abs(this._normalizeAngleDiff(
                        targetAngle, this._pointerCurrentRot)) <
                        0.0005) {
                    this._pointerCurrentRot = targetAngle;
                }
            }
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
        var pointerScaleX = baseScaleX * pulseScale;
        var pointerScaleY = baseScaleY * pulseScale;
        if (this._pointerSprite.scale.x !== pointerScaleX) {
            this._pointerSprite.scale.x = pointerScaleX;
        }
        if (this._pointerSprite.scale.y !== pointerScaleY) {
            this._pointerSprite.scale.y = pointerScaleY;
        }
        if (this._pointerSprite.x !== this._diamondCenterX) {
            this._pointerSprite.x = this._diamondCenterX;
        }
        if (this._pointerSprite.y !== this._diamondCenterY) {
            this._pointerSprite.y = this._diamondCenterY;
        }
        if (this._pointerSprite.rotation !==
                this._pointerCurrentRot) {
            this._pointerSprite.rotation = this._pointerCurrentRot;
        }
    };

    // Scalar hit test (item 26): returns the node index or
    // -1 and stashes the node in _hitNode; bounds math is
    // inlined from getFocusBounds so no bounds/result objects
    // allocate per call (twice per active frame formerly).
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
            var repeatCount = nd._repeatCount ||
                nd._computeRepeatCount();
            var bodyW = repeatCount * ACTION_BODY_W + ACTION_BORDER_W;
            var halfIcon = ACTION_SPRITE_H * 0.5;
            var sx = nd.scale ? nd.scale.x : 1.0;
            var sy = nd.scale ? nd.scale.y : 1.0;
            var leftLocal = nd._flipSide ?
                (halfIcon - ACTION_SPRITE_H - bodyW) : -halfIcon;
            var boundsX = nd.x + leftLocal * sx;
            var boundsY = nd.y - halfIcon * sy;
            var boundsW = (ACTION_SPRITE_H + bodyW) * sx;
            var boundsH = ACTION_SPRITE_H * sy;
            var left = boundsX + ox - NODE_HIT_PAD_X;
            var top = boundsY + oy - NODE_HIT_PAD_Y;
            if (px >= left && px <= left + boundsW + NODE_HIT_PAD_X * 2 &&
                    py >= top && py <= top + boundsH + NODE_HIT_PAD_Y * 2) {
                this._hitNode = nd;
                return n;
            }
        }
        this._hitNode = null;
        return -1;
    };

    Window_BattleCommand.prototype._hitTestNodeAt = function(px, py) {
        return this._hitTestAt(px, py);
    };

    Window_BattleCommand.prototype._formatTooltipText = function(node) {
        if (!node) return '';
        var acc = NODE_ACCENTS[node._symbol] || NODE_ACCENTS.attack;
        var text = node._label;
        if (acc.hint) text += ' \u2014 ' + acc.hint;
        if (!node._enabled) text += ' \u2014 Unavailable';
        return text;
    };

    Window_BattleCommand.prototype._updateHoverTooltip = function() {
        if (!this._active || !this._nodesContainer.visible || this._confirming) {
            this._resetHoverTooltip();
            this._tooltipHoverIndex = -1;
            return;
        }
        this._readCursor();
        var hitIndex = this._hitTestAt(this._cursorX, this._cursorY);
        if (hitIndex < 0 || !this._hitNode) {
            this._resetHoverTooltip();
            this._tooltipHoverIndex = -1;
            return;
        }
        // Position in the hover key preserves the prior semantics:
        // any cursor movement restarts the dwell, so the tooltip
        // appears only after the cursor rests on a node. Key and
        // text strings are cached and rebuilt only when the
        // hovered node, cursor position, label or enabled state
        // changes (item 26); updateHover still runs per frame
        // for its dwell timing.
        var node = this._hitNode;
        if (hitIndex !== this._tooltipHoverIndex ||
                this._cursorX !== this._tooltipHoverX ||
                this._cursorY !== this._tooltipHoverY ||
                node._label !== this._tooltipHoverLabel ||
                node._enabled !== this._tooltipHoverEnabled) {
            this._tooltipHoverIndex = hitIndex;
            this._tooltipHoverX = this._cursorX;
            this._tooltipHoverY = this._cursorY;
            this._tooltipHoverLabel = node._label;
            this._tooltipHoverEnabled = node._enabled;
            this._tooltipHoverKey = node._symbol + '_' + hitIndex +
                '|' + this._cursorX + ',' + this._cursorY;
            this._tooltipHoverText = this._formatTooltipText(node);
        }
        var tintR = Math.round(this._currentModeTint[0]);
        var tintG = Math.round(this._currentModeTint[1]);
        var tintB = Math.round(this._currentModeTint[2]);
        if (tintR !== this._tooltipBorderR ||
                tintG !== this._tooltipBorderG ||
                tintB !== this._tooltipBorderB) {
            this._tooltipBorderR = tintR;
            this._tooltipBorderG = tintG;
            this._tooltipBorderB = tintB;
            this._tooltipSpr._opts.border =
                rgbToHex(this._currentModeTint);
        }
        this._tooltipSpr.updateHover(this._tooltipHoverKey,
            this._tooltipHoverText, this._cursorX, this._cursorY);
    };

    Window_BattleCommand.prototype._updateHoverAndTouch = function() {
        if (!TouchInput) return;
        this._readCursor();
        var tx = this._cursorX;
        var ty = this._cursorY;
        var moved = (tx !== this._lastHoverX || ty !== this._lastHoverY || (TouchInput.isMoved && TouchInput.isMoved()));
        this._lastHoverX = tx;
        this._lastHoverY = ty;

        var hitIndex = this._hitTestAt(tx, ty);
        if (moved && hitIndex >= 0 &&
                hitIndex !== this._selectedIndex) {
            this._selectedIndex = hitIndex;
            this._resetHoverTooltip();
            DoctrineCore.audio.hover();
        }

        if (TouchInput.isTriggered()) {
            this._resetHoverTooltip();
            if (hitIndex >= 0) {
                this._selectedIndex = hitIndex;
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
        var itemLocked = actorFacts.itemUsedThisTurn;
        var skill = actor ? actorFacts.basicAttackSkill : null;
        var skillId = skill ? skill.id : 0;
        var skillIcon = skill ? (skill.iconIndex || 0) : 0;
        var scene = (typeof SceneManager !== 'undefined') ?
            SceneManager._scene : null;
        var canEscape = battlePresentation(scene).canEscape;
        var sheetReady = this._nodes[0] ?
            this._nodes[0]._sheetReady() : false;
        // Dirty/event gate (item 26): node setters, attack-skill
        // swap and escape-hint visibility run only when an input
        // actually changed. Sheet readiness is an input so the
        // fallback-to-sheet rebuild still fires on load (N45).
        if (actor === this._nodeStateActor &&
                canAtk === this._nodeStateCanAtk &&
                itemLocked === this._nodeStateItemLocked &&
                skillId === this._nodeStateSkillId &&
                skillIcon === this._nodeStateSkillIcon &&
                canEscape === this._nodeStateCanEscape &&
                sheetReady === this._nodeStateSheetReady) {
            return;
        }
        this._nodeStateActor = actor;
        this._nodeStateCanAtk = canAtk;
        this._nodeStateItemLocked = itemLocked;
        this._nodeStateSkillId = skillId;
        this._nodeStateSkillIcon = skillIcon;
        this._nodeStateCanEscape = canEscape;
        this._nodeStateSheetReady = sheetReady;
        if (actor && this._nodes[0]) {
            this._nodes[0].setAttackSkill(skill);
        }
        if (this._nodes[0]) this._nodes[0].setEnabled(!!canAtk);
        if (this._nodes[1]) this._nodes[1].setEnabled(true);
        if (this._nodes[2]) this._nodes[2].setEnabled(true);
        if (this._nodes[3]) this._nodes[3].setEnabled(!itemLocked);
        if (this._escapeHintSpr &&
                this._escapeHintSpr.visible !== canEscape) {
            this._escapeHintSpr.visible = canEscape;
        }
    };

    Window_BattleCommand.prototype.open = function() {
        this._syncLayout();
        this._refreshNodeStates();
        this._confirming = false;
        this._confirmTimer = 0;
        this._confirmFromTouch = false;
        this._pendingRightClickCancel = false;
        this._openProgress = 0;
        this._openSettled = false;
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
        this._openSettled = false;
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
        this._syncLayout();
        if (this._windowBackSprite &&
                this._windowBackSprite.visible) {
            this._windowBackSprite.visible = false;
        }
        if (this._windowFrameSprite &&
                this._windowFrameSprite.visible) {
            this._windowFrameSprite.visible = false;
        }
        if (this._windowCursorSprite &&
                this._windowCursorSprite.visible) {
            this._windowCursorSprite.visible = false;
        }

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
        return battleDimming(this).allySelectionActive;
    };

    Scene_Battle.prototype._applyBattlerDim = function(sp, state, factor, desat, tint) {
        if (!sp || !state) return;
        applyDesaturation(sp, state.satCache, desat);
        if (state.originalTint == null) {
            state.originalTint = sp.tint;
        }
        var targetTint = factor < 1 ? tint : state.originalTint;
        if (targetTint != null && sp.tint !== targetTint) {
            sp.tint = targetTint;
        }
        state.factor = factor;
        state.wasDimmed = factor < 1;
        if (sp.visible && sp._scanlinePhase !== 'hidden') {
            var targetOpacity = Math.round(255 * factor);
            if (sp.opacity !== targetOpacity) {
                sp.opacity += (targetOpacity - sp.opacity) *
                    ALLY_DIM_LERP_SPEED;
                if (Math.abs(targetOpacity - sp.opacity) < 0.5) {
                    sp.opacity = targetOpacity;
                }
            }
        }
    };

    Scene_Battle.prototype._updateAllyTurnHighlightAndDimming =
            function(dimming) {
        var presentation = dimming || battleDimming(this);
        var activeHighlightAlly = presentation.activeHighlightAlly;
        var turnBattler = presentation.turnHighlightBattler;

        if (this._partyStatusWindow && this._partyStatusWindow.setHighlightedActor) {
            this._partyStatusWindow.setHighlightedActor(activeHighlightAlly);
        }

        var dimCtx = presentation.participantDimming;
        for (var i = 0; i < presentation.battleMembers.length; i++) {
            var member = presentation.battleMembers[i];
            var sp = (member && this._spriteFor) ? this._spriteFor(member) : null;
            if (!sp || sp._deathStarted ||
                    (member.isDead && member.isDead())) continue;

            var dimState = this._ensureBattlerDimState(sp);
            if (dimCtx.active) {
                var participant = isTargetDimParticipant(dimCtx, member);
                this._applyBattlerDim(sp, dimState,
                    participant ? 1 : TARGET_DIM_FACTOR,
                    participant ? 0 : TARGET_DIM_DESAT,
                    TARGET_DIM_TINT);
            } else {
                var shouldDim = !!(activeHighlightAlly &&
                    member !== activeHighlightAlly &&
                    member.isAlive && member.isAlive());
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

    Scene_Battle.prototype._updateEnemyTargetDimming =
            function(dimming) {
        var presentation = dimming || battleDimming(this);
        var dimCtx = presentation.participantDimming;
        for (var i = 0; i < presentation.troopMembers.length; i++) {
            var enemy = presentation.troopMembers[i];
            var sp = (enemy && this._spriteFor) ? this._spriteFor(enemy) : null;
            if (!sp || sp._deathStarted ||
                    (enemy.isDead && enemy.isDead())) continue;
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
            // Settled detach (items 28/38): hide/reset/remove
            // once on the transition, not every frame while no
            // turn battler is highlighted. The snake canvas
            // itself lives in DoctrineCore; while attached it
            // animates per frame by design (snake motion).
            if (this._turnEdgeSnakeAttachedTo !== null ||
                    this._turnEdgeSnake.parent) {
                if (this._turnEdgeSnake.visible) {
                    this._turnEdgeSnake.visible = false;
                }
                this._turnEdgeSnake.resetTrail();
                if (this._turnEdgeSnake.parent) {
                    this._turnEdgeSnake.parent.removeChild(this._turnEdgeSnake);
                }
                this._turnEdgeSnakeAttachedTo = null;
            }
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

        // Colors are set once at creation (item 38); the
        // former per-frame setSnakeColors rewrote the same
        // head/tail arrays every frame.
        this._turnEdgeSnake.updateSnake(targetSprite, true, true);
    };

    var _BUI_Scene_Battle_update = Scene_Battle.prototype.update;
    Scene_Battle.prototype.update = function() {
        if (typeof _BUI_Scene_Battle_update === 'function') _BUI_Scene_Battle_update.call(this);
        // One lightweight live snapshot serves both dimming passes;
        // no second full presentation build after the phase update.
        var dimming = battleDimming(this);
        this._updateAllyTurnHighlightAndDimming(dimming);
        this._updateEnemyTargetDimming(dimming);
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