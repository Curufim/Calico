/*:
 * @plugindesc v1.4 Phase 3 (Part 2) Party Menu Skills Sub-View: matches RelicGridSubView visual fidelity, full mouse/pointer + keyboard support, damped cell/card press vibration & invalid wiggle, delayed dynamic-width hover tooltip, quartic ease-out open transition, smooth dimming, and clean listener lifecycle.
 * @author
 *
 * @param Image Directory
 * @desc Folder path for UI and portrait sprites (with trailing slash).
 * @default img/battle/
 *
 * @param Dim Opacity
 * @desc Background dim overlay opacity (0-255) while submenu is open.
 * @default 135
 *
 * @param Left Arrow Key
 * @desc Keyboard key code for cycling to previous actor tab (default 81 = Q).
 * @default 81
 *
 * @param Right Arrow Key
 * @desc Keyboard key code for cycling to next actor tab (default 69 = E).
 * @default 69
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
 * @param Physical SE
 * @desc SE filename (audio/se/) played when confirming a Physical skill. Leave empty for none.
 * @default
 *
 * @help
 * PartyMenu_SkillsSubView.js (Phase 3 - Part 2, v1.4)
 * ====================================================
 * Load AFTER Scene_PartyMenu.js.
 *
 * SPRITES (in img/battle/ by default, with automatic fallbacks):
 *   window_main.png        - 96x96 px (32x32 corners)
 *   window_description.png - 96x96 px (32x32 corners)
 *   status_window.png      - 96x96 px (32x32 corners) - target popup box
 *   element_frame.png      - 32x37 px
 *   element_fire.png       - 32x32 px
 *   element_water.png      - 32x32 px
 *   element_air.png        - 32x32 px
 *   element_earth.png      - 32x32 px
 *   element_physical.png   - 32x32 px
 *   element_special.png    - 32x32 px
 *   empty_icon_frame.png   - 48x48 px
 *   gauge_mini_empty.png   - 48x8 px
 *   hp_mini_full.png       - 48x8 px
 *   mp_mini_full.png       - 48x8 px
 *
 * NOTE TAGS:
 *   Actor note: $portrait:actor1  (loads img/battle/actor1.png)
 *   Skill note: $special, $lb:1..3, $fire, $water, $air, $earth, $physical
 */
