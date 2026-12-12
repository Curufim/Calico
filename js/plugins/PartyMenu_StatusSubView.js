/*:
 * @plugindesc v1.1 Phase 3 (Part 3) Party Menu Status Sub-View: single status_window.png panel showing all party actors with Name, Lv, tighter faint-tinted ATK/AGI/DEF/LCK stats, and full-width uncompressed HP/MP gauges overlapping the portrait by 1px.
 * @author
 *
 * @param Image Directory
 * @desc Folder path for UI and portrait sprites (with trailing slash).
 * @default img/battle/
 *
 * @param Dim Opacity
 * @desc Background dim overlay opacity (0-255) while status submenu is open.
 * @default 135
 *
 * @param Status Button Key
 * @desc Target key in Scene_PartyMenu that opens the Status sub-view (default: status).
 * @default status
 *
 * @help
 * PartyMenu_StatusSubView.js (Phase 3 - Part 3)
 * ==============================================
 * Load AFTER Scene_PartyMenu.js.
 *
 * SPRITES (in img/battle/ by default, with automatic fallbacks):
 *   status_window.png    - 96x96 px (32x32 corners) - single status panel
 *   empty_icon_frame.png - portrait frame
 *   health_bar_empty.png - HP gauge background (full width used)
 *   health_bar_full.png  - HP gauge fill (full width used)
 *   mana_bar_empty.png   - MP gauge background (full width used)
 *   mana_bar_full.png    - MP gauge fill (full width used)
 *
 * NOTE TAGS:
 *   Actor note: $portrait:actor1  (loads img/battle/actor1.png)
 */
