/*:
 * @plugindesc v1.4.8 DoctrineCore Phase 2 Scene_PartyMenu: Dedicated sprite-driven party scene with seamless drifting starfield background, 9-slice windows, tiled 3-slice buttons, breathing arrow.png tabs, 2px chasing snake focus, gold inventory cells, and full mouse support.
 * @author
 *
 * @param Image Directory
 * @desc Folder path for party/battle UI sprites (with trailing slash).
 * @default img/menu/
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
 * Load AFTER DoctrineCore.js (hard requirement) and RelicGridCore.js.
 *
 * SPRITES (in img/menu/ or img/shared/ by default, with automatic fallbacks if missing):
 *   status_window.png - 96x96 px (32x32 corners)
 *   grid_window.png   - 144x144 px border (32x32 nine-slice corners)
 *   grid_window_in.png - 121x109 px solid inner, centered/stretched
 *   item_window.png   - 96x96 px (32x32 corners)
 *   pixie_window.png  - 96x96 px (32x32 corners), Pixie block
 *   pixie_mini_pie.png - 128x128 px centered mini pie
 *   button.png        - 42x36 px (12px left, 17px repeated middle, 12px right)
 *   arrow.png         - 22x16 px (left-pointing; mirrored for right arrow)
 *   coin.png          - 224x32 animated gold coin sheet, seven 32x32
 *                       frames, gold inventory cells;
 *                       frame 0 settled, one loop after every 9s
 *   party_menu_paper_bg.png - seamless 960x540 pixel-art starfield
 *                             tile (legacy filename retained);
 *                             rendered at native size, tiled across the
 *                             screen, and drifted down-left at 2px/s;
 *                             gradient fallback remains if absent
 *   empty_icon_frame_mini.png - 48x48 px formation portrait frame
 *   formation_banner.png - 176x41 px formation banner
 *   formation_segment.png - 176x63 px repeatable formation well
 *   formation_bottom.png - 176x22 px formation bottom cap
 *   numerals.png (img/battleui/) - 72x24 px, three 24x24 cells I/II/III
 *
 * FORMATION PORTRAIT: $portrait:<name> -> img/faces/<name>_mini.png;
 *   no tag -> img/faces/actor<id>_mini.png; missing mini = frame only
 *   (no fallback to the full portrait or to actor1). Dead actors
 *   render full grayscale.
 * STATUS PORTRAITS: join order (independent of formation), fixed
 *   slots, $portrait:<name> -> img/faces/<name>_full.png (248x248,
 *   center 185px strip shown). Selected tab actor is full color and
 *   in front; unselected actors are desaturated, dropped 6px and
 *   bottom-cropped to the selected portrait's bottom edge.
 *   Selected portrait carries an element rim light behind it
 *   ($element:fire|water|earth or $fire/$water/$earth in actor
 *   or class notes; gold fallback). HP <= 30% desaturates and
 *   red-pulses; dead actors render full grayscale. Glass
 *   strip uses panel_border_001.png (img/menu/, nine-slice). HP
 *   label left of gauge_mini_empty/hp_mini_full (90x10); MP shown
 *   as mana_star_mini stars (no label/bar); EXP gauge 192x12.
 *
 * OPENING THE SCENE (from Event Script or JS):
 *   Scene_PartyMenu.open();
 *   The initially selected actor tab is formation slot #1.
 *
 * CONTROLS:
 *   Q / E or Left/Right Edge Arrows (or click) : Cycle party member tabs
 *   Up / Down / Left / Right or Mouse Hover   : Move selection between windows, buttons & arrows
 *   Enter / Left-Click                        : Activate/focus selected window, button, or arrow
 *   Pixie block                               : Whole-surface button; opens PartyMenu_PixieSubMenu allocation window
 *   Formation block                           : Drag actor rows to reorder formation slots
 *                                               (top = slot I, most targetable)
 *   Esc / Cancel or Right-Click               : Return from sub-panel to main page, or exit to Map
 */
