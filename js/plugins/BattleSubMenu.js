/*:
 * @plugindesc v1.8.5 Requires DoctrineCore. Sprite-based 9-slice battle submenus (Magic, Special, Items) with element frame/icons, dynamic grid sizing, chasing two-snake selection border, hover tooltips, micro-animations, and full mouse/keyboard support.
 * @author
 *
 * @param Image Directory
 * @desc Folder path for submenu sprites (with trailing slash).
 * @default img/shared/
 *
 * @param Dim Opacity
 * @desc Background dim overlay opacity (0-255) while submenu is open.
 * @default 160
 *
 * @param Special SE
 * @desc SE filename (audio/se/) played when confirming a Special skill. Leave empty for none.
 * @default Thunder1
 *
 * @param Fire SE
 * @desc SE filename (audio/se/) played when confirming a Fire skill. Leave empty for none.
 * @default Fire1
 *
 * @param Water SE
 * @desc SE filename (audio/se/) played when confirming a Water skill. Leave empty for none.
 * @default Water1
 *
 * @param Air SE
 * @desc SE filename (audio/se/) played when confirming a Air skill. Leave empty for none.
 * @default Wind1
 *
 * @param Earth SE
 * @desc SE filename (audio/se/) played when confirming a Earth skill. Leave empty for none.
 * @default Earth1
 *
 * @param Item SE
 * @desc SE filename (audio/se/) played when confirming an Item. Leave empty for none.
 * @default Cursor2
 *
 * @param Physical SE
 * @desc SE filename (audio/se/) played when confirming a Physical skill. Leave empty for none.
 * @default Parry
 *
 * @help
 * BattleSubMenu.js (v1.8.5)
 * =========================
 * Load DoctrineCore FIRST, then AFTER BattleUI.js (and before or after BattleTarget.js).
 *
 * REQUIRED SPRITES (in img/shared/ by default):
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
    if (!window.DoctrineCore) {
        throw new Error('BattleSubMenu requires DoctrineCore loaded first');
    }
    var DC = window.DoctrineCore;

    function validateRequiredBattleHooks() {
        var errors = [];
        if (!window.BattleEngine ||
                typeof window.BattleEngine.getSkillTpCost !== 'function' ||
                typeof window.BattleEngine.isSpecialSkill !== 'function' ||
                typeof window.BattleEngine.isSkillEnabledInBattle !== 'function' ||
                typeof window.BattleEngine.dispatchInputIntent !== 'function' ||
                !window.BattlePresentationSelector ||
                typeof BattlePresentationSelector.select !== 'function' ||
                typeof BattlePresentationSelector.dimming !== 'function' ||
                typeof BattlePresentationSelector.battler !== 'function' ||
                typeof Scene_Battle === 'undefined' ||
                !Scene_Battle.prototype ||
                typeof Scene_Battle.prototype.create !== 'function' ||
                typeof Scene_Battle.prototype.terminate !== 'function' ||
                typeof Scene_Battle.prototype.update !== 'function') {
            errors.push('BattleEngine Scene_Battle hooks are unavailable');
        }
        if (errors.length > 0) {
            throw new Error(
                '[BattleSubMenu] Required battle hooks failed:\n- ' +
                errors.join('\n- ')
            );
        }
    }

    validateRequiredBattleHooks();

    var rawParams = PluginManager.parameters('BattleSubMenu_2');
    var params = (rawParams && Object.keys(rawParams).length > 0)
        ? rawParams
        : PluginManager.parameters('BattleSubMenu');
    var IMG_DIR     = String(params['Image Directory'] || 'img/shared/');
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

    var CORNER_SIZE           = 32;

    var PANEL_WIDTH           = 560;
    var DESC_WIDTH_RATIO      = 0.80;
    var DESC_HEIGHT           = 76;
    var DESC_TEXT_PAD_X       = 10;
    var DESC_TEXT_PAD_Y       = 16;
    var DESC_LINE_H           = 18;
    var BADGE_CLEARANCE_Y     = 2;
    var VERTICAL_OFFSET_Y     = -80;
    var HORIZONTAL_OFFSET_X   = 0;

    var FONT_SIZE_ENTRY_NAME  = 15;
    var FONT_SIZE_COST        = 14;
    var FONT_SIZE_EMPTY       = 14;
    var FONT_SIZE_DESC        = 14;
    var FONT_SIZE_SCROLL_HINT = 13;
    var FONT_SIZE_TOOLTIP     = 14;
    var TEXT_OUTLINE_WIDTH    = 2;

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

    var PAGE_TRANS_SPEED      = 0.085;
    var PAGE_SLIDE_X          = 24;
    var OPEN_FADE_SPEED       = 0.24;
    var WINDOW_RESIZE_SPEED   = 0.35;
    var CURSOR_GLIDE_SPD      = 0.36;
    var COLOR_LERP_SPD        = 0.26;
    var SELECTION_PAD         = 4;

    var BTN_VIBRATE_FRAMES    = 7;
    var BTN_VIBRATE_AMP_X     = 2.2;
    var BTN_VIBRATE_AMP_Y     = 1.4;
    var WIGGLE_DURATION       = 18;
    var WIGGLE_AMPLITUDE_X    = 6;
    var WIGGLE_FREQ           = 1.25;
    var CELL_LIFT_SCALE       = 1.03;
    var CELL_LIFT_Y           = -2;
    var CONFIRM_BOUNCE_FRAMES = 10;

    var DISABLED_CELL_OPACITY = 115;
    var DIMMED_CELL_OPACITY   = 155;
    var ACTIVE_CELL_OPACITY   = 255;

    var TOOLTIP_HOVER_FRAMES  = 60;

    var SNAKE_THICKNESS       = 2;
    var SNAKE_LENGTH          = 64;
    var SNAKE_SPEED           = 2.2;
    var SNAKE_TAIL_DESAT      = 0.55;
    var SNAKE_TAIL_DARKEN     = 0.78;

    var CATEGORY_STYLES = {
        special:  { border: '#f7b643', icon: 'element_special',  costColor: '#f9c66c', label: 'Special' },
        fire:     { border: '#e84f6b', icon: 'element_fire',     costColor: '#faa285', label: 'Fire' },
        water:    { border: '#40a6f7', icon: 'element_water',    costColor: '#87c7fa', label: 'Water' },
        air:      { border: '#c9d5dd', icon: 'element_air',      costColor: '#eef0f1', label: 'Air' },
        earth:    { border: '#49d078', icon: 'element_earth',    costColor: '#93e9b1', label: 'Earth' },
        item:     { border: '#b74b27', icon: 'element_item',     costColor: '#e38769', label: 'Item' },
        physical: { border: '#4c5e79', icon: 'element_physical', costColor: '#a3baca', label: 'Physical' }
    };

    function loadSubmenuBitmap(name) {
        return DC.skin.load(IMG_DIR, name);
    }

    function getFallbackBadgeBitmap(w, h, color) {
        return DC.skin.fallbackRect(w, h, 'rgba(39,47,84,0.92)', color);
    }

    function hasActorUsedItemThisTurn(actor) {
        if (!actor || typeof actor.hasUsedItemThisTurn !== 'function') {
            return false;
        }
        return !!actor.hasUsedItemThisTurn();
    }

    function resolveSubmenuBattler(scene, actorOverride) {
        if (actorOverride) return actorOverride;
        if (scene) {
            // Only input identity is needed here; the lightweight
            // selector avoids a full presentation rebuild when a
            // submenu opens after the phase mutation.
            var presentation = BattlePresentationSelector.dimming(scene);
            if (presentation.inputBattler) {
                return presentation.inputBattler;
            }
        }
        if (BattleManager && typeof BattleManager.actor === 'function' && BattleManager.actor()) {
            return BattleManager.actor();
        }
        if ($gameParty && typeof $gameParty.battleMembers === 'function') {
            return $gameParty.battleMembers()[0] || null;
        }
        return null;
    }

    function resolveEntryCategory(obj, mode) {
        if (mode === 'item') return 'item';
        var note = (obj && obj.note) ? String(obj.note) : '';
        if (/\$special\b/i.test(note) || /\$lb:[123](?![0-9])/i.test(note)) return 'special';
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

    // MAJOR-18: BattleEngine owns isSpecialSkill / TP cost semantics.
    function getSkillTpCost(skill) {
        return BattleEngine.getSkillTpCost(skill);
    }

    function isSpecialSkill(skill) {
        return BattleEngine.isSpecialSkill(skill);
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

    function entryElements(obj) {
        if (window.BattleEngine && BattleEngine.getObjectElements) {
            return BattleEngine.getObjectElements(obj);
        }
        return ['physical'];
    }
    // C1/C2: category border colors parsed once at load;
    // per-frame badge/snake paths read scalars, never parse hex.
    for (var styleName in CATEGORY_STYLES) {
        if (CATEGORY_STYLES.hasOwnProperty(styleName)) {
            var styleDef = CATEGORY_STYLES[styleName];
            styleDef.rgb = hexToRgb(styleDef.border);
            styleDef.tailRgb = DC.state.desaturateRgb(styleDef.rgb,
                SNAKE_TAIL_DESAT, SNAKE_TAIL_DARKEN);
        }
    }
    function applyElementSnake(border, entry, curRgb) {
        // Entry element mode/colors are static per entry: resolve
        // once, cache on the entry (no indexOf/slice/join or
        // color-object allocation per frame).
        if (entry && entry._snakeMode === undefined) {
            var elems = entry.elements || [];
            var tri = elems.indexOf('fire') >= 0 &&
                elems.indexOf('water') >= 0 &&
                elems.indexOf('earth') >= 0;
            if (tri) {
                entry._snakeMode = 'rainbow';
            } else if (elems.length >= 2) {
                entry._snakeMode = 'pair';
                var colors = [];
                for (var i = 0; i < 2; i++) {
                    var st = CATEGORY_STYLES[elems[i]] ||
                        CATEGORY_STYLES.physical;
                    colors.push({ head: st.rgb, tail: st.tailRgb });
                }
                entry._snakeColors = colors;
            } else {
                entry._snakeMode = 'single';
            }
        }
        var mode = entry ? entry._snakeMode : 'single';
        if (mode === 'rainbow') {
            if (border._elementSnakeKey !== 'rainbow') {
                border._elementSnakeKey = 'rainbow';
                border.setRainbow(true);
            }
            return;
        }
        if (mode === 'pair') {
            if (border._elementSnakeEntry !== entry) {
                border._elementSnakeEntry = entry;
                border._elementSnakeKey = 'pair';
                border.setSnakeColors(entry._snakeColors);
            }
            return;
        }
        // Single element: head color lerps toward the category
        // color, then settles. Reuse one tail object mutated in
        // place; skip setColors when quantized rgb is unchanged.
        var qR = Math.round(curRgb.r);
        var qG = Math.round(curRgb.g);
        var qB = Math.round(curRgb.b);
        if (border._elementSnakeKey === 'single' &&
                border._snakeRgbR === qR &&
                border._snakeRgbG === qG &&
                border._snakeRgbB === qB) {
            return;
        }
        border._elementSnakeKey = 'single';
        border._elementSnakeEntry = null;
        border._snakeRgbR = qR;
        border._snakeRgbG = qG;
        border._snakeRgbB = qB;
        if (!border._snakeTailRgb) border._snakeTailRgb = {};
        var tail = DC.state.desaturateRgb(curRgb,
            SNAKE_TAIL_DESAT, SNAKE_TAIL_DARKEN);
        border._snakeTailRgb.r = tail.r;
        border._snakeTailRgb.g = tail.g;
        border._snakeTailRgb.b = tail.b;
        border.setColors(curRgb, border._snakeTailRgb);
    }

    function isCancelTriggered() {
        if (typeof Input !== 'undefined' && Input) {
            if (Input.isTriggered('cancel') || Input.isTriggered('escape')) {
                return true;
            }
        }
        if (typeof TouchInput !== 'undefined' && TouchInput) {
            if (TouchInput.isCancelled() || TouchInput._cancelled) {
                return true;
            }
        }
        return false;
    }

    function clearCancelState() {
        if (typeof TouchInput !== 'undefined' && TouchInput) {
            if (TouchInput._cancelled !== undefined) TouchInput._cancelled = false;
            if (TouchInput._triggered !== undefined) TouchInput._triggered = false;
            if (TouchInput._released !== undefined) TouchInput._released = false;
        }
        // N8: consume the keyboard cancel so the same ESC press cannot be
        // re-read by the diamond command window (or any later consumer)
        // after the submenu closes and the diamond reopens in response.
        if (typeof Input !== 'undefined' && Input) {
            if (Input._latestButton === 'escape' || Input._latestButton === 'cancel' ||
                Input._latestButton === 'menu') {
                Input._latestButton = null;
                Input._pressedTime = 0;
            }
            if (Input._pressedButtons) {
                delete Input._pressedButtons.cancel;
                delete Input._pressedButtons.escape;
                delete Input._pressedButtons.menu;
            }
            // _currentState/_previousState intentionally left intact:
            // clearing them while ESC is held would let key autorepeat
            // re-register a fresh trigger on the next frame.
        }
    }

    // ================================================================
    // Sprite_SubMenuEntryCell – Base coords + tactile micro-animations
    // ================================================================
    function Sprite_SubMenuEntryCell() {
        this.initialize.apply(this, arguments);
    }
    Sprite_SubMenuEntryCell.prototype = Object.create(Sprite.prototype);
    Sprite_SubMenuEntryCell.prototype.constructor = Sprite_SubMenuEntryCell;

    Sprite_SubMenuEntryCell.prototype.initialize = function(w, h) {
        Sprite.prototype.initialize.call(this);
        this._cellW = Math.max(8, Math.round(w || 260));
        this._cellH = Math.max(8, Math.round(h || CELL_HEIGHT));
        this.anchor.x = 0.5;
        this.anchor.y = 0.5;

        this._anchorX = 0;
        this._anchorY = 0;
        this._entry = null;
        this._isSelected = false;
        this._isDimmed = false;

        this._vibrateFrames = 0;
        this._wiggleFrames = 0;
        this._confirmBounceFrames = 0;
        this._flashFrames = 0;
        this._liftScale = 1.0;
        this._liftOffsetY = 0;

        this._bgBmp = new Bitmap(this._cellW, this._cellH);
        this.bitmap = this._bgBmp;
    };

    Sprite_SubMenuEntryCell.prototype.setBaseCenter = function(cx, cy) {
        this._anchorX = Math.round(cx);
        this._anchorY = Math.round(cy);
    };

    Sprite_SubMenuEntryCell.prototype.setEntryData = function(entry, isSelected, isDimmed, w, h) {
        var changed = (
            this._entry !== entry ||
            this._isSelected !== !!isSelected ||
            this._isDimmed !== !!isDimmed ||
            this._cellW !== Math.max(8, Math.round(w)) ||
            this._cellH !== Math.max(8, Math.round(h))
        );
        this._entry = entry;
        this._isSelected = !!isSelected;
        this._isDimmed = !!isDimmed;
        this._cellW = Math.max(8, Math.round(w));
        this._cellH = Math.max(8, Math.round(h));
        if (changed) {
            this._redraw();
        }
    };

    Sprite_SubMenuEntryCell.FLASH_TONE = [255, 255, 255, 180];
    Sprite_SubMenuEntryCell.CLEAR_TONE = [0, 0, 0, 0];
    Sprite_SubMenuEntryCell.prototype.triggerPressVibration = function() {
        this._vibrateFrames = BTN_VIBRATE_FRAMES;
    };

    Sprite_SubMenuEntryCell.prototype.triggerWiggle = function() {
        this._wiggleFrames = WIGGLE_DURATION;
    };

    Sprite_SubMenuEntryCell.prototype.triggerConfirmBounce = function() {
        this._confirmBounceFrames = CONFIRM_BOUNCE_FRAMES;
        this._flashFrames = 5;
    };

    Sprite_SubMenuEntryCell.prototype._redraw = function() {
        var bw = this._cellW;
        var bh = this._cellH;
        if (!this._bgBmp || this._bgBmp.width !== bw || this._bgBmp.height !== bh) {
            this._bgBmp = new Bitmap(bw, bh);
            this.bitmap = this._bgBmp;
        }
        var bmp = this._bgBmp;
        var ctx = bmp._context;
        bmp.clear();

        ctx.save();
        ctx.fillStyle = this._isSelected
            ? 'rgba(244,244,244,0.13)'
            : 'rgba(38,44,73,0.52)';
        ctx.fillRect(0, 0, bw, bh);

        if (!this._entry) {
            ctx.restore();
            bmp.fontSize = FONT_SIZE_EMPTY;
            bmp.outlineWidth = TEXT_OUTLINE_WIDTH;
            bmp.textColor = 'rgba(199,212,221,0.55)';
            bmp.drawText('Empty', Math.round(EMPTY_TEXT_OFFSET_X), Math.round(EMPTY_TEXT_OFFSET_Y), Math.max(20, bw - 24), bh, 'center');
            bmp._setDirty();
            return;
        }

        var st = CATEGORY_STYLES[this._entry.category] || CATEGORY_STYLES.physical;
        ctx.restore();

        bmp.fontSize = FONT_SIZE_ENTRY_NAME;
        bmp.outlineWidth = TEXT_OUTLINE_WIDTH;
        bmp.textColor = this._entry.enabled ? st.costColor : '#819bb0';
        var costSpace = this._entry.mpCost > 0 ? Math.max(68, 34 + Math.ceil(this._entry.mpCost / 2) * 8 + (this._entry.tpCost > 0 ? 34 : 0)) : (this._entry.costText ? 68 : 14);
        var nameX = Math.round(ENTRY_NAME_OFFSET_X);
        var nameY = Math.round(ENTRY_NAME_OFFSET_Y);
        bmp.drawText(this._entry.name, nameX, nameY, Math.max(20, bw - costSpace - nameX), bh, 'left');

        if (this._entry.mpCost > 0) {
            var manaW = DC.gauge.drawManaCost(bmp, bw + COST_TEXT_OFFSET_X,
                Math.round((bh - 18) * 0.5) + COST_TEXT_OFFSET_Y,
                this._entry.mpCost, this._entry.enabled);
            if (this._entry.tpCost > 0 && this._entry.costText) {
                bmp.fontSize = FONT_SIZE_COST;
                bmp.outlineWidth = TEXT_OUTLINE_WIDTH;
                bmp.textColor = this._entry.enabled ? st.costColor : '#637b93';
                bmp.drawText(this._entry.costText,
                    bw + COST_TEXT_OFFSET_X - manaW - 36,
                    Math.round(COST_TEXT_OFFSET_Y), 32, bh, 'right');
            }
        } else if (this._entry.costText) {
            bmp.fontSize = FONT_SIZE_COST;
            bmp.outlineWidth = TEXT_OUTLINE_WIDTH;
            bmp.textColor = this._entry.enabled ? st.costColor : '#637b93';
            var costX = Math.round(bw - costSpace + COST_TEXT_OFFSET_X);
            var costY = Math.round(COST_TEXT_OFFSET_Y);
            bmp.drawText(this._entry.costText, costX, costY, costSpace, bh, 'right');
        }
        bmp._setDirty();
    };

    Sprite_SubMenuEntryCell.prototype.update = function() {
        Sprite.prototype.update.call(this);
        if (!this.visible) return;

        var enabled = !!(this._entry && this._entry.enabled);
        var targetOp;
        if (!this._entry || !enabled) {
            targetOp = DISABLED_CELL_OPACITY;
        } else if (this._isDimmed && !this._isSelected) {
            targetOp = DIMMED_CELL_OPACITY;
        } else {
            targetOp = ACTIVE_CELL_OPACITY;
        }
        if (this.opacity !== targetOp) {
            var diffOp = targetOp - this.opacity;
            this.opacity += (diffOp > 0 ? 1 : (diffOp < 0 ? -1 : 0)) * Math.min(Math.abs(diffOp), 22);
        }

        var targetLiftScale = (this._isSelected && enabled) ? CELL_LIFT_SCALE : 1.0;
        var targetLiftY = (this._isSelected && enabled) ? CELL_LIFT_Y : 0;
        if (this._liftScale !== targetLiftScale) {
            this._liftScale +=
                (targetLiftScale - this._liftScale) * 0.28;
            if (Math.abs(targetLiftScale - this._liftScale) < 0.0005) {
                this._liftScale = targetLiftScale;
            }
        }
        if (this._liftOffsetY !== targetLiftY) {
            this._liftOffsetY += (targetLiftY - this._liftOffsetY) * 0.28;
            if (Math.abs(targetLiftY - this._liftOffsetY) < 0.01) {
                this._liftOffsetY = targetLiftY;
            }
        }

        var bounceScale = 1.0;
        var bounceY = 0;
        if (this._confirmBounceFrames > 0) {
            this._confirmBounceFrames--;
            var bPhase = 1.0 - (this._confirmBounceFrames / CONFIRM_BOUNCE_FRAMES);
            var spring = Math.sin(bPhase * Math.PI) * (1.0 - bPhase * 0.5);
            bounceScale = 1.0 + spring * 0.08;
            bounceY = -spring * 3.5;
        }

        var jx = 0;
        var jy = 0;
        if (this._wiggleFrames > 0) {
            this._wiggleFrames--;
            var wDecay = this._wiggleFrames / Math.max(1, WIGGLE_DURATION);
            var wPhase = (WIGGLE_DURATION - this._wiggleFrames) * WIGGLE_FREQ;
            jx = Math.sin(wPhase) * WIGGLE_AMPLITUDE_X * wDecay;
            if (this._wiggleFrames === 0) jx = 0;
        } else if (this._vibrateFrames > 0) {
            this._vibrateFrames--;
            var vDecay = this._vibrateFrames / Math.max(1, BTN_VIBRATE_FRAMES);
            var step = BTN_VIBRATE_FRAMES - this._vibrateFrames;
            var dir = (step % 2 === 0) ? 1 : -1;
            jx = dir * BTN_VIBRATE_AMP_X * vDecay;
            jy = Math.abs(vDecay) * BTN_VIBRATE_AMP_Y * 0.6;
        }

        // C4: tone writes only on flash transitions, with
        // shared tone arrays (no per-cell per-frame allocation).
        var flashOn = this._flashFrames > 0;
        if (flashOn) this._flashFrames--;
        if (this._flashApplied !== flashOn) {
            this._flashApplied = flashOn;
            this.setColorTone(flashOn ?
                Sprite_SubMenuEntryCell.FLASH_TONE :
                Sprite_SubMenuEntryCell.CLEAR_TONE);
        }

        var finalScale = this._liftScale * bounceScale;
        if (this.scale.x !== finalScale) this.scale.x = finalScale;
        if (this.scale.y !== finalScale) this.scale.y = finalScale;
        var nextX = Math.round(this._anchorX + jx);
        var nextY = Math.round(this._anchorY + this._liftOffsetY +
            bounceY + jy);
        if (this.x !== nextX) this.x = nextX;
        if (this.y !== nextY) this.y = nextY;
    };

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

        this._descW = Math.round(PANEL_WIDTH * DESC_WIDTH_RATIO);
        this._descTextLeftInset = CORNER_SIZE + DESC_TEXT_PAD_X;
        this._descTextRightInset = CORNER_SIZE + DESC_TEXT_PAD_X;
        this._badgeZoneH = BADGE_CLEARANCE_Y * 2 + ELEMENT_FRAME_H;

        this._curMainW = PANEL_WIDTH;
        this._curMainH = 140;
        this._targetMainW = PANEL_WIDTH;
        this._targetMainH = 140;

        this._selRect = { init: false };
        var physRgb = CATEGORY_STYLES.physical.rgb;
        this._curRgb = { r: physRgb.r, g: physRgb.g, b: physRgb.b };
        this._targetAccentRgb = physRgb;
        this._curAccentRgb = { r: physRgb.r, g: physRgb.g,
            b: physRgb.b };

        this._lastMouseX = -1;
        this._lastMouseY = -1;
        this._wheelDeltaAccum = 0;

        this._hoverKey = '';
        this._hoverEntry = null;
        this._tooltipPosX = null;
        this._tooltipPosY = null;

        this._hiddenParentSprites = [];
        this._createLayers();
        this._bindDocumentListeners();
    };

    Sprite_BattleSubMenu.prototype._bindDocumentListeners = function() {
        if (this._listenersBound) return;
        this._onMouseDown = function(event) {
            this._resetHoverTooltip();
            if (!this._active || !this.visible || !event) return;
            if (event.button === 2) {
                if (this._consumeRightClickSuppression()) return;
                this._pendingRightClickCancel = true;
            }
        }.bind(this);
        this._onContextMenu = function(event) {
            if (!this._active || !this.visible) return;
            if (event && event.preventDefault) event.preventDefault();
            // Stale contextmenu from the right-click that cancelled
            // target selection must not close the reopened submenu.
            if (this._consumeRightClickSuppression()) return;
            this._pendingRightClickCancel = true;
        }.bind(this);
        this._onWheel = function(event) {
            if (!this._active || !this.visible || !event) return;
            var deltaY = event.deltaY || 0;
            if (deltaY === 0) return;
            this._wheelDeltaAccum += deltaY;
            if (Math.abs(this._wheelDeltaAccum) >= 24) {
                var dir = this._wheelDeltaAccum > 0 ? 1 : -1;
                this._wheelDeltaAccum = 0;
                this._scrollByRows(dir);
            }
        }.bind(this);

        if (typeof document !== 'undefined' && document.addEventListener) {
            document.addEventListener('mousedown', this._onMouseDown);
            document.addEventListener('contextmenu', this._onContextMenu);
            document.addEventListener('wheel', this._onWheel, { passive: true });
            this._listenersBound = true;
        }
    };

    Sprite_BattleSubMenu.prototype.suppressNextRightClickCancel = function() {
        var frame = (typeof Graphics !== 'undefined') ? Graphics.frameCount : 0;
        this._suppressRightClickUntilFrame = frame + 60;
    };

    Sprite_BattleSubMenu.prototype._consumeRightClickSuppression = function() {
        if (!this._suppressRightClickUntilFrame) return false;
        var frame = (typeof Graphics !== 'undefined') ? Graphics.frameCount : 0;
        var active = frame <= this._suppressRightClickUntilFrame;
        this._suppressRightClickUntilFrame = 0;
        return active;
    };

    Sprite_BattleSubMenu.prototype.detachListeners = function() {
        if (!this._listenersBound) return;
        if (typeof document !== 'undefined' && document.removeEventListener) {
            if (this._onMouseDown) document.removeEventListener('mousedown', this._onMouseDown);
            if (this._onContextMenu) document.removeEventListener('contextmenu', this._onContextMenu);
            if (this._onWheel) document.removeEventListener('wheel', this._onWheel);
        }
        this._listenersBound = false;
    };

    Sprite_BattleSubMenu.prototype._resetHoverTooltip = function() {
        if (this._tooltipSpr) this._tooltipSpr.hide();
    };

    Sprite_BattleSubMenu.prototype._getCursorXY = function() {
        // C1: reusable scratch; callers read x/y immediately.
        if (!this._cursorScratch) this._cursorScratch = { x: 0, y: 0 };
        var px = DC.pointer.x(), py = DC.pointer.y();
        if (px > -9000) {
            this._cursorScratch.x = px;
            this._cursorScratch.y = py;
            return this._cursorScratch;
        }
        if (typeof TouchInput !== 'undefined' && TouchInput) {
            this._cursorScratch.x = TouchInput.x || 0;
            this._cursorScratch.y = TouchInput.y || 0;
            return this._cursorScratch;
        }
        this._cursorScratch.x = 0;
        this._cursorScratch.y = 0;
        return this._cursorScratch;
    };

    Sprite_BattleSubMenu.prototype._createLayers = function() {
        this._dimSprite = DC.dim.create({ opacity: 0 });
        this.addChild(this._dimSprite);

        this._root = new Sprite();
        this.addChild(this._root);

        this._descWindow = DC.skin.createNineSlice(IMG_DIR, 'window_description',
            { fallbackKind: 'item', corner: CORNER_SIZE, width: this._descW, height: DESC_HEIGHT });
        this._descWindow.visible = false;
        this._root.addChild(this._descWindow);

        var descTextW = Math.max(48, this._descW - this._descTextLeftInset - this._descTextRightInset);
        var descTextH = Math.max(20, DESC_HEIGHT - DESC_TEXT_PAD_Y * 2);
        this._descTextSprite = new Sprite(new Bitmap(descTextW + 2, descTextH));
        this._descTextSprite.visible = false;
        this._root.addChild(this._descTextSprite);

        this._mainWindow = DC.skin.createNineSlice(IMG_DIR, 'window_main',
            { fallbackKind: 'item', corner: CORNER_SIZE, width: PANEL_WIDTH, height: 140 });
        this._root.addChild(this._mainWindow);

        // Empty-slot grid under the entry cells: every visible slot
        // reads as a cell even when entries are empty/partial.
        this._cellGrid = new Sprite();
        this._cellGridKey = '';
        this._root.addChild(this._cellGrid);

        this._cellPool = [];
        for (var i = 0; i < CELL_COLS * MAX_VISIBLE_ROWS; i++) {
            var cell = new Sprite_SubMenuEntryCell(260, CELL_HEIGHT);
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

        this._tooltipSpr = DC.tooltip.create({
            delay: TOOLTIP_HOVER_FRAMES, fontSize: FONT_SIZE_TOOLTIP,
            border: '#f7b643'
        });
        this.addChild(this._tooltipSpr);
    };

    Sprite_BattleSubMenu.prototype._hideUnderlyingSceneUi = function() {
        this._restoreUnderlyingSceneUi();
        var scene = this.parent || SceneManager._scene;
        if (!scene || !scene.children) return;
        for (var i = 0; i < scene.children.length; i++) {
            var ch = scene.children[i];
            if (!ch || ch === this || !ch.visible) continue;
            var cname = ch.constructor && ch.constructor.name;
            if (cname === 'Window_PartyCommand' || cname === 'Window_ActorCommand' ||
                cname === 'Window_BattleSkill' || cname === 'Window_BattleItem' ||
                cname === 'Sprite_BattleCommandMenu' || cname === 'Sprite_CommandCursor') {
                ch.visible = false;
                this._hiddenParentSprites.push(ch);
            }
        }
    };

    Sprite_BattleSubMenu.prototype._restoreUnderlyingSceneUi = function() {
        if (!this._hiddenParentSprites) return;
        for (var i = 0; i < this._hiddenParentSprites.length; i++) {
            var sp = this._hiddenParentSprites[i];
            if (sp) sp.visible = true;
        }
        this._hiddenParentSprites = [];
    };

    Sprite_BattleSubMenu.prototype.isOpen = function() {
        return this._active;
    };

    Sprite_BattleSubMenu.prototype.open = function() {
        this.visible = true;
        this._hideUnderlyingSceneUi();
    };

    Sprite_BattleSubMenu.prototype.close = function() {
        this._active = false;
        this._openProgress = 0;
        this._appliedOpenProgress = null;
        this._pendingRightClickCancel = false;
        this.visible = false;
        this._resetHoverTooltip();
        this._restoreUnderlyingSceneUi();
        if (this._dimSprite) {
            this._dimSprite.setTarget(0, true);
        }
        if (this._root) {
            this._root.opacity = 0;
            this._root.x = 0;
        }
    };

    Sprite_BattleSubMenu.prototype.activate = function() {
        this._active = true;
        this.visible = true;
        this._hideUnderlyingSceneUi();
    };

    Sprite_BattleSubMenu.prototype.deactivate = function() {
        this._active = false;
    };

    Sprite_BattleSubMenu.prototype.setup = function(mode, actor) {
        this._mode = mode || 'magic';
        this._actor = resolveSubmenuBattler(SceneManager._scene, actor);
        this._entries = this._buildEntries(this._mode, this._actor);
        this._index = this._entries.length > 0 ? 0 : -1;
        this._scrollRow = 0;
        this._selRect.init = false;
        this._lastBadgeIcon = null;
        this._badgeIconLoaded = false;
        this._hoverKey = '';
        this._hoverEntry = null;
        this._pendingRightClickCancel = false;
        clearCancelState();
        this._resetHoverTooltip();

        this._computeTargetDimensions();
        this._curMainW = this._targetMainW;
        this._curMainH = this._targetMainH;

        var selectedEntry = this._getSelectedEntry();
        var initStyle = selectedEntry ? CATEGORY_STYLES[selectedEntry.category] : CATEGORY_STYLES.physical;
        this._curRgb = { r: initStyle.rgb.r, g: initStyle.rgb.g,
            b: initStyle.rgb.b };
        this._targetAccentRgb = initStyle.rgb;
        this._curAccentRgb = { r: initStyle.rgb.r,
            g: initStyle.rgb.g, b: initStyle.rgb.b };
        this._lastBadgeCategory = null;
        this._layoutSigW = null;

        this._active = true;
        this.visible = true;
        this._hideUnderlyingSceneUi();
        this._openProgress = 0;
        this._appliedOpenProgress = null;
        this._applyOpenProgress(0);

        this._applyLayoutPositions(1.0);
        this._refreshCells();
        this._refreshDescription();
        this._refreshElementBadge(true);
        this._syncSelectionBorder(true);
    };

    Sprite_BattleSubMenu.prototype._applyOpenProgress = function(progress) {
        var p = DC.clamp01(progress != null ? progress : 1);
        // C3: settled progress + screen width already applied
        // (close/setup invalidate via _appliedOpenProgress).
        if (this._appliedOpenProgress === p &&
                this._appliedOpenWidth === Graphics.width) return;
        this._appliedOpenProgress = p;
        this._appliedOpenWidth = Graphics.width;
        var eased = DC.motion.easeOutCubic(p);
        var dimTarget = Math.round(DIM_OPACITY * eased);
        if (this._dimSprite.opacity !== dimTarget ||
                this._dimSprite._targetOpacity !== dimTarget) {
            this._dimSprite.setTarget(dimTarget, true);
        }
        var rootOpacity = Math.round(255 * eased);
        if (this._root.opacity !== rootOpacity) {
            this._root.opacity = rootOpacity;
        }
        if (this._root.scale.x !== 1.0) this._root.scale.x = 1.0;
        if (this._root.scale.y !== 1.0) this._root.scale.y = 1.0;
        var rootX = Math.round((Graphics.width - PANEL_WIDTH) * 0.5 +
            HORIZONTAL_OFFSET_X + (1 - eased) * PAGE_SLIDE_X);
        if (this._root.x !== rootX) this._root.x = rootX;
    };

    Sprite_BattleSubMenu.prototype._getSelectedEntry = function() {
        if (!this._entries || this._entries.length === 0 || this._index < 0) return null;
        return this._entries[this._index] || null;
    };

    Sprite_BattleSubMenu.prototype._buildEntries = function(mode, actor) {
        var list = [];
        if (mode === 'item') {
            var itemTurnLocked = hasActorUsedItemThisTurn(actor);
            var items = $gameParty && $gameParty.items ? $gameParty.items() : [];
            for (var i = 0; i < items.length; i++) {
                var it = items[i];
                if (!it || !it.name) continue;
                var count = $gameParty.numItems(it);
                if (count <= 0) continue;
                var usable = !itemTurnLocked && ($gameParty.canUse ? $gameParty.canUse(it) : true);
                list.push({
                    id: it.id,
                    type: 'item',
                    obj: it,
                    name: it.name,
                    description: it.description || '',
                    costText: 'x' + count,
                    enabled: !!(usable && count > 0),
                    category: resolveEntryCategory(it, 'item'),
                    elements: entryElements(it)
                });
            }
            return list;
        }

        if (!actor) return list;
        var actorFacts = BattlePresentationSelector.battler(actor);
        var skills = actor.skills ? actor.skills() : [];

        for (var s = 0; s < skills.length; s++) {
            var sk = skills[s];
            if (!sk || !sk.name) continue;
            if (sk.stypeId === 0) continue;

            var special = isSpecialSkill(sk);
            if (mode === 'special' && !special) continue;
            if (mode === 'magic' && special) continue;

            var tpCost = getSkillTpCost(sk);
            var mpCost = sk.mpCost || 0;
            // MAJOR-15: enabled = scope pool non-empty + MP and group TP
            // both payable (both deducted at confirm) + occasion/seal.
            var canUse = BattleEngine.isSkillEnabledInBattle(actor, sk);

            var costLabel = '';
            if (tpCost > 0 && mpCost > 0) {
                costLabel = Math.max(1, Math.round(tpCost / 333)) + '◆';
            } else if (tpCost > 0) {
                costLabel = Math.max(1, Math.round(tpCost / 333)) + '◆';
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
                enabled: !!(canUse && !(mode === 'magic' && actorFacts.silenced)),
                category: resolveEntryCategory(sk, mode),
                elements: entryElements(sk)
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
        // C1: reusable scratch; callers read fields immediately.
        if (!this._geomScratch) {
            this._geomScratch = { x: 0, y: 0, w: 0, h: 0 };
        }
        var cols = this._activeCols || CELL_COLS;
        var row = Math.floor(visIndex / cols);
        var col = visIndex % cols;
        var innerW = this._curMainW - MAIN_PAD_X * 2;
        var cellW = cols === 1
            ? innerW
            : Math.floor((innerW - CELL_GAP_X * (cols - 1)) / cols);
        this._geomScratch.x =
            Math.round(MAIN_PAD_X + col * (cellW + CELL_GAP_X));
        this._geomScratch.y = Math.round(this._mainWindow.y +
            MAIN_PAD_Y + row * (CELL_HEIGHT + CELL_GAP_Y));
        this._geomScratch.w = cellW;
        this._geomScratch.h = CELL_HEIGHT;
        return this._geomScratch;
    };

    Sprite_BattleSubMenu.prototype._syncCellGrid = function() {
        if (!this._cellGrid) return;
        var cols = this._activeCols || CELL_COLS;
        var rows = this._visibleRows || 1;
        var g0 = this._cellGeometry(0);
        if (this._cellGridCols !== cols ||
                this._cellGridRows !== rows ||
                this._cellGridW !== g0.w ||
                this._cellGridH !== g0.h) {
            this._cellGridCols = cols;
            this._cellGridRows = rows;
            this._cellGridW = g0.w;
            this._cellGridH = g0.h;
            var grid = DC.iconCell.grid({
                cols: cols, rows: rows,
                cellW: g0.w, cellH: g0.h,
                pitchX: g0.w + CELL_GAP_X,
                pitchY: g0.h + CELL_GAP_Y
            });
            this._cellGrid.bitmap = grid.bitmap;
        }
        if (this._cellGrid.x !== g0.x) this._cellGrid.x = g0.x;
        if (this._cellGrid.y !== g0.y) this._cellGrid.y = g0.y;
        if (!this._cellGrid.visible) this._cellGrid.visible = true;
    };

    Sprite_BattleSubMenu.prototype._refreshCells = function() {
        this._syncCellGrid();
        var cols = this._activeCols || CELL_COLS;
        var startIdx = this._scrollRow * cols;
        var maxSlots = this._cellPool.length;
        var hasEnabledSelection = false;
        var selEntry = this._getSelectedEntry();
        if (selEntry && selEntry.enabled) {
            hasEnabledSelection = true;
        }

        if (this._entries.length === 0) {
            for (var i = 0; i < maxSlots; i++) {
                this._cellPool[i].visible = (i === 0);
            }
            var emptyCell = this._cellPool[0];
            var g0 = this._cellGeometry(0);
            emptyCell.setBaseCenter(g0.x + g0.w * 0.5, g0.y + g0.h * 0.5);
            emptyCell.setEntryData(null, false, false, g0.w, g0.h);
            emptyCell.x = emptyCell._anchorX;
            emptyCell.y = emptyCell._anchorY;
            if (this._scrollHintKey !== -1) {
                this._scrollHintKey = -1;
                this._scrollHintSprite.bitmap.clear();
                this._scrollHintSprite.bitmap._setDirty();
            }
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
            var isDimmed = hasEnabledSelection && !isSelected && entry.enabled;

            cell.visible = true;
            cell.setBaseCenter(geom.x + geom.w * 0.5, geom.y + geom.h * 0.5);
            cell.setEntryData(entry, isSelected, isDimmed, geom.w, geom.h);
        }

        // C4: scroll hint redraws only when scroll state changes
        // (selection moves within the page keep the same hint).
        var hintKey = this._totalRows > this._visibleRows ?
            this._scrollRow * 1000 + this._totalRows * 10 +
                this._visibleRows : -1;
        if (this._scrollHintKey !== hintKey) {
            this._scrollHintKey = hintKey;
            var sb = this._scrollHintSprite.bitmap;
            sb.clear();
            if (hintKey >= 0) {
                sb.fontSize = FONT_SIZE_SCROLL_HINT;
                sb.outlineWidth = TEXT_OUTLINE_WIDTH;
                sb.textColor = 'rgba(227,233,252,0.75)';
                var upArrow = this._scrollRow > 0 ? '▲ ' : '';
                var downArrow = (this._scrollRow + this._visibleRows <
                    this._totalRows) ? ' ▼' : '';
                sb.drawText(upArrow + (this._scrollRow + 1) + '/' +
                    (this._totalRows - this._visibleRows + 1) +
                    downArrow, 0, 0, sb.width, sb.height, 'right');
            }
            sb._setDirty();
        }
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

    Sprite_BattleSubMenu.prototype._refreshElementBadge = function(instant) {
        var entry = this._getSelectedEntry();
        var cat = entry ? entry.category : (this._mode === 'item' ? 'item' : 'physical');
        var st = CATEGORY_STYLES[cat] || CATEGORY_STYLES.physical;

        // C2/C3: settled category + loaded badge = no work.
        // Unloaded badge keeps retrying for late bitmap load.
        if (this._lastBadgeCategory === cat && this._badgeIconLoaded) {
            return;
        }
        this._lastBadgeCategory = cat;
        this._targetAccentRgb = st.rgb;
        if (this._lastBadgeIcon === st.icon && this._badgeIconLoaded) {
            return;
        }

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

    Sprite_BattleSubMenu.prototype._applyLayoutPositions = function(popScale) {
        var scale = popScale || 1.0;
        var hasDesc = this._entries.length > 0 && this._index >= 0;
        var topStackH = hasDesc ? (DESC_HEIGHT + this._badgeZoneH) : 0;
        var mainY = Math.round(topStackH);
        // C2/C3: static layout recomputes only when its scalar
        // signature changes (size lerp, desc presence, screen
        // height). Badge bob/pop below stays per-frame motion.
        if (this._layoutSigW !== this._curMainW ||
                this._layoutSigH !== this._curMainH ||
                this._layoutSigDesc !== hasDesc ||
                this._layoutSigScale !== scale ||
                this._layoutSigGraphicsH !== Graphics.height) {
            this._layoutSigW = this._curMainW;
            this._layoutSigH = this._curMainH;
            this._layoutSigDesc = hasDesc;
            this._layoutSigScale = scale;
            this._layoutSigGraphicsH = Graphics.height;
            var totalH = topStackH + this._curMainH;
            var rootY = Math.round((Graphics.height -
                totalH * scale) * 0.5 + VERTICAL_OFFSET_Y);
            if (this._root.y !== rootY) this._root.y = rootY;
            var descX = Math.round((PANEL_WIDTH - this._descW) * 0.5);
            if (this._descWindow.visible !== hasDesc) {
                this._descWindow.visible = hasDesc;
            }
            if (this._descTextSprite.visible !== hasDesc) {
                this._descTextSprite.visible = hasDesc;
            }
            if (hasDesc) {
                if (this._descWindow.x !== descX) {
                    this._descWindow.x = descX;
                }
                if (this._descWindow.y !== 0) this._descWindow.y = 0;
                this._descWindow.setSize(this._descW, DESC_HEIGHT);
                var descTextX = Math.round(descX +
                    this._descTextLeftInset);
                if (this._descTextSprite.x !== descTextX) {
                    this._descTextSprite.x = descTextX;
                }
                var descTextY = Math.round(DESC_TEXT_PAD_Y);
                if (this._descTextSprite.y !== descTextY) {
                    this._descTextSprite.y = descTextY;
                }
            }
            if (this._mainWindow.x !== 0) this._mainWindow.x = 0;
            if (this._mainWindow.y !== mainY) {
                this._mainWindow.y = mainY;
            }
            this._mainWindow.setSize(this._curMainW, this._curMainH);
            this._syncCellGrid();
            var hintX = Math.round(PANEL_WIDTH + SCROLL_HINT_OFFSET_X);
            var hintY = Math.round(mainY + this._curMainH +
                SCROLL_HINT_OFFSET_Y);
            if (this._scrollHintSprite.x !== hintX) {
                this._scrollHintSprite.x = hintX;
            }
            if (this._scrollHintSprite.y !== hintY) {
                this._scrollHintSprite.y = hintY;
            }
        }

        if (this._badgePopScale && this._badgePopScale > 1.0) {
            this._badgePopScale = Math.max(1.0,
                this._badgePopScale - 0.04);
        } else {
            this._badgePopScale = 1.0;
        }
        var bobY = Math.sin(this._pulseTick * 0.09) * 1.2;
        var badgeCenterY = hasDesc
            ? (DESC_HEIGHT + BADGE_CLEARANCE_Y + ELEMENT_FRAME_H * 0.5)
            : (mainY - BADGE_CLEARANCE_Y - ELEMENT_FRAME_H * 0.5);
        var badgeX = Math.round(PANEL_WIDTH * 0.5);
        var badgeY = Math.round(badgeCenterY + bobY);
        if (this._badgeContainer.x !== badgeX) {
            this._badgeContainer.x = badgeX;
        }
        if (this._badgeContainer.y !== badgeY) {
            this._badgeContainer.y = badgeY;
        }
        if (this._badgeContainer.scale.x !== this._badgePopScale) {
            this._badgeContainer.scale.x = this._badgePopScale;
        }
        if (this._badgeContainer.scale.y !== this._badgePopScale) {
            this._badgeContainer.scale.y = this._badgePopScale;
        }
    };

    Sprite_BattleSubMenu.prototype._getFocusBounds = function() {
        // C1: reusable scratch; caller reads fields immediately.
        if (!this._focusScratch) {
            this._focusScratch = { x: 0, y: 0, w: 0, h: 0 };
        }
        var cols = this._activeCols || CELL_COLS;
        var visSlot = this._index - this._scrollRow * cols;
        var cell = (visSlot >= 0 && visSlot < this._cellPool.length) ? this._cellPool[visSlot] : null;
        if (cell && cell.visible) {
            var cw = cell._cellW * (cell.scale ? cell.scale.x : 1);
            var ch = cell._cellH * (cell.scale ? cell.scale.y : 1);
            var ax = cell.anchor ? cell.anchor.x : 0.5;
            var ay = cell.anchor ? cell.anchor.y : 0.5;
            this._focusScratch.x = cell.x - cw * ax;
            this._focusScratch.y = cell.y - ch * ay;
            this._focusScratch.w = cw;
            this._focusScratch.h = ch;
            return this._focusScratch;
        }
        var fallbackGeom = this._cellGeometry(Math.max(0, visSlot));
        this._focusScratch.x = fallbackGeom.x;
        this._focusScratch.y = fallbackGeom.y;
        this._focusScratch.w = fallbackGeom.w;
        this._focusScratch.h = fallbackGeom.h;
        return this._focusScratch;
    };

    Sprite_BattleSubMenu.prototype._syncSelectionBorder = function(instant) {
        if (this._entries.length > 0 && this._index >= 0) {
            var targetGeom = this._getFocusBounds();

            // Color lerp with settle snap (<0.5 channel unit is
            // below canvas rounding): settled colors stop
            // feeding snake color writes.
            var accent = this._curAccentRgb;
            var accentTarget = this._targetAccentRgb;
            if (accent.r !== accentTarget.r ||
                    accent.g !== accentTarget.g ||
                    accent.b !== accentTarget.b) {
                accent.r += (accentTarget.r - accent.r) *
                    COLOR_LERP_SPD;
                accent.g += (accentTarget.g - accent.g) *
                    COLOR_LERP_SPD;
                accent.b += (accentTarget.b - accent.b) *
                    COLOR_LERP_SPD;
                if (Math.abs(accentTarget.r - accent.r) < 0.5 &&
                        Math.abs(accentTarget.g - accent.g) < 0.5 &&
                        Math.abs(accentTarget.b - accent.b) < 0.5) {
                    accent.r = accentTarget.r;
                    accent.g = accentTarget.g;
                    accent.b = accentTarget.b;
                }
            }
            var entry = this._getSelectedEntry();
            var st = entry ? CATEGORY_STYLES[entry.category] : CATEGORY_STYLES.physical;
            var targetRgb = st.rgb;
            var cur = this._curRgb;
            if (cur.r !== targetRgb.r || cur.g !== targetRgb.g ||
                    cur.b !== targetRgb.b) {
                cur.r += (targetRgb.r - cur.r) * COLOR_LERP_SPD;
                cur.g += (targetRgb.g - cur.g) * COLOR_LERP_SPD;
                cur.b += (targetRgb.b - cur.b) * COLOR_LERP_SPD;
                if (Math.abs(targetRgb.r - cur.r) < 0.5 &&
                        Math.abs(targetRgb.g - cur.g) < 0.5 &&
                        Math.abs(targetRgb.b - cur.b) < 0.5) {
                    cur.r = targetRgb.r;
                    cur.g = targetRgb.g;
                    cur.b = targetRgb.b;
                }
            }

            applyElementSnake(this._selectionBorder, entry, this._curRgb);
            var cols = this._activeCols || CELL_COLS;
            var visSlot = this._index - this._scrollRow * cols;
            var cell = (visSlot >= 0 && visSlot < this._cellPool.length) ?
                this._cellPool[visSlot] : null;
            this._selectionBorder.showRect(targetGeom.x, targetGeom.y,
                targetGeom.w, targetGeom.h, true, cell);
            this._selRect.init = true;
        } else {
            this._selectionBorder.hide();
        }
    };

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

        this._resetHoverTooltip();
        DC.audio.hover();
        this._refreshCells();
        this._refreshDescription();
        this._refreshElementBadge(false);
    };

    Sprite_BattleSubMenu.prototype._scrollByRows = function(dRow) {
        var maxScroll = Math.max(0, (this._totalRows || 1) - (this._visibleRows || 1));
        if (maxScroll <= 0 || this._entries.length <= 0) return;
        var nextScroll = Math.max(0, Math.min(maxScroll, this._scrollRow + dRow));
        if (nextScroll === this._scrollRow) return;
        this._scrollRow = nextScroll;

        var cols = this._activeCols || CELL_COLS;
        var minIdx = this._scrollRow * cols;
        var maxIdx = Math.min(this._entries.length - 1, (this._scrollRow + this._visibleRows) * cols - 1);
        if (this._index < minIdx || this._index > maxIdx) {
            this._index = Math.max(minIdx, Math.min(maxIdx, minIdx + (this._index % cols)));
        }

        this._resetHoverTooltip();
        DC.audio.hover();
        this._refreshCells();
        this._refreshDescription();
        this._refreshElementBadge(false);
    };

    Sprite_BattleSubMenu.prototype._hitTestAt = function(px, py) {
        if (!this._entries || this._entries.length === 0) return null;
        var cols = this._activeCols || CELL_COLS;
        var startIdx = this._scrollRow * cols;
        var visCapacity = cols * this._visibleRows;
        var localX = px - this._root.x;
        var localY = py - this._root.y;

        for (var slot = 0; slot < visCapacity; slot++) {
            var entryIdx = startIdx + slot;
            if (entryIdx >= this._entries.length) break;
            var cell = this._cellPool[slot];
            var cw = cell ? cell._cellW : 260;
            var ch = cell ? cell._cellH : CELL_HEIGHT;
            var cx = cell ? cell._anchorX : 0;
            var cy = cell ? cell._anchorY : 0;
            var left = cx - cw * 0.5;
            var top = cy - ch * 0.5;
            if (localX >= left && localX <= left + cw && localY >= top && localY <= top + ch) {
                if (!this._hitScratch) this._hitScratch = {};
                this._hitScratch.slot = slot;
                this._hitScratch.index = entryIdx;
                this._hitScratch.entry = this._entries[entryIdx];
                this._hitScratch.cell = cell;
                return this._hitScratch;
            }
        }
        return null;
    };

    Sprite_BattleSubMenu.prototype._formatTooltipText = function(entry) {
        if (!entry) return '';
        var st = CATEGORY_STYLES[entry.category] || CATEGORY_STYLES.physical;
        var parts = [entry.name];
        if (st.label) parts.push(st.label);
        if (entry.costText) parts.push(entry.costText);
        if (!entry.enabled) parts.push('Unavailable');
        return parts.join(' · ');
    };

    Sprite_BattleSubMenu.prototype._updateHoverTooltip = function() {
        if (!this._active || !this.visible) {
            this._resetHoverTooltip();
            return;
        }
        var pos = this._getCursorXY();
        var px = pos.x, py = pos.y;
        // C2: stationary cursor + unchanged layout/selection
        // reuses the last hit; dwell tick still advances below.
        if (this._hoverEntry && px === this._tooltipPosX &&
                py === this._tooltipPosY &&
                this._hoverRootX === this._root.x &&
                this._hoverRootY === this._root.y &&
                this._hoverScrollRow === this._scrollRow &&
                this._hoverEntries === this._entries) {
            if (this._hoverText == null) {
                this._hoverText =
                    this._formatTooltipText(this._hoverEntry);
            }
            this._tooltipSpr.updateHover(this._hoverIndex,
                this._hoverText, px, py);
            return;
        }
        var hit = this._hitTestAt(px, py);
        if (!hit || !hit.entry) {
            this._hoverKey = '';
            this._hoverEntry = null;
            this._tooltipPosX = px;
            this._tooltipPosY = py;
            this._resetHoverTooltip();
            return;
        }
        if (hit.entry !== this._hoverEntry ||
                hit.index !== this._hoverIndex) {
            this._hoverEntry = hit.entry;
            this._hoverIndex = hit.index;
            this._hoverKey = hit.index;
            this._hoverText = null;
            this._tooltipPosX = px;
            this._tooltipPosY = py;
            this._hoverRootX = this._root.x;
            this._hoverRootY = this._root.y;
            this._hoverScrollRow = this._scrollRow;
            this._hoverEntries = this._entries;
            this._resetHoverTooltip();
            return;
        }
        // Dwell requires a stationary cursor, as before: any move
        // restarts the core tooltip delay.
        if (px !== this._tooltipPosX || py !== this._tooltipPosY) {
            this._tooltipPosX = px;
            this._tooltipPosY = py;
            this._hoverRootX = this._root.x;
            this._hoverRootY = this._root.y;
            this._hoverScrollRow = this._scrollRow;
            this._hoverEntries = this._entries;
            this._resetHoverTooltip();
            return;
        }
        if (this._hoverText == null) {
            this._hoverText = this._formatTooltipText(this._hoverEntry);
        }
        this._tooltipSpr.updateHover(this._hoverIndex,
            this._hoverText, px, py);
    };

    Sprite_BattleSubMenu.prototype._updateInput = function() {
        if (!this._active || !this.visible) return;

        if (typeof TouchInput !== 'undefined' && TouchInput && TouchInput.wheelY) {
            this._scrollByRows(TouchInput.wheelY > 0 ? 1 : -1);
        }

        if (this._pendingRightClickCancel || isCancelTriggered()) {
            this._pendingRightClickCancel = false;
            clearCancelState();
            this._resetHoverTooltip();
            DC.audio.cancel();
            this._onCancel();
            return;
        }

        if (Input.isRepeated('left'))  { this._moveSelection(-1, 0); return; }
        if (Input.isRepeated('right')) { this._moveSelection(1, 0);  return; }
        if (Input.isRepeated('up'))    { this._moveSelection(0, -1); return; }
        if (Input.isRepeated('down'))  { this._moveSelection(0, 1);  return; }

        if (typeof TouchInput !== 'undefined' && TouchInput) {
            var pos = this._getCursorXY();
            var mx = pos.x;
            var my = pos.y;
            var moved = (mx !== this._lastMouseX || my !== this._lastMouseY || (TouchInput.isMoved && TouchInput.isMoved()));
            this._lastMouseX = mx;
            this._lastMouseY = my;

            // C3: hit test only on mouse move or click; a
            // stationary cursor cannot change selection.
            var triggered = TouchInput.isTriggered();
            var hit = (moved || triggered) ?
                this._hitTestAt(mx, my) : null;
            if (moved && hit && hit.index !== this._index) {
                this._index = hit.index;
                DC.audio.hover();
                this._refreshCells();
                this._refreshDescription();
                this._refreshElementBadge(false);
            }

            if (triggered && this._entries.length > 0) {
                this._resetHoverTooltip();
                if (TouchInput._triggered !== undefined) TouchInput._triggered = false;
                if (TouchInput._released !== undefined) TouchInput._released = false;
                if (hit) {
                    if (this._index === hit.index) {
                        this._activateFocus();
                    } else {
                        this._index = hit.index;
                        DC.audio.hover();
                        this._refreshCells();
                        this._refreshDescription();
                        this._refreshElementBadge(false);
                    }
                    return;
                }
            }
        }

        if (Input.isTriggered('ok')) {
            this._activateFocus();
        }
    };

    Sprite_BattleSubMenu.prototype._activateFocus = function() {
        this._resetHoverTooltip();
        var entry = this._getSelectedEntry();
        var scene = SceneManager._scene;
        var activeActor = resolveSubmenuBattler(scene, this._actor);

        var cols = this._activeCols || CELL_COLS;
        var visSlot = this._index - this._scrollRow * cols;
        var activeCell = (visSlot >= 0 && visSlot < this._cellPool.length) ? this._cellPool[visSlot] : null;

        if (!entry || !entry.enabled || (entry.type === 'item' && hasActorUsedItemThisTurn(activeActor))) {
            if (activeCell) {
                activeCell.triggerWiggle();
            }
            DC.audio.buzzer();
            return;
        }

        if (activeCell) {
            activeCell.triggerPressVibration();
            activeCell.triggerConfirmBounce();
        }
        playCategoryUseSe(entry.category);

        if (Input && Input._pressedButtons) {
            delete Input._pressedButtons.ok;
        }
        if (Input && Input._latestButton === 'ok') {
            Input._latestButton = null;
            Input._pressedTime = 0;
        }
        if (TouchInput) {
            if (TouchInput._triggered !== undefined) TouchInput._triggered = false;
            if (TouchInput._released !== undefined) TouchInput._released = false;
        }

        this.close();

        if (scene) {
            BattleEngine.dispatchInputIntent(scene, {
                type: 'submenu_select',
                mode: this._mode,
                entryType: entry.type,
                id: entry.id
            });
        }
    };

    Sprite_BattleSubMenu.prototype._onConfirm = function() {
        this._activateFocus();
    };

    Sprite_BattleSubMenu.prototype._onCancel = function() {
        this.close();
        var scene = SceneManager._scene;
        if (!scene) return;
        BattleEngine.dispatchInputIntent(scene, {
            type: 'submenu_cancel'
        });
    };

    Sprite_BattleSubMenu.prototype.update = function() {
        Sprite.prototype.update.call(this);
        if (!this.visible || !this._active) return;

        this._pulseTick++;

        if (this._openProgress < 1) {
            this._openProgress = Math.min(1, this._openProgress + PAGE_TRANS_SPEED);
        }
        this._applyOpenProgress(this._openProgress);

        if (this._curMainW !== this._targetMainW) {
            this._curMainW += (this._targetMainW - this._curMainW) *
                WINDOW_RESIZE_SPEED;
            if (Math.abs(this._targetMainW - this._curMainW) < 0.5) {
                this._curMainW = this._targetMainW;
            }
        }
        if (this._curMainH !== this._targetMainH) {
            this._curMainH += (this._targetMainH - this._curMainH) *
                WINDOW_RESIZE_SPEED;
            if (Math.abs(this._targetMainH - this._curMainH) < 0.5) {
                this._curMainH = this._targetMainH;
            }
        }

        this._refreshElementBadge(false);
        this._applyLayoutPositions(1.0);
        this._syncSelectionBorder(false);
        this._updateInput();
        this._updateHoverTooltip();
    };


    function registerSubMenuGrayTarget(scene, target) {
        if (!scene || !target) return;
        if (!Array.isArray(scene._subMenuGrayTargets)) {
            scene._subMenuGrayTargets = [];
        }
        if (scene._subMenuGrayTargets.indexOf(target) < 0) {
            scene._subMenuGrayTargets.push(target);
            // New root must receive the settled amount next update.
            scene._subMenuGrayAppliedAmount = null;
        }
    }

    // S24: the five HUD roots share one identity layer so submenu
    // grayscale costs two filter passes (battlefield + HUD) instead
    // of six. Layer is an empty Sprite at 0,0: child coordinates,
    // update propagation, and relative order are unchanged; it is
    // inserted at the first HUD child's former scene index.
    var SUBMENU_GRAY_HUD_KEYS = ['_tpGaugeWindow', '_bossHpGauge',
        '_announcementBanner', '_comboFloating', '_partyStatusWindow'];

    function groupSubMenuGrayHud(scene) {
        if (!scene || !scene.children || typeof Sprite !== 'function') {
            return null;
        }
        var hud = [], i, child;
        for (i = 0; i < SUBMENU_GRAY_HUD_KEYS.length; i++) {
            child = scene[SUBMENU_GRAY_HUD_KEYS[i]];
            if (child) hud.push(child);
        }
        if (!hud.length) return scene._subMenuGrayHudLayer || null;
        var layer = scene._subMenuGrayHudLayer || null;
        if (!layer) {
            layer = new Sprite();
            layer._subMenuGrayHudLayer = true;
            scene._subMenuGrayHudLayer = layer;
        }
        var grouped = layer.parent === scene &&
            layer.children.length === hud.length;
        if (grouped) {
            for (i = 0; i < hud.length; i++) {
                if (layer.children[i] !== hud[i]) { grouped = false; break; }
            }
        }
        if (grouped) return layer;
        var insertIndex = scene.children.length;
        if (layer.parent === scene) {
            insertIndex = scene.children.indexOf(layer);
        } else {
            for (i = 0; i < hud.length; i++) {
                if (hud[i].parent === scene) {
                    var idx = scene.children.indexOf(hud[i]);
                    if (idx >= 0 && idx < insertIndex) insertIndex = idx;
                }
            }
        }
        for (i = 0; i < hud.length; i++) layer.addChild(hud[i]);
        if (layer.parent !== scene) {
            if (typeof scene.addChildAt === 'function') {
                scene.addChildAt(layer,
                    Math.min(insertIndex, scene.children.length));
            } else {
                scene.addChild(layer);
            }
        }
        scene._subMenuGrayAppliedAmount = null;
        return layer;
    }

    // Cached per-root bounds: PIXI pushFilter mutates filterArea
    // (padding/clamp), so roots cannot share one Rectangle object;
    // each root reuses its own, reset only on resize. No per-frame
    // allocation.
    function ensureSubMenuGrayBounds(child) {
        if (!window.PIXI || !PIXI.Rectangle) return;
        var rect = child._subMenuGrayFilterArea;
        if (!rect) {
            rect = child._subMenuGrayFilterArea =
                new PIXI.Rectangle(0, 0, Graphics.width, Graphics.height);
        } else if (rect.x !== 0 || rect.y !== 0 ||
                rect.width !== Graphics.width ||
                rect.height !== Graphics.height) {
            rect.x = 0;
            rect.y = 0;
            rect.width = Graphics.width;
            rect.height = Graphics.height;
        }
        if (child.filterArea !== rect) child.filterArea = rect;
    }

    function updateBattleSubMenuGrayscale(scene) {
        if (!scene || !scene.children) return;
        var active = !!(scene._subMenuWindow && scene._subMenuWindow.isOpen &&
            scene._subMenuWindow.isOpen() && scene._subMenuWindow.visible);
        if (scene._subMenuGrayProgress == null) scene._subMenuGrayProgress = 0;
        if (active && scene._subMenuGrayProgress < 1) {
            scene._subMenuGrayProgress = Math.min(1, scene._subMenuGrayProgress + 1 / 12);
        } else if (!active && scene._subMenuGrayProgress > 0) {
            scene._subMenuGrayProgress = Math.max(0, scene._subMenuGrayProgress - 1 / 12);
        }
        var progress = scene._subMenuGrayProgress;
        // C3 settled pre-exit: progress pinned at the active
        // endpoint and that amount already applied at this size.
        // Canvas fallback with amount > 0 still walks (below),
        // preserving the rebuilt-descendant tone fix.
        var settledAmount = active && progress >= 1 ? 1 :
            (!active && progress <= 0 ? 0 : -1);
        var webgl = !!(window.PIXI && PIXI.ColorMatrixFilter &&
            Graphics.isWebGL && Graphics.isWebGL());
        if (settledAmount >= 0 &&
                scene._subMenuGrayAppliedAmount === settledAmount &&
                scene._subMenuGrayAppliedW === Graphics.width &&
                scene._subMenuGrayAppliedH === Graphics.height &&
                (webgl || settledAmount <= 0.001)) {
            scene._subMenuGrayAmount = settledAmount;
            return;
        }
        var amount = active ? DC.motion.easeOutCubic(progress)
            : DC.motion.easeInCubic(progress);
        scene._subMenuGrayAmount = amount;
        // S24 amount guard: settled amount + settled size = no work.
        // WebGL root filters cover rebuilt descendants automatically;
        // canvas tone fallback must keep walking while amount > 0 so
        // rebuilt sprites receive the tone.
        if (scene._subMenuGrayAppliedAmount === amount &&
                scene._subMenuGrayAppliedW === Graphics.width &&
                scene._subMenuGrayAppliedH === Graphics.height &&
                (webgl || amount <= 0.001)) {
            return;
        }
        scene._subMenuGrayAppliedAmount = amount;
        scene._subMenuGrayAppliedW = Graphics.width;
        scene._subMenuGrayAppliedH = Graphics.height;
        // MAJOR-23: desaturation attaches only while amount > 0; the
        // core detaches its filter at 0 (no identity filter pass).
        var targets = scene._subMenuGrayTargets || [];
        for (var i = 0; i < targets.length; i++) {
            var child = targets[i];
            if (!child || child === scene._subMenuWindow) continue;
            if (amount > 0.001) {
                if (!(webgl && child._subMenuGrayActive &&
                        child._subMenuGrayAppliedAmount === amount)) {
                    var filter = DC.state.setDesaturation(child, amount,
                        child._subMenuGrayFilter || null);
                    if (filter) child._subMenuGrayFilter = filter;
                    child._subMenuGrayActive = true;
                    child._subMenuGrayAppliedAmount = amount;
                }
                ensureSubMenuGrayBounds(child);
            } else if (child._subMenuGrayActive) {
                DC.state.clearDesaturation(child);
                child._subMenuGrayActive = false;
                child._subMenuGrayAppliedAmount = 0;
                child.filterArea = null;
            }
        }
    }

    function attachSubMenuToScene(scene) {
        if (!scene) return;
        if (!scene._subMenuWindow) {
            scene._subMenuWindow = new Sprite_BattleSubMenu();
        }
        if (!scene._subMenuWindow.parent) {
            scene.addChild(scene._subMenuWindow);
        }
        registerSubMenuGrayTarget(scene, scene._battleField);
        var hudLayer = groupSubMenuGrayHud(scene);
        if (hudLayer) {
            // Drop any individually registered HUD roots; the layer
            // is the single HUD filter root now.
            if (Array.isArray(scene._subMenuGrayTargets)) {
                scene._subMenuGrayTargets =
                    scene._subMenuGrayTargets.filter(function(t) {
                        return t === scene._battleField || t === hudLayer;
                    });
            }
            registerSubMenuGrayTarget(scene, hudLayer);
        }
    }

    var _BSM_Scene_Battle_create = Scene_Battle.prototype.create;
    Scene_Battle.prototype.create = function() {
        if (typeof _BSM_Scene_Battle_create === 'function') _BSM_Scene_Battle_create.call(this);
        attachSubMenuToScene(this);
    };

    var _BSM_Scene_Battle_createAllWindows = Scene_Battle.prototype.createAllWindows;
    Scene_Battle.prototype.createAllWindows = function() {
        if (typeof _BSM_Scene_Battle_createAllWindows === 'function') {
            _BSM_Scene_Battle_createAllWindows.call(this);
        }
        attachSubMenuToScene(this);
    };

    var _BSM_Scene_Battle_terminate = Scene_Battle.prototype.terminate;
    Scene_Battle.prototype.terminate = function() {
        if (this._subMenuWindow && typeof this._subMenuWindow.detachListeners === 'function') {
            this._subMenuWindow.detachListeners();
        }
        if (Array.isArray(this._subMenuGrayTargets)) {
            this._subMenuGrayTargets = [];
        }
        this._subMenuGrayAppliedAmount = null;
        if (typeof _BSM_Scene_Battle_terminate === 'function') {
            _BSM_Scene_Battle_terminate.call(this);
        }
    };

    var _BSM_Scene_Battle_update = Scene_Battle.prototype.update;
    Scene_Battle.prototype.update = function() {
        if (this._subMenuWindow && this._subMenuWindow.isOpen && this._subMenuWindow.isOpen()) {
            if (this._subMenuWindow._pendingRightClickCancel || isCancelTriggered()) {
                this._subMenuWindow._pendingRightClickCancel = false;
                clearCancelState();
                this._subMenuWindow._resetHoverTooltip();
                DC.audio.cancel();
                this._subMenuWindow._onCancel();
                updateBattleSubMenuGrayscale(this);
                return;
            }
        }
        if (typeof _BSM_Scene_Battle_update === 'function') _BSM_Scene_Battle_update.call(this);
        updateBattleSubMenuGrayscale(this);
    };

    Scene_Battle.prototype._openActionSubmenu = function(mode, actorOverride) {
        var actor = resolveSubmenuBattler(this, actorOverride);

        if (mode === 'item' && hasActorUsedItemThisTurn(actor)) {
            DC.audio.buzzer();
            return;
        }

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