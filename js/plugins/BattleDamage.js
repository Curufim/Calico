/*:
 * @plugindesc v1.2 Custom battle damage, heal & status flying number popups, style rolls, and combo damage tracking.
 * @author
 *
 * @param Numbers Sheet Name
 * @desc Filename inside img/battle/ (without .png). Sheet size: 288x32 (12 glyphs x 24x32). Order: 0123456789!+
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
 * BattleDamage.js (v1.2)
 * ======================
 * Sprite Sheet Format (img/battle/numbers.png):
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
    var SHEET_DIR            = 'img/battle/';
    var GLYPH_W              = 24;
    var GLYPH_H              = 32;

    // Timing ratios along [0..1] duration (slow & fluid)
    var JUMP_IN_END_RATIO    = 0.28; // Jump from bottom-left + fade in
    var HOLD_START_RATIO     = 0.28; // Hold nearly still in place
    var HOLD_END_RATIO       = 0.46; // End of still hold
    var FADE_OUT_START_RATIO = 0.26; // Slight upward float + smooth fade out

    // Entry jump from bottom-left (positive Y is down in RPG Maker / PIXI)
    var ENTRY_FROM_X         = -22;
    var ENTRY_FROM_Y         = 16;
    var ENTRY_ARC_LIFT       = 5;
    var EXIT_FLOAT_UP        = 11;   // Slight straight-ish upward float at the end
    var EXIT_DRIFT_X         = 0.2;  // Minimal horizontal drift during float-out

    var STYLE_CONFIGS = {
        graze: {
            entryScale:    0.72,
            popPeakScale:  0.98,
            restScale:     0.88,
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
            entryScale:    0.76,
            popPeakScale:  1.16,
            restScale:     1.02,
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
            entryScale:    0.82,
            popPeakScale:  1.34,
            restScale:     1.14,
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
            entryScale:    0.74,
            popPeakScale:  1.12,
            restScale:     0.98,
            weightScale:   0.95,
            jumpScale:     0.92,
            holdBobAmp:    0.35,
            holdBobFreq:   0.045,
            shakeAmpX:     0.0,
            shakeAmpY:     0.0,
            shakeFreqX:    0.0,
            shakeFreqY:    0.0,
            tintHex:       '#4dff77'
        },
        mp: {
            entryScale:    0.74,
            popPeakScale:  1.10,
            restScale:     0.96,
            weightScale:   0.92,
            jumpScale:     0.90,
            holdBobAmp:    0.30,
            holdBobFreq:   0.045,
            shakeAmpX:     0.0,
            shakeAmpY:     0.0,
            shakeFreqX:    0.0,
            shakeFreqY:    0.0,
            tintHex:       '#55b8ff'
        },
        revive: {
            entryScale:    0.78,
            popPeakScale:  1.22,
            restScale:     1.06,
            weightScale:   1.10,
            jumpScale:     1.05,
            holdBobAmp:    0.45,
            holdBobFreq:   0.055,
            shakeAmpX:     0.0,
            shakeAmpY:     0.0,
            shakeFreqX:    0.0,
            shakeFreqY:    0.0,
            tintHex:       '#ffd940'
        }
    };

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
        // m7: combo is a timed damage chain, not per-target. Target
        // change does not reset it; only timer expiry / battle start.

        _comboState.totalDamage += dmg;
        _comboState.lastDamage = dmg;
        _comboState.hits += 1;
        _comboState.timer = COMBO_RESET_FRAMES;
        _comboState.active = true;
        _comboState.targetKey = key;
    }

    function onBattlerKO(target) {
        // m7: KO does not reset the combo chain (see addComboDamage).
        // Kept as a no-op API for BattleEngine's KO hook.
        if (!target) return;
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
            ctx.strokeStyle = 'rgba(38,43,68, 0.9)';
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

    function computeScaleAtProgress(progress, style, cfg) {
        var p = clamp01(progress);
        var rest = cfg.restScale;
        var peak = cfg.popPeakScale;

        if (p < JUMP_IN_END_RATIO) {
            var jt = easeOutQuart(p / JUMP_IN_END_RATIO);
            var startS = cfg.entryScale;
            // Smooth rise to peak near end of jump-in, then settle to rest
            if (jt < 0.75) {
                return startS + (peak - startS) * smoothStep(jt / 0.75);
            }
            return peak + (rest - peak) * smoothStep((jt - 0.75) / 0.25);
        }

        if (p <= HOLD_END_RATIO) {
            var ht = clamp01((p - HOLD_START_RATIO) / Math.max(0.01, HOLD_END_RATIO - HOLD_START_RATIO));
            var microBreath = Math.sin(ht * Math.PI) * (style === 'crit' ? 0.03 : 0.012);
            return rest + microBreath;
        }

        var ft = clamp01((p - HOLD_END_RATIO) / Math.max(0.01, 1 - HOLD_END_RATIO));
        return rest * (1 - 0.05 * smoothStep(ft));
    }

    function computeMultiHitSpread(hitIndex, totalHits) {
        var total = Math.max(1, Number(totalHits) || 1);
        var idx = Math.max(0, Number(hitIndex) || 0);
        if (total <= 1) {
            return {
                offsetX: 0,
                offsetY: 0,
                exitX: 0,
                exitUp: 0
            };
        }

        // Fan across left/right and stagger vertically so sequential hits stay distinct
        var centered = idx - (total - 1) * 0.5;
        var altSign = (idx % 2 === 0) ? -1 : 1;
        var tier = Math.floor(idx / 2) + 1;
        var jitterX = (Math.random() - 0.5) * MULTIHIT_JITTER_X;
        var jitterY = (Math.random() - 0.5) * MULTIHIT_JITTER_Y;

        return {
            offsetX: centered * MULTIHIT_OFFSET_X_STEP + altSign * 8 + jitterX,
            offsetY: idx * MULTIHIT_OFFSET_Y_STEP - tier * 4 + jitterY,
            exitX: altSign * Math.min(14, tier * MULTIHIT_EXIT_X_STEP),
            exitUp: Math.min(8, idx * MULTIHIT_EXIT_UP_STEP)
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
        this._hitExitX = 0;
        this._hitExitUp = 0;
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

    Sprite_DamagePopup.prototype.setup = function(x, y, amount, style, isHeal, delayFrames, extraOffsetX, extraOffsetY, spreadBias) {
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
        var spread = spreadBias || { offsetX: 0, offsetY: 0, exitX: 0, exitUp: 0 };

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
        this._baseX = x + (extraOffsetX || 0) + (spread.offsetX || 0);
        this._baseY = y + (extraOffsetY || 0) + (spread.offsetY || 0);
        this._hitExitX = spread.exitX || 0;
        this._hitExitUp = spread.exitUp || 0;
        this._totalWidth = totalW;
        this._delay = Math.max(0, Math.floor(delayFrames || 0));
        this._frame = 0;
        this._duration = TOTAL_DURATION_FRAMES;
        this._active = true;

        this.x = this._baseX + ENTRY_FROM_X * cfg.jumpScale;
        this.y = this._baseY + ENTRY_FROM_Y * cfg.jumpScale;
        this.scale.x = cfg.entryScale;
        this.scale.y = cfg.entryScale;
        this.opacity = 0;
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

        var scaleVal = computeScaleAtProgress(progress, this._style, cfg);
        this.scale.x = scaleVal;
        this.scale.y = scaleVal;

        // 1) Jump from bottom-left into anchor position
        var jumpT = easeOutQuart(Math.min(1, progress / JUMP_IN_END_RATIO));
        var jumpArch = Math.sin(jumpT * Math.PI) * ENTRY_ARC_LIFT * cfg.jumpScale;
        var posX = this._baseX + ENTRY_FROM_X * cfg.jumpScale * (1 - jumpT) + jumpArch * 0.35;
        var posY = this._baseY + ENTRY_FROM_Y * cfg.jumpScale * (1 - jumpT) - jumpArch;

        // 2) Brief hold still in place (with subtle weight settle)
        if (progress > HOLD_START_RATIO) {
            var holdSpan = Math.max(0.01, HOLD_END_RATIO - HOLD_START_RATIO);
            var holdFrac = clamp01((progress - HOLD_START_RATIO) / holdSpan);
            if (progress <= HOLD_END_RATIO && cfg.holdBobAmp > 0) {
                posY += Math.sin(holdFrac * Math.PI) * cfg.holdBobAmp;
            }
        }

        // 3) Slight almost-straight upward float after hold
        if (progress > HOLD_END_RATIO) {
            var floatSpan = Math.max(0.01, 1 - HOLD_END_RATIO);
            var floatT = easeInOutSine((progress - HOLD_END_RATIO) / floatSpan);
            var upDist = (EXIT_FLOAT_UP + this._hitExitUp) * cfg.weightScale;
            posY -= upDist * floatT;
            posX += (EXIT_DRIFT_X + this._hitExitX) * floatT;
        }

        // Weight tremor on landing / crit impact (damped smoothly)
        var shakeX = 0;
        var shakeY = 0;
        if (cfg.shakeAmpX > 0 || cfg.shakeAmpY > 0) {
            var impactCenter = JUMP_IN_END_RATIO;
            var distFromImpact = Math.abs(progress - impactCenter);
            var windowHalf = this._style === 'crit' ? 0.22 : 0.14;
            if (distFromImpact < windowHalf) {
                var env = Math.cos((distFromImpact / windowHalf) * Math.PI * 0.5);
                shakeX = Math.sin(this._frame * cfg.shakeFreqX) * cfg.shakeAmpX * env;
                shakeY = Math.cos(this._frame * cfg.shakeFreqY) * cfg.shakeAmpY * env;
            }
        }

        this.x = posX + shakeX;
        this.y = posY + shakeY;

        // Fade in during jump-in, stay solid across hold, fade out smoothly near end
        var alpha = 255;
        if (progress < JUMP_IN_END_RATIO) {
            var inT = smoothStep(progress / Math.max(0.01, JUMP_IN_END_RATIO * 0.85));
            alpha = Math.round(255 * inT);
        } else if (progress > FADE_OUT_START_RATIO) {
            var outT = clamp01((progress - FADE_OUT_START_RATIO) / Math.max(0.01, 1 - FADE_OUT_START_RATIO));
            alpha = Math.round(255 * (1 - easeInCubic(outT)));
        }
        this.opacity = Math.max(0, Math.min(255, alpha));

        if (this._frame >= this._duration) {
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
        // m7: pool exhausted - recycle the oldest popup (largest
        // elapsed frame; delayed popups count as youngest), not
        // pool[0] which may have just spawned.
        var oldest = this._damagePopupPool[0];
        var oldestAge = -1;
        for (var j = 0; j < this._damagePopupPool.length; j++) {
            var cand = this._damagePopupPool[j];
            var age = (cand._delay > 0) ? -cand._delay : (cand._frame || 0);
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
            return { x: Graphics.width * 0.5, y: Graphics.height * 0.4 };
        }
        var fh = (sp._frame && sp._frame.height) ? sp._frame.height : 64;
        var scaleY = Math.abs(sp.scale.y || 1);
        var topY = sp.y - fh * scaleY;
        var offsetY = (target && target.isEnemy && target.isEnemy())
            ? ENEMY_POPUP_OFFSET_Y : POPUP_OFFSET_Y;
        return {
            x: sp.x,
            y: topY - offsetY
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
        var jitterX = (Math.random() - 0.5) * 10;
        var jitterY = (Math.random() - 0.5) * 8;
        return {
            delay: isMultiHit ? 0 : (idx * AOE_DELAY_STEP),
            dx: isMultiHit ? 0 : (sign * tier * AOE_OFFSET_X_STEP + jitterX),
            dy: isMultiHit ? 0 : (idx * AOE_OFFSET_Y_STEP * 0.5 + jitterY)
        };
    };

    Scene_Battle.prototype.spawnDamagePopup = function(target, amount, style, isHeal, extraDelay, hitIndex, totalHits) {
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
        var cascade = this._computeCascadeOffsets(hTotal);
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
            spreadBias
        );
    };

    var _BD_Scene_Battle_applyDamage = Scene_Battle.prototype.applyDamage;
    Scene_Battle.prototype.applyDamage = function(attacker, target, damage, style, hitIndex, totalHits, action) {
        var resolvedStyle = style || (window.BattleEngine && BattleEngine.rollDamageStyle
            ? BattleEngine.rollDamageStyle(attacker, target)
            : 'hit');
        if (typeof _BD_Scene_Battle_applyDamage === 'function') {
            _BD_Scene_Battle_applyDamage.call(this, attacker, target, damage, resolvedStyle, hitIndex, totalHits, action);
        }
        if (target && damage != null) {
            var popupStyle = resolvedStyle;
            var actObj = null;
            if (action && action.type === 'skill' && action.skillId) actObj = $dataSkills[action.skillId];
            else if (action && action.type === 'item' && action.itemId) actObj = $dataItems[action.itemId];
            if (actObj && actObj.damage &&
                    (actObj.damage.type === 2 || actObj.damage.type === 6)) {
                popupStyle = 'mp';
            }
            this.spawnDamagePopup(target, damage, popupStyle, false, 0, hitIndex, totalHits);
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
                        // Mana gain numbers hidden (OP order 2026-12-22).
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
        this._recentPopupKeys = {};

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
            // Mana gain numbers hidden (OP order 2026-12-22): only MP
            // loss (negative amount) still shows a numeric popup.
            if (Number(amount) > 0) return;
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