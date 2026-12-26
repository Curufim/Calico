/*:
 * @plugindesc v1.2.3 8-column state-based SV animation system (dash motion & echoes handled by BattleDashFX). Requires BattleEngine, BattleDashFX, BattleDeathAnim.
 * @author
 *
 * @help
 * BattleSprite.js v1.2.3
 * ======================
 * Load order (registered): BattleEngine -> BattleUI -> BattleDeathAnim
 * -> BattleDashFX -> BattleSprite (this file) -> BattleEnemyRule ->
 * BattleEnemyAI -> BattleSubMenu -> BattleStatus -> BattleDamage ->
 * BattleEnemyHealth -> BattleTarget. BattleCamera is unregistered and
 * not required.
 *
 * SHEET FORMAT
 * ------------
 * New format (default): 8 columns x N rows. Each row is one animation:
 *
 *   Row  0: Idle          (loop)
 *   Row  1: Dashing       (one-shot)
 *   Row  2: Casting       (one-shot, for skills)
 *   Row  3: Damage graze  (one-shot)
 *   Row  4: Damage hit    (one-shot)
 *   Row  5: Damage crit   (one-shot)
 *   Row  6: Low HP        (loop, auto when HP <= 30%)
 *   Row  7: Status negative (loop, override positive)
 *   Row  8: Status positive (loop)
 *   Row  9: Escape        (loop, on escape)
 *   Row 10: Item usage    (one-shot)
 *   Row 11: Attack        (default melee attack; loops while held)
 *   Row 12: Victory       (loop, on victory)
 *   Row 13: Dead          (8-frame collapse, holds on last frame for allies)
 *
 * NOTETAGS
 * --------
 *   $svlegacy                  Use legacy 9x6 sheet (unchanged behavior)
 *   $svrows:N                  Override row count
 *   $svframes:<state>=<count>  Override frame count
 *   $melee / $ranged / $magical Action tag mode for dash & cast animations
 *
 * Party default melee attacks (including counters/confusion) hold
 * row 11 'attack' at the dash goal; missing row 11 falls back to
 * looping 'dashing'. Enemy troop sprites use 'casting' for $magical and $ranged skills
 * and 'dashing' once in place for $melee skills; troop sprites do
 * not move or return. Party sprites cast only for $magical.
 * Dashing duration is split: durationParty for game party sprites and
 * durationTroop for game troop sprites.
 *
 * DEBUG
 * -----
 *   Plugin command:  SpriteAnim play <stateName>
 */
