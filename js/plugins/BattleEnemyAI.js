/*:
 * @plugindesc v1.0 Enemy AI turn controller: priority rule execution, target selection, turn tracking, and flee handling.
 * @author
 *
 * @param Think Delay Frames
 * @desc Frames to wait before an enemy commits to its AI decision.
 * @default 80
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

    function validateRequiredDependencies() {
        var errors = [];
        if (!window.BattleEnemyRule ||
                typeof window.BattleEnemyRule.getProfileForEnemy !== 'function' ||
                typeof window.BattleEnemyRule.evaluateCondition !== 'function' ||
                typeof window.BattleEnemyRule.resolveTargets !== 'function' ||
                typeof window.BattleEnemyRule.isActionUsable !== 'function') {
            errors.push('BattleEnemyRule API is unavailable');
        }
        if (!window.BattleEngine ||
                typeof BattleManager === 'undefined' ||
                !BattleManager ||
                typeof Scene_Battle === 'undefined' ||
                !Scene_Battle.prototype ||
                typeof Scene_Battle.prototype._autoPickTarget !== 'function' ||
                typeof Scene_Battle.prototype.finishTurn !== 'function') {
            errors.push('BattleEngine Scene_Battle hooks are unavailable');
        }
        if (errors.length > 0) {
            throw new Error(
                '[BattleEnemyAI] Required dependencies failed:\n- ' +
                errors.join('\n- ')
            );
        }
    }

    validateRequiredDependencies();

    var params = PluginManager.parameters('BattleEnemyAI');
    var THINK_DELAY_FRAMES = Math.max(0, Number(params['Think Delay Frames'] != null ? params['Think Delay Frames'] : 80));

    // MAJOR-18 turn count single source: battler._battleTurnCount,
    // incremented by BattleEngine CTB when the battler becomes ready.
    // The former _turnCounts map + _aiTurnCount mirror diverged (AI
    // wrapper incremented a second time per turn).
    function resetAllTurnCounts() {
        var members = [];
        if ($gameTroop && $gameTroop.members) members = members.concat($gameTroop.members());
        if ($gameParty && $gameParty.battleMembers) members = members.concat($gameParty.battleMembers());
        for (var i = 0; i < members.length; i++) {
            var m = members[i];
            if (!m) continue;
            if (m.resetBattleTurnCount) m.resetBattleTurnCount();
            else m._battleTurnCount = 0;
            delete m._aiTurnCount;
        }
    }

    function incrementEnemyTurnCount(enemy) {
        if (!enemy) return 0;
        if (enemy.incrementBattleTurnCount) return enemy.incrementBattleTurnCount();
        enemy._battleTurnCount = (enemy._battleTurnCount || 0) + 1;
        return enemy._battleTurnCount;
    }

    function getEnemyTurnCount(enemy) {
        if (!enemy) return 0;
        if (enemy.battleTurnCount) return enemy.battleTurnCount();
        return enemy._battleTurnCount || 0;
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

    // Dead, non-fled troop members: resurrection pool for
    // BattleEnemyRule (ally dead present / ON dead ally, skill 6).
    // Kept separate from allies, which stays alive-only.
    function getDeadTroopAllies() {
        if (!$gameTroop || !$gameTroop.members) return [];
        return $gameTroop.members().filter(function(e) {
            return !!(e && e.isDead && e.isDead() &&
                (!e.hasFled || !e.hasFled()));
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
            deadAllies:     getDeadTroopAllies(),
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
        if (act.type !== 'attack' && act.type !== 'skill' &&
                act.type !== 'flee') {
            console.warn('[BattleEnemyAI] Invalid action type "' +
                act.type + '".');
            return { type: 'attack', mpCost: 0, tpCost: 0, targets: [] };
        }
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
        } else if (act.type === 'attack') {
            act.mpCost = 0;
            act.tpCost = 0;
        }
        if (!Array.isArray(act.targets)) {
            act.targets = [];
        }
        return act;
    }

    function fallbackDatabaseAction(enemy, context, scene) {
        if (enemy && enemy.enemy && Array.isArray(enemy.enemy().actions) && enemy.enemy().actions.length > 0) {
            var valid = enemy.enemy().actions.filter(function(a) {
                if (!a || !a.skillId || !$dataSkills[a.skillId]) return false;
                var skill = $dataSkills[a.skillId];
                if (typeof enemy.isSkillSealed === 'function' &&
                        enemy.isSkillSealed(skill.id)) return false;
                if (typeof enemy.isSkillTypeSealed === 'function' &&
                        enemy.isSkillTypeSealed(skill.stypeId)) return false;
                if (typeof enemy.isRestricted === 'function' &&
                        enemy.isRestricted()) return false;
                var candidate = {
                    type: 'skill',
                    skillId: skill.id,
                    mpCost: 0,
                    tpCost: 0,
                    targets: []
                };
                var ruleApi = window.BattleEnemyRule;
                if (ruleApi && typeof ruleApi.isActionUsable === 'function') {
                    return !!ruleApi.isActionUsable(
                        enemy, candidate, null, context || {});
                }
                var targets = resolveRuleTargets(
                    enemy, null, candidate, context || {}, scene);
                return targets.length > 0;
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
            if (resolved && typeof resolved.isAlive === 'function') {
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
                    var fbUsable = true;
                    if (typeof ruleApi.isActionUsable === 'function') {
                        fbUsable = !!ruleApi.isActionUsable(
                            enemy, fbAction, profile.fallback, context);
                    }
                    if (!fbUsable) {
                        fbAction = normalizeActionObject(
                            fallbackDatabaseAction(
                                enemy, context, scene), enemy);
                    }
                    var fbTargets = resolveRuleTargets(enemy, profile.fallback, fbAction, context, scene);
                    fbAction.targets = fbTargets;
                    return fbAction;
                }
            }
        }

        var defaultAction = normalizeActionObject(
            fallbackDatabaseAction(enemy, context, scene), enemy);
        defaultAction.targets = resolveRuleTargets(enemy, null, defaultAction, context, scene);
        return defaultAction;
    }

    // ================================================================
    // BattleEngine / Scene_Battle Integration Hooks
    // ================================================================
    var _BM_startBattle = BattleManager.startBattle;
    BattleManager.startBattle = function() {
        resetAllTurnCounts();
        if (typeof _BM_startBattle === 'function') _BM_startBattle.call(this);
    };

    // No updateChargePhase wrapper: CTB increments the authoritative
    // turn count when a battler becomes ready (MAJOR-18).

    // Enemy decisions run inside the turn queue (action_select_target,
    // think delay from thinkDelayFrames). The legacy enemy_turn phase
    // is never entered; if entered, delegate to the turn queue instead
    // of the former parallel resolve path (MAJOR-05/17).
    Scene_Battle.prototype.updateEnemyTurnPhase = function() {
        this._phase = 'turn_queue';
        if (typeof this.updateTurnQueuePhase === 'function') {
            this.updateTurnQueuePhase();
        }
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
        return (typeof _SB_autoPickTarget === 'function')
            ? _SB_autoPickTarget.call(this, attacker, action) : [];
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

        if (typeof _SB_finishTurn === 'function') _SB_finishTurn.call(this);

    };

    window.BattleEnemyAI = {
        thinkDelayFrames:       THINK_DELAY_FRAMES,
        selectTurnAction:        selectTurnAction,
        resolveTargetsForAction: resolveRuleTargets,
        getEnemyTurnCount:       getEnemyTurnCount,
        incrementEnemyTurnCount: function(enemy) {
            console.warn(
                '[BattleEnemyAI] incrementEnemyTurnCount is internal; ' +
                'turn counts are advanced by BattleEngine CTB.'
            );
            return getEnemyTurnCount(enemy);
        },
        resetAllTurnCounts:      resetAllTurnCounts
    };
})();