(function() {
    'use strict';

    if (!window.DoctrineCore) {
        throw new Error('Scene_PartyMenu requires DoctrineCore (load DoctrineCore.js first)');
    }
    var DC = window.DoctrineCore;

    var PLUGIN_NAME = 'Scene_PartyMenu';
    var params = PluginManager.parameters(PLUGIN_NAME);

    var IMG_DIR       = String(params['Image Directory'] || 'img/menu/');
    var SHARED_DIR = 'img/shared/';
    var FACE_DIR      = 'img/faces/';
    var KEY_LEFT_TAB  = Number(params['Left Arrow Key'] != null ? params['Left Arrow Key'] : 81); // Q
    var KEY_RIGHT_TAB = Number(params['Right Arrow Key'] != null ? params['Right Arrow Key'] : 69); // E

    // ================================================================
    // Layout, Slice, Snake & Animation Constants
    // ================================================================
    var SCREEN_W = Graphics.width || 960;
    var SCREEN_H = Graphics.height || 540;

    var NINE_CORNER_SIZE = 32;

    // 3-way slice button: 12px left / 17px repeated middle / 12px right (42x22 source)
    var BTN_SRC_W       = 42;
    var BTN_SRC_H       = 36;
    var BTN_LEFT_W      = 12;
    var BTN_MID_W       = 17;
    var BTN_RIGHT_W     = 12;
    var BTN_RENDER_H    = 36; // S22 canonical
    var BTN_MIN_INNER   = 24; // S22 canonical
    var BTN_PAD_X       = 2; // S22 canonical
    var BTN_GAP_X       = 2; // S22 canonical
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

    // coin.png sheet and timing single-sourced in DoctrineCore.coin:
    // frame 0 settled, one 0..6 loop at 8f/frame after every 9s.
    // This scene owns one animator for preview gold cells.
    var COIN_FRAME_W     = DC.coin.frameW;
    var COIN_FRAME_H     = DC.coin.frameH;
    // Preview gold cells are hoverable presentation: cell-sized
    // snake + this description on hover, never dimmed, and click
    // still only opens the item sub-view (gold is not usable).
    var GOLD_DESCRIPTION = 'Universal currency of the world';
    var GOLD_TOOLTIP_TEXT = 'Gold · ' + GOLD_DESCRIPTION;
    var GOLD_SNAKE_LENGTH = 32; // matches PartyMenu_ItemSubView
    var GOLD_SNAKE_SPEED  = 0.8;

    // Panel sizing & tighter spacing (slightly taller/wider panels, compact gaps)
    var PANEL_GAP_X     = 10;
    var SECTION_GAP_Y   = 8;
    var BOTTOM_MARGIN_Y = 12;

    // Top blocks grew 12px upward (236 -> 248) so the normalized
    // label row is not squished; bottom edge and item block stay put.
    // Relic grid block is square 1:1 at the new height (248x248).
    // Formation narrowed after name-label removal (246 -> 176);
    // status widened to fill the freed gap (342 -> 400).
    var STATUS_W        = 400;
    var STATUS_H        = 248;
    // Status portraits: 248x248 source, center 185px strip at
    // native scale (S23). Interior crop y8..239; three fixed
    // join-order slots overlap inside the 400px block. Selected
    // actor renders in front/full color, others desaturate and
    // sit 6px lower (S4/S10), cropped so every portrait ends at
    // the selected portrait's bottom edge. Glass strip below.
    var STATUS_PORTRAIT_SRC = 248;
    var STATUS_PORTRAIT_W = 185;
    var STATUS_PORTRAIT_H = 232;
    var STATUS_PORTRAIT_CROP_X = 31;
    var STATUS_PORTRAIT_CROP_Y = 8;
    var STATUS_PORTRAIT_X = [8, 107, 207];
    var STATUS_PORTRAIT_Y = 8;
    var STATUS_PORTRAIT_BOTTOM = STATUS_PORTRAIT_Y +
        STATUS_PORTRAIT_H; // 240, common to selected/unselected
    var STATUS_UNSELECTED_DESAT = 0.78;
    var STATUS_LOW_HP_RATIO = 0.30;
    var STATUS_LOW_HP_DESAT = 0.45;
    var STATUS_RIM_PAD = 6;
    var STATUS_RIM_OPACITY = 175;
    var STATUS_ELEMENT_COLORS = {
        fire: '#ef7d57', water: '#41a6f6', earth: '#38b764'
    };
    var STATUS_RIM_FALLBACK = '#ffcd75';
    var STATUS_UNSELECTED_OPACITY = 178;
    var STATUS_UNSELECTED_DROP_Y = 6;
    var STATUS_STRIP_X = 16;
    var STATUS_STRIP_Y = 156;
    var STATUS_STRIP_W = 368;
    var STATUS_STRIP_H = 80;
    var STATUS_GAUGE_W = 90;
    var STATUS_GAUGE_H = 10;
    var STATUS_GAUGE_GAP = 12;
    var STATUS_EXP_W = STATUS_GAUGE_W * 2 + STATUS_GAUGE_GAP; // 192
    var STATUS_EXP_H = 12;
    var GRID_W          = 248;
    var GRID_H          = 248;
    var FORMATION_W     = 176;
    var FORMATION_H     = 252; // 41 + 3*63 + 22, see segment note
    var ITEM_W          = STATUS_W + PANEL_GAP_X + FORMATION_W +
        PANEL_GAP_X + GRID_W; // 844, unchanged total row width
    var PIXIE_W         = 150; // square, same height as item block
    var PIXIE_H         = 150;
    var ITEM_PANEL_W    = ITEM_W - PIXIE_W - PANEL_GAP_X; // 684
    // Authored formation sprites, native size: banner 176x41,
    // repeatable segment 176x63, bottom cap 176x22. Segments
    // start at y41, directly below the full banner; starting
    // earlier covers the banner ornament rows y38-40. Three
    // members total 252px; fewer members end the body early
    // (63 + 63 * count).
    var FORMATION_BANNER_H = 41;
    var FORMATION_SEGMENT_Y = 41;
    var FORMATION_SEGMENT_H = 63;
    var FORMATION_BOTTOM_H = 22;
    var FORMATION_MAX = 3;
    // Normalized block labels (status / formation / relic): same
    // font size, same row height, same left indent from block edge,
    // same top offset from block edge.
    var LABEL_FONT_SIZE = 15;
    var LABEL_H         = 22;
    var LABEL_INDENT_X  = 16;
    var LABEL_TOP_Y     = 10;
    var FORMATION_ROW_H   = FORMATION_SEGMENT_H;
    var FORMATION_ROW_W   = FORMATION_W;
    // Authored numeral cell (24, img/battleui/numerals.png) + 5px
    // gap + frame/portrait (48) = 77px group centered in the well
    // interior (x47-129): numeral x50, frame x79, 3px margins.
    // Numeral center aligns with frame center (y8 + 24 = 32).
    var FORMATION_NUMERAL_SIZE = 24;
    var FORMATION_FRAME_SIZE = 48;
    var FORMATION_FRAME_X = 79;
    var FORMATION_FRAME_Y = 8;
    var FORMATION_NUMERAL_X = 50;
    var FORMATION_NUMERAL_Y = 20;
    // Banner plate is y0-29 (center 14.5); Dogica 15px ink spans
    // baseline-14..baseline-1, so baseline 22.25 (drawText y6,
    // lineHeight 22) centers ink at 14.75 on the plate.
    var FORMATION_LABEL_Y = 6;
    var ITEM_H          = 150;
    var BOTTOM_BUTTON_LIFT_Y = 8;
    var BOTTOM_Y        = SCREEN_H - BOTTOM_MARGIN_Y - BTN_RENDER_H - BOTTOM_BUTTON_LIFT_Y;
    var TOP_Y           = Math.max(8, Math.floor(((BOTTOM_Y + BOTTOM_BUTTON_LIFT_Y) - (236 + SECTION_GAP_Y + ITEM_H)) * 0.5)) - (STATUS_H - 236);

    // Doctrine timing scale (S19, 60 FPS): fast 100ms, standard 200ms,
    // emphasis 400ms. Open entrance: 200ms per group, 50ms stagger (S2),
    // five groups, 400ms total. Tooltip delay remains a deliberate hover
    // dwell, not an animation duration.
    var TIME_FAST_FRAMES     = DC.motion.FAST;
    var TIME_STANDARD_FRAMES = DC.motion.STANDARD;
    var STAGGER_FRAMES       = DC.motion.STAGGER;
    var OPEN_TOTAL_FRAMES    = TIME_STANDARD_FRAMES + STAGGER_FRAMES * 5;
    var PAGE_TRANS_SPEED  = 1 / OPEN_TOTAL_FRAMES;
    var OPEN_SLIDE_Y      = 14;
    // Subview return: every main group stays anchored and only
    // fades back in a fast staggered cascade (S2/S19 fast).
    // POPOUT_OFFSET_Y applies while opening only; closing snaps
    // the target home so no block drifts down and back.
    // Interruptible: reopening retargets at once.
    var RETURN_SLIDE_Y    = 0;
    var RETURN_TOTAL_FRAMES = TIME_FAST_FRAMES + STAGGER_FRAMES * 5;
    var POPOUT_SPEED      = 1 / TIME_STANDARD_FRAMES;
    var POPOUT_OFFSET_Y   = 36; // opening travel, not off-screen
    var COLOR_LERP_SPD    = 0.26;
    // Single-layer starfield parallax: 2px/s is the diagonal vector
    // magnitude, so each axis advances sqrt(2)px/s. Fractional
    // tile phase renders every frame for continuous motion;
    // native scale and bounded wrapped phase are retained
    // (S13/S23/S24).
    var STAR_BG_DRIFT_STEP = 2 / Math.sqrt(2) / 60;
    var HOVER_LIFT_Y      = 2;
    var HOVER_TONE        = 13; // +5% brightness (S7)
    var PRESS_DEPTH_Y     = 3;

    var BTN_VIBRATE_FRAMES = TIME_FAST_FRAMES;
    var BTN_VIBRATE_AMP_X  = 2.2;
    var BTN_VIBRATE_AMP_Y  = 1.4;
    var WIGGLE_DURATION    = TIME_STANDARD_FRAMES;
    var WIGGLE_AMPLITUDE_X = 6;
    var WIGGLE_FREQ        = 1.25;

    var TOOLTIP_FONT_SIZE    = 14;

    // Two chasing snakes selection highlight (2px thick, clean
    // transparent track). Length scales with target perimeter
    // (see _updateSnakeCursor): a fixed 100px read as a short
    // dash on 400-684px panels beside subview cells where 32-64px
    // covers a quarter of the loop. Pad expands only the
    // rectangle fallback; contour mode cancels it exactly.
    var SNAKE_THICKNESS   = 2;
    var SNAKE_LENGTH      = 100;
    var SNAKE_SPEED       = 2.4;
    var SNAKE_PAD         = 2;
    var SNAKE_HEAD_RGB    = { r: 255, g: 216, b: 59 };
    var SNAKE_ACCENT_RGB  = { r: 120, g: 195, b: 255 };
    var SNAKE_TAIL_DESAT  = 0.55;
    var SNAKE_TAIL_DARKEN = 0.78;

    var FOCUS_TARGETS = [
        'status',
        'formation',
        'grid',
        'pixie',
        'item',
        'btn_skills',
        'btn_config',
        'btn_save',
        'btn_exit',
        'arrow_left',
        'arrow_right'
    ];
    // Hoisted per-frame key lists (were array literals rebuilt
    // on every hit-test / popout update).
    var POPOUT_KEYS = ['status', 'grid', 'pixie', 'item',
        'btn_skills', 'btn_config', 'btn_save'];
    var HIT_ARROW_KEYS = ['arrow_left', 'arrow_right'];
    var HIT_PANEL_KEYS = ['status', 'formation', 'grid',
        'pixie', 'item'];
    var STATUS_POSITIONS_1 = [107];
    var STATUS_POSITIONS_2 = [57, 157];
    // Reused cursor scratch: every caller reads x/y immediately
    // and retains nothing (C1).
    var _cursorScratch = { x: 0, y: 0 };
    // Portrait base/element cache by actor id, validated by the
    // exact note strings; bounded, clear-all eviction (C5).
    var _portraitCache = {};
    var _portraitCacheCount = 0;
    var _relicLabelPrefixW = null;
    var GRID_CAT_COLORS = ['rgba(41,53,108,0.55)', '#f7b643',
        '#49d078', 'rgba(73,208,120,0.55)',
        'rgba(135,199,250,0.65)'];
    // Rim dilation offsets, precomputed once (48 drawImage
    // offsets were recomputed with trig on every portrait
    // redraw).
    var RIM_OFFSETS = [];
    (function() {
        var radii = [3, 2, 1];
        for (var r = 0; r < radii.length; r++) {
            for (var a = 0; a < 16; a++) {
                var ang = a * Math.PI / 8;
                RIM_OFFSETS.push([
                    Math.round(Math.cos(ang) * radii[r]),
                    Math.round(Math.sin(ang) * radii[r])
                ]);
            }
        }
    })();

    function portraitInfo(actor) {
        var id = actor && actor.actorId ? actor.actorId() : 1;
        var dataActor = actor && actor.actor ? actor.actor() : null;
        var note = dataActor && dataActor.note ?
            String(dataActor.note) : '';
        var cls = actor && actor.currentClass ?
            actor.currentClass() : null;
        var classNote = cls && cls.note ? String(cls.note) : '';
        var entry = _portraitCache[id];
        if (entry && entry.note === note &&
                entry.classNote === classNote) {
            return entry;
        }
        var base = 'actor' + id;
        var match = note.match(/\$portrait\s*:\s*([^\s\r\n<>,]+)/i);
        if (match && match[1]) {
            base = match[1].replace(/\.png$/i, '').trim();
        }
        var color = STATUS_RIM_FALLBACK;
        var notes = [];
        if (note) notes.push(note);
        if (classNote) notes.push(classNote);
        for (var i = 0; i < notes.length; i++) {
            var m = notes[i].match(
                /\$element\s*:\s*(fire|water|earth)/i) ||
                notes[i].match(/\$(fire|water|earth)\b/i);
            if (m) {
                color = STATUS_ELEMENT_COLORS[m[1].toLowerCase()];
                break;
            }
        }
        entry = {
            note: note, classNote: classNote, base: base,
            mini: base + '_mini', full: base + '_full',
            color: color
        };
        if (!_portraitCache[id]) _portraitCacheCount++;
        if (_portraitCacheCount > 64) {
            _portraitCache = {};
            _portraitCacheCount = 1;
        }
        _portraitCache[id] = entry;
        return entry;
    }

    // ================================================================
    // DoctrineCore loaders & procedural fallbacks (core cache)
    // ================================================================
    function loadUiBitmap(name) {
        var dir = (name === 'coin' ||
            name === 'empty_icon_frame_mini') ? SHARED_DIR : IMG_DIR;
        return DC.skin.load(dir, name);
    }

    function getFallbackArrowSheet() {
        return DC.cache.bitmap('partyArrowFallback', ARROW_SRC_W, ARROW_SRC_H,
            function(bmp, ctx) {
                ctx.save();
                ctx.fillStyle = '#f7b643';
                ctx.beginPath();
                ctx.moveTo(18, 2);
                ctx.lineTo(3, 8);
                ctx.lineTo(18, 14);
                ctx.lineTo(14, 8);
                ctx.closePath();
                ctx.fill();
                ctx.restore();
            });
    }

    function getFallbackCoinBitmap() {
        var size = 18;
        return DC.cache.bitmap('partyCoinFallback', size, size,
            function(bmp, ctx) {
                ctx.save();
                ctx.beginPath();
                ctx.arc(size / 2, size / 2, size / 2 - 2, 0, Math.PI * 2);
                ctx.fillStyle = '#f7b643';
                ctx.fill();
                ctx.lineWidth = 2;
                ctx.strokeStyle = '#c17f0b';
                ctx.stroke();
                ctx.restore();
            });
    }

    // S22 width single-sourced in DoctrineCore.button.width.

    function createPartyButton(label, keyName, width) {
        var btn = DC.button.create({
            label: label, sheet: 'button', dir: SHARED_DIR,
            width: width, height: BTN_RENDER_H, fontSize: BTN_FONT_SIZE,
            leftW: BTN_LEFT_W, midW: BTN_MID_W, rightW: BTN_RIGHT_W,
            srcH: BTN_SRC_H
        });
        btn._keyName = keyName;
        btn._anchorX = 0;
        btn._anchorY = 0;
        btn._btnW = width;
        btn._btnH = BTN_RENDER_H;
        btn._focused = false;
        btn._wiggleFrames = 0;
        btn._consumerPressFrames = 0;
        btn._pressDepthY = 0;
        btn._focusLift = 0;
        btn._lastTone = null;
        btn._sheetSynced = false;
        return btn;
    }

    function buttonOffsetY(btn) {
        return -Math.round(btn._focusLift || 0) +
            Math.round(btn._pressDepthY || 0);
    }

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
        this._selectFormationLeaderTab();
        this._focusIndex = 0;
        this._activeSubPanel = null;
        this._lastFocusBySubPanel = {
            status: 'status',
            grid: 'grid',
            pixie: 'pixie',
            item: 'item',
            skills: 'btn_skills',
            formation: 'formation',
            config: 'btn_config',
            save: 'btn_save'
        };
        this._pendingLeftFromConfig = false;
        this._pulseTick = 0;
        this._openProgress = 0;
        this._lastGold = null;
        this._coinAnimator = DC.coin.createAnimator();
        this._itemPreviewCoinSprites = [];
        this._lastMouseX = (typeof TouchInput !== 'undefined' && TouchInput) ? TouchInput.x : -1;
        this._lastMouseY = (typeof TouchInput !== 'undefined' && TouchInput) ? TouchInput.y : -1;
        this._prevLeftTabHeld = false;
        this._prevRightTabHeld = false;
        this._wheelDeltaAccum = 0;

        this._curSnakeRgb = { r: SNAKE_HEAD_RGB.r, g: SNAKE_HEAD_RGB.g, b: SNAKE_HEAD_RGB.b };
        this._popoutProgress = {
            status: 0,
            formation: 0,
            grid: 0,
            pixie: 0,
            item: 0,
            btn_skills: 0,
            btn_config: 0,
            btn_save: 0
        };
        this._popoutOffsetY = {};
        this._popoutOpacity = {};
        this._popoutHidden = {};
        for (var pk = 0; pk < POPOUT_KEYS.length; pk++) {
            this._popoutOffsetY[POPOUT_KEYS[pk]] = 0;
            this._popoutOpacity[POPOUT_KEYS[pk]] = 255;
            this._popoutHidden[POPOUT_KEYS[pk]] = false;
        }
        this._popoutDirty = true;
        this._popoutVersion = 0;
        this._snakeTailRgb = { r: 0, g: 0, b: 0 };
        this._snakeColorKey = null;
        this._tooltipShownKey = null;
        this._tooltipShownText = null;
        this._tooltipDwellReset = false;
        this._bannerProgress = 0;

        this._hoverKey = '';
        this._tooltipOpacity = 0;
        this._formationHoverTone = 0;
        this._formationLabelHover = false;
        this._popoutPanel = null;
        this._returnFrame = RETURN_TOTAL_FRAMES; // settled
        this._previewGoldHoverIndex = -1;
        this._formationOrder = [];
        this._formationPreview = null;
        this._formationRowsById = {};
        this._formationCursor = 0;
        this._formationDrag = null;
        this._formationCarry = null;

        // Subview wrappers assign _activeSubPanel directly and
        // own update while visible, so a poll in this scene's
        // update can miss the open entirely (activation outside
        // update) and with it the close transition. Watch the
        // assignment itself: every close path (cancel handlers,
        // Pixie _finishClose, relic save/cancel) funnels through
        // it, so the return animation triggers exactly once.
        var self = this;
        var activeSubPanel = null;
        Object.defineProperty(this, '_activeSubPanel', {
            enumerable: true,
            configurable: true,
            get: function() { return activeSubPanel; },
            set: function(next) {
                next = next || null;
                if (next === activeSubPanel) return;
                var closed = activeSubPanel;
                activeSubPanel = next;
                self._popoutPanel = next;
                self._popoutDirty = true;
                if (closed) {
                    var returnKey =
                        self._popoutKeyForPanel(closed);
                    if (self._popoutProgress &&
                            self._popoutProgress[returnKey] != null) {
                        self._popoutProgress[returnKey] = 0;
                    }
                    if (!next) {
                        self._returnFrame = 0;
                        self._openProgress = 1;
                    }
                }
            }
        });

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
            document.addEventListener('wheel', this._onWheel, { passive: true });
        }
    };

    Scene_PartyMenu.prototype._resetHoverTooltip = function() {
        this._tooltipOpacity = 0;
        this._tooltipShownKey = null;
        this._tooltipShownText = null;
        if (this._tooltipDwellReset) return;
        this._tooltipDwellReset = true;
        if (this._tooltipSpr) this._tooltipSpr.hide();
    };

    // Returns a shared scratch object; callers must read x/y
    // immediately and never retain it.
    Scene_PartyMenu.prototype._getCursorXY = function() {
        if (DC.pointer.inside()) {
            _cursorScratch.x = DC.pointer.x();
            _cursorScratch.y = DC.pointer.y();
        } else if (typeof TouchInput !== 'undefined' && TouchInput) {
            _cursorScratch.x = TouchInput.x || 0;
            _cursorScratch.y = TouchInput.y || 0;
        } else {
            _cursorScratch.x = 0;
            _cursorScratch.y = 0;
        }
        return _cursorScratch;
    };

    Scene_PartyMenu.prototype.terminate = function() {
        this._removeSubViewGrayFilters();
        if (typeof document !== 'undefined' && document.removeEventListener) {
            if (this._onWheel) document.removeEventListener('wheel', this._onWheel);
        }
        Scene_Base.prototype.terminate.call(this);
    };

    Scene_PartyMenu.prototype.create = function() {
        // PartyMenuPrewarm (loaded after RelicGridSubView) may
        // queue these exact steps as idle-frame slices while
        // prebuilding the persistent menu on Scene_Map. Absent
        // or inactive prewarm = stock synchronous create.
        if (window.PartyMenuPrewarm &&
                window.PartyMenuPrewarm.deferMainCreate(this)) {
            return;
        }
        Scene_Base.prototype.create.call(this);
        this._clampTabIndex();
        this._createBackground();
        this._createContentRoot();
        this._createMainPanels();
        this._createTabArrows();
        this._createBottomButtons();
        this._loadCoinBitmap();
        this._createSnakeCursor();
        this._createSubPanelBanner();
        this._createTooltip();
        this._refreshAll();
        this._applyOpenAnimation(0);
    };

    Scene_PartyMenu.prototype._partyMembers = function() {
        return ($gameParty && $gameParty.battleMembers) ? $gameParty.battleMembers() : [];
    };

    // Opening selection only: tab order remains party order, but
    // the selected tab starts on formation slot #1. Matching by
    // actor ID keeps this correct when formation order differs
    // from party/join order. Missing formation data falls back
    // to the first party tab.
    Scene_PartyMenu.prototype._selectFormationLeaderTab = function() {
        var list = this._partyMembers();
        this._tabIndex = 0;
        if (list.length <= 0) return null;

        var formation = this._formationMembers();
        var leader = formation.length > 0 ? formation[0] : null;
        if (!leader) return list[0];

        var leaderId = leader.actorId ? leader.actorId() : null;
        for (var i = 0; i < list.length; i++) {
            var actor = list[i];
            if (actor === leader || (leaderId != null && actor &&
                    actor.actorId && actor.actorId() === leaderId)) {
                this._tabIndex = i;
                break;
            }
        }
        return list[this._tabIndex];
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
        bgBmp.gradientFillRect(0, 0, SCREEN_W, SCREEN_H, '#28325e', '#262c47', true);
        this._bgSprite = new Sprite(bgBmp);
        this.addChild(this._bgSprite);

        this._starBgBmp = loadUiBitmap('party_menu_paper_bg');
        this._starBgDriftX = 0;
        this._starBgDriftY = 0;
        this._starBgSprite = new TilingSprite(this._starBgBmp);
        if (window.CalicoPixelGrid &&
                window.CalicoPixelGrid.continuousParallax) {
            window.CalicoPixelGrid.continuousParallax(
                this._starBgSprite);
        }
        this._starBgSprite.move(0, 0, SCREEN_W, SCREEN_H);
        this._starBgSprite.visible = false;
        this.addChild(this._starBgSprite);

        var self = this;
        var wrapStarDrift = function() {
            var bmp = self._starBgBmp;
            if (!bmp || !bmp.isReady() || bmp.width <= 0 ||
                    bmp.height <= 0) return false;
            self._starBgDriftX %= bmp.width;
            self._starBgDriftY %= bmp.height;
            self._starBgSprite.origin.x = self._starBgDriftX;
            self._starBgSprite.origin.y = self._starBgDriftY;
            return true;
        };
        var syncStarBackground = function() {
            var bmp = self._starBgBmp;
            if (!bmp || !bmp.isReady() || bmp.width <= 0 || bmp.height <= 0) {
                self._starBgReady = false;
                self._starBgSprite.visible = false;
                return;
            }
            self._starBgReady = true;
            self._starBgTileW = bmp.width;
            self._starBgTileH = bmp.height;
            self._starBgSprite.bitmap = bmp;
            self._starBgSprite.setFrame(0, 0, bmp.width, bmp.height);
            self._starBgSprite.move(0, 0, SCREEN_W, SCREEN_H);
            self._starBgSprite.scale.x = 1;
            self._starBgSprite.scale.y = 1;
            wrapStarDrift();
            self._starBgSprite.visible = true;
        };
        // Scene_Base.updateChildren reaches this in the main menu
        // and every subview wrapper, including Pixie/relic overlays
        // that bypass Scene_PartyMenu.update. TilingSprite renders
        // tilePosition=-origin, so origin +x/-y moves the starfield
        // down-left. Phase wraps by tile size: bounded state, no
        // allocation, bitmap redraw, or display-list churn (S24).
        this._starBgSprite.update = function() {
            self._starBgDriftX += STAR_BG_DRIFT_STEP;
            self._starBgDriftY -= STAR_BG_DRIFT_STEP;
            if (self._starBgReady) {
                self._starBgDriftX %= self._starBgTileW;
                self._starBgDriftY %= self._starBgTileH;
                self._starBgSprite.origin.x = self._starBgDriftX;
                self._starBgSprite.origin.y = self._starBgDriftY;
            } else {
                wrapStarDrift();
            }
        };
        if (this._starBgBmp && this._starBgBmp.addLoadListener) {
            this._starBgBmp.addLoadListener(syncStarBackground);
        }
        syncStarBackground();
    };

    Scene_PartyMenu.prototype._createContentRoot = function() {
        this._contentRoot = new Sprite();
        this.addChild(this._contentRoot);
    };

    Scene_PartyMenu.prototype._createMainPanels = function() {
        var totalRowW = ITEM_W;
        var rowLeft = Math.floor((SCREEN_W - totalRowW) * 0.5);

        // Status Window (top-left)
        this._statusPanel = DC.skin.createNineSlice(IMG_DIR, 'status_window', { fallbackKind: 'status', corner: NINE_CORNER_SIZE, width: STATUS_W, height: STATUS_H });
        this._statusPanel._anchorX = rowLeft;
        this._statusPanel._anchorY = TOP_Y;
        this._statusPanel.x = rowLeft;
        this._statusPanel.y = TOP_Y;
        this._statusPanel.setSize(STATUS_W, STATUS_H);
        this._contentRoot.addChild(this._statusPanel);

        // Status content root keeps the panel-group anchor contract
        // (open/return/popout move this one container).
        this._statusContentSpr = new Sprite();
        this._statusContentSpr._anchorX = rowLeft;
        this._statusContentSpr._anchorY = TOP_Y;
        this._statusContentSpr.x = rowLeft;
        this._statusContentSpr.y = TOP_Y;
        this._contentRoot.addChild(this._statusContentSpr);
        this._statusPortraitLayer = new Sprite();
        this._statusContentSpr.addChild(this._statusPortraitLayer);
        this._statusPortraitSlots = [];
        for (var sp = 0; sp < 3; sp++) {
            var slotSpr = new Sprite(new Bitmap(
                STATUS_PORTRAIT_W, STATUS_PORTRAIT_H));
            slotSpr.x = STATUS_PORTRAIT_X[sp];
            slotSpr.y = STATUS_PORTRAIT_Y;
            slotSpr._slotIndex = sp;
            slotSpr._actorId = null;
            slotSpr._sourceKey = '';
            slotSpr._desat = 0;
            slotSpr._targetDesat = 0;
            slotSpr._targetOpacity = 255;
            slotSpr._targetY = STATUS_PORTRAIT_Y;
            slotSpr._selected = false;
            slotSpr._hpState = 'normal';
            slotSpr._rimColor = STATUS_RIM_FALLBACK;
            // Rim light: cached alpha-silhouette glow rendered
            // behind the selected portrait (sibling, synced in
            // _updateStatusPortraits).
            var rimSpr = new Sprite(new Bitmap(
                STATUS_PORTRAIT_W + STATUS_RIM_PAD * 2,
                STATUS_PORTRAIT_H + STATUS_RIM_PAD * 2));
            rimSpr.opacity = 0;
            rimSpr.visible = false;
            rimSpr.blendMode = (window.PIXI &&
                PIXI.BLEND_MODES) ? PIXI.BLEND_MODES.ADD : 0;
            slotSpr._rimSpr = rimSpr;
            // Low-HP red pulse: additive copy of the portrait
            // bitmap, tinted red, opacity pulsed per frame.
            var pulseSpr = new Sprite(slotSpr.bitmap);
            pulseSpr.tint = 0xb13e53;
            pulseSpr.opacity = 0;
            pulseSpr.visible = false;
            pulseSpr.blendMode = (window.PIXI &&
                PIXI.BLEND_MODES) ? PIXI.BLEND_MODES.ADD : 0;
            slotSpr._pulseSpr = pulseSpr;
            this._statusPortraitSlots.push(slotSpr);
            this._statusPortraitLayer.addChild(rimSpr);
            this._statusPortraitLayer.addChild(slotSpr);
            this._statusPortraitLayer.addChild(pulseSpr);
        }
        this._statusInfoBmp = new Bitmap(
            STATUS_STRIP_W, STATUS_STRIP_H);
        this._statusInfoSpr = new Sprite(this._statusInfoBmp);
        this._statusInfoSpr.x = STATUS_STRIP_X;
        this._statusInfoSpr.y = STATUS_STRIP_Y;
        this._statusContentSpr.addChild(this._statusInfoSpr);
        this._statusSelectedId = null;
        this._statusInfoKey = '';
        this._statusInfoFade = 1;
        this._statusAssets = {
            border: loadUiBitmap('panel_border_001'),
            gaugeEmpty: DC.skin.load(SHARED_DIR, 'gauge_mini_empty'),
            hpFull: DC.skin.load(SHARED_DIR, 'hp_mini_full'),
            manaStars: DC.skin.load(SHARED_DIR, 'mana_star_mini'),
            expEmpty: DC.skin.load(SHARED_DIR, 'exp_mini_empty'),
            expFull: DC.skin.load(SHARED_DIR, 'exp_mini_full')
        };
        var statusSelf = this;
        for (var assetKey in this._statusAssets) {
            var assetBmp = this._statusAssets[assetKey];
            if (assetBmp && assetBmp.addLoadListener &&
                    !assetBmp._statusRefreshListener) {
                assetBmp._statusRefreshListener = true;
                assetBmp.addLoadListener(function() {
                    statusSelf._statusInfoKey = '';
                    statusSelf._refreshStatusWindow();
                });
            }
        }

        // Formation Window (top-middle): authored banner + one
        // repeatable well segment per member (max 3) + bottom cap.
        // Not maximizable; frame+portrait rows reorder by drag.
        var formationLeft = rowLeft + STATUS_W + PANEL_GAP_X;
        this._formationPanel = new Sprite();
        this._formationPanel._anchorX = formationLeft;
        this._formationPanel._anchorY = TOP_Y;
        this._formationPanel.x = formationLeft;
        this._formationPanel.y = TOP_Y;
        this._formationBannerSpr = new Sprite(
            loadUiBitmap('formation_banner'));
        this._formationPanel.addChild(this._formationBannerSpr);
        this._formationSegmentSprs = [];
        for (var fs = 0; fs < FORMATION_MAX; fs++) {
            var seg = new Sprite(loadUiBitmap('formation_segment'));
            seg.y = FORMATION_SEGMENT_Y + fs * FORMATION_SEGMENT_H;
            this._formationSegmentSprs.push(seg);
            this._formationPanel.addChild(seg);
        }
        this._formationBottomSpr = new Sprite(
            loadUiBitmap('formation_bottom'));
        this._formationPanel.addChild(this._formationBottomSpr);
        // The banner plate (y0-29) is separated from the ornament
        // (y31-40) by a fully transparent row (y30), so the snake
        // contour extractor's largest-body trace followed only the
        // ornament+well and cut across under the plate. A 9x1
        // near-invisible bridge (alpha 18/255, above the extractor
        // threshold of 8) joins plate to ornament at the center
        // diamond so the contour wraps the whole block.
        this._formationBridgeSpr = new Sprite(DC.cache.bitmap(
            'formationContourBridge', 9, 1, function(bmp) {
                bmp.fillRect(0, 0, 9, 1, 'rgba(38,43,68,0.07)');
            }));
        this._formationBridgeSpr.x = 84;
        this._formationBridgeSpr.y = 30;
        this._formationPanel.addChild(this._formationBridgeSpr);
        this._formationPanel._parts = [this._formationBannerSpr]
            .concat(this._formationSegmentSprs)
            .concat([this._formationBottomSpr,
                this._formationBridgeSpr]);
        this._contentRoot.addChild(this._formationPanel);
        this._createFormationContent(formationLeft);

        // Grid Window (top-right, square 1:1, uses grid_window.png)
        var gridLeft = formationLeft + FORMATION_W + PANEL_GAP_X;
        this._gridPanel = DC.skin.createNineSlice(IMG_DIR, 'grid_window', { fallbackKind: 'grid', corner: NINE_CORNER_SIZE, width: GRID_W, height: GRID_H, innerName: 'grid_window_in', innerInsetX: 12, innerInsetY: 18 });
        this._gridPanel._anchorX = gridLeft;
        this._gridPanel._anchorY = TOP_Y;
        this._gridPanel.x = gridLeft;
        this._gridPanel.y = TOP_Y;
        this._gridPanel.setSize(GRID_W, GRID_H);
        this._contentRoot.addChild(this._gridPanel);

        // HUD fits the inner piece rect: inset 12/18, 224x212.
        this._gridPreviewBmp = new Bitmap(GRID_W - 24, GRID_H - 36);
        this._gridPreviewSpr = new Sprite(this._gridPreviewBmp);
        this._gridPreviewSpr._anchorX = gridLeft + 12;
        this._gridPreviewSpr._anchorY = TOP_Y + 18;
        this._gridPreviewSpr.x = gridLeft + 12;
        this._gridPreviewSpr.y = TOP_Y + 18;
        this._contentRoot.addChild(this._gridPreviewSpr);

        // Pixie block: pixie_window nine-slice beneath the
        // separate centered pixie_mini_pie sprite. The invisible
        // anchor retains panel-group animation state.
        var itemY = TOP_Y + STATUS_H + SECTION_GAP_Y;
        this._pixiePanel = new Sprite();
        this._pixiePanel._anchorX = rowLeft;
        this._pixiePanel._anchorY = itemY;
        this._pixiePanel.x = rowLeft;
        this._pixiePanel.y = itemY;
        this._pixiePanel.visible = false;

        this._pixieBlock = window.PixiePartyMenu ?
            window.PixiePartyMenu.createBlock({
                x: rowLeft, y: itemY, width: PIXIE_W, height: PIXIE_H
            }) : null;
        this._pixieContent = this._pixieBlock ? this._pixieBlock.root :
            new Sprite();
        if (!this._pixieBlock) {
            this._pixieContent._anchorX = rowLeft;
            this._pixieContent._anchorY = itemY;
            this._pixieContent.x = rowLeft;
            this._pixieContent.y = itemY;
        }
        this._contentRoot.addChild(this._pixieContent);

        // Item Window (beside Pixie, remaining row width).
        var itemLeft = rowLeft + PIXIE_W + PANEL_GAP_X;
        this._itemPanel = DC.skin.createNineSlice(IMG_DIR, 'item_window', { fallbackKind: 'item', corner: NINE_CORNER_SIZE, width: ITEM_PANEL_W, height: ITEM_H });
        this._itemPanel._anchorX = itemLeft;
        this._itemPanel._anchorY = itemY;
        this._itemPanel.x = itemLeft;
        this._itemPanel.y = itemY;
        this._itemPanel.setSize(ITEM_PANEL_W, ITEM_H);
        this._contentRoot.addChild(this._itemPanel);

        this._itemPreviewBmp = new Bitmap(ITEM_PANEL_W - 24, ITEM_H - 24);
        this._itemPreviewSpr = new Sprite(this._itemPreviewBmp);
        this._itemPreviewSpr._anchorX = itemLeft + 12;
        this._itemPreviewSpr._anchorY = itemY + 12;
        this._itemPreviewSpr.x = itemLeft + 12;
        this._itemPreviewSpr.y = itemY + 12;
        this._contentRoot.addChild(this._itemPreviewSpr);
        // Gold preview cells are live iconCell sprites over the
        // bitmap preview so the coin frame can advance without
        // redrawing the whole preview; quantity stays above coin.
        this._itemPreviewCoinContainer = new Sprite();
        this._itemPreviewCoinContainer.x = this._itemPreviewSpr.x;
        this._itemPreviewCoinContainer.y = this._itemPreviewSpr.y;
        this._contentRoot.addChild(this._itemPreviewCoinContainer);

        this._panelBounds = {
            status: { x: rowLeft, y: TOP_Y, w: STATUS_W, h: STATUS_H },
            formation: { x: formationLeft, y: TOP_Y, w: FORMATION_W, h: FORMATION_H },
            grid:   { x: gridLeft, y: TOP_Y, w: GRID_W, h: GRID_H },
            pixie:  { x: rowLeft, y: itemY, w: PIXIE_W, h: PIXIE_H },
            item:   { x: itemLeft, y: itemY, w: ITEM_PANEL_W, h: ITEM_H }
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
            { key: 'btn_config', label: 'Config' },
            { key: 'btn_save',      label: 'Save' },
            { key: 'btn_exit',      label: 'Exit' }
        ];

        this._buttons = [];
        this._buttonsByKey = {};
        var equalW = 1;
        for (var i = 0; i < defs.length; i++) {
            equalW = Math.max(equalW, DC.button.width(defs[i].label));
        }
        var rowW = equalW * defs.length + BTN_GAP_X * (defs.length - 1);
        var startX = Math.floor((SCREEN_W - rowW) * 0.5);

        for (var j = 0; j < defs.length; j++) {
            var b = createPartyButton(defs[j].label, defs[j].key, equalW);
            var bx = startX + j * (equalW + BTN_GAP_X);
            b.setBasePos(bx, BOTTOM_Y);
            b._anchorX = bx;
            b._anchorY = BOTTOM_Y;
            this._buttons.push(b);
            this._buttonsByKey[defs[j].key] = b;
            this._contentRoot.addChild(b);
        }
    };

    Scene_PartyMenu.prototype._loadCoinBitmap = function() {
        this._coinBmp = loadUiBitmap('coin');
        if (!this._coinAnimator) {
            this._coinAnimator = DC.coin.createAnimator();
        }
        this._lastGold = ($gameParty && typeof $gameParty.gold === 'function') ?
            $gameParty.gold() : 0;
        this._lastCoinReady = !!(this._coinBmp && this._coinBmp.isReady() &&
            this._coinBmp.width > 0);
    };

    Scene_PartyMenu.prototype._syncCoinSprites = function() {
        var frame = this._coinAnimator ? this._coinAnimator.frame : 0;
        var coinReady = !!(this._coinBmp && this._coinBmp.isReady() &&
            this._coinBmp.width > 0);
        var cells = this._itemPreviewCoinSprites || [];
        for (var i = 0; i < cells.length; i++) {
            if (coinReady && cells[i]._icon) {
                DC.coin.setFrame(cells[i]._icon, frame);
            }
        }
    };

    Scene_PartyMenu.prototype._syncItemPreviewCoinLayer = function() {
        if (!this._itemPreviewCoinContainer || !this._itemPreviewSpr) return;
        var container = this._itemPreviewCoinContainer;
        var spr = this._itemPreviewSpr;
        if (container.x !== spr.x) container.x = spr.x;
        if (container.y !== spr.y) container.y = spr.y;
        if (Math.round(container.opacity) !==
                Math.round(spr.opacity)) {
            container.opacity = spr.opacity;
        }
        if (container.visible !== spr.visible) {
            container.visible = spr.visible;
        }
    };

    Scene_PartyMenu.prototype._setItemPreviewCoinTone =
            function(tone, force) {
        if (!force && this._itemPreviewCoinTone === tone) return;
        this._itemPreviewCoinTone = tone;
        var cells = this._itemPreviewCoinSprites || [];
        for (var i = 0; i < cells.length; i++) {
            DC.state.setTone(cells[i], tone);
            if (cells[i]._plate) DC.state.setTone(cells[i]._plate, tone);
            if (cells[i]._icon) DC.state.setTone(cells[i]._icon, tone);
            if (cells[i]._qty) DC.state.setTone(cells[i]._qty, tone);
        }
    };

    // Rendered preview gold cell under the pointer, or null. Only
    // cells inside the fixed preview capacity exist as sprites;
    // stacks beyond capacity are reachable (scrollable) in the
    // item sub-view, not here. Bounds use the live container
    // position so panel lift / open offset are exact.
    Scene_PartyMenu.prototype._previewGoldCellAt = function(px, py) {
        if (!this._itemPreviewCoinContainer ||
                !this._itemPreviewCoinContainer.visible) return null;
        var cells = this._itemPreviewCoinSprites || [];
        var half = ITEM_PREVIEW_ICON_SIZE * 0.5;
        for (var i = 0; i < cells.length; i++) {
            var cell = cells[i];
            var cx = this._itemPreviewCoinContainer.x + cell.x;
            var cy = this._itemPreviewCoinContainer.y + cell.y;
            if (px >= cx - half && px <= cx + half &&
                    py >= cy - half && py <= cy + half) {
                return cell;
            }
        }
        return null;
    };

    Scene_PartyMenu.prototype._previewGoldHoverCell = function() {
        if (this._previewGoldHoverIndex < 0) return null;
        var cached = this._previewGoldHoverCellCache;
        if (cached &&
                cached._entryIndex === this._previewGoldHoverIndex &&
                (!cached.parent ||
                    cached.parent === this._itemPreviewCoinContainer)) {
            return cached;
        }
        var cells = this._itemPreviewCoinSprites || [];
        for (var i = 0; i < cells.length; i++) {
            if (cells[i]._entryIndex ===
                    this._previewGoldHoverIndex) {
                this._previewGoldHoverCellCache = cells[i];
                return cells[i];
            }
        }
        this._previewGoldHoverCellCache = null;
        return null;
    };

    // Gold hover is active only while the item panel holds focus
    // (mouse move onto the cell focuses it) and no drag/carry or
    // sub-panel owns input; keyboard focus elsewhere reclaims the
    // snake even if the pointer stays parked on the cell.
    Scene_PartyMenu.prototype._previewGoldHoverActive = function() {
        return !this._activeSubPanel && !this._formationDrag &&
            this._formationCarry == null &&
            this._currentFocusKey() === 'item' &&
            !!this._previewGoldHoverCell();
    };

    Scene_PartyMenu.prototype._createSnakeCursor = function() {
        this._snakeSprite = DC.snake.createRect({
            thickness: SNAKE_THICKNESS, length: SNAKE_LENGTH,
            speed: SNAKE_SPEED, pad: SNAKE_PAD, glide: 0.36,
            autoUpdate: false
        });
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
        this._tooltipSpr = DC.tooltip.create({
            fontSize: TOOLTIP_FONT_SIZE, border: '#f7b643',
            offsetX: 10, offsetY: -28
        });
        this.addChild(this._tooltipSpr);
    };

    Scene_PartyMenu.prototype._openGroupState = function(groupIndex) {
        var frames = this._openProgress * OPEN_TOTAL_FRAMES;
        var local = DC.motion.staggerT(frames, groupIndex, TIME_STANDARD_FRAMES);
        // Ease-out with a mild settle overshoot (about 1.4px past
        // home at OPEN_SLIDE_Y) so groups land instead of stopping
        // dead; opacity stays on the plain ease-out family (S1/S20).
        var eased = DC.motion.easeOutBack(local);
        return {
            offsetY: Math.round((1 - eased) * OPEN_SLIDE_Y),
            opacity: Math.round(255 * DC.motion.easeOutCubic(local))
        };
    };

    // Return cascade after a subview closes: fast staggered fade
    // at the home anchor, settled (zero offset, full opacity) once
    // _returnFrame reaches RETURN_TOTAL_FRAMES. Triggered by the
    // popout state machine, advanced in update (S2/S19/S24: pure
    // arithmetic, no allocation beyond the state object the open
    // path already builds per group).
    Scene_PartyMenu.prototype._returnGroupState = function(groupIndex) {
        if (this._returnFrame >= RETURN_TOTAL_FRAMES) {
            return { offsetY: 0, opacity: 255 };
        }
        var local = DC.motion.staggerT(this._returnFrame,
            groupIndex, TIME_FAST_FRAMES);
        var eased = DC.motion.easeOutCubic(local);
        return {
            offsetY: Math.round((1 - eased) * RETURN_SLIDE_Y),
            opacity: Math.round(255 * (0.7 + 0.3 * eased))
        };
    };

    // Group open/return states for groups 0..5 computed once
    // per applied frame into preallocated arrays. The previous
    // path built panel-def objects plus up to 16 state objects
    // and recomputed shared groups (pixie/item) every frame,
    // including fully settled frames (C1/C3).
    Scene_PartyMenu.prototype._computeGroupStates = function() {
        if (!this._groupOpenOffset) {
            this._groupOpenOffset = [0, 0, 0, 0, 0, 0];
            this._groupOpenOpacity = [255, 255, 255, 255, 255, 255];
            this._groupReturnOffset = [0, 0, 0, 0, 0, 0];
            this._groupReturnOpacity = [255, 255, 255, 255, 255, 255];
        }
        var frames = this._openProgress * OPEN_TOTAL_FRAMES;
        var returnSettled =
            this._returnFrame >= RETURN_TOTAL_FRAMES;
        for (var g = 0; g < 6; g++) {
            var local = DC.motion.staggerT(frames, g,
                TIME_STANDARD_FRAMES);
            var eased = DC.motion.easeOutBack(local);
            this._groupOpenOffset[g] =
                Math.round((1 - eased) * OPEN_SLIDE_Y);
            this._groupOpenOpacity[g] = Math.round(
                255 * DC.motion.easeOutCubic(local));
            if (returnSettled) {
                this._groupReturnOffset[g] = 0;
                this._groupReturnOpacity[g] = 255;
            } else {
                var rLocal = DC.motion.staggerT(this._returnFrame,
                    g, TIME_FAST_FRAMES);
                var rEased = DC.motion.easeOutCubic(rLocal);
                this._groupReturnOffset[g] =
                    Math.round((1 - rEased) * RETURN_SLIDE_Y);
                this._groupReturnOpacity[g] = Math.round(
                    255 * (0.7 + 0.3 * rEased));
            }
        }
    };

    Scene_PartyMenu.prototype._buttonOffsetsSettled = function() {
        if (!this._buttons || !this._appliedBtnOffsets) {
            return !this._buttons;
        }
        for (var i = 0; i < this._buttons.length; i++) {
            var btn = this._buttons[i];
            // DoctrineCore button update lerps y toward its own
            // press/hover target each frame; while press or
            // wiggle runs, the full apply must keep overwriting
            // y exactly even if the rounded offset is unchanged.
            if (btn._consumerPressFrames > 0 ||
                    btn._wiggleFrames > 0 ||
                    buttonOffsetY(btn) !==
                        this._appliedBtnOffsets[i]) return false;
        }
        return true;
    };

    Scene_PartyMenu.prototype._panelToneInvalidated = function() {
        // Subview-grayscale settle nulls tone trackers so the
        // next apply re-asserts exact hover tone; that frame
        // must not take the settled fast path.
        return (this._statusPanel &&
                this._statusPanel._lastDoctrineTone === null) ||
            (this._formationPanel &&
                this._formationPanel._lastDoctrineTone === null) ||
            (this._gridPanel &&
                this._gridPanel._lastDoctrineTone === null) ||
            (this._pixiePanel &&
                this._pixiePanel._lastDoctrineTone === null) ||
            (this._itemPanel &&
                this._itemPanel._lastDoctrineTone === null);
    };

    Scene_PartyMenu.prototype._applyOpenAnimation = function(progress) {
        this._openProgress = DC.motion.clamp01(progress);
        var focusKey = this._currentFocusKey();
        var bannerTarget = (this._activeSubPanel === 'config' ||
            this._activeSubPanel === 'save') ? 1 : 0;
        // Settled fast path (C3): every input to the layout
        // below is unchanged since the last full apply. Snake
        // position is maintained by _updateSnakeCursor (focus
        // lift included), button/arrow opacity by
        // _updateArrowsAndButtons; popout changes bump
        // _popoutVersion, focus/banner/return/open progress
        // are compared by value, button lift/press offsets by
        // their applied values.
        if (this._openApplied &&
                this._appliedOpenProgress === this._openProgress &&
                this._appliedReturnFrame === this._returnFrame &&
                this._appliedBannerProgress === this._bannerProgress &&
                this._bannerProgress === bannerTarget &&
                this._appliedFocusKey === focusKey &&
                this._appliedPopoutVersion === this._popoutVersion &&
                this._buttonOffsetsSettled() &&
                !this._panelToneInvalidated()) {
            return;
        }
        this._contentRoot.opacity = 255;
        this._contentRoot.x = 0;
        this._contentRoot.y = 0;
        this._computeGroupStates();

        if (!this._openPanelDefs ||
                this._openPanelDefs[0].panel !== this._statusPanel) {
            this._openPanelDefs = [
                { key: 'status', group: 0, panel: this._statusPanel, content: this._statusContentSpr },
                { key: 'formation', group: 1, panel: this._formationPanel, content: this._formationContent },
                { key: 'grid',   group: 2, panel: this._gridPanel,   content: this._gridPreviewSpr },
                { key: 'pixie',  group: 3, panel: this._pixiePanel,  content: this._pixieContent },
                { key: 'item',   group: 3, panel: this._itemPanel,   content: this._itemPreviewSpr }
            ];
        }
        var panelDefs = this._openPanelDefs;
        for (var i = 0; i < panelDefs.length; i++) {
            var def = panelDefs[i];
            if (!def.panel || !def.content) continue;
            var popOffset = this._popoutOffsetY[def.key] || 0;
            var popOpacity = this._popoutOpacity[def.key] != null ? this._popoutOpacity[def.key] : 255;
            var lift = (!this._activeSubPanel && focusKey === def.key) ? HOVER_LIFT_Y : 0;
            var opacity = Math.min(popOpacity,
                this._groupOpenOpacity[def.group],
                this._groupReturnOpacity[def.group]);
            var visible = !this._popoutHidden[def.key] &&
                this._groupOpenOpacity[def.group] > 0;
            var groupOffsetY = popOffset +
                this._groupOpenOffset[def.group] +
                this._groupReturnOffset[def.group] - lift;
            def.panel.x = def.panel._anchorX;
            def.panel.y = def.panel._anchorY + groupOffsetY;
            def.panel.opacity = opacity;
            def.panel.visible = visible;
            def.content.x = def.content._anchorX;
            def.content.y = def.content._anchorY + groupOffsetY;
            def.content.opacity = opacity;
            def.content.visible = visible;
            var tone = lift ? HOVER_TONE : 0;
            if (def.key === 'formation' &&
                    this._formationHoverTone !== tone) {
                // Apply row tone the frame it changes (audit 7.1):
                // focus changes refresh rows before this runs, so
                // rows previously kept the prior tone until an
                // unrelated refresh. setTone composes with the
                // grayscale/tint owner stack and restores exact.
                this._formationHoverTone = tone;
                // Label color carries the hover state itself
                // (white -> palette yellow); redraw only on this
                // change, never per refresh (S24). No tone stack
                // on the label: it would wash the yellow out.
                this._drawFormationLabel(tone !== 0);
                for (var fid in this._formationRowsById) {
                    this._applyFormationRowTone(
                        this._formationRowsById[fid]);
                }
            }
            if (def.panel._lastDoctrineTone !== tone) {
                def.panel._lastDoctrineTone = tone;
                DC.state.setTone(def.key === 'status' ?
                    this._statusInfoSpr : def.content, tone);
                if (def.key === 'item') {
                    this._setItemPreviewCoinTone(tone);
                }
                var toneParts = def.panel._allParts || def.panel._parts;
                if (toneParts) {
                    for (var pp = 0; pp < toneParts.length; pp++) {
                        DC.state.setTone(toneParts[pp], tone);
                    }
                }
            }
        }

        this._syncItemPreviewCoinLayer();

        if (this._buttons) {
            if (!this._appliedBtnOffsets) {
                this._appliedBtnOffsets = [];
            }
            for (var b = 0; b < this._buttons.length; b++) {
                var btn = this._buttons[b];
                var btnPop = this._popoutOffsetY[btn._keyName] || 0;
                var btnOffset = buttonOffsetY(btn);
                this._appliedBtnOffsets[b] = btnOffset;
                btn.y = btn._anchorY + btnPop + btnOffset +
                    this._groupOpenOffset[4] +
                    this._groupReturnOffset[4];
                btn.opacity = Math.min(btn.opacity,
                    this._groupOpenOpacity[4],
                    this._groupReturnOpacity[4]);
                if (this._groupOpenOpacity[4] <= 0) btn.visible = false;
                else if (!this._popoutHidden[btn._keyName]) btn.visible = true;
            }
        }

        var arrows = this._openArrows;
        if (!arrows || arrows[0] !== this._leftArrow) {
            arrows = this._openArrows =
                [this._leftArrow, this._rightArrow];
        }
        for (var a = 0; a < arrows.length; a++) {
            if (!arrows[a]) continue;
            arrows[a].y += this._groupOpenOffset[5] +
                this._groupReturnOffset[5];
            arrows[a].opacity = Math.min(arrows[a].opacity,
                this._groupOpenOpacity[5],
                this._groupReturnOpacity[5]);
            arrows[a].visible = this._groupOpenOpacity[5] > 0;
        }

        // Snake travels with its focus group (S18) and focus lift.
        if (this._snakeSprite && this._snakeSprite.visible) {
            var snakeGroup = 5;
            if (focusKey === 'status') snakeGroup = 0;
            else if (focusKey === 'formation') snakeGroup = 1;
            else if (focusKey === 'grid') snakeGroup = 2;
            else if (focusKey === 'pixie' || focusKey === 'item') snakeGroup = 3;
            else if (focusKey.indexOf('btn_') === 0) snakeGroup = 4;
            this._snakeSprite.y = this._snakeSprite._targetY -
                (this._snakeSprite._contourPad || 0) +
                (this._popoutOffsetY[focusKey] || 0) +
                this._groupOpenOffset[snakeGroup] +
                this._groupReturnOffset[snakeGroup] -
                HOVER_LIFT_Y;
            this._snakeSprite.x = this._snakeSprite._targetX -
                (this._snakeSprite._contourPad || 0);
            this._snakeSprite.opacity = Math.min(
                this._groupOpenOpacity[snakeGroup],
                this._groupReturnOpacity[snakeGroup]);
        }

        // S18 banner travel/fade instead of instant visibility. Real
        // sub-views own their full-screen presentation and must not show
        // the stale phase banner; only Config/Save stubs use it.
        if (this._bannerProgress < bannerTarget) {
            this._bannerProgress = Math.min(bannerTarget, this._bannerProgress + 1 / TIME_STANDARD_FRAMES);
        } else if (this._bannerProgress > bannerTarget) {
            this._bannerProgress = Math.max(bannerTarget, this._bannerProgress - 1 / TIME_STANDARD_FRAMES);
        }
        if (this._subPanelBanner) {
            var bannerEased = DC.motion.easeOutCubic(this._bannerProgress);
            this._subPanelBanner.visible = this._bannerProgress > 0;
            this._subPanelBanner.opacity = Math.round(255 * bannerEased);
            this._subPanelBanner.y = 4 - Math.round((1 - bannerEased) * 8);
        }
        this._openApplied = true;
        this._appliedOpenProgress = this._openProgress;
        this._appliedReturnFrame = this._returnFrame;
        this._appliedBannerProgress = this._bannerProgress;
        this._appliedFocusKey = focusKey;
        this._appliedPopoutVersion = this._popoutVersion;
    };

    // ================================================================
    // Window Pop-Out / Pop-In & Contextual Dimming
    // ================================================================
    Scene_PartyMenu.prototype._isTargetPoppedOut = function(key) {
        if (!this._activeSubPanel ||
                this._activeSubPanel === 'formation') return false;
        return key === this._popoutKeyForPanel(this._activeSubPanel);
    };

    Scene_PartyMenu.prototype._popoutKeyForPanel = function(panel) {
        if (panel === 'skills') return 'btn_skills';
        if (panel === 'config') return 'btn_config';
        if (panel === 'save') return 'btn_save';
        return panel; // status / grid / pixie / item share the key
    };

    Scene_PartyMenu.prototype._updateWindowPopoutsAndDimming = function() {
        var keys = POPOUT_KEYS;

        // Subview wrappers own update while their page is visible.
        // The old code let
        // the target travel SCREEN_H+36px down over 12 frames it
        // never got: progress froze at 1/12 behind the subview,
        // and on return the block rendered one frame about 132px
        // below home at partial opacity, then snapped home (the
        // pixie/skills flicker). Detect the close here instead:
        // snap the returning target home at once and let only
        // the anchored group return fade play.
        // Snapping _openProgress home prevents a half-finished
        // entrance from replaying behind the return. The
        // _activeSubPanel watcher in initialize normally performs
        // this transition at assignment time; this poll remains
        // as a fallback if the property was ever replaced.
        var activePanel = this._activeSubPanel || null;
        if (activePanel !== this._popoutPanel) {
            var closedPanel = this._popoutPanel;
            this._popoutPanel = activePanel;
            this._popoutDirty = true;
            if (closedPanel) {
                var returnKey = this._popoutKeyForPanel(closedPanel);
                if (this._popoutProgress[returnKey] != null) {
                    this._popoutProgress[returnKey] = 0;
                }
                if (!activePanel) {
                    this._returnFrame = 0;
                    this._openProgress = 1;
                }
            }
        }
        // Settled popout state (C3): offset/opacity/hidden maps
        // and panel transforms cannot change until the watcher
        // or the poll above marks the state dirty. The version
        // bump on dirty frames forces _applyOpenAnimation to
        // re-apply group layout with the new maps.
        if (!this._popoutDirty) return;
        this._popoutVersion++;
        var poppedKey = (activePanel &&
                activePanel !== 'formation') ?
            this._popoutKeyForPanel(activePanel) : null;
        var allSettled = true;

        for (var i = 0; i < keys.length; i++) {
            var k = keys[i];
            var target = k === poppedKey ? 1 : 0;
            var cur = this._popoutProgress[k] || 0;
            if (cur !== target) {
                if (target > cur) {
                    cur = Math.min(1, cur + POPOUT_SPEED);
                } else {
                    cur = Math.max(0, cur - POPOUT_SPEED);
                }
                this._popoutProgress[k] = cur;
                if (cur !== target) allSettled = false;
            }
            // Away-ness a = cur^3: opening eases in (slow start,
            // S1 exit) over POPOUT_OFFSET_Y. Closing resets cur
            // to zero in the watcher/poll above, so the return
            // has no downward drift; the subview page covers
            // the rest of the exchange.
            var easedPop = DC.motion.easeInCubic(cur);
            // Item window fades in place; downward travel read as a bug
            // because it crossed the button row while disappearing.
            var outOffsetY = (k === 'item') ? 0 :
                Math.round(easedPop * POPOUT_OFFSET_Y);
            var finalOp = Math.round(255 * (1 - easedPop));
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
            } else if (k === 'pixie') {
                this._pixiePanel.x = this._pixiePanel._anchorX;
                this._pixiePanel.y = this._pixiePanel._anchorY + outOffsetY;
                this._pixiePanel.opacity = finalOp;
                this._pixiePanel.visible = !isHidden;
                this._pixieContent.x = this._pixieContent._anchorX;
                this._pixieContent.y = this._pixieContent._anchorY + outOffsetY;
                this._pixieContent.opacity = finalOp;
                this._pixieContent.visible = !isHidden;
            } else if (k === 'item') {
                this._itemPanel.x = this._itemPanel._anchorX;
                this._itemPanel.y = this._itemPanel._anchorY + outOffsetY;
                this._itemPanel.opacity = finalOp;
                this._itemPanel.visible = !isHidden;

                this._itemPreviewSpr.x = this._itemPreviewSpr._anchorX;
                this._itemPreviewSpr.y = this._itemPreviewSpr._anchorY + outOffsetY;
                this._itemPreviewSpr.opacity = finalOp;
                this._itemPreviewSpr.visible = !isHidden;
                this._syncItemPreviewCoinLayer();
            } else {
                var btn = this._findButtonByKey(k);
                if (btn) {
                    btn.y = btn._anchorY + outOffsetY + buttonOffsetY(btn);
                    btn.visible = !isHidden;
                    if (isHidden) {
                        btn.opacity = 0;
                    } else if (finalOp < btn.opacity) {
                        btn.opacity = finalOp;
                    }
                }
            }
        }
        if (allSettled) this._popoutDirty = false;
    };

    Scene_PartyMenu.prototype._findButtonByKey = function(key) {
        if (this._buttonsByKey) {
            return this._buttonsByKey[key] || null;
        }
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
                if (isInvalid) {
                    btn._wiggleFrames = WIGGLE_DURATION;
                } else {
                    btn._consumerPressFrames = TIME_FAST_FRAMES;
                    btn._wiggleFrames = 0;
                    // Core press owns the confirm cue for mode buttons;
                    // Exit keeps its cancel cue instead (no press SE).
                    if (key !== 'btn_exit') btn.press();
                }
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
            this._pendingLeftFromConfig = false;
            if (changed && !silent && key.indexOf('btn_') !== 0) {
                DC.audio.hover();
            }
            this._refreshAll();
        }
    };

    Scene_PartyMenu.prototype.cyclePartyTab = function(delta) {
        if (this._formationDrag || this._formationCarry != null) return;
        var list = this._partyMembers();
        if (list.length <= 1) return;
        this._tabIndex = (this._tabIndex + delta + list.length) % list.length;
        DC.audio.hover();
        this._refreshAll();
    };

    Scene_PartyMenu.prototype._handleWheelScroll = function(dir) {
        if (this._activeSubPanel) return;
        if (this._formationDrag || this._formationCarry != null) return;
        var list = this._partyMembers();
        if (list.length > 1) {
            this._tabIndex = (this._tabIndex + dir + list.length) % list.length;
            DC.audio.hover();
            this._refreshAll();
        }
    };

    Scene_PartyMenu.prototype._refreshAll = function() {
        // One currentActor() resolution shared by status/grid
        // (battleMembers() allocates three arrays per call).
        // Sub-refreshes are dirty-checked, so a focus-change
        // _refreshAll is now signature scans, not redraws.
        var actor = this.currentActor();
        this._refreshStatusWindow(actor);
        this._refreshFormation();
        this._refreshGridPreview(actor);
        if (this._pixieBlock) this._pixieBlock.syncFromCore(false);
        this._refreshItemPreview();
        this._refreshSubPanelBanner();
    };

    // ================================================================
    // Formation block: segmented actor column, drag reorder.
    // Slot order top->bottom = I, II, III (I most targetable; enemy
    // formation targeting weights slot #1 highest). Commits through
    // $gameParty.setFormation (BattleEngine slot API), preserving
    // party order and current tab identity.
    // ================================================================
    Scene_PartyMenu.prototype._formationMembers = function() {
        if ($gameParty && $gameParty.formationMembers) {
            var raw = $gameParty.formationMembers();
            var result = [];
            for (var i = 0; i < raw.length; i++) {
                if (raw[i]) result.push(raw[i]);
            }
            return result;
        }
        return this._partyMembers();
    };

    // Join order is $gameParty.allMembers() order (the _actors
    // array), deliberately independent of formation slots.
    Scene_PartyMenu.prototype._joinOrderMembers = function() {
        var list;
        if ($gameParty && $gameParty.allMembers) {
            list = $gameParty.allMembers();
        } else {
            list = this._partyMembers();
        }
        var result = [];
        for (var i = 0; i < list.length && result.length < 3; i++) {
            if (list[i]) result.push(list[i]);
        }
        return result;
    };

    Scene_PartyMenu.prototype._portraitBaseName = function(actor) {
        return portraitInfo(actor).base;
    };

    // Mini portrait only: $portrait:<name> -> img/faces/<name>_mini.png;
    // no tag -> img/faces/actor<id>_mini.png. Missing mini returns a
    // zero-width bitmap and _applyFormationPortrait hides the sprite;
    // the frame still renders. No full-portrait/actor1 fallback.
    Scene_PartyMenu.prototype._resolveFormationPortrait = function(actor) {
        if (!actor) return null;
        return DC.skin.load(FACE_DIR, portraitInfo(actor).mini);
    };

    Scene_PartyMenu.prototype._createFormationContent = function(left) {
        this._formationContent = new Sprite();
        this._formationContent._anchorX = left;
        this._formationContent._anchorY = TOP_Y;
        this._formationContent.x = left;
        this._formationContent.y = TOP_Y;
        this._contentRoot.addChild(this._formationContent);

        this._formationLabelBmp = new Bitmap(FORMATION_W, FORMATION_BANNER_H);
        this._formationLabelSpr = new Sprite(this._formationLabelBmp);
        this._formationContent.addChild(this._formationLabelSpr);
        this._drawFormationLabel(false);

        // Authored I/II/III cells, native 24x24 (S23), shared with
        // the battle queue diamonds. Nearest sampling is the
        // CalicoPixelGrid default for UI sprites.
        this._formationNumeralsBmp = DC.skin.load(
            'img/battleui/', 'numerals');

        // Neon highlight follows the hovered/carried frame+portrait.
        this._formationNeon = DC.highlight.create({
            color: 'yellow', thickness: 3.5
        });
        this._formationContent.addChild(this._formationNeon);
    };

    // White on the teal banner plate, palette yellow while the
    // block holds hover/focus; dark outline keeps both legible
    // on teal. Called only when the hover state changes (S24).
    Scene_PartyMenu.prototype._drawFormationLabel = function(hovered) {
        if (!this._formationLabelBmp) return;
        if (this._formationLabelHover === hovered &&
                this._formationLabelDrawn) return;
        this._formationLabelHover = hovered;
        this._formationLabelDrawn = true;
        var lb = this._formationLabelBmp;
        lb.clear();
        lb.fontSize = LABEL_FONT_SIZE;
        lb.textColor = hovered ? '#ffcd75' : '#f4f4f4';
        lb.outlineColor = 'rgba(38,43,68,0.92)';
        lb.outlineWidth = 3;
        lb.drawText('Formation', 0, FORMATION_LABEL_Y,
            FORMATION_W, LABEL_H, 'center');
        lb._setDirty();
    };

    Scene_PartyMenu.prototype._formationRowPitch = function(count) {
        return FORMATION_SEGMENT_H;
    };

    Scene_PartyMenu.prototype._formationRowH = function(count) {
        return FORMATION_SEGMENT_H;
    };

    Scene_PartyMenu.prototype._formationHeight = function(count) {
        return FORMATION_SEGMENT_Y +
            Math.min(FORMATION_MAX, Math.max(0, count)) *
            FORMATION_SEGMENT_H + FORMATION_BOTTOM_H;
    };

    // Slot position (content-local): no depth stagger; each row is
    // one authored segment directly under the banner.
    Scene_PartyMenu.prototype._formationSlotPos = function(slot, count) {
        return {
            x: 0,
            y: FORMATION_SEGMENT_Y + slot * FORMATION_SEGMENT_H
        };
    };

    Scene_PartyMenu.prototype._makeFormationRow = function(actor) {
        var row = new Sprite();
        row._actorId = actor.actorId();
        // empty_icon_frame_mini (48x48, img/shared/) behind portrait.
        row._frameSpr = new Sprite(loadUiBitmap('empty_icon_frame_mini'));
        row.addChild(row._frameSpr);
        row._portraitSpr = new Sprite();
        row.addChild(row._portraitSpr);
        row._numeralSpr = new Sprite(this._formationNumeralsBmp);
        row.addChild(row._numeralSpr);
        row._targetX = 0;
        row._targetY = 0;
        row._slot = -1;
        row._anim = null;
        return row;
    };

    Scene_PartyMenu.prototype._refreshFormation = function() {
        if (!this._formationContent) return;
        var members = this._formationMembers();
        if (members.length > FORMATION_MAX) {
            members.length = FORMATION_MAX;
        }
        if (!this._formationDrag && this._formationCarry == null) {
            var orderSame = this._formationOrder.length ===
                members.length;
            if (orderSame) {
                for (var oi = 0; oi < members.length; oi++) {
                    if (this._formationOrder[oi] !==
                            members[oi].actorId()) {
                        orderSame = false;
                        break;
                    }
                }
            }
            if (!orderSame) {
                this._formationOrder = [];
                for (var oj = 0; oj < members.length; oj++) {
                    this._formationOrder.push(members[oj].actorId());
                }
            }
            this._formationPreview = null;
        }
        var order = this._formationPreview || this._formationOrder;
        var count = Math.min(FORMATION_MAX, order.length);
        this._formationCursor = Math.max(0, Math.min(
            this._formationCursor, Math.max(0, count - 1)));

        // Dynamic body: one segment per member, bottom cap follows
        // the final segment; bounds drive snake/hit-testing.
        if (this._formationSegmentSprs) {
            for (var si = 0; si < this._formationSegmentSprs.length; si++) {
                var segVisible = si < count;
                if (this._formationSegmentSprs[si].visible !==
                        segVisible) {
                    this._formationSegmentSprs[si].visible = segVisible;
                }
            }
            this._formationBottomSpr.y = FORMATION_SEGMENT_Y +
                count * FORMATION_SEGMENT_H;
        }
        if (this._panelBounds && this._panelBounds.formation) {
            this._panelBounds.formation.h =
                this._formationHeight(count);
        }

        // Label is drawn by _drawFormationLabel on hover change
        // only; refresh must not redraw it (S24).
        //
        // Dirty exit (C2/C4): identical order with all rows
        // present cannot change any row visual. Portrait load
        // completion is polled in _updateFormationRows, dead
        // state is per-frame there, hover tone is applied by
        // _applyOpenAnimation. Only actor refs are refreshed
        // so dead-state reads stay on live objects. This makes
        // focus-change _refreshAll skip row rebuild, portrait
        // resolve, and neon display-list churn.
        var applied = this._formationAppliedOrder;
        if (applied && applied.length === count) {
            var unchanged = true;
            for (var ci = 0; ci < count; ci++) {
                var checkRow = this._formationRowsById[order[ci]];
                if (applied[ci] !== order[ci] || !checkRow) {
                    unchanged = false;
                    break;
                }
                for (var cmi = 0; cmi < members.length; cmi++) {
                    if (members[cmi].actorId() === order[ci] &&
                            checkRow._portraitFile !==
                                portraitInfo(members[cmi]).mini) {
                        unchanged = false;
                        break;
                    }
                }
                if (!unchanged) break;
            }
            if (unchanged) {
                for (var ri = 0; ri < count; ri++) {
                    var refRow = this._formationRowsById[order[ri]];
                    for (var mi = 0; mi < members.length; mi++) {
                        if (members[mi].actorId() === order[ri]) {
                            refRow._actorRef = members[mi];
                            break;
                        }
                    }
                }
                return;
            }
        }

        var byId = {};
        var i, actor;
        for (i = 0; i < members.length; i++) {
            byId[members[i].actorId()] = members[i];
        }
        for (var id in this._formationRowsById) {
            if (!byId[id]) {
                this._formationContent.removeChild(
                    this._formationRowsById[id]);
                delete this._formationRowsById[id];
            }
        }
        this._formationRows = [];
        for (i = 0; i < count; i++) {
            actor = byId[order[i]];
            if (!actor) continue;
            var row = this._formationRowsById[order[i]];
            if (!row) {
                row = this._makeFormationRow(actor);
                this._formationRowsById[order[i]] = row;
                this._formationContent.addChild(row);
                row.x = 0;
                row.y = FORMATION_SEGMENT_Y +
                    i * FORMATION_SEGMENT_H;
            }
            row._actorRef = actor;
            this._formationRows.push(row);
            var prevSlot = row._slot;
            row._slot = i;
            var posY = FORMATION_SEGMENT_Y +
                i * FORMATION_SEGMENT_H;
            if ((0 !== row._targetX || posY !== row._targetY) &&
                    prevSlot >= 0 &&
                    !(this._formationDrag &&
                      this._formationDrag.actorId === row._actorId)) {
                this._startFormationFall(row,
                    { x: 0, y: posY }, i);
            }
            row._targetX = 0;
            row._targetY = posY;
            row._portraitFile = portraitInfo(actor).mini;
            row._portraitBmp = this._resolveFormationPortrait(actor);
            row._portraitSize = FORMATION_FRAME_SIZE;
            this._applyFormationPortrait(row);
            row._frameSpr.x = FORMATION_FRAME_X;
            row._frameSpr.y = FORMATION_FRAME_Y;
            row._frameSpr.scale.x = 1;
            row._frameSpr.scale.y = 1;
            row._frameSpr.opacity = 255;
            row._portraitSpr.opacity = 255;
            row._portraitSpr.x = FORMATION_FRAME_X;
            row._portraitSpr.y = FORMATION_FRAME_Y;
            row._numeralSpr.bitmap = this._formationNumeralsBmp;
            row._numeralSpr.setFrame(i * FORMATION_NUMERAL_SIZE, 0,
                FORMATION_NUMERAL_SIZE, FORMATION_NUMERAL_SIZE);
            row._numeralSpr.x = FORMATION_NUMERAL_X;
            row._numeralSpr.y = FORMATION_NUMERAL_Y;
            row._numeralSpr.scale.x = 1;
            row._numeralSpr.scale.y = 1;
            row._numeralSpr.opacity = 255;
            row.opacity = 255;
            this._applyFormationRowTone(row);
        }
        this._formationAppliedOrder = order.slice(0, count);
        if (this._formationNeon) {
            this._formationContent.removeChild(this._formationNeon);
            this._formationContent.addChild(this._formationNeon);
        }
    };

    Scene_PartyMenu.prototype._applyFormationPortrait = function(row) {
        var bmp = row._portraitBmp;
        if (!bmp || !bmp.isReady() || bmp.width <= 0) {
            if (row._portraitSpr.visible) {
                row._portraitSpr.visible = false;
            }
            return;
        }
        if (row._portraitAppliedBmp === bmp &&
                row._portraitSpr.visible) return;
        row._portraitAppliedBmp = bmp;
        var size = row._portraitSize || 48;
        var scale = Math.min(size / bmp.width, size / bmp.height);
        row._portraitSpr.bitmap = bmp;
        row._portraitSpr.setFrame(0, 0, bmp.width, bmp.height);
        row._portraitSpr.scale.x = scale;
        row._portraitSpr.scale.y = scale;
        row._portraitSpr.visible = true;
    };

    // Fall into place: icon drops from slightly above its slot and
    // settles with a small overshoot (S1 ease-out family, S3
    // follow-through), staggered by slot (S2). Restarting from the
    // current position keeps it interruptible (S5). The 10px lift
    // is anchored to the slot target, never subtracted from the
    // current position on every restart: rapid preview oscillation
    // across a slot boundary previously lifted displaced rows
    // 10px per swap until they climbed out of the panel (audit
    // 5.2). Rows already above their slot fall from where they
    // are; rows below slide up without an extra lift.
    Scene_PartyMenu.prototype._startFormationFall = function(row, pos, slot) {
        var fromY = row.y > pos.y ? row.y :
            Math.min(row.y, pos.y - 10);
        row._anim = {
            fromX: row.x, fromY: fromY,
            toX: pos.x, toY: pos.y,
            t: 0, dur: TIME_STANDARD_FRAMES,
            delay: slot * STAGGER_FRAMES
        };
        row.y = fromY;
    };

    // Hover brightness covers rows as well as skin (audit 4.8):
    // tone is written per row child, since setTone on the content
    // container does not propagate.
    Scene_PartyMenu.prototype._applyFormationRowTone = function(row) {
        var tone = this._formationHoverTone || 0;
        if (row._lastRowTone === tone) return;
        row._lastRowTone = tone;
        var parts = [row._frameSpr, row._portraitSpr,
            row._numeralSpr];
        for (var i = 0; i < parts.length; i++) {
            if (parts[i]) DC.state.setTone(parts[i], tone);
        }
    };

    Scene_PartyMenu.prototype._updateFormationRows = function() {
        if (!this._formationContent) return;
        var rows = this._formationRows;
        if (!rows) {
            rows = this._formationRows = [];
            for (var id in this._formationRowsById) {
                rows.push(this._formationRowsById[id]);
            }
        }
        for (var ri = 0; ri < rows.length; ri++) {
            var row = rows[ri];
            if (row._portraitBmp && !row._portraitSpr.visible) {
                this._applyFormationPortrait(row);
            }
            // Dead actor: formation portrait full grayscale, matching
            // the status portrait. Dirty-checked; revive/death while
            // the menu is open reflects on the next frame (S24).
            var fActor = row._actorRef ||
                (window.$gameActors ?
                    $gameActors.actor(row._actorId) : null);
            var fDead = !!(fActor &&
                ((fActor.isDead && fActor.isDead()) ||
                    fActor.hp <= 0));
            if (row._portraitDead !== fDead) {
                row._portraitDead = fDead;
                DC.state.setDesaturation(row._portraitSpr,
                    fDead ? 1 : 0);
            }
            var dragging = this._formationDrag &&
                this._formationDrag.actorId === row._actorId;
            if (dragging) { row._anim = null; continue; } // pointer owns position (S16)
            if (row._anim) {
                var anim = row._anim;
                if (anim.delay > 0) {
                    anim.delay--;
                } else {
                    anim.t++;
                    var t = Math.min(1, anim.t / anim.dur);
                    var e = DC.motion.easeOutBack(t);
                    row.x = anim.fromX + (anim.toX - anim.fromX) * e;
                    row.y = anim.fromY + (anim.toY - anim.fromY) * e;
                    if (t >= 1) {
                        row.x = anim.toX;
                        row.y = anim.toY;
                        row._anim = null;
                    }
                }
            } else if (row.x !== row._targetX ||
                    row.y !== row._targetY) {
                // Ease-out slide to slot (S1/S3 settle).
                row.x += (row._targetX - row.x) * 0.35;
                row.y += (row._targetY - row.y) * 0.35;
                if (Math.abs(row._targetX - row.x) < 0.5) row.x = row._targetX;
                if (Math.abs(row._targetY - row.y) < 0.5) row.y = row._targetY;
            }
            var targetScale = (this._formationCarry === row._actorId) ?
                1.05 : 1;
            if (row.scale.x !== targetScale) {
                row.scale.x += (targetScale - row.scale.x) * 0.35;
                if (Math.abs(targetScale - row.scale.x) < 0.001) {
                    row.scale.x = targetScale;
                }
                row.scale.y = row.scale.x;
            }
        }
        this._updateFormationNeon();
    };

    // Neon around hovered / carried / dragged / keyboard-cursor
    // frame+portrait. Geometry rendered once at origin; per-frame
    // work is position only (S24).
    Scene_PartyMenu.prototype._updateFormationNeon = function() {
        var neon = this._formationNeon;
        if (!neon) return;
        if (this._activeSubPanel) {
            if (neon.visible) neon.hide();
            return;
        }
        var row = null;
        var focusId = this._formationDrag ?
            this._formationDrag.actorId : this._formationCarry;
        if (focusId != null) {
            row = this._formationRowsById[focusId];
        } else {
            var pos = this._getCursorXY();
            var idx = this._formationRowAt(pos.x, pos.y);
            var order = this._formationPreview || this._formationOrder;
            if (idx >= 0) row = this._formationRowsById[order[idx]];
            else if (this._currentFocusKey() === 'formation') {
                row = this._formationRowsById[
                    order[this._formationCursor]];
            }
        }
        if (!row) {
            if (neon.visible) neon.hide();
            return;
        }
        // Geometry is constant; showTargets signature-hit was
        // still allocating the entries array/object per frame.
        if (!neon.visible) {
            neon.showTargets([{
                x: 0, y: 0,
                w: FORMATION_FRAME_SIZE, h: FORMATION_FRAME_SIZE
            }], 'formation-frame');
        }
        var scale = row.scale.x || 1;
        if (neon.scale.x !== scale) {
            neon.scale.x = scale;
            neon.scale.y = scale;
        }
        var neonX = row.x + FORMATION_FRAME_X * scale - 5 * scale;
        var neonY = row.y + FORMATION_FRAME_Y * scale - 5 * scale;
        if (neon.x !== neonX) neon.x = neonX;
        if (neon.y !== neonY) neon.y = neonY;
    };

    Scene_PartyMenu.prototype._formationRowAt = function(px, py) {
        var b = this._panelBounds.formation;
        if (!b) return -1;
        if (px < b.x || px > b.x + b.w ||
                py < b.y || py > b.y + b.h) return -1;
        var order = this._formationPreview || this._formationOrder;
        for (var i = 0; i < order.length; i++) {
            var row = this._formationRowsById[order[i]];
            if (!row) continue;
            var rx = b.x + row.x;
            var ry = b.y + row.y;
            if (px >= rx + FORMATION_FRAME_X &&
                    px <= rx + FORMATION_FRAME_X + FORMATION_FRAME_SIZE &&
                    py >= ry + FORMATION_FRAME_Y &&
                    py <= ry + FORMATION_FRAME_Y + FORMATION_FRAME_SIZE) {
                return i;
            }
        }
        return -1;
    };

    Scene_PartyMenu.prototype._beginFormationDrag = function(mx, my) {
        var idx = this._formationRowAt(mx, my);
        if (idx < 0) return false;
        var order = this._formationOrder.slice();
        var actorId = order[idx];
        var row = this._formationRowsById[actorId];
        var b = this._panelBounds.formation;
        this._setFocusKey('formation', true);
        this._formationCursor = idx;
        this._formationPreview = order;
        this._formationDrag = {
            actorId: actorId,
            startX: mx, startY: my, moved: false,
            grabDX: mx - (b.x + row.x),
            grabDY: my - (b.y + row.y)
        };
        row.scale.x = 1.05;
        row.scale.y = 1.05;
        this._formationContent.removeChild(row);
        this._formationContent.addChild(row); // lift above siblings
        if (this._formationNeon) this._formationContent.addChild(this._formationNeon);
        DC.audio.press();
        this._refreshFormation();
        return true;
    };

    Scene_PartyMenu.prototype._updateFormationDrag = function(mx, my) {
        var drag = this._formationDrag;
        if (!drag) return;
        var b = this._panelBounds.formation;
        var row = this._formationRowsById[drag.actorId];
        if (Math.abs(mx - drag.startX) + Math.abs(my - drag.startY) > 6) {
            drag.moved = true;
        }
        if (row) {
            row.x = mx - drag.grabDX - b.x;
            row.y = my - drag.grabDY - b.y;
        }
        // Insertion slot from pointer Y over the column.
        var count = this._formationPreview.length;
        var pitch = this._formationRowPitch(count);
        var relY = my - b.y - FORMATION_SEGMENT_Y;
        var slot = Math.max(0, Math.min(count - 1,
            Math.floor(relY / pitch)));
        var cur = this._formationPreview.indexOf(drag.actorId);
        if (slot !== cur) {
            this._formationPreview.splice(cur, 1);
            this._formationPreview.splice(slot, 0, drag.actorId);
            this._formationCursor = slot;
            DC.audio.hover();
            this._refreshFormation();
            // Refresh must not steal the dragged row position.
            if (row) {
                row.x = mx - drag.grabDX - b.x;
                row.y = my - drag.grabDY - b.y;
            }
        }
        if (TouchInput.isReleased() || !TouchInput.isPressed()) {
            var inside = mx >= b.x - 24 && mx <= b.x + b.w + 24 &&
                my >= b.y - 24 && my <= b.y + b.h + 24;
            if (!drag.moved) {
                // Plain click: no tab swap, no reorder.
                this._formationDrag = null;
                this._formationPreview = null;
                if (row) {
                    row.scale.x = 1;
                    row.scale.y = 1;
                }
                this._refreshFormation();
            } else if (inside) {
                this._commitFormationReorder();
            } else {
                this._cancelFormationReorder();
            }
        }
    };

    Scene_PartyMenu.prototype._toggleFormationCarry = function() {
        if (this._formationCarry == null) {
            var order = this._formationOrder.slice();
            if (!order.length) return;
            this._formationPreview = order;
            this._formationCarry = order[this._formationCursor];
            DC.audio.press();
            this._refreshFormation();
        } else {
            this._commitFormationReorder();
        }
    };

    Scene_PartyMenu.prototype._moveFormationCarry = function(delta) {
        var preview = this._formationPreview;
        if (!preview || this._formationCarry == null) return;
        var cur = preview.indexOf(this._formationCarry);
        var next = Math.max(0, Math.min(preview.length - 1, cur + delta));
        if (next === cur) return;
        preview.splice(cur, 1);
        preview.splice(next, 0, this._formationCarry);
        this._formationCursor = next;
        DC.audio.hover();
        this._refreshFormation();
    };

    Scene_PartyMenu.prototype._commitFormationReorder = function() {
        var preview = (this._formationPreview ||
            this._formationOrder).slice();
        var members = this._partyMembers();
        var slots = members.map(function(actor) {
            return preview.indexOf(actor.actorId()) + 1;
        });
        var ok = false;
        if ($gameParty && $gameParty.setFormation) {
            ok = $gameParty.setFormation(slots);
        }
        if (!ok && $gameParty && $gameParty.swapOrder) {
            // Fallback only if slot API absent: reorder party itself.
            for (var i = 0; i < preview.length; i++) {
                var cur = this._partyMembers();
                for (var j = i; j < cur.length; j++) {
                    if (cur[j].actorId() === preview[i]) {
                        if (j !== i) $gameParty.swapOrder(i, j);
                        break;
                    }
                }
            }
            ok = true;
        }
        var fallId = this._formationDrag ? this._formationDrag.actorId :
            this._formationCarry;
        this._formationDrag = null;
        this._formationCarry = null;
        this._formationPreview = null;
        if (ok) DC.audio.confirm(); else DC.audio.buzzer();
        this._refreshAll();
        this._fallFormationRow(fallId);
    };

    Scene_PartyMenu.prototype._cancelFormationReorder = function() {
        var fallId = this._formationDrag ? this._formationDrag.actorId :
            this._formationCarry;
        this._formationDrag = null;
        this._formationCarry = null;
        this._formationPreview = null;
        for (var id in this._formationRowsById) {
            var row = this._formationRowsById[id];
            row.scale.x = 1;
            row.scale.y = 1;
        }
        DC.audio.cancel();
        this._refreshAll();
        this._fallFormationRow(fallId);
    };

    Scene_PartyMenu.prototype._fallFormationRow = function(actorId) {
        if (actorId == null) return;
        var row = this._formationRowsById[actorId];
        if (!row) return;
        this._startFormationFall(row,
            { x: row._targetX, y: row._targetY }, Math.max(0, row._slot));
    };

    // Element for the selected portrait rim light: actor note
    // first, then class note; $element:<name> or shorthand
    // $fire/$water/$earth. No tag = gold fallback. Cached in
    // portraitInfo (regex ran per slot per refresh before).
    Scene_PartyMenu.prototype._statusElementColor =
            function(actor) {
        return portraitInfo(actor).color;
    };

    // Rim bitmap: portrait alpha silhouette dilated by ring
    // offsets, filled with the element color, interior punched
    // out so only the edge halo remains. Built once per source
    // redraw (S24), never per frame.
    Scene_PartyMenu.prototype._drawStatusRim = function(slot) {
        var rimBmp = slot._rimSpr.bitmap;
        var src = slot.bitmap;
        rimBmp.clear();
        var ctx = rimBmp._context;
        ctx.save();
        for (var r = 0; r < RIM_OFFSETS.length; r++) {
            ctx.drawImage(src._canvas,
                STATUS_RIM_PAD + RIM_OFFSETS[r][0],
                STATUS_RIM_PAD + RIM_OFFSETS[r][1]);
        }
        ctx.globalCompositeOperation = 'source-in';
        ctx.fillStyle = slot._rimColor;
        ctx.fillRect(0, 0, rimBmp.width, rimBmp.height);
        ctx.globalCompositeOperation = 'destination-out';
        ctx.drawImage(src._canvas,
            STATUS_RIM_PAD, STATUS_RIM_PAD);
        ctx.restore();
        rimBmp._setDirty();
    };

    Scene_PartyMenu.prototype._drawStatusPortraitSlot =
            function(slot, actor) {
        var bmp = slot.bitmap;
        if (!actor) {
            bmp.clear();
            slot.visible = false;
            slot._rimSpr.visible = false;
            slot._pulseSpr.visible = false;
            slot._sourceKey = '';
            slot._sourceActorId = null;
            slot._sourceFile = '';
            return;
        }
        var info = portraitInfo(actor);
        var file = info.full;
        var src = DC.skin.load(FACE_DIR, file);
        var ready = !!(src && src.isReady && src.isReady() &&
            src.width > 0 && src.height > 0);
        var errored = !!(src && src.isError && src.isError());
        slot._rimColor = info.color;
        var readyState = ready ? 2 : (errored ? 1 : 0);
        var srcW = ready ? src.width : 0;
        var srcH = ready ? src.height : 0;
        slot.visible = true;
        if (slot._sourceActorId === actor.actorId() &&
                slot._sourceFile === file &&
                slot._sourceRim === info.color &&
                slot._sourceReadyState === readyState &&
                slot._sourceW === srcW &&
                slot._sourceH === srcH) return;
        slot._sourceActorId = actor.actorId();
        slot._sourceFile = file;
        slot._sourceRim = info.color;
        slot._sourceReadyState = readyState;
        slot._sourceW = srcW;
        slot._sourceH = srcH;
        slot._sourceKey = file;
        bmp.clear();
        if (src && src.addLoadListener &&
                !src._statusRefreshListener) {
            src._statusRefreshListener = true;
            var self = this;
            src.addLoadListener(function() {
                self._refreshStatusWindow();
            });
        }
        if (ready) {
            // Center strip only, native scale. Source is authored
            // 248x248; smaller/larger sources crop from the same
            // center without stretching (S23).
            var cropX = Math.max(0, Math.floor(
                (src.width - STATUS_PORTRAIT_W) * 0.5));
            if (src.width === STATUS_PORTRAIT_SRC) {
                cropX = STATUS_PORTRAIT_CROP_X;
            }
            var cropW = Math.min(STATUS_PORTRAIT_W,
                src.width - cropX);
            var cropH = Math.min(STATUS_PORTRAIT_H,
                src.height - STATUS_PORTRAIT_CROP_Y);
            if (cropW > 0 && cropH > 0) {
                bmp.blt(src, cropX, STATUS_PORTRAIT_CROP_Y,
                    cropW, cropH,
                    Math.floor((STATUS_PORTRAIT_W - cropW) * 0.5),
                    0, cropW, cropH);
            }
        } else {
            // Missing/loading full portrait: neutral bust
            // silhouette, never another actor's portrait.
            var ctx = bmp._context;
            ctx.save();
            ctx.fillStyle = 'rgba(51,60,87,0.55)';
            ctx.beginPath();
            ctx.arc(92, 82, 42, 0, Math.PI * 2);
            ctx.fill();
            ctx.beginPath();
            ctx.moveTo(28, STATUS_PORTRAIT_H);
            ctx.quadraticCurveTo(92, 118, 157,
                STATUS_PORTRAIT_H);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
        }
        bmp._setDirty();
        this._drawStatusRim(slot);
        // Canvas-renderer gray tone caches a toned copy of the
        // bitmap; force it to recapture after a portrait redraw
        // (loading placeholder -> loaded portrait) or unselected
        // slots keep rendering the stale blank/placeholder copy.
        if (slot._desat > 0.001) {
            DC.state.setDesaturation(slot, 0);
            DC.state.setDesaturation(slot, slot._desat);
        }
    };

    Scene_PartyMenu.prototype._statusExpRatio = function(actor) {
        if (!actor || !actor.expForLevel) return 0;
        var level = Math.max(1, actor.level || 1);
        var cur = actor.expForLevel(level);
        var next = actor.expForLevel(level + 1);
        if (!(next > cur)) return 1;
        var exp = actor.currentExp ? actor.currentExp() :
            (actor._exp || cur);
        return Math.max(0, Math.min(1, (exp - cur) / (next - cur)));
    };

    // HP uses the authored mini-gauge pair at native 90x10:
    // gauge_mini_empty plate + hp_mini_full clipped by ratio.
    Scene_PartyMenu.prototype._drawStatusHpGauge =
            function(bmp, x, y, ratio) {
        var assets = this._statusAssets || {};
        var empty = assets.gaugeEmpty;
        ratio = Math.max(0, Math.min(1, ratio || 0));
        if (empty && empty.isReady && empty.isReady() &&
                empty.width > 0) {
            bmp.blt(empty, 0, 0, STATUS_GAUGE_W, STATUS_GAUGE_H,
                x, y, STATUS_GAUGE_W, STATUS_GAUGE_H);
        } else {
            bmp.fillRect(x, y, STATUS_GAUGE_W, STATUS_GAUGE_H,
                '#29366f');
        }
        var fillW = Math.round(STATUS_GAUGE_W * ratio);
        if (fillW <= 0) return;
        var full = assets.hpFull;
        if (full && full.isReady && full.isReady() &&
                full.width > 0) {
            bmp.blt(full, 0, 0, fillW, STATUS_GAUGE_H,
                x, y, fillW, STATUS_GAUGE_H);
        } else {
            bmp.fillRect(x + 2, y + 2,
                Math.max(0, fillW - 4), 6, '#38b764');
        }
    };

    // MP has no label or bar: authored mana_star_mini cells
    // (24x8 sheet, empty/half/full 8x8), one star per 2 MP,
    // right-aligned inside the former MP gauge column. Pitch
    // compresses only when more than 11 stars must fit 90px,
    // matching DoctrineCore.drawMini.
    Scene_PartyMenu.prototype._drawStatusManaStars =
            function(bmp, x, y, actor) {
        var slots = Math.max(0, Math.ceil((actor.mmp || 0) / 2));
        if (slots <= 0) return;
        var pitch = slots <= 11 ? 8 :
            Math.max(4, Math.floor((STATUS_GAUGE_W - 8) /
                (slots - 1)));
        var startX = x + STATUS_GAUGE_W - 8 -
            (slots - 1) * pitch;
        var sheet = (this._statusAssets || {}).manaStars;
        var ready = !!(sheet && sheet.isReady &&
            sheet.isReady() && sheet.width >= 24);
        for (var i = 0; i < slots; i++) {
            var have = actor.mp - i * 2;
            var state = have >= 2 ? 2 : (have >= 1 ? 1 : 0);
            if (ready) {
                bmp.blt(sheet, state * 8, 0, 8, 8,
                    startX + i * pitch, y, 8, 8);
            } else {
                bmp.fillRect(startX + i * pitch + 2, y + 2, 4, 4,
                    state === 2 ? '#41a6f6' :
                    (state === 1 ? '#3b5dc9' : '#29366f'));
            }
        }
    };

    Scene_PartyMenu.prototype._drawStatusInfo = function(actor, expRatio) {
        var bmp = this._statusInfoBmp;
        var assets = this._statusAssets || {};
        bmp.clear();
        // Glass strip: translucent navy fill under the authored
        // panel_border_001 nine-slice (48x48, 16px slices).
        bmp.fillRect(2, 2, STATUS_STRIP_W - 4,
            STATUS_STRIP_H - 4, 'rgba(38,43,68,0.80)');
        var border = assets.border;
        if (border && border.isReady && border.isReady() &&
                border.width > 0) {
            DC.skin.drawNineSlice(bmp, border, 0, 0,
                STATUS_STRIP_W, STATUS_STRIP_H, 16);
        } else {
            var bctx = bmp._context;
            bctx.save();
            bctx.strokeStyle = 'rgba(244,244,244,0.35)';
            bctx.lineWidth = 1;
            bctx.strokeRect(0.5, 0.5, STATUS_STRIP_W - 1,
                STATUS_STRIP_H - 1);
            bctx.restore();
        }
        if (!actor) {
            bmp.fontSize = 15;
            bmp.textColor = '#f4f4f4';
            bmp.drawText('No Party', 0, 26, STATUS_STRIP_W, 22,
                'center');
            bmp._setDirty();
            return;
        }
        var focused = this._currentFocusKey() === 'status';
        bmp.outlineColor = 'rgba(38,43,68,0.92)';
        bmp.outlineWidth = 2;
        bmp.fontSize = 20;
        bmp.textColor = focused ? '#ffcd75' : '#f4f4f4';
        bmp.drawText(actor.name(), 24, 5, 220, 24, 'left');
        bmp.fontSize = 15;
        bmp.textColor = '#ffcd75';
        bmp.drawText('LV ' + actor.level, STATUS_STRIP_W - 104,
            8, 80, 22, 'right');

        var gaugeX = Math.floor(
            (STATUS_STRIP_W - STATUS_EXP_W) * 0.5); // 88
        var hpX = gaugeX;
        var mpX = gaugeX + STATUS_GAUGE_W + STATUS_GAUGE_GAP;
        var labelY = 30;
        var gaugeY = 42;
        bmp.fontSize = 11;
        bmp.textColor = '#f4f4f4';
        bmp.drawText(Math.max(0, Math.floor(actor.hp)) + '/' +
            Math.floor(actor.mhp), hpX + 30, labelY, 60, 12,
            'right');
        bmp.drawText(Math.max(0, Math.floor(actor.mp)) + '/' +
            Math.floor(actor.mmp), mpX + 30, labelY, 60, 12,
            'right');
        // HP label sits left of its gauge, like EXP below.
        bmp.textColor = '#a7f070';
        bmp.drawText('HP', gaugeX - 36, gaugeY - 1, 32, 12,
            'right');
        this._drawStatusHpGauge(bmp, hpX, gaugeY,
            actor.mhp > 0 ? actor.hp / actor.mhp : 0);
        // No MP label/bar; mana stars occupy the MP column,
        // vertically centered on the HP gauge row.
        this._drawStatusManaStars(bmp, mpX, gaugeY + 1, actor);

        // EXP: authored 192x12 mini gauge, exactly HP + gap + MP.
        var expY = 58;
        bmp.fontSize = 11;
        bmp.textColor = '#ffcd75';
        bmp.drawText('EXP', gaugeX - 36, expY, 32, 12, 'right');
        if (expRatio == null) expRatio = this._statusExpRatio(actor);
        var expEmpty = assets.expEmpty;
        var expFull = assets.expFull;
        if (expEmpty && expEmpty.isReady && expEmpty.isReady() &&
                expEmpty.width > 0) {
            bmp.blt(expEmpty, 0, 0, STATUS_EXP_W, STATUS_EXP_H,
                gaugeX, expY, STATUS_EXP_W, STATUS_EXP_H);
            var expFillW = Math.round(STATUS_EXP_W * expRatio);
            if (expFillW > 0 && expFull && expFull.isReady &&
                    expFull.isReady() && expFull.width > 0) {
                bmp.blt(expFull, 0, 0, expFillW, STATUS_EXP_H,
                    gaugeX, expY, expFillW, STATUS_EXP_H);
            }
        } else {
            bmp.fillRect(gaugeX, expY, STATUS_EXP_W,
                STATUS_EXP_H, '#262b44');
            bmp.fillRect(gaugeX + 2, expY + 2,
                Math.round((STATUS_EXP_W - 4) * expRatio),
                STATUS_EXP_H - 4, '#94b0c2');
        }
        bmp._setDirty();
    };

    // Unselected portraits drop 6px for hierarchy but are
    // frame-cropped by the same amount, so all three end at
    // STATUS_PORTRAIT_BOTTOM exactly like the selected one,
    // including mid-transition.
    Scene_PartyMenu.prototype._syncStatusPortraitBottom =
            function(slot) {
        var h = Math.max(0, Math.min(STATUS_PORTRAIT_H,
            STATUS_PORTRAIT_BOTTOM - slot.y));
        if (slot._statusFrameH !== h) {
            slot._statusFrameH = h;
            slot.setFrame(0, 0, STATUS_PORTRAIT_W, h);
            slot._pulseSpr.setFrame(0, 0,
                STATUS_PORTRAIT_W, h);
            slot._rimSpr.setFrame(0, 0,
                STATUS_PORTRAIT_W + STATUS_RIM_PAD * 2,
                h + STATUS_RIM_PAD * 2);
        }
    };

    Scene_PartyMenu.prototype._refreshStatusWindow =
            function(activeActor) {
        if (!this._statusPortraitSlots) return;
        var members = this._joinOrderMembers();
        if (activeActor === undefined) {
            activeActor = this.currentActor();
        }
        var activeId = activeActor ? activeActor.actorId() : null;
        var positions = members.length <= 1 ? STATUS_POSITIONS_1 :
            (members.length === 2 ? STATUS_POSITIONS_2 :
                STATUS_PORTRAIT_X);
        var selectedSlot = null;
        for (var i = 0; i < this._statusPortraitSlots.length; i++) {
            var slot = this._statusPortraitSlots[i];
            var actor = members[i] || null;
            var actorId = actor ? actor.actorId() : null;
            var selected = actorId != null && actorId === activeId;
            if (selected) selectedSlot = slot;
            slot._selected = selected;
            var hpRatio = actor && actor.mhp > 0 ?
                actor.hp / actor.mhp : 1;
            slot._hpState = !actor ? 'normal' :
                ((actor.isDead && actor.isDead()) ||
                    actor.hp <= 0) ? 'dead' :
                (hpRatio <= STATUS_LOW_HP_RATIO ? 'low' :
                    'normal');
            slot.x = positions[i] != null ? positions[i] :
                STATUS_PORTRAIT_X[i];
            slot._targetDesat = slot._hpState === 'dead' ? 1 :
                Math.max(selected ? 0 :
                    STATUS_UNSELECTED_DESAT,
                    slot._hpState === 'low' ?
                        STATUS_LOW_HP_DESAT : 0);
            slot._targetOpacity = selected ? 255 :
                STATUS_UNSELECTED_OPACITY;
            slot._targetY = STATUS_PORTRAIT_Y +
                (selected ? 0 : STATUS_UNSELECTED_DROP_Y);
            if (slot._actorId !== actorId) {
                slot._actorId = actorId;
                slot._sourceKey = '';
                slot._sourceActorId = null;
                slot._desat = slot._targetDesat;
                slot.opacity = slot._targetOpacity;
                slot.y = slot._targetY;
                DC.state.setDesaturation(slot, slot._desat);
            }
            this._drawStatusPortraitSlot(slot, actor);
            this._syncStatusPortraitBottom(slot);
        }
        if (this._statusSelectedId !== activeId) {
            this._statusSelectedId = activeId;
            this._statusInfoFade = 0;
        }
        // Layer order: unselected portraits (join order), rim
        // glow, selected portrait, low-HP pulse overlays.
        // Reorder only when selection/HP-state signature changes
        // (S24), never per frame.
        var layerChanged =
            this._statusLayerActiveId !== activeId ||
            !this._statusLayerHp;
        if (!layerChanged) {
            for (var k = 0; k < this._statusPortraitSlots.length; k++) {
                if (this._statusLayerHp[k] !==
                        this._statusPortraitSlots[k]._hpState) {
                    layerChanged = true;
                    break;
                }
            }
        }
        if (layerChanged) {
            this._statusLayerActiveId = activeId;
            if (!this._statusLayerHp) this._statusLayerHp = [];
            for (var lk = 0; lk < this._statusPortraitSlots.length; lk++) {
                this._statusLayerHp[lk] =
                    this._statusPortraitSlots[lk]._hpState;
            }
            for (var j = 0; j < this._statusPortraitSlots.length; j++) {
                var layerSlot = this._statusPortraitSlots[j];
                if (layerSlot !== selectedSlot) {
                    this._statusPortraitLayer.addChild(layerSlot);
                }
            }
            if (selectedSlot) {
                this._statusPortraitLayer.addChild(
                    selectedSlot._rimSpr);
                this._statusPortraitLayer.addChild(selectedSlot);
            }
            for (var p = 0; p < this._statusPortraitSlots.length; p++) {
                this._statusPortraitLayer.addChild(
                    this._statusPortraitSlots[p]._pulseSpr);
            }
        }
        var assets = this._statusAssets || {};
        var readyMask = 0;
        var readyBit = 1;
        for (var key in assets) {
            var asset = assets[key];
            if (asset && asset.isReady &&
                    asset.isReady() && asset.width > 0) {
                readyMask |= readyBit;
            }
            readyBit <<= 1;
        }
        // Field-compare dirty check. Focus enters only as the
        // status-focused boolean _drawStatusInfo actually
        // uses; the full focus key previously redrew the info
        // strip on every focus change anywhere in the menu.
        // _statusInfoKey === '' remains the asset-load force
        // flag set by the load listeners.
        var expRatio = activeActor ?
            this._statusExpRatio(activeActor) : 0;
        var info = this._statusInfoCache;
        var infoDirty = this._statusInfoKey === '' || !info ||
            info.id !== activeId ||
            info.readyMask !== readyMask ||
            info.focused !== (this._currentFocusKey() === 'status');
        if (!infoDirty && activeActor) {
            infoDirty = info.name !== activeActor.name() ||
                info.level !== activeActor.level ||
                info.hp !== activeActor.hp ||
                info.mhp !== activeActor.mhp ||
                info.mp !== activeActor.mp ||
                info.mmp !== activeActor.mmp ||
                info.expMilli !== Math.round(expRatio * 1000);
        }
        if (infoDirty) {
            this._statusInfoKey = 'drawn';
            if (!info) info = this._statusInfoCache = {};
            info.id = activeId;
            info.readyMask = readyMask;
            info.focused = this._currentFocusKey() === 'status';
            if (activeActor) {
                info.name = activeActor.name();
                info.level = activeActor.level;
                info.hp = activeActor.hp;
                info.mhp = activeActor.mhp;
                info.mp = activeActor.mp;
                info.mmp = activeActor.mmp;
                info.expMilli = Math.round(expRatio * 1000);
            }
            this._drawStatusInfo(activeActor, expRatio);
            // Hover tone makes MV Sprite render from a tint-canvas
            // snapshot. Bitmap redraw alone leaves that snapshot
            // stale (previous actor name/stats), even though the
            // identity-bearing info key changed. Refresh only on
            // this dirty redraw, never per frame (S24).
            if (this._statusInfoSpr &&
                    this._statusInfoSpr._refresh) {
                this._statusInfoSpr._refresh();
            }
        }
    };

    // Tab transition: desaturation/opacity/drop lerp over the
    // standard timing family; settled state does no filter work.
    Scene_PartyMenu.prototype._updateStatusPortraits = function() {
        if (!this._statusPortraitSlots) return;
        for (var i = 0; i < this._statusPortraitSlots.length; i++) {
            var slot = this._statusPortraitSlots[i];
            if (!slot.visible) continue;
            var dDesat = slot._targetDesat - slot._desat;
            if (Math.abs(dDesat) > 0.002) {
                slot._desat += dDesat * 0.28;
                DC.state.setDesaturation(slot, slot._desat);
            } else if (slot._desat !== slot._targetDesat) {
                slot._desat = slot._targetDesat;
                DC.state.setDesaturation(slot, slot._desat);
            }
            if (Math.round(slot.opacity) !== slot._targetOpacity) {
                var nextOpacity = slot.opacity + Math.round(
                    (slot._targetOpacity - slot.opacity) * 0.28);
                if (Math.abs(slot._targetOpacity - nextOpacity) <= 1) {
                    nextOpacity = slot._targetOpacity;
                }
                slot.opacity = nextOpacity;
            }
            if (slot.y !== slot._targetY) {
                slot.y += (slot._targetY - slot.y) * 0.28;
                if (Math.abs(slot._targetY - slot.y) < 0.05) {
                    slot.y = slot._targetY;
                }
            }
            this._syncStatusPortraitBottom(slot);
            // Rim glow follows the selected portrait; opacity
            // lerps in/out on tab change with a slow breathe.
            var rim = slot._rimSpr;
            var rimX = slot.x - STATUS_RIM_PAD;
            var rimY = slot.y - STATUS_RIM_PAD;
            if (rim.x !== rimX) rim.x = rimX;
            if (rim.y !== rimY) rim.y = rimY;
            var rimTarget = slot._selected ?
                (slot._hpState === 'dead' ?
                    STATUS_RIM_OPACITY * 0.35 :
                    STATUS_RIM_OPACITY) : 0;
            if (Math.round(rim.opacity) !== Math.round(rimTarget)) {
                var nextRimOpacity = rim.opacity + Math.round(
                    (rimTarget - rim.opacity) * 0.22);
                if (Math.abs(rimTarget - nextRimOpacity) <= 1) {
                    nextRimOpacity = rimTarget;
                }
                rim.opacity = nextRimOpacity;
            }
            var rimVisible = rim.opacity > 1;
            if (rim.visible !== rimVisible) rim.visible = rimVisible;
            // Low-HP red pulse; dead/normal stay dark.
            var pulse = slot._pulseSpr;
            if (slot._hpState === 'low') {
                if (pulse.x !== slot.x) pulse.x = slot.x;
                if (pulse.y !== slot.y) pulse.y = slot.y;
                var wave = 0.5 + 0.5 * Math.sin(
                    Graphics.frameCount * 0.11 +
                    slot._slotIndex * 1.7);
                pulse.opacity = Math.round(24 + 44 * wave);
                if (!pulse.visible) pulse.visible = true;
            } else if (pulse.visible) {
                pulse.opacity = 0;
                pulse.visible = false;
            }
        }
        if (this._statusInfoFade < 1) {
            this._statusInfoFade = Math.min(1,
                this._statusInfoFade + 1 / TIME_STANDARD_FRAMES);
            var eased = DC.motion.easeOutCubic(
                this._statusInfoFade);
            this._statusInfoSpr.opacity = Math.round(
                120 + 135 * eased);
            this._statusInfoSpr.y = STATUS_STRIP_Y +
                Math.round((1 - eased) * 4);
        } else if (this._statusInfoSpr.opacity !== 255 ||
                this._statusInfoSpr.y !== STATUS_STRIP_Y) {
            this._statusInfoSpr.opacity = 255;
            this._statusInfoSpr.y = STATUS_STRIP_Y;
        }
    };

    Scene_PartyMenu.prototype._refreshGridPreview =
            function(actor) {
        var bmp = this._gridPreviewBmp;
        if (actor === undefined) actor = this.currentActor();
        var focusGrid = this._currentFocusKey() === 'grid';
        var state = (window.RelicGridCore && actor) ? window.RelicGridCore.getActorState(actor) : null;
        var size = state ? state.size : 20;
        var pts = state ? state.unlockPoints : 0;
        var actorId = actor ? actor.actorId() : null;

        // Dirty check (C2/C4): cell categories cached in a
        // reused array; a focus-change _refreshAll scans 400
        // category bytes instead of clearing, redrawing 400
        // arcs, and re-uploading the bitmap. Categories:
        // 0 locked, 1 occupied, 2 fixed+unlocked,
        // 3 fixed+locked (stroke), 4 unlocked.
        var cats = this._gridPreviewCats;
        var dirty = !this._gridPreviewDrawn ||
            this._gridPreviewActorId !== actorId ||
            this._gridPreviewPts !== pts ||
            this._gridPreviewSize !== size ||
            this._gridPreviewFocusGrid !== focusGrid;
        if (!cats || cats.length !== size * size) {
            cats = this._gridPreviewCats =
                new Array(size * size);
            for (var ci = 0; ci < cats.length; ci++) cats[ci] = -1;
            dirty = true;
        }
        var cells = state && state.cells ? state.cells : null;
        for (var r = 0; r < size; r++) {
            var rowCells = cells ? cells[r] : null;
            for (var c = 0; c < size; c++) {
                var cell = rowCells ? rowCells[c] : null;
                var cat = 0;
                if (cell) {
                    if (cell.occupantId) cat = 1;
                    else if (cell.fixedRelicId && cell.unlocked) cat = 2;
                    else if (cell.fixedRelicId) cat = 3;
                    else if (cell.unlocked) cat = 4;
                }
                var idx = r * size + c;
                if (cats[idx] !== cat) {
                    cats[idx] = cat;
                    dirty = true;
                }
            }
        }
        if (!dirty) return;
        this._gridPreviewDrawn = true;
        this._gridPreviewActorId = actorId;
        this._gridPreviewPts = pts;
        this._gridPreviewSize = size;
        this._gridPreviewFocusGrid = focusGrid;

        bmp.clear();
        // Label inside the inner piece, 8px pad. Points in yellow.
        bmp.fontSize = LABEL_FONT_SIZE;
        var labelColor = focusGrid ? '#f7b643' : '#dde3f6';
        var lx = 8;
        var ly = 6;
        bmp.textColor = labelColor;
        bmp.drawText('Relic Grid (', lx, ly, bmp.width, LABEL_H, 'left');
        if (_relicLabelPrefixW == null) {
            _relicLabelPrefixW = DC.text.width('Relic Grid (',
                LABEL_FONT_SIZE);
        }
        var prefixW = _relicLabelPrefixW;
        var ptsText = String(pts);
        bmp.textColor = '#f7b643';
        bmp.drawText(ptsText, lx + prefixW, ly, bmp.width,
            LABEL_H, 'left');
        var ptsW = DC.text.width(ptsText, LABEL_FONT_SIZE);
        bmp.textColor = labelColor;
        bmp.drawText(')', lx + prefixW + ptsW, ly, bmp.width,
            LABEL_H, 'left');

        // The label row reserves 32px at the top of the inner
        // bitmap. Reserve the same 32px at the bottom, then fit
        // the largest square miniature between those reserves.
        // With the 224x212 inner bitmap and its 12/18px block
        // insets, the resulting 148px miniature sits exactly
        // 50px from every side of the 248x248 block.
        var labelGap = ly + LABEL_H + 4;
        var boardSize = Math.max(1, Math.min(bmp.width,
            bmp.height - labelGap * 2));
        var pitch = boardSize / size;
        var dotRadius = Math.max(1, pitch * 0.31);
        var gx = (bmp.width - boardSize) * 0.5;
        var gy = labelGap;
        var ctx = bmp._context;
        var catColors = GRID_CAT_COLORS;

        ctx.save();
        for (var dr = 0; dr < size; dr++) {
            for (var dc = 0; dc < size; dc++) {
                var dCat = cats[dr * size + dc];
                var cx = gx + (dc + 0.5) * pitch;
                var cy = gy + (dr + 0.5) * pitch;
                ctx.beginPath();
                ctx.arc(cx, cy, dotRadius, 0, Math.PI * 2);
                if (dCat === 3) {
                    ctx.strokeStyle = catColors[dCat];
                    ctx.lineWidth = 1;
                    ctx.stroke();
                } else {
                    ctx.fillStyle = catColors[dCat];
                    ctx.fill();
                }
            }
        }
        ctx.restore();
        bmp._setDirty();
    };

    Scene_PartyMenu.prototype._refreshItemPreview = function() {
        var bmp = this._itemPreviewBmp;
        var iconSize = ITEM_PREVIEW_ICON_SIZE;
        var gap = ITEM_PREVIEW_GAP;
        var pitch = iconSize + gap;
        var startX = ITEM_PREVIEW_PAD_X;
        var startY = ITEM_PREVIEW_PAD_Y;
        var maxCols = Math.max(1, Math.floor((bmp.width - startX * 2 + gap) / pitch));
        var maxRows = Math.max(1, Math.floor((bmp.height - startY - ITEM_PREVIEW_PAD_Y + gap) / pitch));
        var iconSet = ImageManager.loadSystem('IconSet');
        var iconReady = !!(iconSet && iconSet.isReady &&
            iconSet.isReady() && iconSet.width > 0);
        var coinReady = !!(this._coinBmp &&
            this._coinBmp.isReady() && this._coinBmp.width > 0);

        // 99-capped stacks, party inventory only, gold stacks after
        // the last item stack (DoctrineCore.inventory). Preview has
        // fixed capacity and no scroll; ItemSubView scrolls to any
        // stacks beyond this block. Limit avoids building every
        // stack of a huge gold total for a fixed-size preview.
        if (!this._itemPreviewEntriesOpts) {
            this._itemPreviewEntriesOpts = { limit: 0 };
        }
        this._itemPreviewEntriesOpts.limit = maxCols * maxRows;
        var entries = DC.inventory.entries(
            this._itemPreviewEntriesOpts);

        // Dirty check (C2/C4): identical entries + asset
        // readiness cannot change the preview. Previously every
        // focus-change _refreshAll cleared the bitmap, destroyed
        // and recreated every gold iconCell sprite, and
        // re-uploaded the preview texture.
        var prevEntries = this._itemPreviewEntries;
        var unchanged = this._itemPreviewDrawn &&
            prevEntries && prevEntries.length === entries.length &&
            this._itemPreviewIconReady === iconReady &&
            this._itemPreviewCoinReady === coinReady &&
            this._itemPreviewCapacity === maxCols * maxRows;
        if (unchanged) {
            for (var ei = 0; ei < entries.length; ei++) {
                var prev = prevEntries[ei];
                var next = entries[ei];
                if (prev.count !== next.count ||
                        prev.gold !== next.gold ||
                        prev.item !== next.item) {
                    // Gold entries carry a fresh item object per
                    // build; identity differs but count/gold
                    // equality above is the visual signature.
                    if (!(prev.gold && next.gold &&
                            prev.count === next.count)) {
                        unchanged = false;
                        break;
                    }
                }
            }
        }
        this._itemPreviewEntries = entries;
        if (unchanged) {
            if (this._previewGoldHoverIndex >= 0 &&
                    !this._previewGoldHoverCell()) {
                this._previewGoldHoverIndex = -1;
            }
            this._syncItemPreviewCoinLayer();
            this._setItemPreviewCoinTone(
                (!this._activeSubPanel &&
                    this._currentFocusKey() === 'item') ?
                    HOVER_TONE : 0);
            return;
        }
        this._itemPreviewDrawn = true;
        this._itemPreviewIconReady = iconReady;
        this._itemPreviewCoinReady = coinReady;
        this._itemPreviewCapacity = maxCols * maxRows;
        this._previewGoldHoverCellCache = null;

        bmp.clear();
        if (this._itemPreviewCoinContainer) {
            while (this._itemPreviewCoinContainer.children.length > 0) {
                this._itemPreviewCoinContainer.removeChildAt(0);
            }
        }
        this._itemPreviewCoinSprites = [];

        // Empty-slot grid under filled cells: every preview slot reads
        // as a cell even when empty (S10), same muted lavender as the
        // item subview grid. Geometry matches preview constants.
        var gridSpr = DC.iconCell.grid({
            cols: maxCols, rows: maxRows,
            cellW: iconSize, cellH: iconSize,
            pitchX: pitch, pitchY: pitch
        });
        bmp.blt(gridSpr.bitmap, 0, 0, gridSpr.bitmap.width,
            gridSpr.bitmap.height, startX, startY);

        // Plate bitmap resolved once, not per cell (cache-key
        // string + closure allocation per item before).
        var plateBmp = DC.cache.bitmap('partyItemPreviewPlate',
            iconSize, iconSize, function(plate) {
                plate.fillRect(0, 0, iconSize, iconSize,
                    'rgba(244,244,244,0.08)');
            });
        var shown = 0;
        for (var j = 0; j < entries.length && shown < maxCols * maxRows; j++) {
            var entry = entries[j];
            var it = entry.item;
            var col = shown % maxCols;
            var row = Math.floor(shown / maxCols);
            var ix = startX + col * pitch;
            var iy = startY + row * pitch;

            if (entry.gold && this._itemPreviewCoinContainer) {
                var coinCell = DC.iconCell.create({
                    size: iconSize,
                    plateFill: 'rgba(244,244,244,0.08)',
                    plateStroke: 'rgba(190, 210, 240, 0)'
                });
                coinCell._entryIndex = j;
                coinCell._entry = entry;
                coinCell.x = ix + iconSize * 0.5;
                coinCell.y = iy + iconSize * 0.5;
                coinCell._baseY = coinCell.y;
                if (coinReady) {
                    coinCell.setIcon(this._coinBmp, {
                        x: (this._coinAnimator ?
                            this._coinAnimator.frame : 0) * COIN_FRAME_W,
                        y: 0, width: COIN_FRAME_W, height: COIN_FRAME_H
                    });
                } else {
                    var fallbackCoin = getFallbackCoinBitmap();
                    coinCell.setIcon(fallbackCoin, {
                        x: 0, y: 0,
                        width: fallbackCoin.width,
                        height: fallbackCoin.height
                    });
                }
                coinCell.setQuantity(entry.count);
                // Gold is never dimmed like an unusable item.
                coinCell.opacity = 255;
                this._itemPreviewCoinContainer.addChild(coinCell);
                this._itemPreviewCoinSprites.push(coinCell);
                shown++;
                continue;
            }

            bmp.blt(plateBmp, 0, 0, iconSize, iconSize, ix, iy);
            if (iconReady && it.iconIndex > 0) {
                var sx = (it.iconIndex % 16) * 32;
                var sy = Math.floor(it.iconIndex / 16) * 32;
                bmp.blt(iconSet, sx, sy, 32, 32, ix, iy, iconSize, iconSize);
            }

            DC.text.draw(bmp, String(entry.count), ix + 2, iy,
                iconSize - 4, 13, 11, '#f7b643', 'left');
            shown++;
        }
        bmp._setDirty();
        // Rebuilt cells: a hovered stack that fell out of the
        // preview capacity (or vanished) drops its hover.
        if (this._previewGoldHoverIndex >= 0 &&
                !this._previewGoldHoverCell()) {
            this._previewGoldHoverIndex = -1;
        }
        this._syncItemPreviewCoinLayer();
        this._setItemPreviewCoinTone(
            (!this._activeSubPanel &&
                this._currentFocusKey() === 'item') ? HOVER_TONE : 0,
            true);
        // Canvas grayscale targets are collected by node identity;
        // rebuilt coin cells must join the settled subview gray set.
        if (this._subViewGrayAmount > 0 && this._contentRoot) {
            this._contentRoot._doctrineDesatAmount = null;
        }
    };

    Scene_PartyMenu.prototype._refreshSubPanelBanner = function() {
        if (!this._subPanelBanner) return;
        var bannerKey = (this._activeSubPanel === 'config' ||
            this._activeSubPanel === 'save') ?
            this._activeSubPanel : '';
        if (this._bannerDrawnKey === bannerKey) return;
        this._bannerDrawnKey = bannerKey;
        var bmp = this._subPanelBanner.bitmap;
        bmp.clear();
        if (this._activeSubPanel !== 'config' &&
                this._activeSubPanel !== 'save') {
            this._bannerProgress = 0;
            this._subPanelBanner.visible = false;
            this._subPanelBanner.opacity = 0;
            bmp._setDirty();
            return;
        }
        bmp.fillRect(0, 0, bmp.width, bmp.height, 'rgba(39,45,78,0.92)');
        bmp.fontSize = 15;
        bmp.textColor = '#f7b643';
        var labelMap = {
            config: 'Config Sub-Menu (Stubbed for later) — Press Esc to return',
            save:      'Save Sub-Menu (Stubbed for later) — Press Esc to return'
        };
        bmp.drawText(labelMap[this._activeSubPanel], 12, 5, bmp.width - 24, 24, 'center');
        bmp._setDirty();
    };

    // ================================================================
    // Exact Directional Focus & Cancel Navigation Rules
    // ================================================================
    Scene_PartyMenu.prototype._handleDirectionalMove = function(dir) {
        this._previewGoldHoverIndex = -1;
        if (this._activeSubPanel) return;
        if (this._formationDrag) return;
        if (this._formationCarry != null) {
            if (dir === 'up' || dir === 'down') {
                this._moveFormationCarry(dir === 'down' ? 1 : -1);
            }
            return;
        }

        var key = this._currentFocusKey();

        if (key === 'status') {
            this._pendingLeftFromConfig = false;
            if (dir === 'down') {
                this._setFocusKey('pixie');
            } else if (dir === 'right') {
                this._setFocusKey('formation');
            }
            return;
        }

        if (key === 'formation') {
            this._pendingLeftFromConfig = false;
            var count = Math.max(1, this._formationOrder.length);
            if (this._formationCarry != null) {
                // Carrying: up/down move the insertion slot (preview
                // order follows), left/right stay in the block.
                if (dir === 'up' || dir === 'down') {
                    this._moveFormationCarry(dir === 'down' ? 1 : -1);
                }
                return;
            }
            if (dir === 'left') {
                this._setFocusKey('status');
            } else if (dir === 'right') {
                this._setFocusKey('grid');
            } else if (dir === 'up') {
                if (this._formationCursor > 0) {
                    this._formationCursor--;
                    DC.audio.hover();
                    this._refreshFormation();
                }
            } else if (dir === 'down') {
                if (this._formationCursor < count - 1) {
                    this._formationCursor++;
                    DC.audio.hover();
                    this._refreshFormation();
                } else {
                    this._setFocusKey('item');
                }
            }
            return;
        }

        if (key === 'grid') {
            this._pendingLeftFromConfig = false;
            if (dir === 'left') {
                this._setFocusKey('formation');
            } else if (dir === 'down') {
                this._setFocusKey('item');
            }
            return;
        }

        if (key === 'pixie') {
            this._pendingLeftFromConfig = false;
            if (dir === 'up') this._setFocusKey('status');
            else if (dir === 'right') this._setFocusKey('item');
            else if (dir === 'down') this._setFocusKey('btn_skills');
            return;
        }

        if (key === 'item') {
            this._pendingLeftFromConfig = false;
            if (dir === 'left') {
                this._setFocusKey('pixie');
            } else if (dir === 'up') {
                var cx = this._snakeRect ? this._snakeRect.x +
                    this._snakeRect.w * 0.5 : 0;
                var fb = this._panelBounds.formation;
                if (fb && cx >= fb.x && cx <= fb.x + fb.w) {
                    this._setFocusKey('formation');
                } else if (cx > SCREEN_W * 0.5) {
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
            this._pendingLeftFromConfig = false;
            if (dir === 'right') {
                this._setFocusKey('status');
            } else if (dir === 'down') {
                this._setFocusKey('pixie');
            }
            return;
        }

        if (key === 'arrow_right') {
            this._pendingLeftFromConfig = false;
            if (dir === 'left') {
                this._setFocusKey('grid');
            } else if (dir === 'down') {
                this._setFocusKey('item');
            }
            return;
        }

        if (key.indexOf('btn_') === 0) {
            if (dir === 'up') {
                this._pendingLeftFromConfig = false;
                this._setFocusKey('item');
                return;
            }
            if (dir === 'right') {
                this._pendingLeftFromConfig = false;
                if (key === 'btn_skills') this._setFocusKey('btn_config');
                else if (key === 'btn_config') this._setFocusKey('btn_save');
                else if (key === 'btn_save') this._setFocusKey('btn_exit');
                return;
            }
            if (dir === 'left') {
                if (key === 'btn_config') {
                    if (this._pendingLeftFromConfig) {
                        this._pendingLeftFromConfig = false;
                        this._setFocusKey('arrow_left');
                    } else {
                        this._pendingLeftFromConfig = true;
                        this._setFocusKey('btn_skills');
                    }
                    return;
                }
                this._pendingLeftFromConfig = false;
                if (key === 'btn_save') this._setFocusKey('btn_config');
                else if (key === 'btn_exit') this._setFocusKey('btn_save');
                return;
            }
        }
    };

    Scene_PartyMenu.prototype._activateTargetKey = function(key) {
        this._previewGoldHoverIndex = -1;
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
            DC.audio.cancel();
            this.popScene();
            return;
        }

        if (key === 'formation') {
            // Not maximizable: confirm picks up / drops the cursor
            // row in place (keyboard reorder path).
            this._toggleFormationCarry();
            return;
        }
        this._triggerKeyFeedback(key, false);
        if (key.indexOf('btn_') !== 0) DC.audio.confirm();
        if (key === 'status') {
            this._activeSubPanel = 'status';
        } else if (key === 'grid') {
            this._activeSubPanel = 'grid';
        } else if (key === 'item') {
            this._activeSubPanel = 'item';
        } else if (key === 'btn_skills') {
            this._activeSubPanel = 'skills';
        } else if (key === 'btn_config') {
            // m17: stock options scene until a custom Config
            // sub-view is designed; banner stub retired.
            SceneManager.push(Scene_Options);
            return;
        } else if (key === 'btn_save') {
            // m17: stock save scene until a custom Save sub-view
            // is designed. Respect save-disabled maps/events.
            if (typeof $gameSystem !== 'undefined' && $gameSystem &&
                    $gameSystem.isSaveEnabled &&
                    !$gameSystem.isSaveEnabled()) {
                DC.audio.buzzer();
                return;
            }
            SceneManager.push(Scene_Save);
            return;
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
            DC.audio.cancel();
            return;
        }
        if (this._formationDrag || this._formationCarry != null) {
            this._cancelFormationReorder();
            return;
        }
        DC.audio.cancel();
        this.popScene();
    };

    // ================================================================
    // Focus Bounds, Hit-Testing, Tooltip & Two-Snake Focus Border
    // ================================================================
    // Panel bounds return the live panel rect; arrow/button
    // bounds use a reused scratch. Sole caller
    // (_updateSnakeCursor) reads immediately, retains nothing.
    Scene_PartyMenu.prototype._getFocusBounds = function() {
        var key = this._currentFocusKey();
        if (key === 'status') return this._panelBounds.status;
        if (key === 'formation') return this._panelBounds.formation;
        if (key === 'grid')   return this._panelBounds.grid;
        if (key === 'pixie')  return this._panelBounds.pixie;
        if (key === 'item')   return this._panelBounds.item;
        if (!this._focusBoundsScratch) {
            this._focusBoundsScratch = { x: 0, y: 0, w: 0, h: 0 };
        }
        var bounds = this._focusBoundsScratch;
        if (key === 'arrow_left' || key === 'arrow_right') {
            var arrow = key === 'arrow_left' ?
                this._leftArrow : this._rightArrow;
            bounds.w = arrow._drawW *
                Math.abs(arrow.scale.x || 1) / ARROW_SCALE;
            bounds.h = arrow._drawH *
                Math.abs(arrow.scale.y || 1) / ARROW_SCALE;
            bounds.x = arrow.x - bounds.w * arrow.anchor.x;
            bounds.y = arrow.y - bounds.h * arrow.anchor.y;
            return bounds;
        }
        var btn = this._findButtonByKey(key) || this._buttons[0];
        bounds.w = (btn ? btn._btnW : 64) *
            (btn && btn.scale ? btn.scale.x : 1);
        bounds.h = (btn ? btn._btnH : 36) *
            (btn && btn.scale ? btn.scale.y : 1);
        bounds.x = btn ? btn.x : 0;
        bounds.y = btn ? btn.y : 0;
        return bounds;
    };

    Scene_PartyMenu.prototype._getFocusTarget = function(key) {
        if (key === 'status') return this._statusPanel;
        if (key === 'formation') return this._formationPanel;
        if (key === 'grid') return this._gridPanel;
        if (key === 'pixie') return this._pixieContent;
        if (key === 'item') return this._itemPanel;
        if (key === 'arrow_left') return this._leftArrow;
        if (key === 'arrow_right') return this._rightArrow;
        return this._findButtonByKey(key) || this._buttons[0] || null;
    };

    Scene_PartyMenu.prototype._hitTestAt = function(px, py) {
        var arrowKeys = HIT_ARROW_KEYS;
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

        var panelKeys = HIT_PANEL_KEYS;
        var poppedKey = (this._activeSubPanel &&
                this._activeSubPanel !== 'formation') ?
            this._popoutKeyForPanel(this._activeSubPanel) : null;
        for (var p = 0; p < panelKeys.length; p++) {
            var pk = panelKeys[p];
            if (pk === poppedKey) continue;
            var pb = this._panelBounds[pk];
            if (px >= pb.x && px <= pb.x + pb.w &&
                py >= pb.y && py <= pb.y + pb.h) {
                return pk;
            }
        }

        return null;
    };

    Scene_PartyMenu.prototype._formatTooltipText = function(key) {
        // Called every hover frame; cache by key/tab/pixie
        // signature. Actor-name validity is checked against
        // the cached actor ref (scalar read, no party array
        // allocation from currentActor()).
        var pixie = key === 'pixie' ? this._pixieBlock : null;
        var cache = this._tooltipTextCache;
        if (cache && cache.key === key &&
                cache.tabIndex === this._tabIndex &&
                (!cache.actor || cache.actor.name() === cache.name) &&
                cache.pixieWater === (pixie ? pixie.points.water : 0) &&
                cache.pixieEarth === (pixie ? pixie.points.earth : 0) &&
                cache.pixieFire === (pixie ? pixie.points.fire : 0) &&
                cache.pixieLast === (pixie ? pixie.lastAllocated : '') &&
                cache.pixieUnlocked === (pixie ? pixie._unlocked : false)) {
            return cache.text;
        }
        var actor = this.currentActor();
        var name = actor ? actor.name() : 'Party';
        var text;
        if (key === 'status') text = name + ' · Party Status';
        else if (key === 'formation') {
            text = 'Battle formation positions\n' +
                'Drag & Drop to reorder party';
        }
        else if (key === 'grid') text = name + ' · Relic Grid';
        else if (key === 'pixie') text = this._pixieBlock ? this._pixieBlock.tooltipText() : 'Pixie · Elemental Allocation';
        else if (key === 'item') text = 'Inventory · Items';
        else if (key === 'arrow_left') text = 'Previous Member';
        else if (key === 'arrow_right') text = 'Next Member';
        else if (key === 'btn_skills') text = name + ' · Skills';
        else if (key === 'btn_config') text = 'Config';
        else if (key === 'btn_save') text = 'Save Game';
        else if (key === 'btn_exit') text = 'Return to Field';
        else text = '';
        this._tooltipTextCache = {
            key: key, tabIndex: this._tabIndex, actor: actor,
            name: name, text: text,
            pixieWater: pixie ? pixie.points.water : 0,
            pixieEarth: pixie ? pixie.points.earth : 0,
            pixieFire: pixie ? pixie.points.fire : 0,
            pixieLast: pixie ? pixie.lastAllocated : '',
            pixieUnlocked: pixie ? pixie._unlocked : false
        };
        return text;
    };

    // Once shown at a resting pointer, updateHover would
    // re-split/measure the text in DoctrineCore every frame
    // for an identical box at an identical position. Skip it
    // until key/text changes or the pointer moves (movement
    // restarts dwell below, as before).
    Scene_PartyMenu.prototype._updateTooltipDwell =
            function(key, text, px, py) {
        var shown;
        if (this._tooltipShownKey === key &&
                this._tooltipShownText === text) {
            shown = true;
        } else {
            this._tooltipDwellReset = false;
            shown = this._tooltipSpr.updateHover(key, text, px, py);
            if (shown) {
                this._tooltipShownKey = key;
                this._tooltipShownText = text;
            } else {
                this._tooltipShownKey = null;
                this._tooltipShownText = null;
            }
        }
        if (shown && this._tooltipOpacity < 255) {
            this._tooltipOpacity = Math.min(255,
                this._tooltipOpacity + 255 / TIME_FAST_FRAMES);
            this._tooltipSpr.opacity =
                Math.round(this._tooltipOpacity);
        }
    };

    Scene_PartyMenu.prototype._updateHoverTooltip = function() {
        if (this._activeSubPanel) {
            this._resetHoverTooltip();
            return;
        }
        var pos = this._getCursorXY();
        var px = pos.x;
        var py = pos.y;
        // Hovered preview gold shows its description instead of
        // the generic inventory tooltip.
        if (this._previewGoldHoverActive() &&
                this._previewGoldCellAt(px, py)) {
            if (this._goldTooltipIndex !==
                    this._previewGoldHoverIndex) {
                this._goldTooltipIndex = this._previewGoldHoverIndex;
                this._goldTooltipKey = 'gold_preview_' +
                    this._previewGoldHoverIndex;
            }
            var goldKey = this._goldTooltipKey;
            if (DC.pointer.consumeMoved()) {
                this._hoverKey = goldKey;
                this._resetHoverTooltip();
                return;
            }
            this._hoverKey = goldKey;
            this._updateTooltipDwell(goldKey, GOLD_TOOLTIP_TEXT,
                px, py);
            return;
        }
        var hovered = this._hitTestAt(px, py);
        if (this._pixieBlock) {
            this._pixieBlock.setHovered(hovered === 'pixie');
        }
        if (!hovered) {
            this._hoverKey = '';
            this._resetHoverTooltip();
            return;
        }
        // Legacy dwell restarted on every mousemove: tooltip shows
        // only after the pointer rests on the target.
        if (DC.pointer.consumeMoved()) {
            this._hoverKey = hovered;
            this._resetHoverTooltip();
            return;
        }
        this._hoverKey = hovered;
        this._updateTooltipDwell(hovered,
            this._formatTooltipText(hovered), px, py);
    };

    Scene_PartyMenu.prototype._updateMouseInput = function() {
        if (this._activeSubPanel || typeof TouchInput === 'undefined' || !TouchInput) return;

        var cursor = this._getCursorXY();
        var mx = cursor.x;
        var my = cursor.y;
        var moved = (mx !== this._lastMouseX || my !== this._lastMouseY || (TouchInput.isMoved && TouchInput.isMoved()));
        this._lastMouseX = mx;
        this._lastMouseY = my;

        if (this._formationDrag) {
            this._updateFormationDrag(mx, my);
            return;
        }
        // Gesture exclusivity (audit 4.4): keyboard carry owns input;
        // mouse hover/click cannot move focus or open subviews.
        if (this._formationCarry != null) return;

        var hovered = null;
        var hoveredKnown = false;
        if (moved) {
            hovered = this._hitTestAt(mx, my);
            hoveredKnown = true;
            var goldCell = (hovered === 'item') ?
                this._previewGoldCellAt(mx, my) : null;
            var goldIndex = goldCell ? goldCell._entryIndex : -1;
            var goldChanged =
                goldIndex !== this._previewGoldHoverIndex;
            this._previewGoldHoverIndex = goldIndex;
            if (hovered && hovered !== this._currentFocusKey()) {
                this._setFocusKey(hovered, false);
            } else if (goldChanged && goldIndex >= 0) {
                // Focus already on the item panel: entering a gold
                // cell still gets its hover cue (S9); a focus
                // change above already played it.
                DC.audio.hover();
            }
            if (this._pixieBlock) {
                this._pixieBlock.setHovered(hovered === 'pixie');
            }
            if (hovered === 'formation') {
                var rowIdx = this._formationRowAt(mx, my);
                if (rowIdx >= 0 && rowIdx !== this._formationCursor) {
                    this._formationCursor = rowIdx;
                    this._refreshFormation();
                }
            }
        }

        if (TouchInput.isTriggered()) {
            this._resetHoverTooltip();
            // Same-frame hover hit at identical coords is the
            // click target; do not hit-test twice.
            var clicked = hoveredKnown ? hovered :
                this._hitTestAt(mx, my);
            if (clicked === 'formation') {
                if (TouchInput._triggered !== undefined) TouchInput._triggered = false;
                if (TouchInput._released !== undefined) TouchInput._released = false;
                // Empty-area click focuses only; it must not pick up
                // keyboard carry (audit 4.3).
                if (!this._beginFormationDrag(mx, my)) {
                    this._setFocusKey('formation', true);
                }
                return;
            }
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

        if (spr._syncedBmp !== srcBmp || spr._syncedW !== sw ||
                spr._syncedH !== sh) {
            spr._syncedBmp = srcBmp;
            spr._syncedW = sw;
            spr._syncedH = sh;
            spr.bitmap = srcBmp;
            spr.setFrame(0, 0, sw, sh);
        }

        var breatheWave = Math.sin(this._pulseTick * ARROW_BREATHE_SPD);
        var focusBoost = focused ? 0.10 : 0;
        var mag = spr._baseScale + focusBoost + breatheWave * ARROW_BREATHE_SCALE;

        spr.scale.x = spr._dirSign * mag;
        spr.scale.y = mag;
        var arrowTone = focused ? HOVER_TONE : 0;
        if (spr._lastDoctrineTone !== arrowTone) {
            spr._lastDoctrineTone = arrowTone;
            DC.state.setTone(spr, arrowTone);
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
            var focused = !this._activeSubPanel && focusKey === b._keyName;
            b._focused = focused;
            b.setHovered(focused);
            if (b._sheet && b._sheet.isReady && b._sheet.isReady() &&
                    b._sheet.width > 0 && !b._sheetSynced) {
                b._sheetSynced = true;
                b._redraw();
            }
            var popOp = this._popoutOpacity[b._keyName] != null ?
                this._popoutOpacity[b._keyName] : 255;
            var btnOpacity = Math.min(
                b._enabled ? (focused ? 255 : 225) : 112, popOp);
            if (Math.round(b.opacity) !== btnOpacity) {
                b.opacity = btnOpacity;
            }

            // S7 hover/focus lift, response within one frame (S16).
            var liftTarget = (focused && b._enabled) ? HOVER_LIFT_Y : 0;
            if (b._focusLift < liftTarget) b._focusLift = Math.min(liftTarget, b._focusLift + 1);
            else if (b._focusLift > liftTarget) b._focusLift = Math.max(liftTarget, b._focusLift - 1);

            // S6 press depth with spring return; tone darkens as the
            // shadow-reduction substitute.
            if (b._consumerPressFrames > 0) {
                b._consumerPressFrames--;
                var pressT = 1 - (b._consumerPressFrames / TIME_FAST_FRAMES);
                b._pressDepthY = Math.sin(pressT * Math.PI) * PRESS_DEPTH_Y;
                if (b._consumerPressFrames === 0) b._pressDepthY = 0;
            } else {
                b._pressDepthY = 0;
            }
            var tone = (focused && b._enabled) ? HOVER_TONE : 0;
            tone -= Math.round(b._pressDepthY * 4);
            if (tone !== b._lastTone) {
                b._lastTone = tone;
                DC.state.setTone(b, tone);
            }

            if (b._wiggleFrames > 0) {
                b._wiggleFrames--;
                var wDecay = b._wiggleFrames / Math.max(1, WIGGLE_DURATION);
                var wPhase = (WIGGLE_DURATION - b._wiggleFrames) * WIGGLE_FREQ;
                b.x = Math.round(b._anchorX +
                    Math.sin(wPhase) * WIGGLE_AMPLITUDE_X * wDecay);
                if (b._wiggleFrames === 0) b.x = b._anchorX;
            } else if (b.x !== b._anchorX) {
                b.x = b._anchorX;
            }
        }
    };

    Scene_PartyMenu.prototype._updateSnakeCursor = function() {
        var key = this._currentFocusKey();
        if (this._activeSubPanel || this._isTargetPoppedOut(key)) {
            if (this._snakeSprite.visible) this._snakeSprite.hide();
            return;
        }
        var b = this._getFocusBounds();
        // Hovered preview gold shrinks the snake from the item
        // panel to the cell (glide = S18 travel), at the item
        // sub-view's cell snake length/speed; leaving restores
        // the panel snake. Target uses unlifted anchors:
        // _applyOpenAnimation applies group offset + focus lift.
        var goldCell = this._previewGoldHoverActive() ?
            this._previewGoldHoverCell() : null;
        if (goldCell) {
            var half = ITEM_PREVIEW_ICON_SIZE * 0.5;
            if (!this._snakeGoldBounds) {
                this._snakeGoldBounds = { x: 0, y: 0, w: 0, h: 0 };
            }
            b = this._snakeGoldBounds;
            b.x = this._itemPreviewSpr._anchorX + goldCell.x - half;
            b.y = this._itemPreviewSpr._anchorY + goldCell.y - half;
            b.w = ITEM_PREVIEW_ICON_SIZE;
            b.h = ITEM_PREVIEW_ICON_SIZE;
            if (!this._snakeGoldMode) {
                this._snakeGoldMode = true;
                this._snakeSprite.setSize(SNAKE_THICKNESS,
                    GOLD_SNAKE_LENGTH);
                this._snakeSprite.setOptions({
                    speed: GOLD_SNAKE_SPEED, pad: 1
                });
            }
        } else {
            // Length proportional to loop size, clamped: about
            // 14% of the perimeter per snake (subview cells sit
            // near 25% at 32px; 14% on a panel keeps the same
            // two-dash read without covering the border). Dirty-
            // checked so setSize runs only on target change (S24).
            var snakeLen = Math.max(64, Math.min(168,
                Math.round((b.w + b.h) * 2 * 0.14)));
            if (this._snakeGoldMode ||
                    this._snakeLengthApplied !== snakeLen) {
                this._snakeGoldMode = false;
                this._snakeLengthApplied = snakeLen;
                this._snakeSprite.setSize(SNAKE_THICKNESS, snakeLen);
                this._snakeSprite.setOptions({
                    speed: SNAKE_SPEED, pad: SNAKE_PAD
                });
            }
        }
        var snap = !this._snakeRect.init;
        this._snakeRect.x = b.x;
        this._snakeRect.y = b.y;
        this._snakeRect.w = b.w;
        this._snakeRect.h = b.h;
        this._snakeRect.init = true;

        var targetRgb = (key.indexOf('btn_') === 0) ? SNAKE_ACCENT_RGB : SNAKE_HEAD_RGB;
        var cur = this._curSnakeRgb;
        cur.r += (targetRgb.r - cur.r) * COLOR_LERP_SPD;
        cur.g += (targetRgb.g - cur.g) * COLOR_LERP_SPD;
        cur.b += (targetRgb.b - cur.b) * COLOR_LERP_SPD;
        // Snap the exponential tail: below half a channel step
        // the rounded color cannot change again.
        if (Math.abs(targetRgb.r - cur.r) < 0.5 &&
                Math.abs(targetRgb.g - cur.g) < 0.5 &&
                Math.abs(targetRgb.b - cur.b) < 0.5) {
            cur.r = targetRgb.r;
            cur.g = targetRgb.g;
            cur.b = targetRgb.b;
        }
        // setColors only when the rounded head color changes:
        // it deletes option keys (dictionary-mode churn) and
        // desaturateRgb allocated two objects per frame. Tail
        // is computed into a reused scratch with the exact
        // DoctrineCore.desaturateRgb formula.
        var colorKey = (Math.round(cur.r) << 16) |
            (Math.round(cur.g) << 8) | Math.round(cur.b);
        if (this._snakeColorKey !== colorKey) {
            this._snakeColorKey = colorKey;
            var lum = 0.299 * cur.r + 0.587 * cur.g +
                0.114 * cur.b;
            var keep = 1 - SNAKE_TAIL_DESAT;
            var tail = this._snakeTailRgb;
            tail.r = Math.max(0, Math.min(255,
                (cur.r * keep + lum * SNAKE_TAIL_DESAT) *
                    SNAKE_TAIL_DARKEN));
            tail.g = Math.max(0, Math.min(255,
                (cur.g * keep + lum * SNAKE_TAIL_DESAT) *
                    SNAKE_TAIL_DARKEN));
            tail.b = Math.max(0, Math.min(255,
                (cur.b * keep + lum * SNAKE_TAIL_DESAT) *
                    SNAKE_TAIL_DARKEN));
            this._snakeSprite.setColors(cur, tail);
        }
        if (Math.round(this._snakeSprite.opacity) !== 255) {
            this._snakeSprite.opacity = 255;
        }
        this._snakeSprite.showRect(b.x, b.y, b.w, b.h, true,
            goldCell || this._getFocusTarget(key));
        // Focus lift applied here so the settled
        // _applyOpenAnimation fast path leaves the snake exact;
        // a full apply recomputes y absolutely (no double lift).
        this._snakeSprite.y -= HOVER_LIFT_Y;
    };

    Scene_PartyMenu.prototype._pollTabKeys = function() {
        if (this._formationDrag || this._formationCarry != null ||
                this._activeSubPanel) {
            // Gated during drag/carry and behind subpanels (audit
            // 6.3/6.4): Config/Save stubs have no tab poll of their
            // own, and real subviews poll Q/E themselves, so the
            // scene poll must not also fire (double cycle). Held
            // state keeps tracking while gated, so a key pressed
            // during the gate and still held when it lifts does
            // not register as a fresh press; release and re-press
            // required.
            if (Input._currentState) {
                this._prevLeftTabHeld =
                    !!Input._currentState[KEY_LEFT_TAB];
                this._prevRightTabHeld =
                    !!Input._currentState[KEY_RIGHT_TAB];
            }
            return;
        }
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
        // Pixie hides the main menu completely like relic grid;
        // no grayscale/dim presentation remains on the starfield
        // background behind it. Clear immediately on Pixie entry
        // instead of letting a prior subview filter decay there.
        var pixieActive = this._activeSubPanel === 'pixie';
        var active = this._activeSubPanel === 'item' ||
            this._activeSubPanel === 'skills' ||
            this._activeSubPanel === 'status';
        if (this._subViewGrayProgress == null) this._subViewGrayProgress = 0;
        if (pixieActive) {
            this._subViewGrayProgress = 0;
        } else if (active && this._subViewGrayProgress < 1) {
            this._subViewGrayProgress = Math.min(1, this._subViewGrayProgress + 1 / 12);
        } else if (!active && this._subViewGrayProgress > 0) {
            this._subViewGrayProgress = Math.max(0, this._subViewGrayProgress - 1 / 12);
        }
        var progress = this._subViewGrayProgress;
        var amount = active ? DC.motion.easeOutCubic(progress) : DC.motion.easeInCubic(progress);
        this._subViewGrayAmount = amount;
        // MAJOR-23: settled inactive with no filters attached = no work;
        // DoctrineCore detaches its desaturation filter at amount 0.
        if (!active && amount <= 0 && !this._subViewGrayAttached &&
                !this._subViewGrayWasActive) return;
        var itemRoot = this._itemSubView ?
            this._itemSubView._root : null;
        var skillsRoot = this._skillsSubView ?
            this._skillsSubView._rootLayer : null;
        var statusRoot = this._statusSubView ?
            this._statusSubView._rootLayer : null;
        // Settled amount + identical foreground/children set:
        // setDesaturation per child was a no-op in WebGL and a
        // full descendant walk per child in canvas mode (C3).
        // Rebuilt coin cells null _contentRoot desat amount to
        // force recollection; that bypasses this skip.
        if (amount > 0 &&
                this._subViewGrayAppliedAmount === amount &&
                this._subViewGrayItemRoot === itemRoot &&
                this._subViewGraySkillsRoot === skillsRoot &&
                this._subViewGrayStatusRoot === statusRoot &&
                this._subViewGrayChildCount === this.children.length &&
                !(this._contentRoot &&
                    this._contentRoot._doctrineDesatAmount === null)) {
            if (active) this._subViewGrayWasActive = true;
            return;
        }
        var anyAttached = false;
        for (var i = 0; i < this.children.length; i++) {
            var child = this.children[i];
            if (!child || child === itemRoot ||
                    child === skillsRoot ||
                    child === statusRoot) continue;
            child._partySubViewGrayFilter = DC.state.setDesaturation(
                child, amount, child._partySubViewGrayFilter);
            if (amount > 0 && child._partySubViewGrayFilter) {
                anyAttached = true;
                if (window.PIXI && PIXI.Rectangle && !child.filterArea) {
                    child.filterArea = new PIXI.Rectangle(0, 0, Graphics.width, Graphics.height);
                }
            } else if (amount <= 0) {
                child.filterArea = null;
            }
        }
        this._subViewGrayAttached = anyAttached;
        this._subViewGrayAppliedAmount = amount;
        this._subViewGrayItemRoot = itemRoot;
        this._subViewGraySkillsRoot = skillsRoot;
        this._subViewGrayStatusRoot = statusRoot;
        this._subViewGrayChildCount = this.children.length;
        // Canvas tone composition: when grayscale fully settles off,
        // invalidate hover tone trackers so writers re-apply exact
        // brightness next frame instead of trusting pre-gray values.
        if (!active && amount <= 0 && this._subViewGrayWasActive) {
            this._subViewGrayWasActive = false;
            var panels = [this._statusPanel, this._formationPanel,
                this._gridPanel, this._pixiePanel, this._itemPanel,
                this._leftArrow, this._rightArrow];
            for (var pi = 0; pi < panels.length; pi++) {
                if (panels[pi]) panels[pi]._lastDoctrineTone = null;
            }
            if (this._buttons) {
                for (var bi = 0; bi < this._buttons.length; bi++) {
                    this._buttons[bi]._lastTone = null;
                }
            }
        }
        if (active) this._subViewGrayWasActive = true;
    };

    Scene_PartyMenu.prototype._removeSubViewGrayFilters = function() {
        this._subViewGrayProgress = 0;
        this._subViewGrayAmount = 0;
        if (!this.children) return;
        for (var i = 0; i < this.children.length; i++) {
            var child = this.children[i];
            if (!child) continue;
            // Canvas fallback returns no filter; clear unconditionally
            // so recursive gray tones restore on terminate.
            DC.state.clearDesaturation(child);
            child.filterArea = null;
            child._partySubViewGrayFilter = null;
        }
        this._subViewGrayAttached = false;
    };

    Scene_PartyMenu.prototype.update = function() {
        Scene_Base.prototype.update.call(this);
        this._pulseTick++;

        var curGold = ($gameParty && typeof $gameParty.gold === 'function') ? $gameParty.gold() : 0;
        var coinReady = !!(this._coinBmp && this._coinBmp.isReady() && this._coinBmp.width > 0);
        if (curGold !== this._lastGold || coinReady !== this._lastCoinReady) {
            this._lastGold = curGold;
            this._lastCoinReady = coinReady;
            this._refreshItemPreview();
        }
        if (!this._coinAnimator) {
            this._coinAnimator = DC.coin.createAnimator();
        }
        var prevCoinFrame = this._coinAnimator.frame;
        DC.coin.updateAnimator(this._coinAnimator);
        if (this._coinAnimator.frame !== prevCoinFrame) {
            this._syncCoinSprites();
        }

        if (this._openProgress < 1) {
            this._openProgress = Math.min(1, this._openProgress + PAGE_TRANS_SPEED);
        }
        if (this._returnFrame < RETURN_TOTAL_FRAMES) {
            this._returnFrame++;
        }

        // MAJOR-07: document wheel listener is the single wheel
        // authority; TouchInput.wheelY polling removed (double step).

        this._pollTabKeys();

        if (Input.isTriggered('cancel') || TouchInput.isCancelled()) {
            this._handleCancel();
            return;
        }

        if (!this._activeSubPanel) {
            var moved = false;
            // Directional/tab input gated during drag (audit 4.5),
            // but mouse input must keep running: it owns drag
            // update/commit/release.
            if (!this._formationDrag) {
                if (Input.isRepeated('up'))         { this._handleDirectionalMove('up'); moved = true; }
                else if (Input.isRepeated('down'))  { this._handleDirectionalMove('down'); moved = true; }
                else if (Input.isRepeated('left'))  { this._handleDirectionalMove('left'); moved = true; }
                else if (Input.isRepeated('right')) { this._handleDirectionalMove('right'); moved = true; }
            }

            if (!moved) {
                this._updateMouseInput();
                if (!this._formationDrag && Input.isTriggered('ok')) {
                    this._activateCurrentFocus();
                    if (!this._activeSubPanel) return;
                }
            }
        }

        if (this._pixieBlock) this._pixieBlock.update();
        this._updateWindowPopoutsAndDimming();
        this._updateStatusPortraits();
        this._updateFormationRows();
        this._updateArrowsAndButtons();
        this._updateSnakeCursor();
        this._updateHoverTooltip();
        this._applyOpenAnimation(this._openProgress);
        this._updateSubViewGrayscale();
    };

    // Map menu call (ESC / X / right-click cancel) opens the party
    // menu instead of the default MV Scene_Menu.
    Scene_Map.prototype.callMenu = function() {
        DC.audio.confirm();
        SceneManager.push(Scene_PartyMenu);
        $gameTemp.clearDestination();
        if (this._mapNameWindow) this._mapNameWindow.hide();
        this._waitCount = 2;
    };

    window.Scene_PartyMenu = Scene_PartyMenu;
})();