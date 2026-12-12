/*:
 * @plugindesc v1.0 Custom battle status effect handler ($poison, $blind, $silence, $regen, $sleep, $fury, $immune, $haste, $slow).
 * @author
 *
 * @help
 * BattleStatus.js
 * ===============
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
 *
 * Skill / Item Notes (in Database -> Skills or Items):
 *   Add $tag:x where x is the duration in turns (e.g. $poison:2 $blind:3).
 *   Re-applying an active status overwrites its remaining turn duration.
 */
(function() {
    'use strict';

    // ================================================================
    // Customization — Status Effect Values, Modes & Negative Tag List
    // ================================================================
    var POISON_PERCENT       = 0.10;      // 10% damage per turn start
    var POISON_USE_MAX_HP    = false;     // false = % of current HP, true = % of max HP
    var POISON_MIN_DAMAGE    = 1;

    var REGEN_PERCENT        = 0.10;      // 10% of max HP healed per turn start
    var REGEN_MIN_HEAL       = 1;

    var HASTE_AGI_MULT       = 1.30;      // +30% AGI
    var SLOW_AGI_MULT        = 0.80;      // -20% AGI

    // Customizable list of status tags treated as negative (cleared & blocked by $immune)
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
        'slow'
    ];

    // ================================================================
    // Database State Registry ($dataStates note tag lookup)
    // ================================================================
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
            for (var t = 0; t < ALL_STATUS_TAGS.length; t++) {
                var tag = ALL_STATUS_TAGS[t];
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

    // ================================================================
    // Battler Status Storage & Helpers
    // ================================================================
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

    var _BS_GBB_eraseState = Game_BattlerBase.prototype.eraseState;
    Game_BattlerBase.prototype.eraseState = function(stateId) {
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

    // ================================================================
    // AGI Parameter Modification ($haste & $slow)
    // ================================================================
    var _BS_GBB_param = Game_BattlerBase.prototype.param;
    Game_BattlerBase.prototype.param = function(paramId) {
        var value = _BS_GBB_param.call(this, paramId);
        if (paramId === 6) { // 6 = AGI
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

    // ================================================================
    // Damage Style Resolution ($blind vs $fury — last-applied wins)
    // ================================================================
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

    // ================================================================
    // Command / Skill Restriction Hooks ($silence)
    // ================================================================
    function isMagicBlockedBySilence(battler) {
        return !!(battler && battler.hasSvStatus && battler.hasSvStatus('silence'));
    }

    // The Magic submenu class (Window_BattleSubMenu) is defined by BattleUI.js.
    // This plugin may load before or after BattleUI. We install the silence
    // wrapper lazily — idempotently, deferred to Scene_Battle.create so it's
    // guaranteed to run after all plugins have finished loading — and guard
    // with a flag so F5 reloads don't chain-wrap repeatedly.
    var _silenceGuardInstalled = false;
    function installSilenceGuard() {
        if (_silenceGuardInstalled) return;
        if (typeof Window_BattleSubMenu !== 'function') return;
        if (!Window_BattleSubMenu.prototype._buildMagicCommands) return;
        _silenceGuardInstalled = true;

        var _BS_SubMenu_buildMagic = Window_BattleSubMenu.prototype._buildMagicCommands;
        Window_BattleSubMenu.prototype._buildMagicCommands = function(actor) {
            if (isMagicBlockedBySilence(actor)) {
                // Show a disabled placeholder instead of an empty menu so the
                // player understands why nothing is available. Do NOT call
                // this.refresh() here — the caller (refresh → makeCommandList
                // → _buildMagicCommands) is already inside a refresh cycle;
                // recursing into refresh() would infinite-loop for silenced
                // actors.
                this.addCommand('(silenced)', 'empty', false);
                if (this._itemMeta) this._itemMeta.push({ kind: 'none' });
                return;
            }
            if (_BS_SubMenu_buildMagic) {
                _BS_SubMenu_buildMagic.call(this, actor);
            }
        };
    }

    // Case A: BattleUI already loaded → install immediately.
    installSilenceGuard();

    // Case B: BattleUI loads after BattleStatus → install on first battle.
    var _BS_Scene_Battle_create = Scene_Battle.prototype.create;
    Scene_Battle.prototype.create = function() {
        installSilenceGuard();
        _BS_Scene_Battle_create.call(this);
    };

    // ================================================================
    // Parsing & Applying $tag:x from Skills / Items
    // ================================================================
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

    // ================================================================
    // Turn Start Processing (DoT, Regen, Duration Decrement, Sleep Check)
    // ================================================================
    function processBattlerTurnStart(battler, scene) {
        if (!battler || !battler.isAlive()) return { skipTurn: false, diedFromDot: false };
        battler._ensureSvStatusData();

        var wasAsleep = battler.hasSvStatus('sleep');

        // 1. Trigger $poison (DoT)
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

        // 2. Trigger $regen (only if still alive)
        if (battler.isAlive() && battler.hasSvStatus('regen')) {
            var healAmt = Math.max(REGEN_MIN_HEAL, Math.floor(battler.mhp * REGEN_PERCENT));
            battler.gainHp(healAmt);
            var healPopupApi = window.BattleDamage || window.BattleDamageSV;
            if (healAmt > 0 && healPopupApi && healPopupApi.spawnStatusPopup) {
                healPopupApi.spawnStatusPopup(battler, healAmt, true, 'regen');
            }
        }

        // 3. Decrement remaining turn counters on this battler right after triggering
        if (battler.isAlive()) {
            var activeTags = Object.keys(battler._svStatusTurns);
            for (var i = 0; i < activeTags.length; i++) {
                var tag = activeTags[i];
                var nextTurns = (battler._svStatusTurns[tag] || 0) - 1;
                if (nextTurns <= 0) {
                    battler.removeSvStatus(tag);
                } else {
                    battler._svStatusTurns[tag] = nextTurns;
                }
            }
        }

        return {
            skipTurn: wasAsleep && battler.isAlive(),
            diedFromDot: battler.isDead()
        };
    }

    // Reset all statuses at the start of battle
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

    // ================================================================
    // Public API for BattleEngine, BattleUI & BattleDamage
    // ================================================================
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
        getForcedDamageStyle: getForcedDamageStyle,
        isMagicBlockedBySilence: isMagicBlockedBySilence,
        extractNoteStatusTags: extractNoteStatusTags,
        applyActionStatuses: applyActionStatuses,
        processBattlerTurnStart: processBattlerTurnStart
    };
})();