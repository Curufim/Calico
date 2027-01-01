/*:
 * @plugindesc v1.5 DoctrineCore Phase 3 (Part 1) Party Menu Item Sub-View: projected HP/MP delta gauge overlay, editable item_frame typography (white text), $portrait note-tag mini portraits in img/faces/ (<name>_mini.png), and 1px grid.
 * @author
 *
 * @param Image Directory
 * @desc Folder path for UI sprites (with trailing slash). Mini portraits load from img/faces/.
 * @default img/menu/
 *
 * @param Dim Opacity
 * @desc Background dim overlay opacity (0-255) while submenu is open.
 * @default 180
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
 * Load AFTER DoctrineCore.js (hard requirement), RelicGridCore.js and Scene_PartyMenu.js.
 *
 * ACTOR NOTE TAG:
 *   $portrait:actor1   -> loads img/faces/actor1_mini.png
 *   (no tag -> img/faces/actor<id>_mini.png; missing mini = frame only)
 *   Dead actors render full grayscale.
 *
 * SPRITES (in img/menu/ or img/shared/ by default, with automatic fallbacks):
 *   item_window.png        - 96x96 px (32x32 corners)
 *   window_description.png - 96x96 px (32x32 corners)
 *   status_window.png      - 96x96 px (32x32 corners)
 *   item_frame.png         - 77x38 px (21 left, 35 middle, 21 right)
 *   empty_icon_frame_mini.png - 48x48 px
 *   gauge_mini_empty.png   - 90x10 px
 *   hp_mini_full.png       - 90x10 px
 *   mana_star_mini.png     - 24x8 px (empty/half/full 8x8)
 *   coin.png               - 224x32, seven 32x32 frames; gold cells
 *                            after item stacks, frame 0 settled and
 *                            one loop after every 9s
 */
