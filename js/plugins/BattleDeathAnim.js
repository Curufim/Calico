/*:
 * @plugindesc v2.2 Polished battler death animations, gauge fade on KO, and battle intro slide-in. Requires BattleEngine.
 * @author
 *
 * @param Death Style
 * @desc Default death style: flash, sink, dissolve, glitch, shatter, implode, vaporize
 * @default shatter
 *
 * @param Death Duration
 * @desc Base duration of death animation in frames.
 * @default 120
 *
 * @param Start Anim Frames
 * @desc Frames for battlers to slide in at battle start.
 * @default 36
 *
 * @param Start Anim Offset
 * @desc Horizontal slide-in offset in pixels.
 * @default 120
 *
 * @param Shatter Count
 * @desc Number of pixel/shard particles spawned on shatter/dissolve/implode.
 * @default 52
 *
 * @param Shatter Gravity
 * @desc Gravity acceleration per frame for falling/shatter particles.
 * @default 0.16
 *
 * @param Shatter Speed
 * @desc Base outward or directional speed for particles.
 * @default 3.2
 *
 * @param Gauge Shatter Duration
 * @desc Duration in frames for enemy gauge fade on death.
 * @default 26
 *
 * @param Battle End Delay
 * @desc Extra frames after last death animation finishes before triggering endBattle.
 * @default 16
 *
 * @help
 * BattleDeathAnim.js (v2.0)
 * =========================
 * Handles battler battle-start slide-in and KO/death visual animations
 * while leaving CRT transitions to BattleCamera.js.
 *
 * v2.0 is a from-scratch rewrite of the effect layer, matched to the
 * current battle visuals: anticipation flash and desaturation, colored
 * diamond/triangle shards sampled from the battler sprite with spin,
 * ground bounce and fade, a feet ring pulse, and a soul diamond that
 * rises in the side color (red enemy, green ally, gold boss). Timing,
 * parameters, note tags and every integration point are unchanged
 * from v1.1.
 *
 * Enemy and boss deaths also release the soul_departure particle
 * preset (bright core light plus large rainbow motes carried up on
 * a breeze from the body center, no SE) starting just after the
 * anticipation flash. The death effect then stays alive until the
 * preset completes (240f), so the death_anim outro
 * and BattleEndScreen wait for the souls to finish; the shatter
 * itself keeps its original duration. Ally deaths do not release
 * souls. $nodeathanim skips the whole effect including souls.
 *
 * Note tags for enemies/actors:
 *   $deathanim:style      (flash, sink, dissolve, glitch, shatter, implode, vaporize)
 *   $deathduration:N      (override duration in frames)
 *   $nodeathanim          (skip custom death animation)
 */
