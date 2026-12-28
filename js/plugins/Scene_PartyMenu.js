/*:
 * @plugindesc v1.4.1 DoctrineCore Phase 2 Scene_PartyMenu: Dedicated sprite-driven party scene with seamless drifting paper background, 9-slice windows, tiled 3-slice buttons, breathing arrow.png tabs, 2px chasing snake focus, gold inventory cells, and full mouse support.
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
 *   pixie_window.png  - 96x96 px placeholder copy of status_window
 *   item_window.png   - 96x96 px (32x32 corners)
 *   button.png        - 42x36 px (12px left, 17px repeated middle, 12px right)
 *   arrow.png         - 22x16 px (left-pointing; mirrored for right arrow)
 *   coin.png          - 224x32 animated gold coin sheet, seven 32x32
 *                       frames, gold inventory cells;
 *                       frame 0 settled, one loop after every 9s
 *   party_menu_paper_bg.png - seamless light beige pixel-art paper tile;
 *                             rendered at native size, tiled across the
 *                             screen, and drifted down-left at 2px/s;
 *                             gradient fallback remains if absent
 *   empty_icon_frame_mini.png - 48x48 px formation portrait frame
 *
 * FORMATION PORTRAIT: $portrait:<name> -> img/faces/<name>_mini.png;
 *   no tag -> img/faces/actor<id>_mini.png; missing mini = frame only
 *   (no fallback to the full portrait or to actor1).
 *
 * OPENING THE SCENE (from Event Script or JS):
 *   Scene_PartyMenu.open();
 *
 * CONTROLS:
 *   Q / E or Left/Right Edge Arrows (or click) : Cycle party member tabs
 *   Up / Down / Left / Right or Mouse Hover   : Move selection between windows, buttons & arrows
 *   Enter / Left-Click                        : Activate/focus selected window, button, or arrow
 *   Pixie block                               : Whole-surface button; opens PartyMenu_PixieSubMenu allocation window
 *   Formation block                           : Drag actor rows to reorder formation slots
 *                                               (top = slot I, most targetable); click selects tab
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
    var GRID_W          = 248;
    var GRID_H          = 248;
    var FORMATION_W     = 176;
    var FORMATION_H     = 248;
    var ITEM_W          = STATUS_W + PANEL_GAP_X + FORMATION_W +
        PANEL_GAP_X + GRID_W; // 844, unchanged total row width
    var PIXIE_W         = 150; // square, same height as item block
    var PIXIE_H         = 150;
    var ITEM_PANEL_W    = ITEM_W - PIXIE_W - PANEL_GAP_X; // 684
    // Formation skin reuses status_window, tinted teal-green: between
    // the blue status block (left) and yellow/orange grid block
    // (right) on the hue wheel, so it converses with both (S14).
    var FORMATION_TINT  = [-42, 38, -14, 0];
    // Normalized block labels (status / formation / relic): same
    // font size, same row height, same left indent from block edge,
    // same top offset from block edge.
    var LABEL_FONT_SIZE = 15;
    var LABEL_H         = 22;
    var LABEL_INDENT_X  = 16;
    var LABEL_TOP_Y     = 10;
    var FORMATION_LABEL_H = 36; // label row + breathing room
    var FORMATION_ROW_H   = 56;
    var FORMATION_ROW_W   = 132; // diamond + framed icon + mini gauge
    var FORMATION_STAGGER_X = 22; // depth stagger per slot (3 members)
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
    var TAB_SLIDE_X       = 14;
    var POPOUT_SPEED      = 1 / TIME_STANDARD_FRAMES;
    var POPOUT_OFFSET_Y   = 36;
    var COLOR_LERP_SPD    = 0.26;
    var DIMMED_PANEL_OPAC = 148;
    // Single-layer paper parallax: 2px/s is the diagonal vector
    // magnitude, so each axis advances sqrt(2)px/s. Fractional
    // tile phase renders every frame for continuous motion;
    // native scale and bounded wrapped phase are retained
    // (S13/S23/S24).
    var PAPER_BG_DRIFT_STEP = 2 / Math.sqrt(2) / 60;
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

    // Two chasing snakes selection highlight (2px thick, clean transparent track)
    var SNAKE_THICKNESS   = 2;
    var SNAKE_LENGTH      = 100;
    var SNAKE_SPEED       = 2.4;
    var SNAKE_PAD         = 0;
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
        this._tabIndex = 0;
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
        this._tabSlideFrames = 0;
        this._tabSlideDir = 0;
        this._bannerProgress = 0;

        this._hoverKey = '';
        this._tooltipOpacity = 0;
        this._previewGoldHoverIndex = -1;
        this._formationOrder = [];
        this._formationPreview = null;
        this._formationRowsById = {};
        this._formationCursor = 0;
        this._formationDrag = null;
        this._formationCarry = null;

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
        if (this._tooltipSpr) this._tooltipSpr.hide();
    };

    Scene_PartyMenu.prototype._getCursorXY = function() {
        if (DC.pointer.inside()) {
            return DC.pointer.pos();
        }
        if (typeof TouchInput !== 'undefined' && TouchInput) {
            return { x: TouchInput.x || 0, y: TouchInput.y || 0 };
        }
        return { x: 0, y: 0 };
    };

    Scene_PartyMenu.prototype.terminate = function() {
        this._removeSubViewGrayFilters();
        if (typeof document !== 'undefined' && document.removeEventListener) {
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

        this._paperBgBmp = loadUiBitmap('party_menu_paper_bg');
        this._paperBgDriftX = 0;
        this._paperBgDriftY = 0;
        this._paperBgSprite = new TilingSprite(this._paperBgBmp);
        if (window.CalicoPixelGrid &&
                window.CalicoPixelGrid.continuousParallax) {
            window.CalicoPixelGrid.continuousParallax(
                this._paperBgSprite);
        }
        this._paperBgSprite.move(0, 0, SCREEN_W, SCREEN_H);
        this._paperBgSprite.visible = false;
        this.addChild(this._paperBgSprite);

        var self = this;
        var wrapPaperDrift = function() {
            var bmp = self._paperBgBmp;
            if (!bmp || !bmp.isReady() || bmp.width <= 0 ||
                    bmp.height <= 0) return false;
            self._paperBgDriftX %= bmp.width;
            self._paperBgDriftY %= bmp.height;
            self._paperBgSprite.origin.x = self._paperBgDriftX;
            self._paperBgSprite.origin.y = self._paperBgDriftY;
            return true;
        };
        var syncPaperBackground = function() {
            var bmp = self._paperBgBmp;
            if (!bmp || !bmp.isReady() || bmp.width <= 0 || bmp.height <= 0) {
                self._paperBgSprite.visible = false;
                return;
            }
            self._paperBgSprite.bitmap = bmp;
            self._paperBgSprite.setFrame(0, 0, bmp.width, bmp.height);
            self._paperBgSprite.move(0, 0, SCREEN_W, SCREEN_H);
            self._paperBgSprite.scale.x = 1;
            self._paperBgSprite.scale.y = 1;
            wrapPaperDrift();
            self._paperBgSprite.visible = true;
        };
        // Scene_Base.updateChildren reaches this in the main menu
        // and every subview wrapper, including Pixie/relic overlays
        // that bypass Scene_PartyMenu.update. TilingSprite renders
        // tilePosition=-origin, so origin +x/-y moves the paper
        // down-left. Phase wraps by tile size: bounded state, no
        // allocation, bitmap redraw, or display-list churn (S24).
        this._paperBgSprite.update = function() {
            self._paperBgDriftX += PAPER_BG_DRIFT_STEP;
            self._paperBgDriftY -= PAPER_BG_DRIFT_STEP;
            wrapPaperDrift();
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

        this._statusContentBmp = new Bitmap(STATUS_W - 24, STATUS_H - 16);
        this._statusContentSpr = new Sprite(this._statusContentBmp);
        this._statusContentSpr._anchorX = rowLeft + 12;
        this._statusContentSpr._anchorY = TOP_Y + 8;
        this._statusContentSpr.x = rowLeft + 12;
        this._statusContentSpr.y = TOP_Y + 8;
        this._contentRoot.addChild(this._statusContentSpr);

        // Formation Window (top-middle): status_window skin reused,
        // tinted teal-green between blue status and yellow grid.
        // Not maximizable; actor rows reorder in place by drag.
        var formationLeft = rowLeft + STATUS_W + PANEL_GAP_X;
        this._formationPanel = DC.skin.createNineSlice(IMG_DIR, 'status_window', { fallbackKind: 'status', corner: NINE_CORNER_SIZE, width: FORMATION_W, height: FORMATION_H });
        this._formationPanel._anchorX = formationLeft;
        this._formationPanel._anchorY = TOP_Y;
        this._formationPanel.x = formationLeft;
        this._formationPanel.y = TOP_Y;
        this._formationPanel.setSize(FORMATION_W, FORMATION_H);
        if (this._formationPanel._parts) {
            for (var fp = 0; fp < this._formationPanel._parts.length; fp++) {
                this._formationPanel._parts[fp].setColorTone(FORMATION_TINT.slice());
            }
        }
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

        // Pixie Window (below Status, square 1:1, placeholder
        // pixie_window.png copied from status_window.png).
        var itemY = TOP_Y + STATUS_H + SECTION_GAP_Y;
        this._pixiePanel = DC.skin.createNineSlice(IMG_DIR, 'pixie_window', { fallbackKind: 'status', corner: NINE_CORNER_SIZE, width: PIXIE_W, height: PIXIE_H });
        this._pixiePanel._anchorX = rowLeft;
        this._pixiePanel._anchorY = itemY;
        this._pixiePanel.x = rowLeft;
        this._pixiePanel.y = itemY;
        this._pixiePanel.setSize(PIXIE_W, PIXIE_H);
        this._contentRoot.addChild(this._pixiePanel);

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
        this._itemPreviewCoinContainer.x = this._itemPreviewSpr.x;
        this._itemPreviewCoinContainer.y = this._itemPreviewSpr.y;
        this._itemPreviewCoinContainer.opacity =
            this._itemPreviewSpr.opacity;
        this._itemPreviewCoinContainer.visible =
            this._itemPreviewSpr.visible;
    };

    Scene_PartyMenu.prototype._setItemPreviewCoinTone = function(tone) {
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
    // position so panel lift / tab slide / open offset are exact.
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
        var cells = this._itemPreviewCoinSprites || [];
        for (var i = 0; i < cells.length; i++) {
            if (cells[i]._entryIndex ===
                    this._previewGoldHoverIndex) return cells[i];
        }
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
        var eased = DC.motion.easeOutCubic(local);
        return {
            offsetY: Math.round((1 - eased) * OPEN_SLIDE_Y),
            opacity: Math.round(255 * eased)
        };
    };

    Scene_PartyMenu.prototype._applyOpenAnimation = function(progress) {
        this._openProgress = DC.motion.clamp01(progress);
        this._contentRoot.opacity = 255;
        this._contentRoot.x = 0;
        this._contentRoot.y = 0;

        var focusKey = this._currentFocusKey();
        var tabOffsetX = 0;
        if (this._tabSlideFrames > 0) {
            tabOffsetX = Math.round(this._tabSlideDir * TAB_SLIDE_X *
                DC.motion.easeOutCubic(this._tabSlideFrames / TIME_STANDARD_FRAMES));
            this._tabSlideFrames--;
        }

        // S2 stagger / S4 hierarchy: panels first, then buttons, then
        // arrows. S7 focus lift and +5% tone on focused panel.
        var panelDefs = [
            { key: 'status', group: 0, panel: this._statusPanel, content: this._statusContentSpr },
            { key: 'formation', group: 1, panel: this._formationPanel, content: this._formationContent },
            { key: 'grid',   group: 2, panel: this._gridPanel,   content: this._gridPreviewSpr },
            { key: 'pixie',  group: 3, panel: this._pixiePanel,  content: this._pixieContent },
            { key: 'item',   group: 3, panel: this._itemPanel,   content: this._itemPreviewSpr }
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
            if (def.key === 'formation' &&
                    this._formationHoverTone !== tone) {
                // Apply row tone the frame it changes (audit 7.1):
                // focus changes refresh rows before this runs, so
                // rows previously kept the prior tone until an
                // unrelated refresh. setTone composes with the
                // grayscale/tint owner stack and restores exact.
                this._formationHoverTone = tone;
                if (this._formationLabelSpr) {
                    DC.state.setTone(this._formationLabelSpr, tone);
                }
                for (var fid in this._formationRowsById) {
                    this._applyFormationRowTone(
                        this._formationRowsById[fid]);
                }
            }
            if (def.panel._lastDoctrineTone !== tone) {
                def.panel._lastDoctrineTone = tone;
                DC.state.setTone(def.content, tone);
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

        var btnState = this._openGroupState(4);
        if (this._buttons) {
            for (var b = 0; b < this._buttons.length; b++) {
                var btn = this._buttons[b];
                var btnPop = this._popoutOffsetY[btn._keyName] || 0;
                btn.y = btn._anchorY + btnPop + buttonOffsetY(btn) + btnState.offsetY;
                btn.opacity = Math.min(btn.opacity, btnState.opacity);
                if (btnState.opacity <= 0) btn.visible = false;
                else if (!this._popoutHidden[btn._keyName]) btn.visible = true;
            }
        }

        var hudState = this._openGroupState(5);
        var arrows = [this._leftArrow, this._rightArrow];
        for (var a = 0; a < arrows.length; a++) {
            if (!arrows[a]) continue;
            arrows[a].y += hudState.offsetY;
            arrows[a].opacity = Math.min(arrows[a].opacity, hudState.opacity);
            arrows[a].visible = hudState.opacity > 0;
        }

        // Snake travels with its focus group (S18) and focus lift.
        if (this._snakeSprite && this._snakeSprite.visible) {
            var snakeGroup = 5;
            if (focusKey === 'status') snakeGroup = 0;
            else if (focusKey === 'formation') snakeGroup = 1;
            else if (focusKey === 'grid') snakeGroup = 2;
            else if (focusKey === 'pixie' || focusKey === 'item') snakeGroup = 3;
            else if (focusKey.indexOf('btn_') === 0) snakeGroup = 4;
            var snakeState = this._openGroupState(snakeGroup);
            this._snakeSprite.y = this._snakeSprite._targetY -
                (this._snakeSprite._contourPad || 0) +
                snakeState.offsetY - HOVER_LIFT_Y;
            this._snakeSprite.x = this._snakeSprite._targetX -
                (this._snakeSprite._contourPad || 0) +
                (snakeGroup <= 3 ? tabOffsetX : 0);
            this._snakeSprite.opacity = snakeState.opacity;
        }

        // S18 banner travel/fade instead of instant visibility. Real
        // sub-views own their full-screen presentation and must not show
        // the stale phase banner; only Config/Save stubs use it.
        var bannerTarget = (this._activeSubPanel === 'config' ||
            this._activeSubPanel === 'save') ? 1 : 0;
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
    };

    // ================================================================
    // Window Pop-Out / Pop-In & Contextual Dimming
    // ================================================================
    Scene_PartyMenu.prototype._isTargetPoppedOut = function(key) {
        if (!this._activeSubPanel) return false;
        if (key === 'status' && this._activeSubPanel === 'status') return true;
        if (key === 'grid' && this._activeSubPanel === 'grid') return true;
        if (key === 'pixie' && this._activeSubPanel === 'pixie') return true;
        if (key === 'item' && this._activeSubPanel === 'item') return true;
        if (key === 'btn_skills' && this._activeSubPanel === 'skills') return true;
        if (key === 'btn_config' && this._activeSubPanel === 'config') return true;
        if (key === 'btn_save' && this._activeSubPanel === 'save') return true;
        return false;
    };

    Scene_PartyMenu.prototype._updateWindowPopoutsAndDimming = function() {
        var keys = ['status', 'grid', 'pixie', 'item', 'btn_skills', 'btn_config', 'btn_save'];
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
            var easedPop = DC.motion.easeOutCubic(cur);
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
        this._tabSlideDir = delta > 0 ? 1 : -1;
        this._tabSlideFrames = TIME_STANDARD_FRAMES;
        DC.audio.hover();
        this._refreshAll();
    };

    Scene_PartyMenu.prototype._handleWheelScroll = function(dir) {
        if (this._activeSubPanel) return;
        if (this._formationDrag || this._formationCarry != null) return;
        var list = this._partyMembers();
        if (list.length > 1) {
            this._tabIndex = (this._tabIndex + dir + list.length) % list.length;
            this._tabSlideDir = dir > 0 ? 1 : -1;
            this._tabSlideFrames = TIME_STANDARD_FRAMES;
            DC.audio.hover();
            this._refreshAll();
        }
    };

    Scene_PartyMenu.prototype._refreshAll = function() {
        this._refreshStatusWindow();
        this._refreshFormation();
        this._refreshGridPreview();
        if (this._pixieBlock) this._pixieBlock.syncFromCore(false);
        this._refreshItemPreview();
        this._refreshSubPanelBanner();
    };

    // ================================================================
    // Formation block: depth-staggered actor column, drag reorder.
    // Slot order top->bottom = I, II, III (I most targetable; enemy
    // formation targeting weights slot #1 highest). Commits through
    // $gameParty.setFormation (BattleEngine slot API), preserving
    // party order and current tab identity.
    // ================================================================
    Scene_PartyMenu.prototype._formationMembers = function() {
        if ($gameParty && $gameParty.formationMembers) {
            return $gameParty.formationMembers().filter(function(a) {
                return !!a;
            });
        }
        return this._partyMembers();
    };

    // Mini portrait only: $portrait:<name> -> img/faces/<name>_mini.png;
    // no tag -> img/faces/actor<id>_mini.png. Missing mini returns a
    // zero-width bitmap and _applyFormationPortrait hides the sprite;
    // the frame still renders. No full-portrait/actor1 fallback.
    Scene_PartyMenu.prototype._resolveFormationPortrait = function(actor) {
        if (!actor) return null;
        var name = 'actor' + (actor.actorId ? actor.actorId() : 1);
        var dataActor = actor.actor ? actor.actor() : null;
        var note = dataActor && dataActor.note ? String(dataActor.note) : '';
        var match = note.match(/\$portrait\s*:\s*([^\s\r\n<>,]+)/i);
        if (match && match[1]) name = match[1].replace(/\.png$/i, '').trim();
        return DC.skin.load(FACE_DIR, name + '_mini');
    };

    Scene_PartyMenu.prototype._createFormationContent = function(left) {
        this._formationContent = new Sprite();
        this._formationContent._anchorX = left;
        this._formationContent._anchorY = TOP_Y;
        this._formationContent.x = left;
        this._formationContent.y = TOP_Y;
        this._contentRoot.addChild(this._formationContent);

        this._formationLabelBmp = new Bitmap(FORMATION_W, FORMATION_LABEL_H + LABEL_TOP_Y);
        this._formationLabelSpr = new Sprite(this._formationLabelBmp);
        this._formationContent.addChild(this._formationLabelSpr);

        // Insertion line shown while dragging/carrying.
        this._formationInsertSpr = new Sprite(new Bitmap(FORMATION_ROW_W, 3));
        this._formationInsertSpr.bitmap.fillRect(0, 0, FORMATION_ROW_W, 3,
            '#f7b643');
        this._formationInsertSpr.visible = false;
        this._formationContent.addChild(this._formationInsertSpr);
    };

    Scene_PartyMenu.prototype._formationRowPitch = function(count) {
        var areaH = FORMATION_H - FORMATION_LABEL_H - 8;
        return Math.floor(areaH / Math.max(1, count));
    };

    // Row height compresses at four members so rows never overlap
    // each other or the label band (audit 3.2).
    Scene_PartyMenu.prototype._formationRowH = function(count) {
        return Math.min(FORMATION_ROW_H,
            this._formationRowPitch(count) - 4);
    };

    Scene_PartyMenu.prototype._formationStaggerX = function(count) {
        return count >= 4 ? 14 : FORMATION_STAGGER_X;
    };

    // Target position (content-local) for a slot index: depth
    // stagger offsets each lower row right; portrait/diamond shrink
    // and plate darkens with depth in _refreshFormation.
    Scene_PartyMenu.prototype._formationSlotPos = function(slot, count) {
        var pitch = this._formationRowPitch(count);
        return {
            x: 12 + slot * this._formationStaggerX(count),
            y: FORMATION_LABEL_H + slot * pitch +
                Math.floor((pitch - this._formationRowH(count)) * 0.5)
        };
    };

    Scene_PartyMenu.prototype._makeFormationRow = function(actor) {
        var row = new Sprite();
        row._actorId = actor.actorId();
        row._plateBmp = new Bitmap(FORMATION_ROW_W, FORMATION_ROW_H);
        row._plateSpr = new Sprite(row._plateBmp);
        row.addChild(row._plateSpr);
        // No shadow plate: OP removed the black background behind
        // icon + frame in every state, including drag/carry lift
        // (audit 4.2), and the yellow lines around icon/frame.
        // Lift reads through scale and the insertion line instead.
        // empty_icon_frame_mini (48x48, img/shared/) behind the actor icon.
        row._frameSpr = new Sprite(loadUiBitmap('empty_icon_frame_mini'));
        row.addChild(row._frameSpr);
        row._portraitSpr = new Sprite();
        row.addChild(row._portraitSpr);
        row._miniGaugeSpr = DC.gauge.createMini(actor);
        row.addChild(row._miniGaugeSpr);
        row._diamondSpr = new Sprite();
        row._diamondSpr.anchor.x = 0.5;
        row._diamondSpr.anchor.y = 0.5;
        row.addChild(row._diamondSpr);
        row._targetX = 0;
        row._targetY = 0;
        row._slot = -1;
        row._anim = null; // fall-into-place animation state
        return row;
    };

    Scene_PartyMenu.prototype._refreshFormation = function() {
        if (!this._formationContent) return;
        var members = this._formationMembers();
        if (!this._formationDrag && this._formationCarry == null) {
            this._formationOrder = members.map(function(a) {
                return a.actorId();
            });
            this._formationPreview = null;
        }
        var order = this._formationPreview || this._formationOrder;
        var count = order.length;
        this._formationCursor = Math.max(0, Math.min(
            this._formationCursor, Math.max(0, count - 1)));

        // Label at top, normalized with status/relic labels.
        var lb = this._formationLabelBmp;
        lb.clear();
        lb.fontSize = LABEL_FONT_SIZE;
        lb.textColor = this._currentFocusKey() === 'formation' ?
            '#f7b643' : '#e2f4e8';
        lb.drawText('Formation', LABEL_INDENT_X, LABEL_TOP_Y,
            FORMATION_W - LABEL_INDENT_X, LABEL_H, 'left');
        lb._setDirty();

        var byId = {};
        var i, actor;
        for (i = 0; i < members.length; i++) {
            byId[members[i].actorId()] = members[i];
        }
        // Drop rows for departed members.
        for (var id in this._formationRowsById) {
            if (!byId[id]) {
                this._formationContent.removeChild(
                    this._formationRowsById[id]);
                delete this._formationRowsById[id];
            }
        }
        var active = this.currentActor();
        var numerals = ['I', 'II', 'III', 'IV'];
        for (i = 0; i < count; i++) {
            actor = byId[order[i]];
            if (!actor) continue;
            var row = this._formationRowsById[order[i]];
            if (!row) {
                row = this._makeFormationRow(actor);
                this._formationRowsById[order[i]] = row;
                this._formationContent.addChild(row);
                var p0 = this._formationSlotPos(i, count);
                row.x = p0.x;
                row.y = p0.y;
            }
            var prevSlot = row._slot;
            row._slot = i;
            var pos = this._formationSlotPos(i, count);
            if ((pos.x !== row._targetX || pos.y !== row._targetY) &&
                    prevSlot >= 0 &&
                    !(this._formationDrag &&
                      this._formationDrag.actorId === row._actorId)) {
                this._startFormationFall(row, pos, i);
            }
            row._targetX = pos.x;
            row._targetY = pos.y;
            var isActive = active && actor.actorId() === active.actorId();
            var depth = i; // 0 front .. deeper = smaller/darker
            var rowH = this._formationRowH(count);
            // No plate background and no yellow lines around
            // icon/frame (cursor bars and drag/carry outline
            // removed per OP): icon + frame render directly on
            // the tinted block skin. Plate bitmap carries only
            // the current-actor indicator bar.
            var plate = row._plateBmp;
            plate.clear();
            if (isActive) {
                plate.fillRect(0, 0, 3, rowH, '#f7b643');
            }
            plate._setDirty();
            // Framed actor icon depth-staggers as one unit: frame
            // and portrait share the slot x offset (row position),
            // the +2px/depth y step (matching the diamond), the
            // pSize shrink, and the row opacity darkening below.
            var baseIcon = Math.min(48, rowH - 6);
            var pSize = Math.max(30, baseIcon - depth * 3);
            row._portraitBmp = this._resolveFormationPortrait(actor);
            // Portrait mini and frame mini are the same native
            // size (48x48): portrait renders at frame size, no
            // inset (OP order 2026-12-23).
            row._portraitSize = pSize;
            this._applyFormationPortrait(row);
            var iconX = 40;
            // Top-aligned icon leaves a clear band under the frame
            // for the mini gauge (stars + HP); centered icon put the
            // gauge under the frame/next row and it read as absent.
            var iconY = depth * 2;
            row._frameSpr.x = iconX;
            row._frameSpr.y = iconY;
            row._frameSpr.scale.x = pSize / 48;
            row._frameSpr.scale.y = pSize / 48;
            row._frameSpr.opacity = 255;
            row._portraitSpr.opacity = 255;
            row._portraitSpr.x = iconX +
                Math.floor((pSize - row._portraitSize) / 2);
            row._portraitSpr.y = iconY +
                Math.floor((pSize - row._portraitSize) / 2);
            // Roman numeral diamond LEFT of the icon, depth-staggered
            // with its row: smaller and lower as depth increases.
            var dSize = Math.max(22, 30 - depth * 2 -
                (count >= 4 ? 3 : 0));
            row._diamondSpr.bitmap = DC.diamond.queueBitmap(dSize,
                numerals[i] || String(i + 1));
            row._diamondSpr.setFrame(0, 0, dSize, dSize);
            row._diamondSpr.x = 20;
            row._diamondSpr.y = Math.floor(rowH / 2) + depth * 2;
            row._miniGaugeSpr._miniActor = actor;
            row._miniGaugeSpr.x = 21;
            row._miniGaugeSpr.y = iconY + pSize + 1;
            row._miniGaugeSpr.visible = true;
            row._miniGaugeSpr.opacity = 255;
            row._miniGaugeSpr.refreshMini();
            row.opacity = 255 - depth * 18;
            this._applyFormationRowTone(row);
        }
        // Insertion line follows preview slot of dragged/carried row.
        var focusId = this._formationDrag ? this._formationDrag.actorId :
            this._formationCarry;
        if (focusId != null && this._formationPreview) {
            var slot = this._formationPreview.indexOf(focusId);
            var lp = this._formationSlotPos(Math.max(0, slot), count);
            this._formationInsertSpr.x = lp.x;
            this._formationInsertSpr.y = lp.y - 3;
            this._formationInsertSpr.visible = true;
        } else {
            this._formationInsertSpr.visible = false;
        }
    };

    Scene_PartyMenu.prototype._applyFormationPortrait = function(row) {
        var bmp = row._portraitBmp;
        if (!bmp || !bmp.isReady() || bmp.width <= 0) {
            row._portraitSpr.visible = false;
            return;
        }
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
        var parts = [row._plateSpr, row._frameSpr, row._portraitSpr,
            row._diamondSpr];
        for (var i = 0; i < parts.length; i++) {
            if (parts[i]) DC.state.setTone(parts[i], tone);
        }
    };

    Scene_PartyMenu.prototype._updateFormationRows = function() {
        if (!this._formationContent) return;
        if (!this._miniGaugeAssetsReady && DC.gauge.miniAssetsReady()) {
            this._miniGaugeAssetsReady = true;
            for (var gid in this._formationRowsById) {
                var grow = this._formationRowsById[gid];
                if (grow._miniGaugeSpr) grow._miniGaugeSpr.refreshMini();
            }
        }
        for (var id in this._formationRowsById) {
            var row = this._formationRowsById[id];
            if (row._portraitBmp && !row._portraitSpr.visible) {
                this._applyFormationPortrait(row);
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
            } else {
                // Ease-out slide to slot (S1/S3 settle).
                row.x += (row._targetX - row.x) * 0.35;
                row.y += (row._targetY - row.y) * 0.35;
                if (Math.abs(row._targetX - row.x) < 0.5) row.x = row._targetX;
                if (Math.abs(row._targetY - row.y) < 0.5) row.y = row._targetY;
            }
            var targetScale = (this._formationCarry === row._actorId) ?
                1.05 : 1;
            row.scale.x += (targetScale - row.scale.x) * 0.35;
            row.scale.y = row.scale.x;
        }
    };

    Scene_PartyMenu.prototype._formationRowAt = function(px, py) {
        var b = this._panelBounds.formation;
        if (!b) return -1;
        var order = this._formationPreview || this._formationOrder;
        for (var i = 0; i < order.length; i++) {
            var row = this._formationRowsById[order[i]];
            if (!row) continue;
            var rx = b.x + row.x;
            var ry = b.y + row.y;
            if (px >= rx && px <= rx + FORMATION_ROW_W &&
                    py >= ry && py <= ry + this._formationRowH(order.length)) {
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
        this._formationContent.addChild(this._formationInsertSpr);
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
        var relY = my - b.y - FORMATION_LABEL_H;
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
                // Plain click: select that actor tab, no reorder.
                this._formationDrag = null;
                this._formationPreview = null;
                if (row) {
                    row.scale.x = 1;
                    row.scale.y = 1;
                }
                this._selectFormationActorTab(drag.actorId);
                this._refreshAll();
            } else if (inside) {
                this._commitFormationReorder();
            } else {
                this._cancelFormationReorder();
            }
        }
    };

    Scene_PartyMenu.prototype._selectFormationActorTab = function(actorId) {
        var members = this._partyMembers();
        for (var i = 0; i < members.length; i++) {
            if (members[i].actorId() === actorId) {
                if (i !== this._tabIndex) {
                    this._tabSlideDir = i > this._tabIndex ? 1 : -1;
                    this._tabSlideFrames = TIME_STANDARD_FRAMES;
                }
                this._tabIndex = i;
                DC.audio.hover();
                return;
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

    Scene_PartyMenu.prototype._refreshStatusWindow = function() {
        var bmp = this._statusContentBmp;
        bmp.clear();

        var members = this._partyMembers();
        var activeActor = this.currentActor();
        var focusKey = this._currentFocusKey();

        bmp.fontSize = LABEL_FONT_SIZE;
        bmp.textColor = focusKey === 'status' ? '#f7b643' : '#dde3f6';
        bmp.drawText(activeActor ? ('Tab: ' + activeActor.name()) : 'No Party',
            LABEL_INDENT_X - 12, LABEL_TOP_Y - 8, bmp.width - 8, LABEL_H, 'left');

        var rowCount = Math.max(1, members.length);
        var areaTop = 30;
        var rowH = Math.floor((bmp.height - areaTop) / rowCount);

        for (var i = 0; i < members.length; i++) {
            var act = members[i];
            var isSelected = activeActor && act.actorId() === activeActor.actorId();
            var ry = areaTop + i * rowH;

            bmp.fillRect(2, ry + 2, bmp.width - 4, Math.max(20, rowH - 4),
                         isSelected ? 'rgba(247,182,67,0.14)' : 'rgba(38,44,73,0.45)');
            if (isSelected) {
                bmp.fillRect(2, ry + 2, 3, Math.max(20, rowH - 4), '#f7b643');
            }

            bmp.fontSize = 14;
            bmp.textColor = isSelected ? '#f4f4f4' : '#7f99ad';
            bmp.drawText(act.name(), 10, ry + 4, 180, 20, 'left');

            bmp.fontSize = 13;
            bmp.textColor = isSelected ? '#f7b643' : '#718aa0';
            bmp.drawText('Lv.' + act.level, 196, ry + 4, 56, 20, 'left');

            DC.gauge.drawMini(bmp, 11, ry + 26, act);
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

        // Label inside the inner piece, 8px pad. Points in yellow.
        bmp.fontSize = LABEL_FONT_SIZE;
        var labelColor = focusKey === 'grid' ? '#f7b643' : '#dde3f6';
        var lx = 8;
        var ly = 6;
        bmp.textColor = labelColor;
        bmp.drawText('Relic Grid (', lx, ly, bmp.width, LABEL_H, 'left');
        var prefixW = DC.text.width('Relic Grid (', LABEL_FONT_SIZE);
        bmp.textColor = '#f7b643';
        bmp.drawText(String(pts), lx + prefixW, ly, bmp.width,
            LABEL_H, 'left');
        var ptsW = DC.text.width(String(pts), LABEL_FONT_SIZE);
        bmp.textColor = labelColor;
        bmp.drawText(')', lx + prefixW + ptsW, ly, bmp.width,
            LABEL_H, 'left');

        // Board below the label row inside the inner rect: largest
        // integer cell that fits (20x20 at 9px = 180px board).
        var boardTop = ly + LABEL_H + 4;
        var cellPx = Math.max(4, Math.floor(Math.min(bmp.width,
            bmp.height - boardTop) / size));
        var gridW = size * cellPx;
        var gridH = size * cellPx;
        var gx = Math.floor((bmp.width - gridW) * 0.5);
        var gy = boardTop + Math.max(0,
            Math.floor((bmp.height - boardTop - gridH) * 0.5));

        for (var r = 0; r < size; r++) {
            for (var c = 0; c < size; c++) {
                var cell = state ? state.cells[r][c] : null;
                var unlocked = cell ? cell.unlocked : false;
                var occ = cell ? cell.occupantId : null;
                var fixedId = cell ? cell.fixedRelicId : null;

                var color = 'rgba(41,53,108,0.55)';
                if (occ) {
                    color = '#f7b643';
                } else if (fixedId && unlocked) {
                    color = '#49d078';
                } else if (fixedId && !unlocked) {
                    color = 'rgba(73,208,120,0.30)';
                } else if (unlocked) {
                    color = 'rgba(135,199,250,0.65)';
                }

                bmp.fillRect(gx + c * cellPx, gy + r * cellPx, cellPx - 1, cellPx - 1, color);
            }
        }
        bmp._setDirty();
    };

    Scene_PartyMenu.prototype._refreshItemPreview = function() {
        var bmp = this._itemPreviewBmp;
        bmp.clear();
        if (this._itemPreviewCoinContainer) {
            while (this._itemPreviewCoinContainer.children.length > 0) {
                this._itemPreviewCoinContainer.removeChildAt(0);
            }
        }
        this._itemPreviewCoinSprites = [];

        var iconSize = ITEM_PREVIEW_ICON_SIZE;
        var gap = ITEM_PREVIEW_GAP;
        var pitch = iconSize + gap;
        var startX = ITEM_PREVIEW_PAD_X;
        var startY = ITEM_PREVIEW_PAD_Y;
        var maxCols = Math.max(1, Math.floor((bmp.width - startX * 2 + gap) / pitch));
        var maxRows = Math.max(1, Math.floor((bmp.height - startY - ITEM_PREVIEW_PAD_Y + gap) / pitch));
        var iconSet = ImageManager.loadSystem('IconSet');

        // 99-capped stacks, party inventory only, gold stacks after
        // the last item stack (DoctrineCore.inventory). Preview has
        // fixed capacity and no scroll; ItemSubView scrolls to any
        // stacks beyond this block. Limit avoids building every
        // stack of a huge gold total for a fixed-size preview.
        var entries = DC.inventory.entries({
            limit: maxCols * maxRows
        });
        this._itemPreviewEntries = entries;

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
                var coinReady = !!(this._coinBmp &&
                    this._coinBmp.isReady() && this._coinBmp.width > 0);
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

            bmp.blt(DC.cache.bitmap('partyItemPreviewPlate', iconSize, iconSize,
                function(plate) {
                    plate.fillRect(0, 0, iconSize, iconSize, 'rgba(244,244,244,0.08)');
                }), 0, 0, iconSize, iconSize, ix, iy);
            if (iconSet && iconSet.isReady() && it.iconIndex > 0) {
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
                this._currentFocusKey() === 'item') ? HOVER_TONE : 0);
        // Canvas grayscale targets are collected by node identity;
        // rebuilt coin cells must join the settled subview gray set.
        if (this._subViewGrayAmount > 0 && this._contentRoot) {
            this._contentRoot._doctrineDesatAmount = null;
        }
    };

    Scene_PartyMenu.prototype._refreshSubPanelBanner = function() {
        if (!this._subPanelBanner) return;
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
    Scene_PartyMenu.prototype._getFocusBounds = function() {
        var key = this._currentFocusKey();
        if (key === 'status') return this._panelBounds.status;
        if (key === 'formation') return this._panelBounds.formation;
        if (key === 'grid')   return this._panelBounds.grid;
        if (key === 'pixie')  return this._panelBounds.pixie;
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
        var bh = (btn ? btn._btnH : 36) * (btn && btn.scale ? btn.scale.y : 1);
        var bx = btn ? btn.x : 0;
        var by = btn ? btn.y : 0;
        return { x: bx, y: by, w: bw, h: bh };
    };

    Scene_PartyMenu.prototype._getFocusTarget = function(key) {
        if (key === 'status') return this._statusPanel;
        if (key === 'formation') return this._formationPanel;
        if (key === 'grid') return this._gridPanel;
        if (key === 'pixie') return this._pixiePanel;
        if (key === 'item') return this._itemPanel;
        if (key === 'arrow_left') return this._leftArrow;
        if (key === 'arrow_right') return this._rightArrow;
        return this._findButtonByKey(key) || this._buttons[0] || null;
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

        var panelKeys = ['status', 'formation', 'grid', 'pixie', 'item'];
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
        if (key === 'formation') return 'Formation · Drag to reorder';
        if (key === 'grid') return name + ' · Relic Grid';
        if (key === 'pixie') return this._pixieBlock ? this._pixieBlock.tooltipText() : 'Pixie · Elemental Allocation';
        if (key === 'item') return 'Inventory · Items';
        if (key === 'arrow_left') return 'Previous Member';
        if (key === 'arrow_right') return 'Next Member';
        if (key === 'btn_skills') return name + ' · Skills';
        if (key === 'btn_config') return 'Config';
        if (key === 'btn_save') return 'Save Game';
        if (key === 'btn_exit') return 'Return to Field';
        return '';
    };

    Scene_PartyMenu.prototype._updateHoverTooltip = function() {
        if (this._activeSubPanel) {
            this._resetHoverTooltip();
            return;
        }
        var pos = this._getCursorXY();
        // Hovered preview gold shows its description instead of
        // the generic inventory tooltip.
        if (this._previewGoldHoverActive() &&
                this._previewGoldCellAt(pos.x, pos.y)) {
            var goldKey = 'gold_preview_' +
                this._previewGoldHoverIndex;
            if (DC.pointer.consumeMoved()) {
                this._hoverKey = goldKey;
                this._resetHoverTooltip();
                return;
            }
            this._hoverKey = goldKey;
            var goldShown = this._tooltipSpr.updateHover(goldKey,
                'Gold · ' + GOLD_DESCRIPTION, pos.x, pos.y);
            if (goldShown) {
                this._tooltipOpacity = Math.min(255,
                    this._tooltipOpacity + 255 / TIME_FAST_FRAMES);
                this._tooltipSpr.opacity =
                    Math.round(this._tooltipOpacity);
            }
            return;
        }
        var hovered = this._hitTestAt(pos.x, pos.y);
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
        var shown = this._tooltipSpr.updateHover(hovered,
            this._formatTooltipText(hovered), pos.x, pos.y);
        if (shown) {
            this._tooltipOpacity = Math.min(255,
                this._tooltipOpacity + 255 / TIME_FAST_FRAMES);
            this._tooltipSpr.opacity = Math.round(this._tooltipOpacity);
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

        if (this._formationDrag) {
            this._updateFormationDrag(mx, my);
            return;
        }
        // Gesture exclusivity (audit 4.4): keyboard carry owns input;
        // mouse hover/click cannot move focus or open subviews.
        if (this._formationCarry != null) return;

        if (moved) {
            var hovered = this._hitTestAt(mx, my);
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
            var clicked = this._hitTestAt(mx, my);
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

        spr.bitmap = srcBmp;
        spr.setFrame(0, 0, sw, sh);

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
            b.opacity = Math.min(b._enabled ? (focused ? 255 : 225) : 112, popOp);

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
            } else {
                b.x = b._anchorX;
            }
        }
    };

    Scene_PartyMenu.prototype._updateSnakeCursor = function() {
        var key = this._currentFocusKey();
        if (this._activeSubPanel || this._isTargetPoppedOut(key)) {
            this._snakeSprite.hide();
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
            b = {
                x: this._itemPreviewSpr._anchorX + goldCell.x - half,
                y: this._itemPreviewSpr._anchorY + goldCell.y - half,
                w: ITEM_PREVIEW_ICON_SIZE,
                h: ITEM_PREVIEW_ICON_SIZE
            };
            if (!this._snakeGoldMode) {
                this._snakeGoldMode = true;
                this._snakeSprite.setSize(SNAKE_THICKNESS,
                    GOLD_SNAKE_LENGTH);
                this._snakeSprite.setOptions({
                    speed: GOLD_SNAKE_SPEED
                });
            }
        } else if (this._snakeGoldMode) {
            this._snakeGoldMode = false;
            this._snakeSprite.setSize(SNAKE_THICKNESS, SNAKE_LENGTH);
            this._snakeSprite.setOptions({ speed: SNAKE_SPEED });
        }
        var snap = !this._snakeRect.init;
        this._snakeRect.x = b.x;
        this._snakeRect.y = b.y;
        this._snakeRect.w = b.w;
        this._snakeRect.h = b.h;
        this._snakeRect.init = true;

        var targetRgb = (key.indexOf('btn_') === 0) ? SNAKE_ACCENT_RGB : SNAKE_HEAD_RGB;
        this._curSnakeRgb.r += (targetRgb.r - this._curSnakeRgb.r) * COLOR_LERP_SPD;
        this._curSnakeRgb.g += (targetRgb.g - this._curSnakeRgb.g) * COLOR_LERP_SPD;
        this._curSnakeRgb.b += (targetRgb.b - this._curSnakeRgb.b) * COLOR_LERP_SPD;
        this._snakeSprite.setColors(this._curSnakeRgb,
            DC.state.desaturateRgb(this._curSnakeRgb, SNAKE_TAIL_DESAT, SNAKE_TAIL_DARKEN));
        this._snakeSprite.opacity = 255;
        this._snakeSprite.showRect(b.x, b.y, b.w, b.h, true,
            goldCell || this._getFocusTarget(key));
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
        // no grayscale/dim presentation remains on the paper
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
        if (!active && amount <= 0 && !this._subViewGrayAttached) return;
        var foreground = [];
        if (this._itemSubView && this._itemSubView._root) foreground.push(this._itemSubView._root);
        if (this._skillsSubView && this._skillsSubView._rootLayer) foreground.push(this._skillsSubView._rootLayer);
        if (this._statusSubView && this._statusSubView._rootLayer) foreground.push(this._statusSubView._rootLayer);
        var anyAttached = false;
        for (var i = 0; i < this.children.length; i++) {
            var child = this.children[i];
            if (!child || foreground.indexOf(child) >= 0) continue;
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