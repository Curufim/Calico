/*:
 * @plugindesc v1.1 Custom battle damage, heal & status flying number popups, style rolls, and combo damage tracking.
 * @author
 *
 * @param Numbers Sheet Name
 * @desc Filename inside img/battle/ (without .png). Sheet size: 288x32 (12 glyphs x 24x32). Order: 0123456789!+
 * @default numbers
 *
 * @param Total Duration Frames
 * @desc Total display duration (frames) for graze, hit, crit, and heal popups (~60 fps).
 * @default 84
 *
 * @param Glyph Spacing
 * @desc Extra horizontal spacing (px) between rendered character sprites (can be negative for tight kerning).
 * @default -2
 *
 * @param Popup Offset Y
 * @desc Vertical offset above target sprite top where numbers spawn.
 * @default 26
 *
 * @param Crit Exclamation
 * @desc Append '!' to critical hit numbers (true/false).
 * @default true
 * @type boolean
 *
 * @param Pool Size
 * @desc Maximum number of active popup groups kept alive simultaneously.
 * @default 28
 *
 * @param Combo Reset Frames
 * @desc Frames of inactivity before combo damage resets.
 * @default 150
 *
 * @help
 * BattleDamage.js (v1.1)
 * ======================
 * Sprite Sheet Format (img/battle/numbers.png):
 *   Dimensions: 288 x 32 px
 *   12 cells of 24 x 32 px in exact order:
 *     0  1  2  3  4  5  6  7  8  9  !  +
 *
 * Differentiation (Equal Total Duration Across Styles):
 *   - graze : Slower/softer pop overshoot, gentle float, no shake.
 *   - hit   : Balanced pop-in, smooth upward float & gradual fade.
 *   - crit  : Snappy pop, brief impact tremor, higher initial lift + '!'.
 *   - heal  : Uses 'hit' motion with '+' prefix and green tint.
 *   - status: Supports $poison (damage) and $regen (green '+' heal) popups.
 */
