/*:
 * @plugindesc v1.1 Enemy HP hearts & status icon strip. Requires BattleEngine.
 * @author
 *
 * @param Heart Directory
 * @desc Folder containing heart sprite files.
 * @default img/battle/
 *
 * @param Full Heart File
 * @desc Full heart PNG filename (no extension). White fill + black outline (tinted at runtime).
 * @default heart_full
 *
 * @param Half Heart File
 * @desc Half heart PNG filename. Left-half white, right-half transparent, black outline.
 * @default heart_half
 *
 * @param Empty Heart File
 * @desc Empty heart PNG filename. Grey fill + black outline (never tinted).
 * @default heart_empty
 *
 * @param Normalize Base
 * @desc Force-normalize heart PNGs to white/black before tinting. Enable if PNGs are pre-colored. Disable if PNGs are already white.
 * @default true
 *
 * @param Heart Size
 * @desc Width/height of each heart in pixels.
 * @default 12
 *
 * @param Heart Gap
 * @desc Horizontal gap between hearts in pixels.
 * @default 2
 *
 * @param Hearts Y Offset
 * @desc Distance below enemy feet to draw the hearts row (above the gauge).
 * @default 3
 *
 * @help
 * BattleEnemyHealth.js (v1.1)
 * ===========================
 * Enemy HP hearts & active status icons.
 * Requires BattleEngine. Load AFTER BattleEngine.
 *
 * ENEMY HP MODEL
 * --------------
 *   Full heart  = 10 HP     Half heart = 5 HP     Empty = 0 HP
 *   Max 8 hearts per layer
 *   Layer 0: 0–80 HP (red)
 *   Layer 1: 81–160 HP (yellow)
 *   Layer 2: 161–240 HP (fuchsia)
 *
 *   Only the topmost non-empty layer is visible (overlaid display).
 *   When the top layer depletes, the layer below takes over.
 *
 * ROUNDING
 * --------
 *   HP rounds to nearest 5. HP 161 -> 160. HP 3 -> 5 (alive min). Dead = hidden.
 */