(function() {
    'use strict';

    var params = PluginManager.parameters('BattleDeathAnim');
    var DEFAULT_STYLE        = String(params['Death Style'] || 'shatter').toLowerCase().trim();
    var DEFAULT_DURATION     = Math.max(12, Number(params['Death Duration'] || 120));
    var START_ANIM_FRAMES    = Math.max(1, Number(params['Start Anim Frames'] || 36));
    var START_ANIM_OFFSET    = Number(params['Start Anim Offset'] || 120);
    var SHATTER_COUNT        = Math.max(8, Math.min(140, Number(params['Shatter Count'] || 52)));
    var SHATTER_GRAVITY      = Number(params['Shatter Gravity'] != null ? params['Shatter Gravity'] : 0.16);
    var SHATTER_SPEED        = Math.max(0.2, Number(params['Shatter Speed'] || 3.2));
    var GAUGE_SHATTER_DUR    = Math.max(8, Number(params['Gauge Shatter Duration'] || 26));
    var BATTLE_END_DELAY     = Math.max(0, Number(params['Battle End Delay'] || 16));

    // Soul departure (ParticlePresets.soul_departure): enemy/boss only,
    // starts after anticipation, holds the outro until complete.
    var SOUL_START_FRAME = 18;
    var _soulTagCounter = 0;
    function soulDepartureFrames() {
        return (window.ParticlePresets &&
            window.ParticlePresets.SOUL_DEPARTURE_FRAMES) || 240;
    }

    var VALID_STYLES = ['flash', 'sink', 'dissolve', 'glitch', 'shatter', 'implode', 'vaporize'];

    // Side colors follow the target-snake semantics: red enemy,
    // green ally; gold marks a boss, matching the TP rarity accent.
    var COLOR_ENEMY = '#e83a4e';
    var COLOR_ALLY  = '#3fd96b';
    var COLOR_BOSS  = '#f2b01e';

    // Style SE pairing (S9). Names verified present in audio/se.
    var STYLE_SE = {
        flash:    { name: 'Flash1',    volume: 45, pitch: 100 },
        sink:     { name: 'Fall',      volume: 45, pitch: 90 },
        dissolve: { name: 'Darkness2', volume: 45, pitch: 100 },
        glitch:   { name: 'Crash',     volume: 38, pitch: 125 },
        shatter:  { name: 'Break',     volume: 55, pitch: 100 },
        implode:  { name: 'Break',     volume: 50, pitch: 80 },
        vaporize: { name: 'Darkness2', volume: 48, pitch: 110 }
    };

    // ================================================================
    // Easing (shared family: ease-out entrances, ease-in exits)
    // ================================================================
    var Ease = {
        outQuad: function(t) { return 1 - (1 - t) * (1 - t); },
        inQuad: function(t) { return t * t; },
        inOutQuad: function(t) {
            return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
        },
        outCubic: function(t) { return 1 - Math.pow(1 - t, 3); },
        inCubic: function(t) { return t * t * t; },
        inOutCubic: function(t) {
            return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        },
        outBack: function(t) {
            var c = 1.70158;
            var u = t - 1;
            return 1 + (c + 1) * u * u * u + c * u * u;
        }
    };

    function clamp01(t) { return t < 0 ? 0 : t > 1 ? 1 : t; }
    function stageT(frame, start, len) { return clamp01((frame - start) / len); }

    // ================================================================
    // Battler note / style resolution
    // ================================================================
    function getBattlerNote(battler) {
        if (!battler) return '';
        if (battler.isEnemy && battler.isEnemy() && battler.enemy) {
            return (battler.enemy() && battler.enemy().note) || '';
        }
        if (battler.isActor && battler.isActor() && $dataActors[battler._actorId]) {
            return $dataActors[battler._actorId].note || '';
        }
        return '';
    }

    function getBattlerDeathStyle(battler) {
        var note = getBattlerNote(battler);
        if (/\$nodeathanim\b/i.test(note)) return 'none';
        var m = note.match(/\$deathanim:([a-z]+)/i);
        if (m) {
            var s = m[1].toLowerCase().trim();
            if (VALID_STYLES.indexOf(s) >= 0) return s;
        }
        return VALID_STYLES.indexOf(DEFAULT_STYLE) >= 0 ? DEFAULT_STYLE : 'shatter';
    }

    function getBattlerDeathDuration(battler) {
        var note = getBattlerNote(battler);
        var m = note.match(/\$deathduration:(\d+)/i);
        if (m) return Math.max(10, Number(m[1]));
        return DEFAULT_DURATION;
    }

    function isBossBattler(battler) {
        if (!battler || !(battler.isEnemy && battler.isEnemy())) return false;
        if (typeof window.BattleHUDIsBoss === 'function') {
            return !!window.BattleHUDIsBoss(battler);
        }
        return /\$boss\b/i.test(getBattlerNote(battler));
    }

    // ================================================================
    // Shard bitmaps: small diamond / triangle / square shapes tinted
    // with colors sampled from the dying sprite. Cached by shape,
    // size and color so a death allocates no repeated bitmaps.
    // ================================================================
    var _shardBmpCache = {};
    function getShardBitmap(shape, size, color) {
        var s = Math.max(2, Math.min(9, Math.round(size)));
        var key = shape + '|' + s + '|' + color;
        if (_shardBmpCache[key]) return _shardBmpCache[key];
        var bmp = new Bitmap(s * 2, s * 2);
        var ctx = bmp._context;
        ctx.save();
        ctx.beginPath();
        if (shape === 'diamond') {
            ctx.moveTo(s, 0);
            ctx.lineTo(s * 2, s);
            ctx.lineTo(s, s * 2);
            ctx.lineTo(0, s);
        } else if (shape === 'triangle') {
            ctx.moveTo(s, 0);
            ctx.lineTo(s * 2, s * 2);
            ctx.lineTo(0, s * 2);
        } else {
            ctx.rect(s * 0.5, s * 0.5, s, s);
        }
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();
        // Top facet highlight, echoing the banded gauge fill.
        ctx.beginPath();
        ctx.moveTo(s, 0);
        ctx.lineTo(s * 2, s);
        ctx.lineTo(0, s);
        ctx.closePath();
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.fill();
        ctx.restore();
        bmp._setDirty();
        _shardBmpCache[key] = bmp;
        return bmp;
    }

    function getSoulDiamondBitmap(color, boss) {
        var key = 'soul|' + color + '|' + (boss ? 'boss' : 'std');
        if (_shardBmpCache[key]) return _shardBmpCache[key];
        var r = boss ? 11 : 8;
        var bmp = new Bitmap(r * 2 + 4, r * 2 + 4);
        var ctx = bmp._context;
        var c = r + 2;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(c, c - r);
        ctx.lineTo(c + r, c);
        ctx.lineTo(c, c + r);
        ctx.lineTo(c - r, c);
        ctx.closePath();
        ctx.fillStyle = 'rgba(16,14,14,0.85)';
        ctx.fill();
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(c, c - r * 0.45);
        ctx.lineTo(c + r * 0.45, c);
        ctx.lineTo(c, c + r * 0.45);
        ctx.lineTo(c - r * 0.45, c);
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();
        ctx.restore();
        bmp._setDirty();
        _shardBmpCache[key] = bmp;
        return bmp;
    }

    // Sample opaque pixel colors AND their positions from the current
    // sprite frame, so shards burst from where the body actually was.
    function sampleSpritePixels(sprite, count) {
        var samples = [];
        var bmp = sprite && sprite.bitmap;
        var frame = sprite && sprite._frame;
        if (bmp && bmp.isReady() && bmp._canvas && frame && frame.width > 0 && frame.height > 0) {
            try {
                var ctx = bmp._context;
                var sx = Math.max(0, Math.floor(frame.x));
                var sy = Math.max(0, Math.floor(frame.y));
                var sw = Math.max(1, Math.min(bmp.width - sx, Math.floor(frame.width)));
                var sh = Math.max(1, Math.min(bmp.height - sy, Math.floor(frame.height)));
                var imgData = ctx.getImageData(sx, sy, sw, sh).data;
                var attempts = 0;
                var maxAttempts = count * 16;
                while (samples.length < count && attempts < maxAttempts) {
                    attempts++;
                    var px = Math.floor(Math.random() * sw);
                    var py = Math.floor(Math.random() * sh);
                    var idx = (py * sw + px) * 4;
                    if (imgData[idx + 3] > 40) {
                        samples.push({
                            color: 'rgb(' + imgData[idx] + ',' + imgData[idx + 1] + ',' + imgData[idx + 2] + ')',
                            u: sw > 1 ? px / (sw - 1) : 0.5,
                            v: sh > 1 ? py / (sh - 1) : 0.5
                        });
                    }
                }
            } catch (e) {
                // Fallback if canvas is tainted or inaccessible.
            }
        }
        var fallbackPalette = ['#f8f4e8', '#e6d8b8', '#c9b28a', '#98a6b8', '#d48c6a'];
        while (samples.length < count) {
            samples.push({
                color: fallbackPalette[samples.length % fallbackPalette.length],
                u: Math.random(),
                v: Math.random()
            });
        }
        return samples;
    }

    // ================================================================
    // Sprite_DeathEffect — staged death FX:
    //   anticipation (flash + desaturate + squash, ~10% of duration)
    //   style motion on the battler sprite
    //   shards/motes with spin, gravity, ground bounce, fade
    //   feet ring pulse + rising soul diamond
    // Duration is exactly the resolved death duration; the effect
    // removes itself and hides the battler on the final frame.
    // ================================================================
    function Sprite_DeathEffect() { this.initialize.apply(this, arguments); }
    Sprite_DeathEffect.prototype = Object.create(Sprite.prototype);
    Sprite_DeathEffect.prototype.constructor = Sprite_DeathEffect;

    Sprite_DeathEffect.prototype.initialize = function(battlerSprite, style, duration) {
        Sprite.prototype.initialize.call(this);
        this._targetSprite = battlerSprite;
        this._style = style || 'shatter';
        this._duration = Math.max(12, duration || DEFAULT_DURATION);
        this._frame = 0;
        this._done = false;
        this._motes = [];
        this._sePlayed = false;
        this._soulsStarted = false;
        this._soulTag = null;

        var battler = battlerSprite && battlerSprite._battler;
        this._isEnemy = !!(battlerSprite && battlerSprite._isEnemy);
        this._isBoss = isBossBattler(battler);
        this._sideColor = this._isBoss ? COLOR_BOSS
            : this._isEnemy ? COLOR_ENEMY : COLOR_ALLY;

        // Origin is the battler's exact home position, never a transient
        // shake/dash offset: the effect replaces the sprite in place.
        var bx = battlerSprite
            ? (battlerSprite._targetX != null ? battlerSprite._targetX : battlerSprite.x) : 0;
        var by = battlerSprite
            ? (battlerSprite._targetY != null ? battlerSprite._targetY : battlerSprite.y) : 0;
        var fw = (battlerSprite && battlerSprite._frame && battlerSprite._frame.width) ? battlerSprite._frame.width : 48;
        var fh = (battlerSprite && battlerSprite._frame && battlerSprite._frame.height) ? battlerSprite._frame.height : 48;
        var sx = Math.abs((battlerSprite && battlerSprite.scale && battlerSprite.scale.x) || 1);
        var sy = Math.abs((battlerSprite && battlerSprite.scale && battlerSprite.scale.y) || 1);

        this._dispW = Math.max(16, fw * sx);
        this._dispH = Math.max(16, fh * sy);
        this._originX = bx;
        this._originY = by;
        this._centerX = bx;
        this._centerY = by - this._dispH * 0.5;
        this._floorY = by;
        this._anticipation = Math.max(4, Math.round(this._duration * 0.10));
        // Style motion keeps _duration; the effect (and therefore the
        // death_anim outro / BattleEndScreen) waits for soul departure
        // to play out on enemy and boss deaths.
        this._totalDuration = this._isEnemy
            ? Math.max(this._duration,
                SOUL_START_FRAME + soulDepartureFrames())
            : this._duration;

        this.x = 0;
        this.y = 0;

        // Feet ring pulse, drawn under the shards.
        this._ringSprite = new Sprite(new Bitmap(160, 48));
        this._ringSprite.anchor.x = 0.5;
        this._ringSprite.anchor.y = 0.5;
        this._ringSprite.x = this._originX;
        this._ringSprite.y = this._originY;
        this._ringSprite.opacity = 0;
        this.addChild(this._ringSprite);

        this._buildParticles(battlerSprite);

        // Soul diamond rises from the center in the final stretch.
        this._soulSprite = new Sprite(getSoulDiamondBitmap(this._sideColor, this._isBoss));
        this._soulSprite.anchor.x = 0.5;
        this._soulSprite.anchor.y = 0.5;
        this._soulSprite.x = this._centerX;
        this._soulSprite.y = this._centerY;
        this._soulSprite.opacity = 0;
        this.addChild(this._soulSprite);
    };

    Sprite_DeathEffect.prototype._buildParticles = function(battlerSprite) {
        var count = SHATTER_COUNT;
        if (this._isBoss) count = Math.min(140, Math.round(count * 1.6));
        var samples = sampleSpritePixels(battlerSprite, count);
        var shapes = ['diamond', 'triangle', 'square'];

        for (var i = 0; i < count; i++) {
            var sample = samples[i % samples.length];
            var size;
            if (this._style === 'glitch') size = 2 + (i % 2);
            else if (this._style === 'vaporize' || this._style === 'dissolve') size = 1.5 + (i % 3) * 0.7;
            else size = 2 + (i % 4) * 0.8;
            if (this._isBoss) size *= 1.25;

            var spr = new Sprite(getShardBitmap(shapes[i % 3], size, sample.color));
            spr.anchor.x = 0.5;
            spr.anchor.y = 0.5;

            // Spawn at the sampled body position (anchor is feet-center).
            var startX = this._originX + (sample.u - 0.5) * this._dispW;
            var startY = this._originY - (1 - sample.v) * this._dispH;

            var dx = startX - this._centerX;
            var dy = startY - this._centerY;
            var dist = Math.max(1, Math.sqrt(dx * dx + dy * dy));
            var nx = dx / dist;
            var ny = dy / dist;

            var vx = 0, vy = 0, grav = 0, drag = 0.985;
            var spin = (Math.random() - 0.5) * 0.3;
            var bounce = 0;

            if (this._style === 'shatter') {
                var spd = SHATTER_SPEED * (0.45 + Math.random() * 0.9);
                vx = nx * spd + (Math.random() - 0.5) * 0.9;
                vy = ny * spd - 1.2 - Math.random() * 1.2;
                grav = SHATTER_GRAVITY * 0.8;
                drag = 0.978;
                bounce = 0.38;
                spin = (Math.random() - 0.5) * 0.45;
            } else if (this._style === 'implode') {
                var angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
                var radius = Math.max(this._dispW, this._dispH) * (0.45 + Math.random() * 0.3);
                startX = this._centerX + Math.cos(angle) * radius;
                startY = this._centerY + Math.sin(angle) * radius;
                grav = 0;
                drag = 0.96;
                spin = (Math.random() - 0.5) * 0.6;
            } else if (this._style === 'vaporize') {
                vx = (Math.random() - 0.5) * 0.65;
                vy = -(0.6 + Math.random() * 1.2);
                grav = -0.015;
                drag = 0.985;
                spin = (Math.random() - 0.5) * 0.12;
            } else if (this._style === 'dissolve') {
                vx = (Math.random() - 0.5) * 0.5;
                vy = -(0.25 + Math.random() * 0.7);
                grav = -0.008;
                drag = 0.98;
                spin = (Math.random() - 0.5) * 0.1;
            } else if (this._style === 'sink') {
                vx = (Math.random() - 0.5) * 0.35;
                vy = 0.25 + Math.random() * 0.5;
                grav = 0.02;
                drag = 0.98;
                bounce = 0.2;
            } else if (this._style === 'glitch') {
                vx = (Math.random() - 0.5) * (SHATTER_SPEED * 1.3);
                vy = (Math.random() - 0.5) * 0.9;
                grav = 0;
                drag = 0.92;
                spin = (Math.random() - 0.5) * 0.8;
            } else { // flash
                vx = nx * 0.7;
                vy = ny * 0.7 - 0.35;
                grav = 0.03;
                drag = 0.96;
            }

            spr.x = Math.round(startX);
            spr.y = Math.round(startY);
            spr.opacity = 0;
            this.addChild(spr);

            this._motes.push({
                sprite: spr,
                x: startX,
                y: startY,
                vx: vx,
                vy: vy,
                grav: grav,
                drag: drag,
                spin: spin,
                bounce: bounce,
                phase: Math.random() * Math.PI * 2,
                delay: this._anticipation +
                    Math.floor((i / count) * (this._duration * 0.30))
            });
        }
    };

    Sprite_DeathEffect.prototype.update = function() {
        Sprite.prototype.update.call(this);
        if (this._done) return;

        this._frame++;
        if (!this._sePlayed && this._frame >= this._anticipation) {
            this._sePlayed = true;
            var se = STYLE_SE[this._style];
            if (se && typeof AudioManager !== 'undefined') {
                AudioManager.playSe({
                    name: se.name,
                    volume: this._isBoss ? Math.min(100, se.volume + 20) : se.volume,
                    pitch: this._isBoss ? Math.max(50, se.pitch - 15) : se.pitch,
                    pan: 0
                });
            }
        }

        if (this._isEnemy && !this._soulsStarted &&
            this._frame >= SOUL_START_FRAME) {
            this._soulsStarted = true;
            if (window.ParticlePresets && window.ParticlePresets.spawn) {
                this._soulTag = 'soul_departure:death:' +
                    (++_soulTagCounter);
                window.ParticlePresets.spawn('soul_departure',
                    this._centerX, this._centerY, {
                        space: 'screen',
                        tag: this._soulTag,
                        count: this._isBoss ? 42 : 28,
                        scale: this._isBoss ? 1.35 : 1,
                        battler: this._targetSprite &&
                            this._targetSprite._battler
                    });
            }
        }

        var t = Math.min(1, this._frame / this._duration);
        var sp = this._targetSprite;
        if (sp) this._applyBattlerMotion(sp, t);
        this._updateMotes();
        this._updateRing();
        this._updateSoul();

        if (this._frame >= this._totalDuration) {
            this._finish();
        }
    };

    Sprite_DeathEffect.prototype._finish = function() {
        this._done = true;
        var sp = this._targetSprite;
        if (sp) {
            sp.opacity = 0;
            sp.visible = false;
            if (sp.setBlendColor) sp.setBlendColor([0, 0, 0, 0]);
            if (sp.setColorTone) sp.setColorTone([0, 0, 0, 0]);
        }
        this.visible = false;
        if (this.parent) this.parent.removeChild(this);
    };

    // Anticipation: white flash, desaturation and a squash before the
    // style motion takes over (S3). Then the per-style body motion.
    Sprite_DeathEffect.prototype._applyBattlerMotion = function(sp, t) {
        var baseX = sp._targetX != null ? sp._targetX : this._originX;
        var baseY = sp._targetY != null ? sp._targetY : this._originY;
        var baseSx = sp._baseScaleX != null ? sp._baseScaleX : (sp.scale.x || 1);
        var baseSy = sp._baseScaleY != null ? sp._baseScaleY : (sp.scale.y || 1);

        sp.visible = true;

        var antT = stageT(this._frame, 0, this._anticipation);
        if (antT < 1) {
            var flash = Math.sin(antT * Math.PI);
            sp.x = baseX;
            sp.y = baseY;
            sp.scale.x = baseSx * (1 + flash * 0.04);
            sp.scale.y = baseSy * (1 - flash * 0.05);
            sp.opacity = 255;
            if (sp.setBlendColor) {
                var w = Math.round(200 * flash);
                sp.setBlendColor([w, w, w, w]);
            }
            if (sp.setColorTone) {
                var gray = Math.round(160 * antT);
                sp.setColorTone([0, 0, 0, gray]);
            }
            return;
        }
        if (sp.setBlendColor && this._style !== 'flash' && this._style !== 'glitch') {
            sp.setBlendColor([0, 0, 0, 0]);
        }

        // Style progress excludes the anticipation window.
        var st = stageT(this._frame, this._anticipation,
            Math.max(1, this._duration - this._anticipation));

        if (this._style === 'flash') {
            var pulse = Math.sin(st * Math.PI * 5) * (1 - st);
            sp.x = baseX - Math.sin(st * Math.PI) * 6;
            sp.y = baseY;
            sp.scale.x = baseSx * (1 + pulse * 0.05);
            sp.scale.y = baseSy * (1 - pulse * 0.04);
            sp.opacity = Math.max(0, Math.round(255 * (1 - Ease.inCubic(st))));
            if (sp.setBlendColor) {
                var fw = Math.max(0, Math.min(255, Math.round(220 * (1 - st * 0.8))));
                sp.setBlendColor([fw, fw, fw, fw]);
            }
        } else if (this._style === 'sink') {
            var drop = Ease.inOutCubic(st) * (this._dispH * 0.72);
            var sway = Math.sin(st * Math.PI * 2.5) * 3.0 * (1 - st * 0.6);
            sp.x = baseX + sway;
            sp.y = baseY + drop;
            sp.scale.x = baseSx;
            sp.scale.y = baseSy * (1 - Ease.inQuad(st) * 0.25);
            sp.opacity = Math.max(0, Math.round(255 * (1 - Ease.inQuad(stageT(this._frame, this._duration * 0.25, this._duration * 0.75)))));
        } else if (this._style === 'dissolve') {
            sp.x = baseX + Math.sin(st * Math.PI * 6) * 1.2 * (1 - st);
            sp.y = baseY - st * 5;
            sp.scale.x = baseSx;
            sp.scale.y = baseSy;
            sp.opacity = Math.max(0, Math.round(255 * (1 - Ease.inOutQuad(st))));
        } else if (this._style === 'glitch') {
            var burst = Math.pow(1 - st, 1.4);
            sp.x = baseX + (Math.random() - 0.5) * 14 * burst;
            sp.y = baseY + (Math.random() - 0.5) * 4 * burst;
            sp.scale.x = baseSx * (1 + Math.sin(st * 28) * 0.08 * burst);
            sp.scale.y = baseSy * (1 - Math.cos(st * 22) * 0.06 * burst);
            sp.opacity = Math.max(0, Math.round(255 * (1 - Ease.inCubic(stageT(this._frame, this._duration * 0.3, this._duration * 0.7)))));
            if (sp.setBlendColor) {
                sp.setBlendColor([255, 80, 120, Math.round(140 * burst)]);
            }
        } else if (this._style === 'shatter') {
            var snap = Ease.outCubic(Math.min(1, st * 2.2));
            sp.x = baseX + (Math.random() - 0.5) * 2.5 * (1 - st);
            sp.y = baseY;
            sp.scale.x = baseSx * (1 - snap * 0.25);
            sp.scale.y = baseSy * (1 - snap * 0.25);
            sp.opacity = Math.max(0, Math.round(255 * Math.pow(1 - Math.min(1, st * 1.5), 1.6)));
        } else if (this._style === 'implode') {
            var pull = Ease.inCubic(st);
            sp.x = baseX;
            sp.y = baseY - this._dispH * 0.45 * pull;
            var shrink = Math.max(0.02, 1 - pull * 0.92);
            sp.scale.x = baseSx * shrink;
            sp.scale.y = baseSy * shrink;
            sp.opacity = Math.max(0, Math.round(255 * (1 - Ease.inQuad(st))));
        } else if (this._style === 'vaporize') {
            var rise = Ease.outQuad(st) * 28;
            sp.x = baseX + Math.sin(st * Math.PI * 3) * 3.5 * st;
            sp.y = baseY - rise;
            sp.scale.x = baseSx * (1 + st * 0.12);
            sp.scale.y = baseSy * (1 + st * 0.12);
            sp.opacity = Math.max(0, Math.round(255 * (1 - Ease.inOutQuad(st))));
        }
    };

    Sprite_DeathEffect.prototype._updateMotes = function() {
        for (var i = 0; i < this._motes.length; i++) {
            var m = this._motes[i];
            if (this._frame < m.delay) {
                m.sprite.opacity = 0;
                continue;
            }
            var activeLen = Math.max(1, this._duration - m.delay);
            var localT = Math.min(1, (this._frame - m.delay) / activeLen);

            if (this._style === 'implode') {
                var pullK = 0.08 + Ease.inCubic(localT) * 0.25;
                m.x += (this._centerX - m.x) * pullK;
                m.y += (this._centerY - m.y) * pullK;
            } else {
                m.vy += m.grav;
                m.vx *= m.drag;
                m.vy *= m.drag;
                m.x += m.vx;
                m.y += m.vy;
                if (this._style === 'vaporize' || this._style === 'dissolve') {
                    m.x += Math.cos(this._frame * 0.14 + m.phase) * 0.45;
                }
                // Ground bounce: shards land, hop once or twice, settle.
                if (m.bounce > 0 && m.y > this._floorY && m.vy > 0) {
                    m.y = this._floorY;
                    m.vy = -m.vy * m.bounce;
                    m.vx *= 0.7;
                    m.spin *= 0.5;
                    if (Math.abs(m.vy) < 0.4) m.vy = 0;
                }
            }

            m.sprite.x = Math.round(m.x);
            m.sprite.y = Math.round(m.y);
            m.sprite.rotation += m.spin * (1 - localT * 0.6);

            var fadeOut = localT < 0.15
                ? Ease.outQuad(localT / 0.15)
                : Math.max(0, 1 - Ease.inQuad((localT - 0.15) / 0.85));
            m.sprite.opacity = Math.max(0, Math.min(255, Math.round(240 * fadeOut)));
        }
    };

    Sprite_DeathEffect.prototype._updateRing = function() {
        var ringT = stageT(this._frame, this._anticipation, Math.round(this._duration * 0.45));
        if (ringT <= 0 || ringT >= 1) {
            this._ringSprite.opacity = 0;
            return;
        }
        var bmp = this._ringSprite.bitmap;
        var ctx = bmp._context;
        bmp.clear();
        ctx.save();
        var ease = Ease.outCubic(ringT);
        var rx = 12 + ease * (this._isBoss ? 72 : 54);
        var ry = rx * 0.30;
        ctx.beginPath();
        ctx.ellipse(80, 24, rx, ry, 0, 0, Math.PI * 2);
        ctx.strokeStyle = this._sideColor;
        ctx.globalAlpha = 0.75 * (1 - ringT);
        ctx.lineWidth = 2;
        ctx.stroke();
        // Diamond ticks at the ring cardinal points.
        ctx.globalAlpha = 0.9 * (1 - ringT);
        ctx.fillStyle = this._sideColor;
        var ticks = [[80 - rx, 24], [80 + rx, 24], [80, 24 - ry], [80, 24 + ry]];
        for (var i = 0; i < ticks.length; i++) {
            ctx.beginPath();
            ctx.moveTo(ticks[i][0], ticks[i][1] - 3.5);
            ctx.lineTo(ticks[i][0] + 3.5, ticks[i][1]);
            ctx.lineTo(ticks[i][0], ticks[i][1] + 3.5);
            ctx.lineTo(ticks[i][0] - 3.5, ticks[i][1]);
            ctx.closePath();
            ctx.fill();
        }
        ctx.restore();
        bmp._setDirty();
        this._ringSprite.opacity = 255;
    };

    Sprite_DeathEffect.prototype._updateSoul = function() {
        var start = Math.round(this._duration * 0.35);
        var soulT = stageT(this._frame, start, Math.max(1, this._duration - start));
        if (soulT <= 0) {
            this._soulSprite.opacity = 0;
            return;
        }
        var rise = Ease.outCubic(soulT) * (this._dispH * 0.85 + 18);
        this._soulSprite.x = Math.round(this._centerX +
            Math.sin(soulT * Math.PI * 2) * 3);
        this._soulSprite.y = Math.round(this._centerY - rise);
        var pop = Ease.outBack(Math.min(1, soulT * 3));
        this._soulSprite.scale.x = Math.max(0.01, pop);
        this._soulSprite.scale.y = Math.max(0.01, pop);
        this._soulSprite.rotation = Math.sin(soulT * Math.PI * 2) * 0.18;
        var fade = soulT < 0.7 ? Ease.outQuad(soulT / 0.7 * 0.7 + 0.3)
            : Math.max(0, 1 - Ease.inQuad((soulT - 0.7) / 0.3));
        this._soulSprite.opacity = Math.round(255 * Math.min(1, fade));
    };

    // ================================================================
    // Battler death trigger & state tracking
    // (contract preserved: _deathStarted/_deathFinished/_deathEffect,
    // startCustomDeathAnim() -> bool, isDeathAnimPlaying() -> bool)
    // ================================================================
    var BattlerSV = window.Sprite_BattlerSV;
    if (BattlerSV && BattlerSV.prototype) {
        var _BDA_Sprite_BattlerSV_init = BattlerSV.prototype.initialize;
        BattlerSV.prototype.initialize = function(battler, isEnemy) {
            _BDA_Sprite_BattlerSV_init.call(this, battler, isEnemy);
            this._deathStarted = false;
            this._deathFinished = false;
            this._deathEffect = null;
        };

        BattlerSV.prototype.startCustomDeathAnim = function() {
            if (this._deathStarted || this._deathFinished) return false;
            var style = getBattlerDeathStyle(this._battler);
            if (style === 'none') {
                this._deathStarted = true;
                this._deathFinished = true;
                this.opacity = 0;
                this.visible = false;
                return false;
            }

            this._deathStarted = true;
            this._deathFinished = false;
            if (this.cancelBasicAttackAnim) {
                this.cancelBasicAttackAnim();
            }
            this.visible = true;
            this.opacity = 255;

            var dur = getBattlerDeathDuration(this._battler);
            var fx = new Sprite_DeathEffect(this, style, dur);
            this._deathEffect = fx;
            if (this.parent) {
                var idx = this.parent.children.indexOf(this);
                if (idx >= 0) {
                    this.parent.addChildAt(fx, idx + 1);
                } else {
                    this.parent.addChild(fx);
                }
            }
            return true;
        };

        BattlerSV.prototype.isDeathAnimPlaying = function() {
            if (this._pendingShatter) return true;
            if (!this._deathStarted || this._deathFinished) return false;
            if (this._deathEffect && !this._deathEffect._done) return true;
            this._deathFinished = true;
            return false;
        };

        var _BDA_Sprite_BattlerSV_update = BattlerSV.prototype.update;
        BattlerSV.prototype.update = function() {
            if (this._deathStarted && !this._pendingShatter &&
                (!this._deathEffect || this._deathEffect._done)) {
                this._deathFinished = true;
                this.opacity = 0;
                this.visible = false;
                return;
            }

            _BDA_Sprite_BattlerSV_update.call(this);

            if (this._battler && this._battler.isDead() && !this._deathStarted) {
                this.startCustomDeathAnim();
            }

            // Enemy dead row playing, shatter pending: the actual sprite
            // stays fully visible at its exact home position (base update
            // dims dead battlers to opacity 100 and applies shake/dash
            // offsets). The death effect then replaces it in place with
            // no vanish gap and no position movement.
            if (this._pendingShatter) {
                this.visible = true;
                this.opacity = 255;
                if (this._targetX != null) this.x = this._targetX;
                if (this._targetY != null) this.y = this._targetY;
            }
        };
    }

    // ================================================================
    // Enemy action gauge fade on death: slides, shrinks and sheds a
    // few diamond shards over Gauge Shatter Duration. Restores fully
    // if the battler returns (revive path semantics unchanged).
    // ================================================================
    if (typeof Sprite_ChargeGauge === 'function') {
        var _BDA_Gauge_update = Sprite_ChargeGauge.prototype.update;
        Sprite_ChargeGauge.prototype.update = function() {
            if (this._battler && this._battler.isDead()) {
                if (this._gaugeBaseY == null) this._gaugeBaseY = this.y;
                if (this._gaugeBaseX == null) this._gaugeBaseX = this.x;
                this._deathFadeTimer = (this._deathFadeTimer || 0) + 1;
                var p = Math.min(1, this._deathFadeTimer / GAUGE_SHATTER_DUR);
                var ease = Ease.outCubic(p);
                this.opacity = Math.max(0, Math.round(255 * (1 - Ease.outQuad(p))));
                this.y = this._gaugeBaseY + ease * 9;
                this.x = this._gaugeBaseX + ease * 6;
                this.scale.x = 1 - ease * 0.12;
                if (this.opacity <= 0) {
                    this.visible = false;
                }
                if (this._updateParticles) {
                    this._updateParticles();
                }
                return;
            }
            this._deathFadeTimer = 0;
            this.opacity = 255;
            this.visible = true;
            this.scale.x = 1;
            if (this._gaugeBaseY != null) this.y = this._gaugeBaseY;
            if (this._gaugeBaseX != null) this.x = this._gaugeBaseX;
            _BDA_Gauge_update.call(this);
        };
    }

    // ================================================================
    // Scene_Battle intro slide & death-anim outro coordination
    // (contract preserved: _startAnimFrame, _deathOutroTimer,
    // _pendingDeathResult, _deathOutroDone, phase 'death_anim',
    // endBattle deferral until death animations complete)
    // ================================================================
    var _BDA_Scene_Battle_start = Scene_Battle.prototype.start;
    Scene_Battle.prototype.start = function() {
        _BDA_Scene_Battle_start.call(this);
        this._startAnimFrame = 0;
        this._deathOutroTimer = 0;
        this._pendingDeathResult = null;
        this._deathOutroDone = false;
        if (this._battlerSprites) {
            this._battlerSprites.forEach(function(sprite) {
                if (!sprite) return;
                sprite._deathStarted = false;
                sprite._deathFinished = false;
                sprite._deathEffect = null;
                var startX = sprite._targetX + (sprite._isEnemy ? START_ANIM_OFFSET : -START_ANIM_OFFSET);
                sprite.x = startX;
                sprite.opacity = 0;
            });
        }
    };

    var _BDA_Scene_Battle_updateStartPhase = Scene_Battle.prototype.updateStartPhase;
    Scene_Battle.prototype.updateStartPhase = function() {
        if (this._crtTransition && this._crtTransition.isBusy()) {
            return;
        }
        this._startAnimFrame = (this._startAnimFrame || 0) + 1;
        var t = Math.min(1, this._startAnimFrame / START_ANIM_FRAMES);
        var ease = Ease.outCubic(t);
        var op = Math.round(255 * Math.min(1, t * 1.4));

        if (this._battlerSprites) {
            var frame = this._startAnimFrame;
            this._battlerSprites.forEach(function(sprite, index) {
                if (!sprite || sprite._deathStarted) return;
                // Small per-sprite stagger compressed inside the same
                // total window: every battler lands by the final frame.
                var delay = Math.min(index * 2, Math.floor(START_ANIM_FRAMES * 0.25));
                var localT = stageT(frame, delay, Math.max(1, START_ANIM_FRAMES - delay));
                var localEase = Ease.outCubic(localT);
                var startX = sprite._targetX + (sprite._isEnemy ? START_ANIM_OFFSET : -START_ANIM_OFFSET);
                sprite.x = Math.round(startX + (sprite._targetX - startX) * localEase);
                // Slight settle arc, zero at both ends.
                sprite.y = Math.round(sprite._targetY - Math.sin(localT * Math.PI) * 4);
                sprite.opacity = Math.round(255 * Math.min(1, localT * 1.4));
            });
        }

        if (t >= 1) {
            _BDA_Scene_Battle_updateStartPhase.call(this);
        }
    };

    Scene_Battle.prototype.isDeathAnimPlaying = function() {
        if (!this._battlerSprites) return false;
        for (var i = 0; i < this._battlerSprites.length; i++) {
            var sp = this._battlerSprites[i];
            if (sp && sp.isDeathAnimPlaying && sp.isDeathAnimPlaying()) {
                return true;
            }
        }
        return false;
    };

    Scene_Battle.prototype._checkDeathOutroCondition = function() {
        if (this._phase === 'death_anim' || this._phase === 'end') return false;
        var hasEnemies = typeof $gameTroop !== 'undefined' && $gameTroop && $gameTroop.members().length > 0;
        var hasAllies = typeof $gameParty !== 'undefined' && $gameParty && $gameParty.battleMembers().length > 0;

        if (hasEnemies && $gameTroop.isAllDead()) {
            this._triggerDeathOutro('victory');
            return true;
        }
        if (hasAllies && $gameParty.isAllDead()) {
            this._triggerDeathOutro('defeat');
            return true;
        }
        return false;
    };

    var _BDA_Scene_Battle_finishTurn = Scene_Battle.prototype.finishTurn;
    Scene_Battle.prototype.finishTurn = function() {
        if (this._currentBattler && BattleManager.ctb && BattleManager.ctb.consume) {
            BattleManager.ctb.consume(this._currentBattler);
        }
        this._currentBattler = null;

        if (this._checkDeathOutroCondition()) {
            return;
        }

        _BDA_Scene_Battle_finishTurn.call(this);
    };

    if (typeof Scene_Battle.prototype._completeTurnQueueAction === 'function') {
        var _BDA_Scene_Battle_completeTurnQueueAction = Scene_Battle.prototype._completeTurnQueueAction;
        Scene_Battle.prototype._completeTurnQueueAction = function() {
            if (this._checkDeathOutroCondition()) {
                return;
            }
            _BDA_Scene_Battle_completeTurnQueueAction.call(this);
        };
    }

    Scene_Battle.prototype._triggerDeathOutro = function(result) {
        if (this._phase === 'death_anim' || this._phase === 'end') return;
        this._pendingDeathResult = result;
        this._deathOutroTimer = BATTLE_END_DELAY;
        this._phase = 'death_anim';

        if (this._battlerSprites) {
            this._battlerSprites.forEach(function(sp) {
                if (sp && sp._battler && sp._battler.isDead() && !sp._deathStarted) {
                    sp.startCustomDeathAnim();
                }
            });
        }
    };

    var _BDA_Scene_Battle_update = Scene_Battle.prototype.update;
    Scene_Battle.prototype.update = function() {
        if (this._phase === 'death_anim') {
            if (this._cameraController) {
                this._cameraController.update();
            }
            Scene_Base.prototype.update.call(this);
            if (BattleManager.updateAnnouncement) {
                BattleManager.updateAnnouncement();
            }
            if (this._updateBattlebackScale) {
                this._updateBattlebackScale(this._back1Sprite);
                this._updateBattlebackScale(this._back2Sprite);
            }

            if (!this.isDeathAnimPlaying()) {
                if (this._deathOutroTimer > 0) {
                    this._deathOutroTimer--;
                } else {
                    var res = this._pendingDeathResult || 'victory';
                    this._pendingDeathResult = null;
                    this._deathOutroDone = true;
                    if (typeof this.endBattle === 'function') {
                        this.endBattle(res);
                    }
                }
            }
            return;
        }

        _BDA_Scene_Battle_update.call(this);
    };

    // N5: other finishTurn wrappers (e.g. BattleEnemyAI) call endBattle
    // directly when no enemies remain, bypassing the death_anim outro and
    // cutting the death animation. Defer victory/defeat until it completes.
    var _BDA_Scene_Battle_endBattle = Scene_Battle.prototype.endBattle;
    Scene_Battle.prototype.endBattle = function(result) {
        if ((result === 'victory' || result === 'defeat') && !this._deathOutroDone &&
            this._phase !== 'end') {
            var deathPending = (this._phase === 'death_anim');
            if (!deathPending && this._battlerSprites) {
                for (var i = 0; i < this._battlerSprites.length; i++) {
                    var sp = this._battlerSprites[i];
                    if (sp && sp._battler && sp._battler.isDead() && !sp._deathFinished) {
                        deathPending = true;
                        break;
                    }
                }
            }
            if (deathPending) {
                if (this._phase !== 'death_anim') this._triggerDeathOutro(result);
                return;
            }
        }
        _BDA_Scene_Battle_endBattle.call(this, result);
    };

    // Scene teardown: drop effect references so no FX sprite or shard
    // bitmap outlives the battle scene.
    if (typeof Scene_Battle.prototype.terminate === 'function') {
        var _BDA_Scene_Battle_terminate = Scene_Battle.prototype.terminate;
        Scene_Battle.prototype.terminate = function() {
            if (this._battlerSprites) {
                this._battlerSprites.forEach(function(sp) {
                    if (sp && sp._deathEffect) {
                        if (sp._deathEffect._soulTag &&
                            window.ParticleCore &&
                            window.ParticleCore.killByTag) {
                            window.ParticleCore.killByTag(
                                sp._deathEffect._soulTag);
                        }
                        if (sp._deathEffect.parent) {
                            sp._deathEffect.parent.removeChild(sp._deathEffect);
                        }
                        sp._deathEffect = null;
                    }
                });
            }
            _BDA_Scene_Battle_terminate.call(this);
        };
    }

    window.BattleDeathAnim = {
        isAnimating: function() {
            var scene = SceneManager._scene;
            return !!(scene && scene.isDeathAnimPlaying && scene.isDeathAnimPlaying());
        }
    };
})();
