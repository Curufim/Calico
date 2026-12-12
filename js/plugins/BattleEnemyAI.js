/*:
 * @plugindesc v1.0 Enemy AI turn controller: priority rule execution, target selection, turn tracking, and flee handling.
 * @author
 *
 * @param Think Delay Frames
 * @desc Frames to wait before an enemy commits to its AI decision.
 * @default 30
 *
 * @help
 * BattleEnemyAI.js
 * ===================================
 * Hooks into Scene_Battle (BattleEngine) to drive enemy turn decisions
 * using rules and target selectors provided by BattleEnemyRule.js.
 *
 * Load order:
 *   BattleEngine.js -> BattleEnemyRule.js -> BattleEnemyAI.js
 *
 * Public API (window.BattleEnemyAI):
 *   selectTurnAction(enemy, scene)
 *   resolveTargetsForAction(attacker, action, scene)
 *   getEnemyTurnCount(enemy)
 */
(function() {
    'use strict';

    var params = PluginManager.parameters('BattleEnemyAI');
    var THINK_DELAY_FRAMES = Math.max(0, Number(params['Think Delay Frames'] != null ? params['Think Delay Frames'] : 30));

    var _turnCounts = Object.create(null);

    function battlerKey(battler) {
        if (!battler) return '';
        if (battler.isEnemy && battler.isEnemy()) {
            return 'enemy_' + (battler.index ? battler.index() : 0) + '_' + (battler._enemyId || 0);
        }
        if (battler.isActor && battler.isActor()) {
            return 'actor_' + (battler._actorId || 0);
        }
        return '';
    }

    function resetAllTurnCounts() {
        _turnCounts = Object.create(null);
        var members = [];
        if ($gameTroop && $gameTroop.members) members = members.concat($gameTroop.members());
        if ($gameParty && $gameParty.battleMembers) members = members.concat($gameParty.battleMembers());
        for (var i = 0; i < members.length; i++) {
            var m = members[i];
            if (!m) continue;
            m._aiTurnCount = 0;
            if (m.resetBattleTurnCount) m.resetBattleTurnCount();
        }
    }

    function incrementEnemyTurnCount(enemy) {
        if (!enemy) return 0;
        var key = battlerKey(enemy);
        var next = (_turnCounts[key] || 0) + 1;
        _turnCounts[key] = next;
        enemy._aiTurnCount = next;
        return next;
    }

    function getEnemyTurnCount(enemy) {
        if (!enemy) return 0;
        var key = battlerKey(enemy);
        if (typeof _turnCounts[key] === 'number') return _turnCounts[key];
        if (typeof enemy._aiTurnCount === 'number') return enemy._aiTurnCount;
        if (enemy.battleTurnCount) return enemy.battleTurnCount();
        return 0;
    }

    function isActiveEnemy(enemy) {
        if (!enemy || !enemy.isEnemy || !enemy.isEnemy()) return false;
        if (enemy.isActiveCombatant) return enemy.isActiveCombatant();
        return enemy.isAlive() && !enemy._fled;
    }

    function isActiveFoe(actor) {
        if (!actor || !actor.isAlive) return false;
        if (actor.hasFled && actor.hasFled()) return false;
        return actor.isAlive();
    }

    function getAliveTroopAllies() {
        if (!$gameTroop || !$gameTroop.members) return [];
        return $gameTroop.members().filter(function(e) {
            return isActiveEnemy(e);
        });
    }

    function getAlivePartyFoes() {
        if (!$gameParty || !$gameParty.battleMembers) return [];
        return $gameParty.battleMembers().filter(function(a) {
            return isActiveFoe(a);
        });
    }

    function buildBattleContext(enemy, scene) {
        var turnNum = getEnemyTurnCount(enemy);
        if (!turnNum || turnNum < 1) {
            turnNum = (enemy && enemy.battleTurnCount) ? Math.max(1, enemy.battleTurnCount()) : 1;
        }
        return {
            self:           enemy,
            allies:         getAliveTroopAllies(),
            foes:           getAlivePartyFoes(),
            turnCount:      turnNum,
            matchedTargets: [],
            scene:          scene || SceneManager._scene
        };
    }

    function normalizeActionObject(rawAction, enemy) {
        if (!rawAction) {
            return { type: 'attack', mpCost: 0, tpCost: 0, targets: [] };
        }
        var act = {};
        for (var k in rawAction) {
            if (Object.prototype.hasOwnProperty.call(rawAction, k)) {
                act[k] = rawAction[k];
            }
        }
        if (!act.type) act.type = 'attack';
        if (act.type === 'skill') {
            act.skillId = Number(act.skillId) || 0;
            if (!act.skillId || !$dataSkills[act.skillId]) {
                return { type: 'attack', mpCost: 0, tpCost: 0, targets: [] };
            }
            // Zero-MP enemy policy: enemies do not spend MP
            act.mpCost = 0;
            act.tpCost = act.tpCost || 0;
        } else if (act.type === 'flee') {
            act.mpCost = 0;
            act.tpCost = 0;
            act.targets = enemy ? [enemy] : [];
        } else {
            act.type = 'attack';
            act.mpCost = 0;
            act.tpCost = 0;
        }
        if (!Array.isArray(act.targets)) {
            act.targets = [];
        }
        return act;
    }

    function fallbackDatabaseAction(enemy) {
        if (enemy && enemy.enemy && Array.isArray(enemy.enemy().actions) && enemy.enemy().actions.length > 0) {
            var valid = enemy.enemy().actions.filter(function(a) {
                return !!(a && a.skillId && $dataSkills[a.skillId]);
            });
            if (valid.length > 0) {
                var picked = valid[Math.floor(Math.random() * valid.length)];
                return {
                    type:    'skill',
                    skillId: picked.skillId,
                    mpCost:  0,
                    tpCost:  0
                };
            }
        }
        return { type: 'attack', mpCost: 0, tpCost: 0 };
    }

    function resolveRuleTargets(enemy, rule, action, context, scene) {
        if (!action) return [];
        if (action.type === 'flee') {
            return enemy ? [enemy] : [];
        }

        var ruleApi = window.BattleEnemyRule;
        if (ruleApi && typeof ruleApi.resolveTargets === 'function') {
            var resolved = ruleApi.resolveTargets(enemy, rule, action, context);
            if (Array.isArray(resolved)) {
                return resolved.filter(function(t) {
                    return t && (!t.hasFled || !t.hasFled());
                });
            }
            if (resolved) {
                return [resolved];
            }
        }

        if (scene && typeof scene._autoPickTarget === 'function') {
            var auto = scene._autoPickTarget(enemy, action);
            if (Array.isArray(auto)) return auto.filter(Boolean);
            return auto ? [auto] : [];
        }

        var foes = getAlivePartyFoes();
        return foes.length > 0 ? [foes[0]] : [];
    }

    function selectTurnAction(enemy, scene) {
        if (!isActiveEnemy(enemy)) {
            return { type: 'attack', mpCost: 0, tpCost: 0, targets: [] };
        }

        var context = buildBattleContext(enemy, scene);
        var ruleApi = window.BattleEnemyRule;

        if (ruleApi && typeof ruleApi.getProfileForEnemy === 'function') {
            var profile = ruleApi.getProfileForEnemy(enemy);
            if (profile && Array.isArray(profile.rules)) {
                for (var i = 0; i < profile.rules.length; i++) {
                    context.matchedTargets = [];
                    var rule = profile.rules[i];
                    if (!rule) continue;

                    var condOk = true;
                    if (typeof ruleApi.evaluateCondition === 'function') {
                        condOk = !!ruleApi.evaluateCondition(rule, context);
                    }
                    if (!condOk) continue;

                    var candidateAction = normalizeActionObject(rule.action, enemy);
                    var usable = true;
                    if (typeof ruleApi.isActionUsable === 'function') {
                        usable = !!ruleApi.isActionUsable(enemy, candidateAction, rule, context);
                    }
                    if (!usable) continue;

                    var targets = resolveRuleTargets(enemy, rule, candidateAction, context, scene);
                    if (candidateAction.type !== 'flee' && (!targets || targets.length === 0)) {
                        continue;
                    }

                    candidateAction.targets = targets;
                    candidateAction._aiRuleIndex = i;
                    return candidateAction;
                }

                if (profile.fallback) {
                    context.matchedTargets = [];
                    var fbAction = normalizeActionObject(profile.fallback.action || profile.fallback, enemy);
                    var fbTargets = resolveRuleTargets(enemy, profile.fallback, fbAction, context, scene);
                    fbAction.targets = fbTargets;
                    return fbAction;
                }
            }
        }

        var defaultAction = normalizeActionObject(fallbackDatabaseAction(enemy), enemy);
        defaultAction.targets = resolveRuleTargets(enemy, null, defaultAction, context, scene);
        return defaultAction;
    }

    // ================================================================
    // BattleEngine / Scene_Battle Integration Hooks
    // ================================================================
    var _BM_startBattle = BattleManager.startBattle;
    BattleManager.startBattle = function() {
        resetAllTurnCounts();
        _BM_startBattle.call(this);
    };

    var _SB_updateChargePhase = Scene_Battle.prototype.updateChargePhase;
    Scene_Battle.prototype.updateChargePhase = function() {
        var prevActive = BattleManager.ctb ? BattleManager.ctb._active : null;
        _SB_updateChargePhase.call(this);
        var nowActive = BattleManager.ctb ? BattleManager.ctb._active : null;
        if (nowActive && nowActive !== prevActive && nowActive.isEnemy && nowActive.isEnemy()) {
            incrementEnemyTurnCount(nowActive);
        }
    };

    var _SB_updateEnemyTurnPhase = Scene_Battle.prototype.updateEnemyTurnPhase;
    Scene_Battle.prototype.updateEnemyTurnPhase = function() {
        var enemy = this._currentBattler;
        if (!enemy || !isActiveEnemy(enemy)) {
            this._enemyThinkTimer = null;
            this.finishTurn();
            return;
        }

        if (!getEnemyTurnCount(enemy)) {
            incrementEnemyTurnCount(enemy);
        }

        if (this._enemyThinkTimer == null) {
            this._enemyThinkTimer = THINK_DELAY_FRAMES;
        }
        if (this._enemyThinkTimer > 0) {
            this._enemyThinkTimer--;
            return;
        }
        this._enemyThinkTimer = null;

        var chosen = selectTurnAction(enemy, this);
        chosen = normalizeActionObject(chosen, enemy);
        if (!chosen.targets || chosen.targets.length === 0) {
            chosen.targets = this._normalizeActionTargets
                ? this._normalizeActionTargets(enemy, chosen)
                : [];
        }

        this._pendingAction = chosen;
        this._actionStarted = false;
        this._hitQueue = [];
        this._phase = 'resolve';
    };

    var _SB_autoPickTarget = Scene_Battle.prototype._autoPickTarget;
    Scene_Battle.prototype._autoPickTarget = function(attacker, action) {
        if (action && Array.isArray(action.targets) && action.targets.length > 0) {
            var valid = action.targets.filter(function(t) {
                return t && (!t.hasFled || !t.hasFled());
            });
            if (valid.length > 0) return valid;
        }
        if (action && action.type === 'flee') {
            return attacker ? [attacker] : [];
        }
        return _SB_autoPickTarget.call(this, attacker, action);
    };

    var _SB_finishTurn = Scene_Battle.prototype.finishTurn;
    Scene_Battle.prototype.finishTurn = function() {
        var acting = this._currentBattler;
        if (acting && acting.isEnemy && acting.isEnemy() && acting.hasFled && acting.hasFled()) {
            if (BattleManager.ctb && BattleManager.ctb.consume) {
                BattleManager.ctb.consume(acting);
            }
            var sp = this._spriteFor ? this._spriteFor(acting) : null;
            if (sp && sp.hideForFlee) sp.hideForFlee();
            var gauge = this._gaugeFor ? this._gaugeFor(acting) : null;
            if (gauge) gauge.visible = false;
        }

        _SB_finishTurn.call(this);

        if (this._phase !== 'end' && this._hasActiveEnemies && !this._hasActiveEnemies()) {
            this.endBattle('victory');
        }
    };

    window.BattleEnemyAI = {
        selectTurnAction:        selectTurnAction,
        resolveTargetsForAction: resolveRuleTargets,
        getEnemyTurnCount:       getEnemyTurnCount,
        incrementEnemyTurnCount: incrementEnemyTurnCount,
        resetAllTurnCounts:      resetAllTurnCounts
    };
})();