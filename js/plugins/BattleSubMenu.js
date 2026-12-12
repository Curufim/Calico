/*:
 * @plugindesc v1.6 Sprite-based 9-slice battle submenus (Magic, Special, Items) with element frame/icons, dynamic grid sizing, chasing two-snake selection border, and category use SE.
 * @author
 *
 * @param Image Directory
 * @desc Folder path for submenu sprites (with trailing slash).
 * @default img/battle/
 *
 * @param Dim Opacity
 * @desc Background dim overlay opacity (0-255) while submenu is open.
 * @default 135
 *
 * @param Special SE
 * @desc SE filename (audio/se/) played when confirming a Special skill. Leave empty for none.
 * @default
 *
 * @param Fire SE
 * @desc SE filename (audio/se/) played when confirming a Fire skill. Leave empty for none.
 * @default
 *
 * @param Water SE
 * @desc SE filename (audio/se/) played when confirming a Water skill. Leave empty for none.
 * @default
 *
 * @param Air SE
 * @desc SE filename (audio/se/) played when confirming a Air skill. Leave empty for none.
 * @default
 *
 * @param Earth SE
 * @desc SE filename (audio/se/) played when confirming a Earth skill. Leave empty for none.
 * @default
 *
 * @param Item SE
 * @desc SE filename (audio/se/) played when confirming an Item. Leave empty for none.
 * @default
 *
 * @param Physical SE
 * @desc SE filename (audio/se/) played when confirming a Physical skill. Leave empty for none.
 * @default
 *
 * @help
 * BattleSubMenu.js
 * ================
 * Load AFTER BattleUI.js (and before or after BattleTarget.js).
 *
 * REQUIRED SPRITES (in img/battle/ by default):
 *   window_main.png        - 96x96 px (32x32 corners, 32x32 edges, 32x32 center)
 *   window_description.png - 96x96 px (32x32 corners, 32x32 edges, 32x32 center)
 *   element_frame.png      - 32x37 px
 *   element_fire.png       - 32x32 px
 *   element_air.png        - 32x32 px
 *   element_water.png      - 32x32 px
 *   element_earth.png      - 32x32 px
 *   element_physical.png   - 32x32 px
 *   element_special.png    - 32x32 px
 *   element_item.png       - 32x32 px
 *
 * NOTE TAGS:
 *   $special, $lb:1..3, $fire, $water, $air, $earth, $physical, $item
 */
