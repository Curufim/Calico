/*:
 * @plugindesc v1.2.1 Custom battle damage, heal & status flying number popups, style rolls, and combo damage tracking.
 * @author
 *
 * @param Numbers Sheet Name
 * @desc Filename inside img/battleui/ (without .png). Sheet size: 288x32 (12 glyphs x 24x32). Order: 0123456789!+
 * @default numbers
 *
 * @param Total Duration Frames
 * @desc Total display duration (frames) for popups (~60 fps). Longer = more readable & weighty.
 * @default 120
 *
 * @param Glyph Spacing
 * @desc Extra horizontal spacing (px) between rendered character sprites (negative = tighter gap).
 * @default -6
 *
 * @param Popup Offset Y
 * @desc Vertical offset above party sprite top where numbers spawn. Enemy (troop) popups spawn closer to the sprite; see ENEMY_POPUP_OFFSET_Y in code.
 * @default 26
 *
 * @param Crit Exclamation
 * @desc Append '!!' to critical hit numbers (true/false).
 * @default true
 * @type boolean
 *
 * @param Pool Size
 * @desc Maximum number of active popup groups kept alive simultaneously.
 * @default 32
 *
 * @param Combo Reset Frames
 * @desc Frames of inactivity before combo damage resets.
 * @default 1000
 *
 * @help
 * BattleDamage.js (v1.2.1)
 * ======================
 * Sprite Sheet Format (img/battleui/numbers.png):
 *   Dimensions: 288 x 32 px
 *   12 cells of 24 x 32 px in exact order:
 *     0  1  2  3  4  5  6  7  8  9  !  +
 *
 * Punctuation Rules:
 *   - graze : no '!'
 *   - hit   : single '!'
 *   - crit  : double '!!' (when Crit Exclamation is true)
 *
 * Motion Arc:
 *   - Smooth, deliberate jump/glide in from bottom-left while fading in
 *   - Brief hold in place so weight & numbers read clearly
 *   - Slight upward float while fading out
 */
