/*:
 * @plugindesc v1.0.1 PixieAI: elemental ability decisioning, tier fallback, restrictions, per-ability cooldowns.
 * @author
 *
 * @param Fallback Skill ID
 * @type number
 * @min 1
 * @default 32
 *
 * @param Fire Tier 1 Skill ID
 * @type number
 * @min 1
 * @default 33
 *
 * @param Water Tier 1 Skill ID
 * @type number
 * @min 1
 * @default 34
 *
 * @param Earth Tier 1 Skill ID
 * @type number
 * @min 1
 * @default 35
 *
 * @param Fire Tier 2 Skill ID
 * @type number
 * @min 1
 * @default 36
 *
 * @param Water Tier 2 Skill ID
 * @type number
 * @min 1
 * @default 37
 *
 * @param Earth Tier 2 Skill ID
 * @type number
 * @min 1
 * @default 38
 *
 * @param Fire Tier 3 Skill ID
 * @type number
 * @min 1
 * @default 39
 *
 * @param Water Tier 3 Skill ID
 * @type number
 * @min 1
 * @default 40
 *
 * @param Earth Tier 3 Skill ID
 * @type number
 * @min 1
 * @default 41
 *
 * @help
 * PixieAI.js
 * ==========
 * Load after PixieCore, before PixieBattle. PixieCore owns
 * allocation, element charge and element priority (tier weight
 * + charge x2 + 1 when the element's selected valid skill has
 * an authored cooldown, tie water > earth > fire, anti-repeat).
 * PixieAI owns which ability inside the chosen element is used.
 *
 * Ability table (database skill IDs, editable in parameters):
 *   fallback 32
 *   fire  tier 1/2/3 = 33 / 36 / 39
 *   water tier 1/2/3 = 34 / 37 / 40
 *   earth tier 1/2/3 = 35 / 38 / 41
 * The highest unlocked tier is always tried first. If it is
 * restricted, cooling down, unconfigured (missing/blank-name
 * database skill), not usable in battle, or has no valid
 * target, decisioning falls back to the previous tier. If no
 * allocated element has a valid ability, fallback skill 32 is
 * tried; if that is also restricted/cooling/targetless, Pixie
 * performs the no-effect Sparkle.
 *
 * Cooldown is per ability, never per element. Author it with
 * database MP cost (1 MP = 1 unavailable Pixie turn), or with
 * a $cooldown:N / $pixie_cooldown:N skill note tag, which
 * overrides MP cost. If MP cost is 0, TP cost is read as the
 * cooldown instead. Counting starts from the next Pixie turn
 * after use. Every unlocked ability with cooldown > 0
 * (fallback included) starts battle
 * on a 1-turn cooldown. A lower tier therefore remains usable
 * while its higher tier cools down, and vice versa. Charge is
 * per element (PixieCore): the selected ability consumes the
 * element charge, +100% effect per charge, status duration
 * +1 turn per charge. An element gains +1 charge only when it
 * had a valid off-cooldown ability available and was not used
 * because priority selected another element. Cooling-down,
 * restricted, targetless, unconfigured, and otherwise invalid
 * elements gain nothing. Fallback consumes no element charge
 * and grants no elemental charge.
 *
 * Restrictions are authored in the skill note. All listed
 * restrictions must pass. Presentation tags
 * $pixie_beneficial_dash, $pixie_fire_dash, and
 * $pixie_chain_heal, $pixie_revive, and
 * $pixie_prismatic_barrage are not restrictions. Other unknown
 * $pixie_ tags fail closed (ability skipped, previous tier
 * tried) so typos cannot make a restricted ability fire
 * unconditionally.
 *   $pixie_min_charge:N        element charge >= N
 *   $pixie_max_charge:N        element charge <= N
 *   $pixie_charge:N            element charge == N
 *   $pixie_ally_hp_below:P     any living ally HP% <= P
 *   $pixie_ally_hp_above:P     any living ally HP% >= P
 *   $pixie_enemy_hp_below:P    any living enemy HP% <= P
 *   $pixie_enemy_hp_above:P    any living enemy HP% >= P
 *   $pixie_enemies_at_least:N  living enemy count >= N
 *   $pixie_enemies_at_most:N   living enemy count <= N
 *   $pixie_allies_at_least:N   living ally count >= N
 *   $pixie_allies_at_most:N    living ally count <= N
 *   $pixie_boss                a living $boss enemy is present
 *   $pixie_no_boss             no living $boss enemy
 *   $pixie_ally_status:ID      any living ally has state ID
 *   $pixie_no_ally_status:ID   no living ally has state ID
 *   $pixie_enemy_status:ID     any living enemy has state ID
 *   $pixie_no_enemy_status:ID  no living enemy has state ID
 *   $pixie_dead_ally           a dead ally exists
 *   $pixie_no_dead_ally        no dead ally exists
 * Intrinsic restrictions: none/self scopes never target Pixie
 * and are invalid; an HP-healing skill (damage type 3) is
 * invalid while every living ally is at full HP. MP recovery
 * (damage type 4) has no full-HP gate. Such an element was
 * not passed over by priority, so it gains no charge.
 *
 * Targeting: all-target and dead-ally scopes read the database
 * scope. Single-target fire strikes the lowest-HP troop member;
 * water/earth support the lowest-HP party member (dead-ally
 * scope: lowest-HP dead member). Default/fallback skill 32
 * targets the living party member with the lowest current MP;
 * ties are chosen uniformly at random. Pixie is never in any
 * target pool.
 *
 * Script API:
 *   PixieAI.SKILL_IDS / FALLBACK_SKILL_ID
 *   PixieAI.skillId(element, tier) / skill(element, tier)
 *   PixieAI.abilities(element) unlocked ability descriptors
 *   PixieAI.cooldown(skillId) / cooldownFor(element, tier)
 *   PixieAI.context() decision context snapshot
 *   PixieAI.restrictions(skill) parsed note restrictions
 *   PixieAI.evaluate(element, tier, context) validity + reason
 *   PixieAI.chooseAbility(element, context)
 *   PixieAI.chooseDecision() full turn decision (ticks cooldowns)
 *   PixieAI.commitDecision(decision)
 *   PixieAI.startBattleState() / resetBattleState() / state()
 */

