/*:
 * @plugindesc v1.2 DoctrineCore Phase 3 (Part 3) Party Menu Status Sub-View: single status_window.png panel showing all party actors with Name, Lv, tighter faint-tinted ATK/AGI/DEF/LCK stats, and full-width uncompressed HP/MP gauges overlapping the portrait by 1px.
 * @author
 *
 * @param Image Directory
 * @desc Folder path for UI and portrait sprites (with trailing slash).
 * @default img/battle/
 *
 * @param Dim Opacity
 * @desc Background dim overlay opacity (0-255) while status submenu is open.
 * @default 180
 *
 * @param Status Button Key
 * @desc Target key in Scene_PartyMenu that opens the Status sub-view (default: status).
 * @default status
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
 * PartyMenu_StatusSubView.js (Phase 3 - Part 3)
 * ==============================================
 * Load AFTER DoctrineCore.js (hard requirement) and Scene_PartyMenu.js.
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

    if (!window.DoctrineCore) {
        throw new Error('PartyMenu_StatusSubView requires DoctrineCore (load DoctrineCore.js first)');
    }
    var DC = window.DoctrineCore;

    var PLUGIN_NAME      = 'PartyMenu_StatusSubView';
    var params           = PluginManager.parameters(PLUGIN_NAME);
    var IMG_DIR          = String(params['Image Directory'] || 'img/battle/');
    var DIM_OPACITY      = Math.max(0, Math.min(255, Number(params['Dim Opacity'] != null ? params['Dim Opacity'] : 135)));
    var STATUS_BTN_KEY   = String(params['Status Button Key'] || 'status');
    var KEY_LEFT_TAB     = Number(params['Left Arrow Key'] != null ? params['Left Arrow Key'] : 81);
    var KEY_RIGHT_TAB    = Number(params['Right Arrow Key'] != null ? params['Right Arrow Key'] : 69);

    // ================================================================
    // Layout, Typography, Gauge & Portrait Constants
    // ================================================================
    var CORNER_SIZE          = 32;

    var PANEL_PAD_X          = 26;
    var PANEL_PAD_Y          = 22;
    var COLUMN_GAP_X         = 22;
    var MIN_COLUMN_W         = 186;
    var MAX_COLUMN_W         = 300;
    var VERTICAL_OFFSET_Y    = -20;
    var HORIZONTAL_OFFSET_X  = 0;

    var PORTRAIT_SIZE        = 48;
    var GAUGE_OVERLAP_X      = 1;
    var GAUGE_GAP_Y          = 2;
    var STATS_TO_BOTTOM_GAP  = 8;
    var GAUGE_TEXT_PAD_L     = 6;

    // Typography — Font Sizes & Text X/Y Offsets
    var FONT_SIZE_ACTOR_NAME = 15;
    var FONT_SIZE_LEVEL      = 13;
    var FONT_SIZE_STAT_LABEL = 13;
    var FONT_SIZE_STAT_VALUE = 13;
    var FONT_SIZE_GAUGE_MAX  = 12;
    var FONT_SIZE_GAUGE_MIN  = 10;
    var FONT_SIZE_TOOLTIP    = 14;
    var TEXT_OUTLINE_WIDTH   = 2;
    var GAUGE_OUTLINE_WIDTH  = 2;
    var SMALL_OUTLINE_WIDTH  = 2;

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

    // Animation, Tactile Feedback, Dimming & Snake Cursor Constants
    var PAGE_TRANS_SPEED     = 1 / DC.motion.STANDARD;
    var PAGE_SLIDE_X         = 28;
    var CURSOR_GLIDE_SPD     = 0.36;
    var COLOR_LERP_SPD       = 0.26;

    var KO_DIM_OPACITY       = 145;
    var BTN_VIBRATE_FRAMES   = DC.motion.FAST;
    var BTN_VIBRATE_AMP_X    = 2.2;
    var BTN_VIBRATE_AMP_Y    = 1.4;
    var WIGGLE_DURATION      = DC.motion.STANDARD;
    var WIGGLE_AMPLITUDE_X   = 6;
    var WIGGLE_FREQ          = 1.25;

    var SELECTION_PAD        = 2;
    var COLUMN_BG_COLOR      = 'rgba(255, 255, 255, 0.07)';
    var SNAKE_THICKNESS      = 2;
    var SNAKE_LENGTH         = 36;
    var SNAKE_SPEED          = 0.85;
    var SNAKE_TAIL_DESAT     = 0.55;
    var SNAKE_TAIL_DARKEN    = 0.78;
    var SNAKE_HEAD_RGB       = { r: 255, g: 216, b: 59 };
    var SNAKE_KO_RGB         = { r: 155, g: 165, b: 185 };

    function loadStatusBitmap(name) {
        return DC.skin.load(IMG_DIR, name);
    }

    function resolveActorPortraitName(actor) {
        if (!actor) return 'actor1';
        var dataActor = actor.actor ? actor.actor() : null;
        var note = dataActor && dataActor.note ? String(dataActor.note) : '';
        var match = note.match(/\$portrait\s*:\s*([^\s\r\n<>,]+)/i);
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
            var bmp = DC.skin.load(IMG_DIR, candidates[i]);
            if (!bmp.isReady()) return bmp;
            if (bmp.width > 0 && bmp.height > 0) return bmp;
        }
        return null;
    }

    // ================================================================
    // Sprite_ActorStatusColumn – Name, Lv, Tight Stats, Full-Width Gauges
    // with separate base coordinates, contextual dimming & press vibration
    // ================================================================
    function Sprite_ActorStatusColumn() {
        this.initialize.apply(this, arguments);
    }
    Sprite_ActorStatusColumn.prototype = Object.create(Sprite.prototype);
    Sprite_ActorStatusColumn.prototype.constructor = Sprite_ActorStatusColumn;

    var STAT_LINE_H = 18;
    var STAT_COUNT  = 4;
    var STATS_H     = STAT_LINE_H * STAT_COUNT;

    Sprite_ActorStatusColumn.prototype.initialize = function(actor, colW, colIndex) {
        Sprite.prototype.initialize.call(this);
        this._actor = actor;
        this._colW = Math.round(colW);
        this._colIndex = colIndex || 0;
        this._anchorX = 0;
        this._anchorY = 0;
        this._vibrateFrames = 0;
        this._wiggleFrames = 0;
        this._targetOpacity = 255;

        // Low-opacity background filling the exact container bounds the
        // snake highlight follows (0,0,colW,totalH); sized in refresh.
        this._bgBmp = new Bitmap(this._colW, 1);
        this._bgSpr = new Sprite(this._bgBmp);
        this._bgSpr.x = 0;
        this._bgSpr.y = 0;
        this.addChild(this._bgSpr);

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

        this._skillsY = bottomY + PORTRAIT_SIZE + 8;
        this._skillsBmp = new Bitmap(this._colW, 18 + 9 * 16);
        this._skillsSpr = new Sprite(this._skillsBmp);
        this._skillsSpr.x = 0;
        this._skillsSpr.y = this._skillsY;
        this.addChild(this._skillsSpr);
        this._skillsSig = '';

        this._totalH = 0;
        this.refresh();
    };

    Sprite_ActorStatusColumn.prototype.setBasePos = function(x, y) {
        this._anchorX = Math.round(x);
        this._anchorY = Math.round(y);
        if (this._vibrateFrames <= 0 && this._wiggleFrames <= 0) {
            this.x = this._anchorX;
            this.y = this._anchorY;
        }
    };

    Sprite_ActorStatusColumn.prototype.triggerPressVibration = function() {
        this._vibrateFrames = BTN_VIBRATE_FRAMES;
    };

    Sprite_ActorStatusColumn.prototype.triggerWiggle = function() {
        this._wiggleFrames = WIGGLE_DURATION;
    };

    Sprite_ActorStatusColumn.prototype.getContentHeight = function() {
        return this._totalH || (this._bottomY + PORTRAIT_SIZE);
    };

    Sprite_ActorStatusColumn.prototype._applyFullWidthGauge = function(bgSpr, fillSpr, textSpr, textBmp, emptyBmp, fullBmp, curVal, maxVal, yPos, gaugeKind) {
        var eBmp = (emptyBmp && emptyBmp.isReady() && emptyBmp.width > 0 && emptyBmp.height > 0)
            ? emptyBmp
            : DC.gauge.plate(gaugeKind, 112, 12, false);
        var fBmp = (fullBmp && fullBmp.isReady() && fullBmp.width > 0 && fullBmp.height > 0)
            ? fullBmp
            : DC.gauge.plate(gaugeKind, eBmp.width, eBmp.height, true);

        var barW = Math.round(eBmp.width);
        var barH = Math.round(eBmp.height);
        var roundedY = Math.round(yPos);

        bgSpr.bitmap = eBmp;
        bgSpr.setFrame(0, 0, barW, barH);
        bgSpr.scale.x = 1;
        bgSpr.scale.y = 1;
        bgSpr.y = roundedY;

        var rate = maxVal > 0 ? DC.motion.clamp01(curVal / maxVal) : 0;
        var fillW = Math.max(0, Math.min(fBmp.width, Math.floor(fBmp.width * rate)));
        var fillH = Math.min(barH, fBmp.height);

        fillSpr.bitmap = fBmp;
        fillSpr.setFrame(0, 0, fillW, fillH);
        fillSpr.scale.x = 1;
        fillSpr.scale.y = 1;
        fillSpr.y = roundedY;
        fillSpr.visible = fillW > 0;

        if (!textSpr.bitmap || textSpr.bitmap.width !== barW || textSpr.bitmap.height !== barH) {
            textSpr.bitmap = new Bitmap(barW, barH);
        }
        textBmp = textSpr.bitmap;
        textBmp.clear();
        var label = String(Math.max(0, Math.floor(curVal || 0))) + '/' + String(Math.max(0, Math.floor(maxVal || 0)));
        var gTextX = Math.round(GAUGE_TEXT_PAD_L + GAUGE_TEXT_OFFSET_X);
        var gTextY = Math.round(GAUGE_TEXT_OFFSET_Y);
        var gaugeFontSize = Math.max(FONT_SIZE_GAUGE_MIN, Math.min(FONT_SIZE_GAUGE_MAX, barH - 2));
        while (gaugeFontSize > 8 && DC.text.width(label, gaugeFontSize) > barW - gTextX - 2) {
            gaugeFontSize--;
        }
        textBmp.fontSize = gaugeFontSize;
        textBmp.textColor = '#ffffff';
        textBmp.outlineColor = 'rgba(38,43,68, 0.92)';
        textBmp.outlineWidth = GAUGE_OUTLINE_WIDTH;
        textBmp.drawText(label, gTextX, gTextY,
            Math.max(12, barW - gTextX - 2, DC.text.width(label, gaugeFontSize)), barH, 'left');
        textBmp._setDirty();

        textSpr.y = roundedY;
        return barH;
    };

    Sprite_ActorStatusColumn.prototype.refresh = function() {
        var actor = this._actor;
        if (!actor) return;

        var isDead = !!(actor.isDead && actor.isDead());
        this._targetOpacity = isDead ? KO_DIM_OPACITY : 255;

        // m1: skip the double bitmap redraw when nothing displayed changed.
        // Bitmap readiness is part of the signature so async loads redraw.
        var ptReady = false;
        var ptBmp0 = loadPortraitBitmap(actor);
        if (ptBmp0 && ptBmp0.isReady() && ptBmp0.width > 0) ptReady = true;
        var frameReady = !!(this._frameBmp && this._frameBmp.isReady() &&
                            this._frameBmp.width > 0);
        var gaugeReady = [this._hpEmptyBmp, this._hpFullBmp,
                          this._mpEmptyBmp, this._mpFullBmp].map(function(b) {
            return (b && b.isReady() && b.width > 0) ? '1' : '0';
        }).join('');
        var skillIds = '';
        var raw0 = (actor.skills && actor.skills()) || [];
        for (var ri = 0; ri < raw0.length; ri++) {
            if (raw0[ri]) skillIds += raw0[ri].id + ',';
        }
        var refreshSig = [actor.actorId ? actor.actorId() : 0, actor.name(),
            actor.level, actor.atk, actor.agi, actor.def, actor.luk,
            actor.hp, actor.mhp, actor.mp, actor.mmp, isDead ? 1 : 0,
            ptReady ? 1 : 0, frameReady ? 1 : 0, gaugeReady, skillIds,
            this._colW].join('|');
        if (refreshSig === this._refreshSig && this._totalH > 0) return;
        this._refreshSig = refreshSig;

        var hBmp = this._headerBmp;
        hBmp.clear();
        var lvText = 'Lv.' + (actor.level || 1);
        hBmp.fontSize = FONT_SIZE_LEVEL;
        hBmp.outlineWidth = TEXT_OUTLINE_WIDTH;
        var lvW = DC.text.width(lvText, FONT_SIZE_LEVEL) + 6;
        hBmp.textColor = '#ffd83b';
        hBmp.outlineColor = 'rgba(38,43,68, 0.85)';
        var lvX = Math.round(ACTOR_NAME_OFFSET_X + DC.text.width(actor.name() || '', FONT_SIZE_ACTOR_NAME) + 8 + LEVEL_TEXT_OFFSET_X);
        var lvY = Math.round(LEVEL_TEXT_OFFSET_Y);
        hBmp.drawText(lvText, lvX, lvY, lvW, 20, 'left');

        hBmp.fontSize = FONT_SIZE_ACTOR_NAME;
        hBmp.outlineWidth = TEXT_OUTLINE_WIDTH;
        hBmp.textColor = isDead ? '#9aa3b2' : '#f7f9ff';
        var nameX = Math.round(ACTOR_NAME_OFFSET_X);
        var nameY = Math.round(ACTOR_NAME_OFFSET_Y);
        hBmp.drawText(actor.name() || '', nameX, nameY, Math.max(24, DC.text.width(actor.name() || '', FONT_SIZE_ACTOR_NAME) + 4), 22, 'left');
        hBmp._setDirty();

        var sBmp = this._statsBmp;
        sBmp.clear();
        var stats = [
            { label: 'ATK', val: actor.atk, tint: 'rgba(255, 130, 130, 0.58)' },
            { label: 'AGI', val: actor.agi, tint: 'rgba(130, 185, 255, 0.58)' },
            { label: 'DEF', val: actor.def, tint: 'rgba(130, 235, 155, 0.58)' },
            { label: 'LCK', val: actor.luk, tint: 'rgba(255, 185, 115, 0.58)' }
        ];
        var labelColW = DC.text.width('ATK', FONT_SIZE_STAT_LABEL) + 4;
        var valColX = Math.round(STAT_LABEL_OFFSET_X) + labelColW + 10;
        var valColW = Math.max(24, this._colW - valColX);
        for (var i = 0; i < stats.length; i++) {
            var y = Math.round(i * STAT_LINE_H);
            sBmp.fontSize = FONT_SIZE_STAT_LABEL;
            sBmp.outlineColor = 'rgba(38,43,68, 0.78)';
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
                'left'
            );
        }
        sBmp._setDirty();

        var fBmp = (this._frameBmp && this._frameBmp.isReady() && this._frameBmp.width > 0)
            ? this._frameBmp
            : DC.skin.fallbackRect(PORTRAIT_SIZE, PORTRAIT_SIZE, 'rgba(20, 26, 38, 0.92)', 'rgba(200, 214, 238, 0.55)');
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
            DC.state.setDesaturation(this._portraitSpr, isDead ? 1 : 0);
            this._portraitSpr.opacity = isDead ? 105 : 255;
            this._portraitSpr.visible = true;
        } else {
            this._portraitSpr.visible = false;
        }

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
            'hp'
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
            'mp'
        );

        var blockBottom = Math.max(this._bottomY + PORTRAIT_SIZE, mpY + mpH);

        var skillList = [];
        var seenSkill = {};
        var rawSkills = raw0;
        for (var si = 0; si < rawSkills.length; si++) {
            var sk = rawSkills[si];
            if (!sk || sk.stypeId === 0 || seenSkill[sk.id]) continue;
            seenSkill[sk.id] = true;
            skillList.push(sk.name || '');
        }
        var sig = skillList.join('|') + (isDead ? '#dead' : '');
        if (sig !== this._skillsSig) {
            this._skillsSig = sig;
            var kBmp = this._skillsBmp;
            kBmp.clear();
            kBmp.outlineColor = 'rgba(38,43,68, 0.85)';
            kBmp.outlineWidth = TEXT_OUTLINE_WIDTH;
            kBmp.fontSize = 13;
            kBmp.textColor = '#ffd83b';
            kBmp.drawText('Skills', 0, 0, DC.text.width('Skills', 13) + 4, 18, 'left');
            kBmp.fontSize = 12;
            kBmp.textColor = isDead ? '#8d96a5' : '#eef3fc';
            var shown = Math.min(skillList.length, 8);
            for (var sj = 0; sj < shown; sj++) {
                kBmp.drawText(skillList[sj], 2, 18 + sj * 16,
                    Math.max(24, DC.text.width(skillList[sj], 12) + 4), 16, 'left');
            }
            if (skillList.length > shown) {
                kBmp.drawText('+' + (skillList.length - shown) + ' more', 2, 18 + shown * 16, 120, 16, 'left');
            }
            if (!skillList.length) {
                kBmp.drawText('None', 2, 18, 80, 16, 'left');
            }
            kBmp._setDirty();
        }
        var skillLines = Math.min(skillList.length, 8) + (skillList.length > 8 ? 1 : 0);
        if (!skillList.length) skillLines = 1;
        this._totalH = Math.max(blockBottom, this._skillsY + 18 + skillLines * 16);
        if (this._bgBmp.height !== this._totalH) {
            this._bgBmp = new Bitmap(this._colW, this._totalH);
            this._bgBmp.fillRect(0, 0, this._colW, this._totalH, COLUMN_BG_COLOR);
            this._bgBmp._setDirty();
            this._bgSpr.bitmap = this._bgBmp;
        }
    };

    Sprite_ActorStatusColumn.prototype.update = function() {
        Sprite.prototype.update.call(this);
        // MAJOR-09/23: columns exist for the scene's lifetime; only the
        // visible status view refreshes (signature check inside refresh
        // still reads params/skills, so gating matters).
        if (!this._statusViewActive) return;
        this.refresh();

        if (this.opacity !== this._targetOpacity) {
            this.opacity += ((this._targetOpacity - this.opacity) > 0 ? 1 : ((this._targetOpacity - this.opacity) < 0 ? -1 : 0)) *
                            Math.min(Math.abs(this._targetOpacity - this.opacity), 20);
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
            var jx = 0;
            var jy = Math.sin((1 - vDecay) * Math.PI) * 3;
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
    // PartyMenu_StatusSubViewController – Single status_window Panel
    // ================================================================
    function PartyMenu_StatusSubViewController(scene) {
        this._scene = scene;
        this._visible = false;
        this._openProgress = 0;
        this._selectedIndex = 0;
        this._columns = [];
        this._panelBaseX = 0;
        this._panelBaseY = 0;
        this._lastMouseX = -1;
        this._lastMouseY = -1;
        this._prevLeftHeld = false;
        this._prevRightHeld = false;

        this._hoverKey = '';
        this._hoverActor = null;

        this._selRect = { x: 0, y: 0, w: MIN_COLUMN_W, h: 120, init: false };
        this._curSnakeRgb = { r: SNAKE_HEAD_RGB.r, g: SNAKE_HEAD_RGB.g, b: SNAKE_HEAD_RGB.b };

        this._wheelDeltaAccum = 0;
        this._onWheel = function(event) {
            if (!this._visible || !event) return;
            var deltaY = event.deltaY || 0;
            if (deltaY === 0) return;
            // MAJOR-07: same 24-unit notch threshold as other views;
            // one notch = one step, trackpad deltas accumulate.
            this._wheelDeltaAccum += deltaY;
            if (Math.abs(this._wheelDeltaAccum) >= 24) {
                var dir = this._wheelDeltaAccum > 0 ? 1 : -1;
                this._wheelDeltaAccum = 0;
                this._moveColumnSelection(dir);
            }
        }.bind(this);

        if (typeof document !== 'undefined' && document.addEventListener) {
            document.addEventListener('wheel', this._onWheel, { passive: true });
        }

        this._createLayers();
    }

    PartyMenu_StatusSubViewController.prototype._resetHoverTooltip = function() {
        if (this._tooltipSpr) this._tooltipSpr.hide();
    };

    PartyMenu_StatusSubViewController.prototype._getCursorXY = function() {
        if (DC.pointer.inside()) {
            return DC.pointer.pos();
        }
        if (typeof TouchInput !== 'undefined' && TouchInput) {
            return { x: TouchInput.x || 0, y: TouchInput.y || 0 };
        }
        return { x: 0, y: 0 };
    };

    PartyMenu_StatusSubViewController.prototype.detachListeners = function() {
        if (typeof document !== 'undefined' && document.removeEventListener) {
            if (this._onWheel) document.removeEventListener('wheel', this._onWheel);
        }
    };

    PartyMenu_StatusSubViewController.prototype._createLayers = function() {
        this._rootLayer = new Sprite();
        this._rootLayer.visible = false;
        this._scene.addChild(this._rootLayer);

        this._dimSprite = DC.dim.create({ opacity: 0 });
        this._rootLayer.addChild(this._dimSprite);

        this._panelRoot = new Sprite();
        this._rootLayer.addChild(this._panelRoot);

        this._windowSpr = DC.skin.createNineSlice(IMG_DIR, 'status_window', { fallbackKind: 'status', corner: CORNER_SIZE, width: 480, height: 260 });
        this._panelRoot.addChild(this._windowSpr);

        this._columnsContainer = new Sprite();
        this._panelRoot.addChild(this._columnsContainer);

        this._snakeBorder = DC.snake.createRect({
            thickness: SNAKE_THICKNESS, length: SNAKE_LENGTH,
            speed: SNAKE_SPEED, pad: SELECTION_PAD,
            glide: CURSOR_GLIDE_SPD, autoUpdate: false
        });
        this._panelRoot.addChild(this._snakeBorder);

        this._tooltipSpr = DC.tooltip.create({
            fontSize: FONT_SIZE_TOOLTIP, border: '#ffd83b',
            offsetX: 10, offsetY: -28
        });
        this._rootLayer.addChild(this._tooltipSpr);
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

        var activeActor = (this._scene && typeof this._scene.currentActor === 'function')
            ? this._scene.currentActor()
            : null;
        this._selectedIndex = 0;
        if (activeActor) {
            for (var a = 0; a < members.length; a++) {
                if (members[a] && members[a].actorId && activeActor.actorId &&
                    members[a].actorId() === activeActor.actorId()) {
                    this._selectedIndex = a;
                    break;
                }
            }
        }

        var gaugeX = PORTRAIT_SIZE - GAUGE_OVERLAP_X;
        var hpBmp = loadStatusBitmap('health_bar_empty');
        var mpBmp = loadStatusBitmap('mana_bar_empty');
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
            var col = new Sprite_ActorStatusColumn(members[i], colW, i);
            col.setBasePos(startX + i * (colW + COLUMN_GAP_X), startY);
            this._columnsContainer.addChild(col);
            this._columns.push(col);
            if (col.getContentHeight() > maxColH) {
                maxColH = col.getContentHeight();
            }
        }

        for (var j = 0; j < this._columns.length; j++) {
            this._columns[j]._colH = maxColH;
        }

        var winH = Math.max(CORNER_SIZE * 2, maxColH + PANEL_PAD_Y * 2);
        this._windowSpr.setSize(winW, winH);
        this._panelBaseX = Math.round((Graphics.width - winW) * 0.5 + HORIZONTAL_OFFSET_X);
        this._panelBaseY = Math.round((Graphics.height - winH) * 0.5 + VERTICAL_OFFSET_Y);
        this._applyOpenTransform(0);
    };

    PartyMenu_StatusSubViewController.prototype._applyOpenTransform = function(openProgress) {
        var p = DC.motion.clamp01(openProgress != null ? openProgress : 1);
        var eased = DC.motion.easeOutCubic(p);
        var slideOffset = Math.round((1 - eased) * PAGE_SLIDE_X);
        this._panelRoot.x = this._panelBaseX + slideOffset;
        this._panelRoot.y = this._panelBaseY;
        this._panelRoot.opacity = Math.round(255 * eased);
        this._dimSprite.setTarget(Math.round(DIM_OPACITY * eased), true);
    };

    PartyMenu_StatusSubViewController.prototype.open = function() {
        this._visible = true;
        this._rootLayer.visible = true;
        this._openProgress = 0;
        this._selRect.init = false;
        this._curSnakeRgb = { r: SNAKE_HEAD_RGB.r, g: SNAKE_HEAD_RGB.g, b: SNAKE_HEAD_RGB.b };
        this._hoverKey = '';
        this._hoverActor = null;
        this._resetHoverTooltip();

        if (this._scene._subPanelBanner) this._scene._subPanelBanner.visible = false;
        if (this._scene._snakeSprite) this._scene._snakeSprite.visible = false;

        this._rebuildLayout();
        for (var i = 0; i < this._columns.length; i++) {
            this._columns[i]._statusViewActive = true;
            this._columns[i].refresh();
        }
        this._syncSnakeCursor(true);
    };

    PartyMenu_StatusSubViewController.prototype.close = function() {
        for (var i = 0; i < this._columns.length; i++) {
            this._columns[i]._statusViewActive = false;
        }
        this._visible = false;
        this._rootLayer.visible = false;
        this._openProgress = 0;
        this._resetHoverTooltip();

        if (this._scene._snakeSprite) this._scene._snakeSprite.visible = true;
    };

    // ================================================================
    // Live Focus Bounds & Two-Snake Perimeter Focus Cursor
    // ================================================================
    PartyMenu_StatusSubViewController.prototype._getFocusBounds = function() {
        var col = this._columns[this._selectedIndex] || this._columns[0];
        if (!col) {
            return { x: PANEL_PAD_X, y: PANEL_PAD_Y, w: MIN_COLUMN_W, h: 120 };
        }
        var w = (col._colW || MIN_COLUMN_W) * (col.scale ? col.scale.x : 1);
        var h = (col._colH || col.getContentHeight() || 120) * (col.scale ? col.scale.y : 1);
        var ax = col.anchor ? col.anchor.x : 0;
        var ay = col.anchor ? col.anchor.y : 0;
        return {
            x: col.x - ax * w,
            y: col.y - ay * h,
            w: w,
            h: h
        };
    };

    PartyMenu_StatusSubViewController.prototype._syncSnakeCursor = function(instant) {
        if (!this._columns.length) {
            this._snakeBorder.hide();
            return;
        }
        var g = this._getFocusBounds();
        var snap = instant || !this._selRect.init;
        this._selRect.init = true;
        var activeCol = this._columns[this._selectedIndex] || this._columns[0];
        var isDead = !!(activeCol && activeCol._actor && activeCol._actor.isDead && activeCol._actor.isDead());
        var targetRgb = isDead ? SNAKE_KO_RGB : SNAKE_HEAD_RGB;
        this._curSnakeRgb.r += (targetRgb.r - this._curSnakeRgb.r) * COLOR_LERP_SPD;
        this._curSnakeRgb.g += (targetRgb.g - this._curSnakeRgb.g) * COLOR_LERP_SPD;
        this._curSnakeRgb.b += (targetRgb.b - this._curSnakeRgb.b) * COLOR_LERP_SPD;
        this._snakeBorder.setColors(this._curSnakeRgb,
            DC.state.desaturateRgb(this._curSnakeRgb, SNAKE_TAIL_DESAT, SNAKE_TAIL_DARKEN));
        this._snakeBorder.showRect(g.x, g.y, g.w, g.h, snap);
    };

    // ================================================================
    // Delayed Dynamic-Width Hover Tooltip (Fixed Font Size)
    // ================================================================
    PartyMenu_StatusSubViewController.prototype._getHoveredColumnAt = function(px, py) {
        var localX = px - this._panelRoot.x;
        var localY = py - this._panelRoot.y;
        for (var i = 0; i < this._columns.length; i++) {
            var col = this._columns[i];
            var cw = col._colW || MIN_COLUMN_W;
            var ch = col._colH || col.getContentHeight() || 120;
            if (localX >= col._anchorX - 2 && localX <= col._anchorX + cw + 2 &&
                localY >= col._anchorY - 2 && localY <= col._anchorY + ch + 2) {
                return { index: i, actor: col._actor };
            }
        }
        return null;
    };

    PartyMenu_StatusSubViewController.prototype._formatTooltipText = function(actor) {
        if (!actor) return '';
        var clsName = (actor.currentClass && actor.currentClass()) ? actor.currentClass().name : '';
        var statusTag = (actor.isDead && actor.isDead()) ? 'KO' : 'Active';
        var parts = [actor.name() || 'Actor'];
        if (clsName) parts.push(clsName);
        parts.push(statusTag);
        return parts.join(' · ');
    };

    PartyMenu_StatusSubViewController.prototype._updateHoverTooltip = function() {
        var pos = this._getCursorXY();
        var hit = this._getHoveredColumnAt(pos.x, pos.y);
        if (!hit || !hit.actor) {
            this._hoverKey = '';
            this._hoverActor = null;
            this._resetHoverTooltip();
            return;
        }
        var key = 'col_' + hit.index + '_' + (hit.actor.actorId ? hit.actor.actorId() : hit.index);
        if (DC.pointer.consumeMoved()) {
            this._hoverKey = key;
            this._hoverActor = hit.actor;
            this._resetHoverTooltip();
            return;
        }
        this._hoverKey = key;
        this._hoverActor = hit.actor;
        this._tooltipSpr.updateHover(key,
            this._formatTooltipText(hit.actor), pos.x, pos.y);
    };

    // ================================================================
    // Navigation, Action Feedback & Unified Hit-Testing
    // ================================================================
    PartyMenu_StatusSubViewController.prototype._syncSceneActor = function() {
        var col = this._columns[this._selectedIndex];
        if (!col || !col._actor || !this._scene) return;
        if (typeof this._scene._setFocusKey === 'function') {
            var members = this._partyMembers();
            for (var i = 0; i < members.length; i++) {
                if (members[i] === col._actor && this._scene._actorKeys && this._scene._actorKeys[i]) {
                    this._scene._setFocusKey(this._scene._actorKeys[i], false);
                    break;
                }
            }
        }
    };

    PartyMenu_StatusSubViewController.prototype._moveColumnSelection = function(delta) {
        if (this._columns.length <= 1) return;
        var next = (this._selectedIndex + delta + this._columns.length) % this._columns.length;
        if (next !== this._selectedIndex) {
            this._selectedIndex = next;
            DC.audio.hover();
            this._syncSceneActor();
        }
    };

    PartyMenu_StatusSubViewController.prototype._cycleActorTab = function(delta) {
        if (!this._scene || typeof this._scene.cyclePartyTab !== 'function') return;
        this._resetHoverTooltip();
        this._scene.cyclePartyTab(delta);
        var members = this._partyMembers();
        var activeActor = (typeof this._scene.currentActor === 'function') ? this._scene.currentActor() : null;
        if (activeActor && members.length > 0) {
            for (var i = 0; i < members.length; i++) {
                if (members[i] && activeActor.actorId && members[i].actorId() === activeActor.actorId()) {
                    this._selectedIndex = i;
                    break;
                }
            }
        }
    };

    PartyMenu_StatusSubViewController.prototype._pollActorTabKeys = function() {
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

    PartyMenu_StatusSubViewController.prototype._activateFocus = function() {
        var col = this._columns[this._selectedIndex];
        if (!col || !col._actor) {
            DC.audio.buzzer();
            return;
        }
        var isDead = !!(col._actor.isDead && col._actor.isDead());
        if (isDead) {
            col.triggerWiggle();
            DC.audio.buzzer();
            return;
        }
        col.triggerPressVibration();
        DC.audio.confirm();
        this._syncSceneActor();
    };

    PartyMenu_StatusSubViewController.prototype._hitTestAt = function(px, py) {
        var localX = px - this._panelRoot.x;
        var localY = py - this._panelRoot.y;
        for (var i = 0; i < this._columns.length; i++) {
            var col = this._columns[i];
            var cw = col._colW || MIN_COLUMN_W;
            var ch = col._colH || col.getContentHeight() || 120;
            if (localX >= col._anchorX - 2 && localX <= col._anchorX + cw + 2 &&
                localY >= col._anchorY - 2 && localY <= col._anchorY + ch + 2) {
                return { target: 'column', index: i };
            }
        }
        if (px >= this._panelRoot.x && px <= this._panelRoot.x + this._windowSpr._winW &&
            py >= this._panelRoot.y && py <= this._panelRoot.y + this._windowSpr._winH) {
            return { target: 'panel' };
        }
        return { target: 'outside' };
    };

    PartyMenu_StatusSubViewController.prototype._updateInput = function() {
        if (!this._visible) return;

        // MAJOR-07: document wheel listener is the single wheel
        // authority; TouchInput.wheelY polling removed (double step).

        if (Input.isTriggered('cancel') || TouchInput.isCancelled()) {
            if (TouchInput && TouchInput._cancelled !== undefined) TouchInput._cancelled = false;
            this._scene._handleCancel();
            return;
        }

        this._pollActorTabKeys();

        if (Input.isRepeated('left') || Input.isRepeated('up')) {
            this._moveColumnSelection(-1);
        } else if (Input.isRepeated('right') || Input.isRepeated('down')) {
            this._moveColumnSelection(1);
        }

        if (Input.isTriggered('ok')) {
            this._activateFocus();
        }

        if (typeof TouchInput !== 'undefined' && TouchInput) {
            var cursor = this._getCursorXY();
            var mx = cursor.x;
            var my = cursor.y;
            var moved = (mx !== this._lastMouseX || my !== this._lastMouseY || (TouchInput.isMoved && TouchInput.isMoved()));
            this._lastMouseX = mx;
            this._lastMouseY = my;

            var hit = this._hitTestAt(mx, my);
            if (moved && hit && hit.target === 'column' && this._selectedIndex !== hit.index) {
                this._selectedIndex = hit.index;
                DC.audio.hover();
                this._syncSceneActor();
            }

            if (TouchInput.isTriggered()) {
                this._resetHoverTooltip();
                if (TouchInput._triggered !== undefined) TouchInput._triggered = false;
                if (TouchInput._released !== undefined) TouchInput._released = false;
                if (hit && hit.target === 'column') {
                    this._selectedIndex = hit.index;
                    this._activateFocus();
                } else if (hit && hit.target === 'outside') {
                    this._scene._handleCancel();
                }
            }
        }
    };

    PartyMenu_StatusSubViewController.prototype.update = function() {
        if (!this._visible) return;

        if (this._openProgress < 1) {
            this._openProgress = Math.min(1, this._openProgress + PAGE_TRANS_SPEED);
        }
        this._applyOpenTransform(this._openProgress);

        // MAJOR-09: column sprites refresh in their own update; the
        // controller previously refreshed every column a second time
        // per frame, compounding param/skill reads.
        this._syncSnakeCursor(false);
        this._updateInput();
        this._updateHoverTooltip();
    };

    // ================================================================
    // Scene_PartyMenu Hook
    // ================================================================
    var _PMST_Scene_PartyMenu_create = Scene_PartyMenu.prototype.create;
    Scene_PartyMenu.prototype.create = function() {
        _PMST_Scene_PartyMenu_create.call(this);
        this._statusSubView = new PartyMenu_StatusSubViewController(this);
    };

    var _PMST_Scene_PartyMenu_terminate = Scene_PartyMenu.prototype.terminate;
    Scene_PartyMenu.prototype.terminate = function() {
        if (this._statusSubView && typeof this._statusSubView.detachListeners === 'function') {
            this._statusSubView.detachListeners();
        }
        _PMST_Scene_PartyMenu_terminate.call(this);
    };

    var _PMST_Scene_PartyMenu_activateTargetKey = Scene_PartyMenu.prototype._activateTargetKey;
    Scene_PartyMenu.prototype._activateTargetKey = function(key) {
        if (key === STATUS_BTN_KEY || key === 'status') {
            this._setFocusKey(key, true);
            DC.audio.confirm();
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
            DC.audio.cancel();
            return;
        }
        _PMST_Scene_PartyMenu_handleCancel.call(this);
    };

    var _PMST_Scene_PartyMenu_update = Scene_PartyMenu.prototype.update;
    Scene_PartyMenu.prototype.update = function() {
        if (this._activeSubPanel === 'status' && this._statusSubView && this._statusSubView.isVisible()) {
            Scene_Base.prototype.update.call(this);
            this._statusSubView.update();
            this._updateSubViewGrayscale();
            return;
        }
        _PMST_Scene_PartyMenu_update.call(this);
    };
})();