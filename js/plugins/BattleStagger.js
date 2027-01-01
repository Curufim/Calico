/*:
 * @plugindesc v1.0.1 Enemy stagger: elemental discovery, cracked action gauges, stun status, boss vulnerability.
 * @author Ozma
 *
 * @help
 * BattleStagger.js
 * Enemy note tags: $fire, $water, $earth, $boss.
 * Optional threshold override: $stagger:0.5 (max-HP ratio) or
 * $stagger:120 (flat stagger points). Skill/item element uses the
 * existing $fire/$water/$earth/$physical or $element:<name> note.
 * Assets: img/battleui/. Edit CONFIG at the top of this file.
 */
(function() {
    'use strict';

    // ============================================================
    // CONFIG: edit stagger tuning here.
    // ============================================================
    var CONFIG = {
        assetDir: 'img/battleui/',
        baseGaugeDir: 'img/battleui/',
        baseGaugeFile: 'enemy_action_empty',
        fullGaugeFile: 'enemy_action_full',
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
        staggeredFile: 'text_staggered',
        vulnerableFile: 'text_vulnerable',
        breakSe: { name: 'Break', volume: 90, pitch: 100, pan: 0 },

        normalThresholdRatio: 0.35,
        thresholdVariance: 0.10, // +/-10%, rolled spawn + after break
        bossThresholdRatio: 0.45,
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
        lockFrameDuration: 12, // 6 frames = 72f total

        popupExtraFrames: 24,
        popupMultihitExtraPerHit: 8,
        popupMaxExtraFrames: 72,
        popupPoolSize: 12,
        popupSequentialDelayFrames: 36,
        weakPopFrames: 22,
        weakShakeFrames: 22, // pop phase only; then settled
        weakShakePixels: 3.5,
        weakFloatPixels: 18, // upward drift during fade-out
        drainTint: 0x46557f, // navy/gray tint on enemy_action_full
        lockPulsePeriodFrames: 72,
        lockPulseMinOpacity: 185,
        weakPopupWidth: 63,
        weakPopupHeight: 19,
        resistPopupWidth: 84,
        resistPopupHeight: 22,
        staggeredPopupWidth: 144,
        staggeredPopupHeight: 23,
        vulnerablePopupWidth: 165,
        vulnerablePopupHeight: 23,
        staggeredPopFrames: 18,
        staggeredExtraFrames: 36, // longer than weak/resist popups
        staggeredSlidePixels: 28, // short left slide during fade-out
        spriteFlashFrames: 48, // white flash on staggered enemy sprite
        spriteFlashPeakAlpha: 220,
        breakHitStopFrames: 8,
        breakSlowFrames: 30, // real frames held at breakSlowScale
        breakSlowScale: 0.35,
        breakSlowRecoveryFrames: 18, // ease scale back to 1
        // Full-screen white flash on break (OP order): real-time
        // decay across the hit-stop + slow-motion hold, paired
        // with the existing Break SE. 24f covers the 8f hit-stop
        // and the first half of the 30f slow hold.
        screenFlashFrames: 24,
        screenFlashPeakAlpha: 150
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
    function isStunned(enemy) {
        // C1: scalar read from the authoritative status table;
        // hasSvStatus() lowercases/allocates per gauge per frame.
        if (!enemy) return false;
        var turns = enemy._svStatusTurns;
        if (turns) return turns.stun > 0;
        return !!(enemy.hasSvStatus && enemy.hasSvStatus('stun'));
    }
    function baseThreshold(enemy) {
        var note = noteOf(enemyData(enemy));
        var m = note.match(/\$stagger:\s*([0-9]*\.?[0-9]+)/i);
        if (m) {
            var v = Number(m[1]);
            if (v > 0) return v <= 2 ? Math.max(1, enemy.mhp * v) : v;
        }
        return Math.max(1, enemy.mhp * (isBoss(enemy)
            ? CONFIG.bossThresholdRatio : CONFIG.normalThresholdRatio));
    }
    function rollThreshold(enemy) {
        var variance = Math.max(0, CONFIG.thresholdVariance || 0);
        var factor = 1 - variance + Math.random() * variance * 2;
        return Math.max(1, baseThreshold(enemy) * factor);
    }
    function ensureState(enemy) {
        if (!enemy._staggerState) {
            enemy._staggerState = {
                buildup: 0, active: false, turnsLeft: 0,
                breakTurnCount: -1, displayRatio: 0,
                thresholdValue: rollThreshold(enemy)
            };
        }
        return enemy._staggerState;
    }
    function threshold(enemy) {
        return ensureState(enemy).thresholdValue;
    }
    function isDiscovered(enemy) {
        var e = enemyElement(enemy);
        return !e || !!discovered[enemy._enemyId];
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

    // ---- Weak / resist / break popups (pooled sprites) ----
    var popupPool = [];
    function isBreakPopupKind(kind) {
        return kind === 'staggered' || kind === 'vulnerable';
    }
    function acquirePopup(scene) {
        for (var i = 0; i < popupPool.length; i++) {
            if (!popupPool[i].active) return popupPool[i];
        }
        if (popupPool.length >= CONFIG.popupPoolSize) {
            // Never steal break text; it stays above all other text.
            for (var j = 0; j < popupPool.length; j++) {
                if (!isBreakPopupKind(popupPool[j].kind)) {
                    return popupPool[j];
                }
            }
            return popupPool[0];
        }
        var p = { sprite: new Sprite(), active: false, frame: 0, delay: 0,
            duration: 1, kind: 'weak', baseX: 0, baseY: 0, enemy: null };
        p.sprite.anchor.x = 0.5;
        p.sprite.anchor.y = 1;
        p.sprite.visible = false;
        popupPool.push(p);
        return p;
    }
    function spawnTextPopup(scene, enemy, kind, totalHits, delayFrames) {
        if (!scene || !scene._battleField) return;
        var spr = battlerSpriteFor(scene, enemy);
        if (!spr) return;
        var p = acquirePopup(scene);
        var weak = kind === 'weak';
        var staggered = kind === 'staggered';
        var vulnerable = kind === 'vulnerable';
        var breakText = isBreakPopupKind(kind);
        var popupBmp = bmp(kind, CONFIG.assetDir,
            vulnerable ? CONFIG.vulnerableFile
                : staggered ? CONFIG.staggeredFile
                : weak ? CONFIG.weakFile : CONFIG.resistFile);
        if (p.sprite.bitmap !== popupBmp) {
            p.sprite.bitmap = popupBmp;
        }
        var popupW = vulnerable ? CONFIG.vulnerablePopupWidth
            : staggered ? CONFIG.staggeredPopupWidth
            : weak ? CONFIG.weakPopupWidth : CONFIG.resistPopupWidth;
        var popupH = vulnerable ? CONFIG.vulnerablePopupHeight
            : staggered ? CONFIG.staggeredPopupHeight
            : weak ? CONFIG.weakPopupHeight : CONFIG.resistPopupHeight;
        var popupFrame = p.sprite._frame;
        if (!popupFrame || popupFrame.x !== 0 ||
                popupFrame.y !== 0 || popupFrame.width !== popupW ||
                popupFrame.height !== popupH) {
            p.sprite.setFrame(0, 0, popupW, popupH);
        }
        var bounds = null;
        if (window.DoctrineCore && DoctrineCore.anchor &&
                DoctrineCore.anchor.battlerBounds) {
            if (!spawnTextPopup._boundsScratch) {
                spawnTextPopup._boundsScratch = {};
            }
            bounds = DoctrineCore.anchor.battlerBounds(spr,
                spawnTextPopup._boundsScratch);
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
        p.duration = base + extra +
            (breakText ? CONFIG.staggeredExtraFrames : 0);
        p.frame = 0;
        p.delay = Math.max(0, Math.floor(delayFrames || 0));
        p.kind = kind;
        p.enemy = enemy;
        p.active = true;
        p.sprite.visible = p.delay <= 0;
        p.sprite.opacity = 255;
        p.sprite.scale.x = 1;
        p.sprite.scale.y = 1;
        if (p.sprite.parent) p.sprite.parent.removeChild(p.sprite);
        if (breakText) {
            scene._battleField.addChild(p.sprite); // above all other text
        } else {
            // Weak above resist; both below any break text.
            var belowSprite = null;
            var belowIndex = Infinity;
            for (var wi = 0; wi < popupPool.length; wi++) {
                var other = popupPool[wi];
                if (other === p || !other.active ||
                        other.sprite.parent !== scene._battleField) continue;
                if (!isBreakPopupKind(other.kind) &&
                        !(kind === 'resist' && other.kind === 'weak' &&
                            other.enemy === enemy)) continue;
                var idx = scene._battleField.getChildIndex(other.sprite);
                if (idx < belowIndex) {
                    belowIndex = idx;
                    belowSprite = other.sprite;
                }
            }
            if (belowSprite) {
                scene._battleField.addChildAt(p.sprite,
                    scene._battleField.getChildIndex(belowSprite));
            } else scene._battleField.addChild(p.sprite);
        }
        p.sprite.x = p.baseX;
        p.sprite.y = p.baseY;
    }
    function updatePopups() {
        for (var i = 0; i < popupPool.length; i++) {
            var p = popupPool[i];
            if (!p.active) continue;
            if (p.delay > 0) {
                p.delay--;
                p.sprite.visible = p.delay <= 0;
                continue;
            }
            p.frame++;
            var t = p.frame / p.duration;
            if (t >= 1) {
                p.active = false;
                p.sprite.visible = false;
                continue;
            }
            var fadeIn = Math.min(1, p.frame / 6);
            var fadeOut = t > 0.78 ? Math.max(0, (1 - t) / 0.22) : 1;
            var popupOpacity = Math.round(255 * fadeIn * fadeOut);
            if (p.sprite.opacity !== popupOpacity) {
                p.sprite.opacity = popupOpacity;
            }
            if (isBreakPopupKind(p.kind)) {
                var sPopFrames = Math.max(1, CONFIG.staggeredPopFrames);
                var sPopT = Math.min(1, p.frame / sPopFrames);
                var sPop = p.frame < 10
                    ? 0.70 + 0.40 * (1 - Math.pow(1 - p.frame / 10, 3))
                    : 1.10 - 0.10 * Math.min(1,
                        (p.frame - 10) / Math.max(1, sPopFrames - 10));
                var slideT = t > 0.78
                    ? Math.min(1, (t - 0.78) / 0.22) : 0;
                var slideEase = slideT * slideT; // ease-in exit
                p.sprite.scale.x = sPop;
                p.sprite.scale.y = sPop;
                p.sprite.x = Math.round(p.baseX -
                    CONFIG.staggeredSlidePixels * slideEase);
                p.sprite.y = Math.round(p.baseY +
                    6 * (1 - (1 - Math.pow(1 - sPopT, 3))));
            } else if (p.kind === 'weak') {
                var popFrames = Math.max(1, CONFIG.weakPopFrames);
                var popT = Math.min(1, p.frame / popFrames);
                var popEase = 1 - Math.pow(1 - popT, 3);
                var pop = p.frame < 10
                    ? 0.72 + 0.38 * (1 - Math.pow(1 - p.frame / 10, 3))
                    : 1.10 - 0.10 * Math.min(1,
                        (p.frame - 10) / Math.max(1, popFrames - 10));
                var shake = 0;
                if (p.frame <= CONFIG.weakShakeFrames) {
                    var shakeT = Math.max(0, 1 - p.frame /
                        Math.max(1, CONFIG.weakShakeFrames));
                    shake = Math.sin(p.frame * 2.35) *
                        CONFIG.weakShakePixels * shakeT * shakeT;
                }
                var floatT = t > 0.78
                    ? Math.min(1, (t - 0.78) / 0.22) : 0;
                var floatEase = floatT * floatT * (3 - 2 * floatT);
                p.sprite.scale.x = pop;
                p.sprite.scale.y = pop;
                p.sprite.x = Math.round(p.baseX + shake);
                p.sprite.y = Math.round(p.baseY +
                    8 * (1 - popEase) -
                    CONFIG.weakFloatPixels * floatEase);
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

    // ---- Break screen flash (one pooled overlay, reused) ----
    // Bounded: a single 1x1 solid sprite scaled to the screen
    // (uniform color, same pattern as the gauge flash), created
    // once and reparented to the scene top on each break. No
    // per-frame allocation; decay runs in real frames from the
    // Scene_Battle update wrapper, outside the slow-motion gate,
    // so it fades through the hit-stop and slow hold instead of
    // freezing with the simulation.
    var screenFlash = {
        sprite: null, framesLeft: 0, totalFrames: 1, owner: null
    };
    function triggerScreenFlash(scene, enemy) {
        if (!scene || !scene.addChild) return;
        if (!screenFlash.sprite) {
            screenFlash.sprite = new Sprite();
            screenFlash.sprite.bitmap = new Bitmap(1, 1);
            screenFlash.sprite.bitmap.fillRect(0, 0, 1, 1, '#f4f4f4');
            screenFlash.sprite.visible = false;
        }
        var spr = screenFlash.sprite;
        spr.x = 0;
        spr.y = 0;
        spr.scale.x = (typeof Graphics !== 'undefined' &&
            Graphics.width) || 960;
        spr.scale.y = (typeof Graphics !== 'undefined' &&
            Graphics.height) || 540;
        // A second break refreshes the flash; it never stacks.
        screenFlash.totalFrames = Math.max(1,
            Math.floor(CONFIG.screenFlashFrames) || 1);
        screenFlash.framesLeft = screenFlash.totalFrames;
        screenFlash.owner = enemy || null;
        spr.opacity = Math.max(0, Math.min(255,
            Math.round(CONFIG.screenFlashPeakAlpha) || 0));
        spr.visible = spr.opacity > 0;
        scene.addChild(spr); // top of the scene
    }
    function updateScreenFlash() {
        if (screenFlash.framesLeft <= 0) return;
        screenFlash.framesLeft--;
        var spr = screenFlash.sprite;
        if (!spr) {
            screenFlash.framesLeft = 0;
            screenFlash.owner = null;
            return;
        }
        if (screenFlash.framesLeft <= 0) {
            spr.visible = false;
            spr.opacity = 0;
            screenFlash.owner = null;
            return;
        }
        var t = 1 - screenFlash.framesLeft / screenFlash.totalFrames;
        spr.opacity = Math.round(Math.max(0, Math.min(255,
            CONFIG.screenFlashPeakAlpha)) * Math.pow(1 - t, 1.6));
        spr.visible = spr.opacity > 0;
    }
    function cancelScreenFlash(enemy) {
        // Death precedence: a lethal hit on the flash owner
        // removes its flash; another enemy's death does not
        // cancel a live break flash.
        if (enemy && screenFlash.owner !== enemy) return;
        screenFlash.framesLeft = 0;
        screenFlash.owner = null;
        if (screenFlash.sprite) {
            screenFlash.sprite.visible = false;
            screenFlash.sprite.opacity = 0;
        }
    }
    function cancelStaggerForDeath(scene, enemy) {
        cancelScreenFlash(enemy);
        var st = ensureState(enemy);
        st.buildup = 0;
        st.active = false;
        st.turnsLeft = 0;
        if (enemy.removeSvStatus) enemy.removeSvStatus('stun');
        var gauge = gaugeFor(scene, enemy);
        if (gauge && gauge._staggerFx) {
            gauge._staggerFx.flash = 0;
            gauge._staggerFx.shake = 0;
            gauge._staggerFx.spriteFlash = 0;
            if (gauge._staggerFlash) gauge._staggerFlash.visible = false;
        }
        for (var i = 0; i < popupPool.length; i++) {
            if (popupPool[i].active &&
                    isBreakPopupKind(popupPool[i].kind) &&
                    popupPool[i].enemy === enemy) {
                popupPool[i].active = false;
                popupPool[i].sprite.visible = false;
            }
        }
        var spr = battlerSpriteFor(scene, enemy);
        if (spr && spr._staggerSpriteFlash && spr.setBlendColor) {
            spr.setBlendColor([0, 0, 0, 0]);
            spr._staggerSpriteFlash = false;
        }
        if (spr && spr._staggerPulseTint) {
            spr.tint = 0xffffff;
            spr._staggerPulseTint = false;
        }
    }
    function triggerBreakSlowMotion(scene) {
        if (!scene) return;
        if (scene.triggerHitStop) {
            scene.triggerHitStop(CONFIG.breakHitStopFrames);
        }
        var slow = scene._staggerSlowMotion;
        if (!slow) {
            slow = scene._staggerSlowMotion = {
                holdFrames: 0, recoveryFrames: 0, accumulator: 0
            };
        }
        // A second break refreshes the effect instead of stacking
        // durations or slowing below the configured scale.
        slow.holdFrames = Math.max(slow.holdFrames,
            Math.max(0, Math.floor(CONFIG.breakSlowFrames) || 0));
        slow.recoveryFrames = Math.max(0,
            Math.floor(CONFIG.breakSlowRecoveryFrames) || 0);
        slow.accumulator = Math.min(slow.accumulator, 0.999);
    }
    function staggerSlowScale(scene) {
        var slow = scene && scene._staggerSlowMotion;
        if (!slow) return 1;
        var floor = Math.max(0.05, Math.min(1,
            Number(CONFIG.breakSlowScale) || 1));
        if (slow.holdFrames > 0) return floor;
        var recovery = Math.max(0,
            Math.floor(CONFIG.breakSlowRecoveryFrames) || 0);
        if (slow.recoveryFrames > 0 && recovery > 0) {
            var t = 1 - slow.recoveryFrames / recovery;
            var eased = 1 - Math.pow(1 - t, 3);
            return floor + (1 - floor) * eased;
        }
        return 1;
    }
    function advanceStaggerSlowMotion(scene) {
        var slow = scene && scene._staggerSlowMotion;
        if (!slow || (slow.holdFrames <= 0 &&
                slow.recoveryFrames <= 0)) return true;
        // Existing hit-stop owns the first real frames. Slow time
        // starts only after it drains, preserving 8f freeze + 30f
        // at 0.35x + eased recovery.
        if (scene.isHitStopActive && scene.isHitStopActive()) {
            return true;
        }
        var scale = staggerSlowScale(scene);
        if (slow.holdFrames > 0) slow.holdFrames--;
        else if (slow.recoveryFrames > 0) slow.recoveryFrames--;
        slow.accumulator += scale;
        if (slow.accumulator < 1) return false;
        slow.accumulator -= 1;
        if (slow.holdFrames <= 0 && slow.recoveryFrames <= 0) {
            slow.accumulator = 0;
        }
        return true;
    }
    function startBreak(scene, enemy) {
        if (!enemy || enemy.hp <= 0 ||
                (enemy.isDead && enemy.isDead())) return;
        var st = ensureState(enemy);
        var boss = isBoss(enemy);
        st.buildup = 0;
        // Boss stagger remains a vulnerability window. Non-boss
        // stagger is only the trigger: the skip itself is the
        // negative BattleStatus 'stun' effect.
        st.active = boss;
        st.breakTurnCount = enemy._battleTurnCount || 0;
        st.turnsLeft = boss ? CONFIG.bossVulnerableTurns : 0;
        st.thresholdValue = rollThreshold(enemy);
        enemy._charge = 0;
        if (!boss && enemy.applySvStatus) {
            enemy.applySvStatus('stun', CONFIG.normalStunTurns);
        }
        playBreakSe();
        triggerBreakSlowMotion(scene);
        triggerScreenFlash(scene, enemy);
        var gauge = gaugeFor(scene, enemy);
        if (gauge && gauge._staggerFx) {
            gauge._staggerFx.flash = CONFIG.breakFlashFrames;
            gauge._staggerFx.shake = CONFIG.breakShakeFrames;
            gauge._staggerFx.spriteFlash = CONFIG.spriteFlashFrames;
            gauge._staggerFx.lockFrame = boss ? -1 : 5;
            gauge._staggerFx.lockTimer = 0;
            gauge._staggerFx.lockMode = boss ? '' : 'closing';
            gauge._staggerFx.ending = false;
            gauge._staggerFx.crackFade = 0;
        }
        spawnTextPopup(scene, enemy,
            boss ? 'vulnerable' : 'staggered', 1, 0);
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
                flash: 0, shake: 0, spriteFlash: 0,
                lockFrame: -1, lockTimer: 0,
                lockMode: '', ending: false, crackFade: 0,
                sigilTimer: Math.floor(Math.random() *
                    CONFIG.sigilStartNoiseFrames),
                sigilFrame: 0, sigilPlaying: false,
                lastBgKey: '', lastSigilKey: '', lastDesat: -1,
                wasLocked: false,
                lastCrackW: -1, lastDrainW: -1
            };
            this._staggerDrain = new Sprite(bmp('gauge_full',
                CONFIG.baseGaugeDir, CONFIG.fullGaugeFile));
            this._staggerDrain.tint = CONFIG.drainTint;
            this._staggerDrain.x = -CONFIG.gaugeWidth / 2;
            this._staggerDrain.y = 0;
            this._staggerDrain.visible = false;
            this.addChild(this._staggerDrain);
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
            if (enemy.hp <= 0 || (enemy.isDead && enemy.isDead())) {
                // Death owns the gauge fade; stagger presentation
                // does not advance or change on a dead enemy.
                // C3: run the cleanup once, then settled exit
                // (revive clears the flag via the alive path).
                if (fx.deadSettled) return;
                fx.deadSettled = true;
                fx.flash = 0;
                fx.shake = 0;
                fx.spriteFlash = 0;
                if (this._staggerFlash.visible) {
                    this._staggerFlash.visible = false;
                }
                var deadSpr = this._battlerSprite;
                if (deadSpr && deadSpr._staggerSpriteFlash &&
                        deadSpr.setBlendColor) {
                    deadSpr.setBlendColor([0, 0, 0, 0]);
                    deadSpr._staggerSpriteFlash = false;
                }
                if (deadSpr && deadSpr._staggerPulseTint) {
                    if (deadSpr.tint !== 0xffffff) {
                        deadSpr.tint = 0xffffff;
                    }
                    deadSpr._staggerPulseTint = false;
                }
                return;
            }
            if (fx.deadSettled) fx.deadSettled = false;
            var st = ensureState(enemy);
            var element = enemyElement(enemy);
            var known = isDiscovered(enemy);
            var boss = isBoss(enemy);

            var bgKey = element && known ? element : 'base';
            if (fx.lastBgKey !== bgKey) {
                fx.lastBgKey = bgKey;
                this._bgSprite.bitmap = gaugeBitmap(enemy);
            }
            var locked = !boss && isStunned(enemy);
            if (locked && !fx.wasLocked) {
                fx.lockFrame = 5;
                fx.lockTimer = 0;
                fx.lockMode = 'closing';
                fx.ending = false;
            } else if (!locked && fx.wasLocked) {
                fx.lockFrame = 0;
                fx.lockTimer = 0;
                fx.lockMode = 'opening';
                fx.ending = true;
            }
            fx.wasLocked = locked;
            var desat = locked || fx.ending ? CONFIG.lockedDesaturation
                : (element && !known ? CONFIG.incognitoDesaturation : 0);
            if (fx.lastDesat !== desat) {
                fx.lastDesat = desat;
                // OP order: desaturation applies only to the
                // action frame/empty sprite. The fill sprites
                // (enemy_action_full, incl. the speed-transition
                // previous fill) are never desaturated; clear
                // explicitly so no earlier state can linger.
                // The drain overlay (also enemy_action_full)
                // never receives desaturation either.
                setDesat(this._bgSprite, desat);
                setDesat(this._fillSprite, 0);
                setDesat(this._prevFillSprite, 0);
            }

            if (locked || fx.ending) {
                if (this._fillSprite.visible) {
                    this._fillSprite.visible = false;
                }
                if (this._prevFillSprite.visible) {
                    this._prevFillSprite.visible = false;
                }
                if (this._ghostSprite && this._ghostSprite.visible) {
                    this._ghostSprite.visible = false;
                }
                var drainRatio = locked
                    ? clamp01(1 - (enemy._charge || 0)) : 0;
                var drainW = Math.ceil(CONFIG.gaugeWidth * drainRatio);
                if (drainW !== fx.lastDrainW) {
                    fx.lastDrainW = drainW;
                    if (drainW > 0) {
                        this._staggerDrain.setFrame(0, 0, drainW,
                            CONFIG.gaugeHeight);
                    }
                }
                var drainVisible = drainW > 0;
                if (this._staggerDrain.visible !== drainVisible) {
                    this._staggerDrain.visible = drainVisible;
                }
            } else {
                if (this._staggerDrain.visible) {
                    this._staggerDrain.visible = false;
                }
                if (fx.lastDrainW !== -1) fx.lastDrainW = -1;
            }

            // Crack: continuous left-to-right reveal.
            var targetRatio = st.active && boss ? 1
                : clamp01(st.buildup /
                    Math.max(1, st.thresholdValue || 1));
            if (locked || fx.ending) targetRatio = 0;
            if (st.displayRatio !== targetRatio) {
                st.displayRatio += (targetRatio - st.displayRatio) *
                    CONFIG.crackGrowLerp;
                if (Math.abs(targetRatio - st.displayRatio) < 0.004) {
                    st.displayRatio = targetRatio;
                }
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
                var fadeVisible = crackW > 0;
                if (this._staggerCrack.visible !== fadeVisible) {
                    this._staggerCrack.visible = fadeVisible;
                }
                var crackOpacity = Math.round(255 *
                    fx.crackFade / CONFIG.bossCrackFadeFrames);
                if (this._staggerCrack.opacity !== crackOpacity) {
                    this._staggerCrack.opacity = crackOpacity;
                }
                if (fx.crackFade === 0) st.displayRatio = 0;
            } else {
                if (this._staggerCrack.opacity !== 255) {
                    this._staggerCrack.opacity = 255;
                }
                var crackVisible = crackW > 0 && !locked && !fx.ending;
                if (this._staggerCrack.visible !== crackVisible) {
                    this._staggerCrack.visible = crackVisible;
                }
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
            var sigilVisible = !!sigilKind && this.visible;
            if (this._staggerSigil.visible !== sigilVisible) {
                this._staggerSigil.visible = sigilVisible;
            }
            if (sigilKind === 'lock') {
                var lockPhase = (Graphics.frameCount %
                    CONFIG.lockPulsePeriodFrames) /
                    CONFIG.lockPulsePeriodFrames;
                var lockWave = 0.5 - 0.5 *
                    Math.cos(lockPhase * Math.PI * 2);
                var lockOpacity = Math.round(
                    CONFIG.lockPulseMinOpacity +
                    (255 - CONFIG.lockPulseMinOpacity) * lockWave);
                if (this._staggerSigil.opacity !== lockOpacity) {
                    this._staggerSigil.opacity = lockOpacity;
                }
                var lockGb = Math.round(255 - 42 * lockWave);
                var lockTint = (255 << 16) | (lockGb << 8) |
                    Math.round(255 - 90 * lockWave);
                if (this._staggerSigil.tint !== lockTint) {
                    this._staggerSigil.tint = lockTint;
                }
            } else {
                if (this._staggerSigil.opacity !== 255) {
                    this._staggerSigil.opacity = 255;
                }
                if (this._staggerSigil.tint !== 0xffffff) {
                    this._staggerSigil.tint = 0xffffff;
                }
            }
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
                fx.sigilFrameX = Math.max(0, fx.lockFrame) *
                    CONFIG.lockFrameWidth;
                fx.sigilFrameW = CONFIG.lockFrameWidth;
                fx.sigilFrameH = CONFIG.lockFrameHeight;
            } else if (sigilKind === 'question') {
                fx.sigilFrameX = 0;
                fx.sigilFrameW = CONFIG.questionSize;
                fx.sigilFrameH = CONFIG.questionSize;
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
                fx.sigilFrameX = fx.sigilFrame *
                    CONFIG.sigilFrameWidth;
                fx.sigilFrameW = CONFIG.sigilFrameWidth;
                fx.sigilFrameH = CONFIG.sigilFrameHeight;
            }
            if (sigilKind) {
                var sigilFrame = this._staggerSigil._frame;
                if (!sigilFrame || sigilFrame.x !== fx.sigilFrameX ||
                        sigilFrame.y !== 0 ||
                        sigilFrame.width !== fx.sigilFrameW ||
                        sigilFrame.height !== fx.sigilFrameH) {
                    this._staggerSigil.setFrame(fx.sigilFrameX, 0,
                        fx.sigilFrameW, fx.sigilFrameH);
                }
            }

            if (fx.flash > 0) {
                fx.flash--;
                if (!this._staggerFlash.visible) {
                    this._staggerFlash.visible = true;
                }
                var flashOpacity = Math.round(220 *
                    fx.flash / Math.max(CONFIG.breakFlashFrames,
                        CONFIG.discoveryFlashFrames));
                if (this._staggerFlash.opacity !== flashOpacity) {
                    this._staggerFlash.opacity = flashOpacity;
                }
            } else if (this._staggerFlash.visible) {
                this._staggerFlash.visible = false;
            }

            if (fx.shake > 0) {
                fx.shake--;
                this.x += Math.round(Math.sin(fx.shake * 2.4) *
                    CONFIG.breakShakePixels *
                    fx.shake / CONFIG.breakShakeFrames);
            }

            // White sprite flash on break: fast attack, ease-out decay.
            var spr = this._battlerSprite;
            if (spr && spr.setBlendColor) {
                if (fx.spriteFlash > 0) {
                    fx.spriteFlash--;
                    var flashTotal = Math.max(1, CONFIG.spriteFlashFrames);
                    var flashElapsed = flashTotal - fx.spriteFlash;
                    var flashT = flashElapsed / flashTotal;
                    var flashAlpha = flashElapsed < 4
                        ? flashElapsed / 4
                        : Math.pow(1 - flashT, 1.6);
                    spr.setBlendColor([255, 255, 255, Math.round(
                        CONFIG.spriteFlashPeakAlpha *
                        Math.max(0, Math.min(1, flashAlpha)))]);
                    spr._staggerSpriteFlash = fx.spriteFlash > 0;
                    if (fx.spriteFlash === 0) {
                        spr.setBlendColor([0, 0, 0, 0]);
                    }
                } else if (spr._staggerSpriteFlash) {
                    spr.setBlendColor([0, 0, 0, 0]);
                    spr._staggerSpriteFlash = false;
                }
            }

            // Boss vulnerability: soft red pulse on battler sprite.
            if (spr && boss && st.active && enemy.isAlive && enemy.isAlive()) {
                var phase = (Graphics.frameCount %
                    CONFIG.bossPulsePeriodFrames) /
                    CONFIG.bossPulsePeriodFrames;
                var wave = 0.5 - 0.5 * Math.cos(phase * Math.PI * 2);
                var gb = Math.round(255 - (255 -
                    CONFIG.bossPulseMinGreenBlue) * wave);
                var pulseTint = (255 << 16) | (gb << 8) | gb;
                if (spr.tint !== pulseTint) spr.tint = pulseTint;
                spr._staggerPulseTint = true;
            } else if (spr && spr._staggerPulseTint) {
                if (spr.tint !== 0xffffff) spr.tint = 0xffffff;
                spr._staggerPulseTint = false;
            }
        };
    }

    // ---- Damage, discovery, buildup ----
    if (typeof Scene_Battle !== 'undefined') {
        var _BS_applyDamage = Scene_Battle.prototype.applyDamage;
        Scene_Battle.prototype.applyDamage = function(
                attacker, target, damage, style, hitIndex, totalHits, action,
                hitElement) {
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
            var lethal = !!(enemy && hpDamage && finalDamage > 0 &&
                enemy.hp > 0 && finalDamage >= enemy.hp);
            var weakTpBonus = !!(enemy && hpDamage &&
                finalDamage > 0 && enemy.hp > 0 && attacker &&
                attacker.isActor && attacker.isActor() &&
                relation(enemy, hitElement ||
                    actionElement(act, attacker)) === 'weak');
            _BS_applyDamage.call(this, attacker, target, finalDamage,
                style, hitIndex, totalHits, action, hitElement);
            if (weakTpBonus && window.$gameParty &&
                    $gameParty.gainGroupTp) {
                // BattleEngine already charged 1 TP per damage
                // point; this matching bonus makes weakness hits
                // charge 2 TP per point, including lethal hits.
                $gameParty.gainGroupTp(
                    Math.max(0, Math.floor(finalDamage)));
            }
            if (!enemy || !hpDamage || !(finalDamage > 0)) return;
            if (lethal || enemy.hp <= 0 ||
                    (enemy.isAlive && !enemy.isAlive())) {
                // Death takes precedence: no discovery, popup, buildup,
                // break SE, lock, flash, shake or other stagger change.
                cancelStaggerForDeath(this, enemy);
                return;
            }

            var element = hitElement || actionElement(act, attacker);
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
                    var targetKey = enemy.index() + ':' + enemy._enemyId;
                    var popupState = act && act._staggerPopupState &&
                        act._staggerPopupState[targetKey];
                    var otherShown = popupState &&
                        popupState[rel === 'weak' ? 'resist' : 'weak'];
                    var delay = otherShown && rel === 'resist'
                        ? CONFIG.popupSequentialDelayFrames : 0;
                    if (act) {
                        if (!act._staggerPopupKeys) {
                            act._staggerPopupKeys = {};
                        }
                        if (!act._staggerPopupState) {
                            act._staggerPopupState = {};
                        }
                        if (!act._staggerPopupState[targetKey]) {
                            act._staggerPopupState[targetKey] = {};
                        }
                        act._staggerPopupKeys[popupKey] = true;
                        act._staggerPopupState[targetKey][rel] = true;
                    }
                    spawnTextPopup(this, enemy, rel, totalHits, delay);
                }
            }
            if (st.active || isStunned(enemy)) return; // no accumulation while staggered/stunned
            st.buildup += finalDamage * efficiency(enemy, element);
            if (st.buildup >= threshold(enemy)) startBreak(this, enemy);
        };

        // Stun applied during the enemy's own pre-action window
        // interrupts that turn immediately. Stun already present at
        // turn start is handled by BattleStatus skipTurn. Turn-end
        // ticks the status duration.
        var _BS_actionSelect = Scene_Battle.prototype._runActionSelectTarget;
        Scene_Battle.prototype._runActionSelectTarget = function(step) {
            var battler = step.battler || this._currentBattler;
            if (battler && battler.isEnemy && battler.isEnemy() &&
                    isStunned(battler)) {
                battler._charge = 0;
                if (window.BattleManager && BattleManager.announce) {
                    BattleManager.announce(
                        battler.name ? battler.name() : '', 'Stunned');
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
            // Battle simulation/children advance at the stagger
            // time scale. Weak/resist/staggered text remains
            // real-time so the break callout stays readable.
            if (advanceStaggerSlowMotion(this)) {
                _BS_update.call(this);
            }
            updatePopups();
            // Screen flash decays in real time through the
            // hit-stop / slow-motion window (see trigger).
            updateScreenFlash();
        };
        var _BS_terminate = Scene_Battle.prototype.terminate;
        Scene_Battle.prototype.terminate = function() {
            for (var i = 0; i < popupPool.length; i++) {
                popupPool[i].active = false;
                popupPool[i].sprite.visible = false;
            }
            cancelScreenFlash(null);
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
                threshold: st.thresholdValue,
                ratio: clamp01(st.buildup / st.thresholdValue) };
        },
        discover: function(enemyId) {
            discovered[String(enemyId)] = true;
        },
        slowMotionState: function(scene) {
            var slow = scene && scene._staggerSlowMotion;
            return {
                active: !!(slow && (slow.holdFrames > 0 ||
                    slow.recoveryFrames > 0)),
                scale: staggerSlowScale(scene),
                holdFrames: slow ? slow.holdFrames : 0,
                recoveryFrames: slow ? slow.recoveryFrames : 0,
                accumulator: slow ? slow.accumulator : 0,
                screenFlashFramesLeft: screenFlash.framesLeft
            };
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