(function() {
    'use strict';

    var PLUGIN_NAME      = 'PartyMenu_StatusSubView';
    var params           = PluginManager.parameters(PLUGIN_NAME);
    var IMG_DIR          = String(params['Image Directory'] || 'img/battle/');
    var DIM_OPACITY      = Math.max(0, Math.min(255, Number(params['Dim Opacity'] != null ? params['Dim Opacity'] : 135)));
    var STATUS_BTN_KEY   = String(params['Status Button Key'] || 'status');

    // ================================================================
    // Layout, Typography, Gauge & Portrait Constants
    // ================================================================
    var SLICE_SHEET_SIZE     = 96;
    var CORNER_SIZE          = 32;

    var PANEL_PAD_X          = 26;
    var PANEL_PAD_Y          = 22;
    var COLUMN_GAP_X         = 22;
    var MIN_COLUMN_W         = 186;
    var MAX_COLUMN_W         = 300;
    var VERTICAL_OFFSET_Y    = -20;
    var HORIZONTAL_OFFSET_X  = 0;

    var PORTRAIT_SIZE        = 48;
    var GAUGE_OVERLAP_X      = 1;      // 1px overlap into the 48x48 portrait/frame
    var GAUGE_GAP_Y          = 2;      // Tighter vertical gap between HP and MP gauges
    var STATS_TO_BOTTOM_GAP  = 8;      // Compact spacing between attributes and bottom block
    var GAUGE_TEXT_PAD_L     = 6;

    // Typography — Font Sizes & Text X/Y Offsets
    var FONT_SIZE_ACTOR_NAME = 15;     // Actor name in column header (13-15 range)
    var FONT_SIZE_LEVEL      = 13;     // Level label in column header (13-15 range)
    var FONT_SIZE_STAT_LABEL = 13;     // Stat labels ATK/AGI/DEF/LCK (13-15 range)
    var FONT_SIZE_STAT_VALUE = 13;     // Stat numeric values (13-15 range)
    var FONT_SIZE_GAUGE_MAX  = 12;     // Max font size clamped to bar height
    var FONT_SIZE_GAUGE_MIN  = 10;     // Min font size clamped to bar height
    var TEXT_OUTLINE_WIDTH   = 2;      // Proportional outline thickness for 13-15px text
    var GAUGE_OUTLINE_WIDTH  = 2;      // Proportional outline thickness for gauge text

    var ACTOR_NAME_OFFSET_X  = 0;
    var ACTOR_NAME_OFFSET_Y  = 0;
    var LEVEL_TEXT_OFFSET_X  = 0;
    var LEVEL_TEXT_OFFSET_Y  = 2;
    var STAT_LABEL_OFFSET_X  = 2;
    var STAT_LABEL_OFFSET_Y  = 0;
    var STAT_VALUE_OFFSET_X  = 0;
    var STAT_VALUE_OFFSET_Y  = 0;
    var GAUGE_TEXT_OFFSET_X  = 0;
    var GAUGE_TEXT_OFFSET_Y  = 0;

    var OPEN_FADE_SPEED      = 0.24;

    var _bmpCache = {};
    var _fallbackCache = {};

    function loadStatusBitmap(name) {
        if (_bmpCache[name]) return _bmpCache[name];
        var bmp = ImageManager.loadBitmap(IMG_DIR, name, 0, true);
        _bmpCache[name] = bmp;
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
            if (!_bmpCache[key]) {
                _bmpCache[key] = ImageManager.loadBitmap(IMG_DIR, name, 0, true);
            }
            var bmp = _bmpCache[key];
            if (!bmp.isReady()) return bmp;
            if (bmp.width > 0 && bmp.height > 0) return bmp;
        }
        return null;
    }

    function getFallbackSliceBitmap() {
        if (_fallbackCache.window) return _fallbackCache.window;
        var bmp = new Bitmap(SLICE_SHEET_SIZE, SLICE_SHEET_SIZE);
        var ctx = bmp._context;
        ctx.save();
        ctx.fillStyle = 'rgba(14, 18, 28, 0.95)';
        ctx.strokeStyle = 'rgba(215, 225, 245, 0.65)';
        ctx.lineWidth = 3;
        ctx.strokeRect(2, 2, SLICE_SHEET_SIZE - 4, SLICE_SHEET_SIZE - 4);
        ctx.restore();
        bmp._setDirty();
        _fallbackCache.window = bmp;
        return bmp;
    }

    function getFallbackFrameBitmap() {
        if (_fallbackCache.frame) return _fallbackCache.frame;
        var bmp = new Bitmap(PORTRAIT_SIZE, PORTRAIT_SIZE);
        var ctx = bmp._context;
        ctx.save();
        ctx.fillStyle = 'rgba(20, 26, 38, 0.92)';
        ctx.strokeStyle = 'rgba(200, 214, 238, 0.55)';
        ctx.lineWidth = 2;
        ctx.fillRect(0, 0, PORTRAIT_SIZE, PORTRAIT_SIZE);
        ctx.strokeRect(1, 1, PORTRAIT_SIZE - 2, PORTRAIT_SIZE - 2);
        ctx.restore();
        bmp._setDirty();
        _fallbackCache.frame = bmp;
        return bmp;
    }

    function getFallbackBarBitmap(key, w, h, color) {
        var k = key + '_' + w + 'x' + h;
        if (_fallbackCache[k]) return _fallbackCache[k];
        var bmp = new Bitmap(Math.max(1, w), Math.max(1, h));
        bmp.fillRect(0, 0, bmp.width, bmp.height, color);
        _fallbackCache[k] = bmp;
        return bmp;
    }

    // ================================================================
    // Sprite_StatusNineSlice – 96x96 status_window.png (32x32 corners)
    // ================================================================
    function Sprite_StatusNineSlice() {
        this.initialize.apply(this, arguments);
    }
    Sprite_StatusNineSlice.prototype = Object.create(Sprite.prototype);
    Sprite_StatusNineSlice.prototype.constructor = Sprite_StatusNineSlice;

    Sprite_StatusNineSlice.prototype.initialize = function(sheetName) {
        Sprite.prototype.initialize.call(this);
        this._srcBmp = loadStatusBitmap(sheetName || 'status_window');
        this._winW = 480;
        this._winH = 260;
        this._parts = [];
        for (var i = 0; i < 9; i++) {
            var sp = new Sprite();
            this._parts.push(sp);
            this.addChild(sp);
        }
        this._dirty = true;
    };

    Sprite_StatusNineSlice.prototype.setSize = function(w, h) {
        var nw = Math.max(CORNER_SIZE * 2, Math.round(w));
        var nh = Math.max(CORNER_SIZE * 2, Math.round(h));
        if (nw !== this._winW || nh !== this._winH) {
            this._winW = nw;
            this._winH = nh;
            this._dirty = true;
        }
    };

    Sprite_StatusNineSlice.prototype._activeBitmap = function() {
        if (this._srcBmp && this._srcBmp.isReady() &&
            this._srcBmp.width >= SLICE_SHEET_SIZE && this._srcBmp.height >= SLICE_SHEET_SIZE) {
            return this._srcBmp;
        }
        return getFallbackSliceBitmap();
    };

    Sprite_StatusNineSlice.prototype._syncSlices = function() {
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

    Sprite_StatusNineSlice.prototype.update = function() {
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
    // Sprite_ActorStatusColumn – Name, Lv, Tight Stats, Full-Width Gauges
    // ================================================================
    function Sprite_ActorStatusColumn() {
        this.initialize.apply(this, arguments);
    }
    Sprite_ActorStatusColumn.prototype = Object.create(Sprite.prototype);
    Sprite_ActorStatusColumn.prototype.constructor = Sprite_ActorStatusColumn;

    var STAT_LINE_H = 18;
    var STAT_COUNT  = 4;
    var STATS_H     = STAT_LINE_H * STAT_COUNT;

    Sprite_ActorStatusColumn.prototype.initialize = function(actor, colW) {
        Sprite.prototype.initialize.call(this);
        this._actor = actor;
        this._colW = Math.round(colW);

        this._frameBmp = loadStatusBitmap('empty_icon_frame');
        this._hpEmptyBmp = loadStatusBitmap('health_bar_empty');
        this._hpFullBmp = loadStatusBitmap('health_bar_full');
        this._mpEmptyBmp = loadStatusBitmap('mana_bar_empty');
        this._mpFullBmp = loadStatusBitmap('mana_bar_full');

        this._headerBmp = new Bitmap(this._colW, 24);
        this._headerSpr = new Sprite(this._headerBmp);
        this._headerSpr.x = 0;
        this._headerSpr.y = 0;
        this.addChild(this._headerSpr);

        var statsY = 25;
        this._statsBmp = new Bitmap(this._colW, STATS_H);
        this._statsSpr = new Sprite(this._statsBmp);
        this._statsSpr.x = 0;
        this._statsSpr.y = statsY;
        this.addChild(this._statsSpr);

        var bottomY = statsY + STATS_H + STATS_TO_BOTTOM_GAP;
        this._bottomY = bottomY;

        this._frameSpr = new Sprite();
        this._frameSpr.x = 0;
        this._frameSpr.y = bottomY;
        this.addChild(this._frameSpr);

        this._portraitSpr = new Sprite();
        this._portraitSpr.x = 0;
        this._portraitSpr.y = bottomY;
        this.addChild(this._portraitSpr);

        var gaugeX = PORTRAIT_SIZE - GAUGE_OVERLAP_X;
        var hpY = bottomY + 3;

        this._hpBgSpr = new Sprite();
        this._hpBgSpr.x = gaugeX;
        this._hpBgSpr.y = hpY;
        this.addChild(this._hpBgSpr);

        this._hpFillSpr = new Sprite();
        this._hpFillSpr.x = gaugeX;
        this._hpFillSpr.y = hpY;
        this.addChild(this._hpFillSpr);

        this._hpTextBmp = new Bitmap(1, 1);
        this._hpTextSpr = new Sprite(this._hpTextBmp);
        this._hpTextSpr.x = gaugeX;
        this._hpTextSpr.y = hpY;
        this.addChild(this._hpTextSpr);

        this._mpBgSpr = new Sprite();
        this._mpBgSpr.x = gaugeX;
        this._mpBgSpr.y = hpY;
        this.addChild(this._mpBgSpr);

        this._mpFillSpr = new Sprite();
        this._mpFillSpr.x = gaugeX;
        this._mpFillSpr.y = hpY;
        this.addChild(this._mpFillSpr);

        this._mpTextBmp = new Bitmap(1, 1);
        this._mpTextSpr = new Sprite(this._mpTextBmp);
        this._mpTextSpr.x = gaugeX;
        this._mpTextSpr.y = hpY;
        this.addChild(this._mpTextSpr);

        this._totalH = 0;
        this.refresh();
    };

    Sprite_ActorStatusColumn.prototype.getContentHeight = function() {
        return this._totalH || (this._bottomY + PORTRAIT_SIZE);
    };

    Sprite_ActorStatusColumn.prototype._applyFullWidthGauge = function(bgSpr, fillSpr, textSpr, textBmp, emptyBmp, fullBmp, curVal, maxVal, yPos, fallbackEmptyKey, fallbackFullKey, emptyCol, fullCol) {
        var eBmp = (emptyBmp && emptyBmp.isReady() && emptyBmp.width > 0 && emptyBmp.height > 0)
            ? emptyBmp
            : getFallbackBarBitmap(fallbackEmptyKey, 112, 12, emptyCol);
        var fBmp = (fullBmp && fullBmp.isReady() && fullBmp.width > 0 && fullBmp.height > 0)
            ? fullBmp
            : getFallbackBarBitmap(fallbackFullKey, eBmp.width, eBmp.height, fullCol);

        var barW = Math.round(eBmp.width);
        var barH = Math.round(eBmp.height);
        var roundedY = Math.round(yPos);

        bgSpr.bitmap = eBmp;
        bgSpr.setFrame(0, 0, barW, barH);
        bgSpr.scale.x = 1;
        bgSpr.scale.y = 1;
        bgSpr.y = roundedY;

        var rate = maxVal > 0 ? Math.max(0, Math.min(1, curVal / maxVal)) : 0;
        var fillW = Math.max(0, Math.min(fBmp.width, Math.floor(fBmp.width * rate)));
        var fillH = Math.min(barH, fBmp.height);

        fillSpr.bitmap = fBmp;
        fillSpr.setFrame(0, 0, fillW, fillH);
        fillSpr.scale.x = 1;
        fillSpr.scale.y = 1;
        fillSpr.y = roundedY;
        fillSpr.visible = fillW > 0;

        if (textBmp.width !== barW || textBmp.height !== barH) {
            textBmp.resize(barW, barH);
        }
        textBmp.clear();
        textBmp.fontSize = Math.max(FONT_SIZE_GAUGE_MIN, Math.min(FONT_SIZE_GAUGE_MAX, barH - 2));
        textBmp.textColor = '#ffffff';
        textBmp.outlineColor = 'rgba(0, 0, 0, 0.92)';
        textBmp.outlineWidth = GAUGE_OUTLINE_WIDTH;
        var label = String(Math.max(0, Math.floor(curVal || 0))) + '/' + String(Math.max(0, Math.floor(maxVal || 0)));
        var gTextX = Math.round(GAUGE_TEXT_PAD_L + GAUGE_TEXT_OFFSET_X);
        var gTextY = Math.round(GAUGE_TEXT_OFFSET_Y);
        textBmp.drawText(label, gTextX, gTextY, Math.max(12, barW - gTextX - 2), barH, 'left');
        textBmp._setDirty();

        textSpr.y = roundedY;
        return barH;
    };

    Sprite_ActorStatusColumn.prototype.refresh = function() {
        var actor = this._actor;
        if (!actor) return;

        var isDead = !!(actor.isDead && actor.isDead());

        // Name & Lv header
        var hBmp = this._headerBmp;
        hBmp.clear();
        var lvText = 'Lv.' + (actor.level || 1);
        hBmp.fontSize = FONT_SIZE_LEVEL;
        hBmp.outlineWidth = TEXT_OUTLINE_WIDTH;
        var lvW = Math.ceil(hBmp.measureTextWidth(lvText)) + 6;
        hBmp.textColor = '#ffd83b';
        hBmp.outlineColor = 'rgba(0, 0, 0, 0.85)';
        var lvX = Math.round(this._colW - lvW + LEVEL_TEXT_OFFSET_X);
        var lvY = Math.round(LEVEL_TEXT_OFFSET_Y);
        hBmp.drawText(lvText, lvX, lvY, lvW, 20, 'right');

        hBmp.fontSize = FONT_SIZE_ACTOR_NAME;
        hBmp.outlineWidth = TEXT_OUTLINE_WIDTH;
        hBmp.textColor = isDead ? '#9aa3b2' : '#f7f9ff';
        var nameX = Math.round(ACTOR_NAME_OFFSET_X);
        var nameY = Math.round(ACTOR_NAME_OFFSET_Y);
        hBmp.drawText(actor.name() || '', nameX, nameY, Math.max(24, this._colW - lvW - nameX - 6), 22, 'left');
        hBmp._setDirty();

        // Tighter attributes list with faint tints: ATK (red), AGI (blue), DEF (green), LCK (orange)
        var sBmp = this._statsBmp;
        sBmp.clear();
        var stats = [
            { label: 'ATK', val: actor.atk, tint: 'rgba(255, 130, 130, 0.58)' },
            { label: 'AGI', val: actor.agi, tint: 'rgba(130, 185, 255, 0.58)' },
            { label: 'DEF', val: actor.def, tint: 'rgba(130, 235, 155, 0.58)' },
            { label: 'LCK', val: actor.luk, tint: 'rgba(255, 185, 115, 0.58)' }
        ];
        var labelColW = Math.floor(this._colW * 0.48);
        var valColX = Math.floor(this._colW * 0.45);
        var valColW = Math.floor(this._colW * 0.53);
        for (var i = 0; i < stats.length; i++) {
            var y = Math.round(i * STAT_LINE_H);
            sBmp.fontSize = FONT_SIZE_STAT_LABEL;
            sBmp.outlineColor = 'rgba(0, 0, 0, 0.78)';
            sBmp.outlineWidth = TEXT_OUTLINE_WIDTH;
            sBmp.textColor = stats[i].tint;
            sBmp.drawText(
                stats[i].label,
                Math.round(STAT_LABEL_OFFSET_X),
                Math.round(y + STAT_LABEL_OFFSET_Y),
                Math.max(16, labelColW - Math.round(STAT_LABEL_OFFSET_X)),
                STAT_LINE_H,
                'left'
            );

            sBmp.fontSize = FONT_SIZE_STAT_VALUE;
            sBmp.outlineWidth = TEXT_OUTLINE_WIDTH;
            sBmp.textColor = isDead ? '#8d96a5' : '#eef3fc';
            sBmp.drawText(
                String(stats[i].val != null ? stats[i].val : 0),
                Math.round(valColX + STAT_VALUE_OFFSET_X),
                Math.round(y + STAT_VALUE_OFFSET_Y),
                valColW,
                STAT_LINE_H,
                'right'
            );
        }
        sBmp._setDirty();

        // Portrait frame + $portrait from img/battle/
        var fBmp = (this._frameBmp && this._frameBmp.isReady() && this._frameBmp.width > 0)
            ? this._frameBmp
            : getFallbackFrameBitmap();
        this._frameSpr.bitmap = fBmp;
        this._frameSpr.setFrame(0, 0, fBmp.width, fBmp.height);
        this._frameSpr.scale.x = PORTRAIT_SIZE / fBmp.width;
        this._frameSpr.scale.y = PORTRAIT_SIZE / fBmp.height;
        this._frameSpr.opacity = isDead ? 140 : 255;

        var ptBmp = loadPortraitBitmap(actor);
        if (ptBmp && ptBmp.isReady() && ptBmp.width > 0 && ptBmp.height > 0) {
            this._portraitSpr.bitmap = ptBmp;
            this._portraitSpr.setFrame(0, 0, ptBmp.width, ptBmp.height);
            var fitScale = Math.min(PORTRAIT_SIZE / ptBmp.width, PORTRAIT_SIZE / ptBmp.height);
            var drawW = ptBmp.width * fitScale;
            var drawH = ptBmp.height * fitScale;
            this._portraitSpr.scale.x = fitScale;
            this._portraitSpr.scale.y = fitScale;
            this._portraitSpr.x = this._frameSpr.x + Math.round((PORTRAIT_SIZE - drawW) * 0.5);
            this._portraitSpr.y = this._frameSpr.y + Math.round((PORTRAIT_SIZE - drawH) * 0.5);
            this._portraitSpr.setColorTone(isDead ? [0, 0, 0, 255] : [0, 0, 0, 0]);
            this._portraitSpr.opacity = isDead ? 105 : 255;
            this._portraitSpr.visible = true;
        } else {
            this._portraitSpr.visible = false;
        }

        // Full-width HP & MP gauges (no horizontal compression) with 1px portrait overlap & tight vertical gap
        var hpY = this._bottomY + 3;
        var hpH = this._applyFullWidthGauge(
            this._hpBgSpr,
            this._hpFillSpr,
            this._hpTextSpr,
            this._hpTextBmp,
            this._hpEmptyBmp,
            this._hpFullBmp,
            actor.hp,
            actor.mhp,
            hpY,
            'hp_empty',
            'hp_full',
            'rgba(24, 30, 42, 0.9)',
            '#48d468'
        );

        var mpY = hpY + hpH + GAUGE_GAP_Y;
        var mpH = this._applyFullWidthGauge(
            this._mpBgSpr,
            this._mpFillSpr,
            this._mpTextSpr,
            this._mpTextBmp,
            this._mpEmptyBmp,
            this._mpFullBmp,
            actor.mp,
            actor.mmp,
            mpY,
            'mp_empty',
            'mp_full',
            'rgba(24, 30, 42, 0.9)',
            '#459eff'
        );

        var blockBottom = Math.max(this._bottomY + PORTRAIT_SIZE, mpY + mpH);
        this._totalH = blockBottom;
    };

    Sprite_ActorStatusColumn.prototype.update = function() {
        Sprite.prototype.update.call(this);
        this.refresh();
    };

    // ================================================================
    // PartyMenu_StatusSubViewController – Single status_window Panel
    // ================================================================
    function PartyMenu_StatusSubViewController(scene) {
        this._scene = scene;
        this._visible = false;
        this._openProgress = 0;
        this._columns = [];
        this._createLayers();
    }

    PartyMenu_StatusSubViewController.prototype._createLayers = function() {
        this._rootLayer = new Sprite();
        this._rootLayer.visible = false;
        this._scene.addChild(this._rootLayer);

        var dimBmp = new Bitmap(Graphics.width, Graphics.height);
        dimBmp.fillRect(0, 0, Graphics.width, Graphics.height, '#000000');
        this._dimSprite = new Sprite(dimBmp);
        this._dimSprite.opacity = 0;
        this._rootLayer.addChild(this._dimSprite);

        this._panelRoot = new Sprite();
        this._rootLayer.addChild(this._panelRoot);

        this._windowSpr = new Sprite_StatusNineSlice('status_window');
        this._panelRoot.addChild(this._windowSpr);

        this._columnsContainer = new Sprite();
        this._panelRoot.addChild(this._columnsContainer);
    };

    PartyMenu_StatusSubViewController.prototype.isVisible = function() {
        return !!this._visible;
    };

    PartyMenu_StatusSubViewController.prototype._partyMembers = function() {
        if ($gameParty && typeof $gameParty.battleMembers === 'function') {
            var bm = $gameParty.battleMembers();
            if (bm && bm.length > 0) return bm;
        }
        return ($gameParty && typeof $gameParty.members === 'function') ? $gameParty.members() : [];
    };

    PartyMenu_StatusSubViewController.prototype._clearColumns = function() {
        while (this._columnsContainer.children.length > 0) {
            this._columnsContainer.removeChildAt(0);
        }
        this._columns = [];
    };

    PartyMenu_StatusSubViewController.prototype._rebuildLayout = function() {
        this._clearColumns();
        var members = this._partyMembers();
        var count = Math.max(1, members.length);

        var gaugeX = PORTRAIT_SIZE - GAUGE_OVERLAP_X;
        var hpBmp = (this._hpEmptyBmp && this._hpEmptyBmp.isReady() && this._hpEmptyBmp.width > 0)
            ? this._hpEmptyBmp
            : loadStatusBitmap('health_bar_empty');
        var mpBmp = (this._mpEmptyBmp && this._mpEmptyBmp.isReady() && this._mpEmptyBmp.width > 0)
            ? this._mpEmptyBmp
            : loadStatusBitmap('mana_bar_empty');
        var barW = Math.max(
            (hpBmp && hpBmp.width > 0) ? hpBmp.width : 112,
            (mpBmp && mpBmp.width > 0) ? mpBmp.width : 112
        );
        var minNeededColW = gaugeX + barW;

        var maxAvailColsW = Graphics.width - CORNER_SIZE * 2 - PANEL_PAD_X * 2;
        var colW = Math.floor((maxAvailColsW - COLUMN_GAP_X * (count - 1)) / count);
        colW = Math.max(MIN_COLUMN_W, minNeededColW, Math.min(MAX_COLUMN_W, colW));

        var colsSpanW = count * colW + Math.max(0, count - 1) * COLUMN_GAP_X;
        var winW = Math.max(CORNER_SIZE * 2, colsSpanW + PANEL_PAD_X * 2);

        var startX = Math.floor((winW - colsSpanW) * 0.5);
        var startY = PANEL_PAD_Y;
        var maxColH = 120;

        for (var i = 0; i < members.length; i++) {
            var col = new Sprite_ActorStatusColumn(members[i], colW);
            col.x = Math.round(startX + i * (colW + COLUMN_GAP_X));
            col.y = Math.round(startY);
            this._columnsContainer.addChild(col);
            this._columns.push(col);
            if (col.getContentHeight() > maxColH) {
                maxColH = col.getContentHeight();
            }
        }

        var winH = Math.max(CORNER_SIZE * 2, maxColH + PANEL_PAD_Y * 2);
        this._windowSpr.setSize(winW, winH);
        this._panelRoot.x = Math.round((Graphics.width - winW) * 0.5 + HORIZONTAL_OFFSET_X);
        this._panelRoot.y = Math.round((Graphics.height - winH) * 0.5 + VERTICAL_OFFSET_Y);
    };

    PartyMenu_StatusSubViewController.prototype.open = function() {
        this._visible = true;
        this._rootLayer.visible = true;
        this._openProgress = 0;
        this._rebuildLayout();
        this._panelRoot.opacity = 0;
        this._dimSprite.opacity = 0;
    };

    PartyMenu_StatusSubViewController.prototype.close = function() {
        this._visible = false;
        this._rootLayer.visible = false;
        this._openProgress = 0;
    };

    PartyMenu_StatusSubViewController.prototype._updateInput = function() {
        if (!this._visible) return;

        if (Input.isTriggered('cancel') || TouchInput.isCancelled()) {
            if (TouchInput && TouchInput._cancelled !== undefined) TouchInput._cancelled = false;
            this._scene._handleCancel();
            return;
        }

        if (TouchInput.isTriggered()) {
            var mx = TouchInput.x;
            var my = TouchInput.y;
            var insideX = mx >= this._panelRoot.x && mx <= this._panelRoot.x + this._windowSpr._winW;
            var insideY = my >= this._panelRoot.y && my <= this._panelRoot.y + this._windowSpr._winH;
            if (!insideX || !insideY) {
                if (TouchInput._triggered !== undefined) TouchInput._triggered = false;
                if (TouchInput._released !== undefined) TouchInput._released = false;
                this._scene._handleCancel();
            }
        }
    };

    PartyMenu_StatusSubViewController.prototype.update = function() {
        if (!this._visible) return;

        if (this._openProgress < 1) {
            this._openProgress = Math.min(1, this._openProgress + OPEN_FADE_SPEED);
        }
        var ease = 1 - Math.pow(1 - this._openProgress, 3);
        var popScale = 0.94 + 0.06 * ease;

        this._dimSprite.opacity = Math.round(DIM_OPACITY * ease);
        this._panelRoot.opacity = Math.round(255 * ease);
        this._panelRoot.scale.x = popScale;
        this._panelRoot.scale.y = popScale;

        for (var i = 0; i < this._columns.length; i++) {
            this._columns[i].refresh();
        }

        this._updateInput();
    };

    // ================================================================
    // Scene_PartyMenu Hook
    // ================================================================
    var _PMST_Scene_PartyMenu_create = Scene_PartyMenu.prototype.create;
    Scene_PartyMenu.prototype.create = function() {
        _PMST_Scene_PartyMenu_create.call(this);
        this._statusSubView = new PartyMenu_StatusSubViewController(this);
    };

    var _PMST_Scene_PartyMenu_activateTargetKey = Scene_PartyMenu.prototype._activateTargetKey;
    Scene_PartyMenu.prototype._activateTargetKey = function(key) {
        if (key === STATUS_BTN_KEY || key === 'status') {
            this._setFocusKey(key, true);
            SoundManager.playOk();
            this._activeSubPanel = 'status';
            if (this._subPanelBanner) this._subPanelBanner.visible = false;
            if (this._statusSubView) this._statusSubView.open();
            return;
        }
        _PMST_Scene_PartyMenu_activateTargetKey.call(this, key);
    };

    var _PMST_Scene_PartyMenu_handleCancel = Scene_PartyMenu.prototype._handleCancel;
    Scene_PartyMenu.prototype._handleCancel = function() {
        if (this._activeSubPanel === 'status' && this._statusSubView && this._statusSubView.isVisible()) {
            this._statusSubView.close();
            this._activeSubPanel = null;
            this._refreshSubPanelBanner();
            this._setFocusKey(STATUS_BTN_KEY, true);
            SoundManager.playCancel();
            return;
        }
        _PMST_Scene_PartyMenu_handleCancel.call(this);
    };

    var _PMST_Scene_PartyMenu_update = Scene_PartyMenu.prototype.update;
    Scene_PartyMenu.prototype.update = function() {
        if (this._activeSubPanel === 'status' && this._statusSubView && this._statusSubView.isVisible()) {
            Scene_Base.prototype.update.call(this);
            this._statusSubView.update();
            return;
        }
        _PMST_Scene_PartyMenu_update.call(this);
    };
})();