(function() {
    'use strict';

    if (!window.DoctrineCore) {
        throw new Error('PartyMenu_ItemSubView requires DoctrineCore (load DoctrineCore.js first)');
    }
    var DC = window.DoctrineCore;

    var PLUGIN_NAME   = 'PartyMenu_ItemSubView';
    var params        = PluginManager.parameters(PLUGIN_NAME);
    var IMG_DIR       = String(params['Image Directory'] || 'img/menu/');
    var SHARED_DIR = 'img/shared/';
    var FACE_DIR      = 'img/faces/';
    var DIM_OPACITY   = Math.max(0, Math.min(255, Number(params['Dim Opacity'] != null ? params['Dim Opacity'] : 135)));
    var KEY_LEFT_TAB  = Number(params['Left Arrow Key'] != null ? params['Left Arrow Key'] : 81);  // Q
    var KEY_RIGHT_TAB = Number(params['Right Arrow Key'] != null ? params['Right Arrow Key'] : 69); // E

    // Nine-slice & layout constants
    var CORNER_SIZE             = 32;

    var PANEL_WIDTH             = 560;
    var DESC_WIDTH_RATIO        = 0.80;
    var DESC_HEIGHT             = 76;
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
    var FRAME_VERT_PAD          = 5;
    var BADGE_GAP_Y             = 4;

    // Typography — Font Sizes & Text X/Y Offsets
    var ITEM_FRAME_FONT_SIZE     = 15;
    var DESC_FONT_SIZE           = 14;
    var SCROLL_HINT_FONT_SIZE    = 13;
    var TOOLTIP_FONT_SIZE        = 14;
    var TEXT_OUTLINE_WIDTH       = 2;

    var ITEM_FRAME_TEXT_OFFSET_X = 0;
    var ITEM_FRAME_TEXT_OFFSET_Y = 0;
    var ITEM_FRAME_TEXT_COLOR    = '#f4f4f4';
    var DESC_TEXT_OFFSET_X       = 1;
    var DESC_TEXT_OFFSET_Y       = 0;
    var SCROLL_HINT_OFFSET_X     = -138;
    var SCROLL_HINT_OFFSET_Y     = -22;

    // Actor popup card constants (48x48 portrait + 48x8 HP + 48x8 MP, zero vertical gap)
    var POPUP_PORTRAIT_SIZE     = 48;
    var POPUP_GAUGE_W           = 91;
    var POPUP_GAUGE_H           = 20; // stars 8 + gap 2 + HP 10
    var POPUP_CARD_W            = 91;
    var POPUP_CARD_H            = POPUP_PORTRAIT_SIZE + POPUP_GAUGE_H;
    var POPUP_CARD_GAP_X        = 4;
    var POPUP_PAD_X             = 20;
    var POPUP_PAD_Y             = 18;

    // Animation, tactile feedback, dimming & two-snake cursor constants
    var PAGE_TRANS_SPEED        = 1 / DC.motion.STANDARD;
    var PAGE_SLIDE_X            = 28;
    var WINDOW_RESIZE_SPEED     = 0.35;
    var CURSOR_GLIDE_SPD        = 0.36;
    var COLOR_LERP_SPD          = 0.26;

    var POPUP_BACK_DIM_OPACITY  = 140;
    var DISABLED_CELL_OPACITY   = 130;
    // Gold cells are hoverable presentation: snake + this
    // description on hover, never selectable or usable, and
    // never dimmed like an unusable item.
    var GOLD_NAME               = 'Gold';
    var GOLD_DESCRIPTION        = 'Universal currency of the world';

    var BTN_VIBRATE_FRAMES      = DC.motion.FAST;
    var BTN_VIBRATE_AMP_X       = 2.2;
    var BTN_VIBRATE_AMP_Y       = 1.4;
    var WIGGLE_DURATION         = DC.motion.STANDARD;
    var WIGGLE_AMPLITUDE_X      = 6;
    var WIGGLE_FREQ             = 1.25;

    var SELECTION_PAD           = 1;
    var SNAKE_THICKNESS         = 2;
    var SNAKE_LENGTH            = 32;
    var SNAKE_SPEED             = 0.8;
    var SNAKE_TAIL_DESAT        = 0.55;
    var SNAKE_TAIL_DARKEN       = 0.78;
    var SNAKE_HEAD_RGB          = { r: 255, g: 216, b: 59 };
    var SNAKE_DIM_RGB           = { r: 155, g: 165, b: 185 };
    var POPUP_SNAKE_TAIL_RGB    = DC.state.desaturateRgb(SNAKE_HEAD_RGB,
        SNAKE_TAIL_DESAT, SNAKE_TAIL_DARKEN);

    // S24/C1-C4 hot-path helpers: same-value write guards and an
    // allocation-free tail color (identical math to
    // DC.state.desaturateRgb for the fixed desat/darken pair; the
    // scratch is consumed synchronously by showRect's redraw).
    function setIf(obj, prop, val) {
        if (obj[prop] !== val) obj[prop] = val;
    }
    function setOpacityIf(obj, val) {
        if (Math.round(obj.opacity) !== val) obj.opacity = val;
    }
    function snakeTailInto(out, rgb) {
        var lum = 0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b;
        var keep = 1 - SNAKE_TAIL_DESAT;
        out.r = Math.max(0, Math.min(255,
            (rgb.r * keep + lum * SNAKE_TAIL_DESAT) * SNAKE_TAIL_DARKEN));
        out.g = Math.max(0, Math.min(255,
            (rgb.g * keep + lum * SNAKE_TAIL_DESAT) * SNAKE_TAIL_DARKEN));
        out.b = Math.max(0, Math.min(255,
            (rgb.b * keep + lum * SNAKE_TAIL_DESAT) * SNAKE_TAIL_DARKEN));
        return out;
    }
    function frameNow() {
        return (typeof Graphics !== 'undefined' && Graphics &&
            Graphics.frameCount != null) ? Graphics.frameCount : null;
    }

    // Static item classification cache (C2/C5): DataManager.isItem
    // is a linear $dataItems.contains scan and isRelicItem parses
    // the note regex; both are fixed per database object. Identity
    // validation guards database reloads; cap resets the cache.
    var ITEM_META_CACHE = {};
    var ITEM_META_COUNT = 0;
    function itemMeta(item) {
        if (!item || item.id == null) return null;
        var m = ITEM_META_CACHE[item.id];
        if (m && m.obj === item) return m;
        if (ITEM_META_COUNT >= 512) {
            ITEM_META_CACHE = {};
            ITEM_META_COUNT = 0;
        }
        m = {
            obj: item,
            isItem: !!(typeof DataManager !== 'undefined' &&
                DataManager.isItem && DataManager.isItem(item)),
            isRelic: !!(window.RelicGridCore &&
                window.RelicGridCore.isRelicItem &&
                window.RelicGridCore.isRelicItem(item))
        };
        ITEM_META_CACHE[item.id] = m;
        ITEM_META_COUNT++;
        return m;
    }

    function loadUiSprite(name) {
        var dir = (name === 'coin' ||
            name === 'empty_icon_frame_mini') ? SHARED_DIR : IMG_DIR;
        return DC.skin.load(dir, name);
    }

    // Mini portrait: $portrait:<name> -> img/faces/<name>_mini.png;
    // no tag -> img/faces/actor<id>_mini.png. Missing mini shows
    // nothing (frame still renders); no fallback to the full
    // portrait or to actor1.
    function resolveActorPortraitName(actor) {
        if (!actor) return null;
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
        var name = resolveActorPortraitName(actor);
        if (!name) return null;
        return DC.skin.load(FACE_DIR, name + '_mini');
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

    // Consumer wiggle/press/opacity state for DoctrineCore icon cells
    // and popup cards (core owns plate/icon/qty rendering).
    function syncCellFeedback(cell) {
        var target = cell._targetOpacity != null ? cell._targetOpacity : 255;
        if (cell.opacity !== target) {
            cell.opacity += ((target - cell.opacity) > 0 ? 1 : -1) *
                Math.min(Math.abs(target - cell.opacity), 24);
        }
        var cx = cell._anchorX + ICON_SIZE * 0.5;
        var cy = cell._anchorY + ICON_SIZE * 0.5;
        if (cell._wiggleFrames > 0) {
            cell._wiggleFrames--;
            var wDecay = cell._wiggleFrames / Math.max(1, WIGGLE_DURATION);
            var wPhase = (WIGGLE_DURATION - cell._wiggleFrames) * WIGGLE_FREQ;
            cell.x = Math.round(cx + Math.sin(wPhase) * WIGGLE_AMPLITUDE_X * wDecay);
            cell.y = cy;
            if (cell._wiggleFrames === 0) cell.x = cx;
        } else if (cell._vibrateFrames > 0) {
            cell._vibrateFrames--;
            var vDecay = cell._vibrateFrames / Math.max(1, BTN_VIBRATE_FRAMES);
            cell.x = cx;
            cell.y = Math.round(cy + Math.sin((1 - vDecay) * Math.PI) * 3);
            if (cell._vibrateFrames === 0) cell.y = cy;
        } else {
            setIf(cell, 'x', cx);
            setIf(cell, 'y', cy);
        }
        cell._baseY = cy;
    }

    // ================================================================
    // Sprite_ItemNameDivider – item_frame.png via DoctrineCore
    // three-slice skin (21 left / 35 mid / 21 right)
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
        this._dirty = true;
        this._sheetReady = false;
    };

    Sprite_ItemNameDivider.prototype.setItemName = function(nameText) {
        var next = String(nameText || '');
        if (next === this._text) return;
        var textW = DC.text.width(next, ITEM_FRAME_FONT_SIZE);
        this._textW = textW;
        var desiredW = Math.min(544, Math.max(ITEM_FRAME_SRC_W,
            textW + TEXT_OUTLINE_WIDTH * 2 + FRAME_LEFT_W + FRAME_RIGHT_W + FRAME_SIDE_PAD * 2));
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

    Sprite_ItemNameDivider.prototype._redraw = function() {
        var bmp = this.bitmap;
        if (!bmp || bmp.width !== this._badgeW ||
                bmp.height !== this._badgeH) {
            bmp = new Bitmap(this._badgeW, this._badgeH);
        } else {
            bmp.clear();
        }
        var src = this._srcBmp;
        if (src && src.isReady() && src.width >= ITEM_FRAME_SRC_W &&
                src.height >= ITEM_FRAME_SRC_H) {
            DC.skin.drawThreeSlice(bmp, src, 0, 0, this._badgeW, this._badgeH,
                FRAME_LEFT_W, FRAME_MID_W, FRAME_RIGHT_W, ITEM_FRAME_SRC_H);
        } else {
            var fallback = DC.skin.fallbackRect(this._badgeW, this._badgeH,
                'rgba(40,49,91,0.94)', 'rgba(247,182,67,0.85)');
            bmp.blt(fallback, 0, 0, this._badgeW, this._badgeH, 0, 0);
        }
        var midSpanW = Math.max(12, this._badgeW - FRAME_LEFT_W - FRAME_RIGHT_W);
        var innerW = Math.max(8, midSpanW - FRAME_SIDE_PAD * 2);
        var innerH = Math.max(12, this._badgeH - FRAME_VERT_PAD * 2);
        bmp.fontSize = ITEM_FRAME_FONT_SIZE;
        bmp.textColor = ITEM_FRAME_TEXT_COLOR;
        bmp.outlineColor = 'rgba(38,43,68,0.88)';
        bmp.outlineWidth = TEXT_OUTLINE_WIDTH;
        var measured = this._textW != null ? this._textW :
            DC.text.width(this._text, ITEM_FRAME_FONT_SIZE);
        if (measured > innerW && measured > 0) {
            bmp.fontSize = Math.max(10, Math.floor(ITEM_FRAME_FONT_SIZE * (innerW / measured)));
        }
        bmp.drawText(this._text, Math.round(ITEM_FRAME_TEXT_OFFSET_X),
            Math.round(FRAME_VERT_PAD + ITEM_FRAME_TEXT_OFFSET_Y),
            this._badgeW, Math.round(innerH), 'center');
        bmp._setDirty();
        if (this.bitmap !== bmp) this.bitmap = bmp;
        this._dirty = false;
    };

    Sprite_ItemNameDivider.prototype.update = function() {
        Sprite.prototype.update.call(this);
        if (this._srcBmp && this._srcBmp.isReady() && !this._sheetReady) {
            this._sheetReady = true;
            this._dirty = true;
        }
        if (this._dirty) this._redraw();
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

        this._frameBmp = loadUiSprite('empty_icon_frame_mini');
        // Portrait bitmap resolved once: the actor is fixed for the
        // card lifetime, so the $portrait note regex + skin-cache
        // key must not repeat per frame (C1/C2).
        this._portraitBmp = loadPortraitBitmap(actor);
        this._appliedFrameBmp = null;
        this._appliedPortraitReady = null;
        this._appliedDead = null;
        this._gaugeAssetsReady = false;
        this._gaugeSig = null;
        this._miniOpts = { previewHp: 0, previewMp: 0, pulseAlpha: 0 };

        this._frameSpr = new Sprite();
        this._frameSpr.x = 21;
        this._frameSpr.y = 0;
        this.addChild(this._frameSpr);

        this._portraitSpr = new Sprite();
        this._portraitSpr.x = 21;
        this._portraitSpr.y = 0;
        this.addChild(this._portraitSpr);
        this._miniGaugeSpr = DC.gauge.createMini(actor);
        this._miniGaugeSpr.x = 1;
        this._miniGaugeSpr.y = POPUP_PORTRAIT_SIZE;
        this.addChild(this._miniGaugeSpr);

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

        // Dead actor: portrait full grayscale, matching the status
        // and formation portraits. refresh() runs per frame, so
        // frame/portrait writes are dirty-checked (S24/C4); revive
        // items reflect live through the dead flag.
        var portraitDead = !!((actor.isDead && actor.isDead()) ||
            actor.hp <= 0);
        var frameBmp = (this._frameBmp && this._frameBmp.isReady() && this._frameBmp.width > 0)
            ? this._frameBmp
            : DC.skin.fallbackRect(POPUP_PORTRAIT_SIZE, POPUP_PORTRAIT_SIZE, 'rgba(40,49,93,0.92)', 'rgba(199,209,239,0.55)');
        var ptBmp = this._portraitBmp;
        var portraitReady = !!(ptBmp && ptBmp.isReady() &&
            ptBmp.width > 0 && ptBmp.height > 0);
        if (this._appliedFrameBmp !== frameBmp ||
                this._appliedPortraitReady !== portraitReady ||
                this._appliedDead !== portraitDead) {
            this._appliedFrameBmp = frameBmp;
            this._appliedPortraitReady = portraitReady;
            this._appliedDead = portraitDead;
            this._frameSpr.bitmap = frameBmp;
            this._frameSpr.setFrame(0, 0, frameBmp.width, frameBmp.height);
            this._frameSpr.scale.x = POPUP_PORTRAIT_SIZE / frameBmp.width;
            this._frameSpr.scale.y = POPUP_PORTRAIT_SIZE / frameBmp.height;
            if (portraitReady) {
                this._portraitSpr.bitmap = ptBmp;
                this._portraitSpr.setFrame(0, 0, ptBmp.width, ptBmp.height);
                var fitScale = Math.min(POPUP_PORTRAIT_SIZE / ptBmp.width, POPUP_PORTRAIT_SIZE / ptBmp.height);
                var drawW = ptBmp.width * fitScale;
                var drawH = ptBmp.height * fitScale;
                this._portraitSpr.scale.x = fitScale;
                this._portraitSpr.scale.y = fitScale;
                this._portraitSpr.x = 21 + Math.round((POPUP_PORTRAIT_SIZE - drawW) * 0.5);
                this._portraitSpr.y = Math.round((POPUP_PORTRAIT_SIZE - drawH) * 0.5);
                this._portraitSpr.visible = true;
            } else {
                this._portraitSpr.visible = false;
            }
            if (this._portraitDead !== portraitDead) {
                this._portraitDead = portraitDead;
                DC.state.setDesaturation(this._portraitSpr,
                    portraitDead ? 1 : 0);
            }
        }

        this._pulsePhase = (this._pulsePhase + 0.14) % (Math.PI * 2);
        // Gauge redraw only on visual change (C4): the pulse alpha
        // is drawn only while a preview gain is projected, so a
        // settled card with no preview never re-uploads its gauge.
        if (!this._gaugeAssetsReady && DC.gauge.miniAssetsReady) {
            this._gaugeAssetsReady = !!DC.gauge.miniAssetsReady();
        }
        var hasPreview = this._previewHpGain > 0 || this._previewMpGain > 0;
        var pulseAlpha = hasPreview ?
            Math.round(135 + 85 * Math.sin(this._pulsePhase)) : 0;
        var sig = this._gaugeSig;
        // mhp/mmp are trait-scan getters: re-read only when a
        // cheaper field already forces a redraw check.
        var needParams = !sig || sig.hp !== actor.hp ||
            sig.mp !== actor.mp ||
            sig.previewHp !== this._previewHpGain ||
            sig.previewMp !== this._previewMpGain;
        var mhp = needParams ? actor.mhp : sig.mhp;
        var mmp = needParams ? actor.mmp : sig.mmp;
        if (!sig || sig.hp !== actor.hp || sig.mp !== actor.mp ||
                sig.mhp !== mhp || sig.mmp !== mmp ||
                sig.previewHp !== this._previewHpGain ||
                sig.previewMp !== this._previewMpGain ||
                sig.pulseAlpha !== pulseAlpha ||
                sig.assetsReady !== this._gaugeAssetsReady) {
            this._gaugeSig = {
                hp: actor.hp, mp: actor.mp,
                mhp: mhp, mmp: mmp,
                previewHp: this._previewHpGain,
                previewMp: this._previewMpGain,
                pulseAlpha: pulseAlpha,
                assetsReady: this._gaugeAssetsReady
            };
            this._miniOpts.previewHp = this._previewHpGain;
            this._miniOpts.previewMp = this._previewMpGain;
            this._miniOpts.pulseAlpha = pulseAlpha;
            this._miniGaugeSpr.refreshMini(this._miniOpts);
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
            var jx = 0;
            var jy = Math.sin((1 - vDecay) * Math.PI) * 3;
            this.x = Math.round(this._anchorX + jx);
            this.y = Math.round(this._anchorY + jy);
            if (this._vibrateFrames === 0) {
                this.x = this._anchorX;
                this.y = this._anchorY;
            }
        } else {
            setIf(this, 'x', this._anchorX);
            setIf(this, 'y', this._anchorY);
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

        this._hoverKey = '';
        this._hoverPayload = null;
        this._tooltipActive = false;
        this._hoverTextCache = '';
        this._hoverSig = null;
        this._cursorScratch = { x: 0, y: 0 };
        this._hitScratch = { target: null, index: -1 };
        this._hoverScratch = { kind: null, index: -1, actor: null,
            item: null, entry: null, usable: false };
        this._geomScratch = { x: 0, y: 0, w: ICON_SIZE, h: ICON_SIZE };
        this._boundsScratch = { x: 0, y: 0, w: ICON_SIZE, h: ICON_SIZE };
        this._snakeTailRgb = { r: 0, g: 0, b: 0 };
        this._entriesFrame = null;
        this._usableMemoItem = null;
        this._usableMemoFrame = null;
        this._usableMemoResult = false;
        this._cellPool = [];
        this._descCache = {};
        this._descCacheOrder = [];
        this._scrollHintKey = '';
        this._popupSnakeColorsSet = false;
        this._lastDimTarget = null;
        this._lastDescSizeW = null;
        this._lastMainSizeW = null;
        this._lastMainSizeH = null;
        this._goldHoverIndex = -1;
        this._goldDescEntry = null;
        this._goldDescProgress = 0;
        this._coinBmp = loadUiSprite('coin');
        this._coinAnimator = DC.coin.createAnimator();
        this._coinIconSprites = [];
        this._lastCoinReady = false;

        this._descW = Math.round(PANEL_WIDTH * DESC_WIDTH_RATIO);
        this._descWTarget = this._descW;
        this._descWCur = this._descW;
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
            document.addEventListener('wheel', this._onWheel, { passive: true });
        }

        this._createLayers();
    }

    PartyMenu_ItemSubViewController.prototype._resetHoverTooltip = function() {
        // First reset cancels the core hover delay; repeats while
        // already reset are no-ops (C3).
        if (this._tooltipSpr && this._tooltipActive) {
            this._tooltipActive = false;
            this._tooltipSpr.hide();
        }
    };

    // Gold hover is transient pointer state only: _selectedIndex
    // (keyboard selection / item use) never lands on a gold entry.
    PartyMenu_ItemSubViewController.prototype._goldHoverEntry =
            function() {
        if (this._goldHoverIndex < 0) return null;
        var entries = this._entries();
        var entry = entries[this._goldHoverIndex];
        return (entry && entry.gold) ? entry : null;
    };

    PartyMenu_ItemSubViewController.prototype._goldHoverSprite =
            function() {
        if (this._goldHoverIndex < 0) return null;
        var sp = this._findCellSprite(this._goldHoverIndex);
        return (sp && sp._entry && sp._entry.gold) ? sp : null;
    };

    PartyMenu_ItemSubViewController.prototype._setGoldHover =
            function(index, playSe) {
        if (this._goldHoverIndex === index) return false;
        this._goldHoverIndex = index;
        if (index >= 0) {
            this._goldDescEntry = this._goldHoverEntry();
            if (playSe) DC.audio.hover();
        } else if (this._selectedItem()) {
            // Item description replaces gold at once; the snapshot
            // only survives a gold-only fade-out (see update()).
            this._goldDescEntry = null;
        }
        this._refreshDescription();
        return true;
    };

    PartyMenu_ItemSubViewController.prototype._clearGoldHover =
            function() {
        return this._setGoldHover(-1, false);
    };

    PartyMenu_ItemSubViewController.prototype._getCursorXY = function() {
        var out = this._cursorScratch;
        if (DC.pointer.inside()) {
            out.x = DC.pointer.x ? DC.pointer.x() : DC.pointer.pos().x;
            out.y = DC.pointer.y ? DC.pointer.y() : DC.pointer.pos().y;
        } else if (typeof TouchInput !== 'undefined' && TouchInput) {
            out.x = TouchInput.x || 0;
            out.y = TouchInput.y || 0;
        } else {
            out.x = 0;
            out.y = 0;
        }
        return out;
    };

    PartyMenu_ItemSubViewController.prototype.detachListeners = function() {
        if (typeof document !== 'undefined' && document.removeEventListener) {
            if (this._onWheel) document.removeEventListener('wheel', this._onWheel);
        }
    };

    PartyMenu_ItemSubViewController.prototype._createLayers = function() {
        this._root = new Sprite();
        this._root.visible = false;
        this._scene.addChild(this._root);

        this._dimSprite = DC.dim.create({ opacity: 0 });
        this._root.addChild(this._dimSprite);

        this._panelRoot = new Sprite();
        this._root.addChild(this._panelRoot);

        this._descWindow = DC.skin.createNineSlice(SHARED_DIR, 'window_description', { fallbackKind: 'item', corner: CORNER_SIZE, width: this._descW, height: DESC_HEIGHT });
        this._descWindow.setSize(this._descW, DESC_HEIGHT);
        this._panelRoot.addChild(this._descWindow);

        var descTextW = Math.max(48, this._descW - this._descTextLeftInset - this._descTextRightInset);
        var descTextH = Math.max(20, DESC_HEIGHT - DESC_TEXT_PAD_Y * 2);
        this._descTextSprite = new Sprite(new Bitmap(descTextW + 2, descTextH));
        this._panelRoot.addChild(this._descTextSprite);

        this._itemDivider = new Sprite_ItemNameDivider();
        this._panelRoot.addChild(this._itemDivider);

        this._mainWindow = DC.skin.createNineSlice(IMG_DIR, 'item_window', { fallbackKind: 'item', corner: CORNER_SIZE, width: PANEL_WIDTH, height: 120 });
        this._panelRoot.addChild(this._mainWindow);

        // Empty-slot grid under the cells: every visible slot reads as
        // a cell even when inventory is empty/partial (DoctrineCore).
        this._cellGrid = new Sprite();
        this._cellGridKey = -1;
        this._panelRoot.addChild(this._cellGrid);

        this._cellContainer = new Sprite();
        this._panelRoot.addChild(this._cellContainer);
        this._cellSprites = [];

        this._snakeBorder = DC.snake.createRect({
            thickness: SNAKE_THICKNESS, length: SNAKE_LENGTH,
            speed: SNAKE_SPEED, pad: SELECTION_PAD,
            glide: CURSOR_GLIDE_SPD, autoUpdate: false
        });
        this._panelRoot.addChild(this._snakeBorder);

        this._scrollHintSprite = new Sprite(new Bitmap(120, 20));
        this._panelRoot.addChild(this._scrollHintSprite);

        this._dropdownContainer = new Sprite();
        this._dropdownContainer.visible = false;
        this._dropdownBg = DC.skin.createNineSlice(IMG_DIR, 'status_window', { fallbackKind: 'status', corner: CORNER_SIZE, width: 128, height: 96 });
        this._dropdownCardsContainer = new Sprite();
        this._dropdownCards = [];
        this._popupSnakeBorder = DC.snake.createRect({
            thickness: SNAKE_THICKNESS, length: SNAKE_LENGTH,
            speed: SNAKE_SPEED, pad: SELECTION_PAD,
            glide: CURSOR_GLIDE_SPD, autoUpdate: false
        });

        this._dropdownContainer.addChild(this._dropdownBg);
        this._dropdownContainer.addChild(this._dropdownCardsContainer);
        this._dropdownContainer.addChild(this._popupSnakeBorder);
        this._root.addChild(this._dropdownContainer);

        this._tooltipSpr = DC.tooltip.create({
            fontSize: TOOLTIP_FONT_SIZE, border: '#f7b643',
            offsetX: 10, offsetY: -28
        });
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
        this._hoverKey = '';
        this._hoverPayload = null;
        this._hoverSig = null;
        this._entriesFrame = null;
        this._usableMemoItem = null;
        this._goldHoverIndex = -1;
        this._goldDescEntry = null;
        this._goldDescProgress = 0;
        this._resetHoverTooltip();
        DC.coin.resetAnimator(this._coinAnimator);
        this._lastCoinReady = !!(this._coinBmp &&
            this._coinBmp.isReady() && this._coinBmp.width > 0);

        if (this._scene._subPanelBanner) this._scene._subPanelBanner.visible = false;
        if (this._scene._snakeSprite) this._scene._snakeSprite.visible = false;

        var entries = this._entries();
        this._selectedIndex = this._firstSelectableIndex(entries);
        this._index = this._selectedIndex;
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
        this._goldHoverIndex = -1;
        this._goldDescEntry = null;
        this._goldDescProgress = 0;
        this._resetHoverTooltip();

        if (this._scene._snakeSprite) this._scene._snakeSprite.visible = true;
    };

    // Rendered cells: 99-capped item stacks (party inventory only,
    // equipped excluded), then gold stacks: hoverable for snake +
    // description, never selectable/usable.
    PartyMenu_ItemSubViewController.prototype._entries = function() {
        // Layout/snake/input read entries several times per frame.
        // Memoize within the frame (C2); every inventory mutation
        // path in this controller (open, item use) invalidates.
        var frame = frameNow();
        if (frame != null && frame === this._entriesFrame &&
                this._entriesCache) {
            return this._entriesCache;
        }
        // Cache across frames by inventory signature so a large
        // gold total does not rebuild every 99-stack each frame
        // (S15). The signature reads the party containers directly:
        // allItems()/numItems()/DataManager.isWeapon/isArmor are
        // allocating linear scans and must not run per frame (C1).
        var party = (typeof $gameParty !== 'undefined') ? $gameParty : null;
        var sig = '';
        if (party && party._items && party._weapons && party._armors) {
            sig = 'g' + (party.gold ? party.gold() : 0);
            var id;
            for (id in party._items) sig += '|i' + id + ':' + party._items[id];
            for (id in party._weapons) sig += '|w' + id + ':' + party._weapons[id];
            for (id in party._armors) sig += '|a' + id + ':' + party._armors[id];
        } else if (party && party.allItems && party.numItems) {
            var items = party.allItems();
            var parts = [String(party.gold ? party.gold() : 0)];
            for (var i = 0; i < items.length; i++) {
                var it = items[i];
                if (!it) continue;
                var kind = (window.DataManager &&
                    DataManager.isWeapon && DataManager.isWeapon(it)) ?
                    'w' : ((window.DataManager && DataManager.isArmor &&
                    DataManager.isArmor(it)) ? 'a' : 'i');
                parts.push(kind + it.id + ':' + party.numItems(it));
            }
            sig = parts.join('|');
        }
        if (!sig || sig !== this._entriesSig || !this._entriesCache) {
            this._entriesSig = sig;
            this._entriesCache = DC.inventory.entries();
        }
        this._entriesFrame = frame;
        return this._entriesCache;
    };

    PartyMenu_ItemSubViewController.prototype._firstSelectableIndex =
            function(entries) {
        entries = entries || this._entries();
        for (var i = 0; i < entries.length; i++) {
            if (entries[i].selectable) return i;
        }
        return -1;
    };

    PartyMenu_ItemSubViewController.prototype._selectableCount =
            function(entries) {
        entries = entries || this._entries();
        var count = 0;
        for (var i = 0; i < entries.length; i++) {
            if (entries[i].selectable) count++;
        }
        return count;
    };

    PartyMenu_ItemSubViewController.prototype._clampSelection =
            function(entries) {
        entries = entries || this._entries();
        var first = this._firstSelectableIndex(entries);
        if (first < 0) {
            this._selectedIndex = -1;
            return -1;
        }
        if (this._selectedIndex < first) {
            this._selectedIndex = first;
        } else if (this._selectedIndex >= entries.length ||
                !entries[this._selectedIndex].selectable) {
            // Entries shrank or selection landed on gold: settle on
            // the nearest selectable stack at or before it.
            var idx = Math.min(this._selectedIndex, entries.length - 1);
            while (idx > first && !entries[idx].selectable) idx--;
            this._selectedIndex = idx;
        }
        return this._selectedIndex;
    };

    PartyMenu_ItemSubViewController.prototype._selectedEntry =
            function(entries) {
        entries = entries || this._entries();
        var idx = this._clampSelection(entries);
        return idx >= 0 ? entries[idx] : null;
    };

    PartyMenu_ItemSubViewController.prototype._selectedItem =
            function(entries) {
        var entry = this._selectedEntry(entries);
        return entry ? entry.item : null;
    };

    PartyMenu_ItemSubViewController.prototype._syncCoinSprites =
            function() {
        var frame = this._coinAnimator ? this._coinAnimator.frame : 0;
        var icons = this._coinIconSprites || [];
        for (var i = 0; i < icons.length; i++) {
            DC.coin.setFrame(icons[i], frame);
        }
    };

    PartyMenu_ItemSubViewController.prototype._isUsableInMenu = function(item) {
        if (!item) return false;
        // Hover polls usability per frame; memoize the last item
        // within the frame (item use invalidates, C2).
        var frame = frameNow();
        if (frame != null && frame === this._usableMemoFrame &&
                item === this._usableMemoItem) {
            return this._usableMemoResult;
        }
        var meta = itemMeta(item);
        var usable = false;
        if (meta && meta.isItem && !meta.isRelic &&
                item.occasion !== 1 && item.occasion !== 3 &&
                // M11: enemy/random/none scopes have no menu target.
                (item.scope === 7 || item.scope === 8 ||
                 item.scope === 9 || item.scope === 10 ||
                 item.scope === 11)) {
            usable = !!$gameParty.canUse(item);
        }
        this._usableMemoItem = item;
        this._usableMemoFrame = frame;
        this._usableMemoResult = usable;
        return usable;
    };

    PartyMenu_ItemSubViewController.prototype._computeTargetDimensions = function() {
        var entries = this._entries();
        var innerW = PANEL_WIDTH - MAIN_PAD_X * 2;
        var slotW = ICON_SIZE + CELL_GAP_X;
        var cols = Math.max(1, Math.floor((innerW + CELL_GAP_X) / slotW));
        var count = Math.max(1, entries.length);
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

    PartyMenu_ItemSubViewController.prototype._cellGeometryInto =
            function(visSlot, out) {
        var cols = this._activeCols || 1;
        var row = Math.floor(visSlot / cols);
        var col = visSlot % cols;
        var innerW = this._curMainW - MAIN_PAD_X * 2;
        var gridSpanW = cols * this._slotW - CELL_GAP_X;
        var startX = MAIN_PAD_X + Math.max(0, Math.floor((innerW - gridSpanW) * 0.5));
        var startY = this._mainWindow.y + MAIN_PAD_Y;
        out.x = Math.round(startX + col * this._slotW);
        out.y = Math.round(startY + row * this._rowPitch);
        out.w = ICON_SIZE;
        out.h = ICON_SIZE;
        return out;
    };

    PartyMenu_ItemSubViewController.prototype._clearCells = function() {
        // Pooled cells stay in the display list hidden (C4: no
        // display-list churn or sprite/bitmap recreation on every
        // selection move or scroll).
        for (var i = 0; i < this._cellPool.length; i++) {
            this._cellPool[i].visible = false;
        }
        this._cellSprites.length = 0;
        this._coinIconSprites.length = 0;
    };

    PartyMenu_ItemSubViewController.prototype._syncCellGrid = function() {
        if (!this._cellGrid) return;
        var cols = this._activeCols || 1;
        var rows = this._visibleRows || 1;
        var key = cols * 100 + rows;
        if (key !== this._cellGridKey) {
            this._cellGridKey = key;
            var grid = DC.iconCell.grid({
                cols: cols, rows: rows,
                cellW: ICON_SIZE, cellH: ICON_SIZE,
                pitchX: ICON_SIZE + CELL_GAP_X,
                pitchY: ICON_SIZE + CELL_GAP_Y
            });
            this._cellGrid.bitmap = grid.bitmap;
        }
        var g0 = this._cellGeometryInto(0, this._geomScratch);
        setIf(this._cellGrid, 'x', g0.x);
        setIf(this._cellGrid, 'y', g0.y);
        setIf(this._cellGrid, 'visible', true);
    };

    PartyMenu_ItemSubViewController.prototype._refreshCells =
            function(preserveScrollRow) {
        this._clearCells();
        this._syncCellGrid();
        var entries = this._entries();
        if (entries.length <= 0) {
            this._selectedIndex = -1;
            this._goldHoverIndex = -1;
            this._goldDescEntry = null;
            this._setScrollHint('');
            return;
        }

        var cols = this._activeCols || 1;
        this._clampSelection(entries);
        if (!preserveScrollRow && this._selectedIndex >= 0) {
            var selRow = Math.floor(this._selectedIndex / cols);
            if (selRow < this._scrollRow) {
                this._scrollRow = selRow;
            } else if (selRow >= this._scrollRow + this._visibleRows) {
                this._scrollRow = selRow - this._visibleRows + 1;
            }
        }
        this._scrollRow = Math.max(0, Math.min(Math.max(0, this._totalRows - this._visibleRows), this._scrollRow));

        var iconSet = ImageManager.loadSystem('IconSet');
        var startIdx = this._scrollRow * cols;
        var capacity = cols * this._visibleRows;

        for (var slot = 0; slot < capacity; slot++) {
            var idx = startIdx + slot;
            if (idx >= entries.length) break;

            var entry = entries[idx];
            var item = entry.item;
            var usable = !entry.gold && this._isUsableInMenu(item);
            var geom = this._cellGeometryInto(slot, this._geomScratch);

            var cellSpr = this._cellPool[slot];
            if (!cellSpr) {
                cellSpr = DC.iconCell.create({
                    size: ICON_SIZE,
                    plateFill: 'rgba(244,244,244,0.08)',
                    plateStroke: 'rgba(190, 210, 240, 0)'
                });
                cellSpr._iconBmpShown = null;
                cellSpr._iconFrameX = -1;
                cellSpr._iconFrameY = -1;
                cellSpr._qtyShown = null;
                this._cellPool[slot] = cellSpr;
                this._cellContainer.addChild(cellSpr);
            }
            cellSpr.visible = true;
            cellSpr._entryIndex = idx;
            cellSpr._entry = entry;
            cellSpr._usable = usable;
            cellSpr._anchorX = geom.x;
            cellSpr._anchorY = geom.y;
            cellSpr._vibrateFrames = 0;
            cellSpr._wiggleFrames = 0;
            cellSpr._hoverT = 0;
            cellSpr.scale.x = 1;
            cellSpr.scale.y = 1;
            // Gold is hoverable presentation, not disabled: full
            // opacity (never dimmed), snake + description on
            // hover, but no selection/use path.
            cellSpr._targetOpacity = (entry.gold || usable) ?
                255 : DISABLED_CELL_OPACITY;
            cellSpr.opacity = cellSpr._targetOpacity;
            cellSpr.x = geom.x + ICON_SIZE * 0.5;
            cellSpr.y = geom.y + ICON_SIZE * 0.5;
            cellSpr._baseY = cellSpr.y;
            var iconBmp = null;
            var iconFrameX = 0;
            var iconFrameY = 0;
            if (entry.gold) {
                if (this._coinBmp) {
                    iconBmp = this._coinBmp;
                    iconFrameX = (this._coinAnimator ?
                        this._coinAnimator.frame : 0) * DC.coin.frameW;
                    this._coinIconSprites.push(cellSpr._icon);
                }
            } else if (iconSet && iconSet.isReady() &&
                    item.iconIndex > 0) {
                iconBmp = iconSet;
                iconFrameX = (item.iconIndex % 16) * 32;
                iconFrameY = Math.floor(item.iconIndex / 16) * 32;
            }
            if (cellSpr._iconBmpShown !== iconBmp ||
                    cellSpr._iconFrameX !== iconFrameX ||
                    cellSpr._iconFrameY !== iconFrameY) {
                cellSpr._iconBmpShown = iconBmp;
                cellSpr._iconFrameX = iconFrameX;
                cellSpr._iconFrameY = iconFrameY;
                if (iconBmp) {
                    cellSpr.setIcon(iconBmp, {
                        x: iconFrameX, y: iconFrameY,
                        width: 32, height: 32
                    });
                } else if (cellSpr._icon) {
                    cellSpr._icon.bitmap = null;
                }
            }
            if (cellSpr._qtyShown !== entry.count) {
                cellSpr._qtyShown = entry.count;
                cellSpr.setQuantity(entry.count);
            }
            this._cellSprites.push(cellSpr);
        }

        // Scroll/refresh can move the hovered gold cell out of the
        // visible row window: drop the hover so snake/description
        // return to the keyboard selection instead of a stale cell.
        if (this._goldHoverIndex >= 0 && !this._goldHoverSprite()) {
            this._clearGoldHover();
        }

        var hint = '';
        if (this._totalRows > this._visibleRows) {
            var upA = this._scrollRow > 0 ? '\u25b2 ' : '';
            var dnA = (this._scrollRow + this._visibleRows < this._totalRows) ? ' \u25bc' : '';
            hint = upA + (this._scrollRow + 1) + '/' +
                (this._totalRows - this._visibleRows + 1) + dnA;
        }
        this._setScrollHint(hint);
    };

    PartyMenu_ItemSubViewController.prototype._setScrollHint =
            function(hint) {
        if (hint === this._scrollHintKey) return;
        this._scrollHintKey = hint;
        var sb = this._scrollHintSprite.bitmap;
        sb.clear();
        if (hint) {
            sb.fontSize = SCROLL_HINT_FONT_SIZE;
            sb.outlineWidth = TEXT_OUTLINE_WIDTH;
            sb.textColor = 'rgba(227,233,252,0.75)';
            sb.drawText(hint, 0, 0, sb.width, sb.height, 'right');
            sb._setDirty();
        }
    };

    PartyMenu_ItemSubViewController.prototype._descLayout =
            function(cacheKey, rawDesc) {
        // Word-wrap layout is fixed per description text; revisiting
        // a selection must not re-measure every trial string (C2).
        // Bounded FIFO cache (C5), validated by the exact text.
        var hit = this._descCache[cacheKey];
        if (hit && hit.desc === rawDesc) return hit;
        var rawLines = String(rawDesc).split(/\r?\n/);
        var maxTextW = Math.round(PANEL_WIDTH * DESC_WIDTH_RATIO) - this._descTextLeftInset - this._descTextRightInset;
        var lines = [];
        for (var li = 0; li < rawLines.length; li++) {
            var words = String(rawLines[li] || '').split(' ');
            var cur = '';
            for (var wi = 0; wi < words.length; wi++) {
                var trial = cur ? cur + ' ' + words[wi] : words[wi];
                if (cur && DC.text.width(trial, DESC_FONT_SIZE) > maxTextW) { lines.push(cur); cur = words[wi]; }
                else cur = trial;
            }
            lines.push(cur);
        }
        var longest = 0;
        for (var lj = 0; lj < lines.length; lj++) longest = Math.max(longest, DC.text.width(lines[lj], DESC_FONT_SIZE));
        var layout = {
            desc: rawDesc,
            lines: lines,
            longest: longest,
            target: Math.max(220, Math.min(Math.round(PANEL_WIDTH * DESC_WIDTH_RATIO),
                longest + this._descTextLeftInset + this._descTextRightInset + 4))
        };
        if (!hit) {
            this._descCacheOrder.push(cacheKey);
            while (this._descCacheOrder.length > 32) {
                delete this._descCache[this._descCacheOrder.shift()];
            }
        }
        this._descCache[cacheKey] = layout;
        return layout;
    };

    PartyMenu_ItemSubViewController.prototype._refreshDescription = function() {
        // Hovered gold owns the description area while hovered;
        // the snapshot keeps it readable through the gold-only
        // fade-out. Selection itself stays on the item.
        var goldEntry = this._goldHoverEntry() ||
            (!this._selectedItem() ? this._goldDescEntry : null);
        var item = goldEntry ? null : this._selectedItem();
        var bmp = this._descTextSprite.bitmap;

        if (!goldEntry && !item) {
            bmp.clear();
            this._itemDivider.visible = false;
            return;
        }

        this._itemDivider.visible = true;
        this._itemDivider.setItemName(goldEntry ? GOLD_NAME : item.name);

        var layout = this._descLayout(
            goldEntry ? 'gold' : 'i' + item.id,
            goldEntry ? GOLD_DESCRIPTION : (item.description || ''));
        var lines = layout.lines;
        this._descWTarget = layout.target;
        var needW = Math.max(48, layout.longest + 6);
        var needH = Math.max(20, DESC_HEIGHT - DESC_TEXT_PAD_Y * 2);
        if (!bmp || bmp.width !== needW || bmp.height !== needH) {
            bmp = new Bitmap(needW, needH);
            this._descTextSprite.bitmap = bmp;
        } else {
            bmp.clear();
        }
        bmp.fontSize = DESC_FONT_SIZE;
        bmp.outlineWidth = TEXT_OUTLINE_WIDTH;
        bmp.textColor = '#e6eaf7';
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
        var item = this._selectedItem();
        var isPartyScope = item && (item.scope === 8 || item.scope === 10);

        for (var i = 0; i < this._dropdownCards.length; i++) {
            var card = this._dropdownCards[i];
            var actor = card._actor;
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
        var p = DC.motion.clamp01(openProgress != null ? openProgress : 1);
        var eased = DC.motion.easeOutCubic(p);

        var hasItemDesc = !!this._selectedItem();
        // Gold-only inventory has no selected item reserving the
        // description area, so hover reveals it with an eased
        // expansion (P1/P3) instead of a layout jump; with an item
        // selected the area is already reserved and only the
        // content swaps.
        var descProgress = hasItemDesc ? 1 :
            DC.motion.easeOutCubic(this._goldDescProgress || 0);
        var hasDesc = hasItemDesc || descProgress > 0.001;
        var topH = Math.round((DESC_HEIGHT + this._dividerZoneH) *
            descProgress);
        var totalH = topH + this._curMainH;

        this._panelBaseX = Math.round((Graphics.width - PANEL_WIDTH) * 0.5 + HORIZONTAL_OFFSET_X);
        this._panelBaseY = Math.round((Graphics.height - totalH) * 0.5 + VERTICAL_OFFSET_Y);

        var slideOffset = Math.round((1 - eased) * PAGE_SLIDE_X);
        setIf(this._panelRoot, 'x', this._panelBaseX + slideOffset);
        setIf(this._panelRoot, 'y', this._panelBaseY);

        var targetPanelOp = this._dropdownOpen ? POPUP_BACK_DIM_OPACITY : 255;
        if (this._panelOpacityEase !== targetPanelOp) {
            this._panelOpacityEase += ((targetPanelOp - this._panelOpacityEase) > 0 ? 1 : ((targetPanelOp - this._panelOpacityEase) < 0 ? -1 : 0)) *
                                      Math.min(Math.abs(targetPanelOp - this._panelOpacityEase), 18);
        }
        setOpacityIf(this._panelRoot,
            Math.round(this._panelOpacityEase * eased));
        var dimTarget = Math.round(DIM_OPACITY * eased);
        if (dimTarget !== this._lastDimTarget) {
            this._lastDimTarget = dimTarget;
            this._dimSprite.setTarget(dimTarget, true);
        }

        this._descWCur += (this._descWTarget - this._descWCur) * 0.25;
        if (Math.abs(this._descWTarget - this._descWCur) < 1) this._descWCur = this._descWTarget;
        this._descW = Math.round(this._descWCur);
        var descX = Math.round((PANEL_WIDTH - this._descW) * 0.5);
        setIf(this._descWindow, 'visible', hasDesc);
        setIf(this._descTextSprite, 'visible', hasDesc);
        setOpacityIf(this._descWindow, Math.round(255 * descProgress));
        setOpacityIf(this._descTextSprite, Math.round(255 * descProgress));
        if (hasDesc) {
            setIf(this._descWindow, 'x', descX);
            setIf(this._descWindow, 'y', 0);
            if (this._descW !== this._lastDescSizeW) {
                this._lastDescSizeW = this._descW;
                this._descWindow.setSize(this._descW, DESC_HEIGHT);
            }
            setIf(this._descTextSprite, 'x',
                Math.round(descX + this._descTextLeftInset));
            setIf(this._descTextSprite, 'y', Math.round(DESC_TEXT_PAD_Y));
        }

        this._itemDivider.update();
        var badgeW = this._itemDivider.badgeWidth();
        var badgeH = this._itemDivider.badgeHeight();
        var gapCenterY = (DESC_HEIGHT + this._dividerZoneH * 0.5) *
            descProgress;
        setIf(this._itemDivider, 'visible', hasDesc);
        setOpacityIf(this._itemDivider, Math.round(255 * descProgress));
        setIf(this._itemDivider, 'x', Math.round((PANEL_WIDTH - badgeW) * 0.5));
        setIf(this._itemDivider, 'y', Math.round(gapCenterY - badgeH * 0.5));

        var mainY = Math.round(topH);
        setIf(this._mainWindow, 'x', 0);
        setIf(this._mainWindow, 'y', mainY);
        if (this._curMainW !== this._lastMainSizeW ||
                this._curMainH !== this._lastMainSizeH) {
            this._lastMainSizeW = this._curMainW;
            this._lastMainSizeH = this._curMainH;
            this._mainWindow.setSize(this._curMainW, this._curMainH);
        }

        setIf(this._scrollHintSprite, 'x',
            Math.round(PANEL_WIDTH + SCROLL_HINT_OFFSET_X));
        setIf(this._scrollHintSprite, 'y',
            Math.round(mainY + this._curMainH + SCROLL_HINT_OFFSET_Y));

        this._syncCellGrid();
        for (var i = 0; i < this._cellSprites.length; i++) {
            var sp = this._cellSprites[i];
            var g = this._cellGeometryInto(i, this._geomScratch);
            sp._anchorX = g.x;
            sp._anchorY = g.y;
            syncCellFeedback(sp);
        }
    };

    // ================================================================
    // Live Focus Bounds & Two-Snake Perimeter Focus Cursor
    // ================================================================
    PartyMenu_ItemSubViewController.prototype._cellBoundsInto =
            function(sp, geom, out) {
        var sx = sp.scale ? sp.scale.x : 1;
        var sy = sp.scale ? sp.scale.y : 1;
        var w = geom.w * sx;
        var h = geom.h * sy;
        var ax = sp.anchor ? sp.anchor.x : 0;
        var ay = sp.anchor ? sp.anchor.y : 0;
        out.x = sp.x - ax * w;
        out.y = sp.y - ay * h;
        out.w = w;
        out.h = h;
        return out;
    };

    PartyMenu_ItemSubViewController.prototype._getFocusBounds = function() {
        var cols = this._activeCols || 1;
        var visSlot = Math.max(0, this._selectedIndex - this._scrollRow * cols);
        var geom = this._cellGeometryInto(visSlot, this._geomScratch);
        var sp = this._cellSprites[visSlot];
        if (sp && sp._entryIndex === this._selectedIndex) {
            return this._cellBoundsInto(sp, geom, this._boundsScratch);
        }
        for (var i = 0; i < this._cellSprites.length; i++) {
            sp = this._cellSprites[i];
            if (sp && sp._entryIndex === this._selectedIndex) {
                return this._cellBoundsInto(sp, geom, this._boundsScratch);
            }
        }
        var out = this._boundsScratch;
        out.x = geom.x; out.y = geom.y; out.w = geom.w; out.h = geom.h;
        return out;
    };

    PartyMenu_ItemSubViewController.prototype._selectedCellSprite = function() {
        var cols = this._activeCols || 1;
        var visSlot = this._selectedIndex - this._scrollRow * cols;
        var sp = this._cellSprites[visSlot];
        if (sp && sp._entryIndex === this._selectedIndex) return sp;
        for (var i = 0; i < this._cellSprites.length; i++) {
            if (this._cellSprites[i] &&
                    this._cellSprites[i]._entryIndex === this._selectedIndex) {
                return this._cellSprites[i];
            }
        }
        return null;
    };

    PartyMenu_ItemSubViewController.prototype._lerpSnakeColor =
            function(targetRgb) {
        var cur = this._curSnakeRgb;
        cur.r += (targetRgb.r - cur.r) * COLOR_LERP_SPD;
        cur.g += (targetRgb.g - cur.g) * COLOR_LERP_SPD;
        cur.b += (targetRgb.b - cur.b) * COLOR_LERP_SPD;
        if (Math.abs(targetRgb.r - cur.r) < 0.5 &&
                Math.abs(targetRgb.g - cur.g) < 0.5 &&
                Math.abs(targetRgb.b - cur.b) < 0.5) {
            cur.r = targetRgb.r; cur.g = targetRgb.g; cur.b = targetRgb.b;
            if (this._snakeColorsFor === targetRgb) return;
            this._snakeColorsFor = targetRgb;
        } else {
            this._snakeColorsFor = null;
        }
        this._snakeBorder.setColors(cur,
            snakeTailInto(this._snakeTailRgb, cur));
    };

    PartyMenu_ItemSubViewController.prototype._syncSnakeCursor = function(instant) {
        // Hovered gold takes the snake (same glide/color as an item
        // cell) without becoming the selection; keyboard movement
        // clears the hover and the snake returns to the item.
        var goldSpr = !this._dropdownOpen ? this._goldHoverSprite() : null;
        if (goldSpr) {
            var cols0 = this._activeCols || 1;
            var goldSlot = Math.max(0,
                goldSpr._entryIndex - this._scrollRow * cols0);
            var gg = this._cellBoundsInto(goldSpr,
                this._cellGeometryInto(goldSlot, this._geomScratch),
                this._boundsScratch);
            var goldSnap = instant || !this._selRect.init;
            this._selRect.init = true;
            this._lerpSnakeColor(SNAKE_HEAD_RGB);
            this._snakeBorder.showRect(gg.x, gg.y, gg.w, gg.h, true,
                goldSpr);
            return;
        }
        var entries = this._entries();
        this._clampSelection(entries);
        var cols = this._activeCols || 1;
        var selRow = this._selectedIndex >= 0 ?
            Math.floor(this._selectedIndex / cols) : -1;
        // Wheel can park the view on gold-only rows while selection
        // stays on an item above; snake hides until selection is
        // back inside the visible row window.
        if (this._selectedIndex < 0 || selRow < this._scrollRow ||
                selRow >= this._scrollRow + (this._visibleRows || 1)) {
            if (this._snakeBorder.visible) this._snakeBorder.hide();
            return;
        }
        var g = this._getFocusBounds();
        var snap = instant || !this._selRect.init;
        this._selRect.init = true;
        var targetRgb = this._dropdownOpen ? SNAKE_DIM_RGB : SNAKE_HEAD_RGB;
        this._lerpSnakeColor(targetRgb);
        this._snakeBorder.showRect(g.x, g.y, g.w, g.h, true,
            this._selectedCellSprite());
    };

    PartyMenu_ItemSubViewController.prototype._syncPopupSnakeCursor = function(instant) {
        if (!this._dropdownOpen || !this._dropdownCards.length) {
            if (this._popupSnakeBorder.visible) {
                this._popupSnakeBorder.hide();
            }
            return;
        }
        var card = this._dropdownCards[this._dropdownIndex] || this._dropdownCards[0];
        var snap = instant || !this._popupSelRect.init;
        this._popupSelRect.init = true;
        if (!this._popupSnakeColorsSet) {
            this._popupSnakeColorsSet = true;
            this._popupSnakeBorder.setColors(SNAKE_HEAD_RGB,
                POPUP_SNAKE_TAIL_RGB);
        }
        this._popupSnakeBorder.showRect(card._anchorX, card._anchorY,
            POPUP_CARD_W, POPUP_CARD_H, true, card);
    };

    // ================================================================
    // Delayed Dynamic-Width Hover Tooltip (Fixed Font Size)
    // ================================================================
    PartyMenu_ItemSubViewController.prototype._getHoveredTargetAt = function(px, py) {
        var out = this._hoverScratch;
        if (this._dropdownOpen && this._dropdownContainer.visible) {
            var dropLocalX = px - this._dropdownContainer.x;
            var dropLocalY = py - this._dropdownContainer.y;
            for (var i = 0; i < this._dropdownCards.length; i++) {
                var card = this._dropdownCards[i];
                if (dropLocalX >= card._anchorX - 2 && dropLocalX <= card._anchorX + POPUP_CARD_W + 2 &&
                    dropLocalY >= card._anchorY - 2 && dropLocalY <= card._anchorY + POPUP_CARD_H + 2) {
                    if (card._actor) {
                        out.kind = 'actor'; out.index = i;
                        out.actor = card._actor; out.item = null;
                        out.entry = null; out.usable = false;
                        return out;
                    }
                }
            }
            return null;
        }

        var localX = px - this._panelRoot.x;
        var localY = py - this._panelRoot.y;
        for (var c = 0; c < this._cellSprites.length; c++) {
            var sp = this._cellSprites[c];
            if (localX >= sp._anchorX - 2 && localX <= sp._anchorX + ICON_SIZE + 2 &&
                localY >= sp._anchorY - 2 && localY <= sp._anchorY + ICON_SIZE + 2) {
                var entry = sp._entry;
                if (entry && entry.gold) {
                    out.kind = 'gold'; out.index = sp._entryIndex;
                    out.actor = null; out.item = null;
                    out.entry = entry; out.usable = false;
                    return out;
                }
                if (entry && entry.item) {
                    out.kind = 'item'; out.index = sp._entryIndex;
                    out.actor = null; out.item = entry.item;
                    out.entry = entry;
                    out.usable = !!sp._usable;
                    return out;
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
            return a.name() + ' · HP ' + a.hp + '/' + a.mhp;
        }
        if (payload.kind === 'gold' && payload.entry) {
            var goldParts = ['Gold', 'x' + payload.entry.count];
            if (payload.entry.stackCount > 1) {
                goldParts.push('total x' + payload.entry.total);
            }
            return goldParts.join(' · ');
        }
        if (payload.kind === 'item' && payload.item) {
            var entry = payload.entry;
            var count = entry ? entry.count :
                (($gameParty && $gameParty.numItems) ?
                    $gameParty.numItems(payload.item) : 0);
            var parts = [payload.item.name, 'x' + count];
            if (entry && entry.stackCount > 1) {
                parts.push('total x' + entry.total);
            }
            if (!payload.usable) parts.push('Unavailable');
            return parts.join(' · ');
        }
        return '';
    };

    PartyMenu_ItemSubViewController.prototype._updateHoverTooltip = function() {
        var pos = this._getCursorXY();
        var hovered = this._getHoveredTargetAt(pos.x, pos.y);
        if (!hovered) {
            this._hoverKey = '';
            this._hoverPayload = null;
            this._hoverSig = null;
            this._resetHoverTooltip();
            return;
        }
        // Key/text rebuild only when the hovered identity or a
        // displayed field changes (C1/C2); updateHover still runs
        // per frame for the core delay + cursor tracking.
        var actor = hovered.actor;
        var entry = hovered.entry;
        var sig = this._hoverSig;
        var hoverHp = actor ? actor.hp : 0;
        var hoverMhp = (!sig || sig.actor !== actor ||
            sig.hp !== hoverHp) ? (actor ? actor.mhp : 0) : sig.mhp;
        if (!sig || sig.kind !== hovered.kind ||
                sig.index !== hovered.index ||
                sig.actor !== actor || sig.item !== hovered.item ||
                sig.entry !== entry || sig.usable !== hovered.usable ||
                sig.hp !== hoverHp ||
                sig.mhp !== hoverMhp ||
                sig.count !== (entry ? entry.count : 0) ||
                sig.total !== (entry ? entry.total : 0)) {
            this._hoverSig = {
                kind: hovered.kind, index: hovered.index,
                actor: actor, item: hovered.item, entry: entry,
                usable: hovered.usable,
                hp: hoverHp,
                mhp: hoverMhp,
                count: entry ? entry.count : 0,
                total: entry ? entry.total : 0
            };
            if (hovered.kind === 'actor') {
                this._hoverKey = 'popup_' + hovered.index + '_' +
                    actor.actorId();
            } else if (hovered.kind === 'gold') {
                this._hoverKey = 'gold_' + hovered.index;
            } else {
                this._hoverKey = 'item_' + hovered.index + '_' +
                    hovered.item.id;
            }
            this._hoverTextCache = this._formatTooltipText(hovered);
        }
        this._hoverPayload = hovered;
        if (DC.pointer.consumeMoved()) {
            this._resetHoverTooltip();
            return;
        }
        // Identical key/text/cursor with the tooltip already
        // shown: core show() would only reposition to the same
        // point and re-measure the same text (C3/C4).
        if (this._tooltipSpr.visible &&
                this._tooltipShownKey === this._hoverKey &&
                this._tooltipShownText === this._hoverTextCache &&
                this._tooltipShownX === pos.x &&
                this._tooltipShownY === pos.y) {
            return;
        }
        this._tooltipActive = true;
        this._tooltipShownKey = this._hoverKey;
        this._tooltipShownText = this._hoverTextCache;
        this._tooltipShownX = pos.x;
        this._tooltipShownY = pos.y;
        this._tooltipSpr.updateHover(this._hoverKey,
            this._hoverTextCache, pos.x, pos.y);
    };

    // ================================================================
    // Navigation, Wheel Scrolling, Actor Tab Keys & Unified Hit-Testing
    // ================================================================
    PartyMenu_ItemSubViewController.prototype._scrollByWheel = function(dir) {
        if (this._dropdownOpen) {
            var members = $gameParty ? $gameParty.battleMembers() : [];
            if (members.length > 1) {
                this._dropdownIndex = (this._dropdownIndex + dir + members.length) % members.length;
                DC.audio.hover();
                this._syncPopupPreview();
            }
            return;
        }
        this._clearGoldHover();
        if (this._totalRows > this._visibleRows) {
            var maxScroll = this._totalRows - this._visibleRows;
            var nextRow = Math.max(0, Math.min(maxScroll, this._scrollRow + dir));
            if (nextRow !== this._scrollRow) {
                this._scrollRow = nextRow;
                var cols = this._activeCols || 1;
                var entries = this._entries();
                var candidate = this._scrollRow * cols;
                if (candidate < entries.length &&
                        entries[candidate].selectable) {
                    this._selectedIndex = candidate;
                }
                // Gold-only rows keep the prior item selection;
                // preserveScrollRow stops refresh snapping back.
                DC.audio.hover();
                this._refreshCells(true);
                this._refreshDescription();
            }
        } else if (this._selectableCount() > 1) {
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
        var cols = this._activeCols || 1;
        var direct = this._cellSprites[entryIndex - this._scrollRow * cols];
        if (direct && direct._entryIndex === entryIndex) return direct;
        for (var i = 0; i < this._cellSprites.length; i++) {
            if (this._cellSprites[i]._entryIndex === entryIndex) {
                return this._cellSprites[i];
            }
        }
        return null;
    };

    PartyMenu_ItemSubViewController.prototype._moveSelection = function(dCol, dRow) {
        // Keyboard navigation stays on items and reclaims the
        // snake/description from a parked gold hover, even when
        // the selection itself cannot move (single item).
        this._clearGoldHover();
        var entries = this._entries();
        this._clampSelection(entries);
        var count = this._selectableCount(entries);
        if (count <= 1 || this._selectedIndex < 0) return;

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
        this._clampSelection(entries);

        DC.audio.hover();
        this._refreshCells();
        this._refreshDescription();
    };

    PartyMenu_ItemSubViewController.prototype._applyItemToActor = function(item, actor, cardIndex) {
        var card = (typeof cardIndex === 'number') ? this._dropdownCards[cardIndex] : null;
        if (!item || !actor || !this._isUsableInMenu(item)) {
            if (card) card.triggerWiggle();
            DC.audio.buzzer();
            return;
        }
        var user = (this._scene && this._scene.currentActor) ? this._scene.currentActor() : actor;
        var targets = (item.scope === 8 || item.scope === 10) ? $gameParty.members() :
            (item.scope === 11 ? [user] : [actor]);
        var action = new Game_Action(user);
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
            var usedEntry = this._selectedEntry();
            var usedStackIndex = usedEntry ? usedEntry.stackIndex : 0;
            var prevSelectedIndex = this._selectedIndex;
            $gameParty.consumeItem(item);
            this._entriesFrame = null;
            this._usableMemoItem = null;
            if (window.RelicGridCore) window.RelicGridCore.refreshActorGrants(actor);
            SoundManager.playUseItem();
            this._dropdownOpen = false;
            this._dropdownContainer.visible = false;
            this._resetHoverTooltip();
            // Stacks may shrink (100 -> 99): stay on the same item
            // stack where possible instead of landing on gold/next.
            var nextEntries = this._entries();
            var sameItem = [];
            for (var e = 0; e < nextEntries.length; e++) {
                if (!nextEntries[e].gold &&
                        nextEntries[e].item === item) {
                    sameItem.push(e);
                }
            }
            if (sameItem.length > 0) {
                this._selectedIndex = sameItem[Math.min(
                    usedStackIndex, sameItem.length - 1)];
            } else {
                this._selectedIndex = prevSelectedIndex;
                this._clampSelection(nextEntries);
            }
            this._computeTargetDimensions();
            this._refreshCells();
            this._refreshDescription();
            if (this._scene && typeof this._scene._refreshAll === 'function') {
                this._scene._refreshAll();
            }
        } else {
            if (card) card.triggerWiggle();
            DC.audio.buzzer();
        }
    };

    PartyMenu_ItemSubViewController.prototype._activateFocus = function() {
        this._clearGoldHover();
        var item = this._selectedItem();
        var cellSpr = this._findCellSprite(this._selectedIndex);
        if (!item || !this._isUsableInMenu(item)) {
            if (cellSpr) cellSpr._wiggleFrames = WIGGLE_DURATION;
            DC.audio.buzzer();
            return;
        }
        if (cellSpr) cellSpr._vibrateFrames = BTN_VIBRATE_FRAMES;

        var members = $gameParty ? $gameParty.battleMembers() : [];
        if (members.length <= 0) {
            if (cellSpr) cellSpr._wiggleFrames = WIGGLE_DURATION;
            DC.audio.buzzer();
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
        DC.audio.confirm();
        this._refreshDropdown();
    };

    PartyMenu_ItemSubViewController.prototype._hitTestAt = function(px, py) {
        var out = this._hitScratch;
        if (this._dropdownOpen && this._dropdownContainer.visible) {
            var dropLocalX = px - this._dropdownContainer.x;
            var dropLocalY = py - this._dropdownContainer.y;
            for (var i = 0; i < this._dropdownCards.length; i++) {
                var card = this._dropdownCards[i];
                if (dropLocalX >= card._anchorX - 2 && dropLocalX <= card._anchorX + POPUP_CARD_W + 2 &&
                    dropLocalY >= card._anchorY - 2 && dropLocalY <= card._anchorY + POPUP_CARD_H + 2) {
                    out.target = 'popup_card'; out.index = i;
                    return out;
                }
            }
            out.target = 'popup_outside'; out.index = -1;
            return out;
        }

        var localX = px - this._panelRoot.x;
        var localY = py - this._panelRoot.y;
        for (var c = 0; c < this._cellSprites.length; c++) {
            var sp = this._cellSprites[c];
            if (localX >= sp._anchorX - 2 && localX <= sp._anchorX + ICON_SIZE + 2 &&
                localY >= sp._anchorY - 2 && localY <= sp._anchorY + ICON_SIZE + 2) {
                out.target = (sp._entry && sp._entry.gold) ?
                    'gold_cell' : 'item_cell';
                out.index = sp._entryIndex;
                return out;
            }
        }
        return null;
    };

    PartyMenu_ItemSubViewController.prototype._updateInput = function() {
        // MAJOR-07: document wheel listener is the single wheel
        // authority; TouchInput.wheelY polling removed (double step).

        if (Input.isTriggered('cancel') || TouchInput.isCancelled()) {
            if (TouchInput && TouchInput._cancelled !== undefined) TouchInput._cancelled = false;
            if (this._dropdownOpen) {
                this._dropdownOpen = false;
                this._dropdownContainer.visible = false;
                this._resetHoverTooltip();
                DC.audio.cancel();
                return;
            }
            this._scene._handleCancel();
            return;
        }

        this._pollActorTabKeys();

        if (this._dropdownOpen) {
            var cardCount = this._dropdownCards.length;
            if (Input.isRepeated('left') || Input.isRepeated('up')) {
                this._dropdownIndex = (this._dropdownIndex - 1 + cardCount) % cardCount;
                DC.audio.hover();
                this._syncPopupPreview();
            } else if (Input.isRepeated('right') || Input.isRepeated('down')) {
                this._dropdownIndex = (this._dropdownIndex + 1) % cardCount;
                DC.audio.hover();
                this._syncPopupPreview();
            } else if (Input.isTriggered('ok')) {
                var okCard = this._dropdownCards[this._dropdownIndex];
                this._applyItemToActor(this._selectedItem(),
                    okCard ? okCard._actor : null, this._dropdownIndex);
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
            if (moved) {
                if (hit && hit.target === 'popup_card' && this._dropdownIndex !== hit.index) {
                    this._dropdownIndex = hit.index;
                    DC.audio.hover();
                    this._syncPopupPreview();
                } else if (hit && hit.target === 'gold_cell') {
                    this._setGoldHover(hit.index, true);
                } else if (hit && hit.target === 'item_cell') {
                    this._clearGoldHover();
                    if (this._selectedIndex !== hit.index) {
                        this._selectedIndex = hit.index;
                        DC.audio.hover();
                        this._refreshDescription();
                    }
                } else if (!hit || hit.target !== 'popup_card') {
                    this._clearGoldHover();
                }
            }

            if (TouchInput.isTriggered()) {
                this._resetHoverTooltip();
                if (TouchInput._triggered !== undefined) TouchInput._triggered = false;
                if (TouchInput._released !== undefined) TouchInput._released = false;
                if (hit) {
                    if (hit.target === 'popup_card') {
                        var hitCard = this._dropdownCards[hit.index];
                        this._dropdownIndex = hit.index;
                        this._applyItemToActor(this._selectedItem(),
                            hitCard ? hitCard._actor : null, hit.index);
                    } else if (hit.target === 'popup_outside') {
                        this._dropdownOpen = false;
                        this._dropdownContainer.visible = false;
                        DC.audio.cancel();
                    } else if (hit.target === 'gold_cell') {
                        // Tap/click shows snake + description only;
                        // gold is never usable from here.
                        this._setGoldHover(hit.index,
                            this._goldHoverIndex !== hit.index);
                    } else if (hit.target === 'item_cell') {
                        this._clearGoldHover();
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

        var coinReady = !!(this._coinBmp && this._coinBmp.isReady() &&
            this._coinBmp.width > 0);
        if (coinReady !== this._lastCoinReady) {
            this._lastCoinReady = coinReady;
            this._refreshCells(true);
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

        this._curMainW += (this._targetMainW - this._curMainW) * WINDOW_RESIZE_SPEED;
        this._curMainH += (this._targetMainH - this._curMainH) * WINDOW_RESIZE_SPEED;
        // Snap the asymptotic resize tail (C3): sub-0.05px window
        // sizes otherwise dirty the nine-slice layout every frame.
        if (Math.abs(this._targetMainW - this._curMainW) < 0.05) {
            this._curMainW = this._targetMainW;
        }
        if (Math.abs(this._targetMainH - this._curMainH) < 0.05) {
            this._curMainH = this._targetMainH;
        }

        // Gold-only description reveal/collapse (S19 standard).
        var descTarget = (this._selectedItem() ||
            this._goldHoverIndex >= 0) ? 1 : 0;
        if (this._goldDescProgress !== descTarget) {
            var descStep = PAGE_TRANS_SPEED;
            this._goldDescProgress = descTarget > this._goldDescProgress ?
                Math.min(descTarget, this._goldDescProgress + descStep) :
                Math.max(descTarget, this._goldDescProgress - descStep);
            if (this._goldDescProgress <= 0 && this._goldDescEntry) {
                this._goldDescEntry = null;
                this._refreshDescription();
            }
        }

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
    function makePartyMenu_ItemSubViewController(scene) {
        scene._itemSubView = new PartyMenu_ItemSubViewController(scene);
    }
    Scene_PartyMenu.prototype.create = function() {
        _PMIS_Scene_PartyMenu_create.call(this);
        // PartyMenuPrewarm may defer this construction to an
        // idle Scene_Map slice (same order, same z-order).
        if (!(window.PartyMenuPrewarm &&
                window.PartyMenuPrewarm.defer(this, 'item',
                    makePartyMenu_ItemSubViewController))) {
            makePartyMenu_ItemSubViewController(this);
        }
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
            DC.audio.confirm();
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
            DC.audio.cancel();
            return;
        }
        _PMIS_Scene_PartyMenu_handleCancel.call(this);
    };

    var _PMIS_Scene_PartyMenu_update = Scene_PartyMenu.prototype.update;
    Scene_PartyMenu.prototype.update = function() {
        if (this._activeSubPanel === 'item' && this._itemSubView && this._itemSubView.isVisible()) {
            Scene_Base.prototype.update.call(this);
            this._itemSubView.update();
            this._updateSubViewGrayscale();
            return;
        }
        _PMIS_Scene_PartyMenu_update.call(this);
    };
})();