(function() {
    'use strict';

    if (typeof PixieCore === 'undefined') {
        throw new Error('PixieAI requires PixieCore (load PixieCore.js first)');
    }

    var params = (typeof PluginManager !== 'undefined' &&
        PluginManager.parameters) ? PluginManager.parameters('PixieAI') : {};
    function skillParam(name, fallback) {
        var v = Math.floor(Number(params[name]));
        return (isFinite(v) && v > 0) ? v : fallback;
    }

    var FALLBACK_SKILL_ID = skillParam('Fallback Skill ID', 32);
    var SKILL_IDS = {
        fire: [skillParam('Fire Tier 1 Skill ID', 33),
            skillParam('Fire Tier 2 Skill ID', 36),
            skillParam('Fire Tier 3 Skill ID', 39)],
        water: [skillParam('Water Tier 1 Skill ID', 34),
            skillParam('Water Tier 2 Skill ID', 37),
            skillParam('Water Tier 3 Skill ID', 40)],
        earth: [skillParam('Earth Tier 1 Skill ID', 35),
            skillParam('Earth Tier 2 Skill ID', 38),
            skillParam('Earth Tier 3 Skill ID', 41)]
    };
    var ELEMENTS = ['water', 'earth', 'fire'];

    // Per-ability cooldown state, battle-scoped. Keyed by skill
    // ID so tiers of one element cool down independently.
    var _cooldowns = {};
    var _cooldownFresh = {};

    function normalizeElement(element) {
        if (element === 'water' || element === 'earth' ||
                element === 'fire') {
            return element;
        }
        var key = String(element || '').toLowerCase();
        return (key === 'water' || key === 'earth' ||
            key === 'fire') ? key : null;
    }

    // Bounded parsed-note cache (audit item 31): cooldown tag,
    // restrictions, and boss flag were regex-parsed on every
    // ability evaluation / context build. Keyed by database
    // object identity and validated against the exact current
    // note value, so object replacement and in-place note
    // mutation both invalidate. MP/TP cost fallback stays live.
    var NOTE_CACHE_MAX = 64;
    var _noteCache = [];
    var _noteCacheStats = { hits: 0, misses: 0, evictions: 0 };
    function noteEntry(obj) {
        if (!obj || (typeof obj !== 'object' &&
                typeof obj !== 'function')) {
            return null;
        }
        var note = obj.note;
        for (var i = 0; i < _noteCache.length; i++) {
            var entry = _noteCache[i];
            if (entry.obj !== obj) continue;
            if (entry.note !== note) {
                entry.note = note;
                entry.cooldownReady = false;
                entry.cooldownTag = null;
                entry.restrictions = null;
                entry.bossReady = false;
                entry.boss = false;
                _noteCacheStats.misses++;
            } else {
                _noteCacheStats.hits++;
            }
            if (i > 0) {
                _noteCache.splice(i, 1);
                _noteCache.unshift(entry);
            }
            return entry;
        }
        _noteCacheStats.misses++;
        var created = {
            obj: obj, note: note,
            cooldownReady: false, cooldownTag: null,
            restrictions: null,
            bossReady: false, boss: false
        };
        _noteCache.unshift(created);
        if (_noteCache.length > NOTE_CACHE_MAX) {
            _noteCacheStats.evictions +=
                _noteCache.length - NOTE_CACHE_MAX;
            _noteCache.length = NOTE_CACHE_MAX;
        }
        return created;
    }
    function noteCacheStats() {
        return {
            hits: _noteCacheStats.hits,
            misses: _noteCacheStats.misses,
            evictions: _noteCacheStats.evictions,
            entries: _noteCache.length,
            capacity: NOTE_CACHE_MAX
        };
    }
    function invalidateNoteCache(obj) {
        if (!obj) {
            _noteCache.length = 0;
            return;
        }
        for (var i = 0; i < _noteCache.length; i++) {
            if (_noteCache[i].obj === obj) {
                _noteCache.splice(i, 1);
                return;
            }
        }
    }
    function clampTier(tier) {
        var t = Math.floor(Number(tier) || 0);
        return Math.max(0, Math.min(3, t));
    }
    function skillIdFor(element, tier) {
        var key = normalizeElement(element);
        var t = clampTier(tier);
        if (!key || t <= 0) return 0;
        return SKILL_IDS[key][t - 1] || 0;
    }
    function skillById(id) {
        return (typeof $dataSkills !== 'undefined' && $dataSkills &&
            $dataSkills[id]) ? $dataSkills[id] : null;
    }
    function skillFor(element, tier) {
        return skillById(skillIdFor(element, tier));
    }
    function cooldownTurnsOf(skill) {
        if (!skill) return 0;
        var entry = noteEntry(skill);
        if (entry && !entry.cooldownReady) {
            var tagged = String(skill.note || '').match(
                /\$(?:pixie_)?cooldown\s*:\s*(-?\d+(?:\.\d+)?)/i);
            entry.cooldownTag = tagged ? Math.max(0,
                Math.floor(Number(tagged[1]) || 0)) : null;
            entry.cooldownReady = true;
        }
        if (entry && entry.cooldownTag !== null) {
            return entry.cooldownTag;
        }
        var mpCost = Math.max(0,
            Math.floor(Number(skill.mpCost) || 0));
        if (mpCost > 0) return mpCost;
        return Math.max(0, Math.floor(Number(skill.tpCost) || 0));
    }
    function cooldownOf(skillId) {
        return Math.max(0, Math.floor(Number(_cooldowns[skillId]) || 0));
    }

    // Roster references: BattleEngine's cached party roster
    // avoids the stock battleMembers() map/slice/filter per
    // query. Returned context arrays remain caller-owned
    // copies built in one scalar pass (audit item 21).
    function partyRosterRef() {
        if (typeof BattleEngine !== 'undefined' &&
                BattleEngine &&
                BattleEngine.battleMembersRef) {
            return BattleEngine.battleMembersRef();
        }
        if (typeof $gameParty === 'undefined' || !$gameParty ||
                !$gameParty.battleMembers) return [];
        return $gameParty.battleMembers();
    }
    function troopRosterRef() {
        if (typeof BattleEngine !== 'undefined' &&
                BattleEngine &&
                BattleEngine.troopMembersRef) {
            return BattleEngine.troopMembersRef();
        }
        if (typeof $gameTroop === 'undefined' || !$gameTroop ||
                !$gameTroop.members) return [];
        return $gameTroop.members();
    }
    function partyMembers() {
        var roster = partyRosterRef();
        var result = [];
        for (var i = 0; i < roster.length; i++) {
            var m = roster[i];
            if (m && !m._isPixie) result.push(m);
        }
        return result;
    }
    function isBoss(enemy) {
        var data = (enemy && enemy.enemy) ?
            enemy.enemy() : null;
        if (!data) return false;
        var entry = noteEntry(data);
        if (!entry) return /\$boss\b/i.test(data.note || '');
        if (!entry.bossReady) {
            entry.boss = /\$boss\b/i.test(data.note || '');
            entry.bossReady = true;
        }
        return entry.boss;
    }
    function hpPercent(battler) {
        if (!battler || !(battler.mhp > 0)) return 100;
        return battler.hp * 100 / battler.mhp;
    }
    function hasStatus(list, stateId) {
        for (var i = 0; i < list.length; i++) {
            if (list[i].isStateAffected &&
                    list[i].isStateAffected(stateId)) return true;
        }
        return false;
    }
    function anyHp(list, value, below) {
        for (var i = 0; i < list.length; i++) {
            var pct = hpPercent(list[i]);
            if (below ? pct <= value : pct >= value) return true;
        }
        return false;
    }

    function buildContext() {
        var allies = [];
        var livingAllies = [];
        var deadAllies = [];
        var roster = partyRosterRef();
        var i, m;
        for (i = 0; i < roster.length; i++) {
            m = roster[i];
            if (!m || m._isPixie) continue;
            allies.push(m);
            if (m.isAlive && m.isAlive() &&
                    (!m.hasFled || !m.hasFled())) {
                livingAllies.push(m);
            }
            if (m.isDead && m.isDead()) deadAllies.push(m);
        }
        var enemies = [];
        var bossPresent = false;
        var troop = troopRosterRef();
        for (i = 0; i < troop.length; i++) {
            m = troop[i];
            if (m && m.isAlive && m.isAlive() &&
                    (!m.hasFled || !m.hasFled())) {
                enemies.push(m);
                if (!bossPresent && isBoss(m)) {
                    bossPresent = true;
                }
            }
        }
        return {
            allies: allies,
            livingAllies: livingAllies,
            deadAllies: deadAllies,
            enemies: enemies,
            bossPresent: bossPresent,
            charges: {
                water: PixieCore.charge('water'),
                earth: PixieCore.charge('earth'),
                fire: PixieCore.charge('fire')
            },
            tiers: {
                water: PixieCore.tier('water'),
                earth: PixieCore.tier('earth'),
                fire: PixieCore.tier('fire')
            }
        };
    }

    var RESTRICTION_TAGS = {
        pixie_min_charge: 'minCharge',
        pixie_max_charge: 'maxCharge',
        pixie_charge: 'charge',
        pixie_ally_hp_below: 'allyHpBelow',
        pixie_ally_hp_above: 'allyHpAbove',
        pixie_enemy_hp_below: 'enemyHpBelow',
        pixie_enemy_hp_above: 'enemyHpAbove',
        pixie_enemies_at_least: 'enemiesAtLeast',
        pixie_enemies_at_most: 'enemiesAtMost',
        pixie_allies_at_least: 'alliesAtLeast',
        pixie_allies_at_most: 'alliesAtMost',
        pixie_ally_status: 'allyStatus',
        pixie_no_ally_status: 'noAllyStatus',
        pixie_enemy_status: 'enemyStatus',
        pixie_no_enemy_status: 'noEnemyStatus'
    };
    var FLAG_TAGS = {
        pixie_boss: 'boss',
        pixie_no_boss: 'noBoss',
        pixie_dead_ally: 'deadAlly',
        pixie_no_dead_ally: 'noDeadAlly'
    };
    // Presentation hookups share the $pixie_ namespace but do
    // not restrict ability validity. Keep this allowlist exact:
    // unrecognized $pixie_ tags still fail closed below.
    var PRESENTATION_TAGS = {
        pixie_beneficial_dash: true,
        pixie_fire_dash: true,
        pixie_chain_heal: true,
        pixie_revive: true,
        pixie_prismatic_barrage: true
    };

    // Returns the shared frozen cached array; callers must
    // not mutate it.
    function parseRestrictions(skill) {
        var entry = noteEntry(skill);
        if (entry && entry.restrictions) {
            return entry.restrictions;
        }
        var note = (skill && skill.note) || '';
        var restrictions = [];
        var re = /\$(pixie_[a-z_]+)(?::(-?\d+(?:\.\d+)?))?/gi;
        var match;
        while ((match = re.exec(note)) !== null) {
            var tag = match[1].toLowerCase();
            if (tag === 'pixie_cooldown' ||
                    PRESENTATION_TAGS[tag]) {
                continue; // authoring/presentation, not a restriction
            } else if (FLAG_TAGS[tag]) {
                restrictions.push(Object.freeze(
                    { key: FLAG_TAGS[tag], value: true }));
            } else if (RESTRICTION_TAGS[tag]) {
                restrictions.push(Object.freeze({
                    key: RESTRICTION_TAGS[tag],
                    value: Number(match[2])
                }));
            } else {
                restrictions.push(Object.freeze(
                    { key: 'unknown', value: tag }));
            }
        }
        Object.freeze(restrictions);
        if (entry) entry.restrictions = restrictions;
        return restrictions;
    }

    function restrictionPasses(restriction, element, context) {
        var charge = element ? context.charges[element] : 0;
        var value = restriction.value;
        switch (restriction.key) {
        case 'minCharge': return charge >= value;
        case 'maxCharge': return charge <= value;
        case 'charge': return charge === value;
        case 'allyHpBelow':
            return anyHp(context.livingAllies, value, true);
        case 'allyHpAbove':
            return anyHp(context.livingAllies, value, false);
        case 'enemyHpBelow':
            return anyHp(context.enemies, value, true);
        case 'enemyHpAbove':
            return anyHp(context.enemies, value, false);
        case 'enemiesAtLeast': return context.enemies.length >= value;
        case 'enemiesAtMost': return context.enemies.length <= value;
        case 'alliesAtLeast':
            return context.livingAllies.length >= value;
        case 'alliesAtMost':
            return context.livingAllies.length <= value;
        case 'boss': return context.bossPresent;
        case 'noBoss': return !context.bossPresent;
        case 'allyStatus':
            return hasStatus(context.livingAllies, value);
        case 'noAllyStatus':
            return !hasStatus(context.livingAllies, value);
        case 'enemyStatus':
            return hasStatus(context.enemies, value);
        case 'noEnemyStatus':
            return !hasStatus(context.enemies, value);
        case 'deadAlly': return context.deadAllies.length > 0;
        case 'noDeadAlly': return context.deadAllies.length === 0;
        default: return false; // unknown $pixie_ tag: fail closed
        }
    }

    function lowestHp(list) {
        var best = null;
        for (var i = 0; i < list.length; i++) {
            var b = list[i];
            if (!b || b._isPixie) continue;
            if (!best || b.hp < best.hp ||
                    (b.hp === best.hp &&
                     (b.mhp || 0) < (best.mhp || 0))) {
                best = b;
            }
        }
        return best;
    }

    function lowestMp(list) {
        // Two scalar passes: no tied-array allocation or
        // reallocation per new low. Exactly one Math.random()
        // call, uniform among ties, as before.
        var lowest = null;
        var tieCount = 0;
        var i, b, mp;
        for (i = 0; i < list.length; i++) {
            b = list[i];
            if (!b || b._isPixie) continue;
            mp = Number(b.mp);
            if (!isFinite(mp)) mp = 0;
            if (lowest === null || mp < lowest) {
                lowest = mp;
                tieCount = 1;
            } else if (mp === lowest) {
                tieCount++;
            }
        }
        if (!tieCount) return null;
        var pickIndex = Math.floor(Math.random() * tieCount);
        for (i = 0; i < list.length; i++) {
            b = list[i];
            if (!b || b._isPixie) continue;
            mp = Number(b.mp);
            if (!isFinite(mp)) mp = 0;
            if (mp === lowest) {
                if (pickIndex === 0) return b;
                pickIndex--;
            }
        }
        return null;
    }

    // Target pool for one ability. Element decides the single-
    // target side (fire troop, water/earth party). Default /
    // fallback skill 32 always supports the lowest-current-MP
    // living party member, random among ties. Elemental
    // all-target and dead-ally scopes read the database scope.
    function targetsFor(element, skill, context) {
        var scope = skill ? skill.scope : 1;
        if (scope === 0 || scope === 11) return []; // never self
        if (!element) {
            var fallbackPick = lowestMp(context.livingAllies);
            return fallbackPick ? [fallbackPick] : [];
        }
        if (scope === 2) return context.enemies.slice();
        if (scope === 8) return context.livingAllies.slice();
        if (scope === 10) return context.deadAllies.slice();
        if (scope === 9) {
            var revivePick = lowestHp(context.deadAllies);
            return revivePick ? [revivePick] : [];
        }
        var pick = lowestHp(element === 'fire' ? context.enemies :
            context.livingAllies);
        return pick ? [pick] : [];
    }

    function allAlliesFullHp(context) {
        if (!context.livingAllies.length) return false;
        for (var i = 0; i < context.livingAllies.length; i++) {
            if (context.livingAllies[i].hp <
                    context.livingAllies[i].mhp) return false;
        }
        return true;
    }
    function isHpHealingSkill(skill) {
        var type = skill && skill.damage ? skill.damage.type : 0;
        return type === 3;
    }

    // Validity of one ability. Returns { valid, reason, ... } so
    // decisioning and diagnostics share one rule set.
    function evaluateAbility(element, tier, skillId, context) {
        var skill = skillById(skillId);
        var result = {
            element: element,
            tier: tier,
            skillId: skillId,
            skill: skill,
            targets: [],
            cooldown: cooldownOf(skillId),
            cooldownTurns: cooldownTurnsOf(skill),
            valid: false,
            reason: null
        };
        if (!skill || !String(skill.name || '').trim()) {
            result.reason = 'unconfigured';
            return result;
        }
        if (skill.occasion === 2 || skill.occasion === 3) {
            result.reason = 'occasion';
            return result;
        }
        if (result.cooldown > 0) {
            result.reason = 'cooldown';
            return result;
        }
        var restrictions = parseRestrictions(skill);
        for (var i = 0; i < restrictions.length; i++) {
            if (!restrictionPasses(restrictions[i], element, context)) {
                result.reason = 'restriction:' + restrictions[i].key;
                return result;
            }
        }
        if (isHpHealingSkill(skill) &&
                skill.scope !== 9 && skill.scope !== 10 &&
                allAlliesFullHp(context)) {
            result.reason = 'full-hp';
            return result;
        }
        result.targets = targetsFor(element, skill, context);
        if (!result.targets.length) {
            result.reason = 'no-target';
            return result;
        }
        result.valid = true;
        return result;
    }

    // Highest unlocked tier first, previous tier on any failure.
    function chooseAbility(element, context) {
        var key = normalizeElement(element);
        if (!key) return null;
        context = context || buildContext();
        var unlockedTier = context.tiers[key];
        for (var tier = unlockedTier; tier >= 1; tier--) {
            var evaluated = evaluateAbility(key, tier,
                skillIdFor(key, tier), context);
            if (evaluated.valid) return evaluated;
        }
        return null;
    }

    function tickCooldowns() {
        for (var id in _cooldowns) {
            if (!Object.prototype.hasOwnProperty.call(_cooldowns, id)) {
                continue;
            }
            if (_cooldownFresh[id]) {
                // Cooldown starts counting on the next Pixie turn:
                // that turn is unavailable, no tick yet.
                _cooldownFresh[id] = false;
            } else if (_cooldowns[id] > 0) {
                _cooldowns[id]--;
            }
        }
    }

    // Full Pixie turn decision. Ticks per-ability cooldowns and
    // PixieCore legacy state exactly once; call once per turn.
    function chooseDecision() {
        if (!PixieCore.isUnlocked()) {
            return {
                element: null, tier: 0,
                skillId: FALLBACK_SKILL_ID, skill: null,
                targets: [], charge: 0, multiplier: 1,
                cooldownTurns: 0, fallback: true,
                fallbackValid: false, fallbackReason: 'locked',
                chargeElements: [],
                noChargeElements: []
            };
        }
        tickCooldowns();
        PixieCore.beginTurn();
        var context = buildContext();

        // Snapshot every allocated element before priority runs.
        // A non-null ability is valid and off cooldown (highest
        // usable tier, restrictions and target included). Only
        // valid elements that priority then passes over may gain
        // charge; evaluating lazily inside the priority loop
        // would miss valid lower-priority elements entirely.
        var abilities = {};
        var validElements = [];
        var allocatedElements = [];
        var scoreBonuses = {};
        for (var i = 0; i < ELEMENTS.length; i++) {
            var element = ELEMENTS[i];
            if (context.tiers[element] <= 0) continue;
            allocatedElements.push(element);
            abilities[element] = chooseAbility(element, context);
            if (abilities[element]) {
                validElements.push(element);
                scoreBonuses[element] =
                    abilities[element].cooldownTurns > 0 ? 1 : 0;
            }
        }

        var invalidElements = [];
        while (true) {
            var descriptor = PixieCore.chooseAction({
                invalidElements: invalidElements,
                scoreBonuses: scoreBonuses
            });
            if (!descriptor || !descriptor.element) break;
            var ability = abilities[descriptor.element];
            if (ability) {
                var chargeElements = [];
                var noChargeElements = [];
                for (var j = 0; j < allocatedElements.length; j++) {
                    var other = allocatedElements[j];
                    if (other === descriptor.element) continue;
                    if (validElements.indexOf(other) >= 0) {
                        chargeElements.push(other);
                    } else {
                        noChargeElements.push(other);
                    }
                }
                return {
                    element: descriptor.element,
                    tier: ability.tier,
                    skillId: ability.skillId,
                    skill: ability.skill,
                    targets: ability.targets,
                    charge: descriptor.charge,
                    multiplier: descriptor.multiplier,
                    score: descriptor.score,
                    scoreBonus: descriptor.scoreBonus,
                    cooldownTurns: ability.cooldownTurns,
                    fallback: false,
                    chargeElements: chargeElements,
                    noChargeElements: noChargeElements
                };
            }
            invalidElements.push(descriptor.element);
        }
        var fallback = evaluateAbility(null, 0,
            FALLBACK_SKILL_ID, context);
        return {
            element: null,
            tier: 0,
            skillId: FALLBACK_SKILL_ID,
            skill: fallback.skill,
            targets: fallback.valid ? fallback.targets : [],
            charge: 0,
            multiplier: 1,
            cooldownTurns: fallback.valid ? fallback.cooldownTurns : 0,
            fallback: true,
            fallbackValid: fallback.valid,
            fallbackReason: fallback.reason,
            // No elemental ability was valid, so none was passed
            // over by priority and none gains charge.
            chargeElements: [],
            noChargeElements: allocatedElements
        };
    }

    // Commit at action begin: selected ability starts its own
    // cooldown; element charge consumption / priority-loser gain
    // stays in PixieCore. Fallback grants no charge, consumes
    // none. Decisions without a chargeElements snapshot grant
    // nothing rather than assuming off-cooldown losers.
    function commitDecision(decision) {
        if (!decision) return null;
        var options = {
            chargeElements: decision.chargeElements || [],
            noChargeElements: decision.noChargeElements || []
        };
        if (decision.cooldownTurns > 0 && decision.skillId > 0 &&
                (decision.element || decision.fallbackValid)) {
            if (_cooldowns[decision.skillId] !==
                    decision.cooldownTurns) {
                _cooldowns[decision.skillId] =
                    decision.cooldownTurns;
            }
            if (!_cooldownFresh[decision.skillId]) {
                _cooldownFresh[decision.skillId] = true;
            }
        }
        if (decision.element) {
            return PixieCore.commitAction(decision.element, 0, options);
        }
        return PixieCore.commitFallback(options);
    }

    function resetBattleState() {
        _cooldowns = {};
        _cooldownFresh = {};
        return true;
    }

    // Battle start: every unlocked ability with a cooldown
    // (database MP cost > 0) begins on a 1-turn cooldown.
    function startBattleState() {
        resetBattleState();
        PixieCore.startBattleState({});
        var context = buildContext();
        for (var i = 0; i < ELEMENTS.length; i++) {
            var element = ELEMENTS[i];
            for (var tier = 1; tier <= context.tiers[element]; tier++) {
                var id = skillIdFor(element, tier);
                if (cooldownTurnsOf(skillById(id)) > 0) {
                    _cooldowns[id] = 1;
                    _cooldownFresh[id] = true;
                }
            }
        }
        if (cooldownTurnsOf(skillById(FALLBACK_SKILL_ID)) > 0) {
            _cooldowns[FALLBACK_SKILL_ID] = 1;
            _cooldownFresh[FALLBACK_SKILL_ID] = true;
        }
        return true;
    }

    window.PixieAI = {
        SKILL_IDS: SKILL_IDS,
        FALLBACK_SKILL_ID: FALLBACK_SKILL_ID,
        skillId: skillIdFor,
        skill: skillFor,
        fallbackSkill: function() {
            return skillById(FALLBACK_SKILL_ID);
        },
        abilities: function(element) {
            var key = normalizeElement(element);
            if (!key) return [];
            var context = buildContext();
            var list = [];
            for (var tier = 1; tier <= context.tiers[key]; tier++) {
                list.push(evaluateAbility(key, tier,
                    skillIdFor(key, tier), context));
            }
            return list;
        },
        cooldown: cooldownOf,
        cooldownTurns: function(skillId) {
            return cooldownTurnsOf(skillById(skillId));
        },
        cooldownFor: function(element, tier) {
            return cooldownOf(skillIdFor(element, tier));
        },
        context: buildContext,
        restrictions: parseRestrictions,
        noteCacheStats: noteCacheStats,
        invalidateNoteCache: invalidateNoteCache,
        evaluate: function(element, tier, context) {
            var key = normalizeElement(element);
            return evaluateAbility(key, clampTier(tier),
                skillIdFor(key, tier), context || buildContext());
        },
        chooseAbility: chooseAbility,
        chooseDecision: chooseDecision,
        commitDecision: commitDecision,
        startBattleState: startBattleState,
        resetBattleState: resetBattleState,
        state: function() {
            var cooldowns = {};
            for (var id in _cooldowns) {
                if (Object.prototype.hasOwnProperty.call(
                        _cooldowns, id)) {
                    cooldowns[id] = _cooldowns[id];
                }
            }
            var configuredCooldowns = {};
            configuredCooldowns[FALLBACK_SKILL_ID] =
                cooldownTurnsOf(skillById(FALLBACK_SKILL_ID));
            for (var e = 0; e < ELEMENTS.length; e++) {
                var ids = SKILL_IDS[ELEMENTS[e]];
                for (var i = 0; i < ids.length; i++) {
                    configuredCooldowns[ids[i]] =
                        cooldownTurnsOf(skillById(ids[i]));
                }
            }
            return {
                skillIds: SKILL_IDS,
                fallbackSkillId: FALLBACK_SKILL_ID,
                configuredCooldowns: configuredCooldowns,
                cooldowns: cooldowns
            };
        }
    };
})();