(function() {
    'use strict';

    var params = PluginManager.parameters('BattleEnemyHealth');
    var HEART_DIR       = String(params['Heart Directory']     || 'img/battle/');
    var FULL_FILE       = String(params['Full Heart File']     || 'heart_full');
    var HALF_FILE       = String(params['Half Heart File']     || 'heart_half');
    var EMPTY_FILE      = String(params['Empty Heart File']    || 'heart_empty');
    var NORMALIZE_BASE  = String(params['Normalize Base']      || 'true') === 'true';
    var HEART_SIZE      = Number(params['Heart Size']          || 12);
    var HEART_GAP       = Number(params['Heart Gap']           || 2);
    var HEARTS_Y_OFFSET = Number(params['Hearts Y Offset']     || 3);

    var LAYER_COLORS = [
        '#e02020',  // 0: Red     (0–80 HP)
        '#f0e020',  // 1: Yellow  (81–160 HP)
        '#e020a0',  // 2: Fuchsia (161–240 HP)
        '#f08020',  // 3: Orange
        '#a020e0',  // 4: Magenta
        '#2060e0',  // 5: Blue
        '#f080c0',  // 6: Pink
        '#20a020',  // 7: Green
        '#a0e020'   // 8: Lime
    ];
    var MAX_HEARTS   = 8;
    var HP_PER_HEART = 10;
    var HP_PER_LAYER = MAX_HEARTS * HP_PER_HEART;  // 80
    var SLOT_SPAN    = MAX_HEARTS * HEART_SIZE + (MAX_HEARTS - 1) * HEART_GAP;

    var BASE_FULL  = ImageManager.loadBitmap(HEART_DIR, FULL_FILE);
    var BASE_HALF  = ImageManager.loadBitmap(HEART_DIR, HALF_FILE);
    var BASE_EMPTY = ImageManager.loadBitmap(HEART_DIR, EMPTY_FILE);

    var TINTED_CACHE = {};

    // ================================================================
    // Customization — Enemy HP Motion, Trailing & Low-HP Pulse
    // ================================================================
    var HP_LERP_SPEED        = 0.18;
    var HP_TRAIL_LERP_SPEED  = 0.06;
    var HP_TRAIL_HOLD_FRAMES = 14;
    var HP_TRAIL_OPACITY     = 130;
    var LOW_HP_THRESHOLD     = 0.3;
    var LOW_HP_PULSE_SPEED   = 0.14;
    var LOW_HP_OPACITY_DELTA = 95;
    var HP_RATIO_EPSILON     = 0.001;
    var HEARTS_DEATH_FADE_FRAMES = 26;
    var HEARTS_DEATH_FADE_DRIFT  = 0.35;

    var ENEMY_STATUS_ICON_SIZE = 16;
    var ENEMY_STATUS_ICON_GAP  = 2;
    var ENEMY_STATUS_OFFSET_Y  = 2;
    var ENEMY_STATUS_MAX_ICONS = 8;

    var HEART_WAVE_SPEED      = 0.02;
    var HEART_WAVE_SPREAD     = 1.15;
    var HEART_WAVE_WINDOW     = 2.6;
    var HEART_PULSE_SCALE_UP  = 0.18;
    var HEART_PULSE_SCALE_DN  = 0.08;
    var HEART_LOW_SHAKE_AMP_X = 1.8;
    var HEART_LOW_SHAKE_AMP_Y = 1.4;

    // ================================================================
    // Normalization + Tinting
    // ================================================================
    var _normalizedCache = {};

    function normalizeToWhite(srcBmp, key) {
        if (!NORMALIZE_BASE) return srcBmp;
        if (_normalizedCache[key]) return _normalizedCache[key];
        var w = srcBmp.width, h = srcBmp.height;
        if (w === 0 || h === 0) return srcBmp;
        var bmp = new Bitmap(w, h);
        var ctx = bmp._context;
        ctx.drawImage(srcBmp._canvas, 0, 0);
        try {
            var imageData = ctx.getImageData(0, 0, w, h);
            var data = imageData.data;
            for (var i = 0; i < data.length; i += 4) {
                if (data[i + 3] === 0) continue;
                var lum = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
                var v = lum > 100 ? 255 : 0;
                data[i]     = v;
                data[i + 1] = v;
                data[i + 2] = v;
            }
            ctx.putImageData(imageData, 0, 0);
        } catch (e) {
            console.warn('[BattleEnemyHealth] normalizeToWhite failed:', e.message);
        }
        bmp._setDirty();
        _normalizedCache[key] = bmp;
        return bmp;
    }

    function tintBitmap(srcBmp, color) {
        var w = srcBmp.width, h = srcBmp.height;
        if (w === 0 || h === 0) return srcBmp;
        var bmp = new Bitmap(w, h);
        var ctx = bmp._context;
        ctx.drawImage(srcBmp._canvas, 0, 0);
        ctx.globalCompositeOperation = 'multiply';
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, w, h);
        ctx.globalCompositeOperation = 'destination-in';
        ctx.drawImage(srcBmp._canvas, 0, 0);
        ctx.globalCompositeOperation = 'source-over';
        bmp._setDirty();
        return bmp;
    }

    function compositeHalf(emptyBmp, halfBmp, color) {
        var w = halfBmp.width, h = halfBmp.height;
        if (w === 0 || h === 0) return emptyBmp;
        var bmp = new Bitmap(w, h);
        var ctx = bmp._context;
        ctx.drawImage(emptyBmp._canvas, 0, 0);
        var tinted = tintBitmap(halfBmp, color);
        ctx.drawImage(tinted._canvas, 0, 0);
        bmp._setDirty();
        return bmp;
    }

    function buildPlaceholder(state) {
        var bmp = new Bitmap(HEART_SIZE, HEART_SIZE);
        var ctx = bmp._context;
        var i = 1, w = HEART_SIZE - 2, h = HEART_SIZE - 2;
        if (state === 'empty') {
            ctx.fillStyle = 'rgba(80,80,80,0.85)';
            ctx.fillRect(i, i, w, h);
        } else if (state === 'full') {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(i, i, w, h);
        } else {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(i, i, Math.ceil(w / 2), h);
        }
        bmp._setDirty();
        return bmp;
    }

    function getHeartBitmap(color, state) {
        var key = color + '|' + state;
        var ready = BASE_FULL.isReady() && BASE_HALF.isReady() && BASE_EMPTY.isReady();
        if (ready && TINTED_CACHE[key]) return TINTED_CACHE[key];

        var bmp;
        if (ready) {
            var full  = normalizeToWhite(BASE_FULL,  'full');
            var half  = normalizeToWhite(BASE_HALF,  'half');
            var empty = normalizeToWhite(BASE_EMPTY, 'empty');
            if (state === 'empty')      bmp = empty;
            else if (state === 'full')  bmp = tintBitmap(full, color);
            else                        bmp = compositeHalf(empty, half, color);
            TINTED_CACHE[key] = bmp;
        } else {
            var ph = buildPlaceholder(state);
            bmp = (state === 'empty') ? ph : tintBitmap(ph, color);
        }
        return bmp;
    }

    // ================================================================
    // Sprite_EnemyHearts
    // ================================================================
    function Sprite_EnemyHearts() { this.initialize.apply(this, arguments); }
    Sprite_EnemyHearts.prototype = Object.create(Sprite.prototype);
    Sprite_EnemyHearts.prototype.constructor = Sprite_EnemyHearts;

    Sprite_EnemyHearts.prototype.initialize = function(battler, battlerSprite) {
        Sprite.prototype.initialize.call(this);
        this._battler = battler;
        this._battlerSprite = battlerSprite;
        this.anchor.x = 0;
        this.anchor.y = 0;

        var initRatio = this._targetRatio();
        this._displayRatio = initRatio;
        this._trailRatio = initRatio;
        this._trailHoldTimer = 0;
        this._pulseFrame = 0;
        this._wavePhase = 0;
        this._lastRenderedKey = '';
        this._activeHeartCount = 0;
        this._heartBasePositions = [];

        this._trailSprite = new Sprite(new Bitmap(SLOT_SPAN, HEART_SIZE));
        this._trailSprite.opacity = HP_TRAIL_OPACITY;
        this._trailSprite.visible = false;
        this.addChild(this._trailSprite);

        this._heartSprites = [];
        for (var i = 0; i < MAX_HEARTS; i++) {
            var hSpr = new Sprite(new Bitmap(HEART_SIZE, HEART_SIZE));
            hSpr.anchor.x = 0.5;
            hSpr.anchor.y = 0.5;
            hSpr.visible = false;
            this._heartSprites.push(hSpr);
            this.addChild(hSpr);
        }

        this._statusSprite = new Sprite(new Bitmap(SLOT_SPAN, ENEMY_STATUS_ICON_SIZE));
        this._statusSprite.x = 0;
        this._statusSprite.y = -(ENEMY_STATUS_ICON_SIZE + ENEMY_STATUS_OFFSET_Y);
        this.addChild(this._statusSprite);
        this._lastStatusKey = '';

        this._redraw();
    };

    Sprite_EnemyHearts.prototype._renderHeartsToSprites = function(roundedHP, layers) {
        this._heartBasePositions = [];
        this._activeHeartCount = 0;

        for (var i = 0; i < MAX_HEARTS; i++) {
            this._heartSprites[i].visible = false;
            this._heartSprites[i].bitmap.clear();
        }

        if (roundedHP <= 0 || layers.length === 0) {
            for (var c = 0; c < MAX_HEARTS; c++) {
                this._heartSprites[c].bitmap._setDirty();
            }
            return;
        }

        var visIdx = 0;
        for (var l = layers.length - 1; l >= 0; l--) {
            if (roundedHP - layers[l].layerIndex * HP_PER_LAYER > 0) {
                visIdx = l;
                break;
            }
        }
        var layer = layers[visIdx];
        var layerHP = Math.max(0, roundedHP - layer.layerIndex * HP_PER_LAYER);

        var layerSpan = layer.maxHearts * HEART_SIZE + (layer.maxHearts - 1) * HEART_GAP;
        var startX = Math.floor((SLOT_SPAN - layerSpan) / 2);
        this._activeHeartCount = layer.maxHearts;

        for (var h = 0; h < layer.maxHearts; h++) {
            var heartHP = Math.max(0, Math.min(HP_PER_HEART, layerHP - h * HP_PER_HEART));
            var state = heartHP >= HP_PER_HEART ? 'full' : (heartHP >= 5 ? 'half' : 'empty');
            var heartBmp = getHeartBitmap(layer.color, state);

            var hSpr = this._heartSprites[h];
            var bmp = hSpr.bitmap;
            if (heartBmp && heartBmp.isReady()) {
                bmp.blt(heartBmp, 0, 0, HEART_SIZE, HEART_SIZE, 0, 0, HEART_SIZE, HEART_SIZE);
            }
            bmp._setDirty();

            var cx = startX + h * (HEART_SIZE + HEART_GAP) + HEART_SIZE * 0.5;
            var cy = HEART_SIZE * 0.5;
            this._heartBasePositions.push({ x: cx, y: cy });
            hSpr.x = cx;
            hSpr.y = cy;
            hSpr.visible = true;
        }
    };

    Sprite_EnemyHearts.prototype._targetRatio = function() {
        if (!this._battler || this._battler.isDead() || this._battler.mhp <= 0) return 0;
        return Math.max(0, Math.min(1, this._battler.hp / this._battler.mhp));
    };

    Sprite_EnemyHearts.prototype._layers = function() {
        var maxHP = this._battler.mhp;
        var out = [];
        for (var L = 0; L < 3; L++) {
            var cap = Math.min(MAX_HEARTS, Math.max(0, Math.ceil((maxHP - L * HP_PER_LAYER) / HP_PER_HEART)));
            if (cap > 0) out.push({ layerIndex: L, maxHearts: cap, color: LAYER_COLORS[L] });
        }
        return out;
    };

    Sprite_EnemyHearts.prototype._refreshStatusIcons = function() {
        if (!this._statusSprite || !this._statusSprite.bitmap) return;
        if (!this._battler || !this._battler.isAlive()) {
            if (this._lastStatusKey !== '') {
                this._lastStatusKey = '';
                this._statusSprite.bitmap.clear();
                this._statusSprite.bitmap._setDirty();
            }
            return;
        }

        var states = this._battler.states ? this._battler.states() : [];
        var iconStates = [];
        for (var i = 0; i < states.length && iconStates.length < ENEMY_STATUS_MAX_ICONS; i++) {
            var st = states[i];
            if (st && st.iconIndex > 0) {
                iconStates.push(st.iconIndex);
            }
        }

        var key = iconStates.join(',');
        if (key === this._lastStatusKey) return;
        this._lastStatusKey = key;

        var bmp = this._statusSprite.bitmap;
        bmp.clear();

        var iconSet = ImageManager.loadSystem('IconSet');
        if (!iconSet || !iconSet.isReady()) {
            this._lastStatusKey = '';
            return;
        }

        for (var j = 0; j < iconStates.length; j++) {
            var iconIndex = iconStates[j];
            var sx = (iconIndex % 16) * 32;
            var sy = Math.floor(iconIndex / 16) * 32;
            var dx = j * (ENEMY_STATUS_ICON_SIZE + ENEMY_STATUS_ICON_GAP);
            bmp.blt(iconSet, sx, sy, 32, 32, dx, 0, ENEMY_STATUS_ICON_SIZE, ENEMY_STATUS_ICON_SIZE);
        }

        bmp._setDirty();
    };

    Sprite_EnemyHearts.prototype._roundedHPFromRatio = function(ratio) {
        if (!this._battler || this._battler.isDead() || ratio <= 0) return 0;
        var approxHP = ratio * this._battler.mhp;
        var r = Math.round(approxHP / 5) * 5;
        return Math.max(5, Math.min(240, r));
    };

    Sprite_EnemyHearts.prototype._renderHeartsToBitmap = function(targetBmp, roundedHP, layers) {
        var ctx = targetBmp._context;
        targetBmp.clear();
        if (roundedHP <= 0 || layers.length === 0) {
            targetBmp._setDirty();
            return;
        }

        var visIdx = 0;
        for (var i = layers.length - 1; i >= 0; i--) {
            if (roundedHP - layers[i].layerIndex * HP_PER_LAYER > 0) {
                visIdx = i;
                break;
            }
        }
        var layer = layers[visIdx];
        var layerHP = Math.max(0, roundedHP - layer.layerIndex * HP_PER_LAYER);

        var layerSpan = layer.maxHearts * HEART_SIZE + (layer.maxHearts - 1) * HEART_GAP;
        var startX = Math.floor((SLOT_SPAN - layerSpan) / 2);

        for (var h = 0; h < layer.maxHearts; h++) {
            var heartHP = Math.max(0, Math.min(HP_PER_HEART, layerHP - h * HP_PER_HEART));
            var state = heartHP >= HP_PER_HEART ? 'full' : (heartHP >= 5 ? 'half' : 'empty');
            var heartBmp = getHeartBitmap(layer.color, state);
            if (heartBmp && heartBmp.isReady()) {
                var hx = startX + h * (HEART_SIZE + HEART_GAP);
                ctx.drawImage(heartBmp._canvas, 0, 0, HEART_SIZE, HEART_SIZE, hx, 0, HEART_SIZE, HEART_SIZE);
            }
        }
        targetBmp._setDirty();
    };

    Sprite_EnemyHearts.prototype._redraw = function() {
        if (this._battler.isDead() || this._displayRatio <= 0) {
            this._lastRenderedKey = null;
            this._activeHeartCount = 0;
            this._heartBasePositions = [];
            for (var i = 0; i < MAX_HEARTS; i++) {
                this._heartSprites[i].visible = false;
            }
            this._trailSprite.visible = false;
            return;
        }

        var layers = this._layers();
        var dispRounded = this._roundedHPFromRatio(this._displayRatio);
        var trailRounded = this._roundedHPFromRatio(this._trailRatio);
        var key = this._battler.mhp + '|' + dispRounded + '|' + trailRounded;

        if (key === this._lastRenderedKey) return;
        this._lastRenderedKey = key;

        this._renderHeartsToSprites(dispRounded, layers);

        if (trailRounded > dispRounded) {
            this._renderHeartsToBitmap(this._trailSprite.bitmap, trailRounded, layers);
            this._trailSprite.visible = true;
        } else {
            this._trailSprite.visible = false;
        }
    };

    Sprite_EnemyHearts.prototype._updateHeartCascade = function(isLowHp) {
        var count = this._activeHeartCount || 0;
        if (count <= 0 || this._battler.isDead() || this._displayRatio <= 0) {
            for (var k = 0; k < MAX_HEARTS; k++) {
                this._heartSprites[k].scale.x = 1;
                this._heartSprites[k].scale.y = 1;
            }
            return;
        }

        var cycleSpan = (count - 1) * HEART_WAVE_SPREAD + HEART_WAVE_WINDOW + 1.0;
        this._wavePhase += HEART_WAVE_SPEED;
        if (this._wavePhase >= cycleSpan) {
            this._wavePhase -= cycleSpan;
        }

        for (var i = 0; i < MAX_HEARTS; i++) {
            var hSpr = this._heartSprites[i];
            var basePos = this._heartBasePositions[i];
            if (!hSpr || !basePos || i >= count) {
                if (hSpr) {
                    hSpr.scale.x = 1;
                    hSpr.scale.y = 1;
                }
                continue;
            }

            var heartTrigger = i * HEART_WAVE_SPREAD;
            var dist = this._wavePhase - heartTrigger;
            var activeEnv = 0;
            if (dist >= 0 && dist <= HEART_WAVE_WINDOW) {
                activeEnv = Math.sin((dist / HEART_WAVE_WINDOW) * Math.PI);
            }

            if (isLowHp) {
                var shakeMag = activeEnv;
                var jx = shakeMag > 0 ? Math.sin(this._wavePhase * 3.4 + i * 1.7) * HEART_LOW_SHAKE_AMP_X * shakeMag : 0;
                var jy = shakeMag > 0 ? Math.cos(this._wavePhase * 4.1 + i * 2.1) * HEART_LOW_SHAKE_AMP_Y * shakeMag : 0;
                hSpr.x = basePos.x + jx;
                hSpr.y = basePos.y + jy;
                hSpr.scale.x = 1;
                hSpr.scale.y = 1;
            } else {
                hSpr.x = basePos.x;
                hSpr.y = basePos.y;
                var scaleDelta = 0;
                if (activeEnv > 0) {
                    var curve = Math.sin((dist / HEART_WAVE_WINDOW) * Math.PI * 2);
                    scaleDelta = curve >= 0
                        ? curve * HEART_PULSE_SCALE_UP * activeEnv
                        : curve * HEART_PULSE_SCALE_DN * activeEnv;
                }
                var s = Math.max(0.5, 1 + scaleDelta);
                hSpr.scale.x = s;
                hSpr.scale.y = s;
            }
        }
    };

    Sprite_EnemyHearts.prototype.disposeHearts = function() {
        for (var i = 0; i < this._heartSprites.length; i++) {
            if (this._heartSprites[i] && this._heartSprites[i].bitmap) {
                if (this._heartSprites[i].bitmap.dispose) this._heartSprites[i].bitmap.dispose();
            }
        }
        if (this._trailSprite && this._trailSprite.bitmap) {
            if (this._trailSprite.bitmap.dispose) this._trailSprite.bitmap.dispose();
        }
        if (this._statusSprite && this._statusSprite.bitmap) {
            if (this._statusSprite.bitmap.dispose) this._statusSprite.bitmap.dispose();
        }
        if (this.parent) {
            this.parent.removeChild(this);
        }
    };

    Sprite_EnemyHearts.prototype.update = function() {
        if (this._battler.isDead()) {
            this._deathFadeTimer = (this._deathFadeTimer || 0) + 1;
            var p = Math.min(1, this._deathFadeTimer / HEARTS_DEATH_FADE_FRAMES);
            this.opacity = Math.max(0, Math.round(255 * (1 - p)));
            this.y += HEARTS_DEATH_FADE_DRIFT;
            if (this._battlerSprite) {
                this.x = Math.round(this._battlerSprite.x - SLOT_SPAN / 2);
            }
            this.visible = this.opacity > 0;
            this._refreshStatusIcons();
            return;
        }
        this._deathFadeTimer = 0;

        var introReady = !BattleManager.isIntroRevealDone || BattleManager.isIntroRevealDone();
        if (!introReady) {
            this._introHudAlpha = 0;
            this.visible = false;
            return;
        }
        this._introHudAlpha = Math.min(255, (this._introHudAlpha || 0) + 12);
        this.opacity = Math.round(255 * (this._introHudAlpha / 255));
        Sprite.prototype.update.call(this);

        var introComplete = this._introHudAlpha >= 255;

        var targetRatio = this._targetRatio();
        var prevDisplay = this._displayRatio;
        var diff = targetRatio - this._displayRatio;

        if (Math.abs(diff) <= HP_RATIO_EPSILON) {
            this._displayRatio = targetRatio;
        } else {
            this._displayRatio += diff * HP_LERP_SPEED;
        }

        if (this._displayRatio < prevDisplay - HP_RATIO_EPSILON) {
            this._trailHoldTimer = HP_TRAIL_HOLD_FRAMES;
        } else if (this._displayRatio > this._trailRatio) {
            this._trailRatio = this._displayRatio;
            this._trailHoldTimer = 0;
        }

        if (this._trailHoldTimer > 0) {
            this._trailHoldTimer--;
        } else if (this._trailRatio > this._displayRatio) {
            var trailDiff = this._trailRatio - this._displayRatio;
            this._trailRatio = trailDiff <= HP_RATIO_EPSILON
                ? this._displayRatio
                : this._trailRatio - trailDiff * HP_TRAIL_LERP_SPEED;
        }

        var isLowHp = introComplete && targetRatio > 0 && targetRatio <= LOW_HP_THRESHOLD;
        if (isLowHp) {
            this._pulseFrame++;
            var wave = (Math.sin(this._pulseFrame * LOW_HP_PULSE_SPEED) + 1) * 0.5;
            this.opacity = Math.max(60, Math.min(255, Math.round(255 - wave * LOW_HP_OPACITY_DELTA)));
        } else {
            this._pulseFrame = 0;
            if (introComplete && this.opacity !== 255) {
                this.opacity = 255;
            }
        }

        this._redraw();
        this._updateHeartCascade(isLowHp);

        if (this._battlerSprite) {
            this.x = Math.round(this._battlerSprite.x - SLOT_SPAN / 2);
            this.y = Math.round(this._battlerSprite.y + HEARTS_Y_OFFSET);
            this.visible = this._battlerSprite.visible && this._battler.isAlive();
        }

        this._refreshStatusIcons();
    };

    // ================================================================
    // Scene Hook
    // ================================================================
    var _BEH_Scene_Battle_create = Scene_Battle.prototype.create;
    Scene_Battle.prototype.create = function() {
        _BEH_Scene_Battle_create.call(this);
        this._enemyHeartsSprites = [];
        var self = this;
        if (!this._battleField) return;
        $gameTroop.members().forEach(function(enemy) {
            var sp = self._spriteFor ? self._spriteFor(enemy) : null;
            if (sp) {
                var hearts = new Sprite_EnemyHearts(enemy, sp);
                self._battleField.addChild(hearts);
                self._enemyHeartsSprites.push(hearts);
            }
        });
    };

    var _BEH_Scene_Battle_terminate = Scene_Battle.prototype.terminate;
    Scene_Battle.prototype.terminate = function() {
        if (Array.isArray(this._enemyHeartsSprites)) {
            for (var i = 0; i < this._enemyHeartsSprites.length; i++) {
                if (this._enemyHeartsSprites[i] && this._enemyHeartsSprites[i].disposeHearts) {
                    this._enemyHeartsSprites[i].disposeHearts();
                }
            }
            this._enemyHeartsSprites = [];
        }
        _BEH_Scene_Battle_terminate.call(this);
    };

    window.Sprite_EnemyHearts = Sprite_EnemyHearts;
})();