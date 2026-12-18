/*:
 * @plugindesc v1.2 Custom battle status effect handler ($poison, $blind, $silence, $regen, $sleep, $fury, $immune, $haste, $slow, $counter).
 * @author
 *
 * @help
 * BattleStatus.js (v1.2)
 * ======================
 * Load Order:
 *   Place AFTER BattleEngine.js and BEFORE BattleUI.js / BattleDamage.js.
 *
 * Database State Notes (in Database -> States):
 *   Add the tag to the corresponding State's Note box:
 *     $poison   - Damage over time (10% current or max HP at turn start)
 *     $blind    - Battler can only deal graze hits
 *     $silence  - Battler cannot use Magic skills ($lb Special skills still usable)
 *     $regen    - Recover 10% max HP at turn start
 *     $sleep    - Skips turn (turn-start effects & turn-count ticks still run)
 *     $fury     - Battler only lands critical hits
 *     $immune   - Clears negative states immediately & blocks new negative states
 *     $haste    - Increases AGI by 30%
 *     $slow     - Decreases AGI by 20%
 *     $counter:(?:full|partial)(?:,\d+)? - Marks counter stance state in database
 *
 * Skill / Item Notes (in Database -> Skills or Items):
 *   Add $tag:x where x is the duration in turns (e.g. $poison:2 $counter:2).
 *   Re-applying an active status overwrites its remaining turn duration.
 */