(function() {
    'use strict';

    var params = PluginManager.parameters('BattleSubMenu');
    var IMG_DIR     = String(params['Image Directory'] || 'img/battle/');
    var DIM_OPACITY = Math.max(0, Math.min(255, Number(params['Dim Opacity'] != null ? params['Dim Opacity'] : 135)));

    var USE_SE_BY_CATEGORY = {
        special:  String(params['Special SE']  || ''),
        fire:     String(params['Fire SE']     || ''),
        water:    String(params['Water SE']    || ''),
        air:      String(params['Air SE']      || ''),
        earth:    String(params['Earth SE']    || ''),
        item:     String(params['Item SE']     || ''),
        physical: String(params['Physical SE'] || '')
    };

    // ================================================================
    // CUSTOMIZATION — Layout, Offsets, Badge, Grid, Snakes & Motion
    // ================================================================
    // 9-Slice Sheet Setup
    var SLICE_SHEET_SIZE      = 96;
    var CORNER_SIZE           = 32;

    // Window Sizes & Positioning
    var PANEL_WIDTH           = 560;      // Main window width in px
    var DESC_WIDTH_RATIO      = 0.80;     // Description window width (~80% of main window)
    var DESC_HEIGHT           = 76;       // Description window height in px
    var DESC_TEXT_PAD_X       = 10;       // Extra horizontal padding past the 32px corner border
    var DESC_TEXT_PAD_Y       = 16;       // Vertical padding inside description window
    var DESC_LINE_H           = 18;       // Line height for description text
    var BADGE_CLEARANCE_Y     = 2;        // Gap (px) above and below element_frame
    var VERTICAL_OFFSET_Y     = -80;      // Shift whole submenu up (-80) or down (+Y)
    var HORIZONTAL_OFFSET_X   = 0;        // Optional horizontal offset from screen center

    // Typography — Font Sizes & Text X/Y Offsets
    var FONT_SIZE_ENTRY_NAME  = 15;       // Skill / item name in cell (13-15 range)
    var FONT_SIZE_COST        = 14;       // MP / Star / item count label (13-15 range)
    var FONT_SIZE_EMPTY       = 14;       // Empty slot label (13-15 range)
    var FONT_SIZE_DESC        = 14;       // Description lines (13-15 range)
    var FONT_SIZE_SCROLL_HINT = 13;       // Scroll indicator text (13-15 range)
    var TEXT_OUTLINE_WIDTH    = 2;        // Proportional outline thickness for 13-15px text

    var ENTRY_NAME_OFFSET_X   = 14;       // Horizontal offset from left edge of cell
    var ENTRY_NAME_OFFSET_Y   = 0;        // Fine-tune vertical offset inside cell
    var COST_TEXT_OFFSET_X    = -8;       // Horizontal offset from right cost box edge
    var COST_TEXT_OFFSET_Y    = 0;        // Fine-tune vertical offset inside cell
    var EMPTY_TEXT_OFFSET_X   = 0;        // Horizontal offset for empty slot text
    var EMPTY_TEXT_OFFSET_Y   = 0;        // Fine-tune vertical offset for empty slot text
    var DESC_TEXT_OFFSET_X    = 1;        // Horizontal offset inside description text bitmap
    var DESC_TEXT_OFFSET_Y    = 0;        // Fine-tune vertical offset per description line
    var SCROLL_HINT_OFFSET_X  = -138;     // X offset relative to PANEL_WIDTH
    var SCROLL_HINT_OFFSET_Y  = -22;      // Y offset relative to mainY + _curMainH

    // Grid & Auto-Scaling Rules
    var CELL_COLS             = 2;        // Columns (e.g. 3 skills -> 2 rows x 2 cols)
    var MAX_VISIBLE_ROWS      = 4;        // Max rows shown before vertical scrolling
    var CELL_HEIGHT           = 42;       // Individual option row height in px
    var CELL_GAP_X            = 12;       // Horizontal spacing between columns
    var CELL_GAP_Y            = 8;        // Vertical spacing between rows
    var MAIN_PAD_X            = 26;       // Horizontal inner padding inside main window
    var MAIN_PAD_Y            = 22;       // Vertical inner padding inside main window

    // Element Frame & Icon Sizing
    var ELEMENT_FRAME_W       = 32;
    var ELEMENT_FRAME_H       = 37;
    var ELEMENT_ICON_W        = 32;
    var ELEMENT_ICON_H        = 32;
    var ELEMENT_ICON_OFFSET_X = 1;        // Fine-tune horizontal icon centering inside frame
    var ELEMENT_ICON_OFFSET_Y = -1;       // Fine-tune vertical icon centering inside frame

    // Selection Snake Border & Animation Tuning
    var OPEN_FADE_SPEED       = 0.24;     // Open transition speed (0..1)
    var WINDOW_RESIZE_SPEED   = 0.35;     // Main window height lerp speed (0..1)
    var CURSOR_GLIDE_SPD      = 0.36;     // Selection border glide speed (0..1)
    var COLOR_LERP_SPD        = 0.26;     // Border color transition speed (0..1)
    var SELECTION_PAD         = 4;        // Outward padding around cell for selection border
    var SNAKE_THICKNESS       = 2;        // 2 px thick chasing snake border
    var SNAKE_LENGTH          = 64;       // Trail length in px along the perimeter
    var SNAKE_SPEED           = 2.2;      // Perimeter advance speed per frame (px)
    var SNAKE_TAIL_DESAT      = 0.55;     // Desaturation amount at the tail (0..1)
    var SNAKE_TAIL_DARKEN     = 0.78;     // Slight brightness factor at the tail (0..1)
    var SNAKE_MIN_ALPHA       = 0.14;     // Minimum tail opacity
    var SNAKE_MAX_ALPHA       = 1.00;     // Head opacity

    // Category Colors & Icons
    var CATEGORY_STYLES = {
        special:  { border: '#ffd83b', icon: 'element_special',  costColor: '#ffe066' },
        fire:     { border: '#ff4238', icon: 'element_fire',     costColor: '#ff8a80' },
        water:    { border: '#3898ff', icon: 'element_water',    costColor: '#82c4ff' },
        air:      { border: '#cfd8dc', icon: 'element_air',      costColor: '#eceff1' },
        earth:    { border: '#43d668', icon: 'element_earth',    costColor: '#8cf0a5' },
        item:     { border: '#a66b38', icon: 'element_item',     costColor: '#d9a473' },
        physical: { border: '#555b64', icon: 'element_physical', costColor: '#b0b7c0' }
    };

    // ================================================================
    // Bitmap Cache & Procedural Fallbacks
    // ================================================================
    var _bmpCache = {};
    var _fallbackCache = {};

    function loadSubmenuBitmap(name) {
        if (_bmpCache[name]) return _bmpCache[name];
        var bmp = ImageManager.loadBitmap(IMG_DIR, name, 0, true);
        _bmpCache[name] = bmp;
        return bmp;
    }

    function getFallbackSliceBitmap(isDesc) {
        var key = isDesc ? 'desc' : 'main';
        if (_fallbackCache[key]) return _fallbackCache[key];
        var bmp = new Bitmap(SLICE_SHEET_SIZE, SLICE_SHEET_SIZE);
        var ctx = bmp._context;
        ctx.save();
        ctx.fillStyle = isDesc ? 'rgba(16, 20, 30, 0.92)' : 'rgba(12, 16, 24, 0.94)';
        ctx.strokeStyle = 'rgba(215, 225, 245, 0.65)';
        ctx.lineWidth = 3;
        var r = 10;
        ctx.beginPath();
        ctx.moveTo(2 + r, 2);
        ctx.lineTo(94 - r, 2);
        ctx.quadraticCurveTo(94, 2, 94, 2 + r);
        ctx.lineTo(94, 94 - r);
        ctx.quadraticCurveTo(94, 94, 94 - r, 94);
        ctx.lineTo(2 + r, 94);
        ctx.quadraticCurveTo(2, 94, 2, 94 - r);
        ctx.lineTo(2, 2 + r);
        ctx.quadraticCurveTo(2, 2, 2 + r, 2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        bmp._setDirty();
        _fallbackCache[key] = bmp;
        return bmp;
    }

    function getFallbackBadgeBitmap(w, h, color) {
        var key = w + 'x' + h + '|' + color;
        if (_fallbackCache[key]) return _fallbackCache[key];
        var bmp = new Bitmap(w, h);
        var ctx = bmp._context;
        ctx.save();
        ctx.fillStyle = 'rgba(16, 20, 30, 0.92)';
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.fillRect(1, 1, w - 2, h - 2);
        ctx.strokeRect(1, 1, w - 2, h - 2);
        ctx.restore();
        bmp._setDirty();
        _fallbackCache[key] = bmp;
        return bmp;
    }

    // ================================================================
    // Tag & Entry Resolution Helpers
    // ================================================================
    function resolveEntryCategory(obj, mode) {
        if (mode === 'item') return 'item';
        var note = (obj && obj.note) ? String(obj.note) : '';
        if (/\$special\b/i.test(note) || /\$lb:[123]/i.test(note)) return 'special';
        if (/\$fire\b/i.test(note) || /\$element:fire\b/i.test(note)) return 'fire';
        if (/\$water\b/i.test(note) || /\$element:water\b/i.test(note)) return 'water';
        if (/\$air\b/i.test(note) || /\$element:air\b/i.test(note)) return 'air';
        if (/\$earth\b/i.test(note) || /\$element:earth\b/i.test(note)) return 'earth';
        if (/\$item\b/i.test(note)) return 'item';
        if (/\$physical\b/i.test(note) || /\$element:physical\b/i.test(note)) return 'physical';
        if (mode === 'special') return 'special';
        return 'physical';
    }

    function playCategoryUseSe(category) {
        var seName = USE_SE_BY_CATEGORY[category];
        if (!seName) return;
        AudioManager.playSe({ name: seName, volume: 90, pitch: 100, pan: 0 });
    }

    function getSkillTpCost(skill) {
        if (!skill) return 0;
        if (skill.note) {
            var m = String(skill.note).match(/\$lb:([123])/i);
            if (m) return Number(m[1]) * 333;
        }
        return skill.tpCost || 0;
    }

    function isSpecialSkill(skill) {
        if (!skill) return false;
        if (skill.note && (/\$special\b/i.test(skill.note) || /\$lb:[123]/i.test(skill.note))) {
            return true;
        }
        return skill.stypeId === 2;
    }

    function hexToRgb(hex) {
        var clean = String(hex || '#ffffff').replace('#', '');
        if (clean.length !== 6) return { r: 255, g: 255, b: 255 };
        return {
            r: parseInt(clean.slice(0, 2), 16),
            g: parseInt(clean.slice(2, 4), 16),
            b: parseInt(clean.slice(4, 6), 16)
        };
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
    // Sprite_NineSliceWindow – 96x96 sheet with 32x32 corners
    // ================================================================
    function Sprite_NineSliceWindow() {
        this.initialize.apply(this, arguments);
    }
    Sprite_NineSliceWindow.prototype = Object.create(Sprite.prototype);
    Sprite_NineSliceWindow.prototype.constructor = Sprite_NineSliceWindow;

    Sprite_NineSliceWindow.prototype.initialize = function(sheetName, isDescFallback) {
        Sprite.prototype.initialize.call(this);
        this._sheetName = sheetName;
        this._isDescFallback = !!isDescFallback;
        this._srcBmp = loadSubmenuBitmap(sheetName);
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

    Sprite_NineSliceWindow.prototype.setSize = function(w, h) {
        var nw = Math.max(CORNER_SIZE * 2, Math.round(w));
        var nh = Math.max(CORNER_SIZE * 2, Math.round(h));
        if (nw !== this._winW || nh !== this._winH) {
            this._winW = nw;
            this._winH = nh;
            this._dirty = true;
        }
    };

    Sprite_NineSliceWindow.prototype._activeBitmap = function() {
        if (this._srcBmp && this._srcBmp.isReady() &&
            this._srcBmp.width >= SLICE_SHEET_SIZE && this._srcBmp.height >= SLICE_SHEET_SIZE) {
            return this._srcBmp;
        }
        return getFallbackSliceBitmap(this._isDescFallback);
    };

    Sprite_NineSliceWindow.prototype._syncSlices = function() {
        var bmp = this._activeBitmap();
        if (!bmp || !bmp.isReady()) return;

        var c = CORNER_SIZE;
        var midSrc = SLICE_SHEET_SIZE - c * 2;
        var innerW = Math.max(0, this._winW - c * 2);
        var innerH = Math.max(0, this._winH - c * 2);
        var sxScale = innerW / midSrc;
        var syScale = innerH / midSrc;

        var layout = [
            { sx: 0,      sy: 0,      x: 0,          y: 0,          scX: 1,       scY: 1 },
            { sx: c,      sy: 0,      x: c,          y: 0,          scX: sxScale, scY: 1 },
            { sx: c * 2,  sy: 0,      x: c + innerW, y: 0,          scX: 1,       scY: 1 },
            { sx: 0,      sy: c,      x: 0,          y: c,          scX: 1,       scY: syScale },
            { sx: c,      sy: c,      x: c,          y: c,          scX: sxScale, scY: syScale },
            { sx: c * 2,  sy: c,      x: c + innerW, y: c,          scX: 1,       scY: syScale },
            { sx: 0,      sy: c * 2,  x: 0,          y: c + innerH, scX: 1,       scY: 1 },
            { sx: c,      sy: c * 2,  x: c,          y: c + innerH, scX: sxScale, scY: 1 },
            { sx: c * 2,  sy: c * 2,  x: c + innerW, y: c + innerH, scX: 1,       scY: 1 }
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

    Sprite_NineSliceWindow.prototype.update = function() {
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
    // Sprite_BattleSubMenu – Complete Sprite-Driven Submenu Controller
    // ================================================================
    function Sprite_BattleSubMenu() {
        this.initialize.apply(this, arguments);
    }
    Sprite_BattleSubMenu.prototype = Object.create(Sprite.prototype);
    Sprite_BattleSubMenu.prototype.constructor = Sprite_BattleSubMenu;

    Sprite_BattleSubMenu.prototype.initialize = function() {
        Sprite.prototype.initialize.call(this);
        this.visible = false;
        this._active = false;
        this._openProgress = 0;
        this._mode = 'magic';
        this._actor = null;
        this._entries = [];
        this._index = -1;
        this._scrollRow = 0;
        this._pulseTick = 0;
        this._snakeHeadDist = 0;

        this._descW = Math.round(PANEL_WIDTH * DESC_WIDTH_RATIO);
        this._descTextLeftInset = CORNER_SIZE + DESC_TEXT_PAD_X;
        this._descTextRightInset = CORNER_SIZE + DESC_TEXT_PAD_X;
        this._badgeZoneH = BADGE_CLEARANCE_Y * 2 + ELEMENT_FRAME_H;

        this._curMainW = PANEL_WIDTH;
        this._curMainH = 140;
        this._targetMainW = PANEL_WIDTH;
        this._targetMainH = 140;

        this._selRect = { x: 0, y: 0, w: 200, h: CELL_HEIGHT, init: false };
        this._curRgb = hexToRgb(CATEGORY_STYLES.physical.border);

        this._createLayers();
    };

    Sprite_BattleSubMenu.prototype._createLayers = function() {
        var dimBmp = new Bitmap(Graphics.width, Graphics.height);
        dimBmp.fillRect(0, 0, Graphics.width, Graphics.height, '#000000');
        this._dimSprite = new Sprite(dimBmp);
        this._dimSprite.opacity = 0;
        this.addChild(this._dimSprite);

        this._root = new Sprite();
        this.addChild(this._root);

        this._descWindow = new Sprite_NineSliceWindow('window_description', true);
        this._descWindow.setSize(this._descW, DESC_HEIGHT);
        this._descWindow.visible = false;
        this._root.addChild(this._descWindow);

        var descTextW = Math.max(48, this._descW - this._descTextLeftInset - this._descTextRightInset);
        var descTextH = Math.max(20, DESC_HEIGHT - DESC_TEXT_PAD_Y * 2);
        this._descTextSprite = new Sprite(new Bitmap(descTextW + 2, descTextH));
        this._descTextSprite.visible = false;
        this._root.addChild(this._descTextSprite);

        this._mainWindow = new Sprite_NineSliceWindow('window_main', false);
        this._root.addChild(this._mainWindow);

        this._cellPool = [];
        for (var i = 0; i < CELL_COLS * MAX_VISIBLE_ROWS; i++) {
            var cell = new Sprite();
            cell._bgBmp = new Bitmap(260, CELL_HEIGHT);
            cell.bitmap = cell._bgBmp;
            this._cellPool.push(cell);
            this._root.addChild(cell);
        }

        this._selectionBorder = new Sprite();
        this._selectionBorder._bmp = new Bitmap(280, CELL_HEIGHT + SELECTION_PAD * 2);
        this._selectionBorder.bitmap = this._selectionBorder._bmp;
        this._root.addChild(this._selectionBorder);

        this._scrollHintSprite = new Sprite(new Bitmap(120, 20));
        this._root.addChild(this._scrollHintSprite);

        this._badgeContainer = new Sprite();
        this._badgeContainer.anchor.x = 0.5;
        this._badgeContainer.anchor.y = 0.5;
        this._root.addChild(this._badgeContainer);

        this._elementFrameBmp = loadSubmenuBitmap('element_frame');
        this._elementFrameSpr = new Sprite();
        this._elementFrameSpr.anchor.x = 0.5;
        this._elementFrameSpr.anchor.y = 0.5;
        this._badgeContainer.addChild(this._elementFrameSpr);

        this._elementIconSpr = new Sprite();
        this._elementIconSpr.anchor.x = 0.5;
        this._elementIconSpr.anchor.y = 0.5;
        this._elementIconSpr.x = ELEMENT_ICON_OFFSET_X;
        this._elementIconSpr.y = ELEMENT_ICON_OFFSET_Y;
        this._badgeContainer.addChild(this._elementIconSpr);
    };

    Sprite_BattleSubMenu.prototype.isOpen = function() {
        return this._active;
    };

    Sprite_BattleSubMenu.prototype.open = function() {
        this.visible = true;
    };

    Sprite_BattleSubMenu.prototype.close = function() {
        this._active = false;
        this.visible = false;
    };

    Sprite_BattleSubMenu.prototype.activate = function() {
        this._active = true;
        this.visible = true;
    };

    Sprite_BattleSubMenu.prototype.deactivate = function() {
        this._active = false;
    };

    Sprite_BattleSubMenu.prototype.setup = function(mode, actor) {
        this._mode = mode || 'magic';
        this._actor = actor || (BattleManager.actor ? BattleManager.actor() : null);
        this._entries = this._buildEntries(this._mode, this._actor);
        this._index = this._entries.length > 0 ? 0 : -1;
        this._scrollRow = 0;
        this._selRect.init = false;
        this._snakeHeadDist = 0;
        this._lastBadgeIcon = null;
        this._badgeIconLoaded = false;

        this._computeTargetDimensions();
        this._curMainW = this._targetMainW;
        this._curMainH = this._targetMainH;

        var selectedEntry = this._getSelectedEntry();
        var initStyle = selectedEntry ? CATEGORY_STYLES[selectedEntry.category] : CATEGORY_STYLES.physical;
        this._curRgb = hexToRgb(initStyle.border);

        this._active = true;
        this.visible = true;
        this._openProgress = 1.0;
        this._dimSprite.opacity = DIM_OPACITY;
        this._root.opacity = 255;
        this._root.scale.x = 1.0;
        this._root.scale.y = 1.0;

        this._applyLayoutPositions(1.0);
        this._refreshCells();
        this._refreshDescription();
        this._refreshElementBadge(true);
        this._syncSelectionBorder(true);
    };

    Sprite_BattleSubMenu.prototype._getSelectedEntry = function() {
        if (!this._entries || this._entries.length === 0 || this._index < 0) return null;
        return this._entries[this._index] || null;
    };

    Sprite_BattleSubMenu.prototype._buildEntries = function(mode, actor) {
        var list = [];
        if (mode === 'item') {
            var items = $gameParty && $gameParty.items ? $gameParty.items() : [];
            for (var i = 0; i < items.length; i++) {
                var it = items[i];
                if (!it || !it.name) continue;
                var count = $gameParty.numItems(it);
                if (count <= 0) continue;
                var usable = $gameParty.canUse ? $gameParty.canUse(it) : true;
                list.push({
                    id: it.id,
                    type: 'item',
                    obj: it,
                    name: it.name,
                    description: it.description || '',
                    costText: 'x' + count,
                    enabled: !!(usable && count > 0),
                    category: resolveEntryCategory(it, 'item')
                });
            }
            return list;
        }

        if (!actor) return list;
        var skills = actor.skills ? actor.skills() : [];
        var groupTp = ($gameParty && $gameParty.groupTp) ? $gameParty.groupTp() : 0;

        for (var s = 0; s < skills.length; s++) {
            var sk = skills[s];
            if (!sk || !sk.name) continue;
            if (sk.stypeId === 0) continue;

            var special = isSpecialSkill(sk);
            if (mode === 'special' && !special) continue;
            if (mode === 'magic' && special) continue;

            var tpCost = getSkillTpCost(sk);
            var mpCost = sk.mpCost || 0;
            var canPay = tpCost > 0 ? (groupTp >= tpCost) : (actor.mp >= mpCost);
            var canUse = actor.canUse ? actor.canUse(sk) : true;

            var costLabel = '';
            if (tpCost > 0) {
                costLabel = Math.max(1, Math.round(tpCost / 333)) + '★';
            } else if (mpCost > 0) {
                costLabel = mpCost + ' MP';
            }

            list.push({
                id: sk.id,
                type: 'skill',
                obj: sk,
                name: sk.name,
                description: sk.description || '',
                costText: costLabel,
                enabled: !!(canPay && canUse),
                category: resolveEntryCategory(sk, mode)
            });
        }
        return list;
    };

    Sprite_BattleSubMenu.prototype._computeTargetDimensions = function() {
        var count = Math.max(1, this._entries.length);
        var cols = count === 1 ? 1 : CELL_COLS;
        var totalRows = Math.ceil(count / cols);
        var visRows = Math.max(1, Math.min(MAX_VISIBLE_ROWS, totalRows));

        this._activeCols = cols;
        this._totalRows = totalRows;
        this._visibleRows = visRows;
        this._targetMainW = PANEL_WIDTH;
        this._targetMainH = MAIN_PAD_Y * 2 + visRows * CELL_HEIGHT + Math.max(0, visRows - 1) * CELL_GAP_Y;
    };

    Sprite_BattleSubMenu.prototype._cellGeometry = function(visIndex) {
        var cols = this._activeCols || CELL_COLS;
        var row = Math.floor(visIndex / cols);
        var col = visIndex % cols;
        var innerW = this._curMainW - MAIN_PAD_X * 2;
        var cellW = cols === 1
            ? innerW
            : Math.floor((innerW - CELL_GAP_X * (cols - 1)) / cols);
        var x = Math.round(MAIN_PAD_X + col * (cellW + CELL_GAP_X));
        var y = Math.round(this._mainWindow.y + MAIN_PAD_Y + row * (CELL_HEIGHT + CELL_GAP_Y));
        return { x: x, y: y, w: cellW, h: CELL_HEIGHT };
    };

    Sprite_BattleSubMenu.prototype._refreshCells = function() {
        var cols = this._activeCols || CELL_COLS;
        var startIdx = this._scrollRow * cols;
        var maxSlots = this._cellPool.length;

        if (this._entries.length === 0) {
            for (var i = 0; i < maxSlots; i++) {
                this._cellPool[i].visible = (i === 0);
            }
            var emptyCell = this._cellPool[0];
            var g0 = this._cellGeometry(0);
            this._drawCellBitmap(emptyCell, null, g0.w, g0.h, false);
            emptyCell.x = g0.x;
            emptyCell.y = g0.y;
            this._scrollHintSprite.bitmap.clear();
            return;
        }

        var visCapacity = cols * this._visibleRows;
        for (var slot = 0; slot < maxSlots; slot++) {
            var cell = this._cellPool[slot];
            var entryIdx = startIdx + slot;
            if (slot >= visCapacity || entryIdx >= this._entries.length) {
                cell.visible = false;
                continue;
            }
            var entry = this._entries[entryIdx];
            var geom = this._cellGeometry(slot);
            var isSelected = (entryIdx === this._index);

            cell.visible = true;
            cell.x = geom.x;
            cell.y = geom.y;
            this._drawCellBitmap(cell, entry, geom.w, geom.h, isSelected);
        }

        var sb = this._scrollHintSprite.bitmap;
        sb.clear();
        if (this._totalRows > this._visibleRows) {
            sb.fontSize = FONT_SIZE_SCROLL_HINT;
            sb.outlineWidth = TEXT_OUTLINE_WIDTH;
            sb.textColor = 'rgba(230, 238, 255, 0.75)';
            var upArrow = this._scrollRow > 0 ? '▲ ' : '';
            var downArrow = (this._scrollRow + this._visibleRows < this._totalRows) ? ' ▼' : '';
            sb.drawText(upArrow + (this._scrollRow + 1) + '/' + (this._totalRows - this._visibleRows + 1) + downArrow, 0, 0, sb.width, sb.height, 'right');
            sb._setDirty();
        }
    };

    Sprite_BattleSubMenu.prototype._drawCellBitmap = function(cell, entry, w, h, isSelected) {
        var bw = Math.max(8, Math.round(w));
        var bh = Math.max(8, Math.round(h));
        if (!cell._bgBmp || cell._bgBmp.width !== bw || cell._bgBmp.height !== bh) {
            cell._bgBmp = new Bitmap(bw, bh);
            cell.bitmap = cell._bgBmp;
        }
        var bmp = cell._bgBmp;
        var ctx = bmp._context;
        bmp.clear();

        ctx.save();
        ctx.fillStyle = isSelected
            ? 'rgba(255, 255, 255, 0.11)'
            : 'rgba(10, 14, 22, 0.52)';
        ctx.fillRect(0, 0, bw, bh);

        if (!entry) {
            ctx.restore();
            bmp.fontSize = FONT_SIZE_EMPTY;
            bmp.outlineWidth = TEXT_OUTLINE_WIDTH;
            bmp.textColor = 'rgba(200, 210, 225, 0.55)';
            bmp.drawText('Empty', Math.round(EMPTY_TEXT_OFFSET_X), Math.round(EMPTY_TEXT_OFFSET_Y), Math.max(20, bw - 24), bh, 'center');
            bmp._setDirty();
            return;
        }

        var st = CATEGORY_STYLES[entry.category] || CATEGORY_STYLES.physical;
        ctx.fillStyle = st.border;
        ctx.globalAlpha = entry.enabled ? 0.92 : 0.32;
        ctx.fillRect(0, 4, 4, Math.max(4, bh - 8));
        ctx.restore();

        cell.opacity = entry.enabled ? 255 : 115;

        bmp.fontSize = FONT_SIZE_ENTRY_NAME;
        bmp.outlineWidth = TEXT_OUTLINE_WIDTH;
        bmp.textColor = entry.enabled ? '#f5f8ff' : '#8d96a5';
        var costSpace = entry.costText ? 68 : 14;
        var nameX = Math.round(ENTRY_NAME_OFFSET_X);
        var nameY = Math.round(ENTRY_NAME_OFFSET_Y);
        bmp.drawText(entry.name, nameX, nameY, Math.max(20, bw - costSpace - nameX), bh, 'left');

        if (entry.costText) {
            bmp.fontSize = FONT_SIZE_COST;
            bmp.outlineWidth = TEXT_OUTLINE_WIDTH;
            bmp.textColor = entry.enabled ? st.costColor : '#6e7685';
            var costX = Math.round(bw - costSpace + COST_TEXT_OFFSET_X);
            var costY = Math.round(COST_TEXT_OFFSET_Y);
            bmp.drawText(entry.costText, costX, costY, costSpace, bh, 'right');
        }
        bmp._setDirty();
    };

    Sprite_BattleSubMenu.prototype._refreshDescription = function() {
        var entry = this._getSelectedEntry();
        var hasSelection = !!entry;
        this._descWindow.visible = hasSelection;
        this._descTextSprite.visible = hasSelection;

        var bmp = this._descTextSprite.bitmap;
        bmp.clear();
        if (!entry) return;

        var lines = String(entry.description || '').split(/\r?\n/);
        bmp.fontSize = FONT_SIZE_DESC;
        bmp.outlineWidth = TEXT_OUTLINE_WIDTH;
        bmp.textColor = '#e6ecf7';
        var yPos = Math.round(DESC_TEXT_OFFSET_Y);
        var drawX = Math.round(DESC_TEXT_OFFSET_X);
        var drawW = Math.max(20, bmp.width - drawX);
        for (var i = 0; i < lines.length && yPos + DESC_LINE_H <= bmp.height + 2; i++) {
            bmp.drawText(lines[i] || '', drawX, yPos, drawW, DESC_LINE_H, 'left');
            yPos += DESC_LINE_H;
        }
        bmp._setDirty();
    };

    Sprite_BattleSubMenu.prototype._refreshElementBadge = function(instant) {
        var entry = this._getSelectedEntry();
        var cat = entry ? entry.category : (this._mode === 'item' ? 'item' : 'physical');
        var st = CATEGORY_STYLES[cat] || CATEGORY_STYLES.physical;

        var frameReady = this._elementFrameBmp && this._elementFrameBmp.isReady() && this._elementFrameBmp.width > 0;
        if (frameReady) {
            this._elementFrameSpr.bitmap = this._elementFrameBmp;
        } else if (!this._elementFrameBmp || !this._elementFrameBmp.isError()) {
            this._elementFrameSpr.bitmap = null;
        } else {
            this._elementFrameSpr.bitmap = getFallbackBadgeBitmap(ELEMENT_FRAME_W, ELEMENT_FRAME_H, st.border);
        }

        var iconBmp = loadSubmenuBitmap(st.icon);
        var iconReady = iconBmp && iconBmp.isReady() && iconBmp.width > 0;
        if (iconReady) {
            this._elementIconSpr.bitmap = iconBmp;
            this._elementIconSpr.visible = true;
            if (!this._badgeIconLoaded) {
                this._badgeIconLoaded = true;
                this._badgePopScale = instant ? 1.0 : 1.24;
            }
        } else if (iconBmp && iconBmp.isError()) {
            this._elementIconSpr.bitmap = getFallbackBadgeBitmap(ELEMENT_ICON_W, ELEMENT_ICON_H, st.border);
            this._elementIconSpr.visible = true;
            this._badgeIconLoaded = true;
        } else {
            this._elementIconSpr.visible = false;
            this._badgeIconLoaded = false;
        }

        this._elementIconSpr.x = ELEMENT_ICON_OFFSET_X;
        this._elementIconSpr.y = ELEMENT_ICON_OFFSET_Y;

        if (this._lastBadgeIcon !== st.icon) {
            this._lastBadgeIcon = st.icon;
            if (iconReady) {
                this._badgePopScale = instant ? 1.0 : 1.24;
            }
        }
    };

    Sprite_BattleSubMenu.prototype._snakePointAtDistance = function(dist, w, h, thick) {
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

    Sprite_BattleSubMenu.prototype._drawSingleSnake = function(ctx, startDist, w, h, thick, headRgb, tailRgb) {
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

    Sprite_BattleSubMenu.prototype._drawChasingSnakeBorder = function(w, h, headRgb) {
        var pad = SELECTION_PAD;
        var thick = Math.max(1, Math.round(SNAKE_THICKNESS));
        var bw = Math.max(16, Math.round(w + pad * 2));
        var bh = Math.max(16, Math.round(h + pad * 2));

        if (!this._selectionBorder._bmp || this._selectionBorder._bmp.width !== bw || this._selectionBorder._bmp.height !== bh) {
            this._selectionBorder._bmp = new Bitmap(bw, bh);
            this._selectionBorder.bitmap = this._selectionBorder._bmp;
        }

        var bmp = this._selectionBorder._bmp;
        var ctx = bmp._context;
        bmp.clear();

        var perim = Math.max(4, 2 * (bw + bh));
        this._snakeHeadDist = (this._snakeHeadDist + SNAKE_SPEED) % perim;
        var tailRgb = desaturateRgb(headRgb, SNAKE_TAIL_DESAT, SNAKE_TAIL_DARKEN);

        ctx.save();
        this._drawSingleSnake(ctx, this._snakeHeadDist, bw, bh, thick, headRgb, tailRgb);
        this._drawSingleSnake(ctx, this._snakeHeadDist + perim * 0.5, bw, bh, thick, headRgb, tailRgb);
        ctx.restore();
        bmp._setDirty();
    };

    Sprite_BattleSubMenu.prototype._applyLayoutPositions = function(popScale) {
        var scale = popScale || 1.0;
        var hasDesc = this._entries.length > 0 && this._index >= 0;
        var topStackH = hasDesc ? (DESC_HEIGHT + this._badgeZoneH) : 0;
        var totalH = topStackH + this._curMainH;

        var rootX = Math.round((Graphics.width - PANEL_WIDTH * scale) * 0.5 + HORIZONTAL_OFFSET_X);
        var rootY = Math.round((Graphics.height - totalH * scale) * 0.5 + VERTICAL_OFFSET_Y);
        this._root.x = rootX;
        this._root.y = rootY;

        var descX = Math.round((PANEL_WIDTH - this._descW) * 0.5);
        this._descWindow.visible = hasDesc;
        this._descTextSprite.visible = hasDesc;
        if (hasDesc) {
            this._descWindow.x = descX;
            this._descWindow.y = 0;
            this._descWindow.setSize(this._descW, DESC_HEIGHT);

            this._descTextSprite.x = Math.round(descX + this._descTextLeftInset);
            this._descTextSprite.y = Math.round(DESC_TEXT_PAD_Y);
        }

        var mainY = Math.round(topStackH);
        this._mainWindow.x = 0;
        this._mainWindow.y = mainY;
        this._mainWindow.setSize(this._curMainW, this._curMainH);

        this._scrollHintSprite.x = Math.round(PANEL_WIDTH + SCROLL_HINT_OFFSET_X);
        this._scrollHintSprite.y = Math.round(mainY + this._curMainH + SCROLL_HINT_OFFSET_Y);

        if (this._badgePopScale && this._badgePopScale > 1.0) {
            this._badgePopScale = Math.max(1.0, this._badgePopScale - 0.04);
        } else {
            this._badgePopScale = 1.0;
        }
        var bobY = Math.sin(this._pulseTick * 0.09) * 1.2;
        var badgeCenterY = hasDesc
            ? (DESC_HEIGHT + BADGE_CLEARANCE_Y + ELEMENT_FRAME_H * 0.5)
            : (mainY - BADGE_CLEARANCE_Y - ELEMENT_FRAME_H * 0.5);

        this._badgeContainer.x = Math.round(PANEL_WIDTH * 0.5);
        this._badgeContainer.y = Math.round(badgeCenterY + bobY);
        this._badgeContainer.scale.x = this._badgePopScale;
        this._badgeContainer.scale.y = this._badgePopScale;
    };

    Sprite_BattleSubMenu.prototype._syncSelectionBorder = function(instant) {
        if (this._entries.length > 0 && this._index >= 0) {
            this._selectionBorder.visible = true;
            var cols = this._activeCols || CELL_COLS;
            var visSlot = Math.max(0, this._index - this._scrollRow * cols);
            var targetGeom = this._cellGeometry(visSlot);

            if (instant || !this._selRect.init) {
                this._selRect.x = targetGeom.x;
                this._selRect.y = targetGeom.y;
                this._selRect.w = targetGeom.w;
                this._selRect.h = targetGeom.h;
                this._selRect.init = true;
            } else {
                this._selRect.x += (targetGeom.x - this._selRect.x) * CURSOR_GLIDE_SPD;
                this._selRect.y += (targetGeom.y - this._selRect.y) * CURSOR_GLIDE_SPD;
                this._selRect.w += (targetGeom.w - this._selRect.w) * CURSOR_GLIDE_SPD;
                this._selRect.h += (targetGeom.h - this._selRect.h) * CURSOR_GLIDE_SPD;
            }

            var entry = this._getSelectedEntry();
            var st = entry ? CATEGORY_STYLES[entry.category] : CATEGORY_STYLES.physical;
            var targetRgb = hexToRgb(st.border);
            this._curRgb.r += (targetRgb.r - this._curRgb.r) * COLOR_LERP_SPD;
            this._curRgb.g += (targetRgb.g - this._curRgb.g) * COLOR_LERP_SPD;
            this._curRgb.b += (targetRgb.b - this._curRgb.b) * COLOR_LERP_SPD;

            this._drawChasingSnakeBorder(this._selRect.w, this._selRect.h, this._curRgb);
            this._selectionBorder.x = Math.round(this._selRect.x - SELECTION_PAD);
            this._selectionBorder.y = Math.round(this._selRect.y - SELECTION_PAD);
        } else {
            this._selectionBorder.visible = false;
        }
    };

    // ================================================================
    // Navigation & Input
    // ================================================================
    Sprite_BattleSubMenu.prototype._moveSelection = function(dCol, dRow) {
        var count = this._entries.length;
        if (count <= 1) return;

        var cols = this._activeCols || CELL_COLS;
        var row = Math.floor(this._index / cols);
        var col = this._index % cols;
        var maxRow = Math.ceil(count / cols) - 1;

        if (dCol !== 0) {
            col = (col + dCol + cols) % cols;
            var cand = row * cols + col;
            if (cand >= count) cand = count - 1;
            this._index = cand;
        }
        if (dRow !== 0) {
            row = (row + dRow + (maxRow + 1)) % (maxRow + 1);
            var cand2 = row * cols + col;
            if (cand2 >= count) cand2 = count - 1;
            this._index = cand2;
        }

        var newRow = Math.floor(this._index / cols);
        if (newRow < this._scrollRow) {
            this._scrollRow = newRow;
        } else if (newRow >= this._scrollRow + this._visibleRows) {
            this._scrollRow = newRow - this._visibleRows + 1;
        }

        SoundManager.playCursor();
        this._refreshCells();
        this._refreshDescription();
        this._refreshElementBadge(false);
    };

    Sprite_BattleSubMenu.prototype._updateInput = function() {
        if (!this._active) return;

        if (Input.isTriggered('cancel') || TouchInput.isCancelled()) {
            SoundManager.playCancel();
            this._onCancel();
            return;
        }

        if (Input.isRepeated('left'))  { this._moveSelection(-1, 0); return; }
        if (Input.isRepeated('right')) { this._moveSelection(1, 0);  return; }
        if (Input.isRepeated('up'))    { this._moveSelection(0, -1); return; }
        if (Input.isRepeated('down'))  { this._moveSelection(0, 1);  return; }

        if (TouchInput.isTriggered() && this._entries.length > 0) {
            var cols = this._activeCols || CELL_COLS;
            var startIdx = this._scrollRow * cols;
            var visCapacity = cols * this._visibleRows;
            var localX = TouchInput.x - this._root.x;
            var localY = TouchInput.y - this._root.y;

            for (var slot = 0; slot < visCapacity; slot++) {
                var entryIdx = startIdx + slot;
                if (entryIdx >= this._entries.length) break;
                var g = this._cellGeometry(slot);
                if (localX >= g.x && localX <= g.x + g.w && localY >= g.y && localY <= g.y + g.h) {
                    if (this._index === entryIdx) {
                        this._onConfirm();
                    } else {
                        this._index = entryIdx;
                        SoundManager.playCursor();
                        this._refreshCells();
                        this._refreshDescription();
                        this._refreshElementBadge(false);
                    }
                    return;
                }
            }
        }

        if (Input.isTriggered('ok')) {
            this._onConfirm();
        }
    };

    Sprite_BattleSubMenu.prototype._onConfirm = function() {
        var entry = this._getSelectedEntry();
        if (!entry || !entry.enabled) {
            SoundManager.playBuzzer();
            return;
        }

        playCategoryUseSe(entry.category);

        var scene = SceneManager._scene;
        this.close();

        if (entry.type === 'item') {
            if (scene && scene.onItemSelected) scene.onItemSelected(entry.id);
        } else if (this._mode === 'special') {
            if (scene && scene.onSpecialSkillSelected) scene.onSpecialSkillSelected(entry.id);
        } else {
            if (scene && scene.onMagicSkillSelected) scene.onMagicSkillSelected(entry.id);
        }
    };

    Sprite_BattleSubMenu.prototype._onCancel = function() {
        this.close();
        var scene = SceneManager._scene;
        if (!scene) return;
        if (typeof scene.openCommandMenu === 'function') {
            scene.openCommandMenu();
        } else if (scene._commandWindow) {
            scene._commandWindow.open();
            scene._commandWindow.activate();
        }
    };

    // ================================================================
    // Frame Update — Smooth Open/Close, Layout Centering & Snakes
    // ================================================================
    Sprite_BattleSubMenu.prototype.update = function() {
        Sprite.prototype.update.call(this);
        if (!this.visible) return;

        this._pulseTick++;

        if (this.visible && !this._active && this._openProgress > 0) {
            this._active = true;
        }

        if (this._openProgress < 1) {
            this._openProgress = Math.min(1, this._openProgress + OPEN_FADE_SPEED);
        }
        var ease = 1 - Math.pow(1 - this._openProgress, 3);
        this._dimSprite.opacity = Math.round(DIM_OPACITY * ease);
        this._root.opacity = Math.round(255 * ease);
        var popScale = 0.94 + 0.06 * ease;
        this._root.scale.x = popScale;
        this._root.scale.y = popScale;

        this._curMainW += (this._targetMainW - this._curMainW) * WINDOW_RESIZE_SPEED;
        this._curMainH += (this._targetMainH - this._curMainH) * WINDOW_RESIZE_SPEED;

        this._refreshElementBadge(false);
        this._applyLayoutPositions(popScale);
        this._syncSelectionBorder(false);
        this._updateInput();
    };

    // ================================================================
    // Scene_Battle Integration & Diamond Menu Entry Points
    // ================================================================
    function attachSubMenuToScene(scene) {
        if (!scene) return;
        if (!scene._subMenuWindow) {
            scene._subMenuWindow = new Sprite_BattleSubMenu();
        }
        scene.addChild(scene._subMenuWindow);
    }

    var _BSM_Scene_Battle_createAllWindows = Scene_Battle.prototype.createAllWindows;
    Scene_Battle.prototype.createAllWindows = function() {
        _BSM_Scene_Battle_createAllWindows.call(this);
        attachSubMenuToScene(this);
    };

    Scene_Battle.prototype._openActionSubmenu = function(mode, actorOverride) {
        var actor = actorOverride
            || this._currentBattler
            || (BattleManager.actor && BattleManager.actor())
            || ($gameParty && $gameParty.battleMembers && $gameParty.battleMembers()[0])
            || null;

        if (this._commandWindow) {
            this._commandWindow.deactivate();
            this._commandWindow.close();
        }

        if (this.children) {
            for (var i = 0; i < this.children.length; i++) {
                var ch = this.children[i];
                if (!ch) continue;
                var cname = ch.constructor && ch.constructor.name;
                if (cname === 'Window_BattleSubMenu' || cname === 'Window_SkillList' || cname === 'Window_ItemList') {
                    if (typeof ch.deactivate === 'function') ch.deactivate();
                    if (typeof ch.close === 'function') ch.close();
                    ch.visible = false;
                }
            }
        }

        attachSubMenuToScene(this);
        this._subMenuWindow.setup(mode, actor);
        this._subMenuWindow.visible = true;
        this._subMenuWindow._active = true;
    };

    Scene_Battle.prototype.openMagicSubmenu = function() {
        this._openActionSubmenu('magic');
    };

    Scene_Battle.prototype.openSpecialSubmenu = function() {
        this._openActionSubmenu('special');
    };

    Scene_Battle.prototype.openItemSubmenu = function() {
        this._openActionSubmenu('item');
    };

    Scene_Battle.prototype.onCommandMagic = function() {
        this.openMagicSubmenu();
    };

    Scene_Battle.prototype.onCommandSpecial = function() {
        this.openSpecialSubmenu();
    };

    Scene_Battle.prototype.onCommandItem = function() {
        this.openItemSubmenu();
    };

    window.Sprite_BattleSubMenu = Sprite_BattleSubMenu;
})();