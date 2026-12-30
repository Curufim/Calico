/*:
 * @plugindesc v1.2 Custom battle status effect handler ($poison, $blind, $silence, $regen, $sleep, $stun, $fury, $immune, $haste, $slow, $counter).
 * @author
 *
 * @help
 * BattleStatus.js (v1.2)
 * ======================
 * Load Order (registered order):
 *   BattleEngine -> BattleUI -> BattleDeathAnim -> BattleDashFX ->
 *   BattleSprite -> BattleEnemyRule -> BattleEnemyAI -> BattleSubMenu ->
 *   BattleStatus (this file) -> BattleDamage -> BattleEnemyHealth ->
 *   BattleTarget. Runtime lookups only; no load-time dependency on
 *   BattleDamage.
 *
 * Database State Notes (in Database -> States):
 *   Add the tag to the corresponding State's Note box:
 *     $poison   - Damage over time (10% current or max HP at turn start);
 *                 red poison_motes descend on the damage tick
 *     $blind    - Battler can only deal graze hits
 *     $silence  - Battler cannot use Magic skills ($lb Special skills still usable)
 *     $regen    - Recover 10% max HP at turn start; heal_motes rise
 *                 when HP is actually restored
 *     $sleep    - Skips turn (turn-start effects & turn-count ticks still run)
 *     $stun     - Negative status; skips turn (same turn-start/tick flow)
 *     $fury     - Battler only lands critical hits
 *     $immune   - Clears negative states immediately & blocks new negative states
 *     $haste    - Increases AGI by 30%
 *     $slow     - Decreases AGI by 20%
 *     Haste and slow are mutually exclusive: only one can be
 *     active at a time, last applied wins (applying one removes
 *     the other, including its database state/icon). A slow
 *     blocked by $immune does not remove an active haste.
 *     $counter:(?:full|partial)(?:,\d+)? - Marks counter stance state in database
 *
 * Skill / Item Notes (in Database -> Skills or Items):
 *   Add $tag:x where x is the duration in turns (e.g. $poison:2 $counter:2).
 *   Re-applying an active status overwrites its remaining turn duration.
 *   State notes may carry $nohealmotes, $nopoisonmotes or
 *   $nosecondaryfx to suppress the turn-start mote feedback.
 */
