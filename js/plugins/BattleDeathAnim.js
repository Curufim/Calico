/*:
 * @plugindesc v1.1 Smooth pixel-authentic battler death animations, gauge fade on KO, and battle intro slide-in. Requires BattleEngine.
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
 * BattleDeathAnim.js (v1.1)
 * =========================
 * Handles battler battle-start slide-in and KO/death visual animations
 * while leaving CRT transitions to BattleCamera.js.
 *
 * Note tags for enemies/actors:
 *   $deathanim:style      (flash, sink, dissolve, glitch, shatter, implode, vaporize)
 *   $deathduration:N     (override duration in frames)
 *   $nodeathanim         (skip custom death animation)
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

    var VALID_STYLES = ['flash', 'sink', 'dissolve', 'glitch', 'shatter', 'implode', 'vaporize'];

    // ================================================================
    // Shared Easing & Pixel Sampling Helpers
    // ================================================================
    var DeathEase = {
        linear: function(t) { return t; },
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
        outQuart: function(t) { return 1 - Math.pow(1 - t, 4); }
    };

    var _pixelBmpCache = {};
    function getPixelDotBitmap(size, color) {
        var s = Math.max(1, Math.min(4, Math.round(size || 1)));
        var col = color || '#ffffff';
        var key = s + '|' + col;
        if (_pixelBmpCache[key]) return _pixelBmpCache[key];
        var bmp = new Bitmap(s, s);
        bmp.fillRect(0, 0, s, s, col);
        _pixelBmpCache[key] = bmp;
        return bmp;
    }

    function sampleSpritePixels(sprite, count) {
        var colors = [];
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
                var maxAttempts = count * 14;
                while (colors.length < count && attempts < maxAttempts) {
                    attempts++;
                    var px = Math.floor(Math.random() * sw);
                    var py = Math.floor(Math.random() * sh);
                    var idx = (py * sw + px) * 4;
                    var a = imgData[idx + 3];
                    if (a > 40) {
                        var r = imgData[idx];
                        var g = imgData[idx + 1];
                        var b = imgData[idx + 2];
                        colors.push('rgb(' + r + ',' + g + ',' + b + ')');
                    }
                }
            } catch (e) {
                // Fallback if canvas is tainted or inaccessible
            }
        }
        var fallbackPalette = ['#f8f4e8', '#e6d8b8', '#c9b28a', '#98a6b8', '#d48c6a'];
        while (colors.length < count) {
            colors.push(fallbackPalette[colors.length % fallbackPalette.length]);
        }
        return colors;
    }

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

    // ================================================================
    // Sprite_SmoothDeathEffect – fine pixel & styled death FX layer
    // ================================================================
    function Sprite_SmoothDeathEffect() { this.initialize.apply(this, arguments); }
    Sprite_SmoothDeathEffect.prototype = Object.create(Sprite.prototype);
    Sprite_SmoothDeathEffect.prototype.constructor = Sprite_SmoothDeathEffect;

    Sprite_SmoothDeathEffect.prototype.initialize = function(battlerSprite, style, duration) {
        Sprite.prototype.initialize.call(this);
        this._targetSprite = battlerSprite;
        this._style = style || 'shatter';
        this._duration = Math.max(12, duration || DEFAULT_DURATION);
        this._frame = 0;
        this._done = false;
        this._motes = [];

        var bx = battlerSprite ? battlerSprite.x : 0;
        var by = battlerSprite ? battlerSprite.y : 0;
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

        this.x = 0;
        this.y = 0;
        this._buildParticles(battlerSprite);
    };

    Sprite_SmoothDeathEffect.prototype._buildParticles = function(battlerSprite) {
        var count = SHATTER_COUNT;
        var palette = sampleSpritePixels(battlerSprite, count);
        var pixelSize = (this._style === 'glitch') ? 2 : 1;

        for (var i = 0; i < count; i++) {
            var col = palette[i % palette.length];
            var dotSize = pixelSize;
            if (this._style === 'vaporize') {
                dotSize = (i % 3 === 0) ? 2 : 1;
            } else if (this._style === 'dissolve') {
                dotSize = 1;
            } else if (this._style === 'shatter' || this._style === 'implode') {
                dotSize = (i % 4 === 0) ? 2 : 1;
            }

            var spr = new Sprite(getPixelDotBitmap(dotSize, col));
            spr.anchor.x = 0.5;
            spr.anchor.y = 0.5;

            var relX = (Math.random() - 0.5) * this._dispW * 0.85;
            var relY = -Math.random() * this._dispH * 0.92;
            var startX = this._originX + relX;
            var startY = this._originY + relY;

            var dx = startX - this._centerX;
            var dy = startY - this._centerY;
            var dist = Math.max(1, Math.sqrt(dx * dx + dy * dy));
            var nx = dx / dist;
            var ny = dy / dist;

            var vx = 0;
            var vy = 0;
            var grav = 0;
            var drag = 0.985;

            if (this._style === 'shatter') {
                var spd = SHATTER_SPEED * (0.45 + Math.random() * 0.85);
                vx = nx * spd + (Math.random() - 0.5) * 0.9;
                vy = ny * spd - 1.1 - Math.random() * 1.1;
                grav = SHATTER_GRAVITY * 0.75;
                drag = 0.975;
            } else if (this._style === 'implode') {
                var angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
                var radius = Math.max(this._dispW, this._dispH) * (0.42 + Math.random() * 0.25);
                startX = this._centerX + Math.cos(angle) * radius;
                startY = this._centerY + Math.sin(angle) * radius;
                vx = (this._centerX - startX) * 0.04;
                vy = (this._centerY - startY) * 0.04;
                grav = 0;
                drag = 0.96;
            } else if (this._style === 'vaporize') {
                vx = (Math.random() - 0.5) * 0.65;
                vy = -(0.55 + Math.random() * 1.15);
                grav = -0.015;
                drag = 0.985;
            } else if (this._style === 'dissolve') {
                vx = (Math.random() - 0.5) * 0.5;
                vy = -(0.2 + Math.random() * 0.65);
                grav = -0.008;
                drag = 0.98;
            } else if (this._style === 'sink') {
                startY = this._originY - Math.random() * (this._dispH * 0.35);
                vx = (Math.random() - 0.5) * 0.35;
                vy = 0.2 + Math.random() * 0.45;
                grav = 0.02;
                drag = 0.98;
            } else if (this._style === 'glitch') {
                vx = (Math.random() - 0.5) * (SHATTER_SPEED * 1.2);
                vy = (Math.random() - 0.5) * 0.8;
                grav = 0;
                drag = 0.92;
            } else {
                vx = nx * 0.6;
                vy = ny * 0.6 - 0.3;
                grav = 0.03;
                drag = 0.96;
            }

            spr.x = startX;
            spr.y = startY;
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
                phase: Math.random() * Math.PI * 2,
                delay: Math.floor((i / count) * (this._duration * 0.35))
            });
        }
    };

    Sprite_SmoothDeathEffect.prototype.update = function() {
        Sprite.prototype.update.call(this);
        if (this._done) return;

        this._frame++;
        var t = Math.min(1, this._frame / this._duration);
        var sp = this._targetSprite;

        if (sp) {
            this._applyBattlerMotion(sp, t);
        }

        this._updateMotes(t);

        if (this._frame >= this._duration) {
            this._done = true;
            if (sp) {
                sp.opacity = 0;
                sp.visible = false;
            }
            this.visible = false;
            if (this.parent) {
                this.parent.removeChild(this);
            }
        }
    };

    Sprite_SmoothDeathEffect.prototype._applyBattlerMotion = function(sp, t) {
        var baseX = sp._targetX != null ? sp._targetX : this._originX;
        var baseY = sp._targetY != null ? sp._targetY : this._originY;
        var baseSx = sp._baseScaleX != null ? sp._baseScaleX : (sp.scale.x || 1);
        var baseSy = sp._baseScaleY != null ? sp._baseScaleY : (sp.scale.y || 1);

        sp.visible = true;

        if (this._style === 'flash') {
            var pulse = Math.sin(t * Math.PI * 5) * (1 - t);
            sp.x = baseX - Math.sin(t * Math.PI) * 6;
            sp.y = baseY;
            sp.scale.x = baseSx * (1 + pulse * 0.05);
            sp.scale.y = baseSy * (1 - pulse * 0.04);
            sp.opacity = Math.max(0, Math.round(255 * (1 - DeathEase.inCubic(t))));
            if (sp.setBlendColor) {
                var w = Math.max(0, Math.min(255, Math.round(220 * (1 - t * 0.8))));
                sp.setBlendColor([w, w, w, w]);
            }
        } else if (this._style === 'sink') {
            var drop = DeathEase.inOutCubic(t) * (this._dispH * 0.72);
            var sway = Math.sin(t * Math.PI * 2.5) * 3.0 * (1 - t * 0.6);
            sp.x = baseX + sway;
            sp.y = baseY + drop;
            sp.scale.x = baseSx;
            sp.scale.y = baseSy * (1 - DeathEase.inQuad(t) * 0.25);
            sp.opacity = Math.max(0, Math.round(255 * (1 - DeathEase.inQuad(Math.max(0, (t - 0.25) / 0.75)))));
        } else if (this._style === 'dissolve') {
            var fadeT = DeathEase.inOutQuad(t);
            sp.x = baseX + Math.sin(t * Math.PI * 6) * 1.2 * (1 - t);
            sp.y = baseY - t * 4;
            sp.scale.x = baseSx;
            sp.scale.y = baseSy;
            sp.opacity = Math.max(0, Math.round(255 * (1 - fadeT)));
        } else if (this._style === 'glitch') {
            var burst = Math.pow(1 - t, 1.4);
            var jitterX = (Math.random() - 0.5) * 14 * burst;
            var jitterY = (Math.random() - 0.5) * 4 * burst;
            sp.x = baseX + jitterX;
            sp.y = baseY + jitterY;
            sp.scale.x = baseSx * (1 + Math.sin(t * 28) * 0.08 * burst);
            sp.scale.y = baseSy * (1 - Math.cos(t * 22) * 0.06 * burst);
            sp.opacity = Math.max(0, Math.round(255 * (1 - DeathEase.inCubic(Math.max(0, (t - 0.3) / 0.7)))));
            if (sp.setBlendColor) {
                var gAlpha = Math.round(140 * burst);
                sp.setBlendColor([255, 80, 120, gAlpha]);
            }
        } else if (this._style === 'shatter') {
            var snap = DeathEase.outCubic(Math.min(1, t * 2.2));
            sp.x = baseX + (Math.random() - 0.5) * 2.5 * (1 - t);
            sp.y = baseY;
            sp.scale.x = baseSx * (1 - snap * 0.25);
            sp.scale.y = baseSy * (1 - snap * 0.25);
            sp.opacity = Math.max(0, Math.round(255 * Math.pow(1 - Math.min(1, t * 1.5), 1.6)));
        } else if (this._style === 'implode') {
            var pull = DeathEase.inCubic(t);
            sp.x = baseX;
            sp.y = baseY - this._dispH * 0.45 * pull;
            var shrink = Math.max(0.02, 1 - pull * 0.92);
            sp.scale.x = baseSx * shrink;
            sp.scale.y = baseSy * shrink;
            sp.opacity = Math.max(0, Math.round(255 * (1 - DeathEase.inQuad(t))));
        } else if (this._style === 'vaporize') {
            var rise = DeathEase.outQuad(t) * 26;
            sp.x = baseX + Math.sin(t * Math.PI * 3) * 3.5 * t;
            sp.y = baseY - rise;
            sp.scale.x = baseSx * (1 + t * 0.12);
            sp.scale.y = baseSy * (1 + t * 0.12);
            sp.opacity = Math.max(0, Math.round(255 * (1 - DeathEase.inOutQuad(t))));
        }
    };

    Sprite_SmoothDeathEffect.prototype._updateMotes = function(t) {
        for (var i = 0; i < this._motes.length; i++) {
            var m = this._motes[i];
            if (this._frame < m.delay) {
                m.sprite.opacity = 0;
                continue;
            }

            var activeLen = Math.max(1, this._duration - m.delay);
            var localT = Math.min(1, (this._frame - m.delay) / activeLen);

            if (this._style === 'implode') {
                var easeIn = DeathEase.inCubic(localT);
                m.x += (this._centerX - m.x) * (0.08 + easeIn * 0.25);
                m.y += (this._centerY - m.y) * (0.08 + easeIn * 0.25);
            } else if (this._style === 'vaporize') {
                m.vy += m.grav;
                m.vx *= m.drag;
                m.vy *= m.drag;
                m.x += m.vx + Math.cos(this._frame * 0.14 + m.phase) * 0.45;
                m.y += m.vy;
            } else {
                m.vy += m.grav;
                m.vx *= m.drag;
                m.vy *= m.drag;
                m.x += m.vx;
                m.y += m.vy;
            }

            m.sprite.x = m.x;
            m.sprite.y = m.y;

            var fadeOut = localT < 0.2
                ? DeathEase.outQuad(localT / 0.2)
                : Math.max(0, 1 - DeathEase.inQuad((localT - 0.2) / 0.8));

            m.sprite.opacity = Math.max(0, Math.min(255, Math.round(235 * fadeOut)));
        }
    };

    // ================================================================
    // Battler Death Trigger & State Tracking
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
            var fx = new Sprite_SmoothDeathEffect(this, style, dur);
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
            if (!this._deathStarted || this._deathFinished) return false;
            if (this._deathEffect && !this._deathEffect._done) return true;
            this._deathFinished = true;
            return false;
        };

        var _BDA_Sprite_BattlerSV_update = BattlerSV.prototype.update;
        BattlerSV.prototype.update = function() {
            if (this._deathStarted && (!this._deathEffect || this._deathEffect._done)) {
                this._deathFinished = true;
                this.opacity = 0;
                this.visible = false;
                return;
            }

            _BDA_Sprite_BattlerSV_update.call(this);

            if (this._battler && this._battler.isDead() && !this._deathStarted) {
                this.startCustomDeathAnim();
            }
        };
    }

    // ================================================================
    // Enemy Action Gauge Smooth Fade on Death
    // ================================================================
    if (typeof Sprite_ChargeGauge === 'function') {
        var _BDA_Gauge_update = Sprite_ChargeGauge.prototype.update;
        Sprite_ChargeGauge.prototype.update = function() {
            if (this._battler && this._battler.isDead()) {
                if (this._gaugeBaseY == null) this._gaugeBaseY = this.y;
                this._deathFadeTimer = (this._deathFadeTimer || 0) + 1;
                var p = Math.min(1, this._deathFadeTimer / GAUGE_SHATTER_DUR);
                this.opacity = Math.max(0, Math.round(255 * (1 - DeathEase.outQuad(p))));
                this.y += 0.35;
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
            if (this._gaugeBaseY != null) this.y = this._gaugeBaseY;
            _BDA_Gauge_update.call(this);
        };
    }

    // ================================================================
    // Scene_Battle Intro Slide & Death-Anim Outro Coordination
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
        var ease = DeathEase.outCubic(t);
        var op = Math.round(255 * Math.min(1, t * 1.4));

        if (this._battlerSprites) {
            this._battlerSprites.forEach(function(sprite) {
                if (!sprite || sprite._deathStarted) return;
                var startX = sprite._targetX + (sprite._isEnemy ? START_ANIM_OFFSET : -START_ANIM_OFFSET);
                sprite.x = startX + (sprite._targetX - startX) * ease;
                sprite.opacity = op;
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

    window.BattleDeathAnim = {
        isAnimating: function() {
            var scene = SceneManager._scene;
            return !!(scene && scene.isDeathAnimPlaying && scene.isDeathAnimPlaying());
        }
    };
})();