(function() {
    'use strict';

    function validateRequiredBattleHooks() {
        var errors = [];
        if (!window.BattleEngine ||
                typeof window.BattleEngine.rollDamageStyle !== 'function' ||
                typeof window.BattleEngine.getSkillElement !== 'function' ||
                typeof window.BattleEngine.getItemElement !== 'function' ||
                typeof window.BattleEngine.getBattlerAttackElement !== 'function') {
            errors.push('BattleEngine damage API is unavailable');
        }
        if (typeof Scene_Battle === 'undefined' ||
                !Scene_Battle.prototype ||
                typeof Scene_Battle.prototype.create !== 'function' ||
                typeof Scene_Battle.prototype.start !== 'function' ||
                typeof Scene_Battle.prototype.applyDamage !== 'function' ||
                typeof Scene_Battle.prototype.update !== 'function') {
            errors.push('BattleEngine Scene_Battle hooks are unavailable');
        }
        if (typeof Game_Action === 'undefined' ||
                !Game_Action.prototype ||
                typeof Game_Action.prototype.applyItemEffect !== 'function') {
            errors.push('Game_Action.applyItemEffect is unavailable');
        }
        if (errors.length > 0) {
            throw new Error(
                '[BattleDamage] Required battle hooks failed:\n- ' +
                errors.join('\n- ')
            );
        }
    }

    validateRequiredBattleHooks();

    var params = PluginManager.parameters('BattleDamage');
    var NUMBERS_SHEET_NAME    = String(params['Numbers Sheet Name'] || 'numbers');
    var TOTAL_DURATION_FRAMES = Math.max(36, Number(params['Total Duration Frames'] || 120));
    var GLYPH_SPACING         = Number(params['Glyph Spacing'] != null ? params['Glyph Spacing'] : -6);
    var POPUP_OFFSET_Y        = Number(params['Popup Offset Y'] != null ? params['Popup Offset Y'] : 26);
    // Troop popups spawn closer to the enemy sprite top than party
    // popups (OP order): popup center sits this many px above the
    // sprite top instead of POPUP_OFFSET_Y. Party spawn unchanged.
    var ENEMY_POPUP_OFFSET_Y  = 6;
    var CRIT_EXCLAMATION      = String(params['Crit Exclamation'] || 'true').toLowerCase() === 'true';
    var POOL_SIZE             = Math.max(8, Number(params['Pool Size'] || 32));
    var COMBO_RESET_FRAMES    = Math.max(10, Number(params['Combo Reset Frames'] || 165));

    // ================================================================
    // Customization — Sheet Layout, Weight Curves, Hold & Spread
    // ================================================================
    var GLYPH_ORDER          = '0123456789!+';
    var SHEET_DIR            = 'img/battleui/';
    var GLYPH_W              = 24;
    var GLYPH_H              = 32;

    // MP recovery presentation (OP order 2026-12-29): ally MP
    // gains rise like damage/heal numbers, drawn as mana stars.
    // 1 MP = one half star, 2 MP = one full star, and the exact
    // '+N' number appears only above 2 MP. Stars cap at the
    // seven-star / 14-MP HUD scale; larger gains keep the exact
    // number beside the capped row. The 12x12 authored cells
    // render at base size (12x12), never stretched (S23).
    var MP_STAR_SHEET_NAME   = 'mana_star';
    var MP_STAR_CELL         = 12;
    var MP_STAR_SCALE        = 1;
    var MP_STAR_RENDER       = MP_STAR_CELL * MP_STAR_SCALE;
    var MP_STAR_GAP          = 2;
    var MP_STAR_MAX          = 7;
    var MP_NUMBER_GAP        = 6;
    var MP_COALESCE_FRAMES   = 48;

    // Timing ratios along [0..1] duration (slow & fluid)
    var JUMP_IN_END_RATIO    = 0.28; // Jump from bottom-left + fade in
    var HOLD_START_RATIO     = 0.28; // Hold nearly still in place
    var HOLD_END_RATIO       = 0.46; // End of still hold
    var FADE_OUT_START_RATIO = 0.46; // Slight upward float + smooth fade out

    // Entry jump from bottom-left (positive Y is down in RPG Maker / PIXI)
    var ENTRY_FROM_X         = -22;
    var ENTRY_FROM_Y         = 16;
    var ENTRY_ARC_LIFT       = 5;
    var EXIT_FLOAT_UP        = 11;   // Slight straight-ish upward float at the end
    var EXIT_DRIFT_X         = 0.2;  // Minimal horizontal drift during float-out

    var STYLE_CONFIGS = {
        graze: {
            weightScale:   0.78,
            jumpScale:     0.82,
            holdBobAmp:    0.0,
            holdBobFreq:   0.04,
            shakeAmpX:     0.0,
            shakeAmpY:     0.0,
            shakeFreqX:    0.0,
            shakeFreqY:    0.0,
            tintHex:       null
        },
        hit: {
            weightScale:   1.00,
            jumpScale:     1.00,
            holdBobAmp:    0.35,
            holdBobFreq:   0.05,
            shakeAmpX:     0.8,
            shakeAmpY:     0.6,
            shakeFreqX:    0.9,
            shakeFreqY:    1.1,
            tintHex:       null
        },
        crit: {
            weightScale:   1.26,
            jumpScale:     1.18,
            holdBobAmp:    0.55,
            holdBobFreq:   0.065,
            shakeAmpX:     1.8,
            shakeAmpY:     1.3,
            shakeFreqX:    1.15,
            shakeFreqY:    1.45,
            tintHex:       null
        },
        heal: {
            weightScale:   0.95,
            jumpScale:     0.92,
            holdBobAmp:    0.35,
            holdBobFreq:   0.045,
            shakeAmpX:     0.0,
            shakeAmpY:     0.0,
            shakeFreqX:    0.0,
            shakeFreqY:    0.0,
            tintHex:       '#60ec90'
        },
        mp: {
            weightScale:   0.92,
            jumpScale:     0.90,
            holdBobAmp:    0.30,
            holdBobFreq:   0.045,
            shakeAmpX:     0.0,
            shakeAmpY:     0.0,
            shakeFreqX:    0.0,
            shakeFreqY:    0.0,
            tintHex:       '#5cb3f8'
        },
        revive: {
            weightScale:   1.10,
            jumpScale:     1.05,
            holdBobAmp:    0.45,
            holdBobFreq:   0.055,
            shakeAmpX:     0.0,
            shakeAmpY:     0.0,
            shakeFreqX:    0.0,
            shakeFreqY:    0.0,
            tintHex:       '#f7b848'
        }
    };

    var ELEMENT_TINTS = {
        fire:     0xef7d57,
        water:    0x3b5dc9,
        earth:    0x38b764,
        air:      0x94b0c2,
        physical: 0x566c86,
        arcane:   0x5d275d
    };

    var ELEMENT_ID_NAMES = {
        1: 'physical',
        2: 'fire',
        3: 'water',
        4: 'air',
        5: 'water',
        6: 'earth',
        7: 'air',
        8: 'arcane',
        9: 'arcane'
    };

    function resolveElementTint(elementName) {
        var key = String(elementName || '').toLowerCase().trim();
        if (key === 'physical' || key === 'air') return null;
        return ELEMENT_TINTS[key] != null ? ELEMENT_TINTS[key] : null;
    }

    function getActionElementTint(action, attacker, hitElement) {
        if (!window.BattleEngine) return null;
        if (hitElement) {
            var hn = String(hitElement).toLowerCase();
            if (hn !== 'physical') return resolveElementTint(hn);
            var hObj = null;
            if (action && action.type === 'skill' && action.skillId &&
                    typeof $dataSkills !== 'undefined') {
                hObj = $dataSkills[action.skillId];
            } else if (action && action.type === 'item' && action.itemId &&
                    typeof $dataItems !== 'undefined') {
                hObj = $dataItems[action.itemId];
            } else if (action && action.type === 'attack' && attacker &&
                    attacker.attackSkillId &&
                    typeof $dataSkills !== 'undefined') {
                hObj = $dataSkills[attacker.attackSkillId()];
            }
            var elems = hObj && BattleEngine.getObjectElements
                ? BattleEngine.getObjectElements(hObj) : [];
            return elems.length > 1 ? ELEMENT_TINTS.physical : null;
        }
        var elementName = null;
        if (action && action.type === 'skill' && action.skillId &&
                typeof $dataSkills !== 'undefined' && $dataSkills[action.skillId]) {
            var skill = $dataSkills[action.skillId];
            elementName = BattleEngine.getSkillElement(skill);
            if (elementName === 'physical' && skill.damage &&
                    ELEMENT_ID_NAMES[skill.damage.elementId]) {
                elementName = ELEMENT_ID_NAMES[skill.damage.elementId];
            }
        } else if (action && action.type === 'item' && action.itemId &&
                typeof $dataItems !== 'undefined' && $dataItems[action.itemId]) {
            var item = $dataItems[action.itemId];
            elementName = BattleEngine.getItemElement(item);
            if (elementName === 'physical' && item.damage &&
                    ELEMENT_ID_NAMES[item.damage.elementId]) {
                elementName = ELEMENT_ID_NAMES[item.damage.elementId];
            }
        } else {
            elementName = BattleEngine.getBattlerAttackElement(attacker);
        }
        return resolveElementTint(elementName);
    }

    // Spread pool & multi-hit origins more noticeably (with slight overlap allowed)
    var AOE_WINDOW_FRAMES       = 10;
    var AOE_DELAY_STEP          = 7;
    var AOE_OFFSET_X_STEP       = 34;
    var AOE_OFFSET_Y_STEP       = -18;

    var MULTIHIT_OFFSET_X_STEP  = 26;
    var MULTIHIT_OFFSET_Y_STEP  = -14;
    var MULTIHIT_JITTER_X       = 10;
    var MULTIHIT_JITTER_Y       = 8;
    var MULTIHIT_EXIT_X_STEP    = 3.5;
    var MULTIHIT_EXIT_UP_STEP   = 1.5;

    // ================================================================
    // Combo Damage Tracker
    // ================================================================
    var _comboState = {
        totalDamage: 0,
        lastDamage: 0,
        hits: 0,
        timer: 0,
        active: false,
        targetKey: null,
        lastFrame: -1
    };

    function getTargetKey(target) {
        if (!target) return null;
        if (target.isActor && target.isActor()) {
            return 'A_' + target._actorId;
        }
        return 'E_' + (target.index ? target.index() : 0);
    }

    function resetCombo() {
        _comboState.totalDamage = 0;
        _comboState.lastDamage = 0;
        _comboState.hits = 0;
        _comboState.timer = 0;
        _comboState.active = false;
        _comboState.targetKey = null;
        _comboState.lastFrame = -1;
    }

    function addComboDamage(target, amount) {
        var dmg = Math.max(0, Math.floor(Number(amount) || 0));
        if (dmg <= 0) return;

        var key = getTargetKey(target);
        // m7: combo is a timed damage chain, not per-target. Target
        // change does not reset it; only timer expiry / battle start.

        _comboState.totalDamage += dmg;
        _comboState.lastDamage = dmg;
        _comboState.hits += 1;
        _comboState.timer = COMBO_RESET_FRAMES;
        _comboState.active = true;
        _comboState.targetKey = key;
        _comboState.lastFrame = Graphics.frameCount || 0;
    }

    function onBattlerKO(target) {
        // m7: KO does not reset the combo chain (see addComboDamage).
        // Kept as a no-op API for BattleEngine's KO hook.
        if (!target) return;
    }

    function updateComboTimer() {
        if (!_comboState.active) return;
        var frame = Graphics.frameCount || 0;
        var lastFrame = _comboState.lastFrame;
        if (lastFrame < 0) {
            _comboState.lastFrame = frame;
            return;
        }
        var elapsed = Math.max(0, frame - lastFrame);
        _comboState.lastFrame = frame;
        _comboState.timer = Math.max(0, _comboState.timer - elapsed);
        if (_comboState.timer <= 0) resetCombo();
    }

    // ================================================================
    // Numbers Sheet Loader & Procedural Fallback
    // ================================================================
    var _numbersBitmap = null;
    var _fallbackNumbersBitmap = null;

    function buildFallbackNumbersBitmap() {
        if (_fallbackNumbersBitmap) return _fallbackNumbersBitmap;
        var totalW = GLYPH_ORDER.length * GLYPH_W;
        var bmp = new Bitmap(totalW, GLYPH_H);
        var ctx = bmp._context;

        ctx.save();
        ctx.font = 'bold 24px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        for (var i = 0; i < GLYPH_ORDER.length; i++) {
            var ch = GLYPH_ORDER.charAt(i);
            var cx = i * GLYPH_W + GLYPH_W * 0.5;
            var cy = GLYPH_H * 0.5 + 1;

            ctx.lineWidth = 4;
            ctx.strokeStyle = 'rgba(38,43,68,0.9)';
            ctx.strokeText(ch, cx, cy);

            ctx.fillStyle = '#f4f4f4';
            ctx.fillText(ch, cx, cy);
        }
        ctx.restore();
        bmp._setDirty();
        if (bmp.smooth != null) bmp.smooth = false;
        _fallbackNumbersBitmap = bmp;
        return bmp;
    }

    function getNumbersBitmap() {
        if (!_numbersBitmap) {
            // Nearest, never smooth: glyphs are sliced from a sheet,
            // and linear filtering samples across the 24px cell
            // boundary during fractional movement, bleeding a line
            // of the neighbouring glyph into the digit edge.
            _numbersBitmap = ImageManager.loadBitmap(SHEET_DIR, NUMBERS_SHEET_NAME, 0, false);
        }
        if (_numbersBitmap && _numbersBitmap.isReady() && _numbersBitmap.width >= GLYPH_W) {
            return _numbersBitmap;
        }
        return buildFallbackNumbersBitmap();
    }

    var _mpStarBitmap = null;
    var _fallbackMpStarBitmap = null;
    var _mpGlowBitmap = null;

    function buildFallbackMpStarBitmap() {
        if (_fallbackMpStarBitmap) return _fallbackMpStarBitmap;
        var bmp = new Bitmap(MP_STAR_CELL * 3, MP_STAR_CELL);
        var ctx = bmp._context;
        // Empty / half / full frames, matching mana_star.png order.
        for (var frame = 0; frame < 3; frame++) {
            var cx = frame * MP_STAR_CELL + MP_STAR_CELL * 0.5;
            var cy = MP_STAR_CELL * 0.5;
            ctx.save();
            ctx.beginPath();
            for (var i = 0; i < 10; i++) {
                var radius = (i % 2 === 0) ? 5 : 2.2;
                var angle = -Math.PI * 0.5 + i * Math.PI / 5;
                var px = cx + Math.cos(angle) * radius;
                var py = cy + Math.sin(angle) * radius;
                if (i === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
            }
            ctx.closePath();
            ctx.fillStyle = frame === 0 ? '#29366f' : '#41a6f6';
            ctx.fill();
            if (frame === 1) {
                ctx.beginPath();
                ctx.rect(cx, 0, MP_STAR_CELL * 0.5, MP_STAR_CELL);
                ctx.clip();
                ctx.fillStyle = '#29366f';
                ctx.fillRect(cx, 0, MP_STAR_CELL * 0.5, MP_STAR_CELL);
            }
            ctx.restore();
        }
        bmp._setDirty();
        if (bmp.smooth != null) bmp.smooth = false;
        _fallbackMpStarBitmap = bmp;
        return bmp;
    }

    function getMpStarBitmap() {
        if (!_mpStarBitmap) {
            // Nearest: half/full cells share a sheet boundary and
            // must not bleed into each other while rising.
            _mpStarBitmap = ImageManager.loadBitmap(
                SHEET_DIR, MP_STAR_SHEET_NAME, 0, false);
        }
        if (_mpStarBitmap && _mpStarBitmap.isReady() &&
                _mpStarBitmap.width >= MP_STAR_CELL * 3 &&
                _mpStarBitmap.height >= MP_STAR_CELL) {
            return _mpStarBitmap;
        }
        return buildFallbackMpStarBitmap();
    }

    function getMpGlowBitmap() {
        if (_mpGlowBitmap) return _mpGlowBitmap;
        var bmp = new Bitmap(48, 48);
        var ctx = bmp._context;
        var grad = ctx.createRadialGradient(24, 24, 1, 24, 24, 24);
        grad.addColorStop(0, 'rgba(115,239,247,0.80)');
        grad.addColorStop(0.45, 'rgba(65,166,246,0.34)');
        grad.addColorStop(1, 'rgba(59,93,201,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 48, 48);
        bmp._setDirty();
        _mpGlowBitmap = bmp;
        return bmp;
    }

    // C1: glyph frame is scalar (index * GLYPH_W, 0, GLYPH_W,
    // GLYPH_H); no rect object per glyph per spawn.
    function glyphIndexOf(char) {
        return GLYPH_ORDER.indexOf(char);
    }

    function hexToNumberTint(hex) {
        if (!hex || typeof hex !== 'string') return 0xf4f4f4;
        var clean = hex.replace('#', '');
        if (clean.length !== 6) return 0xf4f4f4;
        return parseInt(clean, 16);
    }
    // Style tints parsed once at load, not per popup spawn.
    for (var styleKey in STYLE_CONFIGS) {
        if (STYLE_CONFIGS.hasOwnProperty(styleKey)) {
            STYLE_CONFIGS[styleKey].tintValue =
                STYLE_CONFIGS[styleKey].tintHex ?
                    hexToNumberTint(STYLE_CONFIGS[styleKey].tintHex) :
                    null;
        }
    }
    var ZERO_TONE = [0, 0, 0, 0];
    function clearSpriteTone(spr) {
        if (!spr.setColorTone) return;
        var tone = spr._colorTone;
        if (tone && tone[0] === 0 && tone[1] === 0 &&
                tone[2] === 0 && tone[3] === 0) return;
        spr.setColorTone(ZERO_TONE);
    }
    // C1 scratch results: anchor/cascade/spread are read
    // immediately by the spawn callers, never retained.
    var _anchorScratch = { x: 0, y: 0 };
    var _cascadeScratch = { delay: 0, dx: 0, dy: 0 };
    var _spreadScratch = { offsetX: 0, offsetY: 0, exitX: 0, exitUp: 0 };
    var _validCharsScratch = [];

    // ================================================================
    // Smooth Easing & Weight Helpers
    // ================================================================
    function clamp01(v) {
        return v < 0 ? 0 : (v > 1 ? 1 : v);
    }

    function smoothStep(t) {
        var c = clamp01(t);
        return c * c * (3 - 2 * c);
    }

    function easeOutQuart(t) {
        var inv = 1 - clamp01(t);
        return 1 - inv * inv * inv * inv;
    }

    function easeInOutSine(t) {
        return 0.5 - 0.5 * Math.cos(Math.PI * clamp01(t));
    }

    function easeInCubic(t) {
        var c = clamp01(t);
        return c * c * c;
    }


    function computeMultiHitSpread(hitIndex, totalHits) {
        var total = Math.max(1, Number(totalHits) || 1);
        var idx = Math.max(0, Number(hitIndex) || 0);
        if (total <= 1) {
            _spreadScratch.offsetX = 0;
            _spreadScratch.offsetY = 0;
            _spreadScratch.exitX = 0;
            _spreadScratch.exitUp = 0;
            return _spreadScratch;
        }

        // Fan across left/right and stagger vertically so sequential hits stay distinct
        var centered = idx - (total - 1) * 0.5;
        var altSign = (idx % 2 === 0) ? -1 : 1;
        var tier = Math.floor(idx / 2) + 1;
        var jitterX = (Math.random() - 0.5) * MULTIHIT_JITTER_X;
        var jitterY = (Math.random() - 0.5) * MULTIHIT_JITTER_Y;

        _spreadScratch.offsetX =
            centered * MULTIHIT_OFFSET_X_STEP + altSign * 8 + jitterX;
        _spreadScratch.offsetY =
            idx * MULTIHIT_OFFSET_Y_STEP - tier * 4 + jitterY;
        _spreadScratch.exitX =
            altSign * Math.min(14, tier * MULTIHIT_EXIT_X_STEP);
        _spreadScratch.exitUp =
            Math.min(8, idx * MULTIHIT_EXIT_UP_STEP);
        return _spreadScratch;
    }

    // ================================================================
    // Sprite_DamagePopup — Group of 24x32 Character Sprites
    // ================================================================
    function Sprite_DamagePopup() {
        this.initialize.apply(this, arguments);
    }
    Sprite_DamagePopup.prototype = Object.create(Sprite.prototype);
    Sprite_DamagePopup.prototype.constructor = Sprite_DamagePopup;

    Sprite_DamagePopup.prototype.initialize = function() {
        Sprite.prototype.initialize.call(this);
        this.anchor.x = 0.5;
        this.anchor.y = 0.5;
        this.visible = false;
        this.opacity = 0;

        // Glow sprites are created lazily on first MP-recovery
        // use of a pooled popup (S24: no 224 idle display nodes
        // in battles that never show an MP gain).
        this._glowSprites = [];
        this._glyphSprites = [];
        this._glyphParticles = [];
        this._active = false;
        this._delay = 0;
        this._frame = 0;
        this._duration = TOTAL_DURATION_FRAMES;
        this._style = 'hit';
        this._cfg = STYLE_CONFIGS.hit;
        this._baseX = 0;
        this._baseY = 0;
        this._totalWidth = 0;
        this._hitExitX = 0;
        this._hitExitUp = 0;
        this._mpRecoverAmount = 0;
        this._mpRecoverTargetKey = null;
        this._mpRecoverLastGainFrame = -Infinity;
    };

    Sprite_DamagePopup.prototype.isActive = function() {
        return this._active;
    };

    Sprite_DamagePopup.prototype._ensureGlyphSpriteCount = function(needed) {
        while (this._glyphSprites.length < needed) {
            var gs = new Sprite();
            gs.anchor.x = 0;
            gs.anchor.y = 0.5;
            this._glyphSprites.push(gs);
            this.addChild(gs);
        }
        for (var i = 0; i < this._glyphSprites.length; i++) {
            this._glyphSprites[i].visible = i < needed;
        }
    };

    Sprite_DamagePopup.prototype._ensureGlowSpriteCount = function(needed) {
        while (this._glowSprites.length < needed) {
            var glow = new Sprite();
            glow.anchor.x = 0.5;
            glow.anchor.y = 0.5;
            glow.visible = false;
            glow.blendMode = (window.PIXI && PIXI.BLEND_MODES)
                ? PIXI.BLEND_MODES.ADD : 1;
            this._glowSprites.push(glow);
            // Behind the star/glyph sprites.
            this.addChildAt(glow, 0);
        }
    };

    Sprite_DamagePopup.prototype._buildTextString = function(amount, style, isHeal) {
        var absVal = Math.max(0, Math.floor(Math.abs(Number(amount) || 0)));
        var str = String(absVal);
        if (isHeal || style === 'mp') {
            str = '+' + str;
        } else if (style === 'crit') {
            if (CRIT_EXCLAMATION) str = str + '!!';
        } else if (style === 'graze') {
            // Grazes are the only numbers without exclamation mark
        } else {
            // Normal hits ('hit' / 'revive' non-heal / etc.) have 1 '!'
            str = str + '!';
        }
        return str;
    };

    Sprite_DamagePopup.prototype.setup = function(x, y, amount, style, isHeal,
            delayFrames, extraOffsetX, extraOffsetY, spreadBias,
            hitIndex, totalHits, elementTint) {
        var normalizedStyle;
        if (style === 'mp' && STYLE_CONFIGS['mp']) {
            normalizedStyle = 'mp';
        } else if (style === 'revive' && STYLE_CONFIGS['revive']) {
            normalizedStyle = 'revive';
        } else if (isHeal || style === 'heal') {
            normalizedStyle = 'heal';
        } else {
            normalizedStyle = STYLE_CONFIGS[style] ? style : 'hit';
        }
        var cfg = STYLE_CONFIGS[normalizedStyle];
        this._mpRecoverAmount = 0;
        this._mpRecoverTargetKey = null;
        this._mpRecoverLastGainFrame = -Infinity;
        for (var glowIdx = 0; glowIdx < this._glowSprites.length;
                glowIdx++) {
            this._glowSprites[glowIdx].visible = false;
            this._glowSprites[glowIdx].opacity = 0;
        }
        var text = this._buildTextString(amount, normalizedStyle,
            !!isHeal || normalizedStyle === 'heal' ||
            normalizedStyle === 'revive');
        var sheetBmp = getNumbersBitmap();
        var spread = spreadBias || { offsetX: 0, offsetY: 0, exitX: 0, exitUp: 0 };

        var validChars = _validCharsScratch;
        validChars.length = 0;
        for (var i = 0; i < text.length; i++) {
            var ch = text.charAt(i);
            if (glyphIndexOf(ch) >= 0) {
                validChars.push(ch);
            }
        }
        if (validChars.length === 0) {
            validChars.push('0');
        }

        this._ensureGlyphSpriteCount(validChars.length);
        for (var unused = validChars.length;
                unused < this._glyphParticles.length; unused++) {
            var unusedParticle = this._glyphParticles[unused];
            if (unusedParticle) {
                unusedParticle.active = false;
                unusedParticle.sprite.visible = false;
            }
        }

        var stepX = GLYPH_W + GLYPH_SPACING;
        var totalW = GLYPH_W + Math.max(0, validChars.length - 1) * stepX;
        var startX = -totalW * 0.5;
        // OP order: healing numbers are always green and never
        // follow the element color code, whatever element tag
        // or tint the caller resolved. MP numbers stay blue
        // and revive numbers stay gold (distinct semantics);
        // only plain damage styles take the element tint.
        var tintVal;
        if (normalizedStyle === 'heal') {
            tintVal = STYLE_CONFIGS.heal.tintValue;
        } else if (cfg.tintValue != null) {
            tintVal = cfg.tintValue;
        } else {
            tintVal = elementTint != null ? elementTint : 0xFFFFFF;
        }
        var hIdx = Math.max(0, Number(hitIndex) || 0);
        var hTotal = Math.max(1, Number(totalHits) || 1);
        var compression = hTotal > 1
            ? Math.max(0.55, 1 - (hTotal - 1) * 0.08)
            : 1;
        var baseDelay = Math.max(0, Math.floor(delayFrames || 0));

        for (var j = 0; j < validChars.length; j++) {
            var gSpr = this._glyphSprites[j];
            var glyphX = glyphIndexOf(validChars[j]) * GLYPH_W;
            if (gSpr.anchor.x !== 0) gSpr.anchor.x = 0;
            if (gSpr.anchor.y !== 0.5) gSpr.anchor.y = 0.5;
            if (gSpr.bitmap !== sheetBmp) gSpr.bitmap = sheetBmp;
            var curFrame = gSpr._frame;
            if (!curFrame || curFrame.x !== glyphX ||
                    curFrame.y !== 0 || curFrame.width !== GLYPH_W ||
                    curFrame.height !== GLYPH_H) {
                gSpr.setFrame(glyphX, 0, GLYPH_W, GLYPH_H);
            }
            gSpr.x = startX + j * stepX;
            gSpr.y = 0;
            gSpr.opacity = 255;
            gSpr.visible = false;
            gSpr.rotation = 0;
            gSpr.blendMode = (window.PIXI && PIXI.BLEND_MODES)
                ? PIXI.BLEND_MODES.NORMAL : 0;
            gSpr.scale.x = 1;
            gSpr.scale.y = 1;

            clearSpriteTone(gSpr);
            if (gSpr.tint != null && gSpr.tint !== tintVal) {
                gSpr.tint = tintVal;
            }
            // C1/C6: pooled popup reuses its glyph particle
            // state objects; fields are overwritten in place.
            var particle = this._glyphParticles[j];
            if (!particle) {
                particle = this._glyphParticles[j] = {};
            }
            particle.sprite = gSpr;
            particle.glowSprite = null;
            particle.startX = startX + j * stepX;
            particle.startY = 0;
            particle.delay = baseDelay + Math.round(j * 0.8 +
                Math.random() * 2);
            particle.frame = 0;
            particle.active = true;
            particle.arcAmp = (0.76 + Math.random() * 0.10) *
                compression;
            particle.gravity = 0;
            particle.fadeOffset = Math.random() * 0.045;
            particle.driftX = (Math.random() - 0.5) *
                (normalizedStyle === 'crit' ? 1.6 : 0.8);
            particle.hitIndex = hIdx;
            particle.totalHits = hTotal;
        }

        this._style = normalizedStyle;
        this._cfg = cfg;
        this._baseX = x + (extraOffsetX || 0) + (spread.offsetX || 0);
        this._baseY = y + (extraOffsetY || 0) + (spread.offsetY || 0);
        this._hitExitX = spread.exitX || 0;
        this._hitExitUp = spread.exitUp || 0;
        this._totalWidth = totalW;
        this._delay = baseDelay;
        this._frame = 0;
        this._duration = TOTAL_DURATION_FRAMES;
        this._active = true;

        this.x = this._baseX;
        this.y = this._baseY;
        this.scale.x = 1;
        this.scale.y = 1;
        this.opacity = 255;
        this.visible = true;
    };

    Sprite_DamagePopup.prototype.setupMpRecover = function(x, y, amount,
            delayFrames, extraOffsetX, extraOffsetY, spreadBias,
            hitIndex, totalHits, targetKey) {
        var gain = Math.max(0, Math.floor(Number(amount) || 0));
        if (gain <= 0) return false;
        var cfg = STYLE_CONFIGS.mp;
        var spread = spreadBias ||
            { offsetX: 0, offsetY: 0, exitX: 0, exitUp: 0 };
        var starUnits = Math.min(gain, MP_STAR_MAX * 2);
        var starCount = Math.ceil(starUnits / 2);
        var numberText = gain > 2 ? '+' + gain : '';
        var starRowW = starCount * MP_STAR_RENDER +
            Math.max(0, starCount - 1) * MP_STAR_GAP;
        var glyphStep = GLYPH_W + GLYPH_SPACING;
        var numberW = numberText.length > 0
            ? GLYPH_W + (numberText.length - 1) * glyphStep : 0;
        var totalW = starRowW +
            (numberW > 0 ? MP_NUMBER_GAP + numberW : 0);
        var cursorX = -totalW * 0.5;
        var elementCount = starCount + numberText.length;
        var starBmp = getMpStarBitmap();
        var glowBmp = getMpGlowBitmap();
        var sheetBmp = numberText.length > 0 ? getNumbersBitmap() : null;
        var baseDelay = Math.max(0, Math.floor(delayFrames || 0));
        var hIdx = Math.max(0, Number(hitIndex) || 0);
        var hTotal = Math.max(1, Number(totalHits) || 1);
        var compression = hTotal > 1
            ? Math.max(0.55, 1 - (hTotal - 1) * 0.08) : 1;

        this._ensureGlyphSpriteCount(elementCount);
        this._ensureGlowSpriteCount(starCount);
        for (var unused = elementCount;
                unused < this._glyphParticles.length; unused++) {
            var unusedParticle = this._glyphParticles[unused];
            if (unusedParticle) {
                unusedParticle.active = false;
                unusedParticle.sprite.visible = false;
                if (unusedParticle.glowSprite) {
                    unusedParticle.glowSprite.visible = false;
                }
            }
        }
        for (var glowIdx = 0; glowIdx < this._glowSprites.length;
                glowIdx++) {
            this._glowSprites[glowIdx].visible = false;
            this._glowSprites[glowIdx].opacity = 0;
        }

        for (var i = 0; i < elementCount; i++) {
            var spr = this._glyphSprites[i];
            var glowSprite = null;
            var centerX;
            if (spr.anchor.x !== 0.5) spr.anchor.x = 0.5;
            if (spr.anchor.y !== 0.5) spr.anchor.y = 0.5;
            spr.rotation = 0;
            spr.opacity = 255;
            spr.visible = false;
            spr.blendMode = (window.PIXI && PIXI.BLEND_MODES)
                ? PIXI.BLEND_MODES.NORMAL : 0;
            clearSpriteTone(spr);

            if (i < starCount) {
                var unitsHere = Math.min(2, starUnits - i * 2);
                var frame = unitsHere >= 2 ? 2 : 1;
                centerX = cursorX + MP_STAR_RENDER * 0.5;
                cursorX += MP_STAR_RENDER + MP_STAR_GAP;
                if (spr.bitmap !== starBmp) spr.bitmap = starBmp;
                var starFrame = spr._frame;
                if (!starFrame ||
                        starFrame.x !== frame * MP_STAR_CELL ||
                        starFrame.y !== 0 ||
                        starFrame.width !== MP_STAR_CELL ||
                        starFrame.height !== MP_STAR_CELL) {
                    spr.setFrame(frame * MP_STAR_CELL, 0,
                        MP_STAR_CELL, MP_STAR_CELL);
                }
                spr.scale.x = MP_STAR_SCALE;
                spr.scale.y = MP_STAR_SCALE;
                if (spr.tint != null && spr.tint !== 0xFFFFFF) {
                    spr.tint = 0xFFFFFF;
                }
                glowSprite = this._glowSprites[i];
                if (glowSprite.bitmap !== glowBmp) {
                    glowSprite.bitmap = glowBmp;
                }
                var glowFrame = glowSprite._frame;
                if (!glowFrame || glowFrame.x !== 0 ||
                        glowFrame.y !== 0 || glowFrame.width !== 48 ||
                        glowFrame.height !== 48) {
                    glowSprite.setFrame(0, 0, 48, 48);
                }
                glowSprite.scale.x = 1;
                glowSprite.scale.y = 1;
                glowSprite.opacity = 0;
                glowSprite.visible = false;
                if (glowSprite.tint != null &&
                        glowSprite.tint !== 0xFFFFFF) {
                    glowSprite.tint = 0xFFFFFF;
                }
            } else {
                var glyphIndex = i - starCount;
                if (glyphIndex === 0) {
                    cursorX = -totalW * 0.5 + starRowW +
                        MP_NUMBER_GAP + GLYPH_W * 0.5;
                }
                centerX = cursorX + glyphIndex * glyphStep;
                var mpGlyphX = glyphIndexOf(
                    numberText.charAt(glyphIndex)) * GLYPH_W;
                if (spr.bitmap !== sheetBmp) spr.bitmap = sheetBmp;
                var mpFrame = spr._frame;
                if (!mpFrame || mpFrame.x !== mpGlyphX ||
                        mpFrame.y !== 0 ||
                        mpFrame.width !== GLYPH_W ||
                        mpFrame.height !== GLYPH_H) {
                    spr.setFrame(mpGlyphX, 0, GLYPH_W, GLYPH_H);
                }
                spr.scale.x = 1;
                spr.scale.y = 1;
                if (spr.tint != null && spr.tint !== 0x41a6f6) {
                    spr.tint = 0x41a6f6;
                }
            }

            spr.x = centerX;
            spr.y = 0;
            var mpParticle = this._glyphParticles[i];
            if (!mpParticle) {
                mpParticle = this._glyphParticles[i] = {};
            }
            mpParticle.sprite = spr;
            mpParticle.glowSprite = glowSprite;
            mpParticle.startX = centerX;
            mpParticle.startY = 0;
            mpParticle.delay = baseDelay + i * 2;
            mpParticle.frame = 0;
            mpParticle.active = true;
            mpParticle.arcAmp = (0.76 + Math.random() * 0.10) *
                compression;
            mpParticle.gravity = 0;
            mpParticle.fadeOffset = Math.random() * 0.045;
            mpParticle.driftX = (Math.random() - 0.5) * 0.8;
            mpParticle.hitIndex = hIdx;
            mpParticle.totalHits = hTotal;
        }

        this._style = 'mp';
        this._cfg = cfg;
        this._baseX = x + (extraOffsetX || 0) + (spread.offsetX || 0);
        this._baseY = y + (extraOffsetY || 0) + (spread.offsetY || 0);
        this._hitExitX = spread.exitX || 0;
        this._hitExitUp = spread.exitUp || 0;
        this._totalWidth = totalW;
        this._delay = baseDelay;
        this._frame = 0;
        this._duration = TOTAL_DURATION_FRAMES;
        this._active = true;
        this._mpRecoverAmount = gain;
        this._mpRecoverTargetKey = targetKey || null;
        this._mpRecoverLastGainFrame = Graphics.frameCount || 0;
        this.x = this._baseX;
        this.y = this._baseY;
        this.scale.x = 1;
        this.scale.y = 1;
        this.opacity = 255;
        this.visible = true;
        return true;
    };

    Sprite_DamagePopup.prototype.update = function() {
        Sprite.prototype.update.call(this);
        if (!this._active) return;

        this._frame++;
        var cfg = this._cfg;
        var anyActive = false;

        for (var i = 0; i < this._glyphParticles.length; i++) {
            var particle = this._glyphParticles[i];
            if (!particle || !particle.active) continue;
            if (particle.delay > 0) {
                particle.delay--;
                particle.sprite.visible = false;
                if (particle.glowSprite) {
                    particle.glowSprite.visible = false;
                }
                anyActive = true;
                continue;
            }

            particle.frame++;
            var progress = clamp01(particle.frame / this._duration);
            if (particle.frame >= this._duration) {
                particle.active = false;
                particle.sprite.visible = false;
                particle.sprite.opacity = 0;
                if (particle.glowSprite) {
                    particle.glowSprite.visible = false;
                    particle.glowSprite.opacity = 0;
                }
                continue;
            }
            anyActive = true;

            var jumpT = easeOutQuart(
                Math.min(1, progress / JUMP_IN_END_RATIO));
            var jumpArch = Math.sin(jumpT * Math.PI) *
                ENTRY_ARC_LIFT * cfg.jumpScale * particle.arcAmp;
            var posX = particle.startX +
                ENTRY_FROM_X * cfg.jumpScale * (1 - jumpT) +
                jumpArch * 0.35 + particle.driftX * jumpT;
            var posY = particle.startY +
                ENTRY_FROM_Y * cfg.jumpScale * (1 - jumpT) -
                jumpArch;

            if (progress > HOLD_START_RATIO) {
                var holdSpan = Math.max(0.01,
                    HOLD_END_RATIO - HOLD_START_RATIO);
                var holdFrac = clamp01(
                    (progress - HOLD_START_RATIO) / holdSpan);
                if (progress <= HOLD_END_RATIO && cfg.holdBobAmp > 0) {
                    posY += Math.sin(holdFrac * Math.PI) *
                        cfg.holdBobAmp;
                }
            }

            if (progress > HOLD_END_RATIO) {
                var floatSpan = Math.max(0.01,
                    1 - HOLD_END_RATIO);
                var floatT = easeInOutSine(
                    (progress - HOLD_END_RATIO) / floatSpan);
                var upDist = (EXIT_FLOAT_UP + this._hitExitUp) *
                    cfg.weightScale;
                posY -= upDist * floatT;
                posX += (EXIT_DRIFT_X + this._hitExitX) * floatT;
            }

            var shakeX = 0;
            var shakeY = 0;
            if (cfg.shakeAmpX > 0 || cfg.shakeAmpY > 0) {
                var impactCenter = JUMP_IN_END_RATIO;
                var distFromImpact = Math.abs(progress - impactCenter);
                var windowHalf = this._style === 'crit' ? 0.22 : 0.14;
                if (distFromImpact < windowHalf) {
                    var env = Math.cos(
                        (distFromImpact / windowHalf) * Math.PI * 0.5);
                    shakeX = Math.sin(particle.frame * cfg.shakeFreqX) *
                        cfg.shakeAmpX * env *
                        (this._style === 'crit' ? 1.25 : 1);
                    shakeY = Math.cos(particle.frame * cfg.shakeFreqY) *
                        cfg.shakeAmpY * env *
                        (this._style === 'crit' ? 1.25 : 1);
                }
            }

            particle.sprite.x = posX + shakeX;
            particle.sprite.y = posY + shakeY;
            if (particle.sprite.rotation !== 0) {
                particle.sprite.rotation = 0;
            }

            var alpha = 255;
            if (progress < JUMP_IN_END_RATIO) {
                var inT = smoothStep(progress /
                    Math.max(0.01, JUMP_IN_END_RATIO * 0.85));
                alpha = Math.round(255 * inT);
            } else if (progress > FADE_OUT_START_RATIO +
                    particle.fadeOffset) {
                var outT = clamp01(
                    (progress - FADE_OUT_START_RATIO -
                        particle.fadeOffset) /
                    Math.max(0.01, 1 - FADE_OUT_START_RATIO -
                        particle.fadeOffset));
                alpha = Math.round(255 * (1 - easeInCubic(outT)));
            }
            var nextOpacity = Math.max(0, Math.min(255, alpha));
            if (particle.sprite.opacity !== nextOpacity) {
                particle.sprite.opacity = nextOpacity;
            }
            if (!particle.sprite.visible) {
                particle.sprite.visible = true;
            }
            if (particle.glowSprite) {
                var glowPulse = 0.82 +
                    Math.sin(particle.frame * 0.16) * 0.10;
                particle.glowSprite.x = particle.sprite.x;
                particle.glowSprite.y = particle.sprite.y;
                particle.glowSprite.scale.x = glowPulse;
                particle.glowSprite.scale.y = glowPulse;
                particle.glowSprite.opacity = Math.round(
                    particle.sprite.opacity * 0.72);
                particle.glowSprite.visible =
                    particle.glowSprite.opacity > 0;
            }
        }

        if (!anyActive) {
            this._active = false;
            this.visible = false;
            this.opacity = 0;
        }
    };

    // ================================================================
    // Scene_Battle Integration & Spread Scheduler
    // ================================================================
    var _BD_Scene_Battle_create = Scene_Battle.prototype.create;
    Scene_Battle.prototype.create = function() {
        if (typeof _BD_Scene_Battle_create === 'function') _BD_Scene_Battle_create.call(this);
        this._createDamagePopupPool();
    };

    var _BD_Scene_Battle_start = Scene_Battle.prototype.start;
    Scene_Battle.prototype.start = function() {
        if (typeof _BD_Scene_Battle_start === 'function') _BD_Scene_Battle_start.call(this);
        resetCombo();
        this._ensureDamagePopupPoolOnTop();
    };

    Scene_Battle.prototype._createDamagePopupPool = function() {
        this._damagePopupPool = [];
        this._recentPopupByTarget = {};

        for (var i = 0; i < POOL_SIZE; i++) {
            var popup = new Sprite_DamagePopup();
            this.addChild(popup);
            this._damagePopupPool.push(popup);
        }
    };

    Scene_Battle.prototype._ensureDamagePopupPoolOnTop = function() {
        if (!this._damagePopupPool) {
            this._createDamagePopupPool();
            return;
        }
        for (var i = 0; i < this._damagePopupPool.length; i++) {
            var p = this._damagePopupPool[i];
            if (p.parent !== this) {
                if (p.parent) p.parent.removeChild(p);
                this.addChild(p);
            }
        }
    };

    Scene_Battle.prototype._acquireDamagePopup = function() {
        if (!this._damagePopupPool || this._damagePopupPool.length === 0) {
            this._createDamagePopupPool();
        }
        for (var i = 0; i < this._damagePopupPool.length; i++) {
            if (!this._damagePopupPool[i].isActive()) {
                return this._damagePopupPool[i];
            }
        }
        // m7: pool exhausted - recycle the oldest popup (largest
        // elapsed frame; delayed popups count as youngest), not
        // pool[0] which may have just spawned.
        var oldest = this._damagePopupPool[0];
        var oldestAge = -Infinity;
        for (var j = 0; j < this._damagePopupPool.length; j++) {
            var cand = this._damagePopupPool[j];
            var age = cand._delay > 0
                ? (cand._frame || 0) - cand._delay
                : (cand._frame || 0);
            if (age > oldestAge) {
                oldestAge = age;
                oldest = cand;
            }
        }
        return oldest;
    };

    Scene_Battle.prototype._getTargetPopupAnchor = function(target) {
        var sp = this._spriteFor ? this._spriteFor(target) : null;
        if (!sp) {
            _anchorScratch.x = Graphics.width * 0.5;
            _anchorScratch.y = Graphics.height * 0.4;
            return _anchorScratch;
        }
        var fh = (sp._frame && sp._frame.height) ? sp._frame.height : 64;
        var scaleY = Math.abs(sp.scale.y || 1);
        var topY = sp.y - fh * scaleY;
        var offsetY = (target && target.isEnemy && target.isEnemy())
            ? ENEMY_POPUP_OFFSET_Y : POPUP_OFFSET_Y;
        _anchorScratch.x = sp.x;
        _anchorScratch.y = topY - offsetY;
        return _anchorScratch;
    };

    Scene_Battle.prototype._computeCascadeOffsets = function(totalHits, targetKey) {
        var isMultiHit = (Number(totalHits) || 1) > 1;
        var nowFrame = Graphics.frameCount || 0;
        var key = targetKey || 'global';
        var state = this._recentPopupByTarget[key];
        if (!state || nowFrame - state.frame > AOE_WINDOW_FRAMES) {
            if (!state) {
                // C5: target keys are battler ids, but prune
                // expired entries so the map stays bounded
                // across long sessions with many actor ids.
                var keys = Object.keys(this._recentPopupByTarget);
                if (keys.length >= 64) {
                    for (var k = 0; k < keys.length; k++) {
                        var old = this._recentPopupByTarget[keys[k]];
                        if (!old || nowFrame - old.frame >
                                AOE_WINDOW_FRAMES) {
                            delete this._recentPopupByTarget[keys[k]];
                        }
                    }
                }
                state = { frame: nowFrame, count: 0 };
            } else {
                state.frame = nowFrame;
                state.count = 0;
            }
            this._recentPopupByTarget[key] = state;
        } else {
            state.count++;
        }

        var idx = state.count;
        if (idx === 0) {
            _cascadeScratch.delay = 0;
            _cascadeScratch.dx = 0;
            _cascadeScratch.dy = 0;
            return _cascadeScratch;
        }

        var sign = (idx % 2 === 1) ? 1 : -1;
        var tier = Math.ceil(idx / 2);
        var jitterX = (Math.random() - 0.5) * 10;
        var jitterY = (Math.random() - 0.5) * 8;
        _cascadeScratch.delay = isMultiHit ? 0 : (idx * AOE_DELAY_STEP);
        _cascadeScratch.dx = isMultiHit ? 0 :
            (sign * tier * AOE_OFFSET_X_STEP + jitterX);
        _cascadeScratch.dy = isMultiHit ? 0 :
            (idx * AOE_OFFSET_Y_STEP * 0.5 + jitterY);
        return _cascadeScratch;
    };

    Scene_Battle.prototype.spawnDamagePopup = function(target, amount, style,
            isHeal, extraDelay, hitIndex, totalHits, elementTint) {
        if (!target || amount == null) return;
        var absVal = Math.abs(Number(amount) || 0);
        if (absVal <= 0) return;

        this._ensureDamagePopupPoolOnTop();

        var hIdx = Math.max(0, Number(hitIndex) || 0);
        var hTotal = Math.max(1, Number(totalHits) || 1);

        // m7: no same-frame dedupe. Identical values from distinct
        // hits are distinct popups; cascade offsets separate them.
        // (Single spawn path per hit: BattleDamage applyDamage wrap.)

        var anchor = this._getTargetPopupAnchor(target);
        var cascade = this._computeCascadeOffsets(hTotal, getTargetKey(target));
        var spreadBias = computeMultiHitSpread(hIdx, hTotal);
        var popup = this._acquireDamagePopup();
        popup.setup(
            anchor.x,
            anchor.y,
            absVal,
            style || 'hit',
            !!isHeal,
            cascade.delay + (extraDelay || 0),
            cascade.dx,
            cascade.dy,
            spreadBias,
            hIdx,
            hTotal,
            elementTint
        );
    };

    Scene_Battle.prototype.spawnMpRecoverPopup = function(target, amount,
            extraDelay, hitIndex, totalHits) {
        if (!target || !(target.isActor && target.isActor())) return;
        var gain = Math.floor(Number(amount) || 0);
        if (gain <= 0) return;
        this._ensureDamagePopupPoolOnTop();

        var targetKey = getTargetKey(target);
        var nowFrame = Graphics.frameCount || 0;
        var hIdx = Math.max(0, Number(hitIndex) || 0);
        var hTotal = Math.max(1, Number(totalHits) || 1);
        var anchor = this._getTargetPopupAnchor(target);
        var spreadBias = computeMultiHitSpread(hIdx, hTotal);

        // Multihit and other rapid MP gains for one ally coalesce
        // into a single star popup instead of stacking numbers.
        // The merged popup restarts its rise with the summed gain,
        // so threshold crossings (half -> full -> numbered) read
        // as one recovery event.
        for (var i = 0; i < this._damagePopupPool.length; i++) {
            var existing = this._damagePopupPool[i];
            if (existing.isActive() &&
                    existing._mpRecoverTargetKey === targetKey &&
                    nowFrame - existing._mpRecoverLastGainFrame <=
                        MP_COALESCE_FRAMES) {
                existing.setupMpRecover(
                    anchor.x, anchor.y,
                    existing._mpRecoverAmount + gain,
                    extraDelay || 0, 0, 0, spreadBias,
                    hIdx, hTotal, targetKey);
                return;
            }
        }

        var cascade = this._computeCascadeOffsets(1, targetKey);
        var popup = this._acquireDamagePopup();
        popup.setupMpRecover(
            anchor.x, anchor.y, gain,
            cascade.delay + (extraDelay || 0),
            cascade.dx, cascade.dy, spreadBias,
            hIdx, hTotal, targetKey);
    };

    var _BD_Scene_Battle_applyDamage = Scene_Battle.prototype.applyDamage;
    Scene_Battle.prototype.applyDamage = function(attacker, target, damage, style, hitIndex, totalHits, action, hitElement) {
        var resolvedStyle = style || (window.BattleEngine && BattleEngine.rollDamageStyle
            ? BattleEngine.rollDamageStyle(attacker, target)
            : 'hit');
        if (typeof _BD_Scene_Battle_applyDamage === 'function') {
            _BD_Scene_Battle_applyDamage.call(this, attacker, target, damage, resolvedStyle, hitIndex, totalHits, action, hitElement);
        }
        if (target && damage != null) {
            var popupStyle = resolvedStyle;
            var actObj = null;
            if (action && action.type === 'skill' && action.skillId) actObj = $dataSkills[action.skillId];
            else if (action && action.type === 'item' && action.itemId) actObj = $dataItems[action.itemId];
            var dmgType = actObj && actObj.damage
                ? actObj.damage.type : 1;
            var popupIsHeal = false;
            if (dmgType === 4) {
                // MP recover routed here: ally star popup. The
                // heal-formula path in BattleEngine reports its
                // actual capped delta through spawnMpPopup and
                // does not funnel through applyDamage.
                this.spawnMpRecoverPopup(target, damage, 0,
                    hitIndex, totalHits);
                return;
            }
            if (dmgType === 2 || dmgType === 6) {
                // MP damage/drain loss: blue MP number.
                popupStyle = 'mp';
            } else if (dmgType === 3 &&
                    !(target.isUndead && target.isUndead())) {
                // HP recover routed here: green heal number,
                // never the element tint. Heal-on-undead is
                // damage and keeps the hit/element presentation.
                popupStyle = 'heal';
                popupIsHeal = true;
            }
            var elementTint = popupIsHeal ? null
                : getActionElementTint(action, attacker, hitElement);
            this.spawnDamagePopup(target, damage, popupStyle,
                popupIsHeal, 0, hitIndex, totalHits, elementTint);
        }
    };

    // N2: HP/MP recovery delivered through database effects (code 11/12,
    // e.g. Pocao/Tonico with damage type 0) bypasses the heal-formula path
    // in BattleEngine, so no popup was spawned. Hook applyItemEffect and
    // show the actual recovered delta in battle. Menu use is excluded.
    if (typeof Game_Action !== 'undefined' && Game_Action.prototype.applyItemEffect &&
        !Game_Action.prototype._bdRecoverPopupHooked) {
        Game_Action.prototype._bdRecoverPopupHooked = true;
        var _BD_applyItemEffect = Game_Action.prototype.applyItemEffect;
        Game_Action.prototype.applyItemEffect = function(target, effect) {
            var code = effect ? effect.code : 0;
            var isHp = (code === Game_Action.EFFECT_RECOVER_HP);
            var isMp = (code === Game_Action.EFFECT_RECOVER_MP);
            var before = target ? (isHp ? target.hp : (isMp ? target.mp : 0)) : 0;
            if (typeof _BD_applyItemEffect === 'function') _BD_applyItemEffect.call(this, target, effect);
            if ((isHp || isMp) && target &&
                SceneManager._scene instanceof Scene_Battle &&
                SceneManager._scene.spawnDamagePopup) {
                var delta = (isHp ? target.hp : target.mp) - before;
                if (delta > 0) {
                    if (isMp) {
                        SceneManager._scene.spawnMpRecoverPopup(
                            target, delta, 0, 0, 1);
                    } else {
                        SceneManager._scene.spawnDamagePopup(target, delta, 'hit', true, 0, 0, 1);
                    }
                }
            }
        };
    }

    var _BD_Scene_Battle_update = Scene_Battle.prototype.update;
    Scene_Battle.prototype.update = function() {
        if (typeof _BD_Scene_Battle_update === 'function') _BD_Scene_Battle_update.call(this);
        updateComboTimer();
        // During hit-stop, BattleEngine's _updateHitStop() already ticks the
        // popup pool once per frame. Skip here to prevent 2x animation speed.
        if (this.isHitStopActive && this.isHitStopActive()) return;

    };

    // ================================================================
    // Public API (Popups, Status Popups & Combo State)
    // ================================================================
    window.BattleDamage = {
        GLYPH_ORDER: GLYPH_ORDER,
        GLYPH_W: GLYPH_W,
        GLYPH_H: GLYPH_H,
        TOTAL_DURATION_FRAMES: TOTAL_DURATION_FRAMES,
        comboState: function() { return _comboState; },
        addComboDamage: addComboDamage,
        resetCombo: resetCombo,
        onBattlerKO: onBattlerKO,
        spawnPopup: function(target, amount, style, isHeal, extraDelay,
                hitIndex, totalHits, elementTint) {
            if (SceneManager._scene instanceof Scene_Battle && SceneManager._scene.spawnDamagePopup) {
                SceneManager._scene.spawnDamagePopup(
                    target,
                    amount,
                    style,
                    isHeal,
                    extraDelay || 0,
                    hitIndex,
                    totalHits,
                    elementTint
                );
            }
        },
        spawnMpPopup: function(target, amount, extraDelay,
                hitIndex, totalHits) {
            if (!target || amount == null) return;
            if (!(SceneManager._scene instanceof Scene_Battle)) return;
            var value = Number(amount) || 0;
            if (value > 0) {
                // Callers pass the actual capped MP delta, so a
                // full-MP ally (delta 0) never reaches this call.
                if (SceneManager._scene.spawnMpRecoverPopup) {
                    SceneManager._scene.spawnMpRecoverPopup(
                        target, value, extraDelay || 0,
                        hitIndex || 0, totalHits || 1);
                }
                return;
            }
            var absVal = Math.abs(value);
            if (absVal <= 0) return;
            if (SceneManager._scene.spawnDamagePopup) {
                SceneManager._scene.spawnDamagePopup(
                    target, absVal, 'mp', false,
                    extraDelay || 0, hitIndex || 0, totalHits || 1);
            }
        },
        spawnStatusPopup: function(target, amount, isHeal, statusTag) {
            if (!target || amount == null) return;
            var absVal = Math.abs(Number(amount) || 0);
            if (absVal <= 0) return;
            if (SceneManager._scene instanceof Scene_Battle && SceneManager._scene.spawnDamagePopup) {
                var tag = String(statusTag || '').toLowerCase();
                var stagger = (tag === 'regen') ? 6 : 0;
                var style = (tag === 'revive') ? 'revive' : 'hit';
                SceneManager._scene.spawnDamagePopup(target, absVal, style, !!isHeal, stagger, 0, 1);
            }
        }
    };
})();