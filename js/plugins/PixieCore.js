/*:
 * @plugindesc v1.0 PixieCore: companion state, elemental tiers, charge/cooldown action priority, tutorial flags, save persistence.
 * @author
 *
 * @param Action Cooldown Turns
 * @type number
 * @min 0
 * @max 9
 * @desc Pixie turns an element action stays unavailable after use. beginTurn() ticks cooldowns.
 * @default 2
 *
 * @help
 * PixieCore.js
 * ============
 * Phase 01 foundation plus the state contract consumed by the
 * Phase 02 PixiePartyMenu allocation block. No map sprite, battle
 * sprite, battle AI execution, or tutorial UI yet.
 *
 * Naming convention:
 *   Plugin files: PixieCore, PixiePartyMenu, PixieMap, PixieBattle,
 *                 PixieTutorial.
 *   Global API:   window.PixieCore.
 *   Save key:     contents.pixieCore.
 *   Commands:     PixieUnlock, PixieLock, PixieGrantPoints N,
 *                 PixieSetPoints N, PixieTutorialFlag key true|false.
 *
 * Elements and tiers:
 *   water = healing, earth = utility, fire = offensive.
 *   Tier costs are cumulative: tier 1 = 1, tier 2 = 3, tier 3 = 6.
 *   Earned points start at 1, cap at 10, and cannot buy every tier.
 *   Default allocation is water tier 1. Water tier 1 is the base
 *   allocation and cannot be removed; reset returns to that state.
 *   Allocation changes are rejected during battle.
 *
 * Dominant element / sprite variant:
 *   Highest allocated points wins. On a tie, the element whose
 *   point was spent last wins; otherwise water > earth > fire.
 *   Sprite names are pixie (base) and pixie_<element> (variant).
 *
 * Action priority:
 *   Only allocated elements (tier > 0) can act. Score is allocated
 *   points + current charge. Ties resolve water > earth > fire.
 *   commitAction(element) consumes that element charge, starts its
 *   cooldown, and grants +1 charge (cap 2) to every other allocated
 *   element. If every allocated action is cooling down, chooseAction()
 *   returns the fallback descriptor; commitFallback() grants +1 charge
 *   to allocated elements. Call beginTurn() once before choosing each
 *   pixie action to tick cooldowns down by one turn.
 *
 * Script API:
 *   PixieCore.unlock() / lock() / isUnlocked()
 *   PixieCore.grantPoints(n) / setPoints(n) / pointsEarned()
 *   PixieCore.pointsSpent() / pointsAvailable()
 *   PixieCore.tier(element) / allocatedPoints(element)
 *   PixieCore.canAllocate(element) / allocate(element)
 *   PixieCore.canDeallocate(element) / deallocate(element)
 *   PixieCore.resetAllocation() / applyAllocation(tiers, lastElement)
 *   PixieCore.dominantElement() / spriteVariant() / spriteName()
 *   PixieCore.lastAllocatedElement()
 *   PixieCore.charge(element) / cooldown(element)
 *   PixieCore.beginTurn() / priorityQueue() / chooseAction()
 *   PixieCore.commitAction(element) / commitFallback() / nextAction()
 *   PixieCore.resetBattleState()
 *   PixieCore.setTutorialFlag(key, value) / tutorialFlag(key)
 *   PixieCore.state() returns a defensive copy.
 */

(function() {
    'use strict';

    var PLUGIN_NAME = 'PixieCore';
    var params = (typeof PluginManager !== 'undefined' &&
        PluginManager.parameters) ? PluginManager.parameters(PLUGIN_NAME) : {};
    var ACTION_COOLDOWN_TURNS = Math.max(0, Math.min(9,
        Math.round(Number(params['Action Cooldown Turns'] != null ?
            params['Action Cooldown Turns'] : 2)) || 0));

    var ELEMENTS = ['water', 'earth', 'fire'];
    var TIER_COSTS = [0, 1, 3, 6];
    var MAX_POINTS = 10;
    var MAX_CHARGE = 2;
    var SAVE_VERSION = 1;

    function clampInt(value, min, max, fallback) {
        var n = Number(value);
        if (!isFinite(n)) n = fallback;
        return Math.max(min, Math.min(max, Math.round(n)));
    }

    function isElement(element) {
        return ELEMENTS.indexOf(String(element || '').toLowerCase()) >= 0;
    }

    function normalizeElement(element) {
        var key = String(element || '').toLowerCase();
        return isElement(key) ? key : null;
    }

    function defaultState() {
        return {
            version: SAVE_VERSION,
            unlocked: false,
            pointsEarned: 1,
            tiers: { water: 1, earth: 0, fire: 0 },
            charges: { water: 0, earth: 0, fire: 0 },
            cooldowns: { water: 0, earth: 0, fire: 0 },
            tutorialFlags: {},
            lastAllocatedElement: 'water',
            lastAction: null
        };
    }

    function spentForTiers(tiers) {
        var total = 0;
        for (var i = 0; i < ELEMENTS.length; i++) {
            total += TIER_COSTS[clampInt(tiers[ELEMENTS[i]], 0, 3, 0)];
        }
        return total;
    }

    function sanitizeState(raw) {
        var state = defaultState();
        if (!raw || typeof raw !== 'object') return state;
        state.unlocked = !!raw.unlocked;
        state.pointsEarned = clampInt(raw.pointsEarned, 1, MAX_POINTS, 1);
        var tiers = raw.tiers || {};
        var charges = raw.charges || {};
        var cooldowns = raw.cooldowns || {};
        for (var i = 0; i < ELEMENTS.length; i++) {
            var element = ELEMENTS[i];
            state.tiers[element] = clampInt(tiers[element], 0, 3,
                element === 'water' ? 1 : 0);
            state.charges[element] = clampInt(charges[element], 0,
                MAX_CHARGE, 0);
            state.cooldowns[element] = clampInt(cooldowns[element], 0, 99, 0);
            if (state.tiers[element] <= 0) {
                state.charges[element] = 0;
                state.cooldowns[element] = 0;
            }
        }
        if (state.tiers.water < 1) state.tiers.water = 1;
        // Corrupt/overspent saves degrade deterministically: remove the
        // lowest-priority removable tiers until allocation fits earned
        // points. Base water tier 1 always remains.
        var removalOrder = ['fire', 'earth', 'water'];
        while (spentForTiers(state.tiers) > state.pointsEarned) {
            var removed = false;
            for (var r = 0; r < removalOrder.length; r++) {
                var candidate = removalOrder[r];
                var floor = candidate === 'water' ? 1 : 0;
                if (state.tiers[candidate] > floor) {
                    state.tiers[candidate]--;
                    removed = true;
                    break;
                }
            }
            if (!removed) break;
        }
        if (raw.tutorialFlags && typeof raw.tutorialFlags === 'object') {
            for (var key in raw.tutorialFlags) {
                if (Object.prototype.hasOwnProperty.call(
                        raw.tutorialFlags, key)) {
                    state.tutorialFlags[String(key)] =
                        !!raw.tutorialFlags[key];
                }
            }
        }
        state.lastAllocatedElement =
            normalizeElement(raw.lastAllocatedElement) || 'water';
        state.lastAction = normalizeElement(raw.lastAction) ||
            (raw.lastAction === 'fallback' ? 'fallback' : null);
        state.version = SAVE_VERSION;
        return state;
    }

    function cloneState(state) {
        return JSON.parse(JSON.stringify(state));
    }

    var _state = defaultState();

    function inBattle() {
        return !!(typeof $gameParty !== 'undefined' && $gameParty &&
            $gameParty.inBattle && $gameParty.inBattle());
    }

    function allocatedPoints(element) {
        var key = normalizeElement(element);
        return key ? TIER_COSTS[_state.tiers[key]] : 0;
    }

    function pointsSpent() {
        return spentForTiers(_state.tiers);
    }

    function dominantElement() {
        var bestPoints = -1;
        var i, element, points;
        for (i = 0; i < ELEMENTS.length; i++) {
            points = allocatedPoints(ELEMENTS[i]);
            if (points > bestPoints) bestPoints = points;
        }
        if (allocatedPoints(_state.lastAllocatedElement) === bestPoints) {
            return _state.lastAllocatedElement;
        }
        for (i = 0; i < ELEMENTS.length; i++) {
            element = ELEMENTS[i];
            if (allocatedPoints(element) === bestPoints) return element;
        }
        return 'water';
    }

    function actionDescriptor(element) {
        if (!element) {
            return {
                element: null,
                action: 'fallback',
                tier: 0,
                charge: 0,
                empowered: false,
                score: 0
            };
        }
        var charge = _state.charges[element];
        return {
            element: element,
            action: element,
            tier: _state.tiers[element],
            charge: charge,
            empowered: charge > 0,
            score: allocatedPoints(element) + charge
        };
    }

    function priorityQueue() {
        var queue = [];
        for (var i = 0; i < ELEMENTS.length; i++) {
            var element = ELEMENTS[i];
            if (_state.tiers[element] > 0 &&
                    _state.cooldowns[element] <= 0) {
                queue.push(actionDescriptor(element));
            }
        }
        queue.sort(function(a, b) {
            if (b.score !== a.score) return b.score - a.score;
            return ELEMENTS.indexOf(a.element) -
                ELEMENTS.indexOf(b.element);
        });
        return queue;
    }

    function grantChargeToOthers(exceptElement) {
        for (var i = 0; i < ELEMENTS.length; i++) {
            var element = ELEMENTS[i];
            if (element !== exceptElement && _state.tiers[element] > 0) {
                _state.charges[element] = Math.min(MAX_CHARGE,
                    _state.charges[element] + 1);
            }
        }
    }

    var PixieCore = {
        ELEMENTS: ELEMENTS.slice(),
        TIER_COSTS: TIER_COSTS.slice(),
        MAX_POINTS: MAX_POINTS,
        MAX_CHARGE: MAX_CHARGE,
        ACTION_COOLDOWN_TURNS: ACTION_COOLDOWN_TURNS,

        state: function() { return cloneState(_state); },
        isUnlocked: function() { return !!_state.unlocked; },
        unlock: function() { _state.unlocked = true; return true; },
        lock: function() { _state.unlocked = false; return true; },

        pointsEarned: function() { return _state.pointsEarned; },
        pointsSpent: pointsSpent,
        pointsAvailable: function() {
            return Math.max(0, _state.pointsEarned - pointsSpent());
        },
        grantPoints: function(amount) {
            var before = _state.pointsEarned;
            _state.pointsEarned = clampInt(
                before + (Number(amount) || 0), 1, MAX_POINTS, before);
            return _state.pointsEarned - before;
        },
        setPoints: function(amount) {
            _state.pointsEarned = clampInt(amount, 1, MAX_POINTS,
                _state.pointsEarned);
            _state = sanitizeState(_state);
            return _state.pointsEarned;
        },

        tier: function(element) {
            var key = normalizeElement(element);
            return key ? _state.tiers[key] : 0;
        },
        allocatedPoints: allocatedPoints,
        nextTierCost: function(element) {
            var key = normalizeElement(element);
            if (!key || _state.tiers[key] >= 3) return null;
            return TIER_COSTS[_state.tiers[key] + 1] -
                TIER_COSTS[_state.tiers[key]];
        },
        canAllocate: function(element) {
            var key = normalizeElement(element);
            if (!key || inBattle() || _state.tiers[key] >= 3) return false;
            return this.nextTierCost(key) <= this.pointsAvailable();
        },
        allocate: function(element) {
            var key = normalizeElement(element);
            if (!this.canAllocate(key)) return false;
            _state.tiers[key]++;
            _state.lastAllocatedElement = key;
            return true;
        },
        canDeallocate: function(element) {
            var key = normalizeElement(element);
            if (!key || inBattle()) return false;
            return _state.tiers[key] > (key === 'water' ? 1 : 0);
        },
        deallocate: function(element) {
            var key = normalizeElement(element);
            if (!this.canDeallocate(key)) return false;
            _state.tiers[key]--;
            if (_state.tiers[key] <= 0) {
                _state.charges[key] = 0;
                _state.cooldowns[key] = 0;
            }
            return true;
        },
        resetAllocation: function() {
            if (inBattle()) return false;
            _state.tiers = { water: 1, earth: 0, fire: 0 };
            _state.lastAllocatedElement = 'water';
            this.resetBattleState();
            return true;
        },
        applyAllocation: function(tiers, lastAllocatedElement) {
            if (inBattle() || !tiers || typeof tiers !== 'object') {
                return false;
            }
            var next = {
                water: clampInt(tiers.water, 0, 3, 0),
                earth: clampInt(tiers.earth, 0, 3, 0),
                fire: clampInt(tiers.fire, 0, 3, 0)
            };
            if (next.water < 1 ||
                    spentForTiers(next) > _state.pointsEarned) {
                return false;
            }
            for (var i = 0; i < ELEMENTS.length; i++) {
                var element = ELEMENTS[i];
                if (next[element] <= 0) {
                    _state.charges[element] = 0;
                    _state.cooldowns[element] = 0;
                }
            }
            _state.tiers = next;
            _state.lastAllocatedElement =
                normalizeElement(lastAllocatedElement) ||
                _state.lastAllocatedElement || 'water';
            return true;
        },
        lastAllocatedElement: function() {
            return _state.lastAllocatedElement || 'water';
        },

        dominantElement: dominantElement,
        spriteVariant: dominantElement,
        spriteName: function() { return 'pixie_' + dominantElement(); },
        baseSpriteName: function() { return 'pixie'; },
        charge: function(element) {
            var key = normalizeElement(element);
            return key ? _state.charges[key] : 0;
        },
        cooldown: function(element) {
            var key = normalizeElement(element);
            return key ? _state.cooldowns[key] : 0;
        },
        resetBattleState: function() {
            for (var i = 0; i < ELEMENTS.length; i++) {
                _state.charges[ELEMENTS[i]] = 0;
                _state.cooldowns[ELEMENTS[i]] = 0;
            }
            _state.lastAction = null;
            return true;
        },
        beginTurn: function() {
            for (var i = 0; i < ELEMENTS.length; i++) {
                var element = ELEMENTS[i];
                if (_state.cooldowns[element] > 0) {
                    _state.cooldowns[element]--;
                }
            }
            return this.chooseAction();
        },
        priorityQueue: priorityQueue,
        chooseAction: function() {
            if (!_state.unlocked) return null;
            var queue = priorityQueue();
            return queue.length ? queue[0] : actionDescriptor(null);
        },
        commitAction: function(element) {
            var key = normalizeElement(element);
            if (!_state.unlocked || !key || _state.tiers[key] <= 0 ||
                    _state.cooldowns[key] > 0) {
                return null;
            }
            var descriptor = actionDescriptor(key);
            _state.charges[key] = 0;
            _state.cooldowns[key] = ACTION_COOLDOWN_TURNS;
            grantChargeToOthers(key);
            _state.lastAction = key;
            return descriptor;
        },
        commitFallback: function() {
            if (!_state.unlocked) return null;
            grantChargeToOthers(null);
            _state.lastAction = 'fallback';
            return actionDescriptor(null);
        },
        nextAction: function() {
            var choice = this.chooseAction();
            if (!choice) return null;
            return choice.element ? this.commitAction(choice.element) :
                this.commitFallback();
        },

        setTutorialFlag: function(key, value) {
            if (key == null || String(key) === '') return false;
            _state.tutorialFlags[String(key)] = !!value;
            return true;
        },
        tutorialFlag: function(key) {
            return !!_state.tutorialFlags[String(key)];
        },
        clearTutorialFlags: function() {
            _state.tutorialFlags = {};
            return true;
        },

        // Internal save bridge; exposed for tests and future Pixie plugins.
        _serialize: function() { return cloneState(_state); },
        _deserialize: function(raw) {
            _state = sanitizeState(raw);
            return cloneState(_state);
        },
        _resetDefault: function() {
            _state = defaultState();
            return cloneState(_state);
        }
    };

    if (typeof DataManager !== 'undefined' && DataManager) {
        if (DataManager.setupNewGame) {
            var _Pixie_DataManager_setupNewGame = DataManager.setupNewGame;
            DataManager.setupNewGame = function() {
                _Pixie_DataManager_setupNewGame.call(this);
                _state = defaultState();
            };
        }
        if (DataManager.makeSaveContents) {
            var _Pixie_DataManager_makeSaveContents =
                DataManager.makeSaveContents;
            DataManager.makeSaveContents = function() {
                var contents = _Pixie_DataManager_makeSaveContents.call(this);
                contents.pixieCore = cloneState(_state);
                return contents;
            };
        }
        if (DataManager.extractSaveContents) {
            var _Pixie_DataManager_extractSaveContents =
                DataManager.extractSaveContents;
            DataManager.extractSaveContents = function(contents) {
                _Pixie_DataManager_extractSaveContents.call(this, contents);
                _state = sanitizeState(contents && contents.pixieCore);
            };
        }
    }

    if (typeof Game_Interpreter !== 'undefined' && Game_Interpreter &&
            Game_Interpreter.prototype &&
            Game_Interpreter.prototype.pluginCommand) {
        var _Pixie_Game_Interpreter_pluginCommand =
            Game_Interpreter.prototype.pluginCommand;
        Game_Interpreter.prototype.pluginCommand = function(command, args) {
            _Pixie_Game_Interpreter_pluginCommand.call(this, command, args);
            args = args || [];
            if (command === 'PixieUnlock') {
                PixieCore.unlock();
            } else if (command === 'PixieLock') {
                PixieCore.lock();
            } else if (command === 'PixieGrantPoints') {
                PixieCore.grantPoints(Number(args[0]) || 0);
            } else if (command === 'PixieSetPoints') {
                PixieCore.setPoints(Number(args[0]) || 1);
            } else if (command === 'PixieTutorialFlag' && args[0]) {
                PixieCore.setTutorialFlag(args[0],
                    String(args[1]).toLowerCase() !== 'false');
            }
        };
    }

    window.PixieCore = PixieCore;
})();