(function() {
    'use strict';

    var BattlerSV = window.Sprite_BattlerSV;
    if (!BattlerSV || !BattlerSV.prototype) {
        console.warn('[BattleSprite] Sprite_BattlerSV not found; skipping sprite prototype hooks.');
        return;
    }

    function validateRequiredBattleHooks() {
        var errors = [];
        if (!window.BattleEngine ||
                typeof Scene_Battle === 'undefined' ||
                !Scene_Battle.prototype ||
                typeof Scene_Battle.prototype.applyDamage !== 'function' ||
                typeof Scene_Battle.prototype._beginAction !== 'function' ||
                typeof Scene_Battle.prototype.endBattle !== 'function') {
            errors.push('BattleEngine Scene_Battle hooks are unavailable');
        }
        if (!window.BattleDeathAnim ||
                typeof window.BattleDeathAnim.isAnimating !== 'function') {
            errors.push('BattleDeathAnim API is unavailable');
        }
        if (typeof BattlerSV.prototype.startCustomDeathAnim !== 'function') {
            errors.push('BattleDeathAnim battler hook is unavailable');
        }
        if (typeof Scene_Battle.prototype._updateDashResolve !== 'function') {
            errors.push('BattleDashFX scene hook is unavailable');
        }
        if (typeof Game_Interpreter === 'undefined' ||
                !Game_Interpreter.prototype ||
                typeof Game_Interpreter.prototype.pluginCommand !== 'function') {
            errors.push('Game_Interpreter.pluginCommand is unavailable');
        }
        if (errors.length > 0) {
            throw new Error(
                '[BattleSprite] Required battle hooks failed:\n- ' +
                errors.join('\n- ')
            );
        }
    }

    validateRequiredBattleHooks();

    // ================================================================
    // State configuration
    // ================================================================
    var STATES = {
        idle:            { row: 0,  frames: 8, duration: 14, loop: true },
        dashing:         { row: 1,  frames: 8, durationParty: 4, durationTroop: 6, loop: false },
        casting:         { row: 2,  frames: 8, duration: 18, loop: false },
        damageGraze:     { row: 3,  frames: 8, duration: 18,  loop: false },
        damageHit:       { row: 4,  frames: 8, duration: 18,  loop: false },
        damageCrit:      { row: 5,  frames: 8, duration: 18, loop: false },
        lowHP:           { row: 6,  frames: 8, duration: 18, loop: true },
        statusNegative:  { row: 7,  frames: 8, duration: 18, loop: true },
        statusPositive:  { row: 8,  frames: 8, duration: 18, loop: true },
        escape:          { row: 9,  frames: 8, duration: 18, loop: true },
        itemUsage:       { row: 10, frames: 8, duration: 18, loop: false },
        attack:          { row: 11, frames: 8, duration: 10, loop: true },
        victory:         { row: 12, frames: 8, duration: 20, loop: true },
        dead:            { row: 13, frames: 8, duration: 18,  loop: false, holdOnComplete: true }
    };

    var LOW_HP_THRESHOLD = 0.30;
    var MAX_ROWS = 32;

    var POSITIVE_STATUS_TAGS = ['regen', 'haste', 'fury', 'immune', 'counter'];

    // ================================================================
    // Note tag helpers
    // ================================================================
    function getBattlerNote(battler) {
        if (!battler) return '';
        if (battler.isEnemy && battler.isEnemy() && $dataEnemies[battler._enemyId]) {
            return $dataEnemies[battler._enemyId].note || '';
        }
        if (battler.isActor && battler.isActor() && $dataActors[battler._actorId]) {
            return $dataActors[battler._actorId].note || '';
        }
        return '';
    }

    function isLegacyBattler(battler) {
        return /\$svlegacy\b/i.test(getBattlerNote(battler));
    }

    function readStateFrameOverride(battler, stateName) {
        var note = getBattlerNote(battler);
        var re = new RegExp('\\$svframes:' + stateName + '=(\\d+)', 'i');
        var m = note.match(re);
        if (m) {
            var n = Number(m[1]);
            if (n >= 1 && n <= 64) return n;
        }
        return null;
    }

    // ================================================================
    // Initialize — state fields
    // ================================================================
    var _BS_initialize = BattlerSV.prototype.initialize;
    BattlerSV.prototype.initialize = function(battler, isEnemy) {
        if (typeof _BS_initialize === 'function') _BS_initialize.call(this, battler, isEnemy);
        this._currentState = 'idle';
        this._persistentState = 'idle';
        this._spritePattern = 0;
        this._spriteTimer = 0;
        this._oneShotPlaying = false;
        this._frozen = false;
        this._deadStatePlayed = false;
        this._pendingShatter = false;
        this._allyDeathHold = false;
        this._attackAnimActive = false;
        this._attackAnimState = null;
    };

    // ================================================================
    // Legacy detection + frame size
    // ================================================================
    BattlerSV.prototype._isLegacySheet = function() {
        if (this._legacyCache == null) {
            this._legacyCache = isLegacyBattler(this._battler);
        }
        return this._legacyCache;
    };

    var _BS_computeFrameSize = BattlerSV.prototype._computeFrameSize;
    BattlerSV.prototype._computeFrameSize = function() {
        if (this._isLegacySheet()) {
            return (typeof _BS_computeFrameSize === 'function') ? _BS_computeFrameSize.call(this) : null;
        }
        if (!this.bitmap || !this.bitmap.isReady()) return null;
        if (this._cachedFrameSize) return this._cachedFrameSize;
        var w = this.bitmap.width, h = this.bitmap.height;
        if (w === 0 || h === 0) return null;
        var cols = 8;
        var rows = (this._battler && this._battler.svRows ? this._battler.svRows() : null);
        if (!rows) rows = Math.round(h / (w / 8));
        rows = Math.max(1, Math.min(MAX_ROWS, rows));
        this._cachedFrameSize = { fw: w / cols, fh: h / rows };
        return this._cachedFrameSize;
    };

    // ================================================================
    // Frame application
    // ================================================================
    var _BS_updateFrame = BattlerSV.prototype._updateFrame;
    BattlerSV.prototype._updateFrame = function() {
        if (this._isLegacySheet()) {
            return (typeof _BS_updateFrame === 'function') ? _BS_updateFrame.call(this) : undefined;
        }
        if (!this.bitmap || !this.bitmap.isReady() || this._usePlaceholder) return;
        var fs = this._computeFrameSize();
        if (!fs) return;
        var cfg = STATES[this._currentState] || STATES.idle;
        var frames = this._stateFrameCount(this._currentState);
        var row = cfg.row;
        var maxRow = Math.floor(this.bitmap.height / fs.fh) - 1;
        if (row > maxRow) row = 0;
        var pattern = Math.min(this._spritePattern, frames - 1);
        this.setFrame(pattern * fs.fw, row * fs.fh, fs.fw, fs.fh);
    };

    BattlerSV.prototype._stateFrameCount = function(stateName) {
        var cfg = STATES[stateName];
        if (!cfg) return 8;
        // m1: note regex was re-run per battler per frame (update +
        // frame apply). Override is static per battler/state; cache.
        if (!this._frameCountCache) this._frameCountCache = {};
        if (this._frameCountCache[stateName] != null) {
            return this._frameCountCache[stateName];
        }
        var override = readStateFrameOverride(this._battler, stateName);
        var frames = (override != null) ? override : cfg.frames;
        this._frameCountCache[stateName] = frames;
        return frames;
    };

    // ================================================================
    // State machine
    // ================================================================
    BattlerSV.prototype.playState = function(stateName) {
        if (this._isLegacySheet()) return false;
        var cfg = STATES[stateName];
        if (!cfg) return false;
        // Default melee attack row is held by BattleDashFX until
        // the database/preset action and current attack loop both
        // finish. Damage/cast/item one-shots must not replace it
        // mid-action (multihit plays the row once/looping, never
        // restarts per hit). Death/victory/escape may supersede.
        if (this._attackAnimActive && stateName !== this._attackAnimState &&
                stateName !== 'dead' && stateName !== 'victory' &&
                stateName !== 'escape') {
            return false;
        }
        if (stateName === 'dead' || stateName === 'victory' ||
                stateName === 'escape') {
            this._attackAnimActive = false;
            this._attackAnimState = null;
        }

        if (!cfg.loop) {
            if (this._oneShotPlaying && this._currentState === stateName) {
                return true;
            }
        }

        if (cfg.loop) {
            this._persistentState = stateName;
            if (!this._oneShotPlaying) {
                this._currentState = stateName;
                this._spritePattern = 0;
                this._spriteTimer = 0;
                this._frozen = false;
            }
        } else {
            this._oneShotPlaying = true;
            this._currentState = stateName;
            this._spritePattern = 0;
            this._spriteTimer = 0;
            this._frozen = false;
        }
        return true;
    };

    // MAJOR-18 authoritative casting-row duration in frames.
    BattlerSV.prototype.castingDurationFrames = function() {
        return Math.max(1, this._stateFrameCount('casting') *
            Math.max(1, this._stateDuration('casting') || 14));
    };

    BattlerSV.prototype.attackDurationFrames = function() {
        return Math.max(1, this._stateFrameCount('attack') *
            Math.max(1, this._stateDuration('attack') || 18));
    };

    BattlerSV.prototype._hasAttackRow = function() {
        if (this._isLegacySheet() || !this.bitmap ||
                !this.bitmap.isReady() || this._usePlaceholder) {
            return false;
        }
        var fs = this._computeFrameSize();
        if (!fs || !fs.fh) return false;
        var maxRow = Math.floor(this.bitmap.height / fs.fh) - 1;
        return STATES.attack.row <= maxRow;
    };

    // Starts row 11 once at dash arrival. BattleDashFX owns the
    // hold duration: updateSpriteAnimation loops this state until
    // stopAttackAnimation() at a loop boundary. Sheets without
    // row 11 fall back to looping row 1 'dashing' at the goal.
    BattlerSV.prototype.startAttackAnimation = function() {
        if (this._isLegacySheet()) return false;
        var stateName = this._hasAttackRow() ? 'attack' : 'dashing';
        this._attackAnimActive = true;
        this._attackAnimState = stateName;
        this._oneShotPlaying = true;
        this._currentState = stateName;
        this._spritePattern = 0;
        this._spriteTimer = 0;
        this._frozen = false;
        this._updateFrame();
        return true;
    };

    BattlerSV.prototype.stopAttackAnimation = function() {
        if (!this._attackAnimActive) return false;
        this._attackAnimActive = false;
        this._attackAnimState = null;
        this._oneShotPlaying = false;
        this._persistentState = this.determinePersistentState();
        this._currentState = this._persistentState;
        this._spritePattern = 0;
        this._spriteTimer = 0;
        this._frozen = false;
        this._updateFrame();
        return true;
    };

    BattlerSV.prototype._stateDuration = function(stateName) {
        var cfg = STATES[stateName] || STATES.idle;
        if (cfg.durationParty != null || cfg.durationTroop != null) {
            return this._isEnemy ? cfg.durationTroop : cfg.durationParty;
        }
        return cfg.duration;
    };

    BattlerSV.prototype.updateSpriteAnimation = function() {
        if (this._isLegacySheet()) return;
        if (this._frozen) return;

        var isDashMoving = (this._dashPhase === 'dash_out' || this._dashPhase === 'dash_return');
        if (this._currentState === 'dashing' && isDashMoving) {
            this._oneShotPlaying = true;
        }
        if (this._attackAnimActive) {
            this._currentState = this._attackAnimState || 'attack';
            this._oneShotPlaying = true;
        }

        var cfg = STATES[this._currentState] || STATES.idle;
        var frames = this._stateFrameCount(this._currentState);

        this._spriteTimer++;
        if (this._spriteTimer >= this._stateDuration(this._currentState)) {
            this._spriteTimer = 0;
            this._spritePattern++;

            if (this._spritePattern >= frames) {
                if (this._attackAnimActive || cfg.loop) {
                    this._spritePattern = 0;
                } else if (this._currentState === 'dashing' && isDashMoving) {
                    this._spritePattern = frames - 1;
                    this._oneShotPlaying = true;
                } else if (cfg.holdOnComplete) {
                    this._spritePattern = frames - 1;
                    this._frozen = true;
                    this._onOneShotComplete(this._currentState);
                } else {
                    this._oneShotPlaying = false;
                    this._onOneShotComplete(this._currentState);
                    this._currentState = this._persistentState || 'idle';
                    this._spritePattern = 0;
                }
            }
        }

        if (!this._attackAnimActive && !this._oneShotPlaying && !isDashMoving && this._battler && !this._battler.isDead()) {
            var desired = this.determinePersistentState();
            if (desired !== this._persistentState) {
                this._persistentState = desired;
                this._currentState = desired;
                this._spritePattern = 0;
                this._spriteTimer = 0;
            }
        }
    };

    BattlerSV.prototype.determinePersistentState = function() {
        if (!this._battler) return 'idle';
        if (this._battler.isDead()) return 'dead';

        if (window.BattleStatus) {
            var negTags = BattleStatus.NEGATIVE_STATUS_TAGS || [];
            for (var i = 0; i < negTags.length; i++) {
                if (this._battler.hasSvStatus && this._battler.hasSvStatus(negTags[i])) {
                    return 'statusNegative';
                }
            }
            for (var j = 0; j < POSITIVE_STATUS_TAGS.length; j++) {
                if (this._battler.hasSvStatus && this._battler.hasSvStatus(POSITIVE_STATUS_TAGS[j])) {
                    return 'statusPositive';
                }
            }
        }

        var hpRatio = this._battler.mhp > 0 ? this._battler.hp / this._battler.mhp : 0;
        if (hpRatio > 0 && hpRatio <= LOW_HP_THRESHOLD) return 'lowHP';

        return 'idle';
    };

    BattlerSV.prototype._onOneShotComplete = function(stateName) {
        if (stateName === 'dead' && !this._isEnemy) {
            this._allyDeathHold = true;
        }
        if (stateName === 'dead' && this._isEnemy && this._pendingShatter) {
            this._pendingShatter = false;
            this._deathStarted = false;
            this._deathFinished = false;
            if (typeof _BS_startCustomDeathAnim === 'function') {
                _BS_startCustomDeathAnim.call(this);
            }
        }
    };

    // ================================================================
    // Main update
    // ================================================================
    var _BS_update = BattlerSV.prototype.update;
    BattlerSV.prototype.update = function() {
        if (typeof _BS_update === 'function') _BS_update.call(this);

        if (!this._isLegacySheet()) {
            if (this._deathStarted && this._deathEffect && !this._deathEffect._done) {
                return;
            }

            if (this._allyDeathHold) {
                this._updateFrame();
                return;
            }

            this.updateSpriteAnimation();
            this._updateFrame();
        }

        if (this._dashPhase === 'at_goal') {
            this.x = this._targetX + (this._dashOffsetX || 0) + (this._shakeOffsetX || 0);
            this.y = this._targetY + (this._dashOffsetY || 0) + (this._shakeOffsetY || 0);
        }

        if (this._dashFlipActive && this._baseScaleX != null) {
            this.scale.x = -this._baseScaleX;
        }

        if (this._dashPhase && typeof this._dashFadeAlpha === 'number') {
            this.opacity = this._dashFadeAlpha;
            this.visible = this._dashFadeAlpha > 0;
        }
        // OP rule: default melee attacker never invisible and is
        // not participant-dimmed during dash/attack/return. This
        // overrides dim/flash opacity while alive; death/flee
        // handling above remains authoritative.
        if (this._dashVisibleAttack && this._battler &&
                !this._battler.isDead() &&
                !(this._battler.hasFled && this._battler.hasFled())) {
            this.opacity = 255;
            this.visible = true;
        }
    };

    // ================================================================
    // Revive
    // ================================================================
    var _BS_reviveFromDeath = BattlerSV.prototype.reviveFromDeath;
    BattlerSV.prototype.reviveFromDeath = function() {
        if (typeof _BS_reviveFromDeath === 'function') {
            _BS_reviveFromDeath.call(this);
        } else {
            this._deathStarted = false;
            this.visible = true;
            this.opacity = 255;
        }
        this._deadStatePlayed = false;
        this._pendingShatter = false;
        this._allyDeathHold = false;
        this._frozen = false;
        this._oneShotPlaying = false;
        this._attackAnimActive = false;
        this._attackAnimState = null;
        this._currentState = 'idle';
        this._persistentState = 'idle';
        this._spritePattern = 0;
        this._spriteTimer = 0;
    };

    // ================================================================
    // Death flow
    // ================================================================
    var _BS_startCustomDeathAnim = BattlerSV.prototype.startCustomDeathAnim;
    BattlerSV.prototype.startCustomDeathAnim = function() {
        if (this._deadStatePlayed) {
            return false;
        }
        this._deadStatePlayed = true;
        if (this._isLegacySheet()) {
            if (typeof _BS_startCustomDeathAnim === 'function') {
                return _BS_startCustomDeathAnim.call(this);
            }
            return false;
        }
        this.playState('dead');

        if (this._isEnemy) {
            this._pendingShatter = true;
            this._deathStarted = true;
            return false;
        }
        return false;
    };

    // ================================================================
    // BattleEngine hooks — damage / action states
    // ================================================================
    var _BS_Scene_start = Scene_Battle.prototype.start;
    Scene_Battle.prototype.start = function() {
        if (typeof _BS_Scene_start === 'function') {
            _BS_Scene_start.call(this);
        }
        if (this._battlerSprites) {
            for (var i = 0; i < this._battlerSprites.length; i++) {
                var sp = this._battlerSprites[i];
                if (!sp) continue;
                sp._deadStatePlayed = false;
                sp._pendingShatter = false;
                sp._allyDeathHold = false;
                sp._deathStarted = false;
                sp._deathFinished = false;
                if (sp._deathEffect && sp._deathEffect.parent) {
                    sp._deathEffect.parent.removeChild(sp._deathEffect);
                }
                sp._deathEffect = null;
            }
        }
    };

    var _BS_Scene_applyDamage = Scene_Battle.prototype.applyDamage;
    Scene_Battle.prototype.applyDamage = function(attacker, target, damage, style, hitIndex, totalHits, action) {
        if (typeof _BS_Scene_applyDamage === 'function') {
            _BS_Scene_applyDamage.call(this, attacker, target, damage, style, hitIndex, totalHits, action);
        }

        var sp = this._spriteFor ? this._spriteFor(target) : null;
        if (!sp || sp._isLegacySheet()) return;
        if (!sp._battler || !sp._battler.isAlive()) return;

        var dmgNum = Number(damage) || 0;
        if (dmgNum <= 0) return;

        var stateName = 'damageHit';
        if (style === 'graze') stateName = 'damageGraze';
        else if (style === 'crit') stateName = 'damageCrit';
        sp.playState(stateName);
    };

    function _getActionTagMode(action, attacker) {
        if (!action || typeof $dataSkills === 'undefined') return 'ranged';
        if (action.type !== 'attack' && action.type !== 'skill') return 'ranged';

        var skill = null;
        if (action.type === 'skill' && action.skillId) {
            skill = $dataSkills[action.skillId] || null;
        } else if (action.type === 'attack') {
            var atkSkillId = (attacker && attacker.attackSkillId) ? attacker.attackSkillId() : 1;
            skill = $dataSkills[atkSkillId] || null;
        }

        var note = (skill && skill.note) ? String(skill.note) : '';
        var hasMelee = /\$melee\b/i.test(note);
        var hasMagical = /\$magical\b/i.test(note);
        var hasRanged = /\$ranged\b/i.test(note);

        if (hasMagical) return 'magical';
        if (hasMelee && !hasRanged) return 'melee';
        if (hasRanged) return 'ranged';
        return 'none';
    }

    function _resolveActionAttacker(scene, action) {
        if (action && action.attacker) return action.attacker;
        if (scene && scene._phase === 'turn_queue' && scene._activeStep && scene._activeStep.battler) {
            return scene._activeStep.battler;
        }
        return scene ? scene._currentBattler : null;
    }

    var _BS_Scene_beginAction = Scene_Battle.prototype._beginAction;
    Scene_Battle.prototype._beginAction = function(action) {
        var attacker = _resolveActionAttacker(this, action);
        var attackerSpr = this._spriteFor ? this._spriteFor(attacker) : null;
        var mode = _getActionTagMode(action, attacker);
        var castAlreadyPlayed = !!(this._magicalCastState &&
            this._magicalCastState.completed);

        if (!action) {
            if (typeof _BS_Scene_beginAction === 'function') {
                _BS_Scene_beginAction.call(this, action);
            }
            return;
        }

        if (!attackerSpr || attackerSpr._isLegacySheet() ||
                !attackerSpr._battler || !attackerSpr._battler.isAlive()) {
            if (typeof _BS_Scene_beginAction === 'function') {
                _BS_Scene_beginAction.call(this, action);
            }
            return;
        }

        if (action.type === 'item') {
            attackerSpr.playState('itemUsage');
            if (typeof _BS_Scene_beginAction === 'function') {
                _BS_Scene_beginAction.call(this, action);
            }
            return;
        }

        if (action.type === 'attack' || action.type === 'skill') {
            if (mode === 'melee') {
                if (!attackerSpr._dashPhase) {
                    attackerSpr.playState('dashing');
                }
            } else if (mode === 'ranged' && attacker &&
                    attacker.isEnemy && attacker.isEnemy()) {
                // Enemy $ranged actions play the casting row;
                // party ranged behavior unchanged.
                attackerSpr.playState('casting');
            } else if (mode === 'magical') {
                // Party and enemy troop sprites both cast for $magical.
                // N4: BattleEngine's magical cast hold already played 'casting'
                // for this action; replaying here doubles the animation whenever
                // the one-shot finished before _beginAction.
                if (!castAlreadyPlayed) attackerSpr.playState('casting');
            }
        }
        if (typeof _BS_Scene_beginAction === 'function') {
            _BS_Scene_beginAction.call(this, action);
        }
    };

    // ================================================================
    // Victory / escape states
    // ================================================================
    var _BS_Scene_endBattle = Scene_Battle.prototype.endBattle;
    Scene_Battle.prototype.endBattle = function(result) {
        if (result === 'victory' || result === 'escape') {
            var stateName = (result === 'victory') ? 'victory' : 'escape';
            for (var i = 0; i < this._battlerSprites.length; i++) {
                var sp = this._battlerSprites[i];
                if (!sp || sp._isLegacySheet()) continue;
                if (sp._battler && sp._battler.isActor && sp._battler.isActor() && sp._battler.isAlive()) {
                    sp.playState(stateName);
                }
            }
        }
        if (typeof _BS_Scene_endBattle === 'function') _BS_Scene_endBattle.call(this, result);
    };

    // ================================================================
    // Debug plugin command
    // ================================================================
    var _BS_GameInterpreter_pluginCommand = Game_Interpreter.prototype.pluginCommand;
    Game_Interpreter.prototype.pluginCommand = function(command, args) {
        if (typeof _BS_GameInterpreter_pluginCommand === 'function') {
            _BS_GameInterpreter_pluginCommand.call(this, command, args);
        }
        var cmd = String(command).toLowerCase();
        if (cmd !== 'spriteanim') return;
        var sub = String(args[0] || '').toLowerCase();
        if (sub !== 'play') return;
        var stateName = String(args[1] || '').toLowerCase();
        if (!STATES[stateName]) {
            console.warn('[BattleSprite] Unknown state: ' + stateName);
            return;
        }
        var scene = SceneManager._scene;
        if (!(scene instanceof Scene_Battle)) return;
        for (var i = 0; i < scene._battlerSprites.length; i++) {
            var sp = scene._battlerSprites[i];
            if (sp && !sp._isLegacySheet()) sp.playState(stateName);
        }
    };

    window.BattleSprite = {
        STATES: STATES,
        attackDurationFrames: function(sprite) {
            if (sprite && typeof sprite.attackDurationFrames === 'function') {
                return sprite.attackDurationFrames();
            }
            var st = STATES.attack;
            return Math.max(1, (Number(st.frames) || 8) * (Number(st.duration) || 18));
        },
        castingDurationFrames: function(sprite) {
            if (sprite && typeof sprite.castingDurationFrames === 'function') {
                return sprite.castingDurationFrames();
            }
            var st = STATES.casting;
            return Math.max(1, (Number(st.frames) || 8) * (Number(st.duration) || 14));
        },
        playState: function(stateName) {
            var scene = SceneManager._scene;
            if (!(scene instanceof Scene_Battle)) return;
            for (var i = 0; i < scene._battlerSprites.length; i++) {
                var sp = scene._battlerSprites[i];
                if (sp && !sp._isLegacySheet()) sp.playState(stateName);
            }
        }
    };
})();