/*:
 * @plugindesc v1.0 Enemy AI rule parser, preset loader (/enemyai/), condition registry & target selector.
 * @author
 *
 * @param Preset Folder
 * @desc Relative path inside project root for AI preset JSON files.
 * @default enemyai
 *
 * @help
 * BattleEnemyRule.js
 * ===================================
 * Loads JSON presets from /<Preset Folder>/<profile_name>.json at boot,
 * reads <ai_profile: profile_name> from enemy database notes, parses
 * priority-ordered IF / USE / ON rules, evaluates conditions, checks
 * action usability, and resolves targets.
 *
 * Load order:
 *   BattleEngine.js -> BattleEnemyRule.js -> BattleEnemyAI.js
 *
 * Enemy Note Tag:
 *   <ai_profile: berserker_pack>
 *
 * Rule Syntax (IF, USE, ON uppercase; condition & target lowercase):
 *   IF <condition> USE <action> ON <target>
 *   (ON <target> is optional when self/untargeted or matched via condition)
 *
 * Conditions:
 *   turn <op> N            (<, >, <=, >=, = ; 1-based turn count for this enemy)
 *   self hp <op> P         (<, >, <=, >=, = ; HP percentage 1-100)
 *   self status = X        (State ID X on acting enemy)
 *   N foe present / N ally present: N=1,2 exact alive count;
 *   N>=3 means at least N (template AoE/pack rules keep firing
 *   with 4+ members instead of silently stopping, m3).
 *   foe:status = X         (any alive $gameParty with state X -> matchedTargets)
 *   ally:status = X        (any alive $gameTroop with state X -> matchedTargets)
 *   ally dead present      (any dead, non-fled $gameTroop ally -> matchedTargets;
 *                           resurrection gate, e.g. skill 6 Ress, scope 9)
 *   foe: undead            (any alive $gameParty undead -> matchedTargets)
 *   always                 (always true)
 *
 * Resurrection example (place above lower-priority rules):
 *   IF ally dead present USE skill 6 ON dead ally
 *
 * Target Selectors (ON <target>, default pool = alive $gameParty unless noted):
 *   highest hp / lowest hp
 *   highest max hp / lowest max hp
 *   highest mp / lowest mp
 *   highest max mp / lowest max mp
 *   highest magick power / lowest magick power
 *   highest agility / lowest agility
 *   highest defense / lowest defense
 *   foe: undead
 *   dead ally              (random dead, non-fled ally; requires a dead-ally
 *                           scope 9/10 skill, otherwise resolves to no target)
 *   self
 *   random
 *   formation              (party formation slots: #1 40%, #2 35%, #3 25%;
 *                           weights renormalize over alive available slots)
 *   target                 (from context.matchedTargets; random tie-break)
 *
 * Public API (window.BattleEnemyRule):
 *   getProfileNameForEnemy(enemy)
 *   getProfileForEnemy(enemy)
 *   parseRuleLine(line)
 *   parseActionSpec(text)
 *   evaluateCondition(rule, context)
 *   isActionUsable(enemy, action, rule, context)
 *   resolveTargets(enemy, rule, action, context)
 *   registerCondition(nameOrPattern, fn)
 *   registerTargetSelector(name, fn)
 */