(function() {
    'use strict';

    var PLUGIN_NAME   = 'PartyMenu_SkillsSubView';
    var params        = PluginManager.parameters(PLUGIN_NAME);
    var IMG_DIR       = String(params['Image Directory'] || 'img/battle/');
    var DIM_OPACITY   = Math.max(0, Math.min(255, Number(params['Dim Opacity'] != null ? params['Dim Opacity'] : 135)));
    var KEY_LEFT_TAB  = Number(params['Left Arrow Key'] != null ? params['Left Arrow Key'] : 81);  // Q
    var KEY_RIGHT_TAB = Number(params['Right Arrow Key'] != null ? params['Right Arrow Key'] : 69); // E

    var USE_SE_BY_CATEGORY = {
        special:  String(params['Special SE']  || ''),
        fire:     String(params['Fire SE']     || ''),
        water:    String(params['Water SE']    || ''),
        air:      String(params['Air SE']      || ''),
        earth:    String(params['Earth SE']    || ''),
        physical: String(params['Physical SE'] || '')
    };

    // ================================================================
    // Layout, Typography, Element Badge, Two-Snake & Target Popup
    // ================================================================
    var SLICE_SHEET_SIZE      = 96;
    var CORNER_SIZE           = 32;

    var PANEL_WIDTH           = 560;
    var DESC_WIDTH_RATIO      = 0.80;
    var DESC_HEIGHT           = 76;
    var DESC_TEXT_PAD_X       = 10;
    var DESC_TEXT_PAD_Y       = 16;
    var DESC_LINE_H           = 18;
    var BADGE_CLEARANCE_Y     = 2;
    var VERTICAL_OFFSET_Y     = -48;
    var HORIZONTAL_OFFSET_X   = 0;

    // Typography — Font Sizes & Text X/Y Offsets
    var FONT_SIZE_ENTRY_NAME  = 15;
    var FONT_SIZE_COST        = 14;
    var FONT_SIZE_EMPTY       = 14;
    var FONT_SIZE_DESC        = 14;
    var FONT_SIZE_SCROLL_HINT = 13;
    var TOOLTIP_FONT_SIZE     = 14;
    var TEXT_OUTLINE_WIDTH    = 2;
    var SMALL_OUTLINE_WIDTH   = 2;

    var ENTRY_NAME_OFFSET_X   = 14;
    var ENTRY_NAME_OFFSET_Y   = 0;
    var COST_TEXT_OFFSET_X    = -8;
    var COST_TEXT_OFFSET_Y    = 0;
    var EMPTY_TEXT_OFFSET_X   = 0;
    var EMPTY_TEXT_OFFSET_Y   = 0;
    var DESC_TEXT_OFFSET_X    = 1;
    var DESC_TEXT_OFFSET_Y    = 0;
    var SCROLL_HINT_OFFSET_X  = -138;
    var SCROLL_HINT_OFFSET_Y  = -22;

    var CELL_COLS             = 2;
    var MAX_VISIBLE_ROWS      = 4;
    var CELL_HEIGHT           = 42;
    var CELL_GAP_X            = 12;
    var CELL_GAP_Y            = 8;
    var MAIN_PAD_X            = 26;
    var MAIN_PAD_Y            = 22;

    var ELEMENT_FRAME_W       = 32;
    var ELEMENT_FRAME_H       = 37;
    var ELEMENT_ICON_W        = 32;
    var ELEMENT_ICON_H        = 32;
    var ELEMENT_ICON_OFFSET_X = 1;
    var ELEMENT_ICON_OFFSET_Y = -1;

    var POPUP_PORTRAIT_SIZE   = 48;
    var POPUP_GAUGE_W         = 48;
    var POPUP_GAUGE_H         = 8;
    var POPUP_CARD_W          = 48;
    var POPUP_CARD_H          = POPUP_PORTRAIT_SIZE + POPUP_GAUGE_H * 2;
    var POPUP_CARD_GAP_X      = 14;
    var POPUP_PAD_X           = 20;
    var POPUP_PAD_Y           = 18;

    // Transitions, Dimming & Tactile Feedback
    var PAGE_TRANS_SPEED      = 0.0833;
    var PAGE_SLIDE_X          = 28;
    var WINDOW_RESIZE_SPEED   = 0.35;
    var CURSOR_GLIDE_SPD      = 0.36;
    var COLOR_LERP_SPD        = 0.26;

    var POPUP_BACK_DIM_OPACITY = 140;
    var DISABLED_CELL_OPACITY  = 115;

    var BTN_VIBRATE_FRAMES    = 6;
    var BTN_VIBRATE_AMP_X     = 2.2;
    var BTN_VIBRATE_AMP_Y     = 1.4;
    var WIGGLE_DURATION       = 12;
    var WIGGLE_AMPLITUDE_X    = 6;
    var WIGGLE_FREQ           = 1.25;

    var TOOLTIP_HOVER_MS      = 1000;
    var TOOLTIP_HOVER_FRAMES  = 60;

    var SELECTION_PAD         = 4;
    var POPUP_SELECTION_PAD   = 2;
    var SNAKE_THICKNESS       = 2;
    var SNAKE_LENGTH          = 64;
    var SNAKE_SPEED           = 2.2;
    var SNAKE_TAIL_DESAT      = 0.55;
    var SNAKE_TAIL_DARKEN     = 0.78;
    var SNAKE_MIN_ALPHA       = 0.14;
    var SNAKE_MAX_ALPHA       = 1.00;
    var POPUP_SNAKE_RGB       = { r: 255, g: 216, b: 59 };

    var CATEGORY_STYLES = {
        special:  { border: '#ffd83b', icon: 'element_special',  costColor: '#ffe066' },
        fire:     { border: '#ff4238', icon: 'element_fire',     costColor: '#ff8a80' },
        water:    { border: '#3898ff', icon: 'element_water',    costColor: '#82c4ff' },
        air:      { border: '#cfd8dc', icon: 'element_air',      costColor: '#eceff1' },
        earth:    { border: '#43d668', icon: 'element_earth',    costColor: '#8cf0a5' },
        physical: { border: '#555b64', icon: 'element_physical', costColor: '#b0b7c0' }
    };

    var _bmpCache = {};
    var _fallbackCache = {};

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

    function loadSubmenuBitmap(name) {
        if (!name) return null;
        var clean = String(name).replace(/\.png$/i, '').trim();
        if (!clean) return null;
        if (_bmpCache[clean]) return _bmpCache[clean];
        var bmp = ImageManager.loadBitmap(IMG_DIR, clean, 0, true);
        _bmpCache[clean] = bmp;
        return bmp;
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

    function resolveSkillCategory(skill) {
        var note = (skill && skill.note) ? String(skill.note) : '';
        if (/\$special\b/i.test(note) || /\$lb:[123](?![0-9])/i.test(note)) return 'special';
        if (/\$fire\b/i.test(note) || /\$element:fire\b/i.test(note)) return 'fire';
        if (/\$water\b/i.test(note) || /\$element:water\b/i.test(note)) return 'water';
        if (/\$air\b/i.test(note) || /\$element:air\b/i.test(note)) return 'air';
        if (/\$earth\b/i.test(note) || /\$element:earth\b/i.test(note)) return 'earth';
        if (/\$physical\b/i.test(note) || /\$element:physical\b/i.test(note)) return 'physical';
        if (skill && skill.stypeId === 2) return 'special';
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
            var m = String(skill.note).match(/\$lb:([123])(?![0-9])/i);
            if (m) return Number(m[1]) * 333;
        }
        return skill.tpCost || 0;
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

    function estimateSkillRecovery(user, skill, target) {
        var result = { hp: 0, mp: 0 };
        if (!skill || !target || (target.isDead && target.isDead())) return result;

        var recRate = target.rec != null ? target.rec : 1;
        var hpGain = 0;
        var mpGain = 0;

        var effects = skill.effects || [];
        for (var i = 0; i < effects.length; i++) {
            var ef = effects[i];
            if (!ef) continue;
            if (ef.code === 11) {
                hpGain += (target.mhp * (ef.value1 || 0) + (ef.value2 || 0)) * recRate;
            } else if (ef.code === 12) {
                mpGain += (target.mmp * (ef.value1 || 0) + (ef.value2 || 0)) * recRate;
            }
        }

        if (skill.damage && (skill.damage.type === 3 || skill.damage.type === 4)) {
            try {
                var action = new Game_Action(user || target);
                action.setSkill(skill.id);
                var baseVal = action.evalDamageFormula(target);
                if (typeof baseVal === 'number' && !isNaN(baseVal) && baseVal > 0) {
                    var elemRate = action.calcElementRate(target);
                    var healed = baseVal * elemRate * recRate;
                    if (skill.damage.type === 3) hpGain += healed;
                    if (skill.damage.type === 4) mpGain += healed;
                }
            } catch (e) {}
        }

        result.hp = Math.max(0, Math.round(hpGain));
        result.mp = Math.max(0, Math.round(mpGain));
        return result;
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
        ctx.strokeRect(2, 2, SLICE_SHEET_SIZE - 4, SLICE_SHEET_SIZE - 4);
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

    function getFallbackIconFrame() {
        if (_fallbackCache.iconFrame) return _fallbackCache.iconFrame;
        var bmp = new Bitmap(POPUP_PORTRAIT_SIZE, POPUP_PORTRAIT_SIZE);
        var ctx = bmp._context;
        ctx.save();
        ctx.fillStyle = 'rgba(20, 26, 38, 0.92)';
        ctx.fillRect(0, 0, POPUP_PORTRAIT_SIZE, POPUP_PORTRAIT_SIZE);
        ctx.strokeStyle = 'rgba(200, 214, 238, 0.55)';
        ctx.lineWidth = 2;
        ctx.strokeRect(1, 1, POPUP_PORTRAIT_SIZE - 2, POPUP_PORTRAIT_SIZE - 2);
        ctx.restore();
        bmp._setDirty();
        _fallbackCache.iconFrame = bmp;
        return bmp;
    }

    function getFallbackGauge(isEmpty, isHp) {
        var key = 'g_' + (isEmpty ? 'empty' : (isHp ? 'hp' : 'mp'));
        if (_fallbackCache[key]) return _fallbackCache[key];
        var bmp = new Bitmap(POPUP_GAUGE_W, POPUP_GAUGE_H);
        var ctx = bmp._context;
        ctx.save();
        if (isEmpty) {
            ctx.fillStyle = 'rgba(22, 26, 34, 0.95)';
            ctx.fillRect(0, 0, POPUP_GAUGE_W, POPUP_GAUGE_H);
        } else {
            ctx.fillStyle = isHp ? '#52d669' : '#4aa3ff';
            ctx.fillRect(0, 0, POPUP_GAUGE_W, POPUP_GAUGE_H);
        }
        ctx.restore();
        bmp._setDirty();
        _fallbackCache[key] = bmp;
        return bmp;
    }

    // ================================================================
    // Sprite_PartySkillNineSlice – 96x96 sheet with 32x32 corners
    // ================================================================
    function Sprite_PartySkillNineSlice() {
        this.initialize.apply(this, arguments);
    }
    Sprite_PartySkillNineSlice.prototype = Object.create(Sprite.prototype);
    Sprite_PartySkillNineSlice.prototype.constructor = Sprite_PartySkillNineSlice;

    Sprite_PartySkillNineSlice.prototype.initialize = function(sheetName, isDescFallback) {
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

    Sprite_PartySkillNineSlice.prototype.setSize = function(w, h) {
        var nw = Math.max(CORNER_SIZE * 2, Math.round(w));
        var nh = Math.max(CORNER_SIZE * 2, Math.round(h));
        if (nw !== this._winW || nh !== this._winH) {
            this._winW = nw;
            this._winH = nh;
            this._dirty = true;
        }
    };

    Sprite_PartySkillNineSlice.prototype._activeBitmap = function() {
        if (this._srcBmp && this._srcBmp.isReady() &&
            this._srcBmp.width >= SLICE_SHEET_SIZE && this._srcBmp.height >= SLICE_SHEET_SIZE) {
            return this._srcBmp;
        }
        return getFallbackSliceBitmap(this._isDescFallback);
    };

    Sprite_PartySkillNineSlice.prototype._syncSlices = function() {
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

    Sprite_PartySkillNineSlice.prototype.update = function() {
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
    // Sprite_PartySkillCell – Skill entry with separate base coords,
    // press vibration & invalid horizontal wiggle
    // ================================================================
    function Sprite_PartySkillCell() {
        this.initialize.apply(this, arguments);
    }
    Sprite_PartySkillCell.prototype = Object.create(Sprite.prototype);
    Sprite_PartySkillCell.prototype.constructor = Sprite_PartySkillCell;

    Sprite_PartySkillCell.prototype.initialize = function() {
        Sprite.prototype.initialize.call(this);
        this._bgBmp = new Bitmap(260, CELL_HEIGHT);
        this.bitmap = this._bgBmp;
        this._anchorX = 0;
        this._anchorY = 0;
        this._vibrateFrames = 0;
        this._wiggleFrames = 0;
        this._targetOpacity = 255;
    };

    Sprite_PartySkillCell.prototype.setBasePos = function(x, y) {
        this._anchorX = Math.round(x);
        this._anchorY = Math.round(y);
        if (this._vibrateFrames <= 0 && this._wiggleFrames <= 0) {
            this.x = this._anchorX;
            this.y = this._anchorY;
        }
    };

    Sprite_PartySkillCell.prototype.triggerPressVibration = function() {
        this._vibrateFrames = BTN_VIBRATE_FRAMES;
    };

    Sprite_PartySkillCell.prototype.triggerWiggle = function() {
        this._wiggleFrames = WIGGLE_DURATION;
    };

    Sprite_PartySkillCell.prototype.setTargetOpacity = function(op) {
        this._targetOpacity = Math.max(0, Math.min(255, Math.round(op)));
    };

    Sprite_PartySkillCell.prototype.update = function() {
        Sprite.prototype.update.call(this);

        if (this.opacity !== this._targetOpacity) {
            this.opacity += Math.sign(this._targetOpacity - this.opacity) *
                            Math.min(Math.abs(this._targetOpacity - this.opacity), 24);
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
    // Sprite_PartySkillActorCard – 48x48 portrait + 48x8 HP/MP gauges
    // with separate base coords, press vibration & invalid wiggle
    // ================================================================
    function Sprite_PartySkillActorCard() {
        this.initialize.apply(this, arguments);
    }
    Sprite_PartySkillActorCard.prototype = Object.create(Sprite.prototype);
    Sprite_PartySkillActorCard.prototype.constructor = Sprite_PartySkillActorCard;

    Sprite_PartySkillActorCard.prototype.initialize = function(actor) {
        Sprite.prototype.initialize.call(this);
        this._actor = actor;
        this._previewHpGain = 0;
        this._previewMpGain = 0;
        this._pulsePhase = 0;
        this._anchorX = 0;
        this._anchorY = 0;
        this._vibrateFrames = 0;
        this._wiggleFrames = 0;

        this._frameBmp = loadSubmenuBitmap('empty_icon_frame');
        this._hpEmptyBmp = loadSubmenuBitmap('gauge_mini_empty');
        this._hpFullBmp = loadSubmenuBitmap('hp_mini_full');
        this._mpEmptyBmp = loadSubmenuBitmap('gauge_mini_empty');
        this._mpFullBmp = loadSubmenuBitmap('mp_mini_full');

        this._frameSpr = new Sprite();
        this._frameSpr.x = 0;
        this._frameSpr.y = 0;
        this.addChild(this._frameSpr);

        this._portraitSpr = new Sprite();
        this._portraitSpr.x = 0;
        this._portraitSpr.y = 0;
        this.addChild(this._portraitSpr);

        this._hpBgSpr = new Sprite();
        this._hpBgSpr.x = 0;
        this._hpBgSpr.y = POPUP_PORTRAIT_SIZE;
        this.addChild(this._hpBgSpr);

        this._hpPreviewSpr = new Sprite();
        this._hpPreviewSpr.x = 0;
        this._hpPreviewSpr.y = POPUP_PORTRAIT_SIZE;
        this._hpPreviewSpr.tint = 0x9bffb8;
        this.addChild(this._hpPreviewSpr);

        this._hpFillSpr = new Sprite();
        this._hpFillSpr.x = 0;
        this._hpFillSpr.y = POPUP_PORTRAIT_SIZE;
        this.addChild(this._hpFillSpr);

        this._mpBgSpr = new Sprite();
        this._mpBgSpr.x = 0;
        this._mpBgSpr.y = POPUP_PORTRAIT_SIZE + POPUP_GAUGE_H;
        this.addChild(this._mpBgSpr);

        this._mpPreviewSpr = new Sprite();
        this._mpPreviewSpr.x = 0;
        this._mpPreviewSpr.y = POPUP_PORTRAIT_SIZE + POPUP_GAUGE_H;
        this._mpPreviewSpr.tint = 0x99dcff;
        this.addChild(this._mpPreviewSpr);

        this._mpFillSpr = new Sprite();
        this._mpFillSpr.x = 0;
        this._mpFillSpr.y = POPUP_PORTRAIT_SIZE + POPUP_GAUGE_H;
        this.addChild(this._mpFillSpr);

        this.refresh();
    };

    Sprite_PartySkillActorCard.prototype.setBasePos = function(x, y) {
        this._anchorX = Math.round(x);
        this._anchorY = Math.round(y);
        if (this._vibrateFrames <= 0 && this._wiggleFrames <= 0) {
            this.x = this._anchorX;
            this.y = this._anchorY;
        }
    };

    Sprite_PartySkillActorCard.prototype.triggerPressVibration = function() {
        this._vibrateFrames = BTN_VIBRATE_FRAMES;
    };

    Sprite_PartySkillActorCard.prototype.triggerWiggle = function() {
        this._wiggleFrames = WIGGLE_DURATION;
    };

    Sprite_PartySkillActorCard.prototype.setPreviewRecovery = function(hpGain, mpGain) {
        var dead = !!(this._actor && this._actor.isDead && this._actor.isDead());
        this._previewHpGain = dead ? 0 : Math.max(0, Number(hpGain) || 0);
        this._previewMpGain = dead ? 0 : Math.max(0, Number(mpGain) || 0);
    };

    Sprite_PartySkillActorCard.prototype.refresh = function() {
        var actor = this._actor;
        if (!actor) return;

        var isDead = !!(actor.isDead && actor.isDead());

        var frameBmp = (this._frameBmp && this._frameBmp.isReady() && this._frameBmp.width > 0)
            ? this._frameBmp
            : getFallbackIconFrame();
        this._frameSpr.bitmap = frameBmp;
        this._frameSpr.setFrame(0, 0, frameBmp.width, frameBmp.height);
        this._frameSpr.scale.x = POPUP_PORTRAIT_SIZE / frameBmp.width;
        this._frameSpr.scale.y = POPUP_PORTRAIT_SIZE / frameBmp.height;
        this._frameSpr.opacity = isDead ? 140 : 255;

        var ptBmp = loadPortraitBitmap(actor);
        if (ptBmp && ptBmp.isReady() && ptBmp.width > 0 && ptBmp.height > 0) {
            this._portraitSpr.bitmap = ptBmp;
            this._portraitSpr.setFrame(0, 0, ptBmp.width, ptBmp.height);
            var fitScale = Math.min(POPUP_PORTRAIT_SIZE / ptBmp.width, POPUP_PORTRAIT_SIZE / ptBmp.height);
            var drawW = ptBmp.width * fitScale;
            var drawH = ptBmp.height * fitScale;
            this._portraitSpr.scale.x = fitScale;
            this._portraitSpr.scale.y = fitScale;
            this._portraitSpr.x = Math.round((POPUP_PORTRAIT_SIZE - drawW) * 0.5);
            this._portraitSpr.y = Math.round((POPUP_PORTRAIT_SIZE - drawH) * 0.5);
            this._portraitSpr.setColorTone(isDead ? [0, 0, 0, 255] : [0, 0, 0, 0]);
            this._portraitSpr.opacity = isDead ? 105 : 255;
            this._portraitSpr.visible = true;
        } else {
            this._portraitSpr.visible = false;
        }

        if (isDead) {
            this._hpBgSpr.visible = false;
            this._hpPreviewSpr.visible = false;
            this._hpFillSpr.visible = false;
            this._mpBgSpr.visible = false;
            this._mpPreviewSpr.visible = false;
            this._mpFillSpr.visible = false;
            return;
        }

        this._hpBgSpr.visible = true;
        this._mpBgSpr.visible = true;

        this._pulsePhase = (this._pulsePhase + 0.14) % (Math.PI * 2);
        var pulseAlpha = Math.round(135 + 85 * Math.sin(this._pulsePhase));

        var hpEmpty = (this._hpEmptyBmp && this._hpEmptyBmp.isReady() && this._hpEmptyBmp.width > 0)
            ? this._hpEmptyBmp
            : getFallbackGauge(true, true);
        var hpFull = (this._hpFullBmp && this._hpFullBmp.isReady() && this._hpFullBmp.width > 0)
            ? this._hpFullBmp
            : getFallbackGauge(false, true);

        this._hpBgSpr.bitmap = hpEmpty;
        this._hpBgSpr.setFrame(0, 0, hpEmpty.width, hpEmpty.height);
        this._hpBgSpr.scale.x = POPUP_GAUGE_W / hpEmpty.width;
        this._hpBgSpr.scale.y = POPUP_GAUGE_H / hpEmpty.height;

        var hpScaleX = POPUP_GAUGE_W / Math.max(1, hpFull.width);
        var hpScaleY = POPUP_GAUGE_H / Math.max(1, hpFull.height);
        var hpRate = actor.mhp > 0 ? Math.max(0, Math.min(1, actor.hp / actor.mhp)) : 0;
        var hpSrcW = Math.max(0, Math.floor(hpFull.width * hpRate));

        this._hpFillSpr.bitmap = hpFull;
        this._hpFillSpr.setFrame(0, 0, hpSrcW, hpFull.height);
        this._hpFillSpr.scale.x = hpScaleX;
        this._hpFillSpr.scale.y = hpScaleY;
        this._hpFillSpr.visible = hpSrcW > 0;

        var projHp = actor.mhp > 0 ? Math.min(actor.mhp, actor.hp + this._previewHpGain) : actor.hp;
        var projHpRate = actor.mhp > 0 ? Math.max(0, Math.min(1, projHp / actor.mhp)) : 0;
        var projHpSrcW = Math.max(0, Math.floor(hpFull.width * projHpRate));
        if (this._previewHpGain > 0 && projHpSrcW > hpSrcW) {
            this._hpPreviewSpr.bitmap = hpFull;
            this._hpPreviewSpr.setFrame(hpSrcW, 0, projHpSrcW - hpSrcW, hpFull.height);
            this._hpPreviewSpr.x = Math.round(hpSrcW * hpScaleX);
            this._hpPreviewSpr.scale.x = hpScaleX;
            this._hpPreviewSpr.scale.y = hpScaleY;
            this._hpPreviewSpr.opacity = pulseAlpha;
            this._hpPreviewSpr.visible = true;
        } else {
            this._hpPreviewSpr.visible = false;
        }

        var mpEmpty = (this._mpEmptyBmp && this._mpEmptyBmp.isReady() && this._mpEmptyBmp.width > 0)
            ? this._mpEmptyBmp
            : getFallbackGauge(true, false);
        var mpFull = (this._mpFullBmp && this._mpFullBmp.isReady() && this._mpFullBmp.width > 0)
            ? this._mpFullBmp
            : getFallbackGauge(false, false);

        this._mpBgSpr.bitmap = mpEmpty;
        this._mpBgSpr.setFrame(0, 0, mpEmpty.width, mpEmpty.height);
        this._mpBgSpr.scale.x = POPUP_GAUGE_W / mpEmpty.width;
        this._mpBgSpr.scale.y = POPUP_GAUGE_H / mpEmpty.height;

        var mpScaleX = POPUP_GAUGE_W / Math.max(1, mpFull.width);
        var mpScaleY = POPUP_GAUGE_H / Math.max(1, mpFull.height);
        var mpRate = actor.mmp > 0 ? Math.max(0, Math.min(1, actor.mp / actor.mmp)) : 0;
        var mpSrcW = Math.max(0, Math.floor(mpFull.width * mpRate));

        this._mpFillSpr.bitmap = mpFull;
        this._mpFillSpr.setFrame(0, 0, mpSrcW, mpFull.height);
        this._mpFillSpr.scale.x = mpScaleX;
        this._mpFillSpr.scale.y = mpScaleY;
        this._mpFillSpr.visible = mpSrcW > 0;

        var projMp = actor.mmp > 0 ? Math.min(actor.mmp, actor.mp + this._previewMpGain) : actor.mp;
        var projMpRate = actor.mmp > 0 ? Math.max(0, Math.min(1, projMp / actor.mmp)) : 0;
        var projMpSrcW = Math.max(0, Math.floor(mpFull.width * projMpRate));
        if (this._previewMpGain > 0 && projMpSrcW > mpSrcW) {
            this._mpPreviewSpr.bitmap = mpFull;
            this._mpPreviewSpr.setFrame(mpSrcW, 0, projMpSrcW - mpSrcW, mpFull.height);
            this._mpPreviewSpr.x = Math.round(mpSrcW * mpScaleX);
            this._mpPreviewSpr.scale.x = mpScaleX;
            this._mpPreviewSpr.scale.y = mpScaleY;
            this._mpPreviewSpr.opacity = pulseAlpha;
            this._mpPreviewSpr.visible = true;
        } else {
            this._mpPreviewSpr.visible = false;
        }
    };

    Sprite_PartySkillActorCard.prototype.update = function() {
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
            this.x = this._anchorX;
            this.y = this._anchorY;
        }
    };

    // ================================================================
    // PartyMenu_SkillsSubViewController – RelicGridSubView Visual Fidelity
    // ================================================================
    function PartyMenu_SkillsSubViewController(scene) {
        this._scene = scene;
        this._visible = false;
        this._openProgress = 0;
        this._actor = null;
        this._entries = [];
        this._index = -1;
        this._scrollRow = 0;
        this._pulseTick = 0;
        this._snakeHeadDist = 0;
        this._popupSnakeDist = 0;
        this._dropdownOpen = false;
        this._dropdownIndex = 0;
        this._lastActorId = null;
        this._lastMouseX = -1;
        this._lastMouseY = -1;
        this._prevLeftHeld = false;
        this._prevRightHeld = false;
        this._wheelDeltaAccum = 0;
        this._panelBaseX = 0;
        this._panelBaseY = 0;
        this._panelOpacityEase = 255;

        // Hover tooltip state
        this._hoverX = null;
        this._hoverY = null;
        this._hoverKey = '';
        this._hoverPayload = null;
        this._hoverStartMs = 0;
        this._hoverFrames = 0;
        this._tooltipVisible = false;
        this._tooltipText = '';

        this._descW = Math.round(PANEL_WIDTH * DESC_WIDTH_RATIO);
        this._descWTarget = this._descW;
        this._descWCur = this._descW;
        this._descTextLeftInset = CORNER_SIZE + DESC_TEXT_PAD_X;
        this._descTextRightInset = CORNER_SIZE + DESC_TEXT_PAD_X;
        this._badgeZoneH = BADGE_CLEARANCE_Y * 2 + ELEMENT_FRAME_H;

        this._curMainW = PANEL_WIDTH;
        this._curMainH = 140;
        this._targetMainW = PANEL_WIDTH;
        this._targetMainH = 140;

        this._selRect = { x: 0, y: 0, w: 200, h: CELL_HEIGHT, init: false };
        this._popupSelRect = { x: 0, y: 0, w: POPUP_CARD_W, h: POPUP_CARD_H, init: false };
        this._curRgb = hexToRgb(CATEGORY_STYLES.physical.border);

        this._onHoverMove = function(event) {
            if (!event || !window.Graphics) return;
            this._hoverX = Graphics.pageToCanvasX(event.pageX);
            this._hoverY = Graphics.pageToCanvasY(event.pageY);
            this._resetHoverTooltip();
        }.bind(this);
        this._onMouseDown = function() {
            this._resetHoverTooltip();
        }.bind(this);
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
            document.addEventListener('mousemove', this._onHoverMove);
            document.addEventListener('mousedown', this._onMouseDown);
            document.addEventListener('wheel', this._onWheel, { passive: true });
        }

        this._createLayers();
    }

    PartyMenu_SkillsSubViewController.prototype._resetHoverTooltip = function() {
        this._hoverStartMs = nowMs();
        this._hoverFrames = 0;
        if (this._tooltipVisible) {
            this._tooltipVisible = false;
            if (this._tooltipSpr) this._tooltipSpr.visible = false;
        }
    };

    PartyMenu_SkillsSubViewController.prototype._getCursorXY = function() {
        if (this._hoverX != null && this._hoverY != null) {
            return { x: this._hoverX, y: this._hoverY };
        }
        if (typeof TouchInput !== 'undefined' && TouchInput) {
            return { x: TouchInput.x || 0, y: TouchInput.y || 0 };
        }
        return { x: 0, y: 0 };
    };

    PartyMenu_SkillsSubViewController.prototype.detachListeners = function() {
        if (typeof document !== 'undefined' && document.removeEventListener) {
            if (this._onHoverMove) document.removeEventListener('mousemove', this._onHoverMove);
            if (this._onMouseDown) document.removeEventListener('mousedown', this._onMouseDown);
            if (this._onWheel) document.removeEventListener('wheel', this._onWheel);
        }
    };

    PartyMenu_SkillsSubViewController.prototype._createLayers = function() {
        this._rootLayer = new Sprite();
        this._rootLayer.visible = false;
        this._scene.addChild(this._rootLayer);

        var dimBmp = new Bitmap(Graphics.width, Graphics.height);
        dimBmp.fillRect(0, 0, Graphics.width, Graphics.height, '#000000');
        this._dimSprite = new Sprite(dimBmp);
        this._dimSprite.opacity = 0;
        this._rootLayer.addChild(this._dimSprite);

        this._root = new Sprite();
        this._rootLayer.addChild(this._root);

        this._descWindow = new Sprite_PartySkillNineSlice('window_description', true);
        this._descWindow.setSize(this._descW, DESC_HEIGHT);
        this._descWindow.visible = false;
        this._root.addChild(this._descWindow);

        var descTextW = Math.max(48, this._descW - this._descTextLeftInset - this._descTextRightInset);
        var descTextH = Math.max(20, DESC_HEIGHT - DESC_TEXT_PAD_Y * 2);
        this._descTextSprite = new Sprite(new Bitmap(descTextW + 2, descTextH));
        this._descTextSprite.visible = false;
        this._root.addChild(this._descTextSprite);

        this._mainWindow = new Sprite_PartySkillNineSlice('window_main', false);
        this._root.addChild(this._mainWindow);

        this._cellPool = [];
        for (var i = 0; i < CELL_COLS * MAX_VISIBLE_ROWS; i++) {
            var cell = new Sprite_PartySkillCell();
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

        this._dropdownContainer = new Sprite();
        this._dropdownContainer.visible = false;
        this._dropdownBg = new Sprite_PartySkillNineSlice('status_window', false);
        this._dropdownCardsContainer = new Sprite();
        this._dropdownCards = [];
        this._popupSnakeBorder = new Sprite();
        this._popupSnakeBorder._bmp = new Bitmap(POPUP_CARD_W + POPUP_SELECTION_PAD * 2, POPUP_CARD_H + POPUP_SELECTION_PAD * 2);
        this._popupSnakeBorder.bitmap = this._popupSnakeBorder._bmp;

        this._dropdownContainer.addChild(this._dropdownBg);
        this._dropdownContainer.addChild(this._dropdownCardsContainer);
        this._dropdownContainer.addChild(this._popupSnakeBorder);
        this._rootLayer.addChild(this._dropdownContainer);

        this._tooltipBmp = new Bitmap(220, 22);
        this._tooltipSpr = new Sprite(this._tooltipBmp);
        this._tooltipSpr.visible = false;
        this._rootLayer.addChild(this._tooltipSpr);
    };

    PartyMenu_SkillsSubViewController.prototype.isVisible = function() {
        return !!this._visible;
    };

    PartyMenu_SkillsSubViewController.prototype._currentSceneActor = function() {
        if (this._scene && typeof this._scene.currentActor === 'function') {
            return this._scene.currentActor();
        }
        return ($gameParty && $gameParty.battleMembers) ? $gameParty.battleMembers()[0] : null;
    };

    PartyMenu_SkillsSubViewController.prototype.canOpenForActor = function(actor) {
        return !!(actor && (!actor.isDead || !actor.isDead()));
    };

    PartyMenu_SkillsSubViewController.prototype.open = function() {
        var actor = this._currentSceneActor();
        if (!this.canOpenForActor(actor)) {
            this.close();
            return false;
        }

        this._visible = true;
        this._rootLayer.visible = true;
        this._actor = actor;
        this._lastActorId = this._actor && this._actor.actorId ? this._actor.actorId() : null;
        this._entries = this._buildEntries(this._actor);
        this._index = this._entries.length > 0 ? 0 : -1;
        this._scrollRow = 0;
        this._wheelDeltaAccum = 0;
        this._selRect.init = false;
        this._popupSelRect.init = false;
        this._snakeHeadDist = 0;
        this._popupSnakeDist = 0;
        this._dropdownOpen = false;
        this._dropdownContainer.visible = false;
        this._panelOpacityEase = 255;
        this._lastBadgeIcon = null;
        this._badgeIconLoaded = false;
        this._hoverKey = '';
        this._hoverPayload = null;
        this._resetHoverTooltip();

        if (this._scene._subPanelBanner) this._scene._subPanelBanner.visible = false;
        if (this._scene._snakeSprite) this._scene._snakeSprite.visible = false;

        this._computeTargetDimensions();
        this._curMainW = this._targetMainW;
        this._curMainH = this._targetMainH;

        var entry = this._getSelectedEntry();
        var st = entry ? CATEGORY_STYLES[entry.category] : CATEGORY_STYLES.physical;
        this._curRgb = hexToRgb(st.border);

        this._openProgress = 0;
        this._applyLayoutPositions(0);
        this._refreshCells();
        this._refreshDescription();
        this._refreshElementBadge(true);
        this._refreshDropdown();
        this._syncSelectionBorder(true);
        return true;
    };

    PartyMenu_SkillsSubViewController.prototype.close = function() {
        this._visible = false;
        this._rootLayer.visible = false;
        this._openProgress = 0;
        this._dropdownOpen = false;
        this._dropdownContainer.visible = false;
        this._resetHoverTooltip();

        if (this._scene._snakeSprite) this._scene._snakeSprite.visible = true;
    };

    PartyMenu_SkillsSubViewController.prototype._getSelectedEntry = function() {
        if (!this._entries || this._entries.length === 0 || this._index < 0) return null;
        return this._entries[this._index] || null;
    };

    PartyMenu_SkillsSubViewController.prototype._canCastOutsideBattle = function(actor, skill) {
        if (!actor || !skill || !DataManager.isSkill(skill)) return false;
        if (actor.isDead && actor.isDead()) return false;
        if (skill.stypeId === 0) return false;
        if (skill.occasion === 1 || skill.occasion === 3) return false;
        var tpCost = getSkillTpCost(skill);
        var groupTp = ($gameParty && $gameParty.groupTp) ? $gameParty.groupTp() : 0;
        var canPay = tpCost > 0 ? (groupTp >= tpCost) : (actor.mp >= (actor.skillMpCost ? actor.skillMpCost(skill) : (skill.mpCost || 0)));
        var canUse = actor.canUse ? actor.canUse(skill) : true;
        return !!(canPay && canUse);
    };

    PartyMenu_SkillsSubViewController.prototype._buildEntries = function(actor) {
        var list = [];
        if (!actor) return list;

        var rawSkills = actor.skills ? actor.skills() : [];
        var seen = {};

        for (var i = 0; i < rawSkills.length; i++) {
            var sk = rawSkills[i];
            if (!sk || !sk.name || sk.stypeId === 0) continue;
            if (seen[sk.id]) continue;
            seen[sk.id] = true;

            var tpCost = getSkillTpCost(sk);
            var mpCost = actor.skillMpCost ? actor.skillMpCost(sk) : (sk.mpCost || 0);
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
                enabled: this._canCastOutsideBattle(actor, sk),
                category: resolveSkillCategory(sk)
            });
        }
        return list;
    };

    PartyMenu_SkillsSubViewController.prototype._computeTargetDimensions = function() {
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

    PartyMenu_SkillsSubViewController.prototype._cellGeometry = function(visIndex) {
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

    PartyMenu_SkillsSubViewController.prototype._drawCellBitmap = function(cell, entry, w, h, isSelected) {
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
            cell.setTargetOpacity(255);
            bmp.fontSize = FONT_SIZE_EMPTY;
            bmp.outlineWidth = TEXT_OUTLINE_WIDTH;
            bmp.textColor = 'rgba(200, 210, 225, 0.55)';
            bmp.drawText('No Skills', Math.round(EMPTY_TEXT_OFFSET_X), Math.round(EMPTY_TEXT_OFFSET_Y), Math.max(20, bw - 24), bh, 'center');
            bmp._setDirty();
            return;
        }

        var st = CATEGORY_STYLES[entry.category] || CATEGORY_STYLES.physical;
        ctx.fillStyle = entry.enabled ? st.border : '#6d7584';
        ctx.globalAlpha = entry.enabled ? 0.92 : 0.35;
        ctx.fillRect(0, 4, 4, Math.max(4, bh - 8));
        ctx.restore();

        cell.setTargetOpacity(entry.enabled ? 255 : DISABLED_CELL_OPACITY);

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

    PartyMenu_SkillsSubViewController.prototype._refreshCells = function() {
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
            emptyCell.setBasePos(g0.x, g0.y);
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
            cell.setBasePos(geom.x, geom.y);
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

    PartyMenu_SkillsSubViewController.prototype._refreshDescription = function() {
        var entry = this._getSelectedEntry();
        var hasSelection = !!entry;
        this._descWindow.visible = hasSelection;
        this._descTextSprite.visible = hasSelection;

        var bmp = this._descTextSprite.bitmap;
        bmp.clear();
        if (!entry) return;

        var rawLines = String(entry.description || '').split(/\r?\n/);
        var maxTextW = Math.round(PANEL_WIDTH * DESC_WIDTH_RATIO) - this._descTextLeftInset - this._descTextRightInset;
        var lines = [];
        for (var li = 0; li < rawLines.length; li++) {
            var words = String(rawLines[li] || '').split(' ');
            var cur = '';
            for (var wi = 0; wi < words.length; wi++) {
                var trial = cur ? cur + ' ' + words[wi] : words[wi];
                if (cur && dogicaTextWidth(trial, FONT_SIZE_DESC) > maxTextW) { lines.push(cur); cur = words[wi]; }
                else cur = trial;
            }
            lines.push(cur);
        }
        var longest = 0;
        for (var lj = 0; lj < lines.length; lj++) longest = Math.max(longest, dogicaTextWidth(lines[lj], FONT_SIZE_DESC));
        this._descWTarget = Math.max(220, Math.min(Math.round(PANEL_WIDTH * DESC_WIDTH_RATIO),
            longest + this._descTextLeftInset + this._descTextRightInset + 4));
        this._descTextSprite.bitmap = new Bitmap(Math.max(48, longest + 6), Math.max(20, DESC_HEIGHT - DESC_TEXT_PAD_Y * 2));
        bmp = this._descTextSprite.bitmap;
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

    PartyMenu_SkillsSubViewController.prototype._refreshElementBadge = function(instant) {
        var entry = this._getSelectedEntry();
        var cat = entry ? entry.category : 'physical';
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

    PartyMenu_SkillsSubViewController.prototype._clearPopupCards = function() {
        while (this._dropdownCardsContainer.children.length > 0) {
            this._dropdownCardsContainer.removeChildAt(0);
        }
        this._dropdownCards = [];
    };

    PartyMenu_SkillsSubViewController.prototype._syncPopupPreview = function() {
        if (!this._dropdownOpen || !this._dropdownCards.length) return;
        var user = this._actor;
        var members = $gameParty ? $gameParty.battleMembers() : [];
        var entry = this._getSelectedEntry();
        var skill = entry ? entry.obj : null;
        var isPartyScope = skill && (skill.scope === 8 || skill.scope === 10);

        for (var i = 0; i < this._dropdownCards.length; i++) {
            var card = this._dropdownCards[i];
            var target = members[i];
            if (skill && target && !(target.isDead && target.isDead()) && (isPartyScope || i === this._dropdownIndex)) {
                var rec = estimateSkillRecovery(user, skill, target);
                card.setPreviewRecovery(rec.hp, rec.mp);
            } else {
                card.setPreviewRecovery(0, 0);
            }
        }
    };

    PartyMenu_SkillsSubViewController.prototype._refreshDropdown = function() {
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
            var card = new Sprite_PartySkillActorCard(members[i]);
            card.setBasePos(startX + i * (POPUP_CARD_W + POPUP_CARD_GAP_X), startY);
            this._dropdownCardsContainer.addChild(card);
            this._dropdownCards.push(card);
        }

        this._syncPopupPreview();
        this._syncPopupSnakeCursor(true);
    };

    // ================================================================
    // Two-Snake Animated Perimeter Focus Cursor
    // ================================================================
    PartyMenu_SkillsSubViewController.prototype._getFocusBounds = function() {
        var cols = this._activeCols || CELL_COLS;
        var visSlot = Math.max(0, this._index - this._scrollRow * cols);
        var cell = this._cellPool[visSlot];
        var geom = this._cellGeometry(visSlot);
        if (cell && cell.visible) {
            var sx = cell.scale ? cell.scale.x : 1;
            var sy = cell.scale ? cell.scale.y : 1;
            var w = geom.w * sx;
            var h = geom.h * sy;
            return {
                x: cell.x,
                y: cell.y,
                w: w,
                h: h
            };
        }
        return geom;
    };

    PartyMenu_SkillsSubViewController.prototype._snakePointAtDistance = function(dist, w, h, thick) {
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

    PartyMenu_SkillsSubViewController.prototype._drawSingleSnake = function(ctx, startDist, w, h, thick, headRgb, tailRgb) {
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

    PartyMenu_SkillsSubViewController.prototype._drawChasingSnakeBorder = function(w, h, headRgb) {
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

    PartyMenu_SkillsSubViewController.prototype._syncSelectionBorder = function(instant) {
        if (this._entries.length > 0 && this._index >= 0) {
            this._selectionBorder.visible = true;
            var targetGeom = this._getFocusBounds();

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

    PartyMenu_SkillsSubViewController.prototype._syncPopupSnakeCursor = function(instant) {
        if (!this._dropdownOpen || !this._dropdownCards.length) {
            this._popupSnakeBorder.visible = false;
            return;
        }
        var card = this._dropdownCards[this._dropdownIndex] || this._dropdownCards[0];
        var tx = card.x;
        var ty = card.y;
        var tw = POPUP_CARD_W;
        var th = POPUP_CARD_H;

        if (instant || !this._popupSelRect.init) {
            this._popupSelRect.x = tx;
            this._popupSelRect.y = ty;
            this._popupSelRect.w = tw;
            this._popupSelRect.h = th;
            this._popupSelRect.init = true;
        } else {
            this._popupSelRect.x += (tx - this._popupSelRect.x) * CURSOR_GLIDE_SPD;
            this._popupSelRect.y += (ty - this._popupSelRect.y) * CURSOR_GLIDE_SPD;
            this._popupSelRect.w += (tw - this._popupSelRect.w) * CURSOR_GLIDE_SPD;
            this._popupSelRect.h += (th - this._popupSelRect.h) * CURSOR_GLIDE_SPD;
        }

        var thick = Math.max(1, Math.round(SNAKE_THICKNESS));
        var bw = Math.max(16, Math.round(this._popupSelRect.w + POPUP_SELECTION_PAD * 2));
        var bh = Math.max(16, Math.round(this._popupSelRect.h + POPUP_SELECTION_PAD * 2));

        if (!this._popupSnakeBorder._bmp || this._popupSnakeBorder._bmp.width !== bw || this._popupSnakeBorder._bmp.height !== bh) {
            this._popupSnakeBorder._bmp = new Bitmap(bw, bh);
            this._popupSnakeBorder.bitmap = this._popupSnakeBorder._bmp;
        }

        var bmp = this._popupSnakeBorder._bmp;
        var ctx = bmp._context;
        bmp.clear();

        var perim = Math.max(4, 2 * (bw + bh));
        this._popupSnakeDist = (this._popupSnakeDist + SNAKE_SPEED) % perim;
        var tailRgb = desaturateRgb(POPUP_SNAKE_RGB, SNAKE_TAIL_DESAT, SNAKE_TAIL_DARKEN);

        ctx.save();
        this._drawSingleSnake(ctx, this._popupSnakeDist, bw, bh, thick, POPUP_SNAKE_RGB, tailRgb);
        this._drawSingleSnake(ctx, this._popupSnakeDist + perim * 0.5, bw, bh, thick, POPUP_SNAKE_RGB, tailRgb);
        ctx.restore();
        bmp._setDirty();

        this._popupSnakeBorder.visible = true;
        this._popupSnakeBorder.x = Math.round(this._popupSelRect.x - POPUP_SELECTION_PAD);
        this._popupSnakeBorder.y = Math.round(this._popupSelRect.y - POPUP_SELECTION_PAD);
    };

    // ================================================================
    // Delayed Dynamic-Width Hover Tooltip (Fixed Font Size)
    // ================================================================
    PartyMenu_SkillsSubViewController.prototype._getHoveredTargetAt = function(px, py) {
        if (this._dropdownOpen && this._dropdownContainer.visible) {
            var dMembers = $gameParty ? $gameParty.battleMembers() : [];
            var dropLocalX = px - this._dropdownContainer.x;
            var dropLocalY = py - this._dropdownContainer.y;
            for (var i = 0; i < this._dropdownCards.length; i++) {
                var card = this._dropdownCards[i];
                if (dropLocalX >= card._anchorX - 2 && dropLocalX <= card._anchorX + POPUP_CARD_W + 2 &&
                    dropLocalY >= card._anchorY - 2 && dropLocalY <= card._anchorY + POPUP_CARD_H + 2) {
                    var actor = dMembers[i];
                    if (actor) {
                        return { key: 'popup_' + i + '_' + actor.actorId(), kind: 'actor', actor: actor };
                    }
                }
            }
            return null;
        }

        if (this._entries.length > 0) {
            var cols = this._activeCols || CELL_COLS;
            var startIdx = this._scrollRow * cols;
            var visCapacity = cols * this._visibleRows;
            var localX = px - this._root.x;
            var localY = py - this._root.y;

            for (var slot = 0; slot < visCapacity; slot++) {
                var entryIdx = startIdx + slot;
                if (entryIdx >= this._entries.length) break;
                var g = this._cellGeometry(slot);
                if (localX >= g.x && localX <= g.x + g.w && localY >= g.y && localY <= g.y + g.h) {
                    var entry = this._entries[entryIdx];
                    if (entry) {
                        return { key: 'skill_' + entry.id, kind: 'skill', entry: entry };
                    }
                }
            }
        }
        return null;
    };

    PartyMenu_SkillsSubViewController.prototype._formatTooltipText = function(payload) {
        if (!payload) return '';
        if (payload.kind === 'actor' && payload.actor) {
            var a = payload.actor;
            if (a.isDead && a.isDead()) {
                return a.name() + ' · KO';
            }
            return a.name() + ' · HP ' + a.hp + '/' + a.mhp + ' · MP ' + a.mp + '/' + a.mmp;
        }
        if (payload.kind === 'skill' && payload.entry) {
            var e = payload.entry;
            var parts = [e.name];
            if (e.costText) parts.push(e.costText);
            if (!e.enabled) parts.push('Battle Only / Unavailable');
            return parts.join(' · ');
        }
        return '';
    };

    PartyMenu_SkillsSubViewController.prototype._renderTooltip = function(text, px, py) {
        if (!text) {
            this._tooltipSpr.visible = false;
            return;
        }
        var bmp = this._tooltipBmp;
        var textW = dogicaTextWidth(text, TOOLTIP_FONT_SIZE);
        var boxW = Math.max(40, textW + 16);
        var boxH = Math.max(22, TOOLTIP_FONT_SIZE + 8);

        if (bmp.width !== boxW || bmp.height !== boxH) {
            bmp = new Bitmap(boxW, boxH);
            this._tooltipBmp = bmp;
            this._tooltipSpr.bitmap = bmp;
        }
        bmp.clear();
        bmp.fillRect(0, 0, boxW, boxH, 'rgba(10, 15, 24, 0.95)');
        bmp.fillRect(0, 0, boxW, 1, '#ffd83b');
        bmp.fillRect(0, boxH - 1, boxW, 1, '#ffd83b');
        bmp.fillRect(0, 0, 1, boxH, '#ffd83b');
        bmp.fillRect(boxW - 1, 0, 1, boxH, '#ffd83b');

        bmp.fontSize = TOOLTIP_FONT_SIZE;
        bmp.textColor = '#ffffff';
        bmp.outlineColor = 'rgba(0, 0, 0, 0.9)';
        bmp.outlineWidth = SMALL_OUTLINE_WIDTH;
        bmp.drawText(text, 8, 2, boxW - 16, boxH - 4, 'center');
        bmp._setDirty();

        var tx = Math.max(8, Math.min(Graphics.width - boxW - 8, Math.round(px + 10)));
        var ty = Math.max(8, Math.min(Graphics.height - boxH - 8, Math.round(py - boxH - 6)));
        this._tooltipSpr.x = tx;
        this._tooltipSpr.y = ty;
        this._tooltipSpr.visible = true;
    };

    PartyMenu_SkillsSubViewController.prototype._updateHoverTooltip = function() {
        var pos = this._getCursorXY();
        var hovered = this._getHoveredTargetAt(pos.x, pos.y);
        if (!hovered) {
            this._hoverKey = '';
            this._hoverPayload = null;
            this._resetHoverTooltip();
            return;
        }
        if (hovered.key !== this._hoverKey) {
            this._hoverKey = hovered.key;
            this._hoverPayload = hovered;
            this._resetHoverTooltip();
            return;
        }

        this._hoverFrames += 1;
        var elapsedMs = nowMs() - this._hoverStartMs;
        if (!this._tooltipVisible && (elapsedMs >= TOOLTIP_HOVER_MS || this._hoverFrames >= TOOLTIP_HOVER_FRAMES)) {
            this._tooltipText = this._formatTooltipText(this._hoverPayload);
            this._tooltipVisible = true;
        }
        if (this._tooltipVisible) {
            this._renderTooltip(this._tooltipText, pos.x, pos.y);
        }
    };

    // ================================================================
    // Layout & Transitions (Quartic Ease-Out Slide + Opacity Fade)
    // ================================================================
    PartyMenu_SkillsSubViewController.prototype._applyLayoutPositions = function(openProgress) {
        var p = Math.max(0, Math.min(1, openProgress != null ? openProgress : 1));
        var eased = 1 - Math.pow(1 - p, 3);

        var hasDesc = this._entries.length > 0 && this._index >= 0;
        var topStackH = hasDesc ? (DESC_HEIGHT + this._badgeZoneH) : 0;
        var totalH = topStackH + this._curMainH;

        this._panelBaseX = Math.round((Graphics.width - PANEL_WIDTH) * 0.5 + HORIZONTAL_OFFSET_X);
        this._panelBaseY = Math.round((Graphics.height - totalH) * 0.5 + VERTICAL_OFFSET_Y);

        var slideOffset = Math.round((1 - eased) * PAGE_SLIDE_X);
        this._root.x = this._panelBaseX + slideOffset;
        this._root.y = this._panelBaseY;

        var targetPanelOp = this._dropdownOpen ? POPUP_BACK_DIM_OPACITY : 255;
        if (this._panelOpacityEase !== targetPanelOp) {
            this._panelOpacityEase += Math.sign(targetPanelOp - this._panelOpacityEase) *
                                      Math.min(Math.abs(targetPanelOp - this._panelOpacityEase), 18);
        }
        this._root.opacity = Math.round(this._panelOpacityEase * eased);
        this._dimSprite.opacity = Math.round(DIM_OPACITY * eased);

        this._descWCur += (this._descWTarget - this._descWCur) * 0.25;
        if (Math.abs(this._descWTarget - this._descWCur) < 1) this._descWCur = this._descWTarget;
        this._descW = Math.round(this._descWCur);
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

    // ================================================================
    // Navigation, Wheel Scrolling, Actor Swap & Unified Hit-Testing
    // ================================================================
    PartyMenu_SkillsSubViewController.prototype._scrollByWheel = function(dir) {
        if (this._dropdownOpen) {
            var members = $gameParty ? $gameParty.battleMembers() : [];
            if (members.length > 1) {
                this._dropdownIndex = (this._dropdownIndex + dir + members.length) % members.length;
                SoundManager.playCursor();
                this._syncPopupPreview();
            }
            return;
        }
        if (this._totalRows > this._visibleRows) {
            var maxScroll = this._totalRows - this._visibleRows;
            var nextRow = Math.max(0, Math.min(maxScroll, this._scrollRow + dir));
            if (nextRow !== this._scrollRow) {
                this._scrollRow = nextRow;
                SoundManager.playCursor();
                this._refreshCells();
            }
        } else if (this._entries.length > 1) {
            this._moveSelection(0, dir);
        }
    };

    PartyMenu_SkillsSubViewController.prototype._swapActorInPlace = function(delta) {
        if (!this._scene || typeof this._scene.cyclePartyTab !== 'function') return;
        this._resetHoverTooltip();
        this._scene.cyclePartyTab(delta);
        var nextActor = this._currentSceneActor();
        if (!this.canOpenForActor(nextActor)) {
            SoundManager.playBuzzer();
            return;
        }
        this._dropdownOpen = false;
        this._dropdownContainer.visible = false;
        this._lastActorId = nextActor.actorId ? nextActor.actorId() : null;
        this._actor = nextActor;
        this._entries = this._buildEntries(this._actor);
        this._index = this._entries.length > 0 ? 0 : -1;
        this._scrollRow = 0;
        this._computeTargetDimensions();
        this._refreshCells();
        this._refreshDescription();
        this._refreshElementBadge(false);
        this._syncSelectionBorder(false);
    };

    PartyMenu_SkillsSubViewController.prototype._pollActorSwapKeys = function() {
        if (Input.isTriggered('pageup')) {
            this._swapActorInPlace(-1);
            return;
        }
        if (Input.isTriggered('pagedown')) {
            this._swapActorInPlace(1);
            return;
        }
        if (Input._currentState) {
            var lHeld = !!Input._currentState[KEY_LEFT_TAB];
            var rHeld = !!Input._currentState[KEY_RIGHT_TAB];
            if (lHeld && !this._prevLeftHeld) this._swapActorInPlace(-1);
            if (rHeld && !this._prevRightHeld) this._swapActorInPlace(1);
            this._prevLeftHeld = lHeld;
            this._prevRightHeld = rHeld;
        }
    };

    PartyMenu_SkillsSubViewController.prototype._moveSelection = function(dCol, dRow) {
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

    PartyMenu_SkillsSubViewController.prototype._applySkillToTarget = function(entry, target, cardIndex) {
        var user = this._actor;
        var skill = entry ? entry.obj : null;
        var card = (typeof cardIndex === 'number') ? this._dropdownCards[cardIndex] : null;
        if (!user || !skill || !entry.enabled || !this._canCastOutsideBattle(user, skill)) {
            if (card) card.triggerWiggle();
            SoundManager.playBuzzer();
            return;
        }

        var isPartyScope = (skill.scope === 8 || skill.scope === 10);
        var targets = isPartyScope ? ($gameParty ? $gameParty.members() : [user]) :
            (skill.scope === 11 ? [user] : [target || user]);
        var action = new Game_Action(user);
        action.setSkill(skill.id);

        var applied = false;
        for (var i = 0; i < targets.length; i++) {
            var t = targets[i];
            if (t && action.testApply(t)) {
                action.apply(t);
                applied = true;
            }
        }

        if (applied) {
            if (card) card.triggerPressVibration();
            user.useItem(skill);
            if (window.RelicGridCore) {
                for (var j = 0; j < targets.length; j++) {
                    if (targets[j]) window.RelicGridCore.refreshActorGrants(targets[j]);
                }
            }
            playCategoryUseSe(entry.category);
            if (!USE_SE_BY_CATEGORY[entry.category]) {
                SoundManager.playUseSkill ? SoundManager.playUseSkill() : SoundManager.playUseItem();
            }

            this._dropdownOpen = false;
            this._dropdownContainer.visible = false;
            this._clearPopupCards();
            this._resetHoverTooltip();

            this._entries = this._buildEntries(user);
            this._index = Math.max(0, Math.min(this._entries.length - 1, this._index));
            this._computeTargetDimensions();
            this._refreshCells();
            this._refreshDescription();
            this._refreshElementBadge(false);
            if (this._scene && typeof this._scene._refreshAll === 'function') {
                this._scene._refreshAll();
            }
        } else {
            if (card) card.triggerWiggle();
            SoundManager.playBuzzer();
        }
    };

    PartyMenu_SkillsSubViewController.prototype._activateFocus = function() {
        var cols = this._activeCols || CELL_COLS;
        var visSlot = Math.max(0, this._index - this._scrollRow * cols);
        var activeCell = this._cellPool[visSlot];
        var entry = this._getSelectedEntry();

        if (!entry || !entry.enabled) {
            if (activeCell) activeCell.triggerWiggle();
            SoundManager.playBuzzer();
            return;
        }

        if (activeCell) activeCell.triggerPressVibration();

        var skill = entry.obj;
        var user = this._actor;
        var isAllyScope = !!(skill && [7, 8, 9, 10, 11].indexOf(skill.scope) >= 0);

        if (!isAllyScope) {
            // M11: enemy/random/none scopes are not caster-applied.
            if (activeCell) activeCell.triggerWiggle();
            SoundManager.playBuzzer();
            return;
        }
        if (skill.scope === 11) {
            this._applySkillToTarget(entry, user, -1);
            return;
        }

        var members = $gameParty ? $gameParty.battleMembers() : [];
        if (members.length <= 0) {
            if (activeCell) activeCell.triggerWiggle();
            SoundManager.playBuzzer();
            return;
        }

        var idx = 0;
        for (var i = 0; i < members.length; i++) {
            if (user && members[i].actorId() === user.actorId()) {
                idx = i;
                break;
            }
        }
        this._dropdownIndex = idx;
        this._dropdownOpen = true;
        this._resetHoverTooltip();
        SoundManager.playOk();
        this._refreshDropdown();
    };

    PartyMenu_SkillsSubViewController.prototype._hitTestAt = function(px, py) {
        if (this._dropdownOpen && this._dropdownContainer.visible) {
            var dropLocalX = px - this._dropdownContainer.x;
            var dropLocalY = py - this._dropdownContainer.y;
            for (var i = 0; i < this._dropdownCards.length; i++) {
                var card = this._dropdownCards[i];
                if (dropLocalX >= card._anchorX - 2 && dropLocalX <= card._anchorX + POPUP_CARD_W + 2 &&
                    dropLocalY >= card._anchorY - 2 && dropLocalY <= card._anchorY + POPUP_CARD_H + 2) {
                    return { target: 'popup_card', index: i };
                }
            }
            return { target: 'popup_outside' };
        }

        if (this._entries.length > 0) {
            var cols = this._activeCols || CELL_COLS;
            var startIdx = this._scrollRow * cols;
            var visCapacity = cols * this._visibleRows;
            var localX = px - this._root.x;
            var localY = py - this._root.y;

            for (var slot = 0; slot < visCapacity; slot++) {
                var entryIdx = startIdx + slot;
                if (entryIdx >= this._entries.length) break;
                var g = this._cellGeometry(slot);
                if (localX >= g.x && localX <= g.x + g.w && localY >= g.y && localY <= g.y + g.h) {
                    return { target: 'skill_cell', index: entryIdx };
                }
            }
        }
        return null;
    };

    PartyMenu_SkillsSubViewController.prototype._updateInput = function() {
        if (!this._visible) return;

        if (typeof TouchInput !== 'undefined' && TouchInput && TouchInput.wheelY) {
            this._scrollByWheel(TouchInput.wheelY > 0 ? 1 : -1);
        }

        if (Input.isTriggered('cancel') || TouchInput.isCancelled()) {
            if (TouchInput && TouchInput._cancelled !== undefined) TouchInput._cancelled = false;
            if (this._dropdownOpen) {
                this._dropdownOpen = false;
                this._dropdownContainer.visible = false;
                this._resetHoverTooltip();
                SoundManager.playCancel();
                return;
            }
            this._scene._handleCancel();
            return;
        }

        if (!this._dropdownOpen) {
            this._pollActorSwapKeys();
        }

        if (this._dropdownOpen) {
            var members = $gameParty ? $gameParty.battleMembers() : [];
            if (Input.isRepeated('left') || Input.isRepeated('up')) {
                this._dropdownIndex = (this._dropdownIndex - 1 + members.length) % members.length;
                SoundManager.playCursor();
                this._syncPopupPreview();
            } else if (Input.isRepeated('right') || Input.isRepeated('down')) {
                this._dropdownIndex = (this._dropdownIndex + 1) % members.length;
                SoundManager.playCursor();
                this._syncPopupPreview();
            } else if (Input.isTriggered('ok')) {
                this._applySkillToTarget(this._getSelectedEntry(), members[this._dropdownIndex], this._dropdownIndex);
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
            if (moved && hit) {
                if (hit.target === 'popup_card' && this._dropdownIndex !== hit.index) {
                    this._dropdownIndex = hit.index;
                    SoundManager.playCursor();
                    this._syncPopupPreview();
                } else if (hit.target === 'skill_cell' && this._index !== hit.index) {
                    this._index = hit.index;
                    SoundManager.playCursor();
                    this._refreshCells();
                    this._refreshDescription();
                    this._refreshElementBadge(false);
                }
            }

            if (TouchInput.isTriggered()) {
                this._resetHoverTooltip();
                if (TouchInput._triggered !== undefined) TouchInput._triggered = false;
                if (TouchInput._released !== undefined) TouchInput._released = false;
                if (hit) {
                    if (hit.target === 'popup_card') {
                        var dMembers = $gameParty ? $gameParty.battleMembers() : [];
                        this._dropdownIndex = hit.index;
                        this._applySkillToTarget(this._getSelectedEntry(), dMembers[hit.index], hit.index);
                    } else if (hit.target === 'popup_outside') {
                        this._dropdownOpen = false;
                        this._dropdownContainer.visible = false;
                        SoundManager.playCancel();
                    } else if (hit.target === 'skill_cell') {
                        this._index = hit.index;
                        this._refreshCells();
                        this._refreshDescription();
                        this._refreshElementBadge(false);
                        this._activateFocus();
                    }
                }
            }
        }
    };

    PartyMenu_SkillsSubViewController.prototype.update = function() {
        if (!this._visible) return;

        this._pulseTick++;

        var curActor = this._currentSceneActor();
        if (!this.canOpenForActor(curActor)) {
            this.close();
            if (this._scene) {
                this._scene._activeSubPanel = null;
                if (typeof this._scene._refreshSubPanelBanner === 'function') {
                    this._scene._refreshSubPanelBanner();
                }
            }
            return;
        }

        var curId = curActor && curActor.actorId ? curActor.actorId() : null;
        if (curId !== this._lastActorId) {
            this._lastActorId = curId;
            this._actor = curActor;
            this._entries = this._buildEntries(this._actor);
            this._index = this._entries.length > 0 ? 0 : -1;
            this._scrollRow = 0;
            this._dropdownOpen = false;
            this._dropdownContainer.visible = false;
            this._computeTargetDimensions();
            this._refreshCells();
            this._refreshDescription();
            this._refreshElementBadge(false);
        }

        if (this._openProgress < 1) {
            this._openProgress = Math.min(1, this._openProgress + PAGE_TRANS_SPEED);
        }

        this._curMainW += (this._targetMainW - this._curMainW) * WINDOW_RESIZE_SPEED;
        this._curMainH += (this._targetMainH - this._curMainH) * WINDOW_RESIZE_SPEED;

        this._refreshElementBadge(false);
        this._applyLayoutPositions(this._openProgress);
        this._syncSelectionBorder(false);
        this._syncPopupSnakeCursor(false);
        this._updateInput();
        this._updateHoverTooltip();
    };

    // ================================================================
    // Scene_PartyMenu Hook
    // ================================================================
    var _PMSS_Scene_PartyMenu_create = Scene_PartyMenu.prototype.create;
    Scene_PartyMenu.prototype.create = function() {
        _PMSS_Scene_PartyMenu_create.call(this);
        this._skillsSubView = new PartyMenu_SkillsSubViewController(this);
    };

    var _PMSS_Scene_PartyMenu_terminate = Scene_PartyMenu.prototype.terminate;
    Scene_PartyMenu.prototype.terminate = function() {
        if (this._skillsSubView && typeof this._skillsSubView.detachListeners === 'function') {
            this._skillsSubView.detachListeners();
        }
        _PMSS_Scene_PartyMenu_terminate.call(this);
    };

    var _PMSS_Scene_PartyMenu_activateTargetKey = Scene_PartyMenu.prototype._activateTargetKey;
    Scene_PartyMenu.prototype._activateTargetKey = function(key) {
        if (key === 'btn_skills') {
            var actor = (typeof this.currentActor === 'function') ? this.currentActor() : null;
            if (!this._skillsSubView || !this._skillsSubView.canOpenForActor(actor)) {
                SoundManager.playBuzzer();
                return;
            }
            this._setFocusKey('btn_skills', true);
            SoundManager.playOk();
            this._activeSubPanel = 'skills';
            if (this._subPanelBanner) this._subPanelBanner.visible = false;
            if (!this._skillsSubView.open()) {
                this._activeSubPanel = null;
                this._refreshSubPanelBanner();
            }
            return;
        }
        _PMSS_Scene_PartyMenu_activateTargetKey.call(this, key);
    };

    var _PMSS_Scene_PartyMenu_handleCancel = Scene_PartyMenu.prototype._handleCancel;
    Scene_PartyMenu.prototype._handleCancel = function() {
        if (this._activeSubPanel === 'skills' && this._skillsSubView && this._skillsSubView.isVisible()) {
            this._skillsSubView.close();
            this._activeSubPanel = null;
            this._refreshSubPanelBanner();
            this._setFocusKey('btn_skills', true);
            SoundManager.playCancel();
            return;
        }
        _PMSS_Scene_PartyMenu_handleCancel.call(this);
    };

    var _PMSS_Scene_PartyMenu_update = Scene_PartyMenu.prototype.update;
    Scene_PartyMenu.prototype.update = function() {
        if (this._activeSubPanel === 'skills' && this._skillsSubView && this._skillsSubView.isVisible()) {
            Scene_Base.prototype.update.call(this);
            this._skillsSubView.update();
            this._updateSubViewGrayscale();
            return;
        }
        _PMSS_Scene_PartyMenu_update.call(this);
    };
})();