(function() {
    'use strict';

    var POISON_PERCENT       = 0.10;
    var POISON_USE_MAX_HP    = false;
    var POISON_MIN_DAMAGE    = 1;

    var REGEN_PERCENT        = 0.10;
    var REGEN_MIN_HEAL       = 1;

    var HASTE_AGI_MULT       = 1.30;
    var SLOW_AGI_MULT        = 0.80;

    var NEGATIVE_STATUS_TAGS = [
        'poison',
        'blind',
        'silence',
        'sleep',
        'slow'
    ];

    var ALL_STATUS_TAGS = [
        'poison',
        'blind',
        'silence',
        'regen',
        'sleep',
        'fury',
        'immune',
        'haste',
        'slow',
        'counter'
    ];

    var _tagToStateId = null;
    var _stateIdToTag = null;

    function ensureStateMap() {
        if (_tagToStateId && _stateIdToTag) return;
        _tagToStateId = {};
        _stateIdToTag = {};
        if (!Array.isArray($dataStates)) return;

        for (var i = 1; i < $dataStates.length; i++) {
            var st = $dataStates[i];
            if (!st || !st.note) continue;
            if (/\$counter:(?:full|partial)(?:,\d+)?/i.test(st.note)) {
                _tagToStateId['counter'] = st.id;
                _stateIdToTag[st.id] = 'counter';
            }
            for (var t = 0; t < ALL_STATUS_TAGS.length; t++) {
                var tag = ALL_STATUS_TAGS[t];
                if (_tagToStateId[tag]) continue;
                var re = new RegExp('\\$' + tag + '(?![\\w:])', 'i');
                if (re.test(st.note)) {
                    _tagToStateId[tag] = st.id;
                    _stateIdToTag[st.id] = tag;
                    break;
                }
            }
        }
    }

    function getStateIdForTag(tag) {
        ensureStateMap();
        return _tagToStateId[String(tag || '').toLowerCase()] || 0;
    }

    function getTagForStateId(stateId) {
        ensureStateMap();
        return _stateIdToTag[stateId] || null;
    }

    function isNegativeTag(tag) {
        var norm = String(tag || '').toLowerCase();
        return NEGATIVE_STATUS_TAGS.indexOf(norm) >= 0;
    }

    function hasCounterNoteTag(state) {
        return !!(state && state.note && /\$counter:(?:full|partial)(?:,\d+)?/i.test(state.note));
    }

    function hasQueuedCounterForBattler(battler) {
        if (!battler || !BattleManager) return false;
        if (typeof BattleManager.hasPendingCounterFor === 'function') {
            return !!BattleManager.hasPendingCounterFor(battler);
        }
        var queue = BattleManager._counterQueue;
        if (Array.isArray(queue)) {
            for (var i = 0; i < queue.length; i++) {
                var entry = queue[i];
                if (entry && (entry.target === battler || entry.defender === battler || entry.counterBattler === battler)) {
                    return true;
                }
            }
        }
        var active = BattleManager._activeCounter || BattleManager._pendingCounter;
        if (active && (active.target === battler || active.defender === battler || active.counterBattler === battler)) {
            return true;
        }
        return false;
    }

    function shouldProtectCounterState(battler, stateId) {
        if (!battler || !stateId || !Array.isArray($dataStates)) return false;
        var st = $dataStates[stateId];
        if (!hasCounterNoteTag(st)) return false;
        return hasQueuedCounterForBattler(battler);
    }

    Game_BattlerBase.prototype._ensureSvStatusData = function() {
        if (!this._svStatusTurns) this._svStatusTurns = {};
        if (!this._svStatusOrder) this._svStatusOrder = [];
        if (this._svStatusSeq == null) this._svStatusSeq = 0;
    };

    Game_BattlerBase.prototype.hasSvStatus = function(tag) {
        var norm = String(tag || '').toLowerCase();
        var stateId = getStateIdForTag(norm);
        if (stateId > 0 && this.isStateAffected(stateId)) return true;
        this._ensureSvStatusData();
        return (this._svStatusTurns[norm] || 0) > 0;
    };

    Game_BattlerBase.prototype.svStatusTurns = function(tag) {
        var norm = String(tag || '').toLowerCase();
        this._ensureSvStatusData();
        return this._svStatusTurns[norm] || 0;
    };

    Game_BattlerBase.prototype.clearAllNegativeSvStatuses = function() {
        for (var i = 0; i < NEGATIVE_STATUS_TAGS.length; i++) {
            this.removeSvStatus(NEGATIVE_STATUS_TAGS[i]);
        }
    };

    Game_BattlerBase.prototype.clearAllSvStatuses = function() {
        this._ensureSvStatusData();
        for (var i = 0; i < ALL_STATUS_TAGS.length; i++) {
            this.removeSvStatus(ALL_STATUS_TAGS[i]);
        }
        this._svStatusTurns = {};
        this._svStatusOrder = [];
    };

    Game_BattlerBase.prototype.removeSvStatus = function(tag) {
        var norm = String(tag || '').toLowerCase();
        this._ensureSvStatusData();
        delete this._svStatusTurns[norm];
        var idx = this._svStatusOrder.indexOf(norm);
        if (idx >= 0) this._svStatusOrder.splice(idx, 1);

        var stateId = getStateIdForTag(norm);
        if (stateId > 0 && this.isStateAffected(stateId) && this.removeState) {
            if (shouldProtectCounterState(this, stateId)) return;
            this.removeState(stateId);
        }
    };

    Game_BattlerBase.prototype.applySvStatus = function(tag, turns) {
        var norm = String(tag || '').toLowerCase();
        if (ALL_STATUS_TAGS.indexOf(norm) < 0) return false;
        var duration = Math.max(1, Math.floor(Number(turns) || 1));

        if (isNegativeTag(norm) && this.hasSvStatus('immune')) {
            return false;
        }

        this._ensureSvStatusData();

        this._svStatusTurns[norm] = duration;
        var existingIdx = this._svStatusOrder.indexOf(norm);
        if (existingIdx >= 0) {
            this._svStatusOrder.splice(existingIdx, 1);
        }
        this._svStatusOrder.push(norm);

        var stateId = getStateIdForTag(norm);
        if (stateId > 0 && !this.isStateAffected(stateId) && this.addState) {
            this.addState(stateId);
        }

        if (norm === 'immune') {
            this.clearAllNegativeSvStatuses();
        }

        return true;
    };

    var _BS_GBB_removeState = Game_BattlerBase.prototype.removeState;
    Game_BattlerBase.prototype.removeState = function(stateId) {
        if (shouldProtectCounterState(this, stateId)) {
            return;
        }
        _BS_GBB_removeState.call(this, stateId);
    };

    var _BS_GBB_eraseState = Game_BattlerBase.prototype.eraseState;
    Game_BattlerBase.prototype.eraseState = function(stateId) {
        if (shouldProtectCounterState(this, stateId)) {
            return;
        }
        _BS_GBB_eraseState.call(this, stateId);
        var tag = getTagForStateId(stateId);
        if (tag && this._svStatusTurns) {
            delete this._svStatusTurns[tag];
            if (this._svStatusOrder) {
                var idx = this._svStatusOrder.indexOf(tag);
                if (idx >= 0) this._svStatusOrder.splice(idx, 1);
            }
        }
    };

    var _BS_GBB_die = Game_BattlerBase.prototype.die;
    Game_BattlerBase.prototype.die = function() {
        var wasActor = this.isActor && this.isActor();
        _BS_GBB_die.call(this);
        if (wasActor) {
            this.clearAllSvStatuses();
        }
    };

    var _BS_GB_addNewState = Game_Battler.prototype.addNewState;
    Game_Battler.prototype.addNewState = function(stateId) {
        var tag = getTagForStateId(stateId);
        if (tag && isNegativeTag(tag) && this.hasSvStatus('immune')) {
            return;
        }
        _BS_GB_addNewState.call(this, stateId);
        if (tag) {
            this._ensureSvStatusData();
            if (!this._svStatusTurns[tag]) {
                this._svStatusTurns[tag] = 1;
            }
            var idx = this._svStatusOrder.indexOf(tag);
            if (idx >= 0) this._svStatusOrder.splice(idx, 1);
            this._svStatusOrder.push(tag);
            if (tag === 'immune') {
                this.clearAllNegativeSvStatuses();
            }
        }
        if (stateId === this.deathStateId() && this.isActor && this.isActor()) {
            this.clearAllSvStatuses();
        }
    };

    var _BS_GBB_param = Game_BattlerBase.prototype.param;
    Game_BattlerBase.prototype.param = function(paramId) {
        var value = _BS_GBB_param.call(this, paramId);
        if (paramId === 6) {
            if (this.hasSvStatus('haste')) {
                value *= HASTE_AGI_MULT;
            }
            if (this.hasSvStatus('slow')) {
                value *= SLOW_AGI_MULT;
            }
            return Math.max(1, Math.round(value));
        }
        return value;
    };

    function getForcedDamageStyle(attacker) {
        if (!attacker) return null;
        var hasBlind = attacker.hasSvStatus('blind');
        var hasFury  = attacker.hasSvStatus('fury');
        if (!hasBlind && !hasFury) return null;
        if (hasBlind && !hasFury) return 'graze';
        if (hasFury && !hasBlind) return 'crit';

        attacker._ensureSvStatusData();
        var blindIdx = attacker._svStatusOrder.indexOf('blind');
        var furyIdx  = attacker._svStatusOrder.indexOf('fury');
        return furyIdx >= blindIdx ? 'crit' : 'graze';
    }

    function isMagicBlockedBySilence(battler) {
        return !!(battler && battler.hasSvStatus && battler.hasSvStatus('silence'));
    }

    var _silenceGuardInstalled = false;
    function installSilenceGuard() {
        if (_silenceGuardInstalled) return;
        if (typeof Window_BattleSubMenu !== 'function') return;
        if (!Window_BattleSubMenu.prototype._buildMagicCommands) return;
        _silenceGuardInstalled = true;

        var _BS_SubMenu_buildMagic = Window_BattleSubMenu.prototype._buildMagicCommands;
        Window_BattleSubMenu.prototype._buildMagicCommands = function(actor) {
            if (isMagicBlockedBySilence(actor)) {
                this.addCommand('(silenced)', 'empty', false);
                if (this._itemMeta) this._itemMeta.push({ kind: 'none' });
                return;
            }
            if (_BS_SubMenu_buildMagic) {
                _BS_SubMenu_buildMagic.call(this, actor);
            }
        };
    }

    installSilenceGuard();

    // N7: counter retaliation delay. The counter step is queued at the
    // front, but the triggering action_execute step first burns its
    // full resolve timer (20f) plus the K2 wait for battle animations
    // to finish, so retaliation starts long after the hit landed.
    // When a counter is next and all hits have fired, cap the resolve
    // wait at 6 frames (100ms, doctrine S19 fast) and do not hold for
    // animation completion; the counter animation overlaps the tail.
    var _BS_Scene_Battle_update = Scene_Battle.prototype.update;
    Scene_Battle.prototype.update = function() {
        var step = this._activeStep;
        var queue = this._turnQueue;
        if (step && step.kind === 'action_execute' && step.started &&
            Array.isArray(queue) && queue.length > 0 &&
            queue[0] && queue[0].kind === 'counter_attack' &&
            (!this._hitQueue || this._hitQueue.length === 0)) {
            if (this._resolveTimer != null && this._resolveTimer > 6) {
                this._resolveTimer = 6;
            }
            step.animWaitFrames = Math.max(step.animWaitFrames || 0, 240);
        }
        _BS_Scene_Battle_update.call(this);
    };

    var _BS_Scene_Battle_create = Scene_Battle.prototype.create;
    Scene_Battle.prototype.create = function() {
        installSilenceGuard();
        _BS_Scene_Battle_create.call(this);
    };

    function extractNoteStatusTags(dbObj) {
        var results = [];
        if (!dbObj || !dbObj.note) return results;
        var re = /\$([a-z]+):(\d+)/gi;
        var m;
        while ((m = re.exec(dbObj.note)) !== null) {
            var tag = String(m[1]).toLowerCase();
            var turns = Math.max(1, Math.floor(Number(m[2]) || 1));
            if (ALL_STATUS_TAGS.indexOf(tag) >= 0) {
                results.push({ tag: tag, turns: turns });
            }
        }
        return results;
    }

    function applyActionStatuses(dbObj, target) {
        if (!dbObj || !target || !target.isAlive()) return;
        var entries = extractNoteStatusTags(dbObj);
        for (var i = 0; i < entries.length; i++) {
            target.applySvStatus(entries[i].tag, entries[i].turns);
        }
    }

    function _tickBattlerTags(battler, predicate) {
        if (!battler || !battler.isAlive()) return;
        battler._ensureSvStatusData();
        var activeTags = Object.keys(battler._svStatusTurns);
        for (var i = 0; i < activeTags.length; i++) {
            var tag = activeTags[i];
            if (typeof predicate === 'function' && !predicate(tag)) continue;
            var nextTurns = (battler._svStatusTurns[tag] || 0) - 1;
            if (nextTurns <= 0) {
                battler.removeSvStatus(tag);
            } else {
                battler._svStatusTurns[tag] = nextTurns;
            }
        }
    }

    function processTurnStartNegative(battler, scene) {
        if (!battler || !battler.isAlive()) return { skipTurn: false, diedFromDot: false };
        battler._ensureSvStatusData();

        var wasAsleep = battler.hasSvStatus('sleep');

        if (battler.hasSvStatus('poison')) {
            var baseHp = POISON_USE_MAX_HP ? battler.mhp : battler.hp;
            var dotDmg = Math.max(POISON_MIN_DAMAGE, Math.floor(baseHp * POISON_PERCENT));
            battler.gainHp(-dotDmg);
            var popupApi = window.BattleDamage || window.BattleDamageSV;
            if (popupApi && popupApi.spawnStatusPopup) {
                popupApi.spawnStatusPopup(battler, dotDmg, false, 'poison');
            }
            if (scene && scene._spriteFor) {
                var sp = scene._spriteFor(battler);
                if (sp && sp.flashDamage) sp.flashDamage();
            }
            if (battler.hp <= 0 && !battler.isStateAffected(battler.deathStateId())) {
                battler.addNewState(battler.deathStateId());
                battler.refresh();
                battler._hp = 0;
            }
        }

        return {
            skipTurn: wasAsleep && battler.isAlive(),
            diedFromDot: battler.isDead()
        };
    }

    function processTurnStartPositive(battler, scene) {
        if (!battler || !battler.isAlive()) return { healedAmount: 0 };
        battler._ensureSvStatusData();

        var healedAmount = 0;
        if (battler.hasSvStatus('regen')) {
            var healAmt = Math.max(REGEN_MIN_HEAL, Math.floor(battler.mhp * REGEN_PERCENT));
            battler.gainHp(healAmt);
            healedAmount = healAmt;
            var healPopupApi = window.BattleDamage || window.BattleDamageSV;
            if (healAmt > 0 && healPopupApi && healPopupApi.spawnStatusPopup) {
                healPopupApi.spawnStatusPopup(battler, healAmt, true, 'regen');
            }
        }

        return { healedAmount: healedAmount };
    }

    function processBattlerTurnStart(battler, scene) {
        var negResult = processTurnStartNegative(battler, scene);
        if (!battler || !battler.isAlive() || negResult.diedFromDot) {
            return {
                skipTurn: false,
                diedFromDot: !!(battler && battler.isDead()) || !!negResult.diedFromDot
            };
        }
        var posResult = processTurnStartPositive(battler, scene);
        return {
            skipTurn: !!negResult.skipTurn,
            diedFromDot: false,
            healedAmount: posResult.healedAmount
        };
    }

    function processBattlerTurnEnd(battler, scene) {
        if (!battler || !battler.isAlive()) return;
        battler._ensureSvStatusData();
        _tickBattlerTags(battler, function(tag) { return tag.indexOf('counter_stance_') !== 0; });
        var keys = Object.keys(battler._svStatusTurns);
        for (var i = 0; i < keys.length; i++) {
            var m = keys[i].match(/^counter_stance_(\d+)$/);
            if (!m) continue;
            var left = (battler._svStatusTurns[keys[i]] || 0) - 1;
            if (left <= 0) {
                delete battler._svStatusTurns[keys[i]];
                var sid = Number(m[1]);
                if (battler.isStateAffected(sid) && battler.removeState) battler.removeState(sid);
            } else {
                battler._svStatusTurns[keys[i]] = left;
            }
        }
    }

    var _BS_BM_startBattle = BattleManager.startBattle;
    BattleManager.startBattle = function() {
        _BS_BM_startBattle.call(this);
        var allBattlers = $gameParty.battleMembers().concat($gameTroop.members());
        for (var i = 0; i < allBattlers.length; i++) {
            if (allBattlers[i] && allBattlers[i].clearAllSvStatuses) {
                allBattlers[i].clearAllSvStatuses();
            }
        }
    };

    window.BattleStatus = {
        POISON_PERCENT: POISON_PERCENT,
        POISON_USE_MAX_HP: POISON_USE_MAX_HP,
        REGEN_PERCENT: REGEN_PERCENT,
        HASTE_AGI_MULT: HASTE_AGI_MULT,
        SLOW_AGI_MULT: SLOW_AGI_MULT,
        NEGATIVE_STATUS_TAGS: NEGATIVE_STATUS_TAGS,
        getStateIdForTag: getStateIdForTag,
        getTagForStateId: getTagForStateId,
        isNegativeTag: isNegativeTag,
        hasCounterNoteTag: hasCounterNoteTag,
        hasQueuedCounterForBattler: hasQueuedCounterForBattler,
        getForcedDamageStyle: getForcedDamageStyle,
        isMagicBlockedBySilence: isMagicBlockedBySilence,
        extractNoteStatusTags: extractNoteStatusTags,
        applyActionStatuses: applyActionStatuses,
        processTurnStartNegative: processTurnStartNegative,
        processTurnStartPositive: processTurnStartPositive,
        processBattlerTurnStart: processBattlerTurnStart,
        processBattlerTurnEnd: processBattlerTurnEnd
    };
})();