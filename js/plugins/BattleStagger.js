/*:
 * @plugindesc v1.0 Enemy stagger: elemental discovery, cracked action gauges, lock stun, boss vulnerability.
 * @author Ozma
 *
 * @help
 * BattleStagger.js
 * Enemy note tags: $fire, $water, $earth, $boss.
 * Optional threshold override: $stagger:0.5 (max-HP ratio) or
 * $stagger:120 (flat stagger points). Skill/item element uses the
 * existing $fire/$water/$earth/$physical or $element:<name> note.
 * Assets: img/battle/stagger/. Edit CONFIG at the top of this file.
 */
(function() {
    'use strict';

    // ============================================================
    // CONFIG: edit stagger tuning here.
    // ============================================================
    var CONFIG = {
        assetDir: 'img/battle/stagger/',
        baseGaugeDir: 'img/battle/',
        baseGaugeFile: 'enemy_action_empty',
        gaugeFiles: {
            fire: 'enemy_action_empty_fire',
            water: 'enemy_action_empty_water',
            earth: 'enemy_action_empty_earth'
        },
        sigilFiles: {
            fire: 'sigil_fire',
            water: 'sigil_water',
            earth: 'sigil_earth',
            question: 'sigil_question',
            lock: 'sigil_lock'
        },
        crackFile: 'enemy_action_crack_overlay',
        weakFile: 'text_weak',
        resistFile: 'text_resist',
        breakSe: { name: 'Break', volume: 90, pitch: 100, pan: 0 },

        normalThresholdRatio: 0.35,
        bossThresholdRatio: 0.65,
        weakEfficiency: 1.00,
        neutralEfficiency: 0.33,
        physicalEfficiency: 0.33,
        resistEfficiency: 0.15,
        noElementEfficiency: 0.66,

        normalStunTurns: 1,
        bossVulnerableTurns: 2,
        bossDamageTakenMultiplier: 1.15,

        gaugeWidth: 110,
        gaugeHeight: 13,
        incognitoDesaturation: 0.80,
        lockedDesaturation: 0.80,
        crackGrowLerp: 0.28,
        discoveryFlashFrames: 18,
        breakFlashFrames: 16,
        breakShakeFrames: 18,
        breakShakePixels: 3,
        restoreFlashFrames: 14,
        bossCrackFadeFrames: 24,
        bossPulsePeriodFrames: 72,
        bossPulseMinGreenBlue: 150,

        sigilFrames: 6,
        sigilFrameWidth: 10,
        sigilFrameHeight: 10,
        sigilFrameDuration: 8,
        sigilIntervalFrames: 540, // 9 seconds at 60fps
        sigilStartNoiseFrames: 540,
        questionSize: 11,
        lockFrames: 6,
        lockFrameWidth: 11,
        lockFrameHeight: 11,
        lockFrameDuration: 8,

        popupExtraFrames: 24,
        popupMultihitExtraPerHit: 8,
        popupMaxExtraFrames: 72,
        popupPoolSize: 12,
        weakPopupWidth: 60,
        weakPopupHeight: 22,
        resistPopupWidth: 84,
        resistPopupHeight: 22
    };
    // ============================================================

    var WEAK_AGAINST = { fire: 'water', water: 'earth', earth: 'fire' };
    var discovered = {};

    function clamp01(v) { return Math.max(0, Math.min(1, Number(v) || 0)); }
    function noteOf(obj) { return obj && obj.note ? String(obj.note) : ''; }
    function enemyData(enemy) {
        return enemy && typeof $dataEnemies !== 'undefined'
            ? $dataEnemies[enemy._enemyId] : null;
    }
    function parseElementNote(note) {
        note = String(note || '');
        var m = note.match(/\$element:\s*(fire|water|earth|physical)\b/i);
        if (m) return m[1].toLowerCase();
        var names = ['fire', 'water', 'earth', 'physical'];
        for (var i = 0; i < names.length; i++) {
            if (new RegExp('\\$' + names[i] + '(?![\\w:])', 'i').test(note)) {
                return names[i];
            }
        }
        return '';
    }
    function enemyElement(enemy) {
        if (!enemy || !enemy.isEnemy || !enemy.isEnemy()) return '';
        if (enemy._staggerElement === undefined) {
            var e = parseElementNote(noteOf(enemyData(enemy)));
            enemy._staggerElement = e === 'physical' ? '' : e;
        }
        return enemy._staggerElement;
    }
    function isBoss(enemy) {
        if (!enemy) return false;
        if (enemy._staggerBoss === undefined) {
            enemy._staggerBoss = /\$boss\b/i.test(noteOf(enemyData(enemy)));
        }
        return enemy._staggerBoss;
    }
    function threshold(enemy) {
        var note = noteOf(enemyData(enemy));
        var m = note.match(/\$stagger:\s*([0-9]*\.?[0-9]+)/i);
        if (m) {
            var v = Number(m[1]);
            if (v > 0) return v <= 2 ? Math.max(1, enemy.mhp * v) : v;
        }
        return Math.max(1, enemy.mhp * (isBoss(enemy)
            ? CONFIG.bossThresholdRatio : CONFIG.normalThresholdRatio));
    }
    function ensureState(enemy) {
        if (!enemy._staggerState) {
            enemy._staggerState = {
                buildup: 0, active: false, turnsLeft: 0,
                breakTurnCount: -1, displayRatio: 0
            };
        }
        return enemy._staggerState;
    }
    function isDiscovered(enemy) {
        var e = enemyElement(enemy);
        return !e || !!discovered[String(enemy._enemyId)];
    }
    function relation(enemy, attackElement) {
        var e = enemyElement(enemy);
        if (!e) return 'none';
        if (attackElement === WEAK_AGAINST[e]) return 'weak';
        if (attackElement === e) return 'resist';
        return 'neutral';
    }
    function efficiency(enemy, attackElement) {
        var e = enemyElement(enemy);
        if (!e) return CONFIG.noElementEfficiency;
        var r = relation(enemy, attackElement);
        if (r === 'weak') return CONFIG.weakEfficiency;
        if (r === 'resist') return CONFIG.resistEfficiency;
        if (attackElement === 'physical' || !attackElement) {
            return CONFIG.physicalEfficiency;
        }
        return CONFIG.neutralEfficiency;
    }
    function actionElement(action, attacker) {
        var obj = null;
        if (action && action.type === 'skill' && action.skillId &&
                typeof $dataSkills !== 'undefined') obj = $dataSkills[action.skillId];
        else if (action && action.type === 'item' && action.itemId &&
                typeof $dataItems !== 'undefined') obj = $dataItems[action.itemId];
        // Existing color-coding tags ($fire etc.) take precedence:
        // BattleEngine action.element only reads $element:<name>.
        var e = parseElementNote(noteOf(obj));
        if (e) return e;
        if (action && action.element) {
            var ae = String(action.element).toLowerCase();
            if (ae === 'fire' || ae === 'water' || ae === 'earth' ||
                    ae === 'physical') return ae;
        }
        if (attacker && attacker.isEnemy && attacker.isEnemy()) {
            return enemyElement(attacker) || 'physical';
        }
        return 'physical';
    }
    function damageType(action, attacker) {
        var obj = null;
        if (action && action.type === 'skill' && action.skillId &&
                typeof $dataSkills !== 'undefined') obj = $dataSkills[action.skillId];
        else if (action && action.type === 'item' && action.itemId &&
                typeof $dataItems !== 'undefined') obj = $dataItems[action.itemId];
        return obj && obj.damage ? obj.damage.type : 1;
    }

    var bitmaps = {};
    function bmp(key, dir, file) {
        if (!bitmaps[key]) bitmaps[key] = ImageManager.loadBitmap(dir, file);
        return bitmaps[key];
    }
    function gaugeBitmap(enemy) {
        var e = enemyElement(enemy);
        if (e && isDiscovered(enemy)) {
            return bmp('gauge_' + e, CONFIG.assetDir, CONFIG.gaugeFiles[e]);
        }
        return bmp('gauge_base', CONFIG.baseGaugeDir, CONFIG.baseGaugeFile);
    }
    function sigilBitmap(kind) {
        return bmp('sigil_' + kind, CONFIG.assetDir, CONFIG.sigilFiles[kind]);
    }
    function setDesat(sprite, amount) {
        if (!sprite) return;
        if (window.DoctrineCore && DoctrineCore.state &&
                DoctrineCore.state.setDesaturation) {
            DoctrineCore.state.setDesaturation(sprite, amount);
        }
    }

    function gaugeFor(scene, enemy) {
        if (!scene || !scene._gaugeSprites) return null;
        for (var i = 0; i < scene._gaugeSprites.length; i++) {
            if (scene._gaugeSprites[i]._battler === enemy) {
                return scene._gaugeSprites[i];
            }
        }
        return null;
    }
    function battlerSpriteFor(scene, enemy) {
        if (!scene || !scene._battlerSprites) return null;
        for (var i = 0; i < scene._battlerSprites.length; i++) {
            if (scene._battlerSprites[i]._battler === enemy) {
                return scene._battlerSprites[i];
            }
        }
        return null;
    }

    // ---- Weak / resist popups (pooled sprites, particle-like motion) ----
    var popupPool = [];
    function acquirePopup(scene) {
        for (var i = 0; i < popupPool.length; i++) {
            if (!popupPool[i].active) return popupPool[i];
        }
        if (popupPool.length >= CONFIG.popupPoolSize) return popupPool[0];
        var p = { sprite: new Sprite(), active: false, frame: 0,
            duration: 1, kind: 'weak', baseX: 0, baseY: 0 };
        p.sprite.anchor.x = 0.5;
        p.sprite.anchor.y = 1;
        p.sprite.visible = false;
        popupPool.push(p);
        return p;
    }
    function spawnTextPopup(scene, enemy, kind, totalHits) {
        if (!scene || !scene._battleField) return;
        var spr = battlerSpriteFor(scene, enemy);
        if (!spr) return;
        var p = acquirePopup(scene);
        var weak = kind === 'weak';
        p.sprite.bitmap = bmp(kind, CONFIG.assetDir,
            weak ? CONFIG.weakFile : CONFIG.resistFile);
        p.sprite.setFrame(0, 0,
            weak ? CONFIG.weakPopupWidth : CONFIG.resistPopupWidth,
            weak ? CONFIG.weakPopupHeight : CONFIG.resistPopupHeight);
        var bounds = null;
        if (window.DoctrineCore && DoctrineCore.anchor &&
                DoctrineCore.anchor.battlerBounds) {
            bounds = DoctrineCore.anchor.battlerBounds(spr);
        }
        if (bounds && isFinite(bounds.right) && isFinite(bounds.top)) {
            p.baseX = Math.round(bounds.right - 8);
            p.baseY = Math.round(bounds.top + 4);
        } else {
            p.baseX = Math.round(spr.x + 42);
            p.baseY = Math.round(spr.y - 104);
        }
        var base = (window.BattleDamage && BattleDamage.TOTAL_DURATION_FRAMES)
            ? BattleDamage.TOTAL_DURATION_FRAMES : 120;
        var extra = Math.min(CONFIG.popupMaxExtraFrames,
            CONFIG.popupExtraFrames +
            Math.max(0, (totalHits || 1) - 1) *
                CONFIG.popupMultihitExtraPerHit);
        p.duration = base + extra;
        p.frame = 0;
        p.kind = kind;
        p.active = true;
        p.sprite.visible = true;
        p.sprite.opacity = 255;
        p.sprite.scale.x = 1;
        p.sprite.scale.y = 1;
        if (p.sprite.parent !== scene._battleField) {
            if (p.sprite.parent) p.sprite.parent.removeChild(p.sprite);
            scene._battleField.addChild(p.sprite);
        } else {
            scene._battleField.addChild(p.sprite); // raise to top
        }
        p.sprite.x = p.baseX;
        p.sprite.y = p.baseY;
    }
    function updatePopups() {
        for (var i = 0; i < popupPool.length; i++) {
            var p = popupPool[i];
            if (!p.active) continue;
            p.frame++;
            var t = p.frame / p.duration;
            if (t >= 1) {
                p.active = false;
                p.sprite.visible = false;
                continue;
            }
            var fadeIn = Math.min(1, p.frame / 6);
            var fadeOut = t > 0.78 ? Math.max(0, (1 - t) / 0.22) : 1;
            p.sprite.opacity = Math.round(255 * fadeIn * fadeOut);
            if (p.kind === 'weak') {
                var pop = p.frame < 10
                    ? 0.72 + 0.38 * (1 - Math.pow(1 - p.frame / 10, 3))
                    : 1.10 - 0.10 * Math.min(1, (p.frame - 10) / 12);
                var shake = p.frame < 34
                    ? Math.sin(p.frame * 2.35) * 3 * (1 - p.frame / 34) : 0;
                p.sprite.scale.x = pop;
                p.sprite.scale.y = pop;
                p.sprite.x = Math.round(p.baseX + shake);
                p.sprite.y = Math.round(p.baseY -
                    18 * (1 - Math.pow(1 - Math.min(1, t * 1.6), 3)) +
                    Math.abs(Math.sin(p.frame * 0.55)) * 2);
            } else {
                var drop = p.frame < 14
                    ? -16 + 16 * Math.pow(p.frame / 14, 2) : 0;
                var settle = p.frame >= 14 && p.frame < 28
                    ? Math.sin((p.frame - 14) / 14 * Math.PI) * 2 : 0;
                var squash = p.frame >= 14 && p.frame < 24
                    ? 1 - Math.sin((p.frame - 14) / 10 * Math.PI) * 0.10 : 1;
                p.sprite.scale.x = 2 - squash > 1.10 ? 1.10 : 1 / squash;
                p.sprite.scale.y = squash;
                p.sprite.x = p.baseX;
                p.sprite.y = Math.round(p.baseY + drop + settle -
                    8 * Math.max(0, t - 0.55));
            }
        }
    }

    function playBreakSe() {
        if (CONFIG.breakSe && CONFIG.breakSe.name && window.AudioManager) {
            AudioManager.playSe(CONFIG.breakSe);
        }
    }
    function startBreak(scene, enemy) {
        var st = ensureState(enemy);
        st.buildup = 0;
        st.active = true;
        st.breakTurnCount = enemy._battleTurnCount || 0;
        st.turnsLeft = isBoss(enemy)
            ? CONFIG.bossVulnerableTurns : CONFIG.normalStunTurns;
        enemy._charge = 0;
        playBreakSe();
        var gauge = gaugeFor(scene, enemy);
        if (gauge && gauge._staggerFx) {
            gauge._staggerFx.flash = CONFIG.breakFlashFrames;
            gauge._staggerFx.shake = CONFIG.breakShakeFrames;
            gauge._staggerFx.lockFrame = isBoss(enemy) ? -1 : 5;
            gauge._staggerFx.lockTimer = 0;
            gauge._staggerFx.lockMode = isBoss(enemy) ? '' : 'closing';
            gauge._staggerFx.ending = false;
            gauge._staggerFx.crackFade = 0;
        }
    }
    function endStagger(scene, enemy) {
        var st = ensureState(enemy);
        if (!st.active) return;
        st.active = false;
        st.buildup = 0;
        st.turnsLeft = 0;
        var gauge = gaugeFor(scene, enemy);
        if (gauge && gauge._staggerFx) {
            if (isBoss(enemy)) {
                gauge._staggerFx.crackFade = CONFIG.bossCrackFadeFrames;
            } else {
                gauge._staggerFx.lockMode = 'opening';
                gauge._staggerFx.lockFrame = 0;
                gauge._staggerFx.lockTimer = 0;
                gauge._staggerFx.ending = true;
            }
        }
        var spr = battlerSpriteFor(scene, enemy);
        if (spr && spr._staggerPulseTint) {
            spr.tint = 0xffffff;
            spr._staggerPulseTint = false;
        }
    }

    // ---- Gauge presentation ----
    if (typeof Sprite_ChargeGauge !== 'undefined') {
        var _BS_Gauge_initialize = Sprite_ChargeGauge.prototype.initialize;
        Sprite_ChargeGauge.prototype.initialize = function(battler, battlerSprite) {
            _BS_Gauge_initialize.call(this, battler, battlerSprite);
            ensureState(battler);
            this._staggerFx = {
                flash: 0, shake: 0, lockFrame: -1, lockTimer: 0,
                lockMode: '', ending: false, crackFade: 0,
                sigilTimer: Math.floor(Math.random() *
                    CONFIG.sigilStartNoiseFrames),
                sigilFrame: 0, sigilPlaying: false,
                lastBgKey: '', lastSigilKey: '', lastDesat: -1,
                lastCrackW: -1
            };
            this._staggerCrack = new Sprite(
                bmp('crack', CONFIG.assetDir, CONFIG.crackFile));
            this._staggerCrack.x = -CONFIG.gaugeWidth / 2;
            this._staggerCrack.y = 0;
            this._staggerCrack.visible = false;
            this.addChild(this._staggerCrack);
            this._staggerSigil = new Sprite();
            this._staggerSigil.anchor.x = 0.5;
            this._staggerSigil.anchor.y = 0.5;
            this._staggerSigil.x = 0;
            this._staggerSigil.y = CONFIG.gaugeHeight / 2;
            this._staggerSigil.visible = false;
            this.addChild(this._staggerSigil);
            this._staggerFlash = new Sprite();
            this._staggerFlash.bitmap = new Bitmap(1, 1);
            this._staggerFlash.bitmap.fillRect(0, 0, 1, 1, '#f4f4f4');
            this._staggerFlash.x = -CONFIG.gaugeWidth / 2;
            this._staggerFlash.scale.x = CONFIG.gaugeWidth;
            this._staggerFlash.scale.y = CONFIG.gaugeHeight;
            this._staggerFlash.visible = false;
            this.addChild(this._staggerFlash);
        };

        var _BS_Gauge_update = Sprite_ChargeGauge.prototype.update;
        Sprite_ChargeGauge.prototype.update = function() {
            _BS_Gauge_update.call(this);
            var enemy = this._battler;
            if (!enemy || !this._staggerFx) return;
            var fx = this._staggerFx;
            var st = ensureState(enemy);
            var element = enemyElement(enemy);
            var known = isDiscovered(enemy);
            var boss = isBoss(enemy);

            var bgKey = element && known ? element : 'base';
            if (fx.lastBgKey !== bgKey) {
                fx.lastBgKey = bgKey;
                this._bgSprite.bitmap = gaugeBitmap(enemy);
            }
            var locked = st.active && !boss;
            var desat = locked || fx.ending ? CONFIG.lockedDesaturation
                : (element && !known ? CONFIG.incognitoDesaturation : 0);
            if (fx.lastDesat !== desat) {
                fx.lastDesat = desat;
                setDesat(this._bgSprite, desat);
                setDesat(this._fillSprite, desat);
                setDesat(this._prevFillSprite, desat);
            }

            // Crack: continuous left-to-right reveal.
            var targetRatio = st.active && boss ? 1
                : clamp01(st.buildup / threshold(enemy));
            if (locked || fx.ending) targetRatio = 0;
            st.displayRatio += (targetRatio - st.displayRatio) *
                CONFIG.crackGrowLerp;
            if (Math.abs(targetRatio - st.displayRatio) < 0.004) {
                st.displayRatio = targetRatio;
            }
            var crackW = Math.ceil(CONFIG.gaugeWidth * st.displayRatio);
            if (crackW !== fx.lastCrackW) {
                fx.lastCrackW = crackW;
                if (crackW > 0) {
                    this._staggerCrack.setFrame(0, 0, crackW,
                        CONFIG.gaugeHeight);
                }
            }
            if (fx.crackFade > 0) {
                fx.crackFade--;
                this._staggerCrack.visible = crackW > 0;
                this._staggerCrack.opacity = Math.round(255 *
                    fx.crackFade / CONFIG.bossCrackFadeFrames);
                if (fx.crackFade === 0) st.displayRatio = 0;
            } else {
                this._staggerCrack.opacity = 255;
                this._staggerCrack.visible = crackW > 0 && !locked &&
                    !fx.ending;
            }

            // Sigil selection and animation.
            var sigilKind = '';
            if (locked || fx.ending) sigilKind = 'lock';
            else if (element && !known) sigilKind = 'question';
            else if (element) sigilKind = element;
            if (fx.lastSigilKey !== sigilKind) {
                fx.lastSigilKey = sigilKind;
                fx.sigilFrame = 0;
                fx.sigilPlaying = false;
                if (sigilKind) {
                    this._staggerSigil.bitmap = sigilBitmap(sigilKind);
                }
            }
            this._staggerSigil.visible = !!sigilKind && this.visible;
            if (sigilKind === 'lock') {
                if (fx.lockMode) {
                    fx.lockTimer++;
                    if (fx.lockTimer >= CONFIG.lockFrameDuration) {
                        fx.lockTimer = 0;
                        if (fx.lockMode === 'closing') {
                            fx.lockFrame--;
                            if (fx.lockFrame <= 0) {
                                fx.lockFrame = 0;
                                fx.lockMode = '';
                            }
                        } else {
                            fx.lockFrame++;
                            if (fx.lockFrame >= CONFIG.lockFrames - 1) {
                                fx.lockFrame = CONFIG.lockFrames - 1;
                                fx.lockMode = '';
                                fx.ending = false;
                                fx.flash = CONFIG.restoreFlashFrames;
                                fx.lastDesat = -1;
                                fx.lastSigilKey = '';
                            }
                        }
                    }
                }
                this._staggerSigil.setFrame(
                    Math.max(0, fx.lockFrame) * CONFIG.lockFrameWidth, 0,
                    CONFIG.lockFrameWidth, CONFIG.lockFrameHeight);
            } else if (sigilKind === 'question') {
                this._staggerSigil.setFrame(0, 0,
                    CONFIG.questionSize, CONFIG.questionSize);
            } else if (sigilKind) {
                if (!fx.sigilPlaying) {
                    fx.sigilTimer++;
                    fx.sigilFrame = 0;
                    if (fx.sigilTimer >= CONFIG.sigilIntervalFrames) {
                        fx.sigilTimer = 0;
                        fx.sigilPlaying = true;
                    }
                } else {
                    fx.sigilTimer++;
                    fx.sigilFrame = Math.min(CONFIG.sigilFrames - 1,
                        Math.floor(fx.sigilTimer /
                            CONFIG.sigilFrameDuration));
                    if (fx.sigilTimer >= CONFIG.sigilFrames *
                            CONFIG.sigilFrameDuration) {
                        fx.sigilPlaying = false;
                        fx.sigilTimer = 0;
                        fx.sigilFrame = 0;
                    }
                }
                this._staggerSigil.setFrame(
                    fx.sigilFrame * CONFIG.sigilFrameWidth, 0,
                    CONFIG.sigilFrameWidth, CONFIG.sigilFrameHeight);
            }

            if (fx.flash > 0) {
                fx.flash--;
                this._staggerFlash.visible = true;
                this._staggerFlash.opacity = Math.round(220 *
                    fx.flash / Math.max(CONFIG.breakFlashFrames,
                        CONFIG.discoveryFlashFrames));
            } else this._staggerFlash.visible = false;

            if (fx.shake > 0) {
                fx.shake--;
                this.x += Math.round(Math.sin(fx.shake * 2.4) *
                    CONFIG.breakShakePixels *
                    fx.shake / CONFIG.breakShakeFrames);
            }

            // Boss vulnerability: soft red pulse on battler sprite.
            var spr = this._battlerSprite;
            if (spr && boss && st.active && enemy.isAlive && enemy.isAlive()) {
                var phase = (Graphics.frameCount %
                    CONFIG.bossPulsePeriodFrames) /
                    CONFIG.bossPulsePeriodFrames;
                var wave = 0.5 - 0.5 * Math.cos(phase * Math.PI * 2);
                var gb = Math.round(255 - (255 -
                    CONFIG.bossPulseMinGreenBlue) * wave);
                spr.tint = (255 << 16) | (gb << 8) | gb;
                spr._staggerPulseTint = true;
            } else if (spr && spr._staggerPulseTint) {
                spr.tint = 0xffffff;
                spr._staggerPulseTint = false;
            }
        };
    }

    // ---- Damage, discovery, buildup ----
    if (typeof Scene_Battle !== 'undefined') {
        var _BS_applyDamage = Scene_Battle.prototype.applyDamage;
        Scene_Battle.prototype.applyDamage = function(
                attacker, target, damage, style, hitIndex, totalHits, action) {
            var act = action || this._pendingAction;
            var type = damageType(act, attacker);
            var hpDamage = type === 1 || type === 5;
            var enemy = target && target.isEnemy && target.isEnemy()
                ? target : null;
            var finalDamage = damage;
            if (enemy && hpDamage && damage > 0) {
                var before = ensureState(enemy);
                if (before.active && isBoss(enemy)) {
                    finalDamage = Math.max(1, Math.round(damage *
                        CONFIG.bossDamageTakenMultiplier));
                }
            }
            _BS_applyDamage.call(this, attacker, target, finalDamage,
                style, hitIndex, totalHits, action);
            if (!enemy || !hpDamage || !(finalDamage > 0)) return;
            if (!enemy.isAlive || !enemy.isAlive()) return;

            var element = actionElement(act, attacker);
            var rel = relation(enemy, element);
            var st = ensureState(enemy);

            if (rel === 'weak' && enemyElement(enemy) &&
                    !isDiscovered(enemy)) {
                discovered[String(enemy._enemyId)] = true;
                var gauge = gaugeFor(this, enemy);
                if (gauge && gauge._staggerFx) {
                    gauge._staggerFx.flash = CONFIG.discoveryFlashFrames;
                    gauge._staggerFx.lastBgKey = '';
                    gauge._staggerFx.lastSigilKey = '';
                    gauge._staggerFx.lastDesat = -1;
                }
            }
            if (rel === 'weak' || rel === 'resist') {
                var popupKey = rel + ':' + enemy.index() + ':' +
                    enemy._enemyId;
                var seen = act && act._staggerPopupKeys;
                if (!seen || !seen[popupKey]) {
                    if (act) {
                        if (!act._staggerPopupKeys) {
                            act._staggerPopupKeys = {};
                        }
                        act._staggerPopupKeys[popupKey] = true;
                    }
                    spawnTextPopup(this, enemy, rel, totalHits);
                }
            }
            if (st.active) return; // no accumulation while staggered
            st.buildup += finalDamage * efficiency(enemy, element);
            if (st.buildup >= threshold(enemy)) startBreak(this, enemy);
        };

        // Normal enemy: skip its next turn, then unlock presentation.
        var _BS_turnStart = Scene_Battle.prototype._runTurnStartNegativeStatus;
        Scene_Battle.prototype._runTurnStartNegativeStatus = function(step) {
            var battler = step.battler || this._currentBattler;
            if (battler && battler.isEnemy && battler.isEnemy() &&
                    !isBoss(battler)) {
                var st = ensureState(battler);
                if (st.active &&
                        (battler._battleTurnCount || 0) > st.breakTurnCount) {
                    st.turnsLeft--;
                    if (st.turnsLeft <= 0) endStagger(this, battler);
                    battler._charge = 0;
                    if (window.BattleManager && BattleManager.announce) {
                        BattleManager.announce(
                            battler.name ? battler.name() : '', 'Staggered');
                    }
                    this._turnQueue = [{ kind: 'turn_end_status',
                        battler: battler }];
                    this._activeStep = null;
                    return;
                }
            }
            _BS_turnStart.call(this, step);
        };

        // Break during the enemy's own pre-action window interrupts
        // that turn immediately; break during execution skips next.
        var _BS_actionSelect = Scene_Battle.prototype._runActionSelectTarget;
        Scene_Battle.prototype._runActionSelectTarget = function(step) {
            var battler = step.battler || this._currentBattler;
            if (battler && battler.isEnemy && battler.isEnemy() &&
                    !isBoss(battler) && ensureState(battler).active) {
                endStagger(this, battler);
                battler._charge = 0;
                if (window.BattleManager && BattleManager.announce) {
                    BattleManager.announce(
                        battler.name ? battler.name() : '', 'Staggered');
                }
                this._turnQueue = [{ kind: 'turn_end_status',
                    battler: battler }];
                this._activeStep = null;
                return;
            }
            _BS_actionSelect.call(this, step);
        };

        // Boss vulnerability lasts through two subsequent boss turns.
        var _BS_finishTurn = Scene_Battle.prototype.finishTurn;
        Scene_Battle.prototype.finishTurn = function() {
            var battler = this._currentBattler;
            if (battler && battler.isEnemy && battler.isEnemy() &&
                    isBoss(battler)) {
                var st = ensureState(battler);
                if (st.active &&
                        (battler._battleTurnCount || 0) > st.breakTurnCount) {
                    st.turnsLeft--;
                    if (st.turnsLeft <= 0) endStagger(this, battler);
                }
            }
            _BS_finishTurn.call(this);
        };

        var _BS_update = Scene_Battle.prototype.update;
        Scene_Battle.prototype.update = function() {
            _BS_update.call(this);
            updatePopups();
        };
        var _BS_terminate = Scene_Battle.prototype.terminate;
        Scene_Battle.prototype.terminate = function() {
            for (var i = 0; i < popupPool.length; i++) {
                popupPool[i].active = false;
                popupPool[i].sprite.visible = false;
            }
            if (_BS_terminate) _BS_terminate.call(this);
        };
    }

    // ---- Save-file discovery ----
    if (typeof DataManager !== 'undefined' && DataManager) {
        if (DataManager.setupNewGame) {
            var _BS_setupNewGame = DataManager.setupNewGame;
            DataManager.setupNewGame = function() {
                _BS_setupNewGame.call(this);
                discovered = {};
            };
        }
        if (DataManager.makeSaveContents) {
            var _BS_makeSave = DataManager.makeSaveContents;
            DataManager.makeSaveContents = function() {
                var contents = _BS_makeSave.call(this);
                var copy = {};
                for (var k in discovered) {
                    if (discovered.hasOwnProperty(k) && discovered[k]) {
                        copy[k] = true;
                    }
                }
                contents.battleStagger = { discovered: copy };
                return contents;
            };
        }
        if (DataManager.extractSaveContents) {
            var _BS_extractSave = DataManager.extractSaveContents;
            DataManager.extractSaveContents = function(contents) {
                _BS_extractSave.call(this, contents);
                discovered = {};
                var saved = contents && contents.battleStagger &&
                    contents.battleStagger.discovered;
                if (saved) {
                    for (var k in saved) {
                        if (saved.hasOwnProperty(k) && saved[k]) {
                            discovered[String(k)] = true;
                        }
                    }
                }
            };
        }
    }

    window.BattleStagger = {
        config: CONFIG,
        enemyElement: enemyElement,
        isBoss: isBoss,
        isDiscovered: isDiscovered,
        threshold: threshold,
        state: function(enemy) {
            var st = ensureState(enemy);
            return { buildup: st.buildup, active: st.active,
                turnsLeft: st.turnsLeft,
                ratio: clamp01(st.buildup / threshold(enemy)) };
        },
        discover: function(enemyId) {
            discovered[String(enemyId)] = true;
        },
        discoveredIds: function() {
            var out = [];
            for (var k in discovered) {
                if (discovered.hasOwnProperty(k) && discovered[k]) out.push(k);
            }
            return out;
        }
    };
})();