(function() {
    'use strict';

    var params = PluginManager.parameters('BattleEnemyRule');
    var PRESET_FOLDER = String(params['Preset Folder'] || 'enemyai').replace(/^\/+|\/+$/g, '');

    var _presetCache = Object.create(null);
    var _presetMissing = {};
    var _browserPresetNames = [];
    var _booted = false;

    // ================================================================
    // File / Preset Loading & Caching (/enemyai/<profile>.json)
    // ================================================================
    function isNwjs() {
        return typeof require === 'function' && typeof process === 'object' &&
            process.versions && !!process.versions['nw'];
    }

    function getProjectRootPath() {
        if (!isNwjs()) return './';
        try {
            var path = require('path');
            if (typeof window !== 'undefined' && window.location && window.location.pathname) {
                var p = decodeURIComponent(window.location.pathname);
                if (/^\/[A-Za-z]:/.test(p)) p = p.slice(1);
                var dir = path.dirname(p);
                if (dir && dir !== '.') return dir;
            }
            return process.cwd();
        } catch (e) {
            return './';
        }
    }

    function getPresetFilePath(profileName) {
        var clean = String(profileName || '').trim().replace(/\.json$/i, '');
        if (!clean || /[^A-Za-z0-9_\-\/]/.test(clean)) return '';
        if (isNwjs()) {
            try {
                var path = require('path');
                return path.join(getProjectRootPath(), PRESET_FOLDER, clean + '.json');
            } catch (e) {
                return './' + PRESET_FOLDER + '/' + clean + '.json';
            }
        }
        return './' + PRESET_FOLDER + '/' + clean + '.json';
    }

    function stripJsonComments(rawText) {
        if (!rawText) return '';
        var source = String(rawText).replace(/^\uFEFF/, '');
        var out = '';
        var inString = false;
        var escaped = false;
        var inBlock = false;
        var inLine = false;
        for (var i = 0; i < source.length; i++) {
            var ch = source.charAt(i);
            var next = source.charAt(i + 1);
            if (inLine) {
                if (ch === '\n' || ch === '\r') {
                    inLine = false;
                    out += ch;
                }
                continue;
            }
            if (inBlock) {
                if (ch === '*' && next === '/') {
                    inBlock = false;
                    i++;
                }
                continue;
            }
            if (inString) {
                out += ch;
                if (escaped) escaped = false;
                else if (ch === '\\') escaped = true;
                else if (ch === '"') inString = false;
                continue;
            }
            if (ch === '"') {
                inString = true;
                out += ch;
            } else if (ch === '/' && next === '*') {
                inBlock = true;
                i++;
            } else if (ch === '/' && next === '/') {
                inLine = true;
                i++;
            } else {
                out += ch;
            }
        }
        return out;
    }

    function readJsonFileSync(filePath) {
        if (!filePath) return null;
        if (isNwjs()) {
            try {
                var fs = require('fs');
                if (!fs.existsSync(filePath)) return null;
                var content = fs.readFileSync(filePath, 'utf8');
                return JSON.parse(stripJsonComments(content));
            } catch (err) {
                console.warn('[BattleEnemyRule] Failed reading preset "' + filePath + '":', err.message);
                return null;
            }
        } else {
            try {
                var xhr = new XMLHttpRequest();
                xhr.open('GET', filePath, false);
                xhr.overrideMimeType('application/json');
                xhr.send();
                if (xhr.status === 200 || xhr.status === 0) {
                    return JSON.parse(stripJsonComments(xhr.responseText));
                }
            } catch (err2) {
                console.warn('[BattleEnemyRule] Failed XHR preset "' + filePath + '":', err2.message);
            }
            return null;
        }
    }

    function listPresetFilesInFolder() {
        var names = [];
        if (!isNwjs()) return names;
        try {
            var fs = require('fs');
            var path = require('path');
            var folderPath = path.join(getProjectRootPath(), PRESET_FOLDER);
            if (!fs.existsSync(folderPath)) return names;
            var entries = fs.readdirSync(folderPath);
            for (var i = 0; i < entries.length; i++) {
                var file = entries[i];
                if (/\.json$/i.test(file)) {
                    names.push(file.replace(/\.json$/i, ''));
                }
            }
        } catch (e) {
            console.warn('[BattleEnemyRule] Could not scan preset folder "' + PRESET_FOLDER + '":', e.message);
        }
        return names;
    }

    function listBrowserPresetFiles() {
        var names = [];
        if (!window || !window.location) return names;
        var manifest = _browserPresetNames.length > 0
            ? _browserPresetNames
            : window.__CALICO_ENEMYAI_PRESETS__;
        if (Array.isArray(manifest)) {
            for (var i = 0; i < manifest.length; i++) {
                var name = String(manifest[i] || '').trim();
                if (name && /^[A-Za-z0-9_\-]+$/.test(name)) {
                    names.push(name.replace(/\.json$/i, ''));
                }
            }
        }
        return names;
    }

    function registerPresetNames(names) {
        if (!Array.isArray(names)) return;
        _browserPresetNames = [];
        for (var i = 0; i < names.length; i++) {
            var name = String(names[i] || '').trim();
            if (name && /^[A-Za-z0-9_\-]+$/.test(name)) {
                _browserPresetNames.push(name.replace(/\.json$/i, ''));
            }
        }
    }

    // ================================================================
    // Action & Rule Parser (IF, USE, ON uppercase; rules/targets lowercase)
    // ================================================================
    function parseActionSpec(rawActionText) {
        if (!rawActionText) return null;
        var text = String(rawActionText).trim();
        if (!text) return null;

        // Strip leading "USE " if present (e.g., fallback "USE attack ON random")
        text = text.replace(/^USE\s+/, '').trim();
        // Remove trailing " ON <target>" if someone passed a full clause
        text = text.replace(/\s+ON\s+[\s\S]*$/, '').trim();

        var lower = text.toLowerCase();
        if (lower === 'attack' || lower === 'basic_attack' || lower === 'default') {
            return { type: 'attack', mpCost: 0, tpCost: 0 };
        }
        if (lower === 'flee' || lower === 'escape') {
            return { type: 'flee', mpCost: 0, tpCost: 0 };
        }

        var skillMatch = lower.match(/^skill\s*(\d+)$/);
        if (skillMatch) {
            var sid = Number(skillMatch[1]);
            if (sid > 0) {
                return { type: 'skill', skillId: sid, mpCost: 0, tpCost: 0 };
            }
        }

        console.warn('[BattleEnemyRule] Unrecognized action token "' + text + '".');
        return null;
    }

    function parseRuleLine(rawLine) {
        if (!rawLine || typeof rawLine !== 'string') return null;
        var line = rawLine.trim();
        if (!line) return null;

        // Strict keyword casing: IF, USE, ON must be uppercase
        var m = line.match(/^IF\s+(.+?)\s+USE\s+(.+?)(?:\s+ON\s+(.+))?$/);
        if (!m) {
            console.warn('[BattleEnemyRule] Invalid rule syntax (IF/USE/ON must be UPPERCASE, condition/target lowercase): "' + line + '"');
            return null;
        }

        var conditionText = m[1].trim();
        var actionText    = m[2].trim();
        var targetText    = m[3] ? m[3].trim() : null;

        if (conditionText !== conditionText.toLowerCase()) {
            console.warn('[BattleEnemyRule] Condition must be lowercase: "' + conditionText + '"');
            return null;
        }
        if (targetText !== null && targetText !== targetText.toLowerCase()) {
            console.warn('[BattleEnemyRule] Target must be lowercase: "' + targetText + '"');
            return null;
        }

        var action = parseActionSpec(actionText);
        if (!action) return null;

        return {
            raw:           line,
            conditionText: conditionText,
            actionText:    actionText,
            action:        action,
            targetText:    targetText
        };
    }

    function parseFallbackSpec(rawFallback) {
        if (!rawFallback) {
            return {
                raw:           'USE attack ON random',
                conditionText: 'always',
                actionText:    'attack',
                action:        { type: 'attack', mpCost: 0, tpCost: 0 },
                targetText:    'random'
            };
        }

        if (typeof rawFallback === 'object' && rawFallback.action) {
            var fallbackAction = rawFallback.action;
            if (typeof fallbackAction === 'string') {
                fallbackAction = parseActionSpec(fallbackAction);
            }
            if (!fallbackAction ||
                    (fallbackAction.type !== 'attack' &&
                     fallbackAction.type !== 'flee' &&
                     fallbackAction.type !== 'skill')) {
                console.warn('[BattleEnemyRule] Invalid fallback action object.');
                fallbackAction = { type: 'attack', mpCost: 0, tpCost: 0 };
            }
            if (fallbackAction.type === 'skill' &&
                    (!fallbackAction.skillId ||
                     Number(fallbackAction.skillId) <= 0)) {
                console.warn('[BattleEnemyRule] Invalid fallback skill ID.');
                fallbackAction = { type: 'attack', mpCost: 0, tpCost: 0 };
            }
            return {
                raw:           rawFallback.raw || 'fallback',
                conditionText: 'always',
                actionText:    rawFallback.actionText || '',
                action:        fallbackAction,
                targetText:    rawFallback.targetText || 'random'
            };
        }

        var text = String(rawFallback).trim();
        if (/^IF\s+/i.test(text)) {
            var parsedRule = parseRuleLine(text);
            if (parsedRule) return parsedRule;
        }

        var targetText = null;
        var onMatch = text.match(/\s+ON\s+(.+)$/);
        if (onMatch) {
            targetText = onMatch[1].trim();
            if (targetText !== targetText.toLowerCase()) {
                console.warn('[BattleEnemyRule] Fallback target must be lowercase: "' + targetText + '"');
                targetText = targetText.toLowerCase();
            }
            text = text.replace(/\s+ON\s+.+$/, '').trim();
        }

        var action = parseActionSpec(text);
        if (!action) {
            console.warn('[BattleEnemyRule] Invalid fallback action "' +
                text + '".');
        }
        return {
            raw:           rawFallback,
            conditionText: 'always',
            actionText:    text,
            action:        action,
            targetText:    targetText || 'random'
        };
    }

    function normalizePresetData(profileName, rawData) {
        var rules = [];
        var rawRules = (rawData && Array.isArray(rawData.rules)) ? rawData.rules : [];
        for (var i = 0; i < rawRules.length; i++) {
            var r = parseRuleLine(rawRules[i]);
            if (r) rules.push(r);
            else console.warn(
                '[BattleEnemyRule] Preset "' + profileName +
                '" dropped invalid rule #' + (i + 1) + '.'
            );
        }
        return {
            name:     (rawData && rawData.name) ? String(rawData.name) : profileName,
            rules:    rules,
            fallback: parseFallbackSpec(rawData ? rawData.fallback : null)
        };
    }

    function loadPreset(profileName) {
        var key = String(profileName || '').trim().replace(/\.json$/i, '');
        // Reject path traversal in profile names (m3).
        if (!key || /[\\/]/.test(key) || key.indexOf('..') >= 0) return null;
        if (_presetCache[key]) return _presetCache[key];
        // Negative cache: warn once, not on every enemy turn (m3).
        if (_presetMissing[key]) return null;

        var filePath = getPresetFilePath(key);
        var json = readJsonFileSync(filePath);
        if (!json) {
            _presetMissing[key] = true;
            console.warn('[BattleEnemyRule] Preset "' + key + '" not found at "' + filePath + '".');
            return null;
        }

        var normalized = normalizePresetData(key, json);
        _presetCache[key] = normalized;
        return normalized;
    }

    function preloadAllPresets() {
        var discovered = listPresetFilesInFolder();
        if (discovered.length === 0) {
            discovered = listBrowserPresetFiles();
        }
        for (var i = 0; i < discovered.length; i++) {
            loadPreset(discovered[i]);
        }
        if ($dataEnemies) {
            for (var eId = 1; eId < $dataEnemies.length; eId++) {
                var enemyObj = $dataEnemies[eId];
                var pName = extractProfileNameFromNote(enemyObj ? enemyObj.note : '');
                if (pName && !_presetCache[pName]) {
                    loadPreset(pName);
                }
            }
        }
    }

    function extractProfileNameFromNote(note) {
        if (!note) return null;
        var m = String(note).match(/<ai_profile:\s*([^>\r\n]+)>/i);
        return m ? m[1].trim() : null;
    }

    function getProfileNameForEnemy(enemy) {
        if (!enemy || !enemy.enemy) return null;
        var dbEnemy = enemy.enemy();
        return extractProfileNameFromNote(dbEnemy ? dbEnemy.note : '');
    }

    function getProfileForEnemy(enemy) {
        var name = getProfileNameForEnemy(enemy);
        if (!name) return null;
        return loadPreset(name);
    }

    // ================================================================
    // Comparison & Battler Helpers
    // ================================================================
    function compareValues(actual, op, expected) {
        switch (op) {
            case '<':  return actual < expected;
            case '<=': return actual <= expected;
            case '>':  return actual > expected;
            case '>=': return actual >= expected;
            case '=':
            case '==': return actual === expected;
            default:   return false;
        }
    }

    function isBattlerAlive(b) {
        if (!b) return false;
        if (b.hasFled && b.hasFled()) return false;
        if (b.isActiveCombatant) return b.isActiveCombatant();
        return !!(b.isAlive && b.isAlive());
    }

    function isBattlerUndead(b) {
        if (!b) return false;
        if (typeof b.isUndead === 'function') return !!b.isUndead();
        var note = '';
        if (b.isEnemy && b.isEnemy() && b.enemy) {
            note = b.enemy().note || '';
        } else if (b.isActor && b.isActor() && b.actor) {
            note = b.actor().note || '';
        }
        return /\$undead(?![\w:])/i.test(note);
    }

    function getContextAllies(context) {
        if (context && Array.isArray(context.allies)) {
            return context.allies.filter(isBattlerAlive);
        }
        if (!$gameTroop || !$gameTroop.members) return [];
        return $gameTroop.members().filter(isBattlerAlive);
    }

    function isBattlerDeadAlly(b) {
        return !!(b && b.isDead && b.isDead() &&
            (!b.hasFled || !b.hasFled()));
    }

    // Dead allies are a separate context pool: context.allies is
    // alive-only by contract (ally present / ally:status semantics),
    // so resurrection needs context.deadAllies from BattleEnemyAI.
    // Without it, derive from context.allies / troop members so
    // direct API callers with a full roster still resolve.
    function getContextDeadAllies(context) {
        if (context && Array.isArray(context.deadAllies)) {
            return context.deadAllies.filter(isBattlerDeadAlly);
        }
        var source = [];
        if (context && Array.isArray(context.allies)) {
            source = source.concat(context.allies);
        }
        if ($gameTroop && $gameTroop.members) {
            var members = $gameTroop.members();
            for (var i = 0; i < members.length; i++) {
                if (source.indexOf(members[i]) < 0) source.push(members[i]);
            }
        }
        return source.filter(isBattlerDeadAlly);
    }

    function getContextFoes(context) {
        if (context && Array.isArray(context.foes)) {
            return context.foes.filter(isBattlerAlive);
        }
        if (!$gameParty || !$gameParty.battleMembers) return [];
        return $gameParty.battleMembers().filter(isBattlerAlive);
    }

    function pickRandomElement(arr) {
        if (!arr || arr.length === 0) return null;
        return arr[Math.floor(Math.random() * arr.length)];
    }

    // Three members keep the authored 40/35/25 exactly; four
    // members use 40/30/20/10 so slot IV is least targetable,
    // never untargetable (formation audit 3.3).
    var FORMATION_TARGET_WEIGHTS_3 = [40, 35, 25];
    var FORMATION_TARGET_WEIGHTS_4 = [40, 30, 20, 10];

    function pickFormationTarget(pool) {
        if (!pool || pool.length === 0 || !$gameParty ||
                !$gameParty.actorAtFormationSlot) {
            return null;
        }

        var partySize = ($gameParty.battleMembers ?
            $gameParty.battleMembers().length : pool.length);
        var weights = partySize >= 4 ? FORMATION_TARGET_WEIGHTS_4 :
            FORMATION_TARGET_WEIGHTS_3;
        var candidates = [];
        var totalWeight = 0;
        for (var slot = 1; slot <= weights.length; slot++) {
            var actor = $gameParty.actorAtFormationSlot(slot);
            if (!actor || pool.indexOf(actor) < 0 || !isBattlerAlive(actor)) {
                continue;
            }
            var weight = weights[slot - 1];
            candidates.push({ actor: actor, weight: weight });
            totalWeight += weight;
        }
        if (candidates.length === 0 || totalWeight <= 0) return null;

        var roll = Math.random() * totalWeight;
        for (var i = 0; i < candidates.length; i++) {
            roll -= candidates[i].weight;
            if (roll < 0) return candidates[i].actor;
        }
        return candidates[candidates.length - 1].actor;
    }

    // ================================================================
    // Preprogrammed Condition Evaluators
    // ================================================================
    var CONDITION_EVALUATORS = [
        {
            name: 'always',
            regex: /^always$/,
            evalFn: function() {
                return true;
            }
        },
        {
            name: 'turn',
            regex: /^turn\s*(<=|>=|<|>|=)\s*(-?\d+)$/,
            evalFn: function(match, context) {
                var op = match[1];
                var n = Number(match[2]);
                var turn = 0;
                if (context && typeof context.turnCount === 'number') {
                    turn = context.turnCount;
                } else if (context && context.self &&
                        typeof context.self.battleTurnCount === 'function') {
                    // MAJOR-18 authoritative turn count.
                    turn = context.self.battleTurnCount();
                }
                return compareValues(turn, op, n);
            }
        },
        {
            name: 'self hp',
            regex: /^self\s+hp\s*(<=|>=|<|>|=)\s*(\d+(?:\.\d+)?)$/,
            evalFn: function(match, context) {
                var self = context ? context.self : null;
                if (!self || !self.mhp || self.mhp <= 0) return false;
                var op = match[1];
                var pct = Number(match[2]);
                var currentPct = (self.hp / self.mhp) * 100;
                return compareValues(currentPct, op, pct);
            }
        },
        {
            name: 'self status',
            regex: /^self\s+status\s*=\s*(\d+)$/,
            evalFn: function(match, context) {
                var self = context ? context.self : null;
                if (!self || !self.isStateAffected) return false;
                var stateId = Number(match[1]);
                return !!self.isStateAffected(stateId);
            }
        },
        {
            name: 'foe present',
            regex: /^(\d+)\s+foe\s+present$/,
            evalFn: function(match, context) {
                var expectedCount = Number(match[1]);
                var foes = getContextFoes(context);
                return expectedCount >= 3
                    ? foes.length >= expectedCount
                    : foes.length === expectedCount;
            }
        },
        {
            name: 'ally present',
            regex: /^(\d+)\s+ally\s+present$/,
            evalFn: function(match, context) {
                var expectedCount = Number(match[1]);
                var allies = getContextAllies(context);
                return expectedCount >= 3
                    ? allies.length >= expectedCount
                    : allies.length === expectedCount;
            }
        },
        {
            name: 'foe:status',
            regex: /^foe:status\s*=\s*(\d+)$/,
            evalFn: function(match, context) {
                var stateId = Number(match[1]);
                var foes = getContextFoes(context);
                var matched = foes.filter(function(f) {
                    return !!(f && f.isStateAffected && f.isStateAffected(stateId));
                });
                if (matched.length > 0) {
                    if (context) context.matchedTargets = matched.slice();
                    return true;
                }
                return false;
            }
        },
        {
            name: 'ally:status',
            regex: /^ally:status\s*=\s*(\d+)$/,
            evalFn: function(match, context) {
                var stateId = Number(match[1]);
                var allies = getContextAllies(context);
                var matched = allies.filter(function(a) {
                    return !!(a && a.isStateAffected && a.isStateAffected(stateId));
                });
                if (matched.length > 0) {
                    if (context) context.matchedTargets = matched.slice();
                    return true;
                }
                return false;
            }
        },
        {
            name: 'ally dead present',
            regex: /^(?:ally dead|dead ally) present$/,
            evalFn: function(match, context) {
                var matched = getContextDeadAllies(context);
                if (matched.length > 0) {
                    if (context) context.matchedTargets = matched.slice();
                    return true;
                }
                return false;
            }
        },
        {
            name: 'foe: undead',
            regex: /^foe:\s*undead$/,
            evalFn: function(match, context) {
                var foes = getContextFoes(context);
                var matched = foes.filter(function(f) {
                    return isBattlerUndead(f);
                });
                if (matched.length > 0) {
                    if (context) context.matchedTargets = matched.slice();
                    return true;
                }
                return false;
            }
        }
    ];

    function registerCondition(regexOrName, evalFn) {
        if (typeof evalFn !== 'function') return;
        var re = (regexOrName instanceof RegExp)
            ? regexOrName
            : new RegExp('^' + String(regexOrName).trim() + '$');
        CONDITION_EVALUATORS.unshift({
            name: String(regexOrName),
            regex: re,
            evalFn: evalFn
        });
    }

    function evaluateCondition(rule, context) {
        if (!rule) return false;
        var text = String(rule.conditionText || '').trim();
        if (!text) return false;
        if (context) context.matchedTargets = [];

        for (var i = 0; i < CONDITION_EVALUATORS.length; i++) {
            var entry = CONDITION_EVALUATORS[i];
            var m = text.match(entry.regex);
            if (m) {
                return !!entry.evalFn(m, context || {});
            }
        }

        console.warn('[BattleEnemyRule] Unknown condition "' + text + '".');
        return false;
    }

    // ================================================================
    // Preprogrammed Target Selectors (ON <target>)
    // ================================================================
    function selectExtremumByStat(pool, statGetter, mode) {
        if (!pool || pool.length === 0) return null;
        var bestVal = null;
        var candidates = [];

        for (var i = 0; i < pool.length; i++) {
            var b = pool[i];
            if (!b) continue;
            var val = statGetter(b);
            if (typeof val !== 'number' || isNaN(val)) val = 0;

            if (bestVal === null) {
                bestVal = val;
                candidates = [b];
            } else if ((mode === 'highest' && val > bestVal) || (mode === 'lowest' && val < bestVal)) {
                bestVal = val;
                candidates = [b];
            } else if (val === bestVal) {
                candidates.push(b);
            }
        }

        return pickRandomElement(candidates);
    }

    var STAT_SELECTORS = {
        'highest hp':           { stat: function(b) { return b.hp; },  mode: 'highest' },
        'lowest hp':            { stat: function(b) { return b.hp; },  mode: 'lowest'  },
        'highest max hp':       { stat: function(b) { return b.mhp; }, mode: 'highest' },
        'lowest max hp':        { stat: function(b) { return b.mhp; }, mode: 'lowest'  },
        'highest mp':           { stat: function(b) { return b.mp; },  mode: 'highest' },
        'lowest mp':            { stat: function(b) { return b.mp; },  mode: 'lowest'  },
        'highest max mp':       { stat: function(b) { return b.mmp; }, mode: 'highest' },
        'lowest max mp':        { stat: function(b) { return b.mmp; }, mode: 'lowest'  },
        'highest magick power': { stat: function(b) { return b.mat; }, mode: 'highest' },
        'lowest magick power':  { stat: function(b) { return b.mat; }, mode: 'lowest'  },
        'highest agility':      { stat: function(b) { return b.agi; }, mode: 'highest' },
        'lowest agility':       { stat: function(b) { return b.agi; }, mode: 'lowest'  },
        'highest defense':      { stat: function(b) { return b.def; }, mode: 'highest' },
        'lowest defense':       { stat: function(b) { return b.def; }, mode: 'lowest'  }
    };

    var CUSTOM_TARGET_SELECTORS = Object.create(null);

    function registerTargetSelector(selectorName, fn) {
        if (!selectorName || typeof fn !== 'function') return;
        CUSTOM_TARGET_SELECTORS[String(selectorName).trim().toLowerCase()] = fn;
    }

    function resolveTargets(enemy, rule, action, context) {
        var ctx = context || {};
        var act = action || (rule ? rule.action : null) || { type: 'attack' };

        if (act.type === 'flee') {
            return enemy ? [enemy] : [];
        }

        var scope = 1;
        if (act.type === 'skill' && act.skillId && $dataSkills[act.skillId]) {
            var skObj = $dataSkills[act.skillId];
            scope = (skObj.scope != null) ? skObj.scope : 1;
        }
        if (scope === 0) return enemy ? [enemy] : [];
        if (scope === 11) return enemy ? [enemy] : [];

        var foes = getContextFoes(ctx);
        var rawAllies = (ctx.allies && ctx.allies.length) ? ctx.allies.slice()
            : (($gameTroop && $gameTroop.members) ? $gameTroop.members().slice() : []);
        // context.allies is alive-only; merge the dead pool so
        // scope 9/10 (dead ally) skills can resolve at all.
        var deadAllies = getContextDeadAllies(ctx);
        for (var di = 0; di < deadAllies.length; di++) {
            if (rawAllies.indexOf(deadAllies[di]) < 0) {
                rawAllies.push(deadAllies[di]);
            }
        }
        var allyScope = (scope === 7 || scope === 8 || scope === 9 || scope === 10);
        var deadScope = (scope === 9 || scope === 10);
        var pool;
        if (deadScope) {
            pool = rawAllies.filter(function(b) {
                return b && b.isDead && b.isDead() && (!b.hasFled || !b.hasFled());
            });
        } else if (allyScope) {
            pool = rawAllies.filter(isBattlerAlive);
        } else {
            pool = foes;
        }
        if (scope === 2 || scope === 8 || scope === 10) return pool.slice();
        if (scope >= 3 && scope <= 6) {
            if (!pool.length) return [];
            var picks = [];
            for (var pi = 0; pi < scope - 2; pi++) picks.push(pickRandomElement(pool));
            return picks;
        }

        var selector = (rule && rule.targetText) ? String(rule.targetText).trim().toLowerCase() : '';

        if (!selector) {
            if (ctx.matchedTargets && ctx.matchedTargets.length > 0) {
                var validMatched = ctx.matchedTargets.filter(function(b) {
                    return pool.indexOf(b) >= 0;
                });
                if (validMatched.length > 0) return [pickRandomElement(validMatched)];
            }
            var defaultPick = pickRandomElement(pool);
            return defaultPick ? [defaultPick] : [];
        }

        if (CUSTOM_TARGET_SELECTORS[selector]) {
            var customRes = CUSTOM_TARGET_SELECTORS[selector](enemy, rule, act, ctx);
            if (Array.isArray(customRes)) return customRes.filter(function(b) { return pool.indexOf(b) >= 0; });
            return (customRes && pool.indexOf(customRes) >= 0) ? [customRes] : [];
        }

        if (selector === 'self') {
            return isBattlerAlive(enemy) ? [enemy] : [];
        }

        if (selector === 'random') {
            var randPick = pickRandomElement(pool);
            return randPick ? [randPick] : [];
        }

        if (selector === 'formation') {
            var formationPick = pickFormationTarget(pool);
            if (!formationPick) formationPick = pickRandomElement(pool);
            return formationPick ? [formationPick] : [];
        }

        if (selector === 'foe: undead' || selector === 'foe:undead') {
            var undeadPool = pool.filter(function(f) { return isBattlerUndead(f); });
            var pickedUndead = pickRandomElement(undeadPool);
            return pickedUndead ? [pickedUndead] : [];
        }

        if (selector === 'dead ally') {
            // Fail closed: only a dead-ally scope pool contains dead
            // battlers, so a living-scope skill resolves to no target
            // and the rule is skipped instead of wasting the turn.
            var deadPool = pool.filter(isBattlerDeadAlly);
            var pickedDead = pickRandomElement(deadPool);
            return pickedDead ? [pickedDead] : [];
        }

        if (selector === 'target') {
            if (ctx.matchedTargets && ctx.matchedTargets.length > 0) {
                var validPool = ctx.matchedTargets.filter(function(b) { return pool.indexOf(b) >= 0; });
                if (validPool.length > 0) {
                    return [pickRandomElement(validPool)];
                }
            }
            var fallbackPick = pickRandomElement(pool);
            return fallbackPick ? [fallbackPick] : [];
        }

        if (STAT_SELECTORS[selector]) {
            var spec = STAT_SELECTORS[selector];
            var statPick = selectExtremumByStat(pool, spec.stat, spec.mode);
            return statPick ? [statPick] : [];
        }

        console.warn('[BattleEnemyRule] Unknown target selector "' + selector + '", falling back to random target in scope pool.');
        var anyPick = pickRandomElement(pool);
        return anyPick ? [anyPick] : [];
    }

    // ================================================================
    // Action Usability Check (Zero-MP Enemy Model)
    // ================================================================
    function isActionUsable(enemy, action, rule, context) {
        if (!enemy || !isBattlerAlive(enemy)) return false;
        if (!action) return false;

        if (action.type === 'flee') {
            return true;
        }

        if (action.type === 'skill') {
            var sid = Number(action.skillId) || 0;
            var skill = sid > 0 ? $dataSkills[sid] : null;
            if (!skill) return false;

            // Enemies do not spend or get gated by MP
            if (typeof enemy.isSkillSealed === 'function' && enemy.isSkillSealed(skill.id)) {
                return false;
            }
            if (typeof enemy.isSkillTypeSealed === 'function' && enemy.isSkillTypeSealed(skill.stypeId)) {
                return false;
            }
            if (typeof enemy.isRestricted === 'function' && enemy.isRestricted()) {
                return false;
            }
        } else if (action.type === 'attack') {
            if (typeof enemy.isRestricted === 'function' && enemy.isRestricted()) {
                return false;
            }
        }

        var targets = resolveTargets(enemy, rule, action, context);
        return Array.isArray(targets) && targets.length > 0;
    }

    // ================================================================
    // Boot Hook
    // ================================================================
    var _Scene_Boot_loadSystemImages = Scene_Boot.prototype.loadSystemImages;
    Scene_Boot.prototype.loadSystemImages = function() {
        if (typeof _Scene_Boot_loadSystemImages === 'function') _Scene_Boot_loadSystemImages.call(this);
        if (!_booted) {
            _booted = true;
            preloadAllPresets();
        }
    };

    var _Scene_Boot_start = Scene_Boot.prototype.start;
    Scene_Boot.prototype.start = function() {
        if (typeof _Scene_Boot_start === 'function') _Scene_Boot_start.call(this);
        if (!_booted) {
            _booted = true;
            preloadAllPresets();
        }
    };

    window.BattleEnemyRule = {
        getProfileNameForEnemy: getProfileNameForEnemy,
        getProfileForEnemy:     getProfileForEnemy,
        loadPreset:             loadPreset,
        preloadAllPresets:      preloadAllPresets,
        parseRuleLine:          parseRuleLine,
        parseActionSpec:        parseActionSpec,
        evaluateCondition:      evaluateCondition,
        getDeadAllies:          getContextDeadAllies,
        isActionUsable:         isActionUsable,
        resolveTargets:         resolveTargets,
        formationTargetWeights: FORMATION_TARGET_WEIGHTS_3.slice(),
        formationTargetWeights4: FORMATION_TARGET_WEIGHTS_4.slice(),
        pickFormationTarget:    pickFormationTarget,
        registerCondition:      registerCondition,
        registerTargetSelector: registerTargetSelector,
        registerPresetNames:    registerPresetNames
    };
})();