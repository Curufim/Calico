/*:
 * @plugindesc v1.5 DoctrineCore Phase 3 (Part 2) Party Menu Skills Sub-View: matches RelicGridSubView visual fidelity, full mouse/pointer + keyboard support, damped cell/card press vibration & invalid wiggle, delayed dynamic-width hover tooltip, quartic ease-out open transition, smooth dimming, and clean listener lifecycle.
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
 * Load AFTER DoctrineCore.js (hard requirement) and Scene_PartyMenu.js.
 *
 * SPRITES (in img/menu/ or img/shared/ by default, with automatic fallbacks):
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
 *   empty_icon_frame_mini.png - 48x48 px
 *   gauge_mini_empty.png   - 90x10 px
 *   hp_mini_full.png       - 90x10 px
 *   mana_star_mini.png     - 24x8 px (empty/half/full 8x8)
 *
 * NOTE TAGS:
 *   Actor note: $portrait:actor1  (loads img/faces/actor1_mini.png;
 *   no tag -> img/faces/actor<id>_mini.png; missing mini = frame only)
 *   Skill note: $special, $lb:1..3, $fire, $water, $air, $earth, $physical
 */
(function() {
    'use strict';

    if (!window.DoctrineCore) {
        throw new Error('PartyMenu_SkillsSubView requires DoctrineCore (load DoctrineCore.js first)');
    }
    var DC = window.DoctrineCore;

    var PLUGIN_NAME   = 'PartyMenu_SkillsSubView';
    var params        = PluginManager.parameters(PLUGIN_NAME);
    var IMG_DIR       = String(params['Image Directory'] || 'img/menu/');
    var SHARED_DIR = 'img/shared/';
    var FACE_DIR      = 'img/faces/';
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
    var POPUP_GAUGE_W         = 91;
    var POPUP_GAUGE_H         = 20; // stars 8 + gap 2 + HP 10
    var POPUP_CARD_W          = 91;
    var POPUP_CARD_H          = POPUP_PORTRAIT_SIZE + POPUP_GAUGE_H;
    var POPUP_CARD_GAP_X      = 14;
    var POPUP_PAD_X           = 20;
    var POPUP_PAD_Y           = 18;

    // Transitions, Dimming & Tactile Feedback
    var PAGE_TRANS_SPEED      = 1 / DC.motion.STANDARD;
    var PAGE_SLIDE_X          = 28;
    var WINDOW_RESIZE_SPEED   = 0.35;
    var CURSOR_GLIDE_SPD      = 0.36;
    var COLOR_LERP_SPD        = 0.26;

    var POPUP_BACK_DIM_OPACITY = 140;
    var DISABLED_CELL_OPACITY  = 115;

    var BTN_VIBRATE_FRAMES    = DC.motion.FAST;
    var BTN_VIBRATE_AMP_X     = 2.2;
    var BTN_VIBRATE_AMP_Y     = 1.4;
    var WIGGLE_DURATION       = DC.motion.STANDARD;
    var WIGGLE_AMPLITUDE_X    = 6;
    var WIGGLE_FREQ           = 1.25;

    var SELECTION_PAD         = 4;
    var POPUP_SELECTION_PAD   = 2;
    var SNAKE_THICKNESS       = 2;
    var SNAKE_LENGTH          = 64;
    var SNAKE_SPEED           = 2.2;
    var SNAKE_TAIL_DESAT      = 0.55;
    var SNAKE_TAIL_DARKEN     = 0.78;
    var POPUP_SNAKE_RGB       = { r: 255, g: 216, b: 59 };

    var CATEGORY_STYLES = {
        special:  { border: '#f7b643', icon: 'element_special',  costColor: '#f9c66c' },
        fire:     { border: '#e84f6b', icon: 'element_fire',     costColor: '#faa285' },
        water:    { border: '#40a6f7', icon: 'element_water',    costColor: '#87c7fa' },
        air:      { border: '#c9d5dd', icon: 'element_air',      costColor: '#eef0f1' },
        earth:    { border: '#49d078', icon: 'element_earth',    costColor: '#93e9b1' },
        physical: { border: '#4c5e79', icon: 'element_physical', costColor: '#a3baca' }
    };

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
    var SNAKE_TAIL_SCRATCH = { r: 0, g: 0, b: 0 };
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
    var POPUP_SNAKE_TAIL_RGB = DC.state.desaturateRgb(POPUP_SNAKE_RGB,
        SNAKE_TAIL_DESAT, SNAKE_TAIL_DARKEN);

    function loadSubmenuBitmap(name) {
        if (!name) return null;
        var clean = String(name).replace(/\.png$/i, '').trim();
        if (!clean) return null;
        var shared = clean.indexOf('element_') === 0 ||
            clean === 'empty_icon_frame_mini' ||
            clean === 'window_description' || clean === 'window_main';
        return DC.skin.load(shared ? SHARED_DIR : IMG_DIR, clean);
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

    function entryElements(obj) {
        if (window.BattleEngine && BattleEngine.getObjectElements) {
            return BattleEngine.getObjectElements(obj);
        }
        return ['physical'];
    }
    function applyElementSnake(border, entry, curRgb) {
        var elems = entry && entry.elements ? entry.elements : [];
        // Element key/triple test cached on the entry (C2); the
        // elements array identity validates the cache.
        var key;
        var tri;
        if (entry && entry._snakeElemsRef === elems) {
            key = entry._snakeKey;
            tri = entry._snakeTri;
        } else {
            tri = elems.indexOf('fire') >= 0 &&
                elems.indexOf('water') >= 0 &&
                elems.indexOf('earth') >= 0;
            key = tri ? 'rainbow' : elems.slice(0, 2).join('+');
            if (entry) {
                entry._snakeElemsRef = elems;
                entry._snakeKey = key;
                entry._snakeTri = tri;
            }
        }
        if (tri) {
            if (border._elementSnakeKey !== key) {
                border._elementSnakeKey = key;
                border.setRainbow(true);
            }
            return;
        }
        if (elems.length >= 2) {
            if (border._elementSnakeKey !== key) {
                border._elementSnakeKey = key;
                var colors = [];
                for (var i = 0; i < 2; i++) {
                    var head = CATEGORY_RGB[elems[i]] ||
                        CATEGORY_RGB.physical;
                    colors.push({ head: head, tail: DC.state.desaturateRgb(
                        head, SNAKE_TAIL_DESAT, SNAKE_TAIL_DARKEN) });
                }
                border.setSnakeColors(colors);
            }
            return;
        }
        border._elementSnakeKey = '';
        border.setColors(curRgb, snakeTailInto(SNAKE_TAIL_SCRATCH, curRgb));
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
        var clean = String(hex || '#f4f4f4').replace('#', '');
        if (clean.length !== 6) return { r: 255, g: 255, b: 255 };
        return {
            r: parseInt(clean.slice(0, 2), 16),
            g: parseInt(clean.slice(2, 4), 16),
            b: parseInt(clean.slice(4, 6), 16)
        };
    }

    // Category border RGB parsed once (C2): the selection snake
    // lerps toward it per frame and must not re-parse hex strings.
    var CATEGORY_RGB = {};
    for (var catKey in CATEGORY_STYLES) {
        CATEGORY_RGB[catKey] = hexToRgb(CATEGORY_STYLES[catKey].border);
    }

    // Static skill metadata cache (C2/C5): category/tpCost parse
    // note regexes, elements query BattleEngine, isSkill is a
    // linear $dataSkills.contains scan; all fixed per database
    // object. Identity validation guards database reloads.
    var SKILL_META_CACHE = {};
    var SKILL_META_COUNT = 0;
    function skillMeta(skill) {
        if (!skill || skill.id == null) return null;
        var m = SKILL_META_CACHE[skill.id];
        if (m && m.obj === skill) return m;
        if (SKILL_META_COUNT >= 512) {
            SKILL_META_CACHE = {};
            SKILL_META_COUNT = 0;
        }
        m = {
            obj: skill,
            category: resolveSkillCategory(skill),
            tpCost: getSkillTpCost(skill),
            elements: entryElements(skill),
            isSkill: !!(typeof DataManager !== 'undefined' &&
                DataManager.isSkill && DataManager.isSkill(skill))
        };
        SKILL_META_CACHE[skill.id] = m;
        SKILL_META_COUNT++;
        return m;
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

    function getFallbackBadgeBitmap(w, h, color) {
        return DC.skin.fallbackRect(w, h, 'rgba(39,47,84,0.92)', color);
    }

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
            this.opacity += ((this._targetOpacity - this.opacity) > 0 ? 1 : ((this._targetOpacity - this.opacity) < 0 ? -1 : 0)) *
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
            setIf(this, 'x', this._anchorX);
            setIf(this, 'y', this._anchorY);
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

        this._frameBmp = loadSubmenuBitmap('empty_icon_frame_mini');
        // Portrait resolved once: actor fixed for card lifetime,
        // so the $portrait regex + skin key must not repeat (C1/C2).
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
            : DC.skin.fallbackRect(POPUP_PORTRAIT_SIZE, POPUP_PORTRAIT_SIZE, 'rgba(40,49,93,0.92)', 'rgba(199,209,239,0.55)');
        var ptBmp = this._portraitBmp;
        var portraitReady = !!(ptBmp && ptBmp.isReady() &&
            ptBmp.width > 0 && ptBmp.height > 0);
        // Frame/portrait writes dirty-checked (S24/C4).
        if (this._appliedFrameBmp !== frameBmp ||
                this._appliedPortraitReady !== portraitReady ||
                this._appliedDead !== isDead) {
            this._appliedFrameBmp = frameBmp;
            this._appliedPortraitReady = portraitReady;
            this._appliedDead = isDead;
            this._frameSpr.bitmap = frameBmp;
            this._frameSpr.setFrame(0, 0, frameBmp.width, frameBmp.height);
            this._frameSpr.scale.x = POPUP_PORTRAIT_SIZE / frameBmp.width;
            this._frameSpr.scale.y = POPUP_PORTRAIT_SIZE / frameBmp.height;
            this._frameSpr.opacity = isDead ? 140 : 255;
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
                DC.state.setDesaturation(this._portraitSpr, isDead ? 1 : 0);
                this._portraitSpr.opacity = isDead ? 105 : 255;
                this._portraitSpr.visible = true;
            } else {
                this._portraitSpr.visible = false;
            }
        }

        setIf(this._miniGaugeSpr, 'visible', !isDead);
        if (isDead) return;
        this._pulsePhase = (this._pulsePhase + 0.14) % (Math.PI * 2);
        // Gauge redraw only on visual change (C4); pulse alpha is
        // drawn only while a preview gain is projected.
        if (!this._gaugeAssetsReady && DC.gauge.miniAssetsReady) {
            this._gaugeAssetsReady = !!DC.gauge.miniAssetsReady();
        }
        var hasPreview = this._previewHpGain > 0 || this._previewMpGain > 0;
        var pulseAlpha = hasPreview ?
            Math.round(135 + 85 * Math.sin(this._pulsePhase)) : 0;
        var sig = this._gaugeSig;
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
            setIf(this, 'x', this._anchorX);
            setIf(this, 'y', this._anchorY);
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

        this._hoverKey = '';
        this._hoverPayload = null;
        this._tooltipActive = false;
        this._hoverTextCache = '';
        this._hoverSig = null;
        this._cursorScratch = { x: 0, y: 0 };
        this._hitScratch = { target: null, index: -1 };
        this._hoverScratch = { kind: null, index: -1, actor: null,
            entry: null };
        this._geomScratch = { x: 0, y: 0, w: 0, h: CELL_HEIGHT };
        this._boundsScratch = { x: 0, y: 0, w: 0, h: CELL_HEIGHT };
        this._descCache = {};
        this._descCacheOrder = [];
        this._scrollHintKey = '';
        this._popupSnakeColorsSet = false;
        this._lastDimTarget = null;
        this._lastDescSizeW = null;
        this._lastMainSizeW = null;
        this._lastMainSizeH = null;
        this._badgeCat = null;
        this._badgeIconBmp = null;
        this._badgeIconState = 0;
        this._badgeFrameState = 0;
        this._gaugeAssetsReady = false;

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
        this._curRgb = { r: CATEGORY_RGB.physical.r,
            g: CATEGORY_RGB.physical.g, b: CATEGORY_RGB.physical.b };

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

    PartyMenu_SkillsSubViewController.prototype._resetHoverTooltip = function() {
        if (this._tooltipSpr && this._tooltipActive) {
            this._tooltipActive = false;
            this._tooltipSpr.hide();
        }
    };

    PartyMenu_SkillsSubViewController.prototype._getCursorXY = function() {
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

    PartyMenu_SkillsSubViewController.prototype.detachListeners = function() {
        if (typeof document !== 'undefined' && document.removeEventListener) {
            if (this._onWheel) document.removeEventListener('wheel', this._onWheel);
        }
    };

    PartyMenu_SkillsSubViewController.prototype._createLayers = function() {
        this._rootLayer = new Sprite();
        this._rootLayer.visible = false;
        this._scene.addChild(this._rootLayer);

        this._dimSprite = DC.dim.create({ opacity: 0 });
        this._rootLayer.addChild(this._dimSprite);

        this._root = new Sprite();
        this._rootLayer.addChild(this._root);

        this._descWindow = DC.skin.createNineSlice(SHARED_DIR, 'window_description', { fallbackKind: 'item', corner: CORNER_SIZE, width: this._descW, height: DESC_HEIGHT });
        this._descWindow.setSize(this._descW, DESC_HEIGHT);
        this._descWindow.visible = false;
        this._root.addChild(this._descWindow);

        var descTextW = Math.max(48, this._descW - this._descTextLeftInset - this._descTextRightInset);
        var descTextH = Math.max(20, DESC_HEIGHT - DESC_TEXT_PAD_Y * 2);
        this._descTextSprite = new Sprite(new Bitmap(descTextW + 2, descTextH));
        this._descTextSprite.visible = false;
        this._root.addChild(this._descTextSprite);

        this._mainWindow = DC.skin.createNineSlice(SHARED_DIR, 'window_main', { fallbackKind: 'item', corner: CORNER_SIZE, width: PANEL_WIDTH, height: 140 });
        this._root.addChild(this._mainWindow);

        this._cellPool = [];
        for (var i = 0; i < CELL_COLS * MAX_VISIBLE_ROWS; i++) {
            var cell = new Sprite_PartySkillCell();
            this._cellPool.push(cell);
            this._root.addChild(cell);
        }

        this._selectionBorder = DC.snake.createRect({
            thickness: SNAKE_THICKNESS, length: SNAKE_LENGTH,
            speed: SNAKE_SPEED, pad: SELECTION_PAD,
            glide: CURSOR_GLIDE_SPD, autoUpdate: false
        });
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
        this._dropdownBg = DC.skin.createNineSlice(IMG_DIR, 'status_window', { fallbackKind: 'status', corner: CORNER_SIZE, width: 128, height: 96 });
        this._dropdownCardsContainer = new Sprite();
        this._dropdownCards = [];
        this._popupSnakeBorder = DC.snake.createRect({
            thickness: SNAKE_THICKNESS, length: SNAKE_LENGTH,
            speed: SNAKE_SPEED, pad: POPUP_SELECTION_PAD,
            glide: CURSOR_GLIDE_SPD, autoUpdate: false
        });

        this._dropdownContainer.addChild(this._dropdownBg);
        this._dropdownContainer.addChild(this._dropdownCardsContainer);
        this._dropdownContainer.addChild(this._popupSnakeBorder);
        this._rootLayer.addChild(this._dropdownContainer);

        this._tooltipSpr = DC.tooltip.create({
            fontSize: TOOLTIP_FONT_SIZE, border: '#f7b643',
            offsetX: 10, offsetY: -28
        });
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
        this._dropdownOpen = false;
        this._dropdownContainer.visible = false;
        this._panelOpacityEase = 255;
        this._lastBadgeIcon = null;
        this._badgeIconLoaded = false;
        this._badgeCat = null;
        this._badgeIconState = 0;
        this._badgeFrameState = 0;
        this._hoverKey = '';
        this._hoverPayload = null;
        this._hoverSig = null;
        this._resetHoverTooltip();

        if (this._scene._subPanelBanner) this._scene._subPanelBanner.visible = false;
        if (this._scene._snakeSprite) this._scene._snakeSprite.visible = false;

        this._computeTargetDimensions();
        this._curMainW = this._targetMainW;
        this._curMainH = this._targetMainH;

        var entry = this._getSelectedEntry();
        var startRgb = entry ? CATEGORY_RGB[entry.category] :
            CATEGORY_RGB.physical;
        this._curRgb = { r: startRgb.r, g: startRgb.g, b: startRgb.b };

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
        var meta = skillMeta(skill);
        if (!actor || !skill || !meta || !meta.isSkill) return false;
        if (actor.isDead && actor.isDead()) return false;
        if (skill.stypeId === 0) return false;
        if (skill.occasion === 1 || skill.occasion === 3) return false;
        var tpCost = meta.tpCost;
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

            var meta = skillMeta(sk);
            var tpCost = meta.tpCost;
            var mpCost = actor.skillMpCost ? actor.skillMpCost(sk) : (sk.mpCost || 0);
            var costLabel = '';
            if (tpCost > 0) {
                costLabel = Math.max(1, Math.round(tpCost / 333)) + '★';
            } else if (mpCost > 0) {
                costLabel = String(mpCost);
            }

            list.push({
                id: sk.id,
                type: 'skill',
                obj: sk,
                name: sk.name,
                description: sk.description || '',
                costText: costLabel,
                mpCost: mpCost,
                tpCost: tpCost,
                enabled: this._canCastOutsideBattle(actor, sk),
                category: meta.category,
                elements: meta.elements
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

    PartyMenu_SkillsSubViewController.prototype._cellGeometryInto =
            function(visIndex, out) {
        var cols = this._activeCols || CELL_COLS;
        var row = Math.floor(visIndex / cols);
        var col = visIndex % cols;
        var innerW = this._curMainW - MAIN_PAD_X * 2;
        var cellW = cols === 1
            ? innerW
            : Math.floor((innerW - CELL_GAP_X * (cols - 1)) / cols);
        out.x = Math.round(MAIN_PAD_X + col * (cellW + CELL_GAP_X));
        out.y = Math.round(this._mainWindow.y + MAIN_PAD_Y + row * (CELL_HEIGHT + CELL_GAP_Y));
        out.w = cellW;
        out.h = CELL_HEIGHT;
        return out;
    };

    PartyMenu_SkillsSubViewController.prototype._drawCellBitmap = function(cell, entry, w, h, isSelected) {
        var bw = Math.max(8, Math.round(w));
        var bh = Math.max(8, Math.round(h));
        // Selection moves refresh every pooled cell; only the two
        // cells whose selected flag flipped need a bitmap redraw
        // (C4). Mana-star asset readiness is part of the signature
        // so fallback stars upgrade when the sheet loads.
        if (!this._gaugeAssetsReady && DC.gauge.miniAssetsReady) {
            this._gaugeAssetsReady = !!DC.gauge.miniAssetsReady();
        }
        var drawSig = cell._drawSig;
        if (drawSig && drawSig.entry === entry &&
                drawSig.selected === !!isSelected &&
                drawSig.bw === bw && drawSig.bh === bh &&
                drawSig.assetsReady === this._gaugeAssetsReady) {
            cell.setTargetOpacity(!entry || entry.enabled ?
                255 : DISABLED_CELL_OPACITY);
            return;
        }
        cell._drawSig = {
            entry: entry, selected: !!isSelected,
            bw: bw, bh: bh, assetsReady: this._gaugeAssetsReady
        };
        if (!cell._bgBmp || cell._bgBmp.width !== bw || cell._bgBmp.height !== bh) {
            cell._bgBmp = new Bitmap(bw, bh);
            cell.bitmap = cell._bgBmp;
        }
        var bmp = cell._bgBmp;
        var ctx = bmp._context;
        bmp.clear();

        ctx.save();
        ctx.fillStyle = isSelected
            ? 'rgba(244,244,244,0.11)'
            : 'rgba(38,44,73,0.52)';
        ctx.fillRect(0, 0, bw, bh);

        if (!entry) {
            ctx.restore();
            cell.setTargetOpacity(255);
            bmp.fontSize = FONT_SIZE_EMPTY;
            bmp.outlineWidth = TEXT_OUTLINE_WIDTH;
            bmp.textColor = 'rgba(199,212,221,0.55)';
            bmp.drawText('No Skills', Math.round(EMPTY_TEXT_OFFSET_X), Math.round(EMPTY_TEXT_OFFSET_Y), Math.max(20, bw - 24), bh, 'center');
            bmp._setDirty();
            return;
        }

        var st = CATEGORY_STYLES[entry.category] || CATEGORY_STYLES.physical;
        ctx.restore();

        cell.setTargetOpacity(entry.enabled ? 255 : DISABLED_CELL_OPACITY);

        bmp.fontSize = FONT_SIZE_ENTRY_NAME;
        bmp.outlineWidth = TEXT_OUTLINE_WIDTH;
        bmp.textColor = entry.enabled ? st.costColor : '#819bb0';
        var costSpace = entry.mpCost > 0 ? Math.max(68, 34 + Math.ceil(entry.mpCost / 2) * 8 + (entry.tpCost > 0 ? 34 : 0)) : (entry.costText ? 68 : 14);
        var nameX = Math.round(ENTRY_NAME_OFFSET_X);
        var nameY = Math.round(ENTRY_NAME_OFFSET_Y);
        bmp.drawText(entry.name, nameX, nameY, Math.max(20, bw - costSpace - nameX), bh, 'left');

        if (entry.mpCost > 0) {
            var manaW = DC.gauge.drawManaCost(bmp, bw + COST_TEXT_OFFSET_X,
                Math.round((bh - 18) * 0.5) + COST_TEXT_OFFSET_Y,
                entry.mpCost, entry.enabled);
            if (entry.tpCost > 0 && entry.costText) {
                bmp.fontSize = FONT_SIZE_COST;
                bmp.outlineWidth = TEXT_OUTLINE_WIDTH;
                bmp.textColor = entry.enabled ? st.costColor : '#637b93';
                bmp.drawText(entry.costText, bw + COST_TEXT_OFFSET_X - manaW - 36,
                    Math.round(COST_TEXT_OFFSET_Y), 32, bh, 'right');
            }
        } else if (entry.costText) {
            bmp.fontSize = FONT_SIZE_COST;
            bmp.outlineWidth = TEXT_OUTLINE_WIDTH;
            bmp.textColor = entry.enabled ? st.costColor : '#637b93';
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
            var g0 = this._cellGeometryInto(0, this._geomScratch);
            this._drawCellBitmap(emptyCell, null, g0.w, g0.h, false);
            emptyCell.setBasePos(g0.x, g0.y);
            this._setScrollHint('');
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
            var geom = this._cellGeometryInto(slot, this._geomScratch);
            var isSelected = (entryIdx === this._index);

            cell.visible = true;
            cell.setBasePos(geom.x, geom.y);
            this._drawCellBitmap(cell, entry, geom.w, geom.h, isSelected);
        }

        var hint = '';
        if (this._totalRows > this._visibleRows) {
            var upArrow = this._scrollRow > 0 ? '▲ ' : '';
            var downArrow = (this._scrollRow + this._visibleRows < this._totalRows) ? ' ▼' : '';
            hint = upArrow + (this._scrollRow + 1) + '/' +
                (this._totalRows - this._visibleRows + 1) + downArrow;
        }
        this._setScrollHint(hint);
    };

    PartyMenu_SkillsSubViewController.prototype._setScrollHint =
            function(hint) {
        if (hint === this._scrollHintKey) return;
        this._scrollHintKey = hint;
        var sb = this._scrollHintSprite.bitmap;
        sb.clear();
        if (hint) {
            sb.fontSize = FONT_SIZE_SCROLL_HINT;
            sb.outlineWidth = TEXT_OUTLINE_WIDTH;
            sb.textColor = 'rgba(227,233,252,0.75)';
            sb.drawText(hint, 0, 0, sb.width, sb.height, 'right');
            sb._setDirty();
        }
    };

    PartyMenu_SkillsSubViewController.prototype._descLayout =
            function(cacheKey, rawDesc) {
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
                if (cur && DC.text.width(trial, FONT_SIZE_DESC) > maxTextW) { lines.push(cur); cur = words[wi]; }
                else cur = trial;
            }
            lines.push(cur);
        }
        var longest = 0;
        for (var lj = 0; lj < lines.length; lj++) longest = Math.max(longest, DC.text.width(lines[lj], FONT_SIZE_DESC));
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

    PartyMenu_SkillsSubViewController.prototype._refreshDescription = function() {
        var entry = this._getSelectedEntry();
        var hasSelection = !!entry;
        this._descWindow.visible = hasSelection;
        this._descTextSprite.visible = hasSelection;

        var bmp = this._descTextSprite.bitmap;
        if (!entry) {
            bmp.clear();
            return;
        }

        var layout = this._descLayout('s' + entry.id,
            entry.description || '');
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
        bmp.fontSize = FONT_SIZE_DESC;
        bmp.outlineWidth = TEXT_OUTLINE_WIDTH;
        bmp.textColor = '#e6eaf7';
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
        // update() polls the badge per frame; settled category +
        // settled asset states early-exit (C3). Category change,
        // async load completion, and open() (which resets the
        // badge state) re-enter and preserve the pop behavior.
        if (cat === this._badgeCat && this._badgeIconState !== 0 &&
                this._badgeFrameState !== 0) {
            return;
        }
        var st = CATEGORY_STYLES[cat] || CATEGORY_STYLES.physical;

        var frameReady = this._elementFrameBmp && this._elementFrameBmp.isReady() && this._elementFrameBmp.width > 0;
        var frameState = frameReady ? 1 :
            ((this._elementFrameBmp && this._elementFrameBmp.isError &&
                this._elementFrameBmp.isError()) ? 2 : 0);
        if (frameState !== this._badgeFrameState || cat !== this._badgeCat) {
            if (frameReady) {
                this._elementFrameSpr.bitmap = this._elementFrameBmp;
            } else if (frameState === 0) {
                this._elementFrameSpr.bitmap = null;
            } else {
                this._elementFrameSpr.bitmap = getFallbackBadgeBitmap(ELEMENT_FRAME_W, ELEMENT_FRAME_H, st.border);
            }
        }
        this._badgeFrameState = frameState;

        if (cat !== this._badgeCat) {
            this._badgeIconBmp = loadSubmenuBitmap(st.icon);
            this._badgeIconState = 0;
        }
        var iconBmp = this._badgeIconBmp;
        var iconReady = iconBmp && iconBmp.isReady() && iconBmp.width > 0;
        var iconState = iconReady ? 1 :
            ((iconBmp && iconBmp.isError && iconBmp.isError()) ? 2 : 0);
        if (iconState !== this._badgeIconState || cat !== this._badgeCat) {
            if (iconReady) {
                this._elementIconSpr.bitmap = iconBmp;
                this._elementIconSpr.visible = true;
                if (!this._badgeIconLoaded) {
                    this._badgeIconLoaded = true;
                    this._badgePopScale = instant ? 1.0 : 1.24;
                }
            } else if (iconState === 2) {
                this._elementIconSpr.bitmap = getFallbackBadgeBitmap(ELEMENT_ICON_W, ELEMENT_ICON_H, st.border);
                this._elementIconSpr.visible = true;
                this._badgeIconLoaded = true;
            } else {
                this._elementIconSpr.visible = false;
                this._badgeIconLoaded = false;
            }
            this._elementIconSpr.x = ELEMENT_ICON_OFFSET_X;
            this._elementIconSpr.y = ELEMENT_ICON_OFFSET_Y;
        }
        this._badgeIconState = iconState;

        if (this._lastBadgeIcon !== st.icon) {
            this._lastBadgeIcon = st.icon;
            if (iconReady) {
                this._badgePopScale = instant ? 1.0 : 1.24;
            }
        }
        this._badgeCat = cat;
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
        var entry = this._getSelectedEntry();
        var skill = entry ? entry.obj : null;
        var isPartyScope = skill && (skill.scope === 8 || skill.scope === 10);

        for (var i = 0; i < this._dropdownCards.length; i++) {
            var card = this._dropdownCards[i];
            var target = card._actor;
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
        var geom = this._cellGeometryInto(visSlot, this._geomScratch);
        var out = this._boundsScratch;
        if (cell && cell.visible) {
            var sx = cell.scale ? cell.scale.x : 1;
            var sy = cell.scale ? cell.scale.y : 1;
            out.x = cell.x;
            out.y = cell.y;
            out.w = geom.w * sx;
            out.h = geom.h * sy;
            return out;
        }
        out.x = geom.x; out.y = geom.y; out.w = geom.w; out.h = geom.h;
        return out;
    };

    PartyMenu_SkillsSubViewController.prototype._syncSelectionBorder = function(instant) {
        if (this._entries.length > 0 && this._index >= 0) {
            var targetGeom = this._getFocusBounds();
            var snap = instant || !this._selRect.init;
            this._selRect.init = true;
            var entry = this._getSelectedEntry();
            var targetRgb = entry ? CATEGORY_RGB[entry.category] :
                CATEGORY_RGB.physical;
            this._curRgb.r += (targetRgb.r - this._curRgb.r) * COLOR_LERP_SPD;
            this._curRgb.g += (targetRgb.g - this._curRgb.g) * COLOR_LERP_SPD;
            this._curRgb.b += (targetRgb.b - this._curRgb.b) * COLOR_LERP_SPD;
            var colorSettled = Math.abs(targetRgb.r - this._curRgb.r) < 0.5 &&
                Math.abs(targetRgb.g - this._curRgb.g) < 0.5 &&
                Math.abs(targetRgb.b - this._curRgb.b) < 0.5;
            if (colorSettled) {
                this._curRgb.r = targetRgb.r;
                this._curRgb.g = targetRgb.g;
                this._curRgb.b = targetRgb.b;
            }
            if (!colorSettled || this._snakeColorsFor !== entry) {
                this._snakeColorsFor = colorSettled ? entry : null;
                applyElementSnake(this._selectionBorder, entry, this._curRgb);
            }
            var cols = this._activeCols || CELL_COLS;
            var visSlot = Math.max(0, this._index - this._scrollRow * cols);
            this._selectionBorder.showRect(targetGeom.x, targetGeom.y,
                targetGeom.w, targetGeom.h, true,
                this._cellPool[visSlot] || null);
        } else if (this._selectionBorder.visible) {
            this._selectionBorder.hide();
        }
    };

    PartyMenu_SkillsSubViewController.prototype._syncPopupSnakeCursor = function(instant) {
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
            this._popupSnakeBorder.setColors(POPUP_SNAKE_RGB,
                POPUP_SNAKE_TAIL_RGB);
        }
        this._popupSnakeBorder.showRect(card.x, card.y,
            POPUP_CARD_W, POPUP_CARD_H, true, card);
    };

    // ================================================================
    // Delayed Dynamic-Width Hover Tooltip (Fixed Font Size)
    // ================================================================
    PartyMenu_SkillsSubViewController.prototype._getHoveredTargetAt = function(px, py) {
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
                        out.actor = card._actor; out.entry = null;
                        return out;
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
                var g = this._cellGeometryInto(slot, this._geomScratch);
                if (localX >= g.x && localX <= g.x + g.w && localY >= g.y && localY <= g.y + g.h) {
                    var entry = this._entries[entryIdx];
                    if (entry) {
                        out.kind = 'skill'; out.index = entryIdx;
                        out.actor = null; out.entry = entry;
                        return out;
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
            return a.name() + ' · HP ' + a.hp + '/' + a.mhp;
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

    PartyMenu_SkillsSubViewController.prototype._updateHoverTooltip = function() {
        var pos = this._getCursorXY();
        var hovered = this._getHoveredTargetAt(pos.x, pos.y);
        if (!hovered) {
            this._hoverKey = '';
            this._hoverPayload = null;
            this._hoverSig = null;
            this._resetHoverTooltip();
            return;
        }
        var actor = hovered.actor;
        var entry = hovered.entry;
        var sig = this._hoverSig;
        var hoverHp = actor ? actor.hp : 0;
        var hoverMhp = (!sig || sig.actor !== actor ||
            sig.hp !== hoverHp) ? (actor ? actor.mhp : 0) : sig.mhp;
        if (!sig || sig.kind !== hovered.kind ||
                sig.index !== hovered.index ||
                sig.actor !== actor || sig.entry !== entry ||
                sig.hp !== hoverHp ||
                sig.mhp !== hoverMhp ||
                sig.enabled !== (entry ? entry.enabled : false)) {
            this._hoverSig = {
                kind: hovered.kind, index: hovered.index,
                actor: actor, entry: entry,
                hp: hoverHp,
                mhp: hoverMhp,
                enabled: entry ? entry.enabled : false
            };
            this._hoverKey = hovered.kind === 'actor' ?
                'popup_' + hovered.index + '_' + actor.actorId() :
                'skill_' + entry.id;
            this._hoverTextCache = this._formatTooltipText(hovered);
        }
        this._hoverPayload = hovered;
        if (DC.pointer.consumeMoved()) {
            this._resetHoverTooltip();
            return;
        }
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
    // Layout & Transitions (Quartic Ease-Out Slide + Opacity Fade)
    // ================================================================
    PartyMenu_SkillsSubViewController.prototype._applyLayoutPositions = function(openProgress) {
        var p = DC.motion.clamp01(openProgress != null ? openProgress : 1);
        var eased = DC.motion.easeOutCubic(p);

        var hasDesc = this._entries.length > 0 && this._index >= 0;
        var topStackH = hasDesc ? (DESC_HEIGHT + this._badgeZoneH) : 0;
        var totalH = topStackH + this._curMainH;

        this._panelBaseX = Math.round((Graphics.width - PANEL_WIDTH) * 0.5 + HORIZONTAL_OFFSET_X);
        this._panelBaseY = Math.round((Graphics.height - totalH) * 0.5 + VERTICAL_OFFSET_Y);

        var slideOffset = Math.round((1 - eased) * PAGE_SLIDE_X);
        setIf(this._root, 'x', this._panelBaseX + slideOffset);
        setIf(this._root, 'y', this._panelBaseY);

        var targetPanelOp = this._dropdownOpen ? POPUP_BACK_DIM_OPACITY : 255;
        if (this._panelOpacityEase !== targetPanelOp) {
            this._panelOpacityEase += ((targetPanelOp - this._panelOpacityEase) > 0 ? 1 : ((targetPanelOp - this._panelOpacityEase) < 0 ? -1 : 0)) *
                                      Math.min(Math.abs(targetPanelOp - this._panelOpacityEase), 18);
        }
        setOpacityIf(this._root,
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

        var mainY = Math.round(topStackH);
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

        if (this._badgePopScale && this._badgePopScale > 1.0) {
            this._badgePopScale = Math.max(1.0, this._badgePopScale - 0.04);
        } else {
            this._badgePopScale = 1.0;
        }
        var bobY = Math.sin(this._pulseTick * 0.09) * 1.2;
        var badgeCenterY = hasDesc
            ? (DESC_HEIGHT + BADGE_CLEARANCE_Y + ELEMENT_FRAME_H * 0.5)
            : (mainY - BADGE_CLEARANCE_Y - ELEMENT_FRAME_H * 0.5);

        setIf(this._badgeContainer, 'x', Math.round(PANEL_WIDTH * 0.5));
        setIf(this._badgeContainer, 'y', Math.round(badgeCenterY + bobY));
        setIf(this._badgeContainer.scale, 'x', this._badgePopScale);
        setIf(this._badgeContainer.scale, 'y', this._badgePopScale);
    };

    // ================================================================
    // Navigation, Wheel Scrolling, Actor Swap & Unified Hit-Testing
    // ================================================================
    PartyMenu_SkillsSubViewController.prototype._scrollByWheel = function(dir) {
        if (this._dropdownOpen) {
            var members = $gameParty ? $gameParty.battleMembers() : [];
            if (members.length > 1) {
                this._dropdownIndex = (this._dropdownIndex + dir + members.length) % members.length;
                DC.audio.hover();
                this._syncPopupPreview();
            }
            return;
        }
        if (this._totalRows > this._visibleRows) {
            var maxScroll = this._totalRows - this._visibleRows;
            var nextRow = Math.max(0, Math.min(maxScroll, this._scrollRow + dir));
            if (nextRow !== this._scrollRow) {
                this._scrollRow = nextRow;
                DC.audio.hover();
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
            DC.audio.buzzer();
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

        DC.audio.hover();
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
            DC.audio.buzzer();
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
            DC.audio.buzzer();
        }
    };

    PartyMenu_SkillsSubViewController.prototype._activateFocus = function() {
        var cols = this._activeCols || CELL_COLS;
        var visSlot = Math.max(0, this._index - this._scrollRow * cols);
        var activeCell = this._cellPool[visSlot];
        var entry = this._getSelectedEntry();

        if (!entry || !entry.enabled) {
            if (activeCell) activeCell.triggerWiggle();
            DC.audio.buzzer();
            return;
        }

        if (activeCell) activeCell.triggerPressVibration();

        var skill = entry.obj;
        var user = this._actor;
        var isAllyScope = !!(skill && (skill.scope === 7 ||
            skill.scope === 8 || skill.scope === 9 ||
            skill.scope === 10 || skill.scope === 11));

        if (!isAllyScope) {
            // M11: enemy/random/none scopes are not caster-applied.
            if (activeCell) activeCell.triggerWiggle();
            DC.audio.buzzer();
            return;
        }
        if (skill.scope === 11) {
            this._applySkillToTarget(entry, user, -1);
            return;
        }

        var members = $gameParty ? $gameParty.battleMembers() : [];
        if (members.length <= 0) {
            if (activeCell) activeCell.triggerWiggle();
            DC.audio.buzzer();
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
        DC.audio.confirm();
        this._refreshDropdown();
    };

    PartyMenu_SkillsSubViewController.prototype._hitTestAt = function(px, py) {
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

        if (this._entries.length > 0) {
            var cols = this._activeCols || CELL_COLS;
            var startIdx = this._scrollRow * cols;
            var visCapacity = cols * this._visibleRows;
            var localX = px - this._root.x;
            var localY = py - this._root.y;

            for (var slot = 0; slot < visCapacity; slot++) {
                var entryIdx = startIdx + slot;
                if (entryIdx >= this._entries.length) break;
                var g = this._cellGeometryInto(slot, this._geomScratch);
                if (localX >= g.x && localX <= g.x + g.w && localY >= g.y && localY <= g.y + g.h) {
                    out.target = 'skill_cell'; out.index = entryIdx;
                    return out;
                }
            }
        }
        return null;
    };

    PartyMenu_SkillsSubViewController.prototype._updateInput = function() {
        if (!this._visible) return;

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

        if (!this._dropdownOpen) {
            this._pollActorSwapKeys();
        }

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
                this._applySkillToTarget(this._getSelectedEntry(),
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
            if (moved && hit) {
                if (hit.target === 'popup_card' && this._dropdownIndex !== hit.index) {
                    this._dropdownIndex = hit.index;
                    DC.audio.hover();
                    this._syncPopupPreview();
                } else if (hit.target === 'skill_cell' && this._index !== hit.index) {
                    this._index = hit.index;
                    DC.audio.hover();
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
                        var hitCard = this._dropdownCards[hit.index];
                        this._dropdownIndex = hit.index;
                        this._applySkillToTarget(this._getSelectedEntry(),
                            hitCard ? hitCard._actor : null, hit.index);
                    } else if (hit.target === 'popup_outside') {
                        this._dropdownOpen = false;
                        this._dropdownContainer.visible = false;
                        DC.audio.cancel();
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
        if (Math.abs(this._targetMainW - this._curMainW) < 0.05) {
            this._curMainW = this._targetMainW;
        }
        if (Math.abs(this._targetMainH - this._curMainH) < 0.05) {
            this._curMainH = this._targetMainH;
        }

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
    function makePartyMenu_SkillsSubViewController(scene) {
        scene._skillsSubView = new PartyMenu_SkillsSubViewController(scene);
    }
    Scene_PartyMenu.prototype.create = function() {
        _PMSS_Scene_PartyMenu_create.call(this);
        // PartyMenuPrewarm may defer this construction to an
        // idle Scene_Map slice (same order, same z-order).
        if (!(window.PartyMenuPrewarm &&
                window.PartyMenuPrewarm.defer(this, 'skills',
                    makePartyMenu_SkillsSubViewController))) {
            makePartyMenu_SkillsSubViewController(this);
        }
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
                DC.audio.buzzer();
                return;
            }
            this._setFocusKey('btn_skills', true);
            DC.audio.confirm();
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
            DC.audio.cancel();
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