(function() {
    'use strict';

    var params = PluginManager.parameters('BattleDamage');
    var NUMBERS_SHEET_NAME    = String(params['Numbers Sheet Name'] || 'numbers');
    var TOTAL_DURATION_FRAMES = Math.max(24, Number(params['Total Duration Frames'] || 84));
    var GLYPH_SPACING         = Number(params['Glyph Spacing'] != null ? params['Glyph Spacing'] : -2);
    var POPUP_OFFSET_Y        = Number(params['Popup Offset Y'] != null ? params['Popup Offset Y'] : 26);
    var CRIT_EXCLAMATION      = String(params['Crit Exclamation'] || 'true').toLowerCase() === 'true';
    var POOL_SIZE             = Math.max(8, Number(params['Pool Size'] || 28));
    var COMBO_RESET_FRAMES    = Math.max(10, Number(params['Combo Reset Frames'] || 150));

    // ================================================================
    // Customization — Sheet Layout, Motion Curves & Tints
    // ================================================================
    var GLYPH_ORDER          = '0123456789!+';
    var SHEET_DIR            = 'img/battle/';
    var GLYPH_W              = 24;
    var GLYPH_H              = 32;

    var POP_END_RATIO        = 0.30;
    var FADE_START_RATIO     = 0.68;

    var STYLE_CONFIGS = {
        graze: {
            popPeakScale:  1.12,
            restScale:     0.92,
            riseDistance:  22,
            arcAmplitude:  2.0,
            driftX:       -3.0,
            shakeAmpX:     0.0,
            shakeAmpY:     0.0,
            shakeFreqX:    0.0,
            shakeFreqY:    0.0,
            tintHex:       null
        },
        hit: {
            popPeakScale:  1.30,
            restScale:     1.00,
            riseDistance:  32,
            arcAmplitude:  4.0,
            driftX:        0.0,
            shakeAmpX:     0.0,
            shakeAmpY:     0.0,
            shakeFreqX:    0.0,
            shakeFreqY:    0.0,
            tintHex:       null
        },
        crit: {
            popPeakScale:  1.50,
            restScale:     1.12,
            riseDistance:  40,
            arcAmplitude:  7.0,
            driftX:        2.5,
            shakeAmpX:     2.6,
            shakeAmpY:     1.8,
            shakeFreqX:    1.45,
            shakeFreqY:    1.95,
            tintHex:       null
        },
        heal: {
            popPeakScale:  1.30,
            restScale:     1.00,
            riseDistance:  32,
            arcAmplitude:  4.0,
            driftX:        0.0,
            shakeAmpX:     0.0,
            shakeAmpY:     0.0,
            shakeFreqX:    0.0,
            shakeFreqY:    0.0,
            tintHex:       '#4dff77'
        },
        mp: {
            popPeakScale:  1.24,
            restScale:     0.96,
            riseDistance:  28,
            arcAmplitude:  3.0,
            driftX:        0.0,
            shakeAmpX:     0.0,
            shakeAmpY:     0.0,
            shakeFreqX:    0.0,
            shakeFreqY:    0.0,
            tintHex:       '#55b8ff'
        },
        revive: {
            popPeakScale:  1.35,
            restScale:     1.05,
            riseDistance:  36,
            arcAmplitude:  5.0,
            driftX:        0.0,
            shakeAmpX:     0.0,
            shakeAmpY:     0.0,
            shakeFreqX:    0.0,
            shakeFreqY:    0.0,
            tintHex:       '#ffd940'
        }
    };

    var AOE_WINDOW_FRAMES    = 6;
    var AOE_DELAY_STEP       = 6;
    var AOE_OFFSET_X_STEP    = 20;
    var AOE_OFFSET_Y_STEP    = -12;

    var MULTIHIT_ARC_X_STEP      = 12;
    var MULTIHIT_ARC_Y_STEP      = -4;
    var MULTIHIT_DRIFT_X_STEP    = 5.5;
    var MULTIHIT_ARC_AMP_STEP    = 3.5;

    // ================================================================
    // Combo Damage Tracker
    // ================================================================
    var _comboState = {
        totalDamage: 0,
        lastDamage: 0,
        hits: 0,
        timer: 0,
        active: false,
        targetKey: null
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
    }

    function addComboDamage(target, amount) {
        var dmg = Math.max(0, Math.floor(Number(amount) || 0));
        if (dmg <= 0) return;

        var key = getTargetKey(target);
        if (_comboState.active && _comboState.targetKey && key && _comboState.targetKey !== key) {
            _comboState.totalDamage = 0;
            _comboState.hits = 0;
        }

        _comboState.totalDamage += dmg;
        _comboState.lastDamage = dmg;
        _comboState.hits += 1;
        _comboState.timer = COMBO_RESET_FRAMES;
        _comboState.active = true;
        _comboState.targetKey = key;
    }

    function onBattlerKO(target) {
        if (!target) return;
        var key = getTargetKey(target);
        if (_comboState.targetKey && key === _comboState.targetKey) {
            resetCombo();
        }
    }

    function updateComboTimer() {
        if (!_comboState.active) return;
        if (_comboState.timer > 0) {
            _comboState.timer--;
        } else {
            resetCombo();
        }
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
            ctx.strokeStyle = 'rgba(0, 0, 0, 0.9)';
            ctx.strokeText(ch, cx, cy);

            ctx.fillStyle = '#ffffff';
            ctx.fillText(ch, cx, cy);
        }
        ctx.restore();
        bmp._setDirty();
        _fallbackNumbersBitmap = bmp;
        return bmp;
    }

    function getNumbersBitmap() {
        if (!_numbersBitmap) {
            _numbersBitmap = ImageManager.loadBitmap(SHEET_DIR, NUMBERS_SHEET_NAME, 0, true);
        }
        if (_numbersBitmap && _numbersBitmap.isReady() && _numbersBitmap.width >= GLYPH_W) {
            return _numbersBitmap;
        }
        return buildFallbackNumbersBitmap();
    }

    function getGlyphRect(char) {
        var idx = GLYPH_ORDER.indexOf(char);
        if (idx < 0) return null;
        return {
            x: idx * GLYPH_W,
            y: 0,
            w: GLYPH_W,
            h: GLYPH_H
        };
    }

    function hexToNumberTint(hex) {
        if (!hex || typeof hex !== 'string') return 0xFFFFFF;
        var clean = hex.replace('#', '');
        if (clean.length !== 6) return 0xFFFFFF;
        return parseInt(clean, 16);
    }

    // ================================================================
    // Easing & Motion Helpers
    // ================================================================
    function clamp01(v) {
        return v < 0 ? 0 : (v > 1 ? 1 : v);
    }

    function easeOutCubic(t) {
        var inv = 1 - clamp01(t);
        return 1 - inv * inv * inv;
    }

    function easeOutSine(t) {
        return Math.sin(clamp01(t) * Math.PI * 0.5);
    }

    function easeInQuad(t) {
        var c = clamp01(t);
        return c * c;
    }

    function easeOutBackSoft(t, overshoot) {
        var c = clamp01(t);
        var s = overshoot != null ? overshoot : 1.5;
        var x = c - 1;
        return 1 + (s + 1) * x * x * x + s * x * x;
    }

    function computePopScale(progress, style, cfg) {
        var p = clamp01(progress);
        var rest = cfg.restScale;
        var peak = cfg.popPeakScale;

        if (p <= POP_END_RATIO) {
            var popT = p / POP_END_RATIO;
            if (style === 'graze') {
                var gEase = easeOutSine(popT);
                return rest * (0.62 + (peak / rest - 0.62) * gEase);
            }
            if (style === 'crit') {
                var cPop = easeOutBackSoft(Math.min(1, popT * 1.15), 2.0);
                return rest * (0.50 + (peak / rest - 0.50) * cPop);
            }
            var hPop = easeOutBackSoft(popT, 1.65);
            return rest * (0.55 + (peak / rest - 0.55) * hPop);
        }

        var settleSpan = Math.max(0.05, FADE_START_RATIO - POP_END_RATIO);
        var settleT = clamp01((p - POP_END_RATIO) / settleSpan);
        var settleCurve = style === 'graze' ? easeOutSine(settleT) : easeOutBackSoft(settleT, 1.05);
        return peak + (rest - peak) * settleCurve;
    }

    function computeMultiHitArcBias(hitIndex, totalHits) {
        var total = Math.max(1, Number(totalHits) || 1);
        var idx = Math.max(0, Number(hitIndex) || 0);
        if (total <= 1) {
            return {
                offsetX: 0,
                offsetY: 0,
                driftX: 0,
                arcAmp: 0,
                riseBonus: 0
            };
        }

        var dir = (idx % 2 === 0) ? -1 : 1;
        var tier = Math.floor(idx / 2) + 1;

        return {
            offsetX: dir * Math.min(36, tier * MULTIHIT_ARC_X_STEP),
            offsetY: Math.max(-24, idx * MULTIHIT_ARC_Y_STEP),
            driftX: dir * Math.min(22, tier * MULTIHIT_DRIFT_X_STEP),
            arcAmp: dir * Math.min(14, tier * MULTIHIT_ARC_AMP_STEP),
            riseBonus: Math.min(12, idx * 2.5)
        };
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

        this._glyphSprites = [];
        this._active = false;
        this._delay = 0;
        this._frame = 0;
        this._duration = TOTAL_DURATION_FRAMES;
        this._style = 'hit';
        this._cfg = STYLE_CONFIGS.hit;
        this._baseX = 0;
        this._baseY = 0;
        this._totalWidth = 0;
        this._hitDriftX = 0;
        this._hitArcAmp = 0;
        this._hitRiseBonus = 0;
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

    Sprite_DamagePopup.prototype._buildTextString = function(amount, style, isHeal) {
        var absVal = Math.max(0, Math.floor(Math.abs(Number(amount) || 0)));
        var str = String(absVal);
        if (isHeal || style === 'mp') {
            str = '+' + str;
        } else if (style === 'crit' && CRIT_EXCLAMATION) {
            str = str + '!';
        }
        return str;
    };

    Sprite_DamagePopup.prototype.setup = function(x, y, amount, style, isHeal, delayFrames, extraOffsetX, extraOffsetY, arcBias) {
        var normalizedStyle;
        if (style === 'mp' && STYLE_CONFIGS['mp']) {
            normalizedStyle = 'mp';
        } else if (isHeal && style === 'revive' && STYLE_CONFIGS['revive']) {
            normalizedStyle = 'revive';
        } else if (isHeal) {
            normalizedStyle = 'heal';
        } else {
            normalizedStyle = STYLE_CONFIGS[style] ? style : 'hit';
        }
        var cfg = STYLE_CONFIGS[normalizedStyle];
        var text = this._buildTextString(amount, normalizedStyle, !!isHeal);
        var sheetBmp = getNumbersBitmap();
        var bias = arcBias || { offsetX: 0, offsetY: 0, driftX: 0, arcAmp: 0, riseBonus: 0 };

        var validChars = [];
        for (var i = 0; i < text.length; i++) {
            var ch = text.charAt(i);
            if (getGlyphRect(ch)) {
                validChars.push(ch);
            }
        }
        if (validChars.length === 0) {
            validChars.push('0');
        }

        this._ensureGlyphSpriteCount(validChars.length);

        var stepX = GLYPH_W + GLYPH_SPACING;
        var totalW = GLYPH_W + Math.max(0, validChars.length - 1) * stepX;
        var startX = -totalW * 0.5;
        var tintVal = cfg.tintHex ? hexToNumberTint(cfg.tintHex) : 0xFFFFFF;

        for (var j = 0; j < validChars.length; j++) {
            var gSpr = this._glyphSprites[j];
            var rect = getGlyphRect(validChars[j]);
            gSpr.bitmap = sheetBmp;
            gSpr.setFrame(rect.x, rect.y, rect.w, rect.h);
            gSpr.x = startX + j * stepX;
            gSpr.y = 0;
            gSpr.opacity = 255;
            gSpr.visible = true;

            if (gSpr.setColorTone) {
                gSpr.setColorTone([0, 0, 0, 0]);
            }
            if (gSpr.tint != null) {
                gSpr.tint = tintVal;
            }
        }

        this._style = normalizedStyle;
        this._cfg = cfg;
        this._baseX = x + (extraOffsetX || 0) + (bias.offsetX || 0);
        this._baseY = y + (extraOffsetY || 0) + (bias.offsetY || 0);
        this._hitDriftX = bias.driftX || 0;
        this._hitArcAmp = bias.arcAmp || 0;
        this._hitRiseBonus = bias.riseBonus || 0;
        this._totalWidth = totalW;
        this._delay = Math.max(0, Math.floor(delayFrames || 0));
        this._frame = 0;
        this._duration = TOTAL_DURATION_FRAMES;
        this._active = true;

        this.x = this._baseX;
        this.y = this._baseY;
        this.scale.x = 0.6;
        this.scale.y = 0.6;
        this.opacity = this._delay > 0 ? 0 : 255;
        this.visible = this._delay === 0;
    };

    Sprite_DamagePopup.prototype.update = function() {
        Sprite.prototype.update.call(this);
        if (!this._active) return;

        if (this._delay > 0) {
            this._delay--;
            this.visible = false;
            this.opacity = 0;
            return;
        }

        this.visible = true;
        this._frame++;

        var progress = clamp01(this._frame / this._duration);
        var cfg = this._cfg;

        var scaleVal = computePopScale(progress, this._style, cfg);
        this.scale.x = scaleVal;
        this.scale.y = scaleVal;

        var riseEase;
        if (this._style === 'crit') {
            riseEase = easeOutCubic(Math.min(1, progress * 1.12));
        } else if (this._style === 'graze') {
            riseEase = easeOutSine(progress * 0.85);
        } else {
            riseEase = easeOutCubic(progress * 0.92);
        }

        var totalRise = cfg.riseDistance + (this._hitRiseBonus || 0);
        var floatY = -totalRise * riseEase;
        var arcX = Math.sin(progress * Math.PI) * (cfg.arcAmplitude + (this._hitArcAmp || 0)) +
            (cfg.driftX + (this._hitDriftX || 0)) * easeOutSine(progress);

        var shakeX = 0;
        var shakeY = 0;
        if (cfg.shakeAmpX > 0 || cfg.shakeAmpY > 0) {
            var shakeEnvelope = progress < 0.60 ? (1 - progress / 0.60) : 0;
            shakeX = Math.sin(this._frame * cfg.shakeFreqX) * cfg.shakeAmpX * shakeEnvelope;
            shakeY = Math.cos(this._frame * cfg.shakeFreqY) * cfg.shakeAmpY * shakeEnvelope;
        }

        this.x = this._baseX + arcX + shakeX;
        this.y = this._baseY + floatY + shakeY;

        if (progress <= FADE_START_RATIO) {
            this.opacity = 255;
        } else {
            var fadeT = (progress - FADE_START_RATIO) / Math.max(0.01, 1 - FADE_START_RATIO);
            var alphaFactor = 1 - easeInQuad(fadeT);
            this.opacity = Math.max(0, Math.min(255, Math.round(255 * alphaFactor)));
        }

        if (this._frame >= this._duration) {
            this._active = false;
            this.visible = false;
            this.opacity = 0;
        }
    };

    // ================================================================
    // Scene_Battle Integration & Cascade Scheduler
    // ================================================================
    var _BD_Scene_Battle_create = Scene_Battle.prototype.create;
    Scene_Battle.prototype.create = function() {
        _BD_Scene_Battle_create.call(this);
        this._createDamagePopupPool();
    };

    var _BD_Scene_Battle_start = Scene_Battle.prototype.start;
    Scene_Battle.prototype.start = function() {
        _BD_Scene_Battle_start.call(this);
        resetCombo();
        this._ensureDamagePopupPoolOnTop();
    };

    Scene_Battle.prototype._createDamagePopupPool = function() {
        this._damagePopupPool = [];
        this._recentPopupFrame = -999;
        this._recentPopupCascadeCount = 0;
        this._recentPopupKeys = {};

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
        return this._damagePopupPool[0];
    };

    Scene_Battle.prototype._getTargetPopupAnchor = function(target) {
        var sp = this._spriteFor ? this._spriteFor(target) : null;
        if (!sp) {
            return { x: Graphics.width * 0.5, y: Graphics.height * 0.4 };
        }
        var fh = (sp._frame && sp._frame.height) ? sp._frame.height : 64;
        var scaleY = Math.abs(sp.scale.y || 1);
        var topY = sp.y - fh * scaleY;
        return {
            x: sp.x,
            y: topY - POPUP_OFFSET_Y
        };
    };

    Scene_Battle.prototype._computeCascadeOffsets = function(totalHits) {
        var isMultiHit = (Number(totalHits) || 1) > 1;
        var nowFrame = Graphics.frameCount || 0;
        if (nowFrame - this._recentPopupFrame <= AOE_WINDOW_FRAMES) {
            this._recentPopupCascadeCount++;
        } else {
            this._recentPopupFrame = nowFrame;
            this._recentPopupCascadeCount = 0;
        }

        var idx = this._recentPopupCascadeCount;
        if (idx === 0) {
            return { delay: 0, dx: 0, dy: 0 };
        }

        var sign = (idx % 2 === 1) ? 1 : -1;
        var tier = Math.ceil(idx / 2);
        return {
            delay: isMultiHit ? 0 : (idx * AOE_DELAY_STEP),
            dx: isMultiHit ? 0 : (sign * tier * AOE_OFFSET_X_STEP),
            dy: isMultiHit ? 0 : ((idx % 3) * AOE_OFFSET_Y_STEP * 0.5)
        };
    };

    Scene_Battle.prototype.spawnDamagePopup = function(target, amount, style, isHeal, extraDelay, hitIndex, totalHits) {
        if (!target || amount == null) return;
        var absVal = Math.abs(Number(amount) || 0);
        if (absVal <= 0) return;

        this._ensureDamagePopupPoolOnTop();

        var hIdx = Math.max(0, Number(hitIndex) || 0);
        var hTotal = Math.max(1, Number(totalHits) || 1);

        var nowFrame = Graphics.frameCount || 0;
        var battlerKey = getTargetKey(target) || 'U_0';
        var kindCode = (style === 'mp') ? 'M' : (isHeal ? 'H' : 'D');
        var dedupeKey = battlerKey + '_' + kindCode + '_' + absVal + '_' + hIdx + '_' + nowFrame;
        if (!this._recentPopupKeys) this._recentPopupKeys = {};
        if (this._recentPopupKeys[dedupeKey]) return;
        this._recentPopupKeys[dedupeKey] = true;

        var anchor = this._getTargetPopupAnchor(target);
        var cascade = this._computeCascadeOffsets(hTotal);
        var arcBias = computeMultiHitArcBias(hIdx, hTotal);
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
            arcBias
        );
    };

    var _BD_Scene_Battle_applyDamage = Scene_Battle.prototype.applyDamage;
    Scene_Battle.prototype.applyDamage = function(attacker, target, damage, style, hitIndex, totalHits, action) {
        var resolvedStyle = style || (window.BattleEngine && BattleEngine.rollDamageStyle
            ? BattleEngine.rollDamageStyle(attacker, target)
            : 'hit');
        _BD_Scene_Battle_applyDamage.call(this, attacker, target, damage, resolvedStyle, hitIndex, totalHits, action);
        if (target && damage != null) {
            this.spawnDamagePopup(target, damage, resolvedStyle, false, 0, hitIndex, totalHits);
        }
    };

    var _BD_Scene_Battle_update = Scene_Battle.prototype.update;
    Scene_Battle.prototype.update = function() {
        _BD_Scene_Battle_update.call(this);
        updateComboTimer();
        this._recentPopupKeys = {};

        // During hit-stop, BattleEngine's _updateHitStop() already ticks the
        // popup pool once per frame. Skip here to prevent 2x animation speed.
        if (this.isHitStopActive && this.isHitStopActive()) return;

        if (this._damagePopupPool) {
            for (var i = 0; i < this._damagePopupPool.length; i++) {
                if (this._damagePopupPool[i].isActive()) {
                    this._damagePopupPool[i].update();
                }
            }
        }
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
        spawnPopup: function(target, amount, style, isHeal, extraDelay, hitIndex, totalHits) {
            if (SceneManager._scene instanceof Scene_Battle && SceneManager._scene.spawnDamagePopup) {
                SceneManager._scene.spawnDamagePopup(
                    target,
                    amount,
                    style,
                    isHeal,
                    extraDelay || 0,
                    hitIndex,
                    totalHits
                );
            }
        },
        spawnMpPopup: function(target, amount, extraDelay) {
            if (!target || amount == null) return;
            var absVal = Math.abs(Number(amount) || 0);
            if (absVal <= 0) return;
            if (SceneManager._scene instanceof Scene_Battle && SceneManager._scene.spawnDamagePopup) {
                SceneManager._scene.spawnDamagePopup(target, absVal, 'mp', false, extraDelay || 0, 0, 1);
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