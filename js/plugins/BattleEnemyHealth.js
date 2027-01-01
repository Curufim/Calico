/*:
 * @plugindesc v1.2.4 Enemy HP hearts, layer pips, exact target HP & status icon strip. Requires BattleEngine.
 * @author
 *
 * @param Heart Directory
 * @desc Folder containing heart sprite files.
 * @default img/battleui/
 *
 * @param Full Heart File
 * @desc Full heart PNG filename (no extension). Shaded fill + navy outline (tinted at runtime).
 * @default heart_full
 *
 * @param Half Heart File
 * @desc Half heart PNG filename. Left-half shaded fill, right-half empty/transparent, navy outline.
 * @default heart_half
 *
 * @param Empty Heart File
 * @desc Empty heart PNG filename. Slate fill + navy outline (never tinted).
 * @default heart_empty
 *
 * @param Normalize Base
 * @desc Convert colored heart shading to grayscale before multiply tinting. Navy outline and empty slate are preserved.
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
 * @default -4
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
 *   Layer 0: 0-80 HP (red)
 *   Layer 1: 81-160 HP (yellow)
 *   Layer 2: 161-240 HP (fuchsia)
 *   Layers continue past 240 (9 authored colors, then cycle);
 *   layer numeral/pips show depth. No HP cap (m6).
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

    function validateRequiredBattleHooks() {
        var errors = [];
        if (!window.BattleEngine ||
                typeof Scene_Battle === 'undefined' ||
                !Scene_Battle.prototype ||
                typeof Scene_Battle.prototype.create !== 'function' ||
                typeof Scene_Battle.prototype.terminate !== 'function') {
            errors.push('BattleEngine Scene_Battle hooks are unavailable');
        }
        if (!window.BattlePresentationSelector ||
                typeof BattlePresentationSelector.select !== 'function' ||
                typeof BattlePresentationSelector.dimming !== 'function' ||
                typeof BattlePresentationSelector.battler !== 'function' ||
                typeof BattlePresentationSelector.troopMembers !==
                    'function') {
            errors.push('BattlePresentationSelector is unavailable');
        }
        if (errors.length > 0) {
            throw new Error(
                '[BattleEnemyHealth] Required battle hooks failed:\n- ' +
                errors.join('\n- ')
            );
        }
    }

    validateRequiredBattleHooks();

    function battlerPresentation(battler) {
        return BattlePresentationSelector.battler(battler);
    }

    var params = PluginManager.parameters('BattleEnemyHealth');
    var HEART_DIR       = String(params['Heart Directory']     || 'img/battleui/');
    var FULL_FILE       = String(params['Full Heart File']     || 'heart_full');
    var HALF_FILE       = String(params['Half Heart File']     || 'heart_half');
    var EMPTY_FILE      = String(params['Empty Heart File']    || 'heart_empty');
    var NORMALIZE_BASE  = String(params['Normalize Base']      || 'true') === 'true';
    var HEART_SIZE      = Number(params['Heart Size']          || 12);
    var HEART_GAP       = Number(params['Heart Gap']           || 2);
    var HEARTS_Y_OFFSET = Number(params['Hearts Y Offset']     || -4);

    var LAYER_COLORS = [
        '#d0304d',  // 0: Red     (0–80 HP)
        '#f5a61b',  // 1: Yellow  (81–160 HP)
        '#c434cc',  // 2: Fuchsia (161–240 HP)
        '#ed5523',  // 3: Orange
        '#5135cb',  // 4: Magenta
        '#2b54d5',  // 5: Blue
        '#e68a9b',  // 6: Pink
        '#269a4e',  // 7: Green
        '#72e31d'   // 8: Lime
    ];
    var MAX_HEARTS   = 8;
    var HP_PER_HEART = 10;
    var HP_PER_LAYER = MAX_HEARTS * HP_PER_HEART;  // 80
    var SLOT_SPAN    = MAX_HEARTS * HEART_SIZE + (MAX_HEARTS - 1) * HEART_GAP;

    var BASE_FULL  = ImageManager.loadBitmap(HEART_DIR, FULL_FILE);
    var BASE_HALF  = ImageManager.loadBitmap(HEART_DIR, HALF_FILE);
    var BASE_EMPTY = ImageManager.loadBitmap(HEART_DIR, EMPTY_FILE);

    var TINTED_CACHE = {};
    var _sourceSignature = '';

    function sourceSignature() {
        return HEART_DIR + '|' + FULL_FILE + '|' + HALF_FILE + '|' +
            EMPTY_FILE + '|' + NORMALIZE_BASE;
    }

    function clearTintCacheIfSourceChanged() {
        var signature = sourceSignature();
        if (_sourceSignature === signature) return;
        _sourceSignature = signature;
        TINTED_CACHE = {};
        _normalizedCache = {};
    }

    // ================================================================
    // Customization — Enemy HP Motion, Trailing & Low-HP Pulse
    // ================================================================
    var HP_LERP_SPEED        = 0.18;
    var HP_TRAIL_LERP_SPEED  = 0.06;
    var HP_TRAIL_HOLD_FRAMES = 14;
    var HP_TRAIL_OPACITY     = 130;
    var HP_RATIO_EPSILON     = 0.001;
    var HEARTS_DEATH_FADE_FRAMES = 26;
    var HEARTS_DEATH_FADE_DRIFT  = 0.35;

    // 24x24 status icons (OP order), left-aligned row
    // starting at the roman-numeral/pip gauge left edge, bottom
    // edge ENEMY_STATUS_OFFSET_Y above the hearts row (action
    // gauge sits below the hearts, so no overlap either side).
    // N50/N51: cap 4 per page (span 4*24+3*2=102, inside the
    // 110 hearts span from a 0 left edge; the former cap-8 row
    // spanned 206 and clipped/overran). Overflow states
    // page-flip every ENEMY_STATUS_PAGE_FRAMES with a fade dip,
    // mirroring the party plate status paging (BattleUI cap 4,
    // 120f) so overflow is shown, never silently dropped.
    var ENEMY_STATUS_ICON_SIZE = 24;
    var ENEMY_STATUS_ICON_GAP  = 2;
    var ENEMY_STATUS_OFFSET_Y  = 2;
    var ENEMY_STATUS_MAX_ICONS = 4;
    var ENEMY_STATUS_PAGE_FRAMES = 120;
    var ENEMY_STATUS_ROW_W     = ENEMY_STATUS_MAX_ICONS * ENEMY_STATUS_ICON_SIZE +
        (ENEMY_STATUS_MAX_ICONS - 1) * ENEMY_STATUS_ICON_GAP;


    // Heartbeat cascade. Phase speed is 15% faster than the former
    // 0.02/frame wave. Each heart receives a primary swell, a brief
    // contraction, then a smaller secondary swell; raised-cosine
    // bumps keep velocity continuous at every join and at rest.
    // Low HP blends in over ~18f: 28% faster again, stronger beats,
    // and a small smooth sway instead of the former positional shake.
    var HEART_WAVE_SPEED          = 0.023;
    var HEART_WAVE_SPREAD         = 1.12;
    var HEART_WAVE_WINDOW         = 2.55;
    var HEART_WAVE_REST           = 0.95;
    var HEART_PULSE_PRIMARY       = 0.130;
    var HEART_PULSE_SECONDARY     = 0.055;
    var HEART_PULSE_CONTRACTION   = 0.030;
    var HEART_LOW_SPEED_MULT      = 1.28;
    var HEART_LOW_PRIMARY         = 0.180;
    var HEART_LOW_SECONDARY       = 0.085;
    var HEART_LOW_CONTRACTION     = 0.045;
    var HEART_LOW_BLEND_RATE      = 0.055;
    var HEART_LOW_SWAY_X          = 0.55;
    var HEART_LOW_LIFT_Y          = 0.30;

    function heartPulseBump(t, center, width) {
        var distance = (t - center) / (width * 0.5);
        if (distance <= -1 || distance >= 1) return 0;
        var raised = 0.5 + 0.5 * Math.cos(distance * Math.PI);
        return raised * raised;
    }

    function heartPulseValue(t, lowBlend) {
        var primary = HEART_PULSE_PRIMARY +
            (HEART_LOW_PRIMARY - HEART_PULSE_PRIMARY) * lowBlend;
        var secondary = HEART_PULSE_SECONDARY +
            (HEART_LOW_SECONDARY - HEART_PULSE_SECONDARY) * lowBlend;
        var contraction = HEART_PULSE_CONTRACTION +
            (HEART_LOW_CONTRACTION - HEART_PULSE_CONTRACTION) * lowBlend;
        return primary * heartPulseBump(t, 0.29, 0.54) -
            contraction * heartPulseBump(t, 0.53, 0.30) +
            secondary * heartPulseBump(t, 0.70, 0.34);
    }

    // ================================================================
    // Normalization + Tinting
    // ================================================================
    var _normalizedCache = {};

    function isPreservedHeartNeutral(r, g, b) {
        var lum = r * 0.299 + g * 0.587 + b * 0.114;
        // Navy outline (#262b44) and blue-slate empty fill are structural
        // colors, not layer shading. Preserve both through normalization
        // and tinting; authored neutral grays do not match this test.
        return b - r >= 25 && b >= g && lum < 140;
    }

    function normalizeToGrayscale(srcBmp, key) {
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
                if (isPreservedHeartNeutral(data[i], data[i + 1], data[i + 2])) {
                    continue;
                }
                // Preserve every authored shading step as grayscale.
                // Max-channel value keeps saturated red/orange/purple
                // steps distinct; the mild gamma lift prevents the
                // subsequent multiply from crushing the heart body.
                var peak = Math.max(data[i], data[i + 1], data[i + 2]);
                var value = Math.round(255 * Math.pow(peak / 255, 0.72));
                data[i] = value;
                data[i + 1] = value;
                data[i + 2] = value;
            }
            ctx.putImageData(imageData, 0, 0);
        } catch (e) {
            console.warn('[BattleEnemyHealth] normalizeToGrayscale failed:', e.message);
        }
        bmp._setDirty();
        _normalizedCache[key] = bmp;
        return bmp;
    }

    function parseHexColor(color) {
        var match = /^#([0-9a-f]{6})$/i.exec(String(color || ''));
        if (!match) return null;
        var value = parseInt(match[1], 16);
        return {
            r: (value >> 16) & 255,
            g: (value >> 8) & 255,
            b: value & 255
        };
    }

    function tintBitmap(srcBmp, color) {
        var w = srcBmp.width, h = srcBmp.height;
        if (w === 0 || h === 0) return srcBmp;
        var bmp = new Bitmap(w, h);
        var ctx = bmp._context;
        ctx.drawImage(srcBmp._canvas, 0, 0);
        var rgb = parseHexColor(color);
        if (rgb) {
            try {
                var imageData = ctx.getImageData(0, 0, w, h);
                var data = imageData.data;
                for (var i = 0; i < data.length; i += 4) {
                    if (data[i + 3] === 0) continue;
                    if (isPreservedHeartNeutral(
                            data[i], data[i + 1], data[i + 2])) {
                        continue;
                    }
                    // Grayscale multiply: authored highlight/body/shadow
                    // values scale the layer color instead of collapsing
                    // to one flat fill.
                    data[i] = Math.round(data[i] * rgb.r / 255);
                    data[i + 1] = Math.round(data[i + 1] * rgb.g / 255);
                    data[i + 2] = Math.round(data[i + 2] * rgb.b / 255);
                }
                ctx.putImageData(imageData, 0, 0);
                bmp._setDirty();
                return bmp;
            } catch (e) {
                console.warn('[BattleEnemyHealth] tintBitmap failed:', e.message);
            }
        }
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
            ctx.fillStyle = 'rgba(67,82,109,0.85)';
            ctx.fillRect(i, i, w, h);
        } else if (state === 'full') {
            ctx.fillStyle = '#f4f4f4';
            ctx.fillRect(i, i, w, h);
        } else {
            ctx.fillStyle = '#f4f4f4';
            ctx.fillRect(i, i, Math.ceil(w / 2), h);
        }
        bmp._setDirty();
        return bmp;
    }

    function getHeartBitmap(color, state) {
        var key = color + '|' + state;
        clearTintCacheIfSourceChanged();
        var ready = BASE_FULL.isReady() && BASE_HALF.isReady() && BASE_EMPTY.isReady();
        if (ready && TINTED_CACHE[key]) return TINTED_CACHE[key];

        var bmp;
        if (ready) {
            var full  = normalizeToGrayscale(BASE_FULL,  'full');
            var half  = normalizeToGrayscale(BASE_HALF,  'half');
            var empty = normalizeToGrayscale(BASE_EMPTY, 'empty');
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
        this._heartPulseLowBlend = 0;
        this._lastRenderedKey = '';
        this._activeHeartCount = 0;
        this._heartBasePositions = [];

        this._lastRoundedHP = this._roundedHPFromRatio(initRatio);
        this._heartAnimTimers = [];
        this._heartAnimKinds = [];
        for (var ai = 0; ai < MAX_HEARTS; ai++) {
            this._heartAnimTimers.push(0);
            this._heartAnimKinds.push('');
        }
        this._lastLayerKey = '';
        this._lastExactKey = '';

        this._shadowSprite = new Sprite(new Bitmap(SLOT_SPAN, HEART_SIZE));
        this._shadowSprite.x = 2;
        this._shadowSprite.y = 2;
        this._shadowSprite.opacity = 165;
        this.addChild(this._shadowSprite);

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
            var crack = new Sprite(new Bitmap(HEART_SIZE, HEART_SIZE));
            crack.anchor.x = 0.5;
            crack.anchor.y = 0.5;
            crack.visible = false;
            hSpr.addChild(crack);
            hSpr._crackSprite = crack;
            this._heartSprites.push(hSpr);
            this.addChild(hSpr);
        }

        this._statusSprite = new Sprite(new Bitmap(ENEMY_STATUS_ROW_W, ENEMY_STATUS_ICON_SIZE));
        this._statusSprite.x = 0; // set per-frame in _refreshStatusIcons
        this._statusSprite.y = -(ENEMY_STATUS_ICON_SIZE + ENEMY_STATUS_OFFSET_Y);
        this.addChild(this._statusSprite);
        this._lastStatusKey = '';
        this._statusIconCount = 0;
        this._statusPageCount = 1;

        this._layerSprite = new Sprite(new Bitmap(96, 14));
        this._layerSprite.anchor.x = 1;
        this._layerSprite.x = -4;
        this._layerSprite.y = -1;
        this.addChild(this._layerSprite);

        this._exactSprite = new Sprite(new Bitmap(64, 14));
        this._exactSprite.x = SLOT_SPAN - 64;
        this._exactSprite.y = -14;
        this._exactSprite.visible = false;
        this.addChild(this._exactSprite);

        this._targetTicks = new Sprite(new Bitmap(SLOT_SPAN + 8, HEART_SIZE + 8));
        this._targetTicks.x = -4;
        this._targetTicks.y = -4;
        this._targetTicks.visible = false;
        this._drawTargetTicks();
        this.addChild(this._targetTicks);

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

    Sprite_EnemyHearts.prototype._facts = function() {
        return battlerPresentation(this._battler);
    };

    Sprite_EnemyHearts.prototype._targetRatio = function(facts) {
        facts = facts || this._facts();
        return facts.dead ? 0 : facts.hpRatio;
    };

    Sprite_EnemyHearts.prototype._layers = function(facts) {
        facts = facts || this._facts();
        var maxHP = facts.mhp;
        var cacheKey = maxHP + '|' + HEART_SIZE + '|' + HEART_GAP +
            '|' + LAYER_COLORS.join(',');
        if (this._layerCacheKey === cacheKey && this._layerCache) {
            return this._layerCache;
        }
        var out = [];
        // m6: no 720 HP ceiling. Colors cycle after the authored
        // palette; numeral distinguishes cycled layers (S10: not
        // color alone).
        var layerCount = Math.max(0, Math.ceil(maxHP / HP_PER_LAYER));
        for (var L = 0; L < layerCount; L++) {
            var cap = Math.min(MAX_HEARTS, Math.max(0, Math.ceil((maxHP - L * HP_PER_LAYER) / HP_PER_HEART)));
            if (cap > 0) out.push({ layerIndex: L, maxHearts: cap,
                color: LAYER_COLORS[L % LAYER_COLORS.length] });
        }
        this._layerCacheKey = cacheKey;
        this._layerCache = out;
        return out;
    };

    // Left edge (hearts-local x) of the roman-numeral/pip gauge:
    // the layer label content ends 4px left of the hearts row and
    // extends left by its content width (see _refreshLayerLabel).
    // Single-layer enemies have no numeral gauge, so the status
    // row starts at the hearts row left edge instead.
    Sprite_EnemyHearts.prototype._statusRowLeftX = function(facts) {
        facts = facts || this._facts();
        var layers = this._layers(facts);
        if (layers.length === 0) return 0;
        // Display ratio, matching _refreshLayerLabel's rendered
        // gauge during HP lerp (settles to the target layer).
        var rounded = this._roundedHPFromRatio(
            this._displayRatio, facts);
        var layer = this._visibleLayer(rounded, layers) || layers[0];
        var layerSpan = layer.maxHearts * HEART_SIZE +
            (layer.maxHearts - 1) * HEART_GAP;
        var heartsStartX = Math.floor((SLOT_SPAN - layerSpan) / 2);
        if (layers.length <= 1) return heartsStartX;
        var current = layer.layerIndex + 1;
        var roman = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX'][current - 1] || String(current);
        var romanW = roman.length * 10;
        var pipCount = Math.min(layers.length, 9);
        var contentW = romanW + 2 + pipCount * 7;
        return heartsStartX - 4 - contentW;
    };

    Sprite_EnemyHearts.prototype._isBoss = function(facts) {
        return !!(facts || this._facts()).isBoss;
    };

    // Bosses keep the status row (OP order 2026-12-24) in the
    // regular slot above the hidden hearts/action gauge, but the
    // hearts, layer label, exact HP and ticks stay suppressed:
    // boss HP reads only from the BattleUI boss gauge + ??/??.
    Sprite_EnemyHearts.prototype._applyBossSuppression =
            function(facts) {
        if (!this._isBoss(facts)) return;
        this._shadowSprite.visible = false;
        this._trailSprite.visible = false;
        this._layerSprite.visible = false;
        this._exactSprite.visible = false;
        this._targetTicks.visible = false;
        for (var i = 0; i < this._heartSprites.length; i++) {
            this._heartSprites[i].visible = false;
        }
    };

    Sprite_EnemyHearts.prototype._refreshStatusIcons =
            function(facts) {
        if (!this._statusSprite || !this._statusSprite.bitmap) return;
        facts = facts || this._facts();
        // Boss: no layer gauge, so the row starts at the hearts
        // span left edge (aligned with the action gauge below).
        this._statusSprite.x = facts.isBoss ? 0 :
            this._statusRowLeftX(facts);
        if (!facts.alive) {
            this._statusIconCount = 0;
            this._statusPageCount = 1;
            this._statusSprite.opacity = 255;
            if (this._lastStatusKey !== '') {
                this._lastStatusKey = '';
                this._statusSprite.bitmap.clear();
                this._statusSprite.bitmap._setDirty();
            }
            return;
        }

        var allIcons = facts.statusIcons;
        this._statusIconCount = allIcons.length;
        var pageCount = Math.max(1,
            Math.ceil(allIcons.length / ENEMY_STATUS_MAX_ICONS));
        this._statusPageCount = pageCount;
        var page = pageCount > 1
            ? Math.floor(Graphics.frameCount /
                ENEMY_STATUS_PAGE_FRAMES) % pageCount
            : 0;
        // Page-flip dip (S1, no hard cut), same shape as the
        // party plate status row.
        if (pageCount > 1) {
            var flipPhase = Graphics.frameCount %
                ENEMY_STATUS_PAGE_FRAMES;
            var dip = Math.min(flipPhase,
                ENEMY_STATUS_PAGE_FRAMES - flipPhase);
            this._statusSprite.opacity = dip >= 8 ? 255
                : Math.round(40 + 215 * (dip / 8));
        } else {
            this._statusSprite.opacity = 255;
        }
        var iconStates = allIcons.slice(
            page * ENEMY_STATUS_MAX_ICONS,
            (page + 1) * ENEMY_STATUS_MAX_ICONS);

        var key = iconStates.join(',') + '|' + page + '/' + pageCount;
        if (key === this._lastStatusKey) return;

        var iconSet = ImageManager.loadSystem('IconSet');
        if (iconStates.length > 0 &&
                (!iconSet || !iconSet.isReady())) {
            // N51: do not latch the key (or clear) before the
            // sheet is ready; next frame retries the same page.
            return;
        }
        this._lastStatusKey = key;

        var bmp = this._statusSprite.bitmap;
        bmp.clear();

        for (var j = 0; j < iconStates.length; j++) {
            var iconIndex = iconStates[j];
            var sx = (iconIndex % 16) * 32;
            var sy = Math.floor(iconIndex / 16) * 32;
            // Left-aligned from the roman gauge left edge (sprite x),
            // 24x24 icon size (OP order).
            var dx = j * (ENEMY_STATUS_ICON_SIZE + ENEMY_STATUS_ICON_GAP);
            bmp.blt(iconSet, sx, sy, 32, 32, dx, 0, ENEMY_STATUS_ICON_SIZE, ENEMY_STATUS_ICON_SIZE);
        }

        bmp._setDirty();
    };

    Sprite_EnemyHearts.prototype._roundedHPFromRatio =
            function(ratio, facts) {
        facts = facts || this._facts();
        if (facts.dead || ratio <= 0) return 0;
        var approxHP = ratio * facts.mhp;
        var r = Math.round(approxHP / 5) * 5;
        return Math.max(5, Math.min(facts.mhp, r));
    };

    Sprite_EnemyHearts.prototype._renderHeartsToBitmap = function(targetBmp, roundedHP, layers, silhouette) {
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
                if (silhouette) {
                    ctx.save();
                    ctx.globalCompositeOperation = 'source-in';
                    ctx.fillStyle = '#262b44';
                    ctx.fillRect(hx, 0, HEART_SIZE, HEART_SIZE);
                    ctx.restore();
                }
            }
        }
        targetBmp._setDirty();
    };


    Sprite_EnemyHearts.prototype._drawTargetTicks = function() {
        var bmp = this._targetTicks.bitmap;
        var ctx = bmp._context;
        bmp.clear();
        ctx.save();
        ctx.strokeStyle = '#ec7389';
        ctx.lineWidth = 2;
        function corner(x, y, dx, dy) {
            ctx.beginPath();
            ctx.moveTo(x + dx * 10, y);
            ctx.lineTo(x, y);
            ctx.lineTo(x, y + dy * 6);
            ctx.stroke();
        }
        corner(1, 1, 1, 1);
        corner(SLOT_SPAN + 7, 1, -1, 1);
        corner(1, HEART_SIZE + 7, 1, -1);
        corner(SLOT_SPAN + 7, HEART_SIZE + 7, -1, -1);
        ctx.restore();
        bmp._setDirty();
    };

    Sprite_EnemyHearts.prototype._visibleLayer = function(roundedHP, layers) {
        var visIdx = 0;
        for (var i = layers.length - 1; i >= 0; i--) {
            if (roundedHP - layers[i].layerIndex * HP_PER_LAYER > 0) {
                visIdx = i;
                break;
            }
        }
        return layers[visIdx] || null;
    };

    Sprite_EnemyHearts.prototype._refreshLayerLabel = function(roundedHP, layers) {
        var layer = this._visibleLayer(roundedHP, layers);
        var totalLayers = layers.length;
        var current = layer ? layer.layerIndex + 1 : 0;
        // Surplus order left-to-right: numerals - diamonds - hearts.
        // Hearts span/gauge alignment unchanged; label extends left.
        var layerSpan = layer ? layer.maxHearts * HEART_SIZE +
            (layer.maxHearts - 1) * HEART_GAP : SLOT_SPAN;
        var heartsStartX = Math.floor((SLOT_SPAN - layerSpan) / 2);
        var key = current + '/' + totalLayers + '@' + heartsStartX;
        if (key === this._lastLayerKey) return;
        this._lastLayerKey = key;
        this._layerSprite.x = heartsStartX - 4;
        var bmp = this._layerSprite.bitmap;
        var ctx = bmp._context;
        bmp.clear();
        if (totalLayers > 1 && current > 0) {
            var roman = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX'][current - 1] || String(current);
            var romanW = roman.length * 10;
            // Pips beyond bitmap width would clip; numeral carries
            // exact depth, pips show at most the last 9 layers.
            var pipCount = Math.min(totalLayers, 9);
            var pipStart = totalLayers - pipCount;
            var contentW = romanW + 2 + pipCount * 7;
            var startX = bmp.width - contentW;
            bmp.fontSize = 10;
            bmp.textColor = '#f4f4f4';
            bmp.outlineColor = 'rgba(38,43,68,0.95)';
            bmp.outlineWidth = 3;
            bmp.drawText(roman, startX, 0, romanW + 4, 14, 'left');
            for (var pi = 0; pi < pipCount; pi++) {
                var i = pipStart + pi;
                var x = startX + romanW + 5 + pi * 7;
                var y = 7;
                ctx.save();
                ctx.beginPath();
                ctx.moveTo(x, y - 3);
                ctx.lineTo(x + 3, y);
                ctx.lineTo(x, y + 3);
                ctx.lineTo(x - 3, y);
                ctx.closePath();
                if (i < current) {
                    ctx.fillStyle = LAYER_COLORS[i % LAYER_COLORS.length];
                    ctx.fill();
                }
                ctx.strokeStyle = '#262b44';
                ctx.lineWidth = 1;
                ctx.stroke();
                ctx.restore();
            }
        }
        bmp._setDirty();
    };

    Sprite_EnemyHearts.prototype._isTargetedOrHovered = function(scene) {
        if (scene) {
            var targets = BattlePresentationSelector.dimming(scene)
                .targetSelection.selectedTargets;
            if (targets.indexOf(this._battler) >= 0) return true;
        }
        if (this._battlerSprite && typeof TouchInput !== 'undefined') {
            var tx = TouchInput.x;
            var ty = TouchInput.y;
            var sp = this._battlerSprite;
            var fw = (sp._frame && sp._frame.width) ? sp._frame.width * Math.abs(sp.scale.x || 1) : 64;
            var fh = (sp._frame && sp._frame.height) ? sp._frame.height * Math.abs(sp.scale.y || 1) : 64;
            return tx >= sp.x - fw / 2 - 8 && tx <= sp.x + fw / 2 + 8 &&
                ty >= sp.y - fh - 8 && ty <= sp.y + 24;
        }
        return false;
    };

    Sprite_EnemyHearts.prototype._refreshExactHp =
            function(show, facts) {
        facts = facts || this._facts();
        var key = show ? facts.hp + '/' + facts.mhp : '';
        this._exactSprite.visible = !!show;
        // N50: exact HP (x46..110) overlapped the status row
        // (y-26..-2) at 2+ icons. With icons present it rides
        // above the status row (y-40..-26, clear of the cast
        // icon top at hearts-local y-23); without icons it
        // keeps the y-14 slot. Travel eases (S1/P3), no snap.
        var exactTargetY = this._exactHpTargetY();
        this._exactSprite.y += (exactTargetY - this._exactSprite.y) * 0.35;
        if (Math.abs(exactTargetY - this._exactSprite.y) < 0.5) {
            this._exactSprite.y = exactTargetY;
        }
        if (key === this._lastExactKey) return;
        this._lastExactKey = key;
        var bmp = this._exactSprite.bitmap;
        bmp.clear();
        if (show) {
            bmp.fontSize = 10;
            bmp.textColor = '#f4f4f4';
            bmp.outlineColor = 'rgba(38,43,68,0.95)';
            bmp.outlineWidth = 3;
            bmp.drawText(key, 0, 0, 64, 14, 'right');
        }
        bmp._setDirty();
    };

    Sprite_EnemyHearts.prototype._exactHpTargetY = function() {
        var statusRowH = this._statusIconCount > 0
            ? ENEMY_STATUS_ICON_SIZE + ENEMY_STATUS_OFFSET_Y
            : 0;
        var exactH = 14;
        return -(statusRowH + exactH);
    };

    Sprite_EnemyHearts.prototype._triggerHeartAnimations = function(oldHp, newHp, layers) {
        if (oldHp === newHp) return;
        var kind = newHp < oldHp ? 'damage' : 'heal';
        var layer = this._visibleLayer(Math.max(oldHp, newHp), layers);
        if (!layer) return;
        var oldLayerHp = Math.max(0, oldHp - layer.layerIndex * HP_PER_LAYER);
        var newLayerHp = Math.max(0, newHp - layer.layerIndex * HP_PER_LAYER);
        var order = [];
        for (var h = 0; h < layer.maxHearts; h++) {
            var oldHeart = Math.max(0, Math.min(HP_PER_HEART, oldLayerHp - h * HP_PER_HEART));
            var newHeart = Math.max(0, Math.min(HP_PER_HEART, newLayerHp - h * HP_PER_HEART));
            if (oldHeart !== newHeart) order.push(h);
        }
        if (kind === 'damage') order.reverse();
        var self = this;
        order.forEach(function(h, i) {
            self._heartAnimKinds[h] = kind;
            self._heartAnimTimers[h] = 18 + i * 3;
            var crack = self._heartSprites[h]._crackSprite;
            if (crack) {
                var bmp = crack.bitmap;
                var ctx = bmp._context;
                bmp.clear();
                if (kind === 'damage') {
                    ctx.save();
                    ctx.strokeStyle = '#f4f4f4';
                    ctx.lineWidth = 2;
                    ctx.beginPath();
                    ctx.moveTo(6, 1);
                    ctx.lineTo(5, 5);
                    ctx.lineTo(8, 7);
                    ctx.lineTo(6, 11);
                    ctx.stroke();
                    ctx.strokeStyle = '#262b44';
                    ctx.lineWidth = 1;
                    ctx.beginPath();
                    ctx.moveTo(7, 1);
                    ctx.lineTo(6, 5);
                    ctx.lineTo(9, 7);
                    ctx.lineTo(7, 11);
                    ctx.stroke();
                    ctx.restore();
                }
                bmp._setDirty();
                crack.visible = kind === 'damage';
            }
        });
    };

    Sprite_EnemyHearts.prototype._redraw = function(facts) {
        facts = facts || this._facts();
        if (facts.dead || this._displayRatio <= 0) {
            this._lastRenderedKey = null;
            this._activeHeartCount = 0;
            this._heartBasePositions = [];
            for (var i = 0; i < MAX_HEARTS; i++) {
                this._heartSprites[i].visible = false;
            }
            this._trailSprite.visible = false;
            if (this._shadowSprite) this._shadowSprite.visible = false;
            return;
        }

        var layers = this._layers(facts);
        var dispRounded = this._roundedHPFromRatio(
            this._displayRatio, facts);
        var trailRounded = this._roundedHPFromRatio(
            this._trailRatio, facts);
        // N51: readiness in the render key. Before the heart
        // sheets load, placeholder squares render; without this
        // the key latched and placeholders stayed until HP
        // changed. The ready flip now forces one real redraw.
        var heartsReady = BASE_FULL.isReady() && BASE_HALF.isReady() &&
            BASE_EMPTY.isReady();
        var key = facts.mhp + '|' + dispRounded + '|' +
            trailRounded + '|' + (heartsReady ? 'ready' : 'loading');

        if (key === this._lastRenderedKey) return;
        this._lastRenderedKey = key;

        this._triggerHeartAnimations(this._lastRoundedHP, dispRounded, layers);
        this._lastRoundedHP = dispRounded;
        this._renderHeartsToSprites(dispRounded, layers);
        this._renderHeartsToBitmap(this._shadowSprite.bitmap, dispRounded, layers, true);
        this._shadowSprite.visible = true;
        this._refreshLayerLabel(dispRounded, layers);

        if (trailRounded > dispRounded) {
            this._renderHeartsToBitmap(this._trailSprite.bitmap, trailRounded, layers);
            this._trailSprite.visible = true;
        } else {
            this._trailSprite.visible = false;
        }
    };

    Sprite_EnemyHearts.prototype._updateHeartCascade =
            function(isLowHp, facts) {
        facts = facts || this._facts();
        var count = this._activeHeartCount || 0;
        if (count <= 0 || facts.dead || this._displayRatio <= 0) {
            this._heartPulseLowBlend = 0;
            for (var k = 0; k < MAX_HEARTS; k++) {
                this._heartSprites[k].scale.x = 1;
                this._heartSprites[k].scale.y = 1;
                var inactivePos = this._heartBasePositions[k];
                if (inactivePos) {
                    this._heartSprites[k].x = inactivePos.x;
                    this._heartSprites[k].y = inactivePos.y;
                }
            }
            return;
        }

        var lowTarget = isLowHp ? 1 : 0;
        this._heartPulseLowBlend +=
            (lowTarget - this._heartPulseLowBlend) * HEART_LOW_BLEND_RATE;
        if (Math.abs(lowTarget - this._heartPulseLowBlend) < 0.001) {
            this._heartPulseLowBlend = lowTarget;
        }
        var lowBlend = this._heartPulseLowBlend;

        var cycleSpan = (count - 1) * HEART_WAVE_SPREAD +
            HEART_WAVE_WINDOW + HEART_WAVE_REST;
        this._wavePhase += HEART_WAVE_SPEED *
            (1 + (HEART_LOW_SPEED_MULT - 1) * lowBlend);
        this._wavePhase %= cycleSpan;

        for (var i = 0; i < MAX_HEARTS; i++) {
            var hSpr = this._heartSprites[i];
            var basePos = this._heartBasePositions[i];
            if (!hSpr || !basePos || i >= count) {
                if (hSpr) {
                    hSpr.scale.x = 1;
                    hSpr.scale.y = 1;
                    if (basePos) {
                        hSpr.x = basePos.x;
                        hSpr.y = basePos.y;
                    }
                }
                continue;
            }

            var heartTrigger = i * HEART_WAVE_SPREAD;
            var dist = this._wavePhase - heartTrigger;
            var pulse = 0;
            var swayX = 0;
            var liftY = 0;
            if (dist >= 0 && dist <= HEART_WAVE_WINDOW) {
                var t = dist / HEART_WAVE_WINDOW;
                pulse = heartPulseValue(t, lowBlend);
                if (lowBlend > 0) {
                    var swayEnv = heartPulseBump(t, 0.50, 1.00);
                    swayX = Math.sin((t * 2 - 1) * Math.PI) *
                        HEART_LOW_SWAY_X * lowBlend * swayEnv;
                    liftY = heartPulseBump(t, 0.38, 0.62) *
                        HEART_LOW_LIFT_Y * lowBlend;
                }
            }

            hSpr.x = basePos.x + swayX;
            hSpr.y = basePos.y - liftY;
            var s = 1 + pulse;
            hSpr.scale.x = s;
            hSpr.scale.y = s;

            if (this._heartAnimTimers[i] > 0) {
                var animT = this._heartAnimTimers[i] / 18;
                var animWave = Math.sin(Math.max(0, Math.min(1, animT)) * Math.PI);
                if (this._heartAnimKinds[i] === 'damage') {
                    hSpr.tint = animWave > 0.45 ? 0xffffff : 0xf6b9c4;
                    hSpr.scale.x *= 1 - animWave * 0.18;
                    hSpr.scale.y *= 1 - animWave * 0.18;
                    if (hSpr._crackSprite) {
                        hSpr._crackSprite.visible = true;
                        hSpr._crackSprite.opacity = Math.round(255 * animT);
                    }
                } else if (this._heartAnimKinds[i] === 'heal') {
                    hSpr.tint = 0xcef9dd;
                    hSpr.scale.x *= 1 + animWave * 0.22;
                    hSpr.scale.y *= 1 + animWave * 0.22;
                    hSpr.y -= animWave * 2;
                }
                this._heartAnimTimers[i]--;
                if (this._heartAnimTimers[i] <= 0) {
                    hSpr.tint = 0xffffff;
                    if (hSpr._crackSprite) hSpr._crackSprite.visible = false;
                }
            } else {
                hSpr.tint = 0xffffff;
                if (hSpr._crackSprite) hSpr._crackSprite.visible = false;
            }
        }
    };

    Sprite_EnemyHearts.prototype.disposeHearts = function() {
        for (var i = 0; i < this._heartSprites.length; i++) {
            if (this._heartSprites[i] && this._heartSprites[i].bitmap) {
                if (this._heartSprites[i].bitmap.dispose) this._heartSprites[i].bitmap.dispose();
            }
            var crack = this._heartSprites[i]._crackSprite;
            if (crack && crack.bitmap && crack.bitmap.dispose) {
                crack.bitmap.dispose();
            }
        }
        if (this._trailSprite && this._trailSprite.bitmap) {
            if (this._trailSprite.bitmap.dispose) this._trailSprite.bitmap.dispose();
        }
        if (this._statusSprite && this._statusSprite.bitmap) {
            if (this._statusSprite.bitmap.dispose) this._statusSprite.bitmap.dispose();
        }
        [this._shadowSprite, this._layerSprite, this._exactSprite, this._targetTicks].forEach(function(sprite) {
            if (sprite && sprite.bitmap && sprite.bitmap.dispose) sprite.bitmap.dispose();
        });
        if (this.parent) {
            this.parent.removeChild(this);
        }
    };

    Sprite_EnemyHearts.prototype.update = function() {
        var facts = this._facts();
        if (facts.dead) {
            this._deathFadeTimer = (this._deathFadeTimer || 0) + 1;
            var p = Math.min(1, this._deathFadeTimer / HEARTS_DEATH_FADE_FRAMES);
            this.opacity = Math.max(0, Math.round(255 * (1 - p)));
            this.y += HEARTS_DEATH_FADE_DRIFT;
            if (this._battlerSprite) {
                this.x = Math.round(this._battlerSprite.x - SLOT_SPAN / 2);
            }
            this.visible = this.opacity > 0;
            this._refreshStatusIcons(facts);
            this._applyBossSuppression(facts);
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
        if (this._introHudAlpha < 255) {
            this.opacity = Math.round(255 * (this._introHudAlpha / 255));
        }
        Sprite.prototype.update.call(this);

        var introComplete = this._introHudAlpha >= 255;

        var targetRatio = this._targetRatio(facts);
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

        var isLowHp = introComplete && facts.lowHp;
        this._pulseFrame = isLowHp ? this._pulseFrame + 1 : 0;
        this._redraw(facts);
        this._updateHeartCascade(isLowHp, facts);

        var scene = (typeof SceneManager !== 'undefined') ? SceneManager._scene : null;
        var targeted = this._isTargetedOrHovered(scene);
        var isBoss = facts.isBoss;
        var dimCtx = window.BattleTargetDimContext ?
            window.BattleTargetDimContext(scene) : null;
        if (dimCtx && dimCtx.active &&
                window.BattleTargetDimParticipant &&
                window.BattleTargetDimParticipant(dimCtx, this._battler)) {
            targeted = true;
        }
        // OP order 2026-12-24: hearts (and the status/exact-HP
        // row riding with them) are never participant-dimmed;
        // only the battler sprite dims. Intro reveal alpha above
        // and the death fade are distinct and retained; authored
        // child opacities (shadow, trail, page-flip dip) stand.
        this.opacity = this._introHudAlpha;
        this._targetTicks.visible = false;
        this._refreshStatusIcons(facts);
        this._refreshExactHp(targeted && !isBoss, facts);
        this._applyBossSuppression(facts);

        if (this._battlerSprite) {
            this.x = Math.round(this._battlerSprite.x - SLOT_SPAN / 2);
            this.y = Math.round(this._battlerSprite.y + HEARTS_Y_OFFSET);
            // Boss container stays visible for the status row;
            // _applyBossSuppression hides the hearts themselves.
            this.visible = this._battlerSprite.visible && facts.alive;
        }
    };

    // ================================================================
    // Scene Hook
    // ================================================================
    var _BEH_Scene_Battle_create = Scene_Battle.prototype.create;
    Scene_Battle.prototype.create = function() {
        if (typeof _BEH_Scene_Battle_create === 'function') _BEH_Scene_Battle_create.call(this);
        this._enemyHeartsSprites = [];
        var self = this;
        if (!this._battleField) return;
        BattlePresentationSelector.troopMembers()
                .forEach(function(enemy) {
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
        if (typeof _BEH_Scene_Battle_terminate === 'function') _BEH_Scene_Battle_terminate.call(this);
    };

    window.Sprite_EnemyHearts = Sprite_EnemyHearts;
})();