(function() {
    'use strict';

    function validateRequiredBattleHooks() {
        var errors = [];
        if (!window.BattleEngine ||
                typeof Scene_Battle === 'undefined' ||
                !Scene_Battle.prototype ||
                typeof Scene_Battle.prototype.terminate !== 'function') {
            errors.push('BattleEngine Scene_Battle hooks are unavailable');
        }
        if (typeof Game_BattlerBase === 'undefined' ||
                !Game_BattlerBase.prototype ||
                typeof Game_BattlerBase.prototype.eraseState !== 'function' ||
                typeof Game_BattlerBase.prototype.clearStates !== 'function') {
            errors.push('Game_BattlerBase status hooks are unavailable');
        }
        if (typeof Game_Battler === 'undefined' ||
                !Game_Battler.prototype ||
                typeof Game_Battler.prototype.addState !== 'function') {
            errors.push('Game_Battler status hooks are unavailable');
        }
        if (errors.length > 0) {
            throw new Error(
                '[BattleStatus] Required battle hooks failed:\n- ' +
                errors.join('\n- ')
            );
        }
    }

    validateRequiredBattleHooks();

    var POISON_PERCENT       = 0.10;
    var POISON_USE_MAX_HP    = false;
    var POISON_MIN_DAMAGE    = 1;

    var REGEN_PERCENT        = 0.10;
    var REGEN_MIN_HEAL       = 1;

    var HASTE_AGI_MULT       = 1.20;
    var SLOW_AGI_MULT        = 0.80;

    var NEGATIVE_STATUS_TAGS = [
        'poison',
        'blind',
        'silence',
        'sleep',
        'stun',
        'slow'
    ];

    var ALL_STATUS_TAGS = [
        'poison',
        'blind',
        'silence',
        'regen',
        'sleep',
        'stun',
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
        // Do not cache empty maps before database load (m8).
        if (!Array.isArray($dataStates) || $dataStates.length < 2) return;
        _tagToStateId = {};
        _stateIdToTag = {};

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
        if (!_tagToStateId) return 0;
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

    // Stock addState refuses a state listed in
    // result.removedStates. Custom CTB flow does not clear
    // results between actions the way stock battle does, so a
    // removed tagged state (notably haste removed by slow)
    // could never be re-added as a database state/icon even
    // though its tag reactivated. A fresh application forgets
    // that stale removal record first.
    function forgetRemovedStateResult(battler, stateId) {
        if (!battler || !stateId || !battler._result ||
                !Array.isArray(battler._result.removedStates)) {
            return;
        }
        var idx = battler._result.removedStates.indexOf(stateId);
        if (idx >= 0) battler._result.removedStates.splice(idx, 1);
    }

    function oppositeSpeedTag(tag) {
        if (tag === 'haste') return 'slow';
        if (tag === 'slow') return 'haste';
        return null;
    }

    function hasCounterNoteTag(state) {
        return !!(state && state.note && /\$counter:(?:full|partial)(?:,\d+)?/i.test(state.note));
    }

    // MAJOR-03: the authoritative counter queue is the scene turn queue
    // (counter_attack steps inserted by BattleEngine). BattleManager has
    // no counter fields; the former guards read nonexistent ones and
    // never fired. Queued counters carry a stance snapshot and execute
    // even if the stance state is removed before execution, so stance
    // removal is never blocked here.
    function hasQueuedCounterForBattler(battler) {
        if (!battler || typeof SceneManager === 'undefined') return false;
        var scene = SceneManager._scene;
        if (!scene) return false;
        var steps = [];
        if (scene._activeStep) steps.push(scene._activeStep);
        if (Array.isArray(scene._turnQueue)) steps = steps.concat(scene._turnQueue);
        for (var i = 0; i < steps.length; i++) {
            var step = steps[i];
            if (step && step.kind === 'counter_attack' && step.counterer === battler) {
                return true;
            }
        }
        return false;
    }

    Game_BattlerBase.prototype._ensureSvStatusData = function() {
        if (!this._svStatusTurns) this._svStatusTurns = {};
        if (!this._svStatusOrder) this._svStatusOrder = [];
        if (!this._svStatusPermanent) this._svStatusPermanent = {};
        if (this._svStatusSeq == null) this._svStatusSeq = 0;
    };

    // MAJOR-04 single source: _svStatusTurns is authoritative for tagged
    // statuses. The database state list is a mirror (icons/traits) kept
    // in sync by applySvStatus/removeSvStatus and the eraseState/
    // clearStates hooks below; it is never read as a second source.
    Game_BattlerBase.prototype.hasSvStatus = function(tag) {
        var norm = String(tag || '').toLowerCase();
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
        // Counter-stance mirror keys (counter_stance_<stateId>) and their
        // database states clear with the tagged statuses.
        var keys = Object.keys(this._svStatusTurns);
        for (var k = 0; k < keys.length; k++) {
            var m = keys[k].match(/^counter_stance_(\d+)$/);
            if (m) {
                var sid = Number(m[1]);
                if (this.isStateAffected && this.isStateAffected(sid) && this.removeState) {
                    this.removeState(sid);
                }
            }
        }
        this._svStatusTurns = {};
        this._svStatusOrder = [];
        this._svStatusPermanent = {};
    };

    Game_BattlerBase.prototype.removeSvStatus = function(tag) {
        var norm = String(tag || '').toLowerCase();
        this._ensureSvStatusData();
        delete this._svStatusTurns[norm];
        delete this._svStatusPermanent[norm];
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

        // Haste/slow exclusivity, last applied wins. Removal
        // syncs the database state/icon through removeSvStatus.
        var opposite = oppositeSpeedTag(norm);
        if (opposite && this.hasSvStatus(opposite)) {
            this.removeSvStatus(opposite);
        }

        this._ensureSvStatusData();

        this._svStatusTurns[norm] = duration;
        this._svStatusPermanent[norm] = false;
        var existingIdx = this._svStatusOrder.indexOf(norm);
        if (existingIdx >= 0) {
            this._svStatusOrder.splice(existingIdx, 1);
        }
        this._svStatusOrder.push(norm);

        var stateId = getStateIdForTag(norm);
        if (stateId > 0 && !this.isStateAffected(stateId) && this.addState) {
            forgetRemovedStateResult(this, stateId);
            this.addState(stateId);
        }

        if (norm === 'immune') {
            this.clearAllNegativeSvStatuses();
        }

        return true;
    };

    function forgetSvTag(battler, tag) {
        if (!battler || !tag || !battler._svStatusTurns) return;
        delete battler._svStatusTurns[tag];
        if (battler._svStatusPermanent) {
            delete battler._svStatusPermanent[tag];
        }
        if (battler._svStatusOrder) {
            var idx = battler._svStatusOrder.indexOf(tag);
            if (idx >= 0) battler._svStatusOrder.splice(idx, 1);
        }
    }

    function rememberSvTag(battler, tag, turns, permanent) {
        battler._ensureSvStatusData();
        battler._svStatusTurns[tag] = turns;
        battler._svStatusPermanent[tag] = !!permanent;
        var idx = battler._svStatusOrder.indexOf(tag);
        if (idx >= 0) battler._svStatusOrder.splice(idx, 1);
        battler._svStatusOrder.push(tag);
    }

    // Cure path: stock removeState (Game_Battler) funnels into eraseState.
    // The former wrapper sat on Game_BattlerBase.prototype.removeState,
    // which Game_Battler.prototype.removeState shadows, so it never ran
    // and cured statuses stayed active in _svStatusTurns. Sync here, at
    // the funnel every removal path shares (cure, auto-expire, damage
    // removal, battle-end removal).
    var _BS_GBB_eraseState = Game_BattlerBase.prototype.eraseState;
    Game_BattlerBase.prototype.eraseState = function(stateId) {
        _BS_GBB_eraseState.call(this, stateId);
        var tag = getTagForStateId(stateId);
        if (tag) forgetSvTag(this, tag);
        if (this._svStatusTurns) {
            delete this._svStatusTurns['counter_stance_' + stateId];
        }
    };

    // clearStates bypasses eraseState (direct list reset) and runs from
    // die()/escape()/initMembers. Tagged statuses clear with it.
    var _BS_GBB_clearStates = Game_BattlerBase.prototype.clearStates;
    Game_BattlerBase.prototype.clearStates = function() {
        _BS_GBB_clearStates.call(this);
        this._svStatusTurns = {};
        this._svStatusOrder = [];
        this._svStatusPermanent = {};
    };

    var _BS_GB_addState = Game_Battler.prototype.addState;
    Game_Battler.prototype.addState = function(stateId) {
        var tag = getTagForStateId(stateId);
        if (tag && !(isNegativeTag(tag) && this.hasSvStatus('immune'))) {
            forgetRemovedStateResult(this, stateId);
            var opposite = oppositeSpeedTag(tag);
            if (opposite && this.hasSvStatus(opposite)) {
                this.removeSvStatus(opposite);
            }
        }
        _BS_GB_addState.call(this, stateId);
    };

    var _BS_GB_addNewState = Game_Battler.prototype.addNewState;
    Game_Battler.prototype.addNewState = function(stateId) {
        var tag = getTagForStateId(stateId);
        if (tag && isNegativeTag(tag) && this.hasSvStatus('immune')) {
            if (this._result && this._result.removedStates &&
                    this._result.removedStates.indexOf(stateId) < 0) {
                this._result.removedStates.push(stateId);
            }
            return;
        }
        _BS_GB_addNewState.call(this, stateId);
        if (tag) {
            this._ensureSvStatusData();
            if (!this._svStatusTurns[tag]) {
                // Database-applied status (Add State effect, event): use
                // the state duration instead of the former fixed 1 turn,
                // which expired DB statuses before they could act.
                // autoRemovalTiming 0 = no auto removal: sentinel until
                // cure/death/battle-end cleanup.
                var st = (typeof $dataStates !== 'undefined') ? $dataStates[stateId] : null;
                var turns;
                if (st && st.autoRemovalTiming === 0) {
                    turns = 9999;
                    this._svStatusPermanent[tag] = true;
                } else if (st && st.maxTurns > 0) {
                    turns = Math.max(1, Math.floor(st.maxTurns));
                    this._svStatusPermanent[tag] = false;
                } else {
                    turns = 1;
                    this._svStatusPermanent[tag] = false;
                }
                rememberSvTag(this, tag, turns,
                    !!this._svStatusPermanent[tag]);
            } else {
                // Note-applied duration already recorded by applySvStatus;
                // refresh order only.
                rememberSvTag(this, tag, this._svStatusTurns[tag],
                    !!this._svStatusPermanent[tag]);
            }
            if (tag === 'immune') {
                this.clearAllNegativeSvStatuses();
            }
            // Database-applied haste/slow (Add State effect,
            // event) follows the same last-applied exclusivity.
            var opposite = oppositeSpeedTag(tag);
            if (opposite && this.hasSvStatus(opposite)) {
                this.removeSvStatus(opposite);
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
            var haste = this.hasSvStatus('haste');
            var slow = this.hasSvStatus('slow');
            if (haste && slow) {
                // Exclusivity is enforced on application; a stale
                // pair still resolves last-applied only.
                this._ensureSvStatusData();
                var order = this._svStatusOrder || [];
                if (order.indexOf('slow') > order.indexOf('haste')) {
                    haste = false;
                } else {
                    slow = false;
                }
            }
            if (haste) value *= HASTE_AGI_MULT;
            if (slow) value *= SLOW_AGI_MULT;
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

    // Silence enforcement lives in BattleSubMenu._buildEntries (magic
    // entries disabled while silenced; Special remains usable). The
    // former guard targeted nonexistent Window_BattleSubMenu.
    // _buildMagicCommands and never installed.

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

    function applyActionStatuses(dbObj, target, extraTurns) {
        if (!dbObj || !target || !target.isAlive ||
                (!target.isAlive() && !target.isDead())) return;
        var bonus = Math.max(0, Math.floor(Number(extraTurns) || 0));
        var entries = extractNoteStatusTags(dbObj);
        for (var i = 0; i < entries.length; i++) {
            target.applySvStatus(entries[i].tag,
                entries[i].turns + bonus);
        }
    }

    function _tickBattlerTags(battler, predicate) {
        if (!battler || !battler.isAlive()) return;
        battler._ensureSvStatusData();
        var activeTags = Object.keys(battler._svStatusTurns);
        for (var i = 0; i < activeTags.length; i++) {
            var tag = activeTags[i];
            if (typeof predicate === 'function' && !predicate(tag)) continue;
            if (battler._svStatusPermanent &&
                    battler._svStatusPermanent[tag]) continue;
            var nextTurns = (battler._svStatusTurns[tag] || 0) - 1;
            if (nextTurns <= 0) {
                battler.removeSvStatus(tag);
            } else {
                battler._svStatusTurns[tag] = nextTurns;
            }
        }
    }

    function spawnStatusMotes(scene, battler, tag, preset, optOutTag) {
        if (!scene || !battler || !window.ParticlePresets ||
                typeof ParticlePresets.spawn !== 'function' ||
                !scene._spriteFor) {
            return;
        }
        var stateId = getStateIdForTag(tag);
        var state = stateId && typeof $dataStates !== 'undefined' ?
            $dataStates[stateId] : null;
        var note = state && state.note ? String(state.note) : '';
        if (new RegExp('\\$nosecondaryfx(?![\\w:])', 'i').test(note) ||
                new RegExp('\\$' + optOutTag + '(?![\\w:])', 'i').test(note)) {
            return;
        }
        var spr = scene._spriteFor(battler);
        if (!spr) return;
        var bounds = window.DoctrineCore && DoctrineCore.anchor &&
                DoctrineCore.anchor.battlerBounds ?
            DoctrineCore.anchor.battlerBounds(spr) : null;
        var bodyW = bounds ? bounds.width : 72;
        var bodyH = bounds ? bounds.height : 96;
        var x = bounds ? bounds.centerX + (spr._recoilOffsetX || 0) : spr.x;
        var feetY = bounds ? bounds.feetY + (spr._recoilOffsetY || 0) : spr.y;
        ParticlePresets.spawn(preset, x, feetY - bodyH * 0.18, {
            space: 'screen',
            scale: bounds ? bounds.contentScale : 1,
            intensity: 1,
            bodyWidth: bodyW,
            bodyHeight: bodyH,
            audio: false
        });
    }

    function processTurnStartNegative(battler, scene) {
        if (!battler || !battler.isAlive()) return { skipTurn: false, diedFromDot: false };
        battler._ensureSvStatusData();

        var wasAsleep = battler.hasSvStatus('sleep');
        var wasStunned = battler.hasSvStatus('stun');

        if (battler.hasSvStatus('poison')) {
            var baseHp = POISON_USE_MAX_HP ? battler.mhp : battler.hp;
            var dotDmg = Math.max(POISON_MIN_DAMAGE, Math.floor(baseHp * POISON_PERCENT));
            var hpBeforePoison = battler.hp;
            battler.gainHp(-dotDmg);
            if (hpBeforePoison - battler.hp > 0) {
                spawnStatusMotes(scene, battler, 'poison',
                    'poison_motes', 'nopoisonmotes');
            }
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
            skipTurn: (wasAsleep || wasStunned) && battler.isAlive(),
            stunned: wasStunned && battler.isAlive(),
            diedFromDot: battler.isDead()
        };
    }

    function processTurnStartPositive(battler, scene) {
        if (!battler || !battler.isAlive()) return { healedAmount: 0 };
        battler._ensureSvStatusData();

        var healedAmount = 0;
        if (battler.hasSvStatus('regen')) {
            var healAmt = Math.max(REGEN_MIN_HEAL, Math.floor(battler.mhp * REGEN_PERCENT));
            var hpBeforeRegen = battler.hp;
            battler.gainHp(healAmt);
            healedAmount = Math.max(0, battler.hp - hpBeforeRegen);
            if (healedAmount > 0) {
                spawnStatusMotes(scene, battler, 'regen',
                    'heal_motes', 'nohealmotes');
            }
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
            stunned: !!negResult.stunned,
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
            if (battler._svStatusPermanent &&
                    battler._svStatusPermanent[keys[i]]) continue;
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

    // MAJOR-04 battle-end cleanup: tagged statuses (haste/slow/poison/
    // immune/counter have removeAtBattleEnd=false in the database) must
    // not persist on saved actor objects past the battle. Terminate runs
    // on every battle exit path (victory/defeat/escape/game over).
    var _BS_Scene_Battle_terminate = Scene_Battle.prototype.terminate;
    Scene_Battle.prototype.terminate = function() {
        var members = [];
        if (typeof $gameParty !== 'undefined' && $gameParty && $gameParty.battleMembers) {
            members = members.concat($gameParty.battleMembers());
        }
        if (typeof $gameTroop !== 'undefined' && $gameTroop && $gameTroop.members) {
            members = members.concat($gameTroop.members());
        }
        for (var i = 0; i < members.length; i++) {
            if (members[i] && members[i].clearAllSvStatuses) {
                members[i].clearAllSvStatuses();
            }
        }
        if (typeof _BS_Scene_Battle_terminate === 'function') {
            _BS_Scene_Battle_terminate.call(this);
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