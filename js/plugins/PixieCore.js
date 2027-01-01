/*:
 * @plugindesc v1.1.1 PixieCore: companion state, elemental point slots/tiers, charge/cooldown action priority, tutorial flags, save persistence.
 * @author
 *
 * Ability cooldowns are per database skill and owned by
 * PixieAI (MP cost = unavailable pixie turns).
 *
 * @help
 * PixieCore.js
 * ============
 * Phase 01 foundation plus the state contract consumed by the
 * Phase 02 PixiePartyMenu summary block and
 * PartyMenu_PixieSubMenu allocation window. No map sprite, battle
 * sprite, battle AI execution, or tutorial UI yet.
 *
 * Naming convention:
 *   Plugin files: PixieCore, PixiePartyMenu,
 *                 PartyMenu_PixieSubMenu, PixieMap, PixieBattle,
 *                 PixieTutorial.
 *   Global API:   window.PixieCore.
 *   Save key:     contents.pixieCore.
 *   Commands:     PixieUnlock, PixieLock, PixieGrantPoints N,
 *                 PixieSetPoints N, PixieTutorialFlag key true|false.
 *
 * Elements, point slots, and tiers:
 *   water = healing, earth = utility, fire = offensive.
 *   Every point occupies one slot. Tier 1 has 1 slot, tier 2 has
 *   2 slots, and tier 3 has 3 slots. Tier 2 opens only after
 *   tier 1 is full, and tier 3 opens only after tier 2 is full;
 *   inside an unlocked tier sockets fill freely in any order.
 *   Exact socket layout persists in state.sockets. A tier is reached
 *   when its ring is full, at cumulative points 1 / 3 / 6; partial
 *   points in the next ring still count as allocated points.
 *   Earned points start at 1, cap at 10, and cannot fill every
 *   slot. Default allocation is the single water tier 1 point,
 *   freely reallocatable. Reset removes every allocated point,
 *   leaving Pixie with no elemental skills (default skill 32
 *   only) until points are reassigned. Zero allocation persists
 *   through save/load. Allocation changes are rejected during
 *   battle.
 *
 * Dominant element / sprite variant:
 *   Highest allocated points wins. On a tie, the element whose
 *   point was spent last wins; otherwise water > earth > fire.
 *   With no allocated points there is no dominant element and
 *   the base pixie sprite is used. Otherwise sprite names are
 *   pixie_<element> (variant).
 *
 * Action priority:
 *   Only allocated elements (points > 0) can act. Power and
 *   frequency are separate: score is tier weight (1/2/3) +
 *   charge x2 + 1 when PixieAI's selected valid skill for
 *   that element has an authored cooldown, never spent
 *   points (1/3/6). Ties resolve
 *   water > earth > fire. Anti-repeat removes the previous
 *   element when another valid allocated action is available;
 *   it may repeat when it is the only allocated element or all
 *   alternatives are cooling down / invalid. Invalid elements
 *   may be passed as { invalidElements: [...] } to
 *   priorityQueue(), chooseAction(), and beginTurn().
 *   commitAction(element, cooldownTurns, options) consumes that
 *   element charge (effect multiplier 1 + charge, +100% per
 *   charge). Charge gain is an explicit allowlist:
 *   options.chargeElements names the only elements granted +1
 *   charge (cap 2); options.noChargeElements can still deny an
 *   element. PixieAI fills chargeElements with allocated
 *   elements that had a valid off-cooldown ability but were not
 *   used because priority selected another element. Elements
 *   whose abilities are cooling down, restricted, targetless,
 *   or otherwise invalid gain nothing. Cooldown is per ability
 *   in PixieAI, never per element: PixieAI passes
 *   invalidElements for elements with no available ability, so
 *   priorityQueue() applies no element cooldown gate. The
 *   cooldownTurns argument is legacy state only. If every
 *   allocated action is cooling down or invalid,
 *   chooseAction() returns the fallback descriptor;
 *   commitFallback(options) grants charge only to an explicit
 *   options.chargeElements allowlist (PixieAI passes none, so
 *   fallback grants no elemental charge). Call beginTurn()
 *   once before choosing each pixie action.
 *
 * Script API:
 *   PixieCore.unlock() / lock() / isUnlocked()
 *   PixieCore.grantPoints(n) / setPoints(n) / pointsEarned()
 *   PixieCore.pointsSpent() / pointsAvailable()
 *   PixieCore.points(element) / tier(element)
 *   PixieCore.allocatedPoints(element) (same as points)
 *   PixieCore.canAllocate(element) / allocate(element) (one point)
 *   PixieCore.canDeallocate(element) / deallocate(element) (one point)
 *   PixieCore.resetAllocation()
 *   PixieCore.applyPointAllocation(points, lastElement, sockets)
 *   PixieCore.applyAllocation(tiers, lastElement) (legacy tiers)
 *   PixieCore.dominantElement() / spriteVariant() / spriteName()
 *   PixieCore.lastAllocatedElement()
 *   PixieCore.charge(element) / cooldown(element)
 *   PixieCore.beginTurn() / priorityQueue() / chooseAction()
 *   PixieCore.commitAction(element) / commitFallback() / nextAction()
 *   PixieCore.resetBattleState()
   PixieCore.startBattleState(initialCooldowns)
 *   PixieCore.setTutorialFlag(key, value) / tutorialFlag(key)
 *   PixieCore.state() returns a defensive copy.
 */

(function() {
    'use strict';

    var PLUGIN_NAME = 'PixieCore';
    var params = (typeof PluginManager !== 'undefined' &&
        PluginManager.parameters) ? PluginManager.parameters(PLUGIN_NAME) : {};
    var ACTION_COOLDOWN_TURNS = 0; // legacy descriptor only

    var ELEMENTS = ['water', 'earth', 'fire'];
    var TIER_COSTS = [0, 1, 3, 6];
    var TIER_SLOT_COUNTS = [0, 1, 2, 3];
    var MAX_ELEMENT_POINTS = 6;
    var MAX_POINTS = 10;
    var MAX_CHARGE = 2;
    var SAVE_VERSION = 2;

    function clampInt(value, min, max, fallback) {
        var n = Number(value);
        if (!isFinite(n)) n = fallback;
        return Math.max(min, Math.min(max, Math.round(n)));
    }

    function isElement(element) {
        return element === 'water' || element === 'earth' ||
            element === 'fire' ||
            ELEMENTS.indexOf(
                String(element || '').toLowerCase()) >= 0;
    }

    // Per-frame callers (sprite dominant/charge queries) pass
    // exact lowercase element names; the fast path avoids the
    // String/toLowerCase/indexOf chain. Mixed-case and other
    // inputs keep the original normalization semantics.
    function normalizeElement(element) {
        if (element === 'water' || element === 'earth' ||
                element === 'fire') {
            return element;
        }
        var key = String(element || '').toLowerCase();
        return (key === 'water' || key === 'earth' ||
            key === 'fire') ? key : null;
    }

    function defaultState() {
        return {
            version: SAVE_VERSION,
            unlocked: false,
            pointsEarned: 1,
            points: { water: 1, earth: 0, fire: 0 },
            sockets: {
                water: [true, false, false, false, false, false],
                earth: [false, false, false, false, false, false],
                fire: [false, false, false, false, false, false]
            },
            charges: { water: 0, earth: 0, fire: 0 },
            cooldowns: { water: 0, earth: 0, fire: 0 },
            cooldownFresh: { water: false, earth: false, fire: false },
            tutorialFlags: {},
            lastAllocatedElement: 'water',
            lastAction: null
        };
    }

    function tierForPoints(points) {
        points = clampInt(points, 0, MAX_ELEMENT_POINTS, 0);
        if (points >= TIER_COSTS[3]) return 3;
        if (points >= TIER_COSTS[2]) return 2;
        if (points >= TIER_COSTS[1]) return 1;
        return 0;
    }

    function spentForPoints(points) {
        var total = 0;
        for (var i = 0; i < ELEMENTS.length; i++) {
            total += clampInt(points[ELEMENTS[i]], 0,
                MAX_ELEMENT_POINTS, 0);
        }
        return total;
    }

    function tiersForPoints(points) {
        return {
            water: tierForPoints(points.water),
            earth: tierForPoints(points.earth),
            fire: tierForPoints(points.fire)
        };
    }

    function socketsForPoints(points) {
        var result = {};
        for (var i = 0; i < ELEMENTS.length; i++) {
            var element = ELEMENTS[i];
            var count = clampInt(points && points[element], 0,
                MAX_ELEMENT_POINTS, 0);
            result[element] = [];
            for (var j = 0; j < MAX_ELEMENT_POINTS; j++) {
                result[element].push(j < count);
            }
        }
        return result;
    }

    function normalizeSockets(raw, points) {
        var fallback = socketsForPoints(points);
        if (!raw || typeof raw !== 'object') return fallback;
        var result = {};
        for (var i = 0; i < ELEMENTS.length; i++) {
            var element = ELEMENTS[i];
            var source = raw[element];
            if (!Array.isArray(source)) return fallback;
            var sockets = [];
            var count = 0;
            for (var j = 0; j < MAX_ELEMENT_POINTS; j++) {
                sockets.push(!!source[j]);
                if (sockets[j]) count++;
            }
            // Free order is valid only inside an unlocked tier:
            // tier 2 requires tier 1, tier 3 requires both tier-2
            // sockets. Invalid/corrupt layouts degrade to the
            // sequential layout for the same point count.
            if (count !== clampInt(points[element], 0,
                    MAX_ELEMENT_POINTS, 0) ||
                    ((sockets[1] || sockets[2]) && !sockets[0]) ||
                    ((sockets[3] || sockets[4] || sockets[5]) &&
                        !(sockets[1] && sockets[2]))) {
                return fallback;
            }
            result[element] = sockets;
        }
        return result;
    }

    function cloneSockets(sockets, points) {
        return normalizeSockets(sockets, points);
    }

    function sanitizeState(raw) {
        var state = defaultState();
        if (!raw || typeof raw !== 'object') return state;
        state.unlocked = !!raw.unlocked;
        state.pointsEarned = clampInt(raw.pointsEarned, 1, MAX_POINTS, 1);
        var rawPoints = raw.points || null;
        var rawTiers = raw.tiers || {};
        var charges = raw.charges || {};
        var cooldowns = raw.cooldowns || {};
        var cooldownFresh = raw.cooldownFresh || {};
        for (var i = 0; i < ELEMENTS.length; i++) {
            var element = ELEMENTS[i];
            // Version 1 saves stored whole tiers; migrate each tier
            // to its cumulative filled point slots.
            state.points[element] = rawPoints ?
                clampInt(rawPoints[element], 0, MAX_ELEMENT_POINTS,
                    0) :
                TIER_COSTS[clampInt(rawTiers[element], 0, 3, 0)];
            state.charges[element] = clampInt(charges[element], 0,
                MAX_CHARGE, 0);
            state.cooldowns[element] = clampInt(cooldowns[element], 0, 99, 0);
            state.cooldownFresh[element] = !!cooldownFresh[element] && state.cooldowns[element] > 0;
            if (state.points[element] <= 0) {
                state.charges[element] = 0;
                state.cooldowns[element] = 0;
                state.cooldownFresh[element] = false;
            }
        }
        // A wholly empty allocation is valid deliberate state:
        // Reset removes all points and Pixie keeps only default
        // skill 32 until reassignment. Do not restore water here;
        // the water point is only the new-game default.
        // Corrupt/overspent saves degrade deterministically: remove
        // lowest-priority removable points until allocation fits
        // earned points.
        var removalOrder = ['fire', 'earth', 'water'];
        while (spentForPoints(state.points) > state.pointsEarned) {
            var removed = false;
            for (var r = 0; r < removalOrder.length; r++) {
                var candidate = removalOrder[r];
                var floor = 0;
                if (state.points[candidate] > floor) {
                    state.points[candidate]--;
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
        state.sockets = normalizeSockets(raw.sockets, state.points);
        state.lastAllocatedElement =
            normalizeElement(raw.lastAllocatedElement) || 'water';
        state.lastAction = normalizeElement(raw.lastAction) ||
            (raw.lastAction === 'fallback' ? 'fallback' : null);
        state.version = SAVE_VERSION;
        return state;
    }

    function cloneState(state) {
        var copy = JSON.parse(JSON.stringify(state));
        copy.tiers = tiersForPoints(copy.points);
        return copy;
    }

    var _state = defaultState();

    function inBattle() {
        return !!(typeof $gameParty !== 'undefined' && $gameParty &&
            $gameParty.inBattle && $gameParty.inBattle());
    }

    function allocatedPoints(element) {
        var key = normalizeElement(element);
        return key ? _state.points[key] : 0;
    }

    function pointsSpent() {
        return spentForPoints(_state.points);
    }

    // Dominant/sprite cache: sprite queries run per frame.
    // Signature is the three point counts plus the
    // last-allocated element (tie breaker); any allocation
    // change recomputes. Sprite name is cached with it so
    // settled frames do no string concatenation.
    var _dominantCache = {
        water: -1, earth: -1, fire: -1, last: null,
        dominant: null, spriteName: 'pixie'
    };
    function dominantElement() {
        var points = _state.points;
        var cache = _dominantCache;
        if (cache.water === points.water &&
                cache.earth === points.earth &&
                cache.fire === points.fire &&
                cache.last === _state.lastAllocatedElement) {
            return cache.dominant;
        }
        var dominant = null;
        var spent = points.water + points.earth + points.fire;
        if (spent > 0) {
            var bestPoints = Math.max(points.water,
                points.earth, points.fire);
            var last = _state.lastAllocatedElement;
            if (last && points[last] === bestPoints) {
                dominant = last;
            } else if (points.water === bestPoints) {
                dominant = 'water';
            } else if (points.earth === bestPoints) {
                dominant = 'earth';
            } else {
                dominant = 'fire';
            }
        }
        cache.water = points.water;
        cache.earth = points.earth;
        cache.fire = points.fire;
        cache.last = _state.lastAllocatedElement;
        cache.dominant = dominant;
        cache.spriteName = dominant ?
            'pixie_' + dominant : 'pixie';
        return dominant;
    }

    function actionDescriptor(element, scoreBonus) {
        if (!element) {
            return {
                element: null,
                action: 'fallback',
                tier: 0,
                charge: 0,
                empowered: false,
                scoreBonus: 0,
                score: 0
            };
        }
        var charge = _state.charges[element];
        var tierWeight = tierForPoints(_state.points[element]);
        var bonus = Number(scoreBonus) || 0;
        return {
            element: element,
            action: element,
            tier: tierWeight,
                points: _state.points[element],
            charge: charge,
            empowered: charge > 0,
            multiplier: 1 + charge,
            tierWeight: tierWeight,
            scoreBonus: bonus,
            score: tierWeight + charge * 2 + bonus
        };
    }

    function elementSet(list) {
        var set = {};
        if (!list) return set;
        if (typeof list === 'string') list = [list];
        if (Object.prototype.toString.call(list) === '[object Array]') {
            for (var i = 0; i < list.length; i++) {
                var key = normalizeElement(list[i]);
                if (key) set[key] = true;
            }
        } else if (typeof list === 'object') {
            for (var element in list) {
                if (Object.prototype.hasOwnProperty.call(list, element) &&
                        list[element]) {
                    var normalized = normalizeElement(element);
                    if (normalized) set[normalized] = true;
                }
            }
        }
        return set;
    }

    function priorityQueue(options) {
        options = options || {};
        var invalid = elementSet(options.invalidElements ||
            options.excludeElements);
        var scoreBonuses = options.scoreBonuses || {};
        var queue = [];
        for (var i = 0; i < ELEMENTS.length; i++) {
            var element = ELEMENTS[i];
            if (_state.points[element] > 0 && !invalid[element]) {
                queue.push(actionDescriptor(element,
                    scoreBonuses[element]));
            }
        }
        queue.sort(function(a, b) {
            if (b.score !== a.score) return b.score - a.score;
            return ELEMENTS.indexOf(a.element) -
                ELEMENTS.indexOf(b.element);
        });
        return queue;
    }

    function grantChargeToOthers(exceptElement, options) {
        options = options || {};
        // Strict allowlist: PixieAI proves an element had a
        // valid off-cooldown ability and lost only to priority.
        // No allowlist means no charge gain; cooldown, invalid,
        // restricted, and fallback turns never grant charge.
        var chargeOnly = elementSet(options.chargeElements);
        var noCharge = elementSet(options.noChargeElements);
        for (var i = 0; i < ELEMENTS.length; i++) {
            var element = ELEMENTS[i];
            if (element !== exceptElement && chargeOnly[element] &&
                    !noCharge[element] &&
                    _state.points[element] > 0) {
                if (_state.charges[element] < MAX_CHARGE) {
                    _state.charges[element]++;
                }
            }
        }
    }

    var PixieCore = {
        ELEMENTS: ELEMENTS.slice(),
        TIER_COSTS: TIER_COSTS.slice(),
        TIER_SLOT_COUNTS: TIER_SLOT_COUNTS.slice(),
        MAX_ELEMENT_POINTS: MAX_ELEMENT_POINTS,
        MAX_POINTS: MAX_POINTS,
        MAX_CHARGE: MAX_CHARGE,
        ACTION_COOLDOWN_TURNS: ACTION_COOLDOWN_TURNS,

        state: function() { return cloneState(_state); },
        isUnlocked: function() { return !!_state.unlocked; },
        unlock: function() {
            if (!_state.unlocked) _state.unlocked = true;
            return true;
        },
        lock: function() {
            if (_state.unlocked) _state.unlocked = false;
            return true;
        },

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

        points: allocatedPoints,
        tier: function(element) {
            var key = normalizeElement(element);
            return key ? tierForPoints(_state.points[key]) : 0;
        },
        allocatedPoints: allocatedPoints,
        nextTierCost: function(element) {
            var key = normalizeElement(element);
            if (!key || _state.points[key] >= MAX_ELEMENT_POINTS) {
                return null;
            }
            var nextTier = tierForPoints(_state.points[key]) + 1;
            return TIER_COSTS[nextTier] - _state.points[key];
        },
        nextPointCost: function(element) {
            var key = normalizeElement(element);
            return key && _state.points[key] < MAX_ELEMENT_POINTS ?
                1 : null;
        },
        canAllocate: function(element) {
            var key = normalizeElement(element);
            if (!key || inBattle() ||
                    _state.points[key] >= MAX_ELEMENT_POINTS) {
                return false;
            }
            return this.pointsAvailable() >= 1;
        },
        allocate: function(element) {
            var key = normalizeElement(element);
            if (!this.canAllocate(key)) return false;
            _state.points[key]++;
            _state.sockets = normalizeSockets(_state.sockets,
                { water: key === 'water' ? _state.points.water - 1 :
                    _state.points.water,
                  earth: key === 'earth' ? _state.points.earth - 1 :
                    _state.points.earth,
                  fire: key === 'fire' ? _state.points.fire - 1 :
                    _state.points.fire });
            for (var i = 0; i < MAX_ELEMENT_POINTS; i++) {
                if (!_state.sockets[key][i]) {
                    _state.sockets[key][i] = true;
                    break;
                }
            }
            _state.lastAllocatedElement = key;
            return true;
        },
        canDeallocate: function(element) {
            var key = normalizeElement(element);
            if (!key || inBattle()) return false;
            // The final point may also be removed; zero
            // allocation means no elemental skills.
            return _state.points[key] > 0;
        },
        deallocate: function(element) {
            var key = normalizeElement(element);
            if (!this.canDeallocate(key)) return false;
            for (var i = MAX_ELEMENT_POINTS - 1; i >= 0; i--) {
                if (_state.sockets[key][i]) {
                    _state.sockets[key][i] = false;
                    break;
                }
            }
            _state.points[key]--;
            if (_state.points[key] <= 0) {
                _state.charges[key] = 0;
                _state.cooldowns[key] = 0;
                _state.cooldownFresh[key] = false;
            }
            return true;
        },
        resetAllocation: function() {
            if (inBattle()) return false;
            _state.points = { water: 0, earth: 0, fire: 0 };
            _state.sockets = socketsForPoints(_state.points);
            this.resetBattleState();
            return true;
        },
        applyPointAllocation: function(points, lastAllocatedElement, sockets) {
            if (inBattle() || !points || typeof points !== 'object') {
                return false;
            }
            var next = {
                water: clampInt(points.water, 0, MAX_ELEMENT_POINTS, 0),
                earth: clampInt(points.earth, 0, MAX_ELEMENT_POINTS, 0),
                fire: clampInt(points.fire, 0, MAX_ELEMENT_POINTS, 0)
            };
            if (spentForPoints(next) > _state.pointsEarned) {
                return false;
            }
            for (var i = 0; i < ELEMENTS.length; i++) {
                var element = ELEMENTS[i];
                if (next[element] <= 0) {
                    _state.charges[element] = 0;
                    _state.cooldowns[element] = 0;
                    _state.cooldownFresh[element] = false;
                }
            }
            _state.points = next;
            _state.sockets = normalizeSockets(sockets, next);
            _state.lastAllocatedElement =
                normalizeElement(lastAllocatedElement) ||
                _state.lastAllocatedElement || 'water';
            return true;
        },
        applyAllocation: function(tiers, lastAllocatedElement) {
            if (!tiers || typeof tiers !== 'object') return false;
            return this.applyPointAllocation({
                water: TIER_COSTS[clampInt(tiers.water, 0, 3, 0)],
                earth: TIER_COSTS[clampInt(tiers.earth, 0, 3, 0)],
                fire: TIER_COSTS[clampInt(tiers.fire, 0, 3, 0)]
            }, lastAllocatedElement);
        },
        sockets: function() {
            return cloneSockets(_state.sockets, _state.points);
        },
        lastAllocatedElement: function() {
            return _state.lastAllocatedElement || 'water';
        },

        dominantElement: dominantElement,
        spriteVariant: dominantElement,
        spriteName: function() {
            dominantElement();
            return _dominantCache.spriteName;
        },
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
                var element = ELEMENTS[i];
                if (_state.charges[element] !== 0) {
                    _state.charges[element] = 0;
                }
                if (_state.cooldowns[element] !== 0) {
                    _state.cooldowns[element] = 0;
                }
                if (_state.cooldownFresh[element]) {
                    _state.cooldownFresh[element] = false;
                }
            }
            if (_state.lastAction !== null) {
                _state.lastAction = null;
            }
            return true;
        },
        // Battle start: charges reset. Per-ability initial
        // cooldowns live in PixieAI.startBattleState(); the
        // initialCooldowns argument is legacy element state.
        startBattleState: function(initialCooldowns) {
            this.resetBattleState();
            initialCooldowns = initialCooldowns || {};
            for (var i = 0; i < ELEMENTS.length; i++) {
                var element = ELEMENTS[i];
                if (_state.points[element] <= 0) continue;
                _state.cooldowns[element] = clampInt(
                    initialCooldowns[element], 0, 99, 0);
                _state.cooldownFresh[element] =
                    _state.cooldowns[element] > 0;
            }
            return true;
        },
        beginTurn: function(options) {
            for (var i = 0; i < ELEMENTS.length; i++) {
                var element = ELEMENTS[i];
                if (_state.cooldownFresh[element]) {
                    // Cooldown starts counting on the next pixie
                    // turn: that turn is unavailable, no tick yet.
                    _state.cooldownFresh[element] = false;
                } else if (_state.cooldowns[element] > 0) {
                    _state.cooldowns[element]--;
                }
            }
            return this.chooseAction(options);
        },
        priorityQueue: priorityQueue,
        chooseAction: function(options) {
            if (!_state.unlocked) return null;
            var queue = priorityQueue(options);
            if (!queue.length) return actionDescriptor(null);
            // Anti-repeat: previous element yields whenever any
            // other valid action is available. Single-element,
            // cooldown-only, and invalid-only alternatives still
            // permit the repeat because queue then contains only it.
            if (queue.length > 1 &&
                    normalizeElement(_state.lastAction)) {
                for (var i = 0; i < queue.length; i++) {
                    if (queue[i].element !== _state.lastAction) {
                        return queue[i];
                    }
                }
            }
            return queue[0];
        },
        commitAction: function(element, cooldownTurns, options) {
            var key = normalizeElement(element);
            if (!_state.unlocked || !key || _state.points[key] <= 0) {
                return null;
            }
            var descriptor = actionDescriptor(key);
            if (_state.charges[key] !== 0) {
                _state.charges[key] = 0;
            }
            var cooldown = clampInt(cooldownTurns, 0, 99, 0);
            if (_state.cooldowns[key] !== cooldown) {
                _state.cooldowns[key] = cooldown;
            }
            var fresh = cooldown > 0;
            if (_state.cooldownFresh[key] !== fresh) {
                _state.cooldownFresh[key] = fresh;
            }
            grantChargeToOthers(key, options);
            if (_state.lastAction !== key) {
                _state.lastAction = key;
            }
            return descriptor;
        },
        commitFallback: function(options) {
            if (!_state.unlocked) return null;
            grantChargeToOthers(null, options);
            if (_state.lastAction !== 'fallback') {
                _state.lastAction = 'fallback';
            }
            return actionDescriptor(null);
        },
        nextAction: function(options) {
            var choice = this.chooseAction(options);
            if (!choice) return null;
            if (!choice.element) {
                return this.commitFallback(options);
            }
            // Standalone priority path: queue members are the
            // valid candidates supplied by the caller through
            // invalidElements, so queue losers are exactly the
            // elements passed over by priority.
            var commitOptions = {};
            var key;
            options = options || {};
            for (key in options) {
                if (Object.prototype.hasOwnProperty.call(
                        options, key)) {
                    commitOptions[key] = options[key];
                }
            }
            if (!Object.prototype.hasOwnProperty.call(
                    commitOptions, 'chargeElements')) {
                var queue = priorityQueue(options);
                commitOptions.chargeElements = [];
                for (var i = 0; i < queue.length; i++) {
                    if (queue[i].element !== choice.element) {
                        commitOptions.chargeElements.push(
                            queue[i].element);
                    }
                }
            }
            return this.commitAction(choice.element, 0,
                commitOptions);
        },

        setTutorialFlag: function(key, value) {
            if (key == null || String(key) === '') return false;
            var flagKey = String(key);
            var flagValue = !!value;
            if (_state.tutorialFlags[flagKey] !== flagValue) {
                _state.tutorialFlags[flagKey] = flagValue;
            }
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
