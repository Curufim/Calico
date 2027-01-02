/*:
 * @plugindesc v2.9.16 Core battle engine: CTB turn flow, action/turn queue mini-phases, damage/heal/multi-hit execution, counter stance, non-turn-consuming items, hit-stop, $magical cast hold, Flee/Escape & DB animation FX bridge.
 * @author
 *
 * @param Idle Frame Frames
 * @desc Frames per idle animation frame.
 * @default 30
 *
 * @param Flip Party
 * @desc Party sprite X scale. -1 flips (default).
 * @default 1
 *
 * @param Flip Enemy
 * @desc Enemy sprite X scale. -1 flips (default).
 * @default -1
 *
 * @param Charge Base
 * @desc Charge fill constant. Higher = slower turns. Frame count to fill = Charge Base / agi.
 * @default 500
 *
 * Enemy action gauge geometry is fixed native 110x8 (eight-heart span);
 * the former Enemy Gauge Width / Gauge Height / Gauge Skew parameters
 * were inert and removed (MAJOR-05). Gauge Offset Y remains live.
 *
 * @param Gauge Offset Y
 * @desc Distance below the battler's feet to place the gauge.
 * @default 18
 *
 * Ally Ready SE lives in BattleUI (party plates); the duplicate
 * BattleEngine parameter was inert and removed (MAJOR-05).
 *
 * @param Enemy Ready SE
 * @desc SE filename played when an enemy gauge fills. Leave empty to disable.
 * @default
 *
 * @param Base Critical Rate
 * @desc Default critical hit chance (percent 0-100). Can be overridden per actor/enemy with $critrate.
 * @default 10
 *
 * @help
 * BattleEngine.js (v2.8.1)
 * =====================================
 * Turn/Action Queue Phases per Battler Turn:
 *   1. turn_start_negative_status
 *   2. turn_start_positive_status
 *   3. action_select_target (items can be used once per turn without ending the turn)
 *   4. action_execute (plus queued counter_attack steps when applicable)
 *   5. turn_end_status ($gameParty recovers 10% max MP + end-of-turn status hooks)
 *
 * Item actions mirror $magical casting presentation: BattleSprite
 * row 10 'itemUsage' plays in full first, then the item database/
 * preset animation and effect begin.
 *
 * Note tags:
 *   $undead                  - Marks actor/enemy as undead; reverses HP healing into damage.
 *   $magical                 - Skill tag: plays sprite 'casting' row + DB animation #0001,
 *                              waits for both (+ MAGICAL_POST_CAST_EXTRA_DELAY), then executes.
 *                              Also plays the magical_cast preset (hexagram behind
 *                              caster, MP motes above); element tag selects only
 *                              the shard ring texture/tint: $fire/$water/$air/
 *                              $earth/$physical ($element:<name> also read).
 *   $helix_rise              - Skill/item tag: spawns the helix_rise preset at
 *                              each target's feet (screen space) when the
 *                              action begins executing; all-target actions
 *                              spawn one per target, ally and enemy alike.
 *                              Damage timing shares the preset clock:
 *                              $multihit:[30:1] lands the hit at 30*4=120f,
 *                              the helix touch; with no valid $multihit
 *                              that split is synthesized automatically.
 *   $beam_sequence           - Skill/item tag (no argument; a ":..." suffix
 *                              warns): spawns beam_sequence from caster to
 *                              each target (screen space, live-tracked
 *                              endpoints, element tint, audio on the first
 *                              spawned sequence only). Default hits land
 *                              at frames 10/24/38/52/66 from spawn;
 *                              $multihit:[2.5:0.2, 6:0.2, 9.5:0.2,
 *                              13:0.2, 16.5:0.2] matches them and is
 *                              synthesized when no valid $multihit exists.
 *   $tri_slash               - Skill/item tag: spawns the tri_slash preset at
 *                              each target's frame center (screen space).
 *                              Default hits land at frames 12/36/60;
 *                              $multihit:[3:0.34, 9:0.33, 15:0.33] matches
 *                              them and is synthesized when absent/invalid.
 *   $pixie_beneficial_dash   - Pixie skill tag: beneficial dash preset and
 *                              sprite motion, impact/effect at 42f. Element
 *                              is read from Pixie's selected element;
 *                              $element:<name> overrides presentation.
 *   $pixie_fire_dash         - Pixie skill tag: Pixie transforms at home
 *                              into the prismatic missile, launches at
 *                              24f, impact/effect at 42f, with the same
 *                              automatic element reading.
 *   $pixie_revive            - Pixie revive tag: beneficial dash to the
 *                              dead ally, pulsating orb, screen darkening,
 *                              authored growing-plant sheet in place,
 *                              per-frame pulses, slow gray-out, revive
 *                              at 1 HP and undarkening at 294f, slow
 *                              upward dissolve, settle by 378f.
 *   $pixie_chain_heal        - Pixie all-ally heal tag: beneficial dash to
 *                              the lowest-HP ally at 42f, then 8f zaps to
 *                              each next living non-full ally every 20f;
 *                              each heal lands on arrival. Dead/full-HP
 *                              allies are skipped. Element auto-reads as
 *                              above and defaults to water presentation.
 *   $pixie_prismatic_barrage - Pixie fire tier-2 barrage tag: Pixie stays
 *                              home, becomes a white major orb that
 *                              splits into red/blue/green minor orbs in
 *                              the charge-dot triangle. Three pointy
 *                              elemental missiles launch from those orbs at
 *                              24/42/60f, each polling living enemies at
 *                              launch and choosing one uniformly at
 *                              random (repeats allowed). Fire/water/earth
 *                              order is shuffled; impacts land 18f after
 *                              launch at 42/60/78f for one third of the
 *                              skill formula each. Authored $multihit is
 *                              ignored.
 *   $holy_wings              - Skill/item tag: spawns the holy_wings preset
 *                              at each target's feet (screen space), audio
 *                              on the first spawned sequence only. Default
 *                              hits land at frames 54/96;
 *                              $multihit:[13.5:0.5, 24:0.5] matches them
 *                              and is synthesized when absent/invalid.
 *                              On revive, first hit restores life at
 *                              exactly 1 HP; later hits share the full
 *                              heal once by authored tail ratios.
 *   Preset tags spawn for damage/heal actions; $holy_wings also
 *   spawns on revive actions (revive/heal split queued on its
 *   hit frames). Other presets on revive, and every preset on
 *   buff/scope-0 actions, are suppressed (console warning, once
 *   per action) and resolution stays frame-0 with the database
 *   animation. Multiple preset tags spawn one only
 *   (beam > tri > holy > helix; $helix_rise+$beam_sequence = beam).
 *   A spawned preset suppresses the database animation.
 *   $multihit:[f:m:element] - Optional per-hit element (fire/water/
 *                              earth/physical); unspecified hits inherit
 *                              $element:<name>. Per-hit element drives
 *                              elemental rate, number color, stagger.
 *   $multihit:[f:m, ...]     - Skill/item tag: split damage/healing into
 *                              queued hits at round(f*4) game frames; f may
 *                              be fractional (2.5 = 10f), f and m finite
 *                              >= 0. Database effects/statuses/
 *                              $counterstance defer to the first hit.
 *   $attack:<skillId>        - Actor note: basic attack command uses this
 *                              skill (cost/scope from skill). Relic note with
 *                              same tag overrides; one slotted $attack relic
 *                              per actor. Counter/forced/enemy excluded.
 *   $counter:full,<skillId>  - State tag: counters direct damage (single & AoE); skillId optional.
 *   $counter:partial,<skillId>- State tag: counters single-target direct damage only; skillId optional.
 *   $fx:preset_name          - Skill/item tag: spawns ParticleCore preset during DB animation.
 *   $fxframe:4               - Skill/item tag: delays $fx spawn until DB animation frame 4.
 *   $fxtravel:[caster,target]- Skill/item tag: moves $fx from caster anchor to target anchor.
 *   $fxanchor:hand,chest     - Optional skill/item tag: sets origin and target anchor names.
 *
 * Party formation:
 *   $gameParty.formation() returns formation slots in battle-member order.
 *   Default for three heroes is [3, 2, 1]: slot #1 is rightmost, #2 is
 *   center, and #3 is leftmost. Battle sprite positions use these slots.
 *   $gameParty.setFormation([3, 2, 1]) changes the assignment for a later
 *   FormationSubView; actorAtFormationSlot(slot) resolves a slot to a hero.
 */
(function() {
    'use strict';

    var params = PluginManager.parameters('BattleEngine');
    var IDLE_FRAME_DURATION = Number(params['Idle Frame Frames']   || 60);
    var FLIP_PARTY          = Number(params['Flip Party']          || -1);
    var FLIP_ENEMY          = Number(params['Flip Enemy']          || -1);
    var CTB_CHARGE_BASE     = Number(params['Charge Base']         || 16000);
    var GAUGE_OFFSET_Y      = Number(params['Gauge Offset Y']      || 11);
    var ENEMY_READY_SE      = String(params['Enemy Ready SE']      || '');
    var BASE_CRIT_RATE      = Math.max(0, Math.min(1, Number(params['Base Critical Rate'] || 10) / 100));

    // BattleEngine is the core of a required plugin bundle. These plugins
    // are never optional in the current project; missing, disabled, or
    // misordered plugins fail at battle creation instead of degrading.
    var REQUIRED_BATTLE_PLUGINS = [
        {
            name: 'BattleUI',
            globals: [
                { name: 'Window_BattleCommand', type: 'function' },
                {
                    name: 'BattleHUDActionSpeedPalettes',
                    type: 'object'
                }
            ]
        },
        {
            name: 'BattleDeathAnim',
            globals: [
                { name: 'BattleDeathAnim', methods: ['isAnimating'] }
            ]
        },
        {
            name: 'BattleDashFX'
        },
        {
            name: 'BattleSprite',
            globals: [
                {
                    name: 'BattleSprite',
                    methods: ['castingDurationFrames', 'playState'],
                    properties: ['STATES']
                }
            ]
        },
        {
            name: 'BattleEnemyRule',
            globals: [
                {
                    name: 'BattleEnemyRule',
                    methods: ['getProfileForEnemy', 'loadPreset', 'parseRuleLine']
                }
            ]
        },
        {
            name: 'BattleEnemyAI',
            globals: [
                {
                    name: 'BattleEnemyAI',
                    methods: ['selectTurnAction', 'resolveTargetsForAction']
                }
            ]
        },
        {
            name: 'BattleSubMenu',
            globals: [
                { name: 'Sprite_BattleSubMenu', type: 'function' }
            ]
        },
        {
            name: 'BattleStatus',
            globals: [
                {
                    name: 'BattleStatus',
                    methods: [
                        'getForcedDamageStyle',
                        'getTagForStateId',
                        'applyActionStatuses',
                        'processTurnStartNegative',
                        'processTurnStartPositive',
                        'processBattlerTurnEnd'
                    ]
                }
            ]
        },
        {
            name: 'BattleDamage',
            globals: [
                {
                    name: 'BattleDamage',
                    methods: [
                        'comboState',
                        'addComboDamage',
                        'resetCombo',
                        'onBattlerKO',
                        'spawnPopup',
                        'spawnMpPopup',
                        'spawnStatusPopup'
                    ]
                }
            ]
        },
        {
            name: 'BattleEnemyHealth',
            globals: [
                { name: 'Sprite_EnemyHearts', type: 'function' }
            ]
        },
        {
            name: 'BattleTarget',
            globals: [
                {
                    name: 'BattleTargetLines',
                    methods: ['showOnce', 'hide'],
                    properties: ['cycleFrames']
                }
            ]
        },
        {
            name: 'BattleBack',
            globals: [
                {
                    name: 'BattleBack',
                    methods: ['currentPresetName', 'currentFog']
                }
            ]
        },
        {
            name: 'BattleTransition',
            globals: [
                {
                    name: 'BattleTransition',
                    methods: ['isActive', 'state']
                }
            ]
        },
        {
            name: 'BattleEndScreen',
            globals: [
                {
                    name: 'BattleEndScreen',
                    methods: ['isActive', '_pendingReveal']
                }
            ]
        }
    ];

    function getPluginRegistryEntry(name) {
        if (typeof $plugins === 'undefined' || !Array.isArray($plugins)) {
            return null;
        }
        for (var i = 0; i < $plugins.length; i++) {
            if ($plugins[i] && $plugins[i].name === name) {
                return { index: i, plugin: $plugins[i] };
            }
        }
        return null;
    }

    function pluginManagerHasScript(name) {
        if (typeof PluginManager === 'undefined' ||
                !PluginManager || !Array.isArray(PluginManager._scripts)) {
            return null;
        }
        var scripts = PluginManager._scripts;
        return scripts.indexOf(name) >= 0 ||
            scripts.indexOf(name + '.js') >= 0;
    }

    function validateRequiredBattlePlugins() {
        var errors = [];
        var engineEntry = getPluginRegistryEntry('BattleEngine');
        if (!engineEntry) {
            errors.push('BattleEngine is missing from the plugin registry.');
        } else if (!engineEntry.plugin.status) {
            errors.push('BattleEngine is disabled in the plugin registry.');
        }

        for (var i = 0; i < REQUIRED_BATTLE_PLUGINS.length; i++) {
            var requirement = REQUIRED_BATTLE_PLUGINS[i];
            var entry = getPluginRegistryEntry(requirement.name);
            if (!entry) {
                errors.push(requirement.name +
                    ' is missing from the plugin registry.');
                continue;
            }
            if (!entry.plugin.status) {
                errors.push(requirement.name +
                    ' is disabled in the plugin registry.');
            }
            if (engineEntry && entry.index <= engineEntry.index) {
                errors.push(requirement.name +
                    ' must load after BattleEngine.');
            }

            var managerHasScript = pluginManagerHasScript(requirement.name);
            if (managerHasScript === false) {
                errors.push(requirement.name +
                    ' is not present in PluginManager._scripts.');
            }

            var globals = requirement.globals || [];
            for (var g = 0; g < globals.length; g++) {
                var globalSpec = globals[g];
                var api = window[globalSpec.name];
                if (!api) {
                    errors.push(requirement.name +
                        ' is missing global "' + globalSpec.name + '".');
                    continue;
                }
                if (globalSpec.type &&
                        typeof api !== globalSpec.type) {
                    errors.push(requirement.name +
                        ' global "' + globalSpec.name +
                        '" has type "' + typeof api +
                        '" instead of "' + globalSpec.type + '".');
                }
                var methods = globalSpec.methods || [];
                for (var m = 0; m < methods.length; m++) {
                    if (typeof api[methods[m]] !== 'function') {
                        errors.push(requirement.name +
                            ' global "' + globalSpec.name +
                            '" is missing method "' + methods[m] + '".');
                    }
                }
                var properties = globalSpec.properties || [];
                for (var p = 0; p < properties.length; p++) {
                    if (api[properties[p]] == null) {
                        errors.push(requirement.name +
                            ' global "' + globalSpec.name +
                            '" is missing property "' +
                            properties[p] + '".');
                    }
                }
            }
        }

        if (errors.length > 0) {
            throw new Error(
                '[BattleEngine] Required battle plugin contract failed:\n- ' +
                errors.join('\n- ')
            );
        }
    }

    var ENEMY_ACTION_DIR            = 'img/battleui/';
    var ENEMY_ACTION_EMPTY_FILE     = 'enemy_action_empty';
    var ENEMY_ACTION_FULL_FILE      = 'enemy_action_full';
    var ENEMY_ACTION_NATIVE_W       = 110;
    var ENEMY_ACTION_NATIVE_H       = 13;
    var ENEMY_ACTION_OFFSET_Y       = GAUGE_OFFSET_Y;
    var ENEMY_ACTION_LERP_SPEED     = 0.22;
    var ENEMY_ACTION_EPSILON        = 0.001;
    var ENEMY_ACTION_TIP_COLOR      = '#fbdca5';
    var ENEMY_ACTION_TIP_WIDTH      = 2;
    var PARTY_FORMATIONS = {
        1: [[215, 290]],
        2: [[225, 260], [195, 325]],
        3: [[300, 300], [200, 240], [100, 300]],
        4: [[280, 300], [180, 240], [80, 300], [80, 200]],
        // Pixie fourth party member slot (OP: adjust position here).
        // Heroes keep their own count formation; Pixie never shifts them.
        pixie: [80, 180]
    };

    var ENEMY_FORMATIONS = {
        1: [[715, 290]],
        2: [[570, 240], [690, 320]],
        3: [[570, 220], [840, 220], [720, 300]],
        4: [[560, 210], [700, 180], [840, 210], [700, 320]],
        5: [[680, 220], [705, 264], [730, 308], [755, 352], [780, 396]]
    };

    var ENABLE_DB_ANIMATIONS             = true;
    var DEFAULT_ATTACK_ANIM_ID           = 1;
    var MAX_ACTION_WAIT_FRAMES           = 90;
    var MAGICAL_CAST_ANIM_ID             = 1;
    var MAGICAL_POST_CAST_EXTRA_DELAY    = 0;
    var MAGICAL_CAST_SAFETY_MAX_FRAMES   = 240;
    var ANNOUNCEMENT_FRAMES              = 180;

    var PARTY_TURN_START_MP_RATIO          = 0.10;

    var ENABLE_ANIM_PARTICLES            = true;
    var ANIM_PARTICLE_DEBUG              = false;
    var DEFAULT_TRAVEL_ARC_HEIGHT        = 0;
    var ANIM_ID_PARTICLE_PRESETS         = {};
    var ELEMENT_PARTICLE_PRESETS         = {
        fire:     null,
        water:    null,
        earth:    null,
        air:      null,
        physical: null
    };

    var DAMAGE_SHAKE_DURATION  = 30;
    var DAMAGE_SHAKE_INTENSITY = 6;
    var MULTIHIT_SHAKE_DECAY   = 0.85;
    // Screen shake moves the battle layer only (_battleField:
    // background, battlers, enemy gauges, world particles). HUD
    // scene children stay stable. Crit/all-target values are
    // OP-approved; multihit middle hits use the fractions below.
    var SCREEN_SHAKE_CRIT_INTENSITY       = 3;
    var SCREEN_SHAKE_CRIT_DURATION        = 10;
    var SCREEN_SHAKE_ALL_INTENSITY        = 2;
    var SCREEN_SHAKE_ALL_DURATION         = 8;
    var SCREEN_SHAKE_CRIT_ALL_INTENSITY   = 4;
    var SCREEN_SHAKE_CRIT_ALL_DURATION    = 12;
    var SCREEN_SHAKE_MULTIHIT_INTENSITY_FRACTION = 0.40;
    var SCREEN_SHAKE_MULTIHIT_DURATION_FRACTION  = 0.50;

    var ELEMENT_GRADIENTS = {
        fire:     ['#c92745', '#e75e30'],
        water:    ['#496bd9', '#81c0f1'],
        earth:    ['#dc5123', '#762105'],
        air:      ['#d5dee4', '#aec2d0'],
        physical: ['#6a8199', '#627991']
    };
    var SPECIAL_GRADIENT = ['#f5a415', '#f6ae2e'];
    var SPECIAL_GRAD_ROT_SPEED = 0.045;

    var HITSTOP_CRIT_FRAMES     = 4;
    var HITSTOP_HEAVY_FRAMES    = 3;
    var HITSTOP_FINISHER_FRAMES = 0;
    var HITSTOP_MAX_FRAMES      = 8;

    function normalizeNoteText(note) {
        if (!note) return '';
        var text = typeof note === 'string' ? note : String(note);
        return text.indexOf('\r\n') < 0 ? text :
            text.replace(/\r\n/g, '\n');
    }

    // Parsed-note cache (audit item 31, C1/C2/C5): note metadata
    // was reparsed per action/target/hit and per fact build.
    // Entries are keyed by database-object identity and validated
    // against the exact current note value, so replacing the
    // object or mutating obj.note in place both invalidate.
    // Fields parse lazily on first use; the cache is LRU-bounded.
    // Callers must not mutate returned frozen arrays/objects.
    var NOTE_CACHE_MAX = 128;
    var _noteCache = [];
    var _noteCacheStats = { hits: 0, misses: 0, evictions: 0 };
    var _noteTagRegexCache = {};
    var _noteTagRegexCount = 0;

    function noteTagRegex(tag, isValue) {
        var key = (isValue ? 'v:' : 'f:') + tag;
        var re = _noteTagRegexCache[key];
        if (re) return re;
        re = isValue ?
            new RegExp('\\$' + tag + ':([^\\s]+)', 'i') :
            new RegExp('\\$' + tag + '(?![\\w:])', 'i');
        if (_noteTagRegexCount < 64) {
            _noteTagRegexCache[key] = re;
            _noteTagRegexCount++;
        }
        return re;
    }

    function noteTagValue(note, tag) {
        if (!note) return null;
        var m = normalizeNoteText(note).match(
            noteTagRegex(tag, true));
        return m ? m[1] : null;
    }

    function noteTagFlag(note, tag) {
        if (!note) return false;
        return noteTagRegex(tag, false).test(
            normalizeNoteText(note));
    }

    function resetParsedNoteEntry(entry, note) {
        entry.note = note;
        entry.normalized = null;
        entry.flags = {};
        entry.values = {};
        entry.numbers = {};
        entry.magicalReady = false;
        entry.magical = false;
        entry.elementNameReady = false;
        entry.elementName = '';
        entry.shorthandReady = false;
        entry.shorthandElement = '';
        entry.beamShorthandReady = false;
        entry.beamElementKey = '';
        entry.presetTags = null;
        entry.pixieNames = null;
        entry.pixieByElement = {};
        entry.baseElements = null;
        entry.elements = null;
        entry.lbReady = false;
        entry.lb = 0;
        entry.specialReady = false;
        entry.specialNote = false;
        entry.hitStopReady = false;
        entry.hitStop = undefined;
        entry.counterStanceReady = false;
        entry.counterStance = null;
        entry.counterstanceReady = false;
        entry.counterstance = null;
        entry.counterAuraReady = false;
        entry.counterAura = false;
        entry.attackSkillReady = false;
        entry.attackSkillId = 0;
        entry.bossReady = false;
        entry.boss = false;
        entry.portraitReady = false;
        entry.portraitName = '';
        entry.fxSpecReady = false;
        entry.fxSpec = null;
        entry.multihitReady = false;
        entry.multihit = null;
        entry.svReady = false;
        entry.sv = null;
        return entry;
    }

    function parsedNoteEntry(obj) {
        if (!obj || (typeof obj !== 'object' &&
                typeof obj !== 'function')) {
            return null;
        }
        var note = obj.note;
        for (var i = 0; i < _noteCache.length; i++) {
            var entry = _noteCache[i];
            if (entry.obj !== obj) continue;
            if (i > 0) {
                _noteCache.splice(i, 1);
                _noteCache.unshift(entry);
            }
            if (entry.note === note) {
                _noteCacheStats.hits++;
                return entry;
            }
            _noteCacheStats.misses++;
            return resetParsedNoteEntry(entry, note);
        }
        _noteCacheStats.misses++;
        var created = resetParsedNoteEntry({ obj: obj }, note);
        _noteCache.unshift(created);
        if (_noteCache.length > NOTE_CACHE_MAX) {
            _noteCache.length = NOTE_CACHE_MAX;
            _noteCacheStats.evictions++;
        }
        return created;
    }

    function parsedNoteText(entry) {
        if (entry.normalized === null) {
            entry.normalized = normalizeNoteText(entry.note);
        }
        return entry.normalized;
    }

    function noteObjectFlag(obj, tag) {
        var entry = parsedNoteEntry(obj);
        if (!entry) return false;
        if (Object.prototype.hasOwnProperty.call(
                entry.flags, tag)) {
            return entry.flags[tag];
        }
        var value = noteTagFlag(parsedNoteText(entry), tag);
        entry.flags[tag] = value;
        return value;
    }

    function noteObjectValue(obj, tag) {
        var entry = parsedNoteEntry(obj);
        if (!entry) return null;
        if (Object.prototype.hasOwnProperty.call(
                entry.values, tag)) {
            return entry.values[tag];
        }
        var value = noteTagValue(parsedNoteText(entry), tag);
        entry.values[tag] = value;
        return value;
    }

    function noteObjectNumber(obj, tag, defaultValue) {
        var entry = parsedNoteEntry(obj);
        if (!entry || !entry.note) return defaultValue;
        if (Object.prototype.hasOwnProperty.call(
                entry.numbers, tag)) {
            var cached = entry.numbers[tag];
            return cached === null ? defaultValue : cached;
        }
        var re = new RegExp('\\$' + tag +
            ':(\\d+(?:\\.\\d+)?)', 'i');
        var m = parsedNoteText(entry).match(re);
        var value = m ? Number(m[1]) : null;
        entry.numbers[tag] = value;
        return value === null ? defaultValue : value;
    }

    function noteCacheStats() {
        return Object.freeze({
            hits: _noteCacheStats.hits,
            misses: _noteCacheStats.misses,
            evictions: _noteCacheStats.evictions,
            entries: _noteCache.length,
            capacity: NOTE_CACHE_MAX
        });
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

    // First $element:<name> in the note, lowercased, or ''.
    function noteElementName(obj) {
        var entry = parsedNoteEntry(obj);
        if (!entry) return '';
        if (!entry.elementNameReady) {
            var m = parsedNoteText(entry).match(
                /\$element:\s*([a-z]+)/i);
            entry.elementName = m ? m[1].toLowerCase() : '';
            entry.elementNameReady = true;
        }
        return entry.elementName;
    }

    var NOTE_SHORTHAND_ELEMENTS = ['fire', 'water', 'air',
        'earth', 'physical'];
    var NOTE_BEAM_SHORTHAND_ELEMENTS = ['fire', 'water',
        'air', 'earth', 'physical', 'arcane'];
    function noteShorthandElement(obj, beam) {
        var entry = parsedNoteEntry(obj);
        if (!entry) return '';
        if (beam ? entry.beamShorthandReady :
                entry.shorthandReady) {
            return beam ? entry.beamElementKey :
                entry.shorthandElement;
        }
        var names = beam ? NOTE_BEAM_SHORTHAND_ELEMENTS :
            NOTE_SHORTHAND_ELEMENTS;
        var note = parsedNoteText(entry);
        var found = '';
        for (var i = 0; i < names.length; i++) {
            if (noteTagFlag(note, names[i])) {
                found = names[i];
                break;
            }
        }
        if (beam) {
            entry.beamElementKey = found;
            entry.beamShorthandReady = true;
        } else {
            entry.shorthandElement = found;
            entry.shorthandReady = true;
        }
        return found;
    }

    // Battle roster cache (audit items 19/20/21, C1/C2):
    // stock battleMembers() maps/slices/filters on every call
    // and was reached per CTB frame, per fact build, per Pixie
    // query and per formation normalization. The cached member
    // list is validated by scalar signature: party identity,
    // _actors identity, candidate actor IDs/objects and hidden
    // flags for the first maxBattleMembers slots. A wrapped
    // battleMembers/isAppeared bypasses the cache entirely.
    // Returned array is an internal reference: do not mutate
    // or freeze it.
    var EMPTY_BATTLER_LIST = Object.freeze([]);
    var _battleMembersCache = {
        party: null, actors: null, max: -1, count: 0,
        ids: [], candidates: [], hidden: [], members: [],
        hits: 0, rebuilds: 0
    };
    function cachedBattleMembers(party) {
        if (!party) {
            party = (typeof $gameParty !== 'undefined') ?
                $gameParty : null;
        }
        if (!party || !party.battleMembers) {
            return EMPTY_BATTLER_LIST;
        }
        if (typeof Game_Party !== 'undefined' &&
                party.battleMembers !==
                    Game_Party.prototype.battleMembers) {
            return party.battleMembers();
        }
        var actors = party._actors;
        if (!Array.isArray(actors) ||
                typeof $gameActors === 'undefined' ||
                !$gameActors) {
            return party.battleMembers();
        }
        var max = party.maxBattleMembers ?
            party.maxBattleMembers() : 4;
        var count = Math.min(max, actors.length);
        var cache = _battleMembersCache;
        var i, id, actor;
        if (cache.party === party && cache.actors === actors &&
                cache.max === max && cache.count === count) {
            var valid = true;
            for (i = 0; i < count; i++) {
                id = actors[i];
                actor = cache.candidates[i];
                if (cache.ids[i] !== id || !actor ||
                        (Array.isArray($gameActors._data) &&
                         $gameActors._data[id] !== actor) ||
                        cache.hidden[i] !== !!actor._hidden) {
                    valid = false;
                    break;
                }
            }
            if (valid) {
                cache.hits++;
                return cache.members;
            }
        }
        var ids = [];
        var candidates = [];
        var hidden = [];
        var members = [];
        for (i = 0; i < count; i++) {
            id = actors[i];
            actor = Array.isArray($gameActors._data) ?
                $gameActors._data[id] : null;
            if (!actor) actor = $gameActors.actor(id);
            if (!actor || (typeof Game_BattlerBase !==
                    'undefined' && actor.isAppeared &&
                    actor.isAppeared !==
                        Game_BattlerBase.prototype.isAppeared)) {
                return party.battleMembers();
            }
            ids.push(id);
            candidates.push(actor);
            hidden.push(!!actor._hidden);
            if (!actor._hidden) members.push(actor);
        }
        cache.party = party;
        cache.actors = actors;
        cache.max = max;
        cache.count = count;
        cache.ids = ids;
        cache.candidates = candidates;
        cache.hidden = hidden;
        cache.members = members;
        cache.rebuilds++;
        return members;
    }
    function battleMembersRef() {
        return cachedBattleMembers(null);
    }
    function troopMembersRef() {
        return (typeof $gameTroop !== 'undefined' && $gameTroop &&
            $gameTroop.members) ? $gameTroop.members() :
            EMPTY_BATTLER_LIST;
    }
    function rosterCacheStats() {
        return Object.freeze({
            hits: _battleMembersCache.hits,
            rebuilds: _battleMembersCache.rebuilds,
            size: _battleMembersCache.members.length
        });
    }

    // Scalar signature of everything stock/plugin parameter
    // derivation reads for one battler: identity, level/class,
    // database objects, param-plus/buff for the parameter,
    // state IDs+objects, equipment IDs+objects, haste/slow
    // turns+order, and RelicGrid epochs (relic param bonuses
    // and $attack override). Used to validate CTB speed,
    // Pixie party averages and can-attack facts without
    // re-running trait chains. In-place mutation of a database
    // object's traits/params arrays is the documented residual;
    // object replacement and note mutation are caught.
    function battlerParamSignatureInto(battler, paramId, out) {
        out.length = 0;
        return battlerParamSignatureAppend(battler, paramId, out);
    }
    // Append form for composite signatures (dirty-field battler
    // facts validate mhp/mmp/can-attack inputs in one pass).
    function battlerParamSignatureAppend(battler, paramId, out) {
        if (!battler) return out;
        out.push(battler, battler._actorId || 0,
            battler._enemyId || 0, battler._level || 0,
            battler._classId || 0);
        out.push((battler._actorId &&
            typeof $dataActors !== 'undefined') ?
            $dataActors[battler._actorId] : null);
        out.push((battler._enemyId &&
            typeof $dataEnemies !== 'undefined') ?
            $dataEnemies[battler._enemyId] : null);
        out.push((battler._classId &&
            typeof $dataClasses !== 'undefined') ?
            $dataClasses[battler._classId] : null);
        // paramId < 0: common part only; composite signatures
        // append the per-parameter paramPlus/buff pairs for
        // every parameter they validate in one pass.
        out.push(paramId >= 0 && Array.isArray(battler._paramPlus) ?
            battler._paramPlus[paramId] : null);
        out.push(paramId >= 0 && Array.isArray(battler._buffs) ?
            battler._buffs[paramId] : null);
        var states = battler._states;
        if (Array.isArray(states)) {
            out.push(states.length);
            for (var i = 0; i < states.length; i++) {
                out.push(states[i]);
                out.push(typeof $dataStates !== 'undefined' ?
                    $dataStates[states[i]] : null);
            }
        } else {
            out.push(-1);
        }
        var equips = battler._equips;
        if (Array.isArray(equips)) {
            out.push(equips.length);
            for (var e = 0; e < equips.length; e++) {
                var equip = equips[e];
                out.push(equip ? equip._dataClass : null);
                out.push(equip ? equip._itemId : null);
                var item = null;
                if (equip && equip._itemId > 0) {
                    if (equip._dataClass === 'weapon' &&
                            typeof $dataWeapons !== 'undefined') {
                        item = $dataWeapons[equip._itemId];
                    } else if (equip._dataClass === 'armor' &&
                            typeof $dataArmors !== 'undefined') {
                        item = $dataArmors[equip._itemId];
                    } else if (equip._dataClass === 'item' &&
                            typeof $dataItems !== 'undefined') {
                        item = $dataItems[equip._itemId];
                    }
                }
                out.push(item || null);
            }
        } else {
            out.push(-1);
        }
        var turns = battler._svStatusTurns;
        out.push(turns ? (turns.haste || 0) : 0);
        out.push(turns ? (turns.slow || 0) : 0);
        var order = battler._svStatusOrder;
        out.push(Array.isArray(order) ?
            order.indexOf('haste') : -1);
        out.push(Array.isArray(order) ?
            order.indexOf('slow') : -1);
        if (window.RelicGridCore &&
                RelicGridCore.stateEpoch &&
                RelicGridCore.dataEpoch) {
            out.push(RelicGridCore.stateEpoch(battler));
            out.push(RelicGridCore.dataEpoch());
        } else {
            out.push(-1, -1);
        }
        return out;
    }
    function signatureEquals(a, b) {
        if (!a || !b || a.length !== b.length) return false;
        for (var i = 0; i < a.length; i++) {
            if (a[i] !== b[i]) return false;
        }
        return true;
    }

    // Basic attack actions carry no skillId; resolve the attack
    // skill (default 1) so preset tags on Ataque fire in battle.
    function actionSkillId(action, attacker) {
        if (!action) return 0;
        if (action.skillId) return action.skillId;
        if (action.type === 'attack')
            return (attacker && attacker.attackSkillId)
                ? attacker.attackSkillId() : 1;
        return 0;
    }
    function isMagicalSkillAction(action, attacker) {
        var skillId = actionSkillId(action, attacker);
        if (!skillId) return false;
        if (typeof $dataSkills === 'undefined' || !$dataSkills[skillId]) return false;
        var entry = parsedNoteEntry($dataSkills[skillId]);
        if (!entry.magicalReady) {
            entry.magical = /\$magical\b/i.test(
                parsedNoteText(entry));
            entry.magicalReady = true;
        }
        return entry.magical;
    }

    // Element for the magical_cast shard ring on $magical skills.
    // Reads $element:<name> first, then shorthand $fire/$water/... flags.
    // No element tag: arcane default. No preset-wide element tint.
    var MAGICAL_ELEMENTS = {
        fire: true, water: true, air: true, earth: true, physical: true
    };
    function magicalCastElement(action, attacker) {
        var elSkillId = actionSkillId(action, attacker);
        var skill = (elSkillId &&
            typeof $dataSkills !== 'undefined') ?
            $dataSkills[elSkillId] : null;
        if (!skill) return '';
        var named = noteElementName(skill);
        if (named && MAGICAL_ELEMENTS[named]) return named;
        return noteShorthandElement(skill, false);
    }

    // Battler frame center in screen space, derived from the
    // sprite anchor: battler anchor is (0.5, 1) feet-based, so
    // center sits half a frame above sprite y; deriving from the
    // anchor makes either side (party scale 1, troop
    // svScale/mirror) center identically.
    function battlerFrameCenter(spr) {
        var fh = (spr._frame && spr._frame.height)
            ? spr._frame.height : (spr.height || 96);
        var fw = (spr._frame && spr._frame.width)
            ? spr._frame.width : (spr.width || fh);
        var dispH = fh * ((spr.scale && spr.scale.y) || 1);
        var dispW = fw * ((spr.scale && spr.scale.x) || 1);
        var anchorX = (spr.anchor && isFinite(spr.anchor.x))
            ? spr.anchor.x : 0.5;
        var anchorY = (spr.anchor && isFinite(spr.anchor.y))
            ? spr.anchor.y : 1;
        return {
            x: spr.x + (0.5 - anchorX) * dispW,
            y: spr.y + (0.5 - anchorY) * dispH
        };
    }

    // magical_cast alongside the 'casting' row: hexagram behind the
    // caster sprite, MP motes above it, element on the shard ring. This
    // and $helix_rise/$beam_sequence/$tri_slash/$holy_wings below are the only automatic skill particle
    // hookups (OP order); the general skill/status detachment
    // otherwise stands.
    function spawnMagicalCastFx(scene, attacker, attackerSpr, action) {
        if (!attacker || !attackerSpr) return;
        if (!window.ParticlePresets || !window.ParticlePresets.spawn) return;
        var center = battlerFrameCenter(attackerSpr);
        var cx = center.x;
        var cy = center.y;
        var element = magicalCastElement(action, attacker);
        window.ParticlePresets.spawn('magical_cast', cx, cy, {
            battler: attacker,
            space: 'screen',
            element: element
        });
    }

    // Preset hookup tags ($helix_rise/$beam_sequence/$tri_slash/$holy_wings)
    // and $multihit read the action's database note: skill note,
    // item note, or the basic-attack skill note (attack actions
    // carry no skillId). Items are first-class: a tagged item
    // spawns the preset and splits by $multihit like a skill.
    function actionNoteDbObj(action, attacker) {
        if (!action) return null;
        if (action.type === 'item') {
            return (action.itemId && typeof $dataItems !== 'undefined')
                ? ($dataItems[action.itemId] || null) : null;
        }
        if (action.type === 'skill') {
            return (action.skillId && typeof $dataSkills !== 'undefined')
                ? ($dataSkills[action.skillId] || null) : null;
        }
        if (action.type === 'attack') {
            var atkSkillId = actionSkillId(action, attacker);
            return (atkSkillId && typeof $dataSkills !== 'undefined')
                ? ($dataSkills[atkSkillId] || null) : null;
        }
        return null;
    }

    var EMPTY_PRESET_TAGS = Object.freeze({
        dbObj: null, helix: false, beam: false, tri: false,
        holy: false, pixieBeneficialDash: false,
        pixieFireDash: false, pixieChainHeal: false,
        pixieRevive: false, pixiePrismaticBarrage: false,
        beamMalformed: false
    });
    function actionPresetTags(action, attacker) {
        var dbObj = actionNoteDbObj(action, attacker);
        if (!dbObj) return EMPTY_PRESET_TAGS;
        var entry = parsedNoteEntry(dbObj);
        if (entry.presetTags) return entry.presetTags;
        var note = parsedNoteText(entry);
        entry.presetTags = Object.freeze({
            dbObj: dbObj,
            helix: /\$helix_rise(?![\w])/i.test(note),
            beam: /\$beam_sequence(?![\w])/i.test(note),
            tri: /\$tri_slash(?![\w])/i.test(note),
            holy: /\$holy_wings(?![\w])/i.test(note),
            pixieBeneficialDash:
                /\$pixie_beneficial_dash(?![\w])/i.test(note),
            pixieFireDash:
                /\$pixie_fire_dash(?![\w])/i.test(note),
            pixieChainHeal:
                /\$pixie_chain_heal(?![\w])/i.test(note),
            pixieRevive:
                /\$pixie_revive(?![\w])/i.test(note),
            pixiePrismaticBarrage:
                /\$pixie_prismatic_barrage(?![\w])/i.test(note),
            // $beam_sequence takes no argument; a colon suffix is
            // an authoring error (warned once in _beginAction).
            beamMalformed: /\$beam_sequence\s*:/i.test(note)
        });
        return entry.presetTags;
    }

    // Pixie presentation tags are authoritative: an untagged Pixie
    // skill uses its database animation only. The selected Pixie
    // element is supplied by PixieAI on the action, so authors do
    // not need $element merely to color the dash/tail; an explicit
    // $element:<name> remains an override. Fallback skill 32 has
    // no selected element and therefore uses neutral presentation.
    function pixieActionPreset(action, attacker) {
        if (!attacker || !attacker._isPixie || !action) return null;
        var tags = actionPresetTags(action, attacker);
        var dbObj = tags.dbObj;
        if (!dbObj) return null;
        var entry = parsedNoteEntry(dbObj);
        if (!entry.pixieNames) {
            var names = [];
            if (tags.pixiePrismaticBarrage) {
                names.push('pixie_prismatic_barrage');
            }
            if (tags.pixieRevive) names.push('pixie_revive');
            if (tags.pixieChainHeal) names.push('pixie_chain_heal');
            if (tags.pixieFireDash) names.push('pixie_fire_dash');
            if (tags.pixieBeneficialDash) {
                names.push('pixie_beneficial_dash');
            }
            entry.pixieNames = Object.freeze(names);
        }
        var presetNames = entry.pixieNames;
        if (!presetNames.length) return null;
        var actionElement = (action._pixieElement === 'fire' ||
            action._pixieElement === 'water' ||
            action._pixieElement === 'earth') ?
            action._pixieElement : '';
        var cached = entry.pixieByElement[actionElement];
        if (cached) return cached;
        var element = '';
        var named = noteElementName(dbObj);
        if (named === 'fire' || named === 'water' ||
                named === 'earth' || named === 'none') {
            element = named;
        }
        if (!element && actionElement) element = actionElement;
        if (!element) {
            element = presetNames[0] === 'pixie_revive' ? 'earth' :
                presetNames[0] === 'pixie_chain_heal' ? 'water' :
                presetNames[0] === 'pixie_fire_dash' ||
                presetNames[0] === 'pixie_prismatic_barrage' ?
                'fire' : 'none';
        }
        cached = Object.freeze({
            name: presetNames[0],
            element: element,
            tags: presetNames,
            dbObj: dbObj
        });
        entry.pixieByElement[actionElement] = cached;
        return cached;
    }

    // Default $multihit splits synthesized in _beginAction when a
    // preset tag has no valid authored $multihit, so resolution
    // lands on the preset hit frames instead of frame 0.
    // $multihit frames scale x4 into game frames (kept per OP
    // order) and may be fractional: trigger = round(frame * 4),
    // so 2.5 lands at 10f. Beam hits 10/24/38/52/66, tri_slash
    // 12/36/60, holy_wings 54/96, helix 120.
    var PRESET_PRESENTATION_FRAMES = {
        helix: 216,
        beam: 106,
        tri: 80,
        holy: 150
    };
    var PRESET_DEFAULT_MULTIHIT = {
        helix: [[30, 1]],
        beam: [[2.5, 0.2], [6, 0.2], [9.5, 0.2], [13, 0.2],
               [16.5, 0.2]],
        tri: [[3, 0.34], [9, 0.33], [15, 0.33]],
        holy: [[13.5, 0.5], [24, 0.5]]
    };
    function presetDefaultEntries(presetName) {
        var spec = PRESET_DEFAULT_MULTIHIT[presetName] || [];
        var entries = [];
        for (var i = 0; i < spec.length; i++) {
            entries.push({
                animFrame: spec[i][0],
                multiplier: spec[i][1],
                hitIndex: i
            });
        }
        return entries.length ? entries : null;
    }
    function multihitTriggerFrame(entry, frameStep) {
        return Math.max(0,
            Math.round(entry.animFrame * (frameStep || 4)));
    }

    // Beam tint by element, palette tints matching the
    // magical_cast shard ring (ParticlePresets MC_SHARDS).
    // Element source: $element:<name> / shorthand flag in the
    // note first, then database damage.elementId (System
    // elements 1 Fisico, 2 Fogo, 3 Gelo, 4 Trovao, 5 agua,
    // 6 Terra, 7 Vento, 8 Luz, 9 Escuridao; -1 normal attack),
    // else arcane.
    var BEAM_ELEMENT_TINTS = {
        fire: 0xef7d57, water: 0x3b5dc9, earth: 0x38b764,
        air: 0x94b0c2, physical: 0x566c86, arcane: 0x5d275d
    };
    var BEAM_ELEMENT_ALIASES = {
        ice: 'water', lightning: 'air', thunder: 'air',
        wind: 'air', holy: 'arcane', light: 'arcane',
        shadow: 'arcane', dark: 'arcane'
    };
    var BEAM_ELEMENT_ID_KEYS = {
        1: 'physical', 2: 'fire', 3: 'water', 4: 'air',
        5: 'water', 6: 'earth', 7: 'air', 8: 'arcane',
        9: 'arcane'
    };
    function beamElementTint(action, attacker) {
        var dbObj = actionNoteDbObj(action, attacker);
        var named = dbObj ? noteElementName(dbObj) : '';
        if (named) {
            if (BEAM_ELEMENT_TINTS[named] != null)
                return BEAM_ELEMENT_TINTS[named];
            if (BEAM_ELEMENT_ALIASES[named])
                return BEAM_ELEMENT_TINTS[BEAM_ELEMENT_ALIASES[named]];
        }
        var shorthand = dbObj ?
            noteShorthandElement(dbObj, true) : '';
        if (shorthand) return BEAM_ELEMENT_TINTS[shorthand];
        var elementId = (dbObj && dbObj.damage)
            ? dbObj.damage.elementId : 0;
        if (elementId === -1) return BEAM_ELEMENT_TINTS.physical;
        var key = BEAM_ELEMENT_ID_KEYS[elementId];
        return key ? BEAM_ELEMENT_TINTS[key]
                   : BEAM_ELEMENT_TINTS.arcane;
    }

    // Secondary feedback (visible-body anchors inside commonly
    // 128x128 battler frames): impact sparks
    // + recoil on damaging hits, guard spark on guarded hits, heal
    // motes on HP heal/revive. Element tint from beam palette;
    // physical reads white/yellow. Silent: existing SE pairing.
    function secondaryOptOut(action, attacker, tag) {
        var dbObj = actionNoteDbObj(action, attacker);
        return noteObjectFlag(dbObj, 'nosecondaryfx') ||
            noteObjectFlag(dbObj, tag);
    }
    function battlerChestPoint(scene, battler) {
        var spr = scene && scene._spriteFor ?
            scene._spriteFor(battler) : null;
        if (!spr) return null;
        // 128x128 is frame size, not body size: resolve chest and
        // effect scale from visible alpha bounds (DoctrineCore).
        var b = window.DoctrineCore && DoctrineCore.anchor ?
            DoctrineCore.anchor.battlerBounds(spr) : null;
        if (!b) {
            var c = battlerFrameCenter(spr);
            return {sprite:spr, x:c.x, y:c.y, scale:1,
                bodyWidth:72, bodyHeight:96};
        }
        return {sprite:spr,
            x:b.centerX + (spr._recoilOffsetX || 0),
            y:b.chestY + (spr._recoilOffsetY || 0),
            scale:b.contentScale,
            bodyWidth:b.width, bodyHeight:b.height,
            feetY:b.feetY + (spr._recoilOffsetY || 0)};
    }
    function spawnImpactSecondary(scene, attacker, target, style,
            hitIndex, totalHits, action, hitElement) {
        if (!target || !window.ParticlePresets) return;
        var pt = battlerChestPoint(scene, target);
        if (!pt) return;
        var atkSpr = attacker && scene._spriteFor ?
            scene._spriteFor(attacker) : null;
        var dir = atkSpr && atkSpr.x > pt.x ? -1 : 1;
        if (attacker === target) dir = target.isActor && target.isActor() ? -1 : 1;
        var hits = Math.max(1, Number(totalHits) || 1);
        var idx = Math.max(0, Number(hitIndex) || 0);
        var damp = hits > 1 ?
            Math.max(0.45, Math.pow(0.82, Math.min(idx, 6))) : 1;
        var crit = style === 'crit';
        var guarded = !!((target.isGuard && target.isGuard()) ||
            target._guarding);
        if (guarded) {
            if (!secondaryOptOut(action, attacker, 'noguardspark')) {
                window.ParticlePresets.spawn('guard_spark',
                    pt.x, pt.y, {space:'screen', direction:dir,
                        scale:pt.scale, intensity:damp,
                        bodyWidth:pt.bodyWidth,
                        bodyHeight:pt.bodyHeight,
                        tint:0x73eff7, audio:false});
            }
        } else if (!secondaryOptOut(action, attacker, 'noimpactfx')) {
            var tint = hitElement && BEAM_ELEMENT_TINTS[hitElement] != null
                ? BEAM_ELEMENT_TINTS[hitElement]
                : beamElementTint(action, attacker);
            if (tint === BEAM_ELEMENT_TINTS.physical) tint = 0xffcd75;
            window.ParticlePresets.spawn('impact_spark',
                pt.x, pt.y, {space:'screen', direction:dir,
                    scale:pt.scale, intensity:damp, crit:crit,
                    bodyWidth:pt.bodyWidth,
                    bodyHeight:pt.bodyHeight,
                    tint:tint, audio:false});
        }
        if (!secondaryOptOut(action, attacker, 'norecoil') &&
                pt.sprite.recoilDamage) {
            var amp = (crit ? 9 : guarded ? 3.5 : 6) * damp;
            if (hits > 1 && idx >= hits - 1) amp *= 1.18;
            pt.sprite.recoilDamage(dir, amp, crit ? 22 : 18);
        }
    }
    function spawnHealSecondary(scene, target, hitIndex, totalHits, action, attacker) {
        if (!target || !window.ParticlePresets) return;
        if (secondaryOptOut(action, attacker, 'nohealmotes')) return;
        var pt = battlerChestPoint(scene, target);
        if (!pt) return;
        var hits = Math.max(1, Number(totalHits) || 1);
        var idx = Math.max(0, Number(hitIndex) || 0);
        var damp = hits > 1 ?
            Math.max(0.55, Math.pow(0.85, Math.min(idx, 6))) : 1;
        window.ParticlePresets.spawn('heal_motes', pt.x,
            pt.feetY - pt.bodyHeight * 0.18,
            {space:'screen', scale:pt.scale, intensity:damp,
                bodyWidth:pt.bodyWidth, bodyHeight:pt.bodyHeight,
                audio:false});
    }

    // HP drain (damage type 5): red/purple motes fly from the
    // drained target to the attacker; the green healed number
    // is delayed until its mote arrives. Multihits spawn exactly
    // one immediate mote per draining hit. Returns arrival
    // delay in frames, or 0 when the preset is opted out /
    // unavailable so the number shows immediately.
    function spawnDrainHealthSecondary(scene, attacker, target,
            hitIndex, totalHits, action) {
        if (!attacker || !target || !window.ParticlePresets ||
                !window.ParticlePresets.spawn) return 0;
        if (secondaryOptOut(action, attacker, 'nodrainhealth')) {
            return 0;
        }
        var from = battlerChestPoint(scene, target);
        var to = battlerChestPoint(scene, attacker);
        if (!from || !to) return 0;
        var hits = Math.max(1, Number(totalHits) || 1);
        var handle = window.ParticlePresets.spawn('drain_health',
            from.x, from.y,
            {space:'screen', scale:from.scale, intensity:1,
                moteCount:hits > 1 ? 1 : 4,
                bodyWidth:from.bodyWidth,
                bodyHeight:from.bodyHeight,
                targetX:to.x, targetY:to.y, audio:false});
        return handle && handle.arrivalFrame ?
            Math.max(0, Math.round(handle.arrivalFrame)) : 0;
    }

    // helix_rise on each target of a $helix_rise action: base
    // center at the target sprite's feet (anchor 0.5,1, so
    // sprite x/y is the feet point on both sides), screen space.
    // Called from _beginAction once targets are normalized, so
    // all-target actions spawn one helix per target (deduped)
    // and a $magical+$helix_rise skill fires the helix after the
    // cast resolves, at execution. Shared clock (Model 1):
    // _beginAction resets _multiHitElapsedFrames to 0 in the
    // same call that spawns the helix, so preset age and
    // multihit elapsed share frame zero.
    function spawnHelixRiseFx(scene, action, targets) {
        if (!scene || !targets || !targets.length) return;
        if (!window.ParticlePresets || !window.ParticlePresets.spawn) return;
        var seen = [];
        for (var i = 0; i < targets.length; i++) {
            var target = targets[i];
            if (!target || seen.indexOf(target) >= 0) continue;
            seen.push(target);
            if (target.hasFled && target.hasFled()) continue;
            var spr = scene._spriteFor ? scene._spriteFor(target) : null;
            if (!spr) continue;
            var bounds = window.DoctrineCore && DoctrineCore.anchor ?
                DoctrineCore.anchor.battlerBounds(spr) : null;
            window.ParticlePresets.spawn('helix_rise', spr.x, spr.y, {
                space: 'screen',
                absorbX: bounds ? bounds.centerX : spr.x,
                absorbY: bounds ? bounds.centerY : spr.y - 64
            });
        }
    }

    // beam_sequence from caster to each target of a
    // $beam_sequence action: battler endpoints are live-tracked
    // by the preset and height-aware (42% down from sprite top,
    // near frame center), screen space. Called from _beginAction
    // once targets are normalized, so all-target actions spawn
    // one sequence per target (deduped; random-scope duplicate
    // targets still take duplicate damage) and a
    // $magical+$beam_sequence skill fires the beams after the
    // cast resolves, at execution. Shared clock with $multihit
    // (Model 1): default beams hit at frames 10/24/38/52/66
    // from spawn. Audio only on the first successfully spawned
    // sequence (N80); tint from the action element.
    function spawnBeamSequenceFx(scene, attacker, action, targets) {
        if (!scene || !attacker || !targets || !targets.length) return;
        if (!window.ParticlePresets || !window.ParticlePresets.spawn) return;
        var seen = [];
        var spawned = 0;
        var tint = beamElementTint(action, attacker);
        for (var i = 0; i < targets.length; i++) {
            var target = targets[i];
            if (!target || seen.indexOf(target) >= 0) continue;
            seen.push(target);
            if (target.hasFled && target.hasFled()) continue;
            var handle = window.ParticlePresets.spawn('beam_sequence', 0, 0, {
                battler: attacker,
                targetBattler: target,
                space: 'screen',
                tint: tint,
                audio: spawned === 0
            });
            if (handle) spawned++;
            // N81: retain the handle per target so the sequence
            // stops when that target dies or flees mid-sequence
            // instead of firing every bolt into the corpse.
            // wasAlive guards revive-style spawns on an already
            // dead target: those are not stopped for being dead.
            if (handle) {
                if (!Array.isArray(scene._beamSequenceHandles))
                    scene._beamSequenceHandles = [];
                scene._beamSequenceHandles.push({
                    target: target,
                    handle: handle,
                    wasAlive: !!(target.isAlive && target.isAlive())
                });
            }
        }
    }

    // N81: polled every battle frame from Scene_Battle.update.
    // Stops a retained beam_sequence whose target died or fled
    // after being alive; prunes finished/stopped handles.
    function updateBeamSequenceHandles(scene) {
        var list = scene && scene._beamSequenceHandles;
        if (!Array.isArray(list) || !list.length) return;
        for (var i = list.length - 1; i >= 0; i--) {
            var entry = list[i];
            var target = entry.target;
            var handle = entry.handle;
            if (!handle || !handle.active) {
                list.splice(i, 1);
                continue;
            }
            var alive = !!(target && target.isAlive && target.isAlive());
            if (alive) entry.wasAlive = true;
            var fled = !!(target && target.hasFled && target.hasFled());
            if (entry.wasAlive && (!alive || fled)) {
                if (typeof handle.stop === 'function') handle.stop();
                list.splice(i, 1);
            }
        }
    }

    // tri_slash at each target of a $tri_slash action: spawn
    // center is the target sprite's frame center (anchor-derived,
    // same resolution as magical_cast), screen space. Called
    // from _beginAction once targets are normalized, so
    // all-target actions spawn one sequence per target (deduped,
    // fled targets skipped) and a $magical+$tri_slash skill
    // fires the slashes after the cast resolves, at execution.
    // Shared clock with $multihit (Model 1): default hits land
    // at frames 12/36/60 from spawn. battler: target anchors
    // the preset to the moving battler (N88); center coords are
    // the spawn-frame fallback.
    function spawnTriSlashFx(scene, action, targets) {
        if (!scene || !targets || !targets.length) return;
        if (!window.ParticlePresets || !window.ParticlePresets.spawn) return;
        var seen = [];
        for (var i = 0; i < targets.length; i++) {
            var target = targets[i];
            if (!target || seen.indexOf(target) >= 0) continue;
            seen.push(target);
            if (target.hasFled && target.hasFled()) continue;
            var spr = scene._spriteFor ? scene._spriteFor(target) : null;
            if (!spr) continue;
            var center = battlerFrameCenter(spr);
            window.ParticlePresets.spawn('tri_slash', center.x, center.y, {
                battler: target,
                space: 'screen'
            });
        }
    }

    // holy_wings at each target of a $holy_wings action: base
    // center at the target sprite's feet (wings unfold above),
    // screen space, anchored/tracked via battler: target.
    // All-target spawns one per target (deduped, fled skipped);
    // audio only on the first spawned sequence. Shared clock
    // with $multihit (Model 1): hits 54/96.
    function spawnHolyWingsFx(scene, action, targets) {
        if (!scene || !targets || !targets.length) return;
        if (!window.ParticlePresets || !window.ParticlePresets.spawn) return;
        var seen = [];
        var spawned = 0;
        for (var i = 0; i < targets.length; i++) {
            var target = targets[i];
            if (!target || seen.indexOf(target) >= 0) continue;
            seen.push(target);
            if (target.hasFled && target.hasFled()) continue;
            var spr = scene._spriteFor ? scene._spriteFor(target) : null;
            if (!spr) continue;
            var handle = window.ParticlePresets.spawn('holy_wings',
                spr.x, spr.y, {
                    battler: target,
                    space: 'screen',
                    audio: spawned === 0
                });
            if (handle) spawned++;
        }
    }

    function getBattlerDataObj(battler) {
        if (!battler) return null;
        if (battler.isEnemy && battler.isEnemy() &&
                typeof $dataEnemies !== 'undefined') {
            return $dataEnemies[battler._enemyId] || null;
        }
        if (battler.isActor && battler.isActor() &&
                typeof $dataActors !== 'undefined') {
            return $dataActors[battler._actorId] || null;
        }
        return null;
    }
    function getBattlerNoteRaw(battler) {
        var data = getBattlerDataObj(battler);
        return data ? (data.note || '') : '';
    }

    // $attack:<skillId>: basic attack command swap. Actor note sets
    // the actor default; a slotted relic with the same tag overrides
    // it (RelicGridCore enforces one slotted $attack relic). Party
    // actors only; counter, forced/confusion and enemy attacks keep
    // skill 1. Invalid/missing ids fall through to the next source,
    // finally skill 1.
    function parseAttackTagSkillId(note) {
        var m = normalizeNoteText(note).match(/\$attack:\s*(\d+)/i);
        if (!m) return 0;
        var id = Math.floor(Number(m[1]));
        return (id > 0 && isFinite(id)) ? id : 0;
    }
    function validSkillId(id) {
        return !!(id > 0 && typeof $dataSkills !== 'undefined' && $dataSkills[id]);
    }
    function resolveBasicAttackSkillId(actor) {
        if (!actor || !actor.isActor || !actor.isActor()) return 1;
        if (window.RelicGridCore &&
                typeof RelicGridCore.getAttackSkillOverride === 'function') {
            var relicId = RelicGridCore.getAttackSkillOverride(actor);
            if (validSkillId(relicId)) return relicId;
        }
        var actorData = getBattlerDataObj(actor);
        var actorEntry = parsedNoteEntry(actorData);
        var actorId = 0;
        if (actorEntry) {
            if (!actorEntry.attackSkillReady) {
                actorEntry.attackSkillId =
                    parseAttackTagSkillId(
                        parsedNoteText(actorEntry));
                actorEntry.attackSkillReady = true;
            }
            actorId = actorEntry.attackSkillId;
        }
        if (validSkillId(actorId)) return actorId;
        return 1;
    }
    function getBasicAttackSkill(actor) {
        var id = resolveBasicAttackSkillId(actor);
        return (typeof $dataSkills !== 'undefined' && $dataSkills[id]) || null;
    }
    function isBasicAttackEnabled(actor, knownSkill) {
        var skill = knownSkill !== undefined ? knownSkill :
            getBasicAttackSkill(actor);
        if (!actor || !skill) return false;
        if (!actor.isAlive || !actor.isAlive()) return false;
        if (actor.isSkillWtypeOk && !actor.isSkillWtypeOk(skill)) return false;
        if (actor.isSkillSealed && actor.isSkillSealed(skill.id)) return false;
        if (actor.isSkillTypeSealed && actor.isSkillTypeSealed(skill.stypeId)) return false;
        if ((actor.mp || 0) < (skill.mpCost || 0)) return false;
        var tpCost = getSkillTpCost(skill);
        var groupTp = ($gameParty && $gameParty.groupTp) ? $gameParty.groupTp() : 0;
        if (groupTp < tpCost) return false;
        return skillScopeHasTargets(actor, skill);
    }
    // Basic command becomes a skill action carrying the resolved
    // skill, so scope, costs, damage, $melee/$magical and preset
    // hooks ($tri_slash etc.) all read the override skill. Costs
    // deduct at target confirm (BattleTarget) like other skills.
    function makeBasicAttackAction(actor) {
        var skill = getBasicAttackSkill(actor);
        var skillId = skill ? skill.id : 1;
        return {
            type: 'skill',
            skillId: skillId,
            mpCost: skill ? (skill.mpCost || 0) : 0,
            tpCost: skill ? getSkillTpCost(skill) : 0,
            basicAttack: true,
            source: 'action'
        };
    }

    function getBattlerNoteValue(battler, tag, defaultValue) {
        return noteObjectNumber(getBattlerDataObj(battler),
            tag, defaultValue);
    }

    function counterStanceOfState(st) {
        if (!st || !st.note) return null;
        var entry = parsedNoteEntry(st);
        if (entry.counterStanceReady &&
                (!entry.counterStance ||
                 entry.counterStance.stateId === st.id)) {
            return entry.counterStance;
        }
        var m = parsedNoteText(entry).match(
            /\$counter:\s*(full|partial)(?:\s*,\s*(\d+))?/i);
        entry.counterStance = m ? Object.freeze({
            mode: String(m[1]).toLowerCase(),
            skillId: (m[2] != null && Number(m[2]) > 0) ?
                Number(m[2]) : null,
            stateId: st.id
        }) : null;
        entry.counterStanceReady = true;
        return entry.counterStance;
    }
    function getCounterStanceForBattler(battler) {
        if (!battler) return null;
        if (Array.isArray(battler._states) &&
                typeof $dataStates !== 'undefined') {
            for (var i = 0; i < battler._states.length; i++) {
                var stance = counterStanceOfState(
                    $dataStates[battler._states[i]]);
                if (stance) return stance;
            }
            return null;
        }
        if (typeof battler.states !== 'function') return null;
        var states = battler.states();
        if (!Array.isArray(states)) return null;
        for (var j = 0; j < states.length; j++) {
            var fallback = counterStanceOfState(states[j]);
            if (fallback) return fallback;
        }
        return null;
    }

    function areSameSideBattlers(a, b) {
        if (!a || !b) return false;
        var aActor = !!(a.isActor && a.isActor());
        var bActor = !!(b.isActor && b.isActor());
        return aActor === bActor;
    }

    function getHitRate(attacker, target) {
        var override = getBattlerNoteValue(attacker, 'hitrate', null);
        if (override != null) return Math.max(0, Math.min(1, override / 100));
        return Math.max(0, Math.min(1, attacker.hit - target.eva));
    }

    function getCritRate(attacker) {
        var override = getBattlerNoteValue(attacker, 'critrate', null);
        if (override != null) return Math.max(0, Math.min(1, override / 100));
        return BASE_CRIT_RATE;
    }

    function rollDamageStyle(attacker, target) {
        if (window.BattleEngine && BattleEngine.forceStyle) return BattleEngine.forceStyle;
        if (window.BattleStatus && BattleStatus.getForcedDamageStyle) {
            var statusForced = BattleStatus.getForcedDamageStyle(attacker);
            if (statusForced) return statusForced;
        }
        var hitRate  = getHitRate(attacker, target);
        var critRate = getCritRate(attacker);
        var roll = Math.random();
        if (roll < critRate) return 'crit';
        if (roll < hitRate)  return 'hit';
        return 'graze';
    }

    function styleMultiplier(style) {
        if (style === 'crit')  return 1.25;
        if (style === 'graze') return 0.75;
        return 1.0;
    }

    // MAJOR-18 authoritative TP cost: $lb:N = N*333 group TP; otherwise
    // the database tpCost field (the value BattleSubMenu displayed and
    // checked; execution previously ignored it). No current skill sets
    // tpCost without $lb, so current costs are unchanged.
    function getSkillTpCost(skill) {
        if (!skill) return 0;
        if (skill.note) {
            var entry = parsedNoteEntry(skill);
            if (!entry.lbReady) {
                var m = parsedNoteText(entry).match(
                    /\$lb:([123])(?![0-9])/i);
                entry.lb = m ? Number(m[1]) : 0;
                if (!m && /\$lb:/i.test(parsedNoteText(entry))) {
                    console.warn('[BattleEngine] Invalid $lb tag on skill ' +
                        (skill.id || '?') + ' "' + (skill.name || '') +
                        '"; expected $lb:1, $lb:2, or $lb:3.');
                }
                entry.lbReady = true;
            }
            if (entry.lb) return entry.lb * 333;
        }
        return Math.max(0, Math.floor(Number(skill.tpCost) || 0));
    }

    function normalizeElementName(raw) {
        var e = String(raw || '').toLowerCase().trim();
        if (ELEMENT_GRADIENTS[e]) return e;
        return 'physical';
    }

    var ELEMENT_IDS = {
        physical: 1, fire: 2, water: 5, earth: 6, air: 7
    };
    function parseBaseElements(note) {
        note = normalizeNoteText(note);
        var out = [];
        var re = /\$element:\s*([a-z]+)/gi;
        var m;
        while ((m = re.exec(note)) !== null) {
            var e = normalizeElementName(m[1]);
            if (out.indexOf(e) < 0) out.push(e);
        }
        if (!out.length) {
            var names = ['fire', 'water', 'earth', 'air', 'physical'];
            for (var i = 0; i < names.length; i++) {
                if (new RegExp('\\$' + names[i] + '(?![\\w:])', 'i')
                        .test(note)) out.push(names[i]);
            }
        }
        return out.length ? out : ['physical'];
    }
    function parseNoteElements(note) {
        note = normalizeNoteText(note);
        var out = [];
        var mh = note.match(/\$multihit:\s*\[([\s\S]*?)\]/i);
        var hasExplicit = false;
        if (mh) {
            var parts = mh[1].split(',');
            for (var i = 0; i < parts.length; i++) {
                var segs = parts[i].split(':');
                if (segs.length > 2 && segs[2].trim()) {
                    hasExplicit = true;
                    var e = normalizeElementName(segs[2]);
                    if (out.indexOf(e) < 0) out.push(e);
                }
            }
        }
        var base = parseBaseElements(note);
        for (var j = 0; j < base.length; j++) {
            if (out.indexOf(base[j]) < 0) out.push(base[j]);
        }
        // A lone physical base is inheritance, not a second element
        // beside explicit elemental hits.
        if (hasExplicit && out.length > 1) {
            var explicitPhysical = /:[ \t]*physical\b/i.test(mh[1]);
            if (!explicitPhysical) {
                var pi = out.indexOf('physical');
                if (pi >= 0) out.splice(pi, 1);
            }
        }
        return out;
    }
    var PHYSICAL_ELEMENTS = Object.freeze(['physical']);
    function baseElementsOf(obj) {
        var entry = parsedNoteEntry(obj);
        if (!entry) return PHYSICAL_ELEMENTS;
        if (!entry.baseElements) {
            entry.baseElements = Object.freeze(
                parseBaseElements(parsedNoteText(entry)));
        }
        return entry.baseElements;
    }
    function getObjectElements(obj) {
        var entry = parsedNoteEntry(obj);
        if (!entry) return PHYSICAL_ELEMENTS;
        if (!entry.elements) {
            entry.elements = Object.freeze(
                parseNoteElements(parsedNoteText(entry)));
        }
        return entry.elements;
    }
    function getSkillElements(skill) { return getObjectElements(skill); }
    function getItemElements(item) { return getObjectElements(item); }
    function getSkillElement(skill) {
        return baseElementsOf(skill)[0];
    }
    function getItemElement(item) {
        return baseElementsOf(item)[0];
    }
    function getBattlerAttackElement(battler) {
        return baseElementsOf(getBattlerDataObj(battler))[0];
    }

    // MAJOR-18 authoritative Special classification (BattleSubMenu menu
    // grouping semantics): $special tag, $lb:N tag, or skill type 2.
    function isSpecialSkill(skill) {
        if (!skill) return false;
        if (skill.note) {
            var entry = parsedNoteEntry(skill);
            if (!entry.specialReady) {
                var note = parsedNoteText(entry);
                entry.specialNote =
                    /\$special\b/i.test(note) ||
                    /\$lb:[123](?![0-9])/i.test(note);
                entry.specialReady = true;
            }
            if (entry.specialNote) return true;
        }
        return skill.stypeId === 2;
    }

    // MAJOR-15 authoritative skill-enabled check for battle menus:
    // scope target pool must be non-empty, MP and group TP both payable
    // (both are deducted at target confirm), occasion/wtype/seal rules.
    // Actor TP is not a second currency: group TP is the TP source.
    function skillScopeHasTargets(actor, skill) {
        if (!actor || !skill) return false;
        var scope = skill.scope != null ? skill.scope : 1;
        if (scope === 0 || scope === 11) return true;
        var isActor = !!(actor.isActor && actor.isActor());
        var allies = isActor ? battleMembersRef() :
            troopMembersRef();
        var foes = isActor ? troopMembersRef() :
            battleMembersRef();
        var i;
        if (scope === 9 || scope === 10) {
            for (i = 0; i < allies.length; i++) {
                if (allies[i] && allies[i].isDead() &&
                        (!allies[i].hasFled || !allies[i].hasFled())) return true;
            }
            return false;
        }
        var pool = (scope >= 7 && scope <= 8) ? allies : foes;
        for (i = 0; i < pool.length; i++) {
            if (pool[i] && pool[i].isAlive() &&
                    (!pool[i].hasFled || !pool[i].hasFled())) return true;
        }
        return false;
    }

    function isSkillEnabledInBattle(actor, skill) {
        if (!actor || !skill) return false;
        if (!actor.isAlive || !actor.isAlive()) return false;
        if (skill.occasion !== 0 && skill.occasion !== 1) return false;
        if (actor.isSkillWtypeOk && !actor.isSkillWtypeOk(skill)) return false;
        if (actor.isSkillSealed && actor.isSkillSealed(skill.id)) return false;
        if (actor.isSkillTypeSealed && actor.isSkillTypeSealed(skill.stypeId)) return false;
        if ((actor.mp || 0) < (skill.mpCost || 0)) return false;
        var tpCost = getSkillTpCost(skill);
        var groupTp = ($gameParty && $gameParty.groupTp) ? $gameParty.groupTp() : 0;
        if (groupTp < tpCost) return false;
        return skillScopeHasTargets(actor, skill);
    }

    function getActionDatabaseObject(action, attacker) {
        if (!action) return null;
        if (action.type === 'skill' && action.skillId && typeof $dataSkills !== 'undefined') {
            return $dataSkills[action.skillId] || null;
        }
        if (action.type === 'item' && action.itemId && typeof $dataItems !== 'undefined') {
            return $dataItems[action.itemId] || null;
        }
        if (typeof $dataSkills !== 'undefined') {
            var atkSkillId = (attacker && attacker.attackSkillId) ? attacker.attackSkillId() : 1;
            return $dataSkills[atkSkillId] || null;
        }
        return null;
    }

    function getActionScope(action, attacker) {
        var obj = getActionDatabaseObject(action, attacker);
        return obj ? (obj.scope != null ? obj.scope : 1) : 1;
    }

    function isAllTargetScope(scope) {
        return scope === 2 || scope === 8 || scope === 10;
    }

    function isAllyTargetScope(scope) {
        return scope === 7 || scope === 8 || scope === 9 || scope === 10 || scope === 11;
    }

    function getActionCategory(action, attacker) {
        if (action && (action.type === 'flee' || action.type === 'escape')) return 'flee';
        var obj = getActionDatabaseObject(action, attacker);
        var dmgType = (obj && obj.damage) ? obj.damage.type : 1;
        var scope = obj ? (obj.scope != null ? obj.scope : 1) : 1;
        if ((scope === 9 || scope === 10) && dmgType === 3) return 'revive';
        if (dmgType === 3 || dmgType === 4) return 'heal';
        if (dmgType === 0 && isAllyTargetScope(scope)) return 'buff';
        return 'damage';
    }

    function getActionAnimationId(action, attacker) {
        var obj = getActionDatabaseObject(action, attacker);
        var animId = obj ? obj.animationId : -1;
        if (animId < 0 && attacker && attacker.attackAnimationId) {
            animId = attacker.attackAnimationId();
        }
        if (!animId || animId <= 0) {
            return DEFAULT_ATTACK_ANIM_ID;
        }
        return animId;
    }

    function getAnimationFrameStep() {
        return 4;
    }

    function getActionHitStopOverride(action, attacker) {
        var dbObj = getActionDatabaseObject(action, attacker);
        if (!dbObj || !dbObj.note) return undefined;
        var entry = parsedNoteEntry(dbObj);
        if (!entry.hitStopReady) {
            var note = parsedNoteText(entry);
            if (/\$nohitstop\b/i.test(note)) {
                entry.hitStop = 0;
            } else {
                var m = note.match(/\$hitstop:\s*(\d+)/i);
                entry.hitStop = m ? Math.max(0, Math.min(
                    HITSTOP_MAX_FRAMES, Number(m[1]))) :
                    undefined;
            }
            entry.hitStopReady = true;
        }
        return entry.hitStop;
    }

    function restoreMapAudioAfterBattle() {
        if (typeof AudioManager === 'undefined') return;
        if (AudioManager.stopMe) AudioManager.stopMe();
        if (AudioManager.stopBgm) AudioManager.stopBgm();
        if (AudioManager.stopBgs) AudioManager.stopBgs();

        var mapBgm = BattleManager._mapBgm;
        if ((!mapBgm || !mapBgm.name) && typeof $dataMap !== 'undefined' && $dataMap && $dataMap.bgm && $dataMap.bgm.name) {
            mapBgm = $dataMap.bgm;
        }
        if (mapBgm && mapBgm.name && AudioManager.playBgm) {
            AudioManager.playBgm({
                name: mapBgm.name,
                volume: mapBgm.volume != null ? mapBgm.volume : 90,
                pitch: mapBgm.pitch != null ? mapBgm.pitch : 100,
                pan: mapBgm.pan != null ? mapBgm.pan : 0
            }, mapBgm.pos || 0);
        }
        if (BattleManager._mapBgs && BattleManager._mapBgs.name && AudioManager.playBgs) {
            AudioManager.playBgs(BattleManager._mapBgs, BattleManager._mapBgs.pos || 0);
        }
    }

    Game_BattlerBase.prototype.isUndead = function() {
        return noteObjectFlag(getBattlerDataObj(this), 'undead');
    };

    Game_BattlerBase.prototype.hasFled = function() {
        return !!this._fled;
    };

    Game_BattlerBase.prototype.isActiveCombatant = function() {
        return this.isAlive() && !this.hasFled();
    };

    Game_BattlerBase.prototype.battleTurnCount = function() {
        return this._battleTurnCount || 0;
    };

    Game_BattlerBase.prototype.incrementBattleTurnCount = function() {
        this._battleTurnCount = (this._battleTurnCount || 0) + 1;
        return this._battleTurnCount;
    };

    Game_BattlerBase.prototype.resetBattleTurnCount = function() {
        this._battleTurnCount = 0;
    };

    Game_BattlerBase.prototype.hasUsedItemThisTurn = function() {
        return !!this._itemUsedThisTurn;
    };

    Game_BattlerBase.prototype.resetTurnItemFlag = function() {
        this._itemUsedThisTurn = false;
    };

    function computeStandardEscapeSuccess(runnerAgi, opponentAgi, escapeBonus) {
        if (BattleManager._escapeRatio == null) {
            var partyAgi = Math.max(1, runnerAgi || 1);
            var troopAgi = Math.max(1, opponentAgi || 1);
            var ratio = (0.5 * partyAgi) / troopAgi;
            var bonus = Number(escapeBonus != null ? escapeBonus : (BattleManager._escapeBonus || 0));
            BattleManager._escapeRatio = Math.max(0.1, Math.min(0.95, ratio + bonus));
        }
        var ok = Math.random() < BattleManager._escapeRatio;
        if (!ok) {
            BattleManager._escapeRatio = Math.min(0.95, BattleManager._escapeRatio + 0.1);
        }
        return ok;
    }

    Game_Actor.prototype.fleeBattle = function() {
        var partyAgi = ($gameParty && $gameParty.agility) ? $gameParty.agility() : (this.agi || 1);
        var troopAgi = ($gameTroop && $gameTroop.agility) ? $gameTroop.agility() : 1;
        return computeStandardEscapeSuccess(partyAgi, troopAgi, BattleManager._escapeBonus || 0);
    };

    Game_Enemy.prototype.fleeBattle = function() {
        if (this._fled) return true;
        var enemyAgi = this.agi || 1;
        var partyAgi = ($gameParty && $gameParty.agility) ? $gameParty.agility() : 1;
        var chance = Math.max(0.15, Math.min(0.9, (0.5 * enemyAgi) / Math.max(1, partyAgi) + 0.25));
        if (Math.random() > chance) {
            return false;
        }
        this._fled = true;
        this._charge = 0;
        this.clearStates();
        return true;
    };

    var _Game_Enemy_isAlive = Game_Enemy.prototype.isAlive;
    Game_Enemy.prototype.isAlive = function() {
        if (this._fled) return false;
        return _Game_Enemy_isAlive.call(this);
    };

    var _Game_Enemy_exp = Game_Enemy.prototype.exp;
    Game_Enemy.prototype.exp = function() {
        if (this._fled) return 0;
        return _Game_Enemy_exp.call(this);
    };

    var _Game_Enemy_gold = Game_Enemy.prototype.gold;
    Game_Enemy.prototype.gold = function() {
        if (this._fled) return 0;
        return _Game_Enemy_gold.call(this);
    };

    var _Game_Enemy_makeDropItems = Game_Enemy.prototype.makeDropItems;
    Game_Enemy.prototype.makeDropItems = function() {
        if (this._fled) return [];
        return _Game_Enemy_makeDropItems.call(this);
    };

    function svNoteFacts(dataObj) {
        var entry = parsedNoteEntry(dataObj);
        if (!entry) {
            return { svName: null, svScale: 1, svPos: null,
                svMirror: false, svRows: null, svCols: null };
        }
        if (!entry.svReady) {
            var posStr = noteObjectValue(dataObj, 'svpos');
            var pos = null;
            if (posStr) {
                var parts = posStr.split(',');
                if (parts.length === 2 &&
                        !isNaN(Number(parts[0])) &&
                        !isNaN(Number(parts[1]))) {
                    pos = Object.freeze({
                        x: Number(parts[0]),
                        y: Number(parts[1])
                    });
                }
            }
            var scaleRaw = noteObjectValue(dataObj, 'svscale');
            var scale = Number(scaleRaw);
            if (scaleRaw != null && scaleRaw !== '' &&
                    !(isFinite(scale) && scale > 0)) {
                console.warn('[BattleEngine] Invalid $svscale:' +
                    scaleRaw + ' on "' + (dataObj.name || '?') +
                    '"; using scale 1.');
            }
            entry.sv = Object.freeze({
                svName: noteObjectValue(dataObj, 'sv'),
                svScale: (isFinite(scale) && scale > 0) ?
                    scale : 1,
                svPos: pos,
                svMirror: noteObjectFlag(dataObj, 'svmirror'),
                svRows: Number(noteObjectValue(
                    dataObj, 'svrows') || 0) || null,
                svCols: Number(noteObjectValue(
                    dataObj, 'svcols') || 0) || null
            });
            entry.svReady = true;
        }
        return entry.sv;
    }
    Game_Enemy.prototype._ensureSvCache = function() {
        var dataObj = this.enemy ? this.enemy() : null;
        var note = dataObj ? dataObj.note : null;
        if (this._svCache && this._svCacheObj === dataObj &&
                this._svCacheNote === note) {
            return;
        }
        this._svCacheObj = dataObj;
        this._svCacheNote = note;
        this._svCache = svNoteFacts(dataObj);
    };
    Game_Enemy.prototype.svSpriteName = function() { this._ensureSvCache(); return this._svCache.svName; };
    Game_Enemy.prototype.svScale      = function() { this._ensureSvCache(); return this._svCache.svScale; };
    Game_Enemy.prototype.svCustomPos  = function() { this._ensureSvCache(); return this._svCache.svPos; };
    Game_Enemy.prototype.svMirror     = function() { this._ensureSvCache(); return this._svCache.svMirror; };
    Game_Enemy.prototype.svRows       = function() { this._ensureSvCache(); return this._svCache.svRows; };
    Game_Enemy.prototype.svCols       = function() { this._ensureSvCache(); return this._svCache.svCols; };

    Game_Actor.prototype._ensureSvCache = function() {
        var dataObj = (typeof $dataActors !== 'undefined') ?
            $dataActors[this._actorId] : null;
        var note = dataObj ? dataObj.note : null;
        if (this._svCache && this._svCacheObj === dataObj &&
                this._svCacheNote === note) {
            return;
        }
        this._svCacheObj = dataObj;
        this._svCacheNote = note;
        this._svCache = svNoteFacts(dataObj);
    };
    Game_Actor.prototype.svRows = function() { this._ensureSvCache(); return this._svCache.svRows; };
    Game_Actor.prototype.svCols = function() { this._ensureSvCache(); return this._svCache.svCols; };

    Game_Party.prototype.groupTp = function() { return this._groupTp || 0; };
    Game_Party.prototype.gainGroupTp = function(n) {
        this._groupTp = Math.max(0, Math.min(999, (this._groupTp || 0) + n));
    };
    Game_Party.prototype.resetGroupTp = function() { this._groupTp = 0; };

    // Formation slots are stored by actor ID so a later FormationSubView can
    // rearrange heroes without depending on party order. Slot #1 is the
    // rightmost battle position; higher slots move left. The default
    // three-hero assignment in battle-member order is therefore [3, 2, 1].
    // Formation normalization cache (audit item 20, C2):
    // normalization formerly rebuilt maps on every slot /
    // presentation query, and formationMembers() re-normalized
    // once per slot. The cache validates by member identity
    // plus the source slot value for each member, so roster
    // changes and in-place _formationByActorId edits both
    // invalidate (the stored source becomes the normalized
    // map, so validation compares against normalized values);
    // setFormation replaces the source and is picked up by
    // the same signature. formation() and
    // formationMembers() return copies; internal readers use
    // the cached arrays without mutating them.
    Game_Party.prototype._formationCacheValid = function(
            members, source) {
        var cache = this._formationCache;
        if (!cache || cache.members.length !== members.length) {
            return false;
        }
        for (var i = 0; i < members.length; i++) {
            if (cache.members[i] !== members[i] ||
                    cache.normalized[members[i].actorId()] !==
                        source[members[i].actorId()]) {
                return false;
            }
        }
        return true;
    };
    Game_Party.prototype._normalizeFormation = function() {
        var members = cachedBattleMembers(this);
        var total = members.length;
        var source = this._formationByActorId || {};
        if (this._formationCacheValid(members, source)) {
            if (this._formationByActorId !==
                    this._formationCache.normalized) {
                this._formationByActorId =
                    this._formationCache.normalized;
            }
            return this._formationCache.normalized;
        }
        var normalized = {};
        var usedSlots = {};
        var i;
        var actorId;
        var slot;

        for (i = 0; i < members.length; i++) {
            actorId = members[i].actorId();
            slot = Number(source[actorId]);
            if (slot >= 1 && slot <= total && Math.floor(slot) === slot &&
                    !usedSlots[slot]) {
                normalized[actorId] = slot;
                usedSlots[slot] = true;
            }
        }

        for (i = 0; i < members.length; i++) {
            actorId = members[i].actorId();
            if (normalized[actorId]) continue;
            slot = total - i;
            if (usedSlots[slot]) {
                slot = 1;
                while (slot <= total && usedSlots[slot]) slot++;
            }
            if (slot <= total) {
                normalized[actorId] = slot;
                usedSlots[slot] = true;
            }
        }

        var slots = [];
        var ordered = [];
        for (i = 0; i < members.length; i++) {
            slots.push(normalized[members[i].actorId()]);
        }
        for (slot = 1; slot <= total; slot++) {
            var found = null;
            for (i = 0; i < members.length; i++) {
                if (normalized[members[i].actorId()] === slot) {
                    found = members[i];
                    break;
                }
            }
            ordered.push(found);
        }
        this._formationCache = {
            members: members.slice(),
            normalized: normalized,
            slots: slots,
            ordered: ordered
        };
        this._formationByActorId = normalized;
        return normalized;
    };

    Game_Party.prototype.formation = function() {
        this._normalizeFormation();
        return this._formationCache.slots.slice();
    };

    Game_Party.prototype.setFormation = function(slots) {
        var members = cachedBattleMembers(this);
        if (!Array.isArray(slots) || slots.length !== members.length) {
            return false;
        }
        var usedSlots = {};
        var next = {};
        for (var i = 0; i < members.length; i++) {
            var slot = Number(slots[i]);
            if (slot < 1 || slot > members.length ||
                    Math.floor(slot) !== slot || usedSlots[slot]) {
                return false;
            }
            usedSlots[slot] = true;
            next[members[i].actorId()] = slot;
        }
        this._formationByActorId = next;
        return true;
    };

    Game_Party.prototype.formationSlotFor = function(actor) {
        if (!actor) return null;
        var actorId = (typeof actor === 'number') ? actor : actor.actorId();
        var slotsByActorId = this._normalizeFormation();
        return slotsByActorId[actorId] || null;
    };

    Game_Party.prototype.actorAtFormationSlot = function(slot) {
        this._normalizeFormation();
        var ordered = this._formationCache.ordered;
        var index = Number(slot) - 1;
        return (index >= 0 && index < ordered.length &&
                Math.floor(index) === index) ?
            ordered[index] : null;
    };

    Game_Party.prototype.formationMembers = function() {
        this._normalizeFormation();
        return this._formationCache.ordered.slice();
    };
    // Internal no-copy formation order for the selector.
    Game_Party.prototype.formationMembersRef = function() {
        this._normalizeFormation();
        return this._formationCache.ordered;
    };

    var _Game_Actor_gainHp = Game_Actor.prototype.gainHp;
    Game_Actor.prototype.gainHp = function(value) {
        var before = this._hp;
        _Game_Actor_gainHp.call(this, value);
        var healed = this._hp - before;
        if (healed > 0 && typeof Scene_Battle === 'function' &&
            SceneManager._scene instanceof Scene_Battle) {
            $gameParty.gainGroupTp(1);
        }
    };

    var _Game_Interpreter_pluginCommand = Game_Interpreter.prototype.pluginCommand;
    Game_Interpreter.prototype.pluginCommand = function(command, args) {
        _Game_Interpreter_pluginCommand.call(this, command, args);
        var cmd = String(command).toLowerCase();
        if (cmd !== 'settp' && cmd !== 'tp') return;
        var v = String(args[0] || '').toLowerCase();
        var points = 0;
        if (v === 'full' || v === '3') points = 999;
        else if (v === '1') points = 333;
        else if (v === '2') points = 666;
        else points = Math.max(0, Math.min(999, Number(v) || 0));

        $gameParty._pendingStartTp = points;
        if (typeof Scene_Battle === 'function' && SceneManager._scene instanceof Scene_Battle) {
            $gameParty._groupTp = points;
        }
    };

    var _cachedScreenScale = { w: 0, h: 0, sx: 1, sy: 1 };
    function getScreenScale() {
        var gw = Graphics.width || 960;
        var gh = Graphics.height || 540;
        if (_cachedScreenScale.w !== gw || _cachedScreenScale.h !== gh) {
            _cachedScreenScale.w = gw;
            _cachedScreenScale.h = gh;
            _cachedScreenScale.sx = gw / 960;
            _cachedScreenScale.sy = gh / 540;
        }
        return _cachedScreenScale;
    }

    var _formationKeysCache = [];
    function formationTableKeys(table) {
        for (var i = 0; i < _formationKeysCache.length; i++) {
            var entry = _formationKeysCache[i];
            if (entry.table === table &&
                    entry.keyCount ===
                        Object.keys(table).length) {
                return entry.keys;
            }
        }
        var keys = Object.keys(table).map(Number)
            .sort(function(a, b) { return a - b; });
        _formationKeysCache.push({
            table: table, keys: keys,
            keyCount: Object.keys(table).length
        });
        if (_formationKeysCache.length > 4) {
            _formationKeysCache.shift();
        }
        return keys;
    }
    function formationPos(isActor, index, total, isPixie) {
        if (isActor && isPixie &&
                PARTY_FORMATIONS.pixie) {
            var psc = getScreenScale();
            return {
                x: Math.round(PARTY_FORMATIONS.pixie[0] * psc.sx),
                y: Math.round(PARTY_FORMATIONS.pixie[1] * psc.sy)
            };
        }
        var table = isActor ? PARTY_FORMATIONS : ENEMY_FORMATIONS;
        var count = Math.max(1, total || 1);
        var row = table[count];
        if (!row) {
            var keys = formationTableKeys(table);
            for (var k = keys.length - 1; k >= 0; k--) {
                if (table[keys[k]] && index < table[keys[k]].length) {
                    row = table[keys[k]];
                    break;
                }
            }
        }
        var basePt = (row && row[index])
            ? { x: row[index][0], y: row[index][1] }
            : (isActor
                ? { x: 215 - (index % 2) * 20, y: 245 + index * 52 }
                : { x: 715 + (index % 2) * 20, y: 245 + index * 52 });

        var sc = getScreenScale();
        return {
            x: Math.round(basePt.x * sc.sx),
            y: Math.round(basePt.y * sc.sy)
        };
    }

    function BattleCTB() { this.initialize.apply(this, arguments); }
    BattleCTB.prototype.initialize = function() {
        this._battlers = [];
        this._active = null;
        this._rateValues = [];
        this._rateSignatures = [];
        this._rateScratch = [];
        this._rosterPartyRef = null;
        this._rosterTroopRef = null;
        this._rosterTroopSnapshot = [];
        this._rosterPixie = null;
        this._rosterReady = false;
    };

    function battleRoster() {
        var roster = battleMembersRef().concat(troopMembersRef());
        if (window.PixieBattle && PixieBattle.isActive()) {
            roster.push(PixieBattle.battler());
        }
        return roster;
    }

    BattleCTB.prototype.setup = function() {
        this._battlers = battleRoster();
        for (var i = 0; i < this._battlers.length; i++) {
            var b = this._battlers[i];
            b._charge = 0;
            b._fled = false;
            b._battleTurnCount = 0;
            b._itemUsedThisTurn = false;
            b._chargeJitter = 1 + (Math.random() - 0.5) * 0.3;
        }
        this._active = null;
        this._rateValues.length = 0;
        this._rateSignatures.length = 0;
        this._snapshotRoster();
        markQueueRankDirty();
    };

    // Roster reconciliation (audit item 19, C1/C2/C3): the
    // roster was rebuilt (battleMembers map/slice/filter +
    // concat + Pixie filter checks) and indexOf-scanned every
    // charge frame. Reconcile only when the party roster
    // reference, troop identity/elements, or Pixie presence
    // changes; validation is scalar identity comparison.
    BattleCTB.prototype._snapshotRoster = function() {
        this._rosterPartyRef = battleMembersRef();
        this._rosterTroopRef = troopMembersRef();
        this._rosterTroopSnapshot =
            this._rosterTroopRef.slice();
        this._rosterPixie = (window.PixieBattle &&
            PixieBattle.isActive()) ?
            PixieBattle.battler() : null;
        this._rosterReady = true;
    };
    BattleCTB.prototype._reconcileRoster = function() {
        var partyRef = battleMembersRef();
        var troopRef = troopMembersRef();
        var pixie = (window.PixieBattle &&
            PixieBattle.isActive()) ?
            PixieBattle.battler() : null;
        if (this._rosterReady &&
                this._rosterPartyRef === partyRef &&
                this._rosterTroopRef === troopRef &&
                this._rosterPixie === pixie &&
                this._rosterTroopSnapshot.length ===
                    troopRef.length) {
            var same = true;
            for (var i = 0; i < troopRef.length; i++) {
                if (this._rosterTroopSnapshot[i] !==
                        troopRef[i]) {
                    same = false;
                    break;
                }
            }
            if (same) return;
        }
        var lists = [partyRef, troopRef];
        for (var l = 0; l < lists.length; l++) {
            for (var j = 0; j < lists[l].length; j++) {
                this._registerBattler(lists[l][j]);
            }
        }
        if (pixie) this._registerBattler(pixie);
        this._rosterPartyRef = partyRef;
        this._rosterTroopRef = troopRef;
        this._rosterTroopSnapshot = troopRef.slice();
        this._rosterPixie = pixie;
        this._rosterReady = true;
    };
    BattleCTB.prototype._registerBattler = function(battler) {
        if (!battler || this._battlers.indexOf(battler) >= 0) {
            return;
        }
        battler._charge = battler._charge || 0;
        battler._fled = !!battler._fled;
        battler._battleTurnCount =
            battler._battleTurnCount || 0;
        battler._itemUsedThisTurn = false;
        battler._chargeJitter = battler._chargeJitter || 1;
        this._battlers.push(battler);
        markQueueRankDirty();
    };

    // Charge rate cache (audit item 19): AGI trait chains (and
    // Pixie's party-average filter/average) ran per battler
    // per frame. Rate is cached per roster slot and validated
    // by battlerParamSignatureInto scalars plus jitter; Pixie
    // validates through PixieBattle's speed epoch. Any speed
    // input change (buff, state, equipment, level, relic
    // epoch, haste/slow) recomputes on the next frame.
    BattleCTB.prototype.chargeRate = function(battler, index) {
        if (index == null) {
            index = this._battlers.indexOf(battler);
        }
        var jitter = battler._chargeJitter || 1;
        if (index < 0) {
            return (battler.agi / CTB_CHARGE_BASE) * jitter;
        }
        var scratch = this._rateScratch;
        if (battler._isPixie && window.PixieBattle &&
                PixieBattle.speedEpoch) {
            scratch.length = 0;
            scratch.push(battler, PixieBattle.speedEpoch(),
                jitter);
        } else {
            battlerParamSignatureInto(battler, 6, scratch);
            scratch.push(jitter);
        }
        if (signatureEquals(scratch,
                this._rateSignatures[index])) {
            return this._rateValues[index];
        }
        var rate = (battler.agi / CTB_CHARGE_BASE) * jitter;
        this._rateSignatures[index] = scratch.slice();
        this._rateValues[index] = rate;
        return rate;
    };

    BattleCTB.prototype.update = function() {
        this._reconcileRoster();
        if (this._active) {
            if (!this._active.isActiveCombatant || !this._active.isActiveCombatant()) {
                this.consume(this._active);
            } else {
                return this._active;
            }
        }
        var ready = null;
        for (var i = 0; i < this._battlers.length; i++) {
            var b = this._battlers[i];
            if (!b.isActiveCombatant || !b.isActiveCombatant()) {
                if (b._charge) {
                    markQueueRankDirty();
                    b._charge = 0;
                }
                continue;
            }
            b._charge = Math.min(1.0,
                (b._charge || 0) + this.chargeRate(b, i));
            if (b._charge >= 1.0 && !ready) ready = b;
        }
        if (ready) {
            this._active = ready;
            markQueueRankDirty();
            if (ready._itemUsedThisTurn) {
                ready._itemUsedThisTurn = false;
            }
            if (ready.incrementBattleTurnCount) {
                ready.incrementBattleTurnCount();
            }
        }
        return this._active;
    };

    BattleCTB.prototype.consume = function(battler) {
        if (battler) {
            if (battler._charge) battler._charge = 0;
            if (battler._itemUsedThisTurn) {
                battler._itemUsedThisTurn = false;
            }
            markQueueRankDirty();
        }
        if (this._active === battler) this._active = null;
    };

    BattleCTB.prototype.chargeOf = function(battler) {
        return battler._charge || 0;
    };

    var _BM_setup = BattleManager.setup;
    BattleManager.setup = function(troopId, canEscape, canLose) {
        if (this.saveBgmAndBgs) this.saveBgmAndBgs();
        _BM_setup.call(this, troopId, canEscape, canLose);
        this._ctb = new BattleCTB();
        this._escapeRatio = null;
        this._escapeBonus = 0;
    };
    Object.defineProperty(BattleManager, 'ctb', {
        get: function() { return this._ctb; },
        configurable: true
    });

    BattleManager.comboState = function() {
        if (window.BattleDamage && typeof window.BattleDamage.comboState === 'function') {
            var s = window.BattleDamage.comboState();
            if (s) {
                return {
                    total: typeof s.totalDamage === 'number' ? s.totalDamage : (s.total || 0),
                    totalDamage: typeof s.totalDamage === 'number' ? s.totalDamage : (s.total || 0),
                    hits: s.hits || 0,
                    active: !!s.active
                };
            }
        }
        return { total: 0, totalDamage: 0, hits: 0, active: false };
    };

    BattleManager._announcement = { name: '', action: '', timer: 0 };

    BattleManager.currentBattler = function() {
        var scene = SceneManager._scene;
        return (scene && scene._currentBattler) || null;
    };
    BattleManager.announce = function(name, action) {
        this._announcement.name = name;
        this._announcement.action = action;
        this._announcement.timer = ANNOUNCEMENT_FRAMES;
    };
    BattleManager.announcement = function() { return this._announcement; };
    BattleManager.updateAnnouncement = function() {
        if (this._announcement.timer > 0) this._announcement.timer--;
    };

    BattleManager._introRevealDone = true;
    BattleManager.isIntroRevealDone = function() {
        return this._introRevealDone !== false;
    };
    BattleManager.setIntroRevealDone = function(done) {
        this._introRevealDone = !!done;
    };

    BattleManager.startBattle = function() {
        this._phase = 'start';
        this._escapeRatio = null;
        this._escapeBonus = 0;
        $gameSystem.onBattleStart();
        $gameParty.onBattleStart();
        $gameTroop.onBattleStart();
        $gameParty.resetGroupTp();
        if ($gameParty._pendingStartTp) {
            $gameParty._groupTp = Math.min(999, $gameParty._pendingStartTp);
            $gameParty._pendingStartTp = 0;
        }
        if (window.BattleDamage && BattleDamage.resetCombo) {
            BattleDamage.resetCombo();
        }
        if (!this._ctb) this._ctb = new BattleCTB();
        this._ctb.setup();
    };

    BattleManager.isBusy = function() { return false; };

    function BattleField() { this.initialize.apply(this, arguments); }
    BattleField.prototype = Object.create(Sprite.prototype);
    BattleField.prototype.constructor = BattleField;

    BattleField.prototype.initialize = function() {
        Sprite.prototype.initialize.call(this);
        this.x = 0;
        this.y = 0;
        this.scale.x = 1;
        this.scale.y = 1;
    };

    BattleField.prototype.update = function() {
        Sprite.prototype.update.call(this);
    };

    function Sprite_BattlerSV() { this.initialize.apply(this, arguments); }
    Sprite_BattlerSV.prototype = Object.create(Sprite.prototype);
    Sprite_BattlerSV.prototype.constructor = Sprite_BattlerSV;

    Sprite_BattlerSV.prototype.initialize = function(battler, isEnemy) {
        this._animationSprites = [];
        Sprite.prototype.initialize.call(this);
        this._battler = battler;
        this._isEnemy = isEnemy;
        this._frameCount = Math.floor(Math.random() * IDLE_FRAME_DURATION);
        this._pattern = 0;
        this._row = 1;
        this._flashTimer = 0;
        this._shakeTimer = 0;
        this._shakeDuration = DAMAGE_SHAKE_DURATION;
        this._shakeIntensity = DAMAGE_SHAKE_INTENSITY;
        this._shakeOffsetX = 0;
        this._shakeOffsetY = 0;
        this._dashOffsetX = 0;
        this._dashOffsetY = 0;
        this._recoilTimer = 0;
        this._recoilDuration = 18;
        this._recoilAmp = 0;
        this._recoilDir = 1;
        this._recoilOffsetX = 0;
        this._recoilOffsetY = 0;
        this._cachedFrameSize = null;
        this._lastFrameKey = '';
        this.anchor.x = 0.5;
        this.anchor.y = 1;
        this._loadBitmap();
        this._setupPosition();
    };

    Sprite_BattlerSV.prototype._spriteName = function() {
        if (this._isEnemy) return this._battler.svSpriteName();
        return this._battler.battlerName();
    };

    Sprite_BattlerSV.prototype._loadBitmap = function() {
        var name = this._spriteName();
        if (!name) {
            this._usePlaceholder = true;
            this._drawPlaceholder();
            return;
        }
        this.bitmap = ImageManager.loadSvActor(name);
        if (this._isEnemy) {
            var s = this._battler.svScale();
            var flip = this._battler.svMirror() ? 1 : FLIP_ENEMY;
            this._baseScaleX = s * flip;
            this._baseScaleY = s;
        } else {
            this._baseScaleX = FLIP_PARTY;
            this._baseScaleY = 1;
        }
        this.scale.x = this._baseScaleX;
        this.scale.y = this._baseScaleY;
    };

    Sprite_BattlerSV.prototype._computeFrameSize = function() {
        if (!this.bitmap || !this.bitmap.isReady()) return null;
        if (this._cachedFrameSize) return this._cachedFrameSize;
        var w = this.bitmap.width, h = this.bitmap.height;
        if (w === 0 || h === 0) return null;
        var cols = (this._battler.svCols ? this._battler.svCols() : null) || 9;
        var rows = (this._battler.svRows ? this._battler.svRows() : null);
        if (!rows) rows = Math.round((h / w) * cols);
        rows = Math.max(1, Math.min(24, rows));
        this._cachedFrameSize = { fw: w / cols, fh: h / rows };
        return this._cachedFrameSize;
    };

    Sprite_BattlerSV.prototype._updateFrame = function() {
        if (!this.bitmap || !this.bitmap.isReady() || this._usePlaceholder) return;
        var fs = this._computeFrameSize();
        if (!fs) return;
        var key = this._pattern + ':' + this._row + ':' + fs.fw + ':' + fs.fh;
        if (this._lastFrameKey === key) return;
        this._lastFrameKey = key;
        this.setFrame(this._pattern * fs.fw, this._row * fs.fh, fs.fw, fs.fh);
    };

    Sprite_BattlerSV.prototype._setupPosition = function() {
        var pos = null;
        if (this._isEnemy) pos = this._battler.svCustomPos();
        if (pos) { this.x = this._targetX = pos.x; this.y = this._targetY = pos.y; return; }
        var p;
        if (this._isEnemy) {
            p = formationPos(false, this._battler.index(), troopMembersRef().length);
        } else {
            var formationSlot = ($gameParty && $gameParty.formationSlotFor)
                ? $gameParty.formationSlotFor(this._battler)
                : null;
            var formationIndex = formationSlot
                ? formationSlot - 1
                : this._battler.index();
            p = formationPos(
                true,
                formationIndex,
                battleMembersRef().length
            );
        }
        this.x = this._targetX = p.x;
        this.y = this._targetY = p.y;
    };

    Sprite_BattlerSV.prototype.flashDamage = function() {
        this._flashTimer = 15;
    };

    Sprite_BattlerSV.prototype.shakeDamage = function(intensity, duration) {
        this._shakeIntensity = intensity != null ? intensity : DAMAGE_SHAKE_INTENSITY;
        this._shakeDuration = duration != null ? duration : DAMAGE_SHAKE_DURATION;
        this._shakeTimer = this._shakeDuration;
    };

    Sprite_BattlerSV.prototype.recoilDamage = function(dir, amp, duration) {
        this._recoilDir = Number(dir) < 0 ? -1 : 1;
        this._recoilAmp = Math.max(0, Number(amp) || 0);
        this._recoilDuration = Math.max(8,
            Math.round(Number(duration) || 18));
        this._recoilTimer = this._recoilDuration;
    };

    Sprite_BattlerSV.prototype.hideForFlee = function() {
        this.visible = false;
        this.opacity = 0;
        this._flashTimer = 0;
        this._shakeTimer = 0;
    };

    Sprite_BattlerSV.prototype.update = function() {
        Sprite.prototype.update.call(this);
        if (this._battler && this._battler.hasFled && this._battler.hasFled()) {
            if (this.visible) this.visible = false;
            if (this.opacity !== 0) this.opacity = 0;
            return;
        }
        if (!this._battler.isDead()) {
            this._updateFrame();
            this._frameCount++;
            if (this._frameCount >= IDLE_FRAME_DURATION) {
                this._frameCount = 0;
                this._pattern = (this._pattern + 1) % 3;
            }
        }

        if (this._baseScaleX != null) {
            if (this.scale.x !== this._baseScaleX) {
                this.scale.x = this._baseScaleX;
            }
            if (this.scale.y !== this._baseScaleY) {
                this.scale.y = this._baseScaleY;
            }
        }

        var dashDone = this._updateDashFx ? this._updateDashFx() : false;

        var basePosX = this._targetX + (this._dashOffsetX || 0);
        var basePosY = this._targetY + (this._dashOffsetY || 0);

        if (this._shakeTimer > 0) {
            this._shakeTimer--;
            var progress = this._shakeDuration > 0 ? (this._shakeTimer / this._shakeDuration) : 0;
            var amp = this._shakeIntensity * progress;
            this._shakeOffsetX = Math.sin(this._shakeTimer * 2.4) * amp;
            this._shakeOffsetY = Math.cos(this._shakeTimer * 3.1) * (amp * 0.35);
        } else if (this._shakeOffsetX || this._shakeOffsetY) {
            this._shakeOffsetX = 0;
            this._shakeOffsetY = 0;
        }

        if (this._recoilTimer > 0) {
            this._recoilTimer--;
            var recoilT = 1 - this._recoilTimer /
                Math.max(1, this._recoilDuration);
            // Fast ease-out knock, smooth ease-in-out settle.
            var recoilCurve = recoilT < 0.28 ?
                1 - Math.pow(1 - recoilT / 0.28, 3) :
                Math.pow(Math.cos((recoilT - 0.28) / 0.72 *
                    Math.PI * 0.5), 1.35);
            this._recoilOffsetX = this._recoilDir *
                this._recoilAmp * recoilCurve;
            this._recoilOffsetY = -1.6 * recoilCurve;
            if (this._recoilTimer <= 0) {
                this._recoilOffsetX = 0;
                this._recoilOffsetY = 0;
                this._recoilAmp = 0;
            }
        } else if (this._recoilOffsetX ||
                this._recoilOffsetY) {
            this._recoilOffsetX = 0;
            this._recoilOffsetY = 0;
        }

        var nextX = basePosX + this._shakeOffsetX +
            this._recoilOffsetX;
        var nextY = basePosY + this._shakeOffsetY +
            this._recoilOffsetY;
        if (this.x !== nextX) this.x = nextX;
        if (this.y !== nextY) this.y = nextY;

        if (this._updateDashEchoes) {
            this._updateDashEchoes(this.x, this.y);
        }

        var nextOpacity = null;
        if (this._dashPhase === 'hidden') {
            nextOpacity = 0;
        } else if (this._dashPhase === 'wipe_out' || this._dashPhase === 'wipe_in' || dashDone) {
            nextOpacity = 255;
        } else if (this._flashTimer > 0) {
            this._flashTimer--;
            nextOpacity = (this._flashTimer % 4 < 2) ? 128 : 255;
        } else if (this._battler.isDead()) {
            nextOpacity = 100;
        } else if (!this._allyDimState || !this._allyDimState.wasDimmed) {
            nextOpacity = 255;
        }
        if (nextOpacity !== null &&
                this.opacity !== nextOpacity) {
            this.opacity = nextOpacity;
        }
    };

    Sprite_BattlerSV.prototype._drawPlaceholder = function() {
        if (this._placeholderBitmap) return;
        var bmp = new Bitmap(120, 160);
        bmp.fillRect(0, 0, 120, 160, 'rgba(161,59,77,0.9)');
        bmp.textColor = '#f4f4f4';
        bmp.fontSize = 14;
        bmp.drawText(this._battler.name(), 0, 60, 120, 20, 'center');
        bmp.fontSize = 10;
        bmp.drawText('(no $sv)', 0, 80, 120, 20, 'center');
        this.bitmap = bmp;
        this._placeholderBitmap = bmp;
    };

    Sprite_BattlerSV.prototype.reviveFromDeath = function() {
        this._deathStarted = false;
        this._deathFinished = false;
        if (this._deathEffect) {
            if (this._deathEffect.parent) this._deathEffect.parent.removeChild(this._deathEffect);
            this._deathEffect._done = true;
            this._deathEffect = null;
        }
        this.opacity = 255;
        this.visible = true;
        if (this.setBlendColor) this.setBlendColor([0, 0, 0, 0]);
        this._flashTimer = 0;
        this._shakeTimer = 0;
        this._shakeOffsetX = 0;
        this._shakeOffsetY = 0;
        this._dashOffsetX = 0;
        this._dashOffsetY = 0;
        this._recoilTimer = 0;
        this._recoilOffsetX = 0;
        this._recoilOffsetY = 0;
        if (this._baseScaleX != null) {
            this.scale.x = this._baseScaleX;
            this.scale.y = this._baseScaleY;
        }
        if (this._allyDimState) {
            this._allyDimState.wasDimmed = false;
            this._allyDimState.factor = 1;
        }
        this.tint = 0xFFFFFF;
    };

    var _enemyActionBmpCache = {};

    function battleHudQueueRank(battler) {
        // Pixie has no visible gauge and never appears in the
        // upcoming-turn diamond queue. Shares the selector's
        // event-dirty ranked cache instead of rebuilding and
        // sorting the roster per call.
        return selectorQueueRank(battler);
    }

    // Enemy action gauge: native sprite 110x13
    // (enemy_action_empty/full), aligned to the eight-heart span.
    // Empty frame retains authored colors; only full fill is
    // tinted by speed state. Fill revealed by horizontal clipping.
    var ENEMY_ACTION_W = ENEMY_ACTION_NATIVE_W;
    var ENEMY_ACTION_H = ENEMY_ACTION_NATIVE_H;
    var ENEMY_ACTION_EMPTY_BMP = ImageManager.loadBitmap(
        ENEMY_ACTION_DIR, ENEMY_ACTION_EMPTY_FILE);
    var ENEMY_ACTION_FULL_BMP = ImageManager.loadBitmap(
        ENEMY_ACTION_DIR, ENEMY_ACTION_FULL_FILE);
    var ENEMY_NUMERALS_BMP = ImageManager.loadBitmap('img/battleui/', 'numerals');
    var _enemyTintCache = {};
    function enemyHexTint(hex) {
        var cached = _enemyTintCache[hex];
        if (cached != null) return cached;
        var tint = parseInt(String(hex).replace('#', ''), 16);
        if (Object.keys(_enemyTintCache).length < 16) {
            _enemyTintCache[hex] = tint;
        }
        return tint;
    }
    var _enemyGaugeBitmapCache = {};

    function enemyActionSpeedState(battler) {
        return selectorEnemyGauge(battler, null).speedState;
    }
    function enemyActionPalette(state) {
        var palettes = window.BattleHUDActionSpeedPalettes || {
            normal: ['#fbdca5', '#f6b544', '#93620b'],
            haste: ['#fbb59e', '#f66433', '#882a0a'],
            slow: ['#d0cef7', '#7573e8', '#2b2a7b']
        };
        return palettes[state] || palettes.normal;
    }

    // Action fill + arrowhead as ONE path in one bitmap pass (same
    // construction as BattleUI drawHudActionFill): no separate tip
    // sprite, no junction seam. Full charge: slanted end edge.


    function enemySolidBitmap(color) {
        var key = 'solid|' + color;
        if (_enemyGaugeBitmapCache[key]) return _enemyGaugeBitmapCache[key];
        var bmp = new Bitmap(1, 1);
        bmp.fillRect(0, 0, 1, 1, color);
        bmp._setDirty();
        _enemyGaugeBitmapCache[key] = bmp;
        return bmp;
    }


    function Sprite_ChargeGauge() { this.initialize.apply(this, arguments); }
    Sprite_ChargeGauge.prototype = Object.create(Sprite.prototype);
    Sprite_ChargeGauge.prototype.constructor = Sprite_ChargeGauge;

    Sprite_ChargeGauge.prototype.initialize = function(battler, battlerSprite) {
        Sprite.prototype.initialize.call(this);
        this._battler = battler;
        this._battlerSprite = battlerSprite;
        this.anchor.x = 0.5;
        this.anchor.y = 0;
        this._barWidth = ENEMY_ACTION_W;
        this._barHeight = ENEMY_ACTION_H;
        this._gaugeFacts = { alive: false, fled: false,
            chargeRatio: 0, speedState: 'normal', queueRank: 0 };
        var initialRatio = this._getTargetRatio();
        this._displayRatio = initialRatio;
        this._lastTargetRatio = initialRatio;
        this._wasFull = initialRatio >= 1.0;
        this._ghostFrom = initialRatio;
        this._ghostTo = initialRatio;
        this._ghostTimer = 0;
        this._flashTimer = 0;
        this._lastQueueRank = -1;
        this._speedState = enemyActionSpeedState(battler);
        this._prevSpeedState = this._speedState;
        this._speedTransition = 0;
        this._actionTipX = -1;

        this._bgSprite = new Sprite(ENEMY_ACTION_EMPTY_BMP);
        this._bgSprite.x = -ENEMY_ACTION_W / 2;
        this.addChild(this._bgSprite);

        this._prevFillSprite = new Sprite(ENEMY_ACTION_FULL_BMP);
        this._prevFillSprite.x = -ENEMY_ACTION_W / 2;
        this._prevFillSprite.visible = false;
        this.addChild(this._prevFillSprite);
        this._fillSprite = new Sprite(ENEMY_ACTION_FULL_BMP);
        this._fillSprite.x = -ENEMY_ACTION_W / 2;
        this._fillSprite.visible = false;
        this.addChild(this._fillSprite);

        this._ghostSprite = new Sprite(enemySolidBitmap('rgba(251,220,165,0.75)'));
        this._ghostSprite.visible = false;
        this.addChild(this._ghostSprite);

        this.addChild(this._prevFillSprite);
        this.addChild(this._fillSprite);
        this.addChild(this._ghostSprite);

        this._flashSprite = new Sprite(enemySolidBitmap('#f4f4f4'));
        this._flashSprite.x = -ENEMY_ACTION_W / 2;
        this._flashSprite.scale.x = ENEMY_ACTION_W;
        this._flashSprite.scale.y = ENEMY_ACTION_H;
        this._flashSprite.visible = false;
        this.addChild(this._flashSprite);

        this._targetTicks = new Sprite(new Bitmap(ENEMY_ACTION_W + 8, ENEMY_ACTION_H + 8));
        this._targetTicks.x = -ENEMY_ACTION_W / 2 - 4;
        this._targetTicks.y = -4;
        this._targetTicks.visible = false;
        this._drawTargetTicks();
        this.addChild(this._targetTicks);

        this._queueSprite = new Sprite(ENEMY_NUMERALS_BMP);
        this._queueSprite.setFrame(0, 0, 24, 24);
        this._queueSprite.visible = false;
        this._queueSprite.x = ENEMY_ACTION_W / 2 + 1;
        this._queueSprite.y = -8;
        this.addChild(this._queueSprite);


    };

    Sprite_ChargeGauge.prototype._drawTargetTicks = function() {
        var bmp = this._targetTicks.bitmap;
        var ctx = bmp._context;
        bmp.clear();
        ctx.save();
        ctx.strokeStyle = '#ec7389';
        ctx.lineWidth = 2;
        function corner(x, y, dx, dy) {
            ctx.beginPath();
            ctx.moveTo(x + dx * 10, y);
            ctx.lineTo(x, y);
            ctx.lineTo(x, y + dy * 6);
            ctx.stroke();
        }
        corner(1, 1, 1, 1);
        corner(ENEMY_ACTION_W + 7, 1, -1, 1);
        corner(1, ENEMY_ACTION_H + 7, 1, -1);
        corner(ENEMY_ACTION_W + 7, ENEMY_ACTION_H + 7, -1, -1);
        ctx.restore();
        bmp._setDirty();
    };

    Sprite_ChargeGauge.prototype._getTargetRatio = function() {
        var facts = selectorEnemyGauge(this._battler,
            this._gaugeFacts);
        return facts.fled ? 0 : facts.chargeRatio;
    };

    Sprite_ChargeGauge.prototype._drawQueuePip = function(rank) {
        if (this._lastQueueRank === rank) return;
        this._lastQueueRank = rank;
        if (rank > 0 && rank <= 3) {
            this._queueSprite.setFrame((rank - 1) * 24, 0, 24, 24);
            this._queueSprite.visible = true;
        } else {
            this._queueSprite.visible = false;
        }
    };

    Sprite_ChargeGauge.prototype.update = function() {
        Sprite.prototype.update.call(this);
        var battlerFacts = selectorEnemyGauge(this._battler,
            this._gaugeFacts);
        if (battlerFacts.fled) {
            if (this.visible) this.visible = false;
            return;
        }

        var nextSpeedState = battlerFacts.speedState;
        if (nextSpeedState !== this._speedState) {
            this._prevSpeedState = this._speedState;
            this._speedState = nextSpeedState;
            this._speedTransition = 12;
        }
        var targetRatio = battlerFacts.fled ? 0 :
            battlerFacts.chargeRatio;
        var targetDelta = targetRatio - this._lastTargetRatio;
        if (Math.abs(targetDelta) > 0.035 && this._lastTargetRatio > 0.001 &&
                targetRatio > 0.001) {
            this._ghostFrom = this._lastTargetRatio;
            this._ghostTo = targetRatio;
            this._ghostTimer = 12;
        }
        this._lastTargetRatio = targetRatio;

        var diff = targetRatio - this._displayRatio;
        if (Math.abs(diff) <= ENEMY_ACTION_EPSILON) this._displayRatio = targetRatio;
        else this._displayRatio += diff * ENEMY_ACTION_LERP_SPEED;

        var fillW = Math.round(ENEMY_ACTION_W * this._displayRatio);
        var actionFull = targetRatio >= 1.0;
        if (fillW > 0 && this._lastFillW !== fillW) {
            this._lastFillW = fillW;
            this._fillSprite.setFrame(0, 0, fillW, ENEMY_ACTION_H);
        }
        if (this._fillSprite.visible !== (fillW > 0)) {
            this._fillSprite.visible = fillW > 0;
        }
        this._speedBlend = 1;
        if (this._speedTransition > 0) {
            this._speedTransition--;
            var speedBlend = 1 - this._speedTransition / 12;
            this._speedBlend = speedBlend;
            if (fillW > 0 && this._lastPrevFillW !== fillW) {
                this._lastPrevFillW = fillW;
                this._prevFillSprite.setFrame(0, 0, fillW, ENEMY_ACTION_H);
            }
            var prevOpacity =
                Math.round(255 * (1 - speedBlend));
            if (this._prevFillSprite.opacity !== prevOpacity) {
                this._prevFillSprite.opacity = prevOpacity;
            }
            if (this._prevFillSprite.visible !== (fillW > 0)) {
                this._prevFillSprite.visible = fillW > 0;
            }
            var fillOpacity = Math.round(255 * speedBlend);
            if (this._fillSprite.opacity !== fillOpacity) {
                this._fillSprite.opacity = fillOpacity;
            }
        } else {
            if (this._prevFillSprite.visible) {
                this._prevFillSprite.visible = false;
            }
            if (this._fillSprite.opacity !== 255) {
                this._fillSprite.opacity = 255;
            }
        }
        var tint = enemyHexTint(enemyActionPalette(this._speedState)[1]);
        if (this._bgSprite.tint !== 0xffffff) {
            this._bgSprite.tint = 0xffffff;
        }
        if (this._fillSprite.tint !== tint) {
            this._fillSprite.tint = tint;
        }
        var prevTint = enemyHexTint(
            enemyActionPalette(this._prevSpeedState)[1]);
        if (this._prevFillSprite.tint !== prevTint) {
            this._prevFillSprite.tint = prevTint;
        }

        if (this._ghostTimer > 0) {
            this._ghostTimer--;
            var a = Math.min(this._ghostFrom, this._ghostTo);
            var b = Math.max(this._ghostFrom, this._ghostTo);
            this._ghostSprite.x = -ENEMY_ACTION_W / 2 + Math.round(a * ENEMY_ACTION_W);
            this._ghostSprite.y = 1;
            this._ghostSprite.scale.x = Math.max(0, Math.round((b - a) * ENEMY_ACTION_W));
            this._ghostSprite.scale.y = ENEMY_ACTION_H - 2;
            this._ghostSprite.visible = this._ghostSprite.scale.x > 0;
            var ghostBitmap = enemySolidBitmap(
                enemyActionPalette(this._speedState)[0]);
            if (this._ghostSprite.bitmap !== ghostBitmap) {
                this._ghostSprite.bitmap = ghostBitmap;
            }
            this._ghostSprite.opacity = Math.round(180 * this._ghostTimer / 12);
        } else if (this._ghostSprite.visible) {
            this._ghostSprite.visible = false;
        }

        var isFull = actionFull;

        if (isFull && !this._wasFull) {
            var seName = ENEMY_READY_SE || 'Cursor2';
            AudioManager.playSe({ name: seName, volume: ENEMY_READY_SE ? 90 : 45, pitch: 100, pan: 0 });
            this._flashTimer = 12;
        }
        this._wasFull = isFull;
        if (this._flashTimer > 0) {
            this._flashTimer--;
            if (!this._flashSprite.visible) {
                this._flashSprite.visible = true;
            }
            var flashOpacity =
                Math.round(180 * this._flashTimer / 12);
            if (this._flashSprite.opacity !== flashOpacity) {
                this._flashSprite.opacity = flashOpacity;
            }
        } else if (this._flashSprite.visible) {
            this._flashSprite.visible = false;
        }
        this._drawQueuePip(battlerFacts.queueRank);

        if (this._targetTicks.visible) {
            this._targetTicks.visible = false;
        }

        // OP order 2026-12-24: the enemy action gauge is never
        // participant-dimmed (target selection or another
        // battler's action); only the battler sprite dims.
        // Authored child fades (speed-state blend, ghost, flash)
        // and the BattleDeathAnim death fade are distinct
        // and retained.
        if (this.opacity !== 255) this.opacity = 255;

        if (this._battlerSprite) {
            var gaugeX = Math.round(this._battlerSprite.x);
            var gaugeY = Math.round(
                this._battlerSprite.y + ENEMY_ACTION_OFFSET_Y);
            if (this.x !== gaugeX) this.x = gaugeX;
            if (this.y !== gaugeY) this.y = gaugeY;
            var gaugeVisible = !!(
                this._battlerSprite.visible &&
                battlerFacts.alive);
            if (this.visible !== gaugeVisible) {
                this.visible = gaugeVisible;
            }
        }
    };

    // ================================================================
    // Scene_Battle state-machine migration, phase 04 (final):
    // the phase 02 transition table, guards, and cleanup masks
    // are enforced at the existing observation boundaries
    // (phase 03), redundant derived flags proven safe by grep
    // plus runtime probes are removed, and an on-demand
    // invariant probe reports bounded failure codes without
    // mutating state. Mutations still happen before those
    // boundaries, so enforcement is not pre-mutation blocking:
    // a legal transition applies its stale-field cleanup mask
    // (a no-op on normal legal paths), and an illegal
    // transition or guard failure runs one deterministic safe
    // recovery (terminal result preserved, else
    // input/enemy_think, turn_start/queue resume, charge, or
    // battle_end fallback). Queues/timers remain payloads
    // owned by the existing code; recovery preserves HP/MP/
    // status/CTB charge and valid queue payload. Native
    // regression remains OP pending after this phase.
    //
    // Mutation inventory (enabled plugins, 2026-12-26):
    //   BattleEngine: _phase/_currentBattler/_pendingAction/
    //     _activeStep/_turnQueue/_hitQueue/_resolveTimer/
    //     _magicalCastState/_itemUseState/_fleeSucceeded/
    //     _counteredBattlerIds/_endResult/_actionStarted in
    //     initialize/create/start/update phases, turn-queue steps,
    //     _queueAction, _beginAction hit scheduling, flee/counter
    //     queueing, finishTurn/endBattle/finishBattle/terminate,
    //     _resetActionState.
    //   BattleTarget: _phase command/target_select/resolve,
    //     _pendingTargetAction/_targetPool/_targetIndex,
    //     _pendingAction/_hitQueue on legacy confirm,
    //     _activeStep.menuOpened on cancel. Phase 04 removed
    //     the derived _targetEnemy/_targetAllMode latches and
    //     the unread _aliveEnemies pool alias; selected target
    //     and all-mode derive from pool/index and pending
    //     action scope. _enemyThinkTimer was write-only and
    //     is removed; step.thinkTimer owns think timing.
    //   BattleDashFX: _basicDashState, _actionStarted,
    //     _hitQueue/_resolveTimer inside _updateDashResolve.
    //   BattleDeathAnim: _phase death_anim, _pendingDeathResult,
    //     _deathOutroDone/_outroTimer, _currentBattler in its
    //     finishTurn wrapper; defers endBattle.
    //   PixieBattle: _resolveTimer in _beginAction wrapper,
    //     _pixieEndHold/_outroTimer in endBattle wrapper.
    //   BattleEnemyAI: legacy _phase enemy_turn -> turn_queue.
    //   BattleEndScreen: _battleEndScreen/_battleEndState in
    //     finishBattle wrapper. ParticleBeams/BattleSprite/
    //     BattleStatus/BattleUI read state; no listed-field writes.
    // Legacy/archive plugins are not registered and are excluded.
    //
    // Derived states: candidate start/input/target_select/
    // enemy_think/action_resolve/counter_resolve/turn_end/
    // victory/defeat/escape/battle_end, plus observed charge and
    // turn_start (real phases the candidate list omitted) and
    // unknown. Observation boundaries: initialize/create/start,
    // update before/after, input dispatch before/after,
    // _queueAction, finishTurn, endBattle, finishBattle,
    // terminate, plus explicit calls at BattleTarget,
    // BattleDeathAnim, PixieBattle, BattleEndScreen boundaries.
    // S24: one preallocated ring per scene; per-frame work is a
    // scalar derive/guard/compare at two update boundaries.
    // Table, guard, and cleanup metadata are static/frozen;
    // transition validation is one bit test. Cleanup present-
    // mask evaluation, cleanup application, recovery, string
    // building, and selector invalidation run only on a logged
    // transition or a recovery trigger, never in settled state.
    // No string, array, or object allocation in steady state;
    // snapshot APIs allocate only on call. No console output:
    // warnings/recoveries live in the bounded ring plus
    // per-scene counters. A repeated unchanged invalid
    // signature is suppressed after one recovery attempt until
    // a valid observation re-arms enforcement.
    // ================================================================
    var BATTLE_STATE_LOG_CAPACITY = 128;
    var BATTLE_STATE_NAMES = Object.freeze([
        'start', 'charge', 'turn_start', 'input', 'target_select',
        'enemy_think', 'action_resolve', 'counter_resolve',
        'turn_end', 'victory', 'defeat', 'escape', 'battle_end',
        'unknown'
    ]);
    var BATTLE_STATE_INVALID = Object.freeze([
        [1, 'unknown_phase'],
        [2, 'unknown_step'],
        [4, 'turn_queue_no_current'],
        [8, 'turn_queue_empty'],
        [16, 'target_select_without_pending'],
        [32, 'pending_target_outside_select'],
        [64, 'resolve_without_pending'],
        [128, 'action_execute_without_action'],
        [256, 'counter_without_participants'],
        [512, 'cast_state_without_action'],
        [1024, 'hit_queue_without_action'],
        [2048, 'flee_outside_resolve'],
        [4096, 'end_without_result'],
        [8192, 'death_anim_without_result'],
        [16384, 'unknown_end_result'],
        [32768, 'queue_not_array'],
        [65536, 'countered_not_object'],
        [131072, 'resolve_timer_invalid'],
        [262144, 'battler_missing'],
        [524288, 'action_attacker_missing'],
        [1048576, 'result_mismatch']
    ]);
    var BATTLE_STATE_INVENTORY = Object.freeze([
        'BattleEngine:_phase,_currentBattler,_pendingAction,' +
            '_activeStep,_turnQueue,_hitQueue,_resolveTimer,' +
            '_magicalCastState,_itemUseState,_fleeSucceeded,' +
            '_counteredBattlerIds,_endResult,_actionStarted',
        'BattleTarget:_phase,_pendingTargetAction,_targetPool,' +
            '_targetIndex,_pendingAction,_hitQueue,' +
            '_activeStep.menuOpened',
        'BattleDashFX:_basicDashState,_actionStarted,_hitQueue,' +
            '_resolveTimer',
        'BattleDeathAnim:_phase,_pendingDeathResult,' +
            '_deathOutroDone,_outroTimer,_currentBattler',
        'PixieBattle:_resolveTimer,_pixieEndHold,_outroTimer',
        'BattleEnemyAI:_phase',
        'BattleEndScreen:_battleEndScreen,_battleEndState'
    ]);

    // Phase 02 transition table. Rows are derived-state names in
    // BATTLE_STATE_NAMES order; each row lists every legal target
    // including the self/payload transition. Terminal entry
    // (victory/defeat/escape via endBattle/death outro, battle_end
    // via finishBattle/end screen/terminate) is legal from every
    // active state because those entry points are authoritative
    // from any phase. Re-entry to start is legal only from a
    // terminal state or battle_end (scene reuse). unknown is a
    // diagnostic sink only: it is never a legal target, and the
    // next known state is a legal diagnostic exit so one bad
    // observation does not cascade warnings. A null from-state
    // (first observation, log clear) may enter any known state.
    var BATTLE_STATE_TRANSITIONS = Object.freeze({
        start: Object.freeze(['start', 'charge', 'victory',
            'defeat', 'escape', 'battle_end']),
        charge: Object.freeze(['charge', 'turn_start', 'victory',
            'defeat', 'escape', 'battle_end']),
        turn_start: Object.freeze(['turn_start', 'input',
            'enemy_think', 'turn_end', 'charge', 'victory',
            'defeat', 'escape', 'battle_end']),
        input: Object.freeze(['input', 'target_select',
            'enemy_think', 'action_resolve', 'turn_end', 'charge',
            'victory', 'defeat', 'escape', 'battle_end']),
        target_select: Object.freeze(['target_select', 'input',
            'enemy_think', 'action_resolve', 'turn_end', 'charge',
            'victory', 'defeat', 'escape', 'battle_end']),
        enemy_think: Object.freeze(['enemy_think',
            'action_resolve', 'turn_end', 'charge', 'victory',
            'defeat', 'escape', 'battle_end']),
        action_resolve: Object.freeze(['action_resolve',
            'counter_resolve', 'turn_end', 'input', 'charge',
            'victory', 'defeat', 'escape', 'battle_end']),
        counter_resolve: Object.freeze(['counter_resolve',
            'turn_end', 'input', 'charge', 'victory', 'defeat',
            'escape', 'battle_end']),
        turn_end: Object.freeze(['turn_end', 'charge', 'victory',
            'defeat', 'escape', 'battle_end']),
        victory: Object.freeze(['victory', 'battle_end', 'start']),
        defeat: Object.freeze(['defeat', 'battle_end', 'start']),
        escape: Object.freeze(['escape', 'battle_end', 'start']),
        battle_end: Object.freeze(['battle_end', 'start']),
        unknown: Object.freeze(['start', 'charge', 'turn_start',
            'input', 'target_select', 'enemy_think',
            'action_resolve', 'counter_resolve', 'turn_end',
            'victory', 'defeat', 'escape', 'battle_end'])
    });
    var BATTLE_STATE_INDEX = Object.freeze({
        start: 0, charge: 1, turn_start: 2, input: 3,
        target_select: 4, enemy_think: 5, action_resolve: 6,
        counter_resolve: 7, turn_end: 8, victory: 9, defeat: 10,
        escape: 11, battle_end: 12, unknown: 13
    });
    // Load-time only: fold the literal table into one target
    // bitmask per from-state so validation is a scalar bit test.
    var BATTLE_STATE_TRANSITION_MASKS = (function() {
        var masks = [];
        for (var i = 0; i < BATTLE_STATE_NAMES.length; i++) {
            var targets =
                BATTLE_STATE_TRANSITIONS[BATTLE_STATE_NAMES[i]];
            var mask = 0;
            for (var j = 0; j < targets.length; j++) {
                mask |= 1 << BATTLE_STATE_INDEX[targets[j]];
            }
            masks.push(mask);
        }
        return Object.freeze(masks);
    })();

    // Guards: required fields per derived state. Guard failure
    // reuses the phase 01 invalid-combination codes and adds
    // battler_missing / action_attacker_missing /
    // result_mismatch. Queues and timers are payloads: they are
    // type/range checked, never required to be empty here.
    // Phase 03 defect fix: a valid _endResult or
    // _pendingDeathResult present in an active state (or a
    // pending death result surviving into battle_end) is a
    // result_mismatch; phase 02 never flagged it, so terminal
    // preservation could not trigger. Start-entry cleanup
    // clears stale results before this guard is evaluated on
    // scene reuse, so normal restart is unaffected.
    var BATTLE_STATE_GUARDS = Object.freeze({
        start: Object.freeze(['_turnQueue:array',
            '_hitQueue:array', '_counteredBattlerIds:object',
            'result:none']),
        charge: Object.freeze(['_turnQueue:array',
            '_hitQueue:array', '_counteredBattlerIds:object',
            '_resolveTimer:valid', 'result:none']),
        turn_start: Object.freeze(['battler',
            '_currentBattler', '_turnQueue:array',
            'result:none']),
        input: Object.freeze(['battler', '_currentBattler',
            'result:none']),
        target_select: Object.freeze(['battler',
            '_pendingTargetAction', '_targetPool:nonempty',
            'result:none']),
        enemy_think: Object.freeze(['battler',
            '_currentBattler', 'result:none']),
        action_resolve: Object.freeze(['battler', 'action',
            'action.attacker', '_resolveTimer:valid',
            'result:none']),
        counter_resolve: Object.freeze(['battler',
            'counterer+originalAttacker|action.attacker',
            '_resolveTimer:valid', 'result:none']),
        turn_end: Object.freeze(['battler', '_currentBattler',
            'result:none']),
        victory: Object.freeze(['result:victory']),
        defeat: Object.freeze(['result:defeat']),
        escape: Object.freeze(['result:escape']),
        battle_end: Object.freeze(['_battleStateFinished|' +
            '_battleEndScreen|_endResult',
            '_pendingDeathResult:none', '_phase:end']),
        unknown: Object.freeze(['diagnostic_only'])
    });

    // Cleanup hooks, applied in phase 03. Field bits name the
    // transient scene fields a hook clears; entry/exit masks
    // per state (BATTLE_STATE_NAMES order) are the deterministic
    // hook definition. On a legal transition the masks are
    // intersected with the fields still present at the
    // observation boundary and exactly those stale fields are
    // cleared; on normal legal paths the intersection is empty
    // and application is a no-op. Fields that legitimately
    // carry over a boundary
    // are excluded from that boundary's masks: _activeStep and
    // _pendingTargetAction into target/action states,
    // _counteredBattlerIds and _basicDashState (goal_hold) into
    // turn_end/terminal states, _endResult into battle_end.
    var BATTLE_STATE_CLEANUP_FIELDS = Object.freeze([
        [1, '_pendingAction'], [2, '_activeStep'],
        [4, '_magicalCastState'], [8, '_itemUseState'],
        [16, '_pendingTargetAction'], [32, '_counteredBattlerIds'],
        [64, '_fleeSucceeded'], [128, '_actionStarted'],
        [256, '_hitQueue'], [512, '_resolveTimer'],
        [1024, '_basicDashState'], [2048, '_endResult'],
        [4096, '_pendingDeathResult'], [8192, '_targetPool'],
        [16384, '_battleEndScreen']
    ]);
    var BS_CLEAN_TRANSIENT = 1 | 4 | 8 | 16 | 64 | 128 | 256 | 512;
    var BATTLE_STATE_ENTRY_CLEANUP = Object.freeze([
        32767, // start: every transient/result field
        BS_CLEAN_TRANSIENT | 2 | 32 | 1024 | 8192, // charge
        BS_CLEAN_TRANSIENT | 32 | 1024 | 8192, // turn_start
        BS_CLEAN_TRANSIENT | 1024 | 8192, // input
        1 | 4 | 8 | 64 | 128 | 256 | 512 | 1024, // target_select
        BS_CLEAN_TRANSIENT | 1024 | 8192, // enemy_think
        4 | 8 | 16 | 64 | 128 | 256 | 512 | 1024 | 8192, // action
        BS_CLEAN_TRANSIENT | 8192, // counter_resolve
        BS_CLEAN_TRANSIENT | 8192, // turn_end
        BS_CLEAN_TRANSIENT | 2 | 8192, // victory
        BS_CLEAN_TRANSIENT | 2 | 8192, // defeat
        BS_CLEAN_TRANSIENT | 2 | 8192, // escape
        BS_CLEAN_TRANSIENT | 2 | 4096 | 8192, // battle_end
        0 // unknown: diagnostic only, no cleanup claim
    ]);
    var BATTLE_STATE_EXIT_CLEANUP = Object.freeze([
        0, // start: charge entry mask governs
        0, // charge: turn_start entry mask governs
        0, // turn_start: step payload carries over
        4 | 8 | 64 | 128 | 256 | 512 | 1024, // input
        4 | 8 | 16 | 64 | 128 | 256 | 512 | 1024 | 8192, // target
        4 | 8 | 64 | 128 | 256 | 512 | 1024, // enemy_think
        BS_CLEAN_TRANSIENT | 8192, // action_resolve
        BS_CLEAN_TRANSIENT | 8192, // counter_resolve
        BS_CLEAN_TRANSIENT | 2 | 8192, // turn_end
        BS_CLEAN_TRANSIENT | 2 | 4096 | 8192, // victory
        BS_CLEAN_TRANSIENT | 2 | 4096 | 8192, // defeat
        BS_CLEAN_TRANSIENT | 2 | 4096 | 8192, // escape
        BS_CLEAN_TRANSIENT | 2 | 32 | 1024 | 4096 | 8192 | 16384,
        0 // unknown
    ]);
    var BATTLE_STATE_WARNING_KINDS = Object.freeze([
        [1, 'illegal_transition'], [2, 'guard_failure'],
        [4, 'cleanup_applied']
    ]);
    // Phase 03 recovery policy metadata. Targets are tried in
    // this order; one attempt per observation boundary, with
    // unchanged-signature suppression and a battle_end
    // fallback if the chosen safe state still fails its guard.
    var BATTLE_STATE_RECOVERY_POLICY = Object.freeze({
        mode: 'safe_recovery',
        maxAttemptsPerBoundary: 1,
        signatureSuppression: true,
        targets: Object.freeze(['terminal_result',
            'battle_end_preserve', 'start_normalize',
            'normalize_payload', 'roster_terminal', 'input',
            'enemy_think', 'turn_start', 'queue_resume',
            'charge', 'fallback_battle_end'])
    });

    function battleStateIndex(state) {
        var idx = BATTLE_STATE_INDEX[state];
        return idx == null ? 13 : idx;
    }

    function battleStateValidateTransition(from, to) {
        var toIdx = BATTLE_STATE_INDEX[to];
        if (toIdx == null || toIdx === 13) return false;
        if (!from) return true;
        var fromIdx = BATTLE_STATE_INDEX[from];
        if (fromIdx == null) return false;
        return !!(BATTLE_STATE_TRANSITION_MASKS[fromIdx] &
            (1 << toIdx));
    }

    function battleStateGuardMask(scene, derived) {
        var mask = derived.invalidMask;
        var idx = battleStateIndex(derived.state);
        if (idx >= 2 && idx <= 8 && !derived.battler) {
            mask |= 262144;
        }
        if ((idx === 6 || idx === 7) && derived.action &&
                !derived.action.attacker) {
            mask |= 524288;
        }
        if (idx >= 9 && idx <= 11 &&
                (scene._endResult ||
                 scene._pendingDeathResult) !== derived.state) {
            mask |= 1048576;
        }
        if (idx <= 8 &&
                (battleStateResultName(scene._endResult) ||
                 battleStateResultName(
                     scene._pendingDeathResult))) {
            mask |= 1048576;
        }
        if (idx === 12 && scene._pendingDeathResult) {
            mask |= 1048576;
        }
        if (idx === 12 && scene._phase !== 'end') {
            // Finished/end-screen flag over an active phase:
            // derived battle_end must not let the active
            // phase keep updating behind the end screen.
            mask |= 1048576;
        }
        return mask;
    }

    function battleStatePresentMask(scene, counteredCount) {
        var mask = 0;
        if (scene._pendingAction) mask |= 1;
        if (scene._activeStep) mask |= 2;
        if (scene._magicalCastState) mask |= 4;
        if (scene._itemUseState) mask |= 8;
        if (scene._pendingTargetAction) mask |= 16;
        if (counteredCount > 0 || !scene._counteredBattlerIds ||
                typeof scene._counteredBattlerIds !== 'object') {
            mask |= 32;
        }
        if (scene._fleeSucceeded) mask |= 64;
        if (scene._actionStarted) mask |= 128;
        if (!Array.isArray(scene._hitQueue) ||
                scene._hitQueue.length > 0) mask |= 256;
        if (scene._resolveTimer != null) mask |= 512;
        if (scene._basicDashState) mask |= 1024;
        if (scene._endResult) mask |= 2048;
        if (scene._pendingDeathResult) mask |= 4096;
        if ((Array.isArray(scene._targetPool) &&
                scene._targetPool.length > 0) ||
                (scene._targetPool &&
                 !Array.isArray(scene._targetPool))) mask |= 8192;
        if (scene._battleEndScreen) mask |= 16384;
        return mask;
    }

    // Cleanup evaluation: exit mask of the from-state union
    // entry mask of the to-state, intersected with fields
    // still present. Phase 03 applies exactly this mask on a
    // legal transition; the diagnostic report API evaluates
    // it without applying.
    function battleStateCleanupWouldClear(scene, from, to,
            counteredCount) {
        if (!scene || !from || !to || from === to) return 0;
        var mask = BATTLE_STATE_EXIT_CLEANUP[
                battleStateIndex(from)] |
            BATTLE_STATE_ENTRY_CLEANUP[battleStateIndex(to)];
        return mask & battleStatePresentMask(
            scene, counteredCount || 0);
    }

    function battleStateMaskText(mask, table) {
        if (!mask) return '';
        var parts = [];
        for (var i = 0; i < table.length; i++) {
            if (mask & table[i][0]) parts.push(table[i][1]);
        }
        return parts.join(',');
    }

    // Load-time only: readable cleanup metadata for API
    // consumers, generated from the same masks enforcement
    // applies.
    var BATTLE_STATE_CLEANUP = (function() {
        function namesFor(mask) {
            var text = battleStateMaskText(
                mask, BATTLE_STATE_CLEANUP_FIELDS);
            return Object.freeze(text ? text.split(',') : []);
        }
        var entry = {}, exit = {};
        for (var i = 0; i < BATTLE_STATE_NAMES.length; i++) {
            entry[BATTLE_STATE_NAMES[i]] =
                namesFor(BATTLE_STATE_ENTRY_CLEANUP[i]);
            exit[BATTLE_STATE_NAMES[i]] =
                namesFor(BATTLE_STATE_EXIT_CLEANUP[i]);
        }
        return Object.freeze({
            mode: 'apply',
            fields: Object.freeze(BATTLE_STATE_CLEANUP_FIELDS.map(
                function(pair) { return pair[1]; })),
            entry: Object.freeze(entry),
            exit: Object.freeze(exit)
        });
    })();

    function battleStateCounteredCount(scene) {
        var count = 0;
        if (scene && scene._counteredBattlerIds &&
                typeof scene._counteredBattlerIds === 'object') {
            for (var uid in scene._counteredBattlerIds) {
                if (Object.prototype.hasOwnProperty.call(
                        scene._counteredBattlerIds, uid)) {
                    count++;
                }
            }
        }
        return count;
    }

    function battleStateNoteField(rec, name) {
        if (rec && rec.fields.indexOf(name) < 0) {
            rec.fields.push(name);
        }
    }

    // Apply an already-intersected cleanup mask. Only stale
    // fields named by the mask are touched; empty queues/pools
    // and empty counter maps are not present in the mask, so
    // their identity survives a no-op legal transition. The
    // selector cache is invalidated after any applied cleanup.
    function battleStateApplyCleanup(scene, mask) {
        if (!mask) return 0;
        if (mask & 1024) {
            // Dash sprite cancellation lives in the
            // BattleDashFX _resetActionState wrapper; use the
            // existing reset helper only when a stale dash is
            // actually being cleared.
            if (typeof scene._resetActionState === 'function') {
                try { scene._resetActionState(); } catch (e) {}
            }
            scene._basicDashState = null;
        }
        if (mask & 1) scene._pendingAction = null;
        if (mask & 2) scene._activeStep = null;
        if (mask & 4) scene._magicalCastState = null;
        if (mask & 8) scene._itemUseState = null;
        if (mask & 16) scene._pendingTargetAction = null;
        if (mask & 32) scene._counteredBattlerIds = {};
        if (mask & 64) scene._fleeSucceeded = false;
        if (mask & 128) scene._actionStarted = false;
        if (mask & 256) scene._hitQueue = [];
        if (mask & 512) scene._resolveTimer = null;
        if (mask & 2048) scene._endResult = null;
        if (mask & 4096) scene._pendingDeathResult = null;
        if (mask & 8192) scene._targetPool = [];
        if (mask & 16384) {
            if (scene._battleEndScreen &&
                    typeof scene._battleEndScreen.destroy ===
                        'function') {
                try {
                    scene._battleEndScreen.destroy();
                } catch (e2) {}
            }
            scene._battleEndScreen = null;
            scene._battleEndState = null;
            scene._battleEndExiting = false;
        }
        if (mask & (16 | 8192)) {
            scene._targetAutoTargets = null;
            if (scene._targetCursorSprite &&
                    scene._targetCursorSprite.hideAll) {
                try {
                    scene._targetCursorSprite.hideAll();
                } catch (e3) {}
            }
            if (scene._targetLineSprite &&
                    scene._targetLineSprite.hide) {
                try { scene._targetLineSprite.hide(); } catch (e4) {}
            }
        }
        invalidateBattlePresentationCache();
        return mask;
    }

    function battleStateClearMask(scene, mask, rec) {
        var applied = mask & battleStatePresentMask(
            scene, battleStateCounteredCount(scene));
        if (applied) {
            battleStateApplyCleanup(scene, applied);
            if (rec) rec.mask |= applied;
        }
        return applied;
    }

    function battleStateBattlerActive(battler) {
        if (!battler || typeof battler !== 'object') return false;
        try {
            return !!(battler.isActiveCombatant &&
                battler.isActiveCombatant());
        } catch (e) {
            return false;
        }
    }

    function battleStateBattlerIsActor(battler) {
        try {
            return !!(battler && battler.isActor &&
                battler.isActor());
        } catch (e) {
            return false;
        }
    }

    function battleStateBattlerIsEnemy(battler) {
        try {
            return !!(battler && battler.isEnemy &&
                battler.isEnemy());
        } catch (e) {
            return false;
        }
    }

    function battleStateRoster(scene) {
        if (typeof $gameParty === 'undefined' || !$gameParty ||
                typeof $gameParty.battleMembers !== 'function' ||
                typeof $gameTroop === 'undefined' || !$gameTroop ||
                typeof $gameTroop.members !== 'function') {
            return null;
        }
        var party, troop;
        try {
            party = battleMembersRef();
            troop = troopMembersRef();
        } catch (e) {
            return null;
        }
        if (!Array.isArray(party) || !Array.isArray(troop)) {
            return null;
        }
        var activeParty = false, activeEnemy = false, i;
        try {
            activeParty = typeof scene._hasActiveAllies ===
                'function' ? !!scene._hasActiveAllies() : false;
        } catch (e2) { activeParty = false; }
        try {
            activeEnemy = typeof scene._hasActiveEnemies ===
                'function' ? !!scene._hasActiveEnemies() : false;
        } catch (e3) { activeEnemy = false; }
        if (typeof scene._hasActiveAllies !== 'function') {
            for (i = 0; i < party.length; i++) {
                if (battleStateBattlerActive(party[i])) {
                    activeParty = true;
                    break;
                }
            }
        }
        if (typeof scene._hasActiveEnemies !== 'function') {
            for (i = 0; i < troop.length; i++) {
                if (battleStateBattlerActive(troop[i])) {
                    activeEnemy = true;
                    break;
                }
            }
        }
        return {
            party: party, troop: troop,
            activeParty: activeParty, activeEnemy: activeEnemy
        };
    }

    // Mirrors finishTurn precedence: a troop with no active
    // combatants is victory even if the party also fell.
    function battleStateRosterResult(roster) {
        if (!roster) return null;
        if (roster.troop.length > 0 && !roster.activeEnemy) {
            return 'victory';
        }
        if (roster.party.length > 0 && !roster.activeParty) {
            return 'defeat';
        }
        if (roster.troop.length === 0 && roster.activeParty) {
            return 'victory';
        }
        if (roster.party.length === 0 && roster.activeEnemy) {
            return 'defeat';
        }
        return null;
    }

    function battleStateCandidateKind(battler, roster) {
        if (!battleStateBattlerActive(battler)) return null;
        if (battler._isPixie) return 'enemy';
        if (battleStateBattlerIsActor(battler)) {
            if (roster && roster.party.length > 0 &&
                    roster.party.indexOf(battler) < 0) {
                return null;
            }
            return 'actor';
        }
        if (battleStateBattlerIsEnemy(battler)) {
            if (roster && roster.troop.length > 0 &&
                    roster.troop.indexOf(battler) < 0) {
                return null;
            }
            return 'enemy';
        }
        return null;
    }

    function battleStateClearBogusResults(scene, rec) {
        if (scene._endResult &&
                !battleStateResultName(scene._endResult)) {
            scene._endResult = null;
            if (rec) rec.mask |= 2048;
        }
        if (scene._pendingDeathResult &&
                !battleStateResultName(
                    scene._pendingDeathResult)) {
            scene._pendingDeathResult = null;
            if (rec) rec.mask |= 4096;
        }
    }

    function battleStateClearTargetExtras(scene, rec) {
        if (scene._targetAutoTargets) {
            scene._targetAutoTargets = null;
            battleStateNoteField(rec, '_targetAutoTargets');
        }
        if (scene._targetCursorSprite &&
                scene._targetCursorSprite.hideAll) {
            try { scene._targetCursorSprite.hideAll(); } catch (e) {}
        }
        if (scene._targetLineSprite &&
                scene._targetLineSprite.hide) {
            try { scene._targetLineSprite.hide(); } catch (e2) {}
        }
    }

    function battleStateCloseWindows(scene) {
        if (scene._commandWindow &&
                typeof scene._commandWindow.close === 'function') {
            try { scene._commandWindow.close(); } catch (e) {}
        }
        if (scene._subMenuWindow &&
                typeof scene._subMenuWindow.close === 'function') {
            try { scene._subMenuWindow.close(); } catch (e2) {}
            if (typeof scene._subMenuWindow.deactivate ===
                    'function') {
                try {
                    scene._subMenuWindow.deactivate();
                } catch (e3) {}
            }
        }
        if (scene._targetCursorSprite) {
            scene._targetCursorSprite.visible = false;
        }
    }

    // Preserve the existing turn_end step object for the turn
    // owner when it is still queued; drop aborted execute,
    // counter, and select steps so they cannot run twice.
    function battleStateTurnEndTail(scene, battler) {
        var queue = Array.isArray(scene._turnQueue) ?
            scene._turnQueue : [];
        var limit = Math.min(queue.length, 64);
        for (var i = 0; i < limit; i++) {
            var step = queue[i];
            if (step && step.kind === 'turn_end_status' &&
                    step.battler === battler) {
                return [step];
            }
        }
        return [{ kind: 'turn_end_status', battler: battler }];
    }

    function battleStateNormalizePayloadTypes(scene, rec) {
        if (!Array.isArray(scene._turnQueue)) {
            scene._turnQueue = [];
            battleStateNoteField(rec, '_turnQueue');
        }
        if (!Array.isArray(scene._hitQueue)) {
            scene._hitQueue = [];
            if (rec) rec.mask |= 256;
        }
        if (!scene._counteredBattlerIds ||
                typeof scene._counteredBattlerIds !== 'object') {
            scene._counteredBattlerIds = {};
            if (rec) rec.mask |= 32;
        }
        if (scene._resolveTimer != null &&
                (!isFinite(scene._resolveTimer) ||
                 scene._resolveTimer < 0)) {
            scene._resolveTimer = null;
            if (rec) rec.mask |= 512;
        }
    }

    var BS_RECOVERY_TRANSIENT = 1 | 2 | 4 | 8 | 16 | 32 | 64 |
        128 | 256 | 512 | 1024 | 8192;

    function battleStateRecoverInput(scene, actor, rec) {
        battleStateClearMask(scene, BS_RECOVERY_TRANSIENT, rec);
        battleStateClearBogusResults(scene, rec);
        battleStateClearTargetExtras(scene, rec);
        scene._turnQueue = battleStateTurnEndTail(scene, actor);
        scene._phase = 'turn_queue';
        scene._currentBattler = actor;
        scene._activeStep = {
            kind: 'action_select_target',
            battler: actor,
            menuOpened: false
        };
        battleStateNoteField(rec, '_phase');
        battleStateNoteField(rec, '_currentBattler');
        battleStateNoteField(rec, '_activeStep');
        battleStateNoteField(rec, '_turnQueue');
        if (scene._subMenuWindow &&
                typeof scene._subMenuWindow.close === 'function') {
            try { scene._subMenuWindow.close(); } catch (e) {}
            if (typeof scene._subMenuWindow.deactivate ===
                    'function') {
                try {
                    scene._subMenuWindow.deactivate();
                } catch (e2) {}
            }
        }
        // Mirror target-cancel: reopen the command menu now;
        // menuOpened stays false so the next select-step update
        // reopens idempotently if this call was unavailable.
        if (typeof scene.openCommandMenu === 'function') {
            try { scene.openCommandMenu(); } catch (e3) {}
            scene._phase = 'turn_queue';
        }
        invalidateBattlePresentationCache();
    }

    function battleStateRecoverEnemyThink(scene, battler, rec) {
        battleStateClearMask(scene, BS_RECOVERY_TRANSIENT, rec);
        battleStateClearBogusResults(scene, rec);
        battleStateClearTargetExtras(scene, rec);
        scene._turnQueue = battleStateTurnEndTail(scene, battler);
        scene._phase = 'turn_queue';
        scene._currentBattler = battler;
        scene._activeStep = {
            kind: 'action_select_target',
            battler: battler,
            menuOpened: false,
            thinkTimer: null,
            _chosenAction: null,
            _forcedTarget: null
        };
        battleStateNoteField(rec, '_phase');
        battleStateNoteField(rec, '_currentBattler');
        battleStateNoteField(rec, '_activeStep');
        battleStateNoteField(rec, '_turnQueue');
        battleStateCloseWindows(scene);
        invalidateBattlePresentationCache();
    }

    function battleStateRecoverTurnStart(scene, battler, rec) {
        // Preserve the active/queued turn_start step payload.
        battleStateClearMask(scene,
            BS_RECOVERY_TRANSIENT & ~2, rec);
        battleStateClearBogusResults(scene, rec);
        battleStateClearTargetExtras(scene, rec);
        if (!Array.isArray(scene._turnQueue)) {
            scene._turnQueue = battleStateTurnEndTail(
                scene, battler);
            battleStateNoteField(rec, '_turnQueue');
        }
        scene._phase = 'turn_queue';
        scene._currentBattler = battler;
        battleStateNoteField(rec, '_phase');
        battleStateNoteField(rec, '_currentBattler');
        invalidateBattlePresentationCache();
    }

    // Resume a valid queued step (execute not yet started,
    // counter with both participants, turn_end, turn_start),
    // dropping invalid head steps. Bounded scan; a queue
    // longer than any legitimate turn queue is corrupt and
    // falls through to charge recovery.
    function battleStateRecoverQueueResume(scene, roster, rec) {
        if (!Array.isArray(scene._turnQueue) ||
                scene._turnQueue.length > 64) {
            return false;
        }
        var dropped = 0;
        while (scene._turnQueue.length > 0 && dropped < 16) {
            var step = scene._turnQueue[0];
            if (!step || typeof step !== 'object') {
                scene._turnQueue.shift();
                dropped++;
                continue;
            }
            if (step.kind === 'turn_start_negative_status' ||
                    step.kind === 'turn_start_positive_status') {
                if (!battleStateCandidateKind(
                        step.battler, roster)) {
                    scene._turnQueue.shift();
                    dropped++;
                    continue;
                }
                rec.route = 'turn_start';
                battleStateRecoverTurnStart(
                    scene, step.battler, rec);
                return true;
            }
            if (step.kind === 'action_select_target') {
                var kind = battleStateCandidateKind(
                    step.battler, roster);
                if (!kind) {
                    scene._turnQueue.shift();
                    dropped++;
                    continue;
                }
                if (kind === 'actor') {
                    rec.route = 'input';
                    battleStateRecoverInput(
                        scene, step.battler, rec);
                } else {
                    rec.route = 'enemy_think';
                    battleStateRecoverEnemyThink(
                        scene, step.battler, rec);
                }
                return true;
            }
            if (step.kind === 'action_execute') {
                var action = step.action;
                if (step.started || !action ||
                        !battleStateBattlerActive(
                            action.attacker) ||
                        !battleStateCandidateKind(
                            step.battler || action.attacker,
                            roster)) {
                    scene._turnQueue.shift();
                    dropped++;
                    continue;
                }
                rec.route = 'queue_resume';
                battleStateClearMask(scene,
                    BS_RECOVERY_TRANSIENT & ~2, rec);
                battleStateClearBogusResults(scene, rec);
                battleStateClearTargetExtras(scene, rec);
                scene._activeStep = null;
                scene._phase = 'turn_queue';
                scene._currentBattler =
                    battleStateQueueOwner(scene) ||
                    step.battler || action.attacker;
                battleStateNoteField(rec, '_phase');
                battleStateNoteField(rec, '_currentBattler');
                invalidateBattlePresentationCache();
                return true;
            }
            if (step.kind === 'counter_attack') {
                if (!battleStateBattlerActive(step.counterer) ||
                        !battleStateBattlerActive(
                            step.originalAttacker) ||
                        (typeof areSameSideBattlers ===
                            'function' &&
                         areSameSideBattlers(step.counterer,
                             step.originalAttacker))) {
                    scene._turnQueue.shift();
                    dropped++;
                    continue;
                }
                var owner = battleStateQueueOwner(scene);
                if (!owner) {
                    // No turn owner to consume at finishTurn;
                    // dropping the counter is safer than
                    // consuming the counterer's charge.
                    scene._turnQueue.shift();
                    dropped++;
                    continue;
                }
                rec.route = 'queue_resume';
                battleStateClearMask(scene,
                    BS_RECOVERY_TRANSIENT & ~2, rec);
                battleStateClearBogusResults(scene, rec);
                battleStateClearTargetExtras(scene, rec);
                scene._activeStep = null;
                scene._phase = 'turn_queue';
                scene._currentBattler = owner;
                battleStateNoteField(rec, '_phase');
                battleStateNoteField(rec, '_currentBattler');
                invalidateBattlePresentationCache();
                return true;
            }
            if (step.kind === 'turn_end_status') {
                if (!battleStateBattlerActive(step.battler)) {
                    scene._turnQueue.shift();
                    dropped++;
                    continue;
                }
                rec.route = 'queue_resume';
                battleStateClearMask(scene,
                    BS_RECOVERY_TRANSIENT & ~2, rec);
                battleStateClearBogusResults(scene, rec);
                battleStateClearTargetExtras(scene, rec);
                scene._activeStep = null;
                scene._phase = 'turn_queue';
                scene._currentBattler = step.battler;
                battleStateNoteField(rec, '_phase');
                battleStateNoteField(rec, '_currentBattler');
                invalidateBattlePresentationCache();
                return true;
            }
            scene._turnQueue.shift();
            dropped++;
        }
        if (dropped > 0) {
            battleStateNoteField(rec, '_turnQueue');
        }
        return false;
    }

    function battleStateQueueOwner(scene) {
        var queue = Array.isArray(scene._turnQueue) ?
            scene._turnQueue : [];
        var limit = Math.min(queue.length, 64);
        for (var i = 0; i < limit; i++) {
            var step = queue[i];
            if (step && step.kind === 'turn_end_status' &&
                    battleStateBattlerActive(step.battler)) {
                return step.battler;
            }
        }
        return null;
    }

    function battleStateRecoverCharge(scene, rec) {
        battleStateClearMask(scene, BS_RECOVERY_TRANSIENT, rec);
        battleStateClearBogusResults(scene, rec);
        battleStateClearTargetExtras(scene, rec);
        if (scene._currentBattler &&
                (typeof scene._currentBattler !== 'object' ||
                 typeof scene._currentBattler
                     .isActiveCombatant !== 'function')) {
            scene._currentBattler = null;
            battleStateNoteField(rec, '_currentBattler');
        }
        var routed = false;
        if (typeof scene.finishTurn === 'function' &&
                scene._phase !== 'end' &&
                scene._phase !== 'death_anim') {
            try {
                scene.finishTurn();
                routed = scene._phase === 'charge' ||
                    scene._phase === 'end' ||
                    scene._phase === 'death_anim';
            } catch (e) {
                routed = false;
            }
        }
        if (!routed) {
            scene._phase = 'charge';
            scene._chargeDelayTimer = 0;
            scene._currentBattler = null;
            scene._turnQueue = [];
            scene._activeStep = null;
            scene._counteredBattlerIds = {};
            battleStateNoteField(rec, '_phase');
            battleStateNoteField(rec, '_currentBattler');
            battleStateNoteField(rec, '_turnQueue');
        }
        invalidateBattlePresentationCache();
    }

    function battleStateRecoverTerminal(scene, result, rec) {
        // Clear action/input transients only; countered ids,
        // goal-hold dash, and the terminal result carry over.
        battleStateClearMask(scene,
            (BS_RECOVERY_TRANSIENT & ~32 & ~1024) | 2, rec);
        battleStateClearTargetExtras(scene, rec);
        if (scene._phase === 'death_anim' &&
                scene._pendingDeathResult !== result) {
            scene._pendingDeathResult = result;
            battleStateNoteField(rec, '_pendingDeathResult');
        }
        if (scene._phase === 'end' &&
                scene._endResult !== result) {
            scene._endResult = result;
            battleStateNoteField(rec, '_endResult');
        }
        if (scene._phase === 'death_anim' &&
                scene._pendingDeathResult === result) {
            if (!isFinite(scene._deathOutroTimer) ||
                    scene._deathOutroTimer < 0) {
                scene._deathOutroTimer = 0;
                battleStateNoteField(rec, '_deathOutroTimer');
            }
            battleStateCloseWindows(scene);
            invalidateBattlePresentationCache();
            return;
        }
        if (scene._phase === 'end' &&
                scene._endResult === result) {
            if (scene._outroTimer != null &&
                    (!isFinite(scene._outroTimer) ||
                     scene._outroTimer < 0)) {
                scene._outroTimer = 20;
                battleStateNoteField(rec, '_outroTimer');
            }
            battleStateCloseWindows(scene);
            invalidateBattlePresentationCache();
            return;
        }
        var routed = false;
        if (typeof scene.endBattle === 'function') {
            try {
                scene.endBattle(result);
                routed = scene._phase === 'end' ||
                    scene._phase === 'death_anim';
            } catch (e) {
                routed = false;
            }
        }
        if (!routed) {
            scene._endResult = result;
            if (scene._pendingDeathResult) {
                scene._pendingDeathResult = null;
                rec.mask |= 4096;
            }
            scene._phase = 'end';
            scene._outroTimer = 20;
            battleStateNoteField(rec, '_phase');
            battleStateNoteField(rec, '_endResult');
            battleStateNoteField(rec, '_outroTimer');
            battleStateCloseWindows(scene);
        }
        invalidateBattlePresentationCache();
    }

    function battleStateRecoverBattleEnd(scene, roster, rec) {
        battleStateClearMask(scene,
            (BS_RECOVERY_TRANSIENT & ~32 & ~1024) | 4096, rec);
        battleStateClearTargetExtras(scene, rec);
        battleStateNormalizePayloadTypes(scene, rec);
        if (!battleStateResultName(scene._endResult)) {
            scene._endResult =
                battleStateRosterResult(roster) || 'escape';
            battleStateNoteField(rec, '_endResult');
        }
        if (scene._phase !== 'end') {
            scene._phase = 'end';
            battleStateNoteField(rec, '_phase');
        }
        if (scene._outroTimer != null &&
                (!isFinite(scene._outroTimer) ||
                 scene._outroTimer < 0)) {
            scene._outroTimer = 20;
            battleStateNoteField(rec, '_outroTimer');
        }
        battleStateCloseWindows(scene);
        invalidateBattlePresentationCache();
    }

    function battleStateRecoverStart(scene, rec) {
        battleStateClearMask(scene, 32767, rec);
        battleStateClearTargetExtras(scene, rec);
        battleStateNormalizePayloadTypes(scene, rec);
        if (scene._phase !== 'init' &&
                scene._phase !== 'start') {
            scene._phase = 'start';
            battleStateNoteField(rec, '_phase');
        }
        if (scene._currentBattler) {
            scene._currentBattler = null;
            battleStateNoteField(rec, '_currentBattler');
        }
        scene._chargeDelayTimer = 0;
        scene._battleStateFinished = false;
        scene._battleEndState = null;
        scene._battleEndExiting = false;
        invalidateBattlePresentationCache();
    }

    function battleStateRecoverFallback(scene, roster, rec) {
        battleStateClearMask(scene,
            (BS_RECOVERY_TRANSIENT & ~32 & ~1024) | 4096, rec);
        battleStateClearTargetExtras(scene, rec);
        battleStateNormalizePayloadTypes(scene, rec);
        var result = battleStateResultName(scene._endResult) ||
            battleStateRosterResult(roster) || 'escape';
        scene._endResult = result;
        scene._phase = 'end';
        scene._outroTimer = 20;
        scene._battleStateFinished = true;
        battleStateNoteField(rec, '_phase');
        battleStateNoteField(rec, '_endResult');
        battleStateNoteField(rec, '_outroTimer');
        battleStateCloseWindows(scene);
        invalidateBattlePresentationCache();
    }

    var BS_NORMALIZABLE_GUARD = 32768 | 65536 | 131072 | 32 |
        512 | 1024 | 2048 | 16384;

    function battleStateNormalizeInPlace(scene, observed,
            guardMask, rec) {
        var idx = battleStateIndex(observed.state);
        if (idx === 13) return false;
        if (!guardMask ||
                (guardMask & ~BS_NORMALIZABLE_GUARD)) {
            return false;
        }
        if ((guardMask & 16384) && idx > 8) return false;
        if (!Array.isArray(scene._turnQueue) &&
                scene._phase === 'turn_queue' &&
                !scene._activeStep) {
            return false;
        }
        if (!Array.isArray(scene._hitQueue)) {
            scene._hitQueue = [];
            rec.mask |= 256;
        }
        if (!Array.isArray(scene._turnQueue)) {
            var owner = (scene._activeStep &&
                (scene._activeStep.battler ||
                 scene._activeStep.counterer)) ||
                scene._currentBattler;
            if (scene._phase === 'turn_queue' && owner &&
                    scene._activeStep &&
                    scene._activeStep.kind !==
                        'turn_end_status') {
                scene._turnQueue = [{
                    kind: 'turn_end_status', battler: owner
                }];
            } else {
                scene._turnQueue = [];
            }
            battleStateNoteField(rec, '_turnQueue');
        }
        if (!scene._counteredBattlerIds ||
                typeof scene._counteredBattlerIds !== 'object') {
            scene._counteredBattlerIds = {};
            rec.mask |= 32;
        }
        if (scene._resolveTimer != null &&
                (!isFinite(scene._resolveTimer) ||
                 scene._resolveTimer < 0)) {
            scene._resolveTimer = null;
            rec.mask |= 512;
        }
        if (guardMask & 32) {
            battleStateClearMask(scene, 16 | 8192, rec);
            battleStateClearTargetExtras(scene, rec);
        }
        if (guardMask & 512) {
            battleStateClearMask(scene, 4 | 8, rec);
        }
        if (guardMask & 1024) {
            battleStateClearMask(scene, 256, rec);
        }
        if (guardMask & 2048) {
            battleStateClearMask(scene, 64, rec);
        }
        if (guardMask & 16384) {
            scene._endResult = null;
            rec.mask |= 2048;
        }
        invalidateBattlePresentationCache();
        return true;
    }

    function battleStateRecover(scene, fromState, observed,
            guardMask, legal, event) {
        var rec = {
            status: 'applied', route: '', reason: '',
            mask: 0, fields: [], to: observed.state,
            error: null
        };
        invalidateBattlePresentationCache();
        var roster = battleStateRoster(scene);
        try {
            var result =
                battleStateResultName(scene._endResult) ||
                battleStateResultName(
                    scene._pendingDeathResult) ||
                (battleStateIndex(observed.state) >= 9 &&
                 battleStateIndex(observed.state) <= 11 ?
                    observed.state : null);
            if (observed.state === 'start' &&
                    (legal || event === 'initialize' ||
                     event === 'create' || event === 'start')) {
                // Scene (re)start boundary: stale results are
                // cleared, never routed back to terminal.
                rec.route = 'start_normalize';
                battleStateRecoverStart(scene, rec);
            } else if (scene._battleEndScreen) {
                rec.route = 'battle_end_preserve';
                battleStateRecoverBattleEnd(scene, roster, rec);
            } else if (result) {
                rec.route = 'terminal_result';
                battleStateRecoverTerminal(scene, result, rec);
            } else if (observed.state === 'battle_end') {
                rec.route = 'battle_end_preserve';
                battleStateRecoverBattleEnd(scene, roster, rec);
            } else if (!legal && fromState &&
                    battleStateIndex(fromState) >= 9) {
                // Terminal/battle_end exit to an active state
                // with the result lost: never resurrect.
                rec.route = 'terminal_result';
                battleStateRecoverTerminal(scene,
                    battleStateRosterResult(roster) || 'escape',
                    rec);
            } else {
                var normalized = false;
                if (legal && battleStateNormalizeInPlace(
                        scene, observed, guardMask, rec)) {
                    var check = battleStateDerive(scene,
                        scene._battleStateRecoveryScratch);
                    if (check.state === observed.state &&
                            !battleStateGuardMask(scene, check)) {
                        rec.route = 'normalize_payload';
                        normalized = true;
                    }
                }
                if (!normalized) {
                    var rosterResult =
                        battleStateRosterResult(roster);
                    if (rosterResult) {
                        rec.route = 'roster_terminal';
                        battleStateRecoverTerminal(
                            scene, rosterResult, rec);
                    } else if (roster &&
                            !roster.activeParty &&
                            !roster.activeEnemy) {
                        rec.route = 'terminal_result';
                        battleStateRecoverTerminal(
                            scene, 'escape', rec);
                    } else if (!battleStateRecoverActiveStep(
                            scene, roster, rec) &&
                            !battleStateRecoverCandidate(
                                scene, roster, rec) &&
                            !battleStateRecoverQueueResume(
                                scene, roster, rec)) {
                        rec.route = 'charge';
                        battleStateRecoverCharge(scene, rec);
                    }
                }
            }
        } catch (e) {
            rec.error = String(e && e.message || e).slice(0, 80);
            try {
                battleStateRecoverFallback(scene, roster, rec);
                rec.route = 'fallback_battle_end';
                rec.status = 'fallback';
            } catch (e2) {
                rec.status = 'failed';
            }
        }
        var finalDerived = battleStateDerive(scene,
            scene._battleStateRecoveryScratch);
        var finalGuard = battleStateGuardMask(
            scene, finalDerived);
        if ((finalDerived.state === 'unknown' || finalGuard) &&
                rec.route !== 'fallback_battle_end' &&
                rec.status !== 'failed') {
            try {
                battleStateRecoverFallback(scene, roster, rec);
                rec.route = 'fallback_battle_end';
                rec.status = 'fallback';
                finalDerived = battleStateDerive(scene,
                    scene._battleStateRecoveryScratch);
                finalGuard = battleStateGuardMask(
                    scene, finalDerived);
            } catch (e3) {
                rec.status = 'failed';
            }
        }
        if (finalDerived.state === 'unknown' || finalGuard) {
            rec.status = 'failed';
        }
        rec.to = finalDerived.state;
        rec.finalInvalidMask = finalDerived.invalidMask;
        rec.finalFlags = finalDerived.flags;
        rec.finalGuardMask = finalGuard;
        rec.reason = (legal ? 'guard_failure' :
            'illegal_transition') + ':' + rec.route +
            (rec.error ? ':' + rec.error : '');
        invalidateBattlePresentationCache();
        return rec;
    }

    // Resume a valid active step whose payload survived;
    // aborted execute steps fall through to candidate input.
    function battleStateRecoverActiveStep(scene, roster, rec) {
        var step = scene._activeStep;
        if (!step || typeof step !== 'object') return false;
        if (step.kind === 'turn_start_negative_status' ||
                step.kind === 'turn_start_positive_status') {
            if (!battleStateCandidateKind(step.battler, roster)) {
                return false;
            }
            rec.route = 'turn_start';
            battleStateRecoverTurnStart(scene, step.battler, rec);
            return true;
        }
        if (step.kind === 'action_execute' && !step.started &&
                step.action &&
                battleStateBattlerActive(step.action.attacker) &&
                battleStateCandidateKind(
                    step.battler || step.action.attacker,
                    roster)) {
            rec.route = 'queue_resume';
            battleStateClearMask(scene,
                BS_RECOVERY_TRANSIENT & ~2, rec);
            battleStateClearBogusResults(scene, rec);
            battleStateClearTargetExtras(scene, rec);
            if (!Array.isArray(scene._turnQueue)) {
                scene._turnQueue = battleStateTurnEndTail(
                    scene, step.battler || step.action.attacker);
                battleStateNoteField(rec, '_turnQueue');
            }
            scene._phase = 'turn_queue';
            scene._currentBattler =
                battleStateQueueOwner(scene) ||
                step.battler || step.action.attacker;
            battleStateNoteField(rec, '_phase');
            battleStateNoteField(rec, '_currentBattler');
            invalidateBattlePresentationCache();
            return true;
        }
        if (step.kind === 'counter_attack' &&
                battleStateBattlerActive(step.counterer) &&
                battleStateBattlerActive(step.originalAttacker) &&
                !(typeof areSameSideBattlers === 'function' &&
                  areSameSideBattlers(step.counterer,
                      step.originalAttacker))) {
            rec.route = 'queue_resume';
            battleStateClearMask(scene,
                BS_RECOVERY_TRANSIENT & ~2, rec);
            battleStateClearBogusResults(scene, rec);
            battleStateClearTargetExtras(scene, rec);
            if (!Array.isArray(scene._turnQueue)) {
                scene._turnQueue = battleStateTurnEndTail(
                    scene, step.originalAttacker);
                battleStateNoteField(rec, '_turnQueue');
            }
            scene._phase = 'turn_queue';
            scene._currentBattler =
                battleStateQueueOwner(scene) || step.counterer;
            battleStateNoteField(rec, '_phase');
            battleStateNoteField(rec, '_currentBattler');
            invalidateBattlePresentationCache();
            return true;
        }
        if (step.kind === 'turn_end_status' &&
                battleStateBattlerActive(step.battler)) {
            rec.route = 'queue_resume';
            battleStateClearMask(scene,
                BS_RECOVERY_TRANSIENT & ~2, rec);
            battleStateClearBogusResults(scene, rec);
            battleStateClearTargetExtras(scene, rec);
            if (!Array.isArray(scene._turnQueue)) {
                scene._turnQueue = [];
                battleStateNoteField(rec, '_turnQueue');
            }
            scene._phase = 'turn_queue';
            scene._currentBattler = step.battler;
            battleStateNoteField(rec, '_phase');
            battleStateNoteField(rec, '_currentBattler');
            invalidateBattlePresentationCache();
            return true;
        }
        return false;
    }

    function battleStateRecoverCandidate(scene, roster, rec) {
        var head = (Array.isArray(scene._turnQueue) &&
            scene._turnQueue.length > 0) ?
            scene._turnQueue[0] : null;
        var candidates = [
            scene._activeStep &&
                (scene._activeStep.battler ||
                 scene._activeStep.counterer),
            scene._currentBattler,
            head && (head.battler || head.counterer),
            scene._pendingTargetAction &&
                scene._pendingTargetAction.attacker,
            scene._pendingAction &&
                scene._pendingAction.attacker
        ];
        for (var i = 0; i < candidates.length; i++) {
            var battler = candidates[i];
            var kind = battleStateCandidateKind(battler, roster);
            if (!kind) continue;
            if (i === 2 && head &&
                    (head.kind === 'action_execute' ||
                     head.kind === 'counter_attack' ||
                     head.kind === 'turn_end_status' ||
                     head.kind ===
                         'turn_start_negative_status' ||
                     head.kind ===
                         'turn_start_positive_status')) {
                // Queue payload resume is tried by the caller
                // after candidate recovery; do not fabricate
                // input over a valid queued step.
                return false;
            }
            if (kind === 'actor') {
                rec.route = 'input';
                battleStateRecoverInput(scene, battler, rec);
            } else {
                rec.route = 'enemy_think';
                battleStateRecoverEnemyThink(
                    scene, battler, rec);
            }
            return true;
        }
        return false;
    }

    function battleStateResultName(result) {
        if (result === 'victory') return 'victory';
        if (result === 'defeat') return 'defeat';
        if (result === 'escape') return 'escape';
        return null;
    }

    function battleStateIsThinkBattler(battler, step) {
        if (!battler) return false;
        if (battler._isPixie) return true;
        if (step && (step._forcedTarget || step._chosenAction)) {
            return true;
        }
        return !!(battler.isEnemy && battler.isEnemy());
    }

    function battleStateDerive(scene, out) {
        var phase = scene._phase || null;
        var queue = Array.isArray(scene._turnQueue) ?
            scene._turnQueue : null;
        var hitQueue = Array.isArray(scene._hitQueue) ?
            scene._hitQueue : null;
        var activeStep = scene._activeStep || null;
        var nextStep = (queue && queue.length > 0) ? queue[0] : null;
        var step = activeStep ||
            (phase === 'turn_queue' ? nextStep : null);
        var stepKind = step ? (step.kind || null) : null;
        var action = scene._pendingAction ||
            (step && step.action) || scene._pendingTargetAction ||
            (step && step._chosenAction) || null;
        var battler = (step && (step.battler || step.counterer)) ||
            scene._currentBattler ||
            (action && action.attacker) || null;
        var targetActive = !!(scene._pendingTargetAction &&
            Array.isArray(scene._targetPool) &&
            scene._targetPool.length > 0 &&
            (phase === 'target_select' ||
             (phase === 'turn_queue' && activeStep &&
              activeStep.kind === 'action_select_target')));
        var invalidMask = 0;
        var state = 'unknown';

        if (!queue || !hitQueue) invalidMask |= 32768;
        if (!scene._counteredBattlerIds ||
                typeof scene._counteredBattlerIds !== 'object') {
            invalidMask |= 65536;
        }
        if (scene._resolveTimer != null &&
                (!isFinite(scene._resolveTimer) ||
                 scene._resolveTimer < 0)) {
            invalidMask |= 131072;
        }
        if (scene._endResult &&
                !battleStateResultName(scene._endResult)) {
            invalidMask |= 16384;
        }

        if (scene._battleStateFinished || scene._battleEndScreen) {
            state = 'battle_end';
        } else if (phase === 'end') {
            state = battleStateResultName(scene._endResult) ||
                'battle_end';
            if (!scene._endResult) invalidMask |= 4096;
        } else if (phase === 'death_anim') {
            state = battleStateResultName(
                scene._pendingDeathResult) || 'unknown';
            if (!scene._pendingDeathResult) invalidMask |= 8192;
        } else if (targetActive || phase === 'target_select') {
            state = 'target_select';
            if (!targetActive) invalidMask |= 16;
        } else if (phase === 'command') {
            state = 'input';
        } else if (phase === 'init' || phase === 'start') {
            state = 'start';
        } else if (phase === 'charge') {
            state = 'charge';
        } else if (phase === 'enemy_turn') {
            state = 'enemy_think';
        } else if (phase === 'resolve') {
            state = (action && action.source === 'counter') ?
                'counter_resolve' : 'action_resolve';
            if (!scene._pendingAction) invalidMask |= 64;
        } else if (phase === 'turn_queue') {
            if (!scene._currentBattler) invalidMask |= 4;
            if (!step) {
                state = 'turn_end';
                invalidMask |= 8;
            } else if (stepKind === 'turn_start_negative_status' ||
                    stepKind === 'turn_start_positive_status') {
                state = 'turn_start';
            } else if (stepKind === 'action_select_target') {
                state = battleStateIsThinkBattler(
                    step.battler || scene._currentBattler, step) ?
                    'enemy_think' : 'input';
            } else if (stepKind === 'action_execute') {
                state = (action && action.source === 'counter') ?
                    'counter_resolve' : 'action_resolve';
                if (!action) invalidMask |= 128;
            } else if (stepKind === 'counter_attack') {
                state = 'counter_resolve';
                if (!step.counterer || !step.originalAttacker) {
                    invalidMask |= 256;
                }
            } else if (stepKind === 'turn_end_status') {
                state = 'turn_end';
            } else {
                invalidMask |= 2;
            }
        } else {
            invalidMask |= 1;
        }

        if (scene._pendingTargetAction &&
                state !== 'target_select') {
            invalidMask |= 32;
        }
        if ((scene._magicalCastState || scene._itemUseState) &&
                !scene._pendingAction &&
                !(activeStep &&
                  activeStep.kind === 'action_execute')) {
            invalidMask |= 512;
        }
        if (hitQueue && hitQueue.length > 0 &&
                !scene._pendingAction && !scene._basicDashState &&
                !(activeStep &&
                  activeStep.kind === 'action_execute')) {
            invalidMask |= 1024;
        }
        if (scene._fleeSucceeded && phase !== 'end' &&
                phase !== 'resolve' &&
                !(activeStep &&
                  activeStep.kind === 'action_execute')) {
            invalidMask |= 2048;
        }

        var dashPhase = scene._basicDashState ?
            scene._basicDashState.phase : null;
        var dashCode = dashPhase === 'dash_out' ? 1 :
            dashPhase === 'action_wait' ? 2 :
            dashPhase === 'dash_return' ? 3 :
            dashPhase === 'done' ? 4 :
            dashPhase === 'goal_hold' ? 5 : dashPhase ? 6 : 0;
        var flags = 0;
        if (scene._magicalCastState) {
            flags |= scene._magicalCastState.completed ? 2 : 1;
        }
        if (scene._itemUseState) {
            flags |= scene._itemUseState.completed ? 8 : 4;
        }
        if (scene._fleeSucceeded) flags |= 16;
        if (scene._actionStarted) flags |= 32;
        if (scene._pendingTargetAction) flags |= 64;
        if (scene._battleEndScreen) flags |= 128;
        if (scene._pendingDeathResult) flags |= 256;
        if (scene._pixieEndHold) flags |= 512;
        if (nextStep && nextStep.kind === 'counter_attack') {
            flags |= 8192;
        }
        flags |= dashCode * 1024;

        out.state = state;
        out.phase = phase;
        out.step = step;
        out.activeStep = activeStep;
        out.nextStep = nextStep;
        out.action = action;
        out.battler = battler;
        out.invalidMask = invalidMask;
        out.flags = flags;
        return out;
    }

    function battleStateInvalidText(mask) {
        return battleStateMaskText(mask, BATTLE_STATE_INVALID);
    }

    function battleStateNewEntry() {
        return {
            seq: 0, frame: null, from: null, to: null,
            event: null, reason: null, phase: null,
            stepKind: null, nextStepKind: null, battler: '',
            actionType: null, actionSource: null, skillId: 0,
            itemId: 0, targetCount: 0, turnQueueLength: 0,
            hitQueueLength: 0, resolveTimer: null,
            magicalCast: 'none', itemUse: 'none',
            fleeSucceeded: false, counteredCount: 0,
            endResult: null, invalidMask: 0, invalid: '',
            legal: true, guardMask: 0, guard: '',
            cleanupMask: 0, cleanup: '',
            warningMask: 0, warning: '',
            recovery: '', recoveryFrom: null,
            recoveryTo: null, recoveryReason: null,
            recoveryMask: 0, recoveryFields: '',
            finalState: null,
            flags: 0
        };
    }

    function resetBattleStateLog(scene) {
        var entries = [];
        for (var i = 0; i < BATTLE_STATE_LOG_CAPACITY; i++) {
            entries.push(battleStateNewEntry());
        }
        scene._battleStateLogEntries = entries;
        scene._battleStateLogHead = 0;
        scene._battleStateLogCount = 0;
        scene._battleStateSeq = 0;
        scene._battleStateLast = null;
        scene._battleStateLastInvalidMask = -1;
        scene._battleStateLastFlags = -1;
        scene._battleStateLastGuardMask = -1;
        scene._battleStateWarningCount = 0;
        scene._battleStateIllegalCount = 0;
        scene._battleStateGuardCount = 0;
        scene._battleStateCleanupCount = 0;
        scene._battleStateRecoveryCount = 0;
        scene._battleStateRecoverySuppressedCount = 0;
        scene._battleStateRecoveryFailureCount = 0;
        scene._battleStateLastRecovery = null;
        scene._battleStateRecoverySignature = null;
        scene._battleStateEnforcing = false;
        scene._battleStateFinished = false;
        scene._battleStateScratch = {
            state: null, phase: null, step: null,
            activeStep: null, nextStep: null, action: null,
            battler: null, invalidMask: 0, flags: 0
        };
        scene._battleStateRecoveryScratch = {
            state: null, phase: null, step: null,
            activeStep: null, nextStep: null, action: null,
            battler: null, invalidMask: 0, flags: 0
        };
    }

    function ensureBattleStateLog(scene) {
        if (!scene._battleStateLogEntries ||
                !scene._battleStateScratch ||
                !scene._battleStateRecoveryScratch) {
            resetBattleStateLog(scene);
        }
    }

    function battleStateRecoverySignature(scene, fromState,
            derived, guardMask, legal) {
        var battler = '';
        try {
            battler = !derived.battler ? '' :
                derived.battler._isPixie ? 'pixie' :
                (scene._battlerUid ?
                    scene._battlerUid(derived.battler) : '');
        } catch (e) {
            battler = '';
        }
        return [derived.state, guardMask,
            derived.phase || '',
            derived.step ? (derived.step.kind || '') : '',
            battler,
            derived.action ? (derived.action.type || '') : '',
            derived.action ? (derived.action.source || '') : '',
            derived.action ? (derived.action.skillId || 0) : 0,
            derived.action ? (derived.action.itemId || 0) : 0,
            Array.isArray(scene._turnQueue) ?
                scene._turnQueue.length : -1,
            Array.isArray(scene._hitQueue) ?
                scene._hitQueue.length : -1].join('|');
        // Result fields are excluded: a failed recovery may
        // itself set _endResult before failing, and that
        // mutation must not re-arm the same invalid signature.
    }

    // Enforcement boundary. Legal transition: apply the
    // stale-field cleanup mask, then evaluate guards on the
    // cleaned state. Illegal transition or guard failure:
    // one safe recovery attempt, suppressed for a repeated
    // unchanged invalid signature until a valid observation
    // re-arms it. Nested observations raised by recovery
    // mechanisms (endBattle/finishTurn) derive only; the
    // outer boundary logs the single ring entry.
    function observeBattleState(scene, event, reason) {
        if (!scene) return null;
        ensureBattleStateLog(scene);
        if (scene._battleStateEnforcing) {
            return battleStateDerive(scene,
                scene._battleStateRecoveryScratch).state;
        }
        var derived = battleStateDerive(
            scene, scene._battleStateScratch);
        var guardMask = battleStateGuardMask(scene, derived);
        if (scene._battleStateLast === derived.state &&
                scene._battleStateLastInvalidMask ===
                    derived.invalidMask &&
                scene._battleStateLastFlags === derived.flags &&
                scene._battleStateLastGuardMask === guardMask) {
            return derived.state;
        }
        var fromState = scene._battleStateLast;
        var observedState = derived.state;
        var observedPhase = derived.phase;
        var observedStepKind = derived.step ?
            (derived.step.kind || null) : null;
        var observedNextStepKind = derived.nextStep ?
            (derived.nextStep.kind || null) : null;
        var observedInvalidMask = derived.invalidMask;
        var observedFlags = derived.flags;
        var action = derived.action;
        var battlerText = '';
        try {
            battlerText = !derived.battler ? '' :
                derived.battler._isPixie ? 'pixie' :
                (scene._battlerUid ?
                    scene._battlerUid(derived.battler) : '');
        } catch (e) {
            battlerText = '';
        }
        var counteredCount = battleStateCounteredCount(scene);
        var legal = battleStateValidateTransition(
            fromState, observedState);
        var cleanupMask = legal ?
            battleStateCleanupWouldClear(scene, fromState,
                observedState, counteredCount) : 0;
        var entryTurnQueueLength =
            Array.isArray(scene._turnQueue) ?
                scene._turnQueue.length : -1;
        var entryHitQueueLength =
            Array.isArray(scene._hitQueue) ?
                scene._hitQueue.length : -1;
        var entryResolveTimer = scene._resolveTimer == null ?
            null : scene._resolveTimer;
        var entryMagicalCast = !scene._magicalCastState ?
            'none' : scene._magicalCastState.completed ?
                'completed' : 'active';
        var entryItemUse = !scene._itemUseState ? 'none' :
            scene._itemUseState.completed ?
                'completed' : 'active';
        var entryFleeSucceeded = !!scene._fleeSucceeded;
        var entryEndResult = scene._endResult ||
            scene._pendingDeathResult || null;

        scene._battleStateEnforcing = true;
        var recovery = null;
        var finalState = observedState;
        var finalInvalidMask = observedInvalidMask;
        var finalFlags = observedFlags;
        var finalGuardMask = guardMask;
        try {
            if (cleanupMask) {
                battleStateApplyCleanup(scene, cleanupMask);
                var cleaned = battleStateDerive(scene,
                    scene._battleStateRecoveryScratch);
                finalState = cleaned.state;
                finalInvalidMask = cleaned.invalidMask;
                finalFlags = cleaned.flags;
                guardMask = battleStateGuardMask(scene, cleaned);
                finalGuardMask = guardMask;
            }
            if (!legal || guardMask) {
                var signature = battleStateRecoverySignature(
                    scene, fromState, derived, guardMask, legal);
                if (signature ===
                        scene._battleStateRecoverySignature) {
                    recovery = {
                        status: 'suppressed', route: '',
                        reason: (legal ? 'guard_failure' :
                            'illegal_transition') +
                            ':suppressed',
                        mask: 0, fields: [], to: finalState
                    };
                    scene._battleStateRecoverySuppressedCount++;
                } else {
                    scene._battleStateRecoverySignature =
                        signature;
                    recovery = battleStateRecover(scene,
                        fromState, derived, guardMask, legal,
                        event);
                    scene._battleStateRecoveryCount++;
                    if (recovery.status === 'failed') {
                        scene._battleStateRecoveryFailureCount++;
                    }
                    finalState = recovery.to;
                    finalInvalidMask = recovery.finalInvalidMask;
                    finalFlags = recovery.finalFlags;
                    finalGuardMask = recovery.finalGuardMask;
                    if (!finalGuardMask &&
                            finalState !== 'unknown') {
                        // Recovery reached a guard-valid safe
                        // state; a later identical corruption
                        // is a new event, not a loop.
                        scene._battleStateRecoverySignature =
                            null;
                    }
                }
            } else {
                scene._battleStateRecoverySignature = null;
            }
        } finally {
            scene._battleStateEnforcing = false;
        }

        var warningMask = (legal ? 0 : 1) |
            (guardMask ? 2 : 0) | (cleanupMask ? 4 : 0);
        if (warningMask) {
            scene._battleStateWarningCount++;
            if (warningMask & 1) {
                scene._battleStateIllegalCount++;
            }
            if (warningMask & 2) scene._battleStateGuardCount++;
            if (warningMask & 4) {
                scene._battleStateCleanupCount++;
            }
        }
        var entry = scene._battleStateLogEntries[
            scene._battleStateLogHead];
        entry.seq = ++scene._battleStateSeq;
        entry.frame = (typeof Graphics !== 'undefined' &&
            Graphics && isFinite(Graphics.frameCount)) ?
            Graphics.frameCount : null;
        entry.from = fromState;
        entry.to = observedState;
        entry.event = event || 'observe';
        entry.reason = reason || null;
        entry.phase = observedPhase;
        entry.stepKind = observedStepKind;
        entry.nextStepKind = observedNextStepKind;
        entry.battler = battlerText;
        entry.actionType = action ? (action.type || null) : null;
        entry.actionSource = action ?
            (action.source || null) : null;
        entry.skillId = action ? (action.skillId || 0) : 0;
        entry.itemId = action ? (action.itemId || 0) : 0;
        entry.targetCount = (action &&
            Array.isArray(action.targets)) ?
            action.targets.length : 0;
        entry.turnQueueLength = entryTurnQueueLength;
        entry.hitQueueLength = entryHitQueueLength;
        entry.resolveTimer = entryResolveTimer;
        entry.magicalCast = entryMagicalCast;
        entry.itemUse = entryItemUse;
        entry.fleeSucceeded = entryFleeSucceeded;
        entry.counteredCount = counteredCount;
        entry.endResult = entryEndResult;
        entry.invalidMask = observedInvalidMask;
        entry.invalid = battleStateInvalidText(
            observedInvalidMask);
        entry.legal = legal;
        entry.guardMask = guardMask;
        entry.guard = battleStateInvalidText(guardMask);
        entry.cleanupMask = cleanupMask;
        entry.cleanup = battleStateMaskText(
            cleanupMask, BATTLE_STATE_CLEANUP_FIELDS);
        entry.warningMask = warningMask;
        entry.warning = battleStateMaskText(
            warningMask, BATTLE_STATE_WARNING_KINDS);
        entry.recovery = recovery ? recovery.status : '';
        entry.recoveryFrom = recovery ? observedState : null;
        entry.recoveryTo = recovery ? recovery.to : null;
        entry.recoveryReason = recovery ?
            recovery.reason : null;
        entry.recoveryMask = recovery ? recovery.mask : 0;
        entry.recoveryFields = '';
        if (recovery) {
            var fieldNames = [];
            var maskText = battleStateMaskText(recovery.mask,
                BATTLE_STATE_CLEANUP_FIELDS);
            if (maskText) {
                fieldNames = maskText.split(',');
            }
            for (var fi = 0; fi < recovery.fields.length;
                    fi++) {
                if (fieldNames.indexOf(
                        recovery.fields[fi]) < 0) {
                    fieldNames.push(recovery.fields[fi]);
                }
            }
            entry.recoveryFields = fieldNames.join(',');
        }
        entry.finalState = finalState;
        entry.flags = observedFlags;
        if (recovery && recovery.status !== 'suppressed') {
            scene._battleStateLastRecovery = {
                seq: entry.seq,
                frame: entry.frame,
                from: observedState,
                to: recovery.to,
                status: recovery.status,
                route: recovery.route,
                reason: recovery.reason,
                mask: recovery.mask,
                fields: entry.recoveryFields
            };
        }
        scene._battleStateLogHead =
            (scene._battleStateLogHead + 1) %
            BATTLE_STATE_LOG_CAPACITY;
        if (scene._battleStateLogCount <
                BATTLE_STATE_LOG_CAPACITY) {
            scene._battleStateLogCount++;
        }
        scene._battleStateLast = finalState;
        scene._battleStateLastInvalidMask = finalInvalidMask;
        scene._battleStateLastFlags = finalFlags;
        scene._battleStateLastGuardMask = finalGuardMask;
        return finalState;
    }

    function battleStateLastRecoverySnapshot(scene) {
        if (!scene || !scene._battleStateLastRecovery) {
            return null;
        }
        var last = scene._battleStateLastRecovery;
        return {
            seq: last.seq, frame: last.frame,
            from: last.from, to: last.to,
            status: last.status, route: last.route,
            reason: last.reason, mask: last.mask,
            fields: last.fields
        };
    }

    function battleStateSnapshot(scene) {
        if (!scene) return null;
        ensureBattleStateLog(scene);
        var derived = battleStateDerive(scene, {
            state: null, phase: null, step: null,
            activeStep: null, nextStep: null, action: null,
            battler: null, invalidMask: 0, flags: 0
        });
        var guardMask = battleStateGuardMask(scene, derived);
        return {
            state: derived.state,
            // Phase 02 snapshot defect: a duplicate phase key
            // overwrote the derived battle phase with the
            // migration phase number. battlePhase carries the
            // derived phase; phase keeps the numeric value.
            battlePhase: derived.phase,
            stepKind: derived.step ?
                (derived.step.kind || null) : null,
            nextStepKind: derived.nextStep ?
                (derived.nextStep.kind || null) : null,
            invalidMask: derived.invalidMask,
            invalid: battleStateInvalidText(derived.invalidMask),
            guardMask: guardMask,
            guard: battleStateInvalidText(guardMask),
            flags: derived.flags,
            logCount: scene._battleStateLogCount,
            logCapacity: BATTLE_STATE_LOG_CAPACITY,
            seq: scene._battleStateSeq,
            phase: 4,
            enforcement: true,
            warningOnly: false,
            cleanupMode: 'apply',
            warningCount: scene._battleStateWarningCount || 0,
            illegalTransitionCount:
                scene._battleStateIllegalCount || 0,
            guardFailureCount: scene._battleStateGuardCount || 0,
            cleanupAppliedCount:
                scene._battleStateCleanupCount || 0,
            cleanupDryRunCount:
                scene._battleStateCleanupCount || 0,
            recoveryCount:
                scene._battleStateRecoveryCount || 0,
            recoverySuppressedCount:
                scene._battleStateRecoverySuppressedCount || 0,
            recoveryFailureCount:
                scene._battleStateRecoveryFailureCount || 0,
            lastRecovery: battleStateLastRecoverySnapshot(scene)
        };
    }

    // Phase 04 invariant probe. On-demand only: allocation is
    // confined to this call, state is never mutated (the
    // selector is read only through its existing cache, never
    // rebuilt), and failures are bounded by the fixed code
    // table below. Legal settled states return ok:true; a
    // probe taken between a mutation and its observation
    // boundary may legitimately report the transient it sees.
    var BATTLE_STATE_INVARIANT_CODES = Object.freeze([
        [1, 'scene_missing'],
        [2, 'state_unknown'],
        [4, 'guard_failure'],
        [8, 'turn_queue_not_array'],
        [16, 'hit_queue_not_array'],
        [32, 'target_pool_not_array'],
        [64, 'countered_not_object'],
        [128, 'timer_invalid'],
        [256, 'pending_action_outside_resolve'],
        [512, 'pending_action_attacker_missing'],
        [1024, 'pending_target_outside_select'],
        [2048, 'target_index_out_of_range'],
        [4096, 'target_pool_without_pending'],
        [8192, 'cast_without_action'],
        [16384, 'item_without_action'],
        [32768, 'cast_and_item_both'],
        [65536, 'action_started_without_action'],
        [131072, 'flee_outside_resolve'],
        [262144, 'counter_participants_missing'],
        [524288, 'result_in_active_state'],
        [1048576, 'terminal_result_mismatch'],
        [2097152, 'end_screen_without_result'],
        [4194304, 'selector_phase_mismatch'],
        [8388608, 'ring_bound_exceeded'],
        [16777216, 'counter_negative'],
        [33554432, 'dash_without_action'],
        [67108864, 'hit_queue_without_action'],
        [134217728, 'queue_step_unknown'],
        [268435456, 'countered_value_invalid']
    ]);
    // Phase 04 flag audit. Removed flags were proven redundant
    // by grep across enabled plugins plus runtime probes:
    // _targetAllMode duplicated isAllTargetScope(scope) of the
    // pending target action (selector now derives it from the
    // scope it already computes); _targetEnemy duplicated
    // _targetPool[_targetIndex]; _aliveEnemies aliased the
    // target pool with no enabled reader; _enemyThinkTimer
    // was write-only after think timing moved to
    // step.thinkTimer. Every retained field below is
    // authoritative payload, a one-shot latch with no
    // derivable equivalent, or a compatibility surface.
    var BATTLE_STATE_FLAG_AUDIT = Object.freeze({
        removed: Object.freeze([
            '_targetAllMode:derived_from_pending_action_scope',
            '_targetEnemy:derived_from_target_pool_index',
            '_aliveEnemies:pool_alias_no_enabled_reader',
            '_enemyThinkTimer:write_only_step_think_timer_owns'
        ]),
        retained: Object.freeze([
            '_phase:authoritative_phase_payload',
            '_currentBattler:turn_owner_payload',
            '_pendingAction:resolving_action_payload',
            '_activeStep:current_step_payload',
            '_turnQueue:queued_steps_payload',
            '_hitQueue:scheduled_hits_payload',
            '_resolveTimer:resolve_deadline_payload',
            '_magicalCastState:cast_clock_payload',
            '_itemUseState:item_clock_payload',
            '_fleeSucceeded:flee_outcome_latch',
            '_counteredBattlerIds:counter_once_map_payload',
            '_actionStarted:begin_once_latch_beams_reader',
            '_pendingTargetAction:selection_action_payload',
            '_targetPool:selection_pool_payload',
            '_targetIndex:selection_cursor_payload',
            '_targetAutoTargets:random_scope_targets_payload',
            '_targetReturnSource:cancel_return_payload',
            '_basicDashState:dash_clock_payload',
            '_endResult:terminal_result_payload',
            '_pendingDeathResult:death_outro_result_payload',
            '_battleEndScreen:end_screen_object_payload',
            '_battleEndState:end_screen_mode_payload',
            '_battleEndExiting:exit_once_latch',
            '_deathOutroDone:outro_once_latch',
            '_rewardsGranted:rewards_once_latch',
            '_battleStateFinished:terminal_latch',
            '_pixieEndHold:end_sequence_hold_latch',
            'menuOpened:menu_open_once_latch',
            '_pendingRightClickCancel:input_edge_latch'
        ])
    });

    function battleStateTimerValid(value) {
        return value == null ||
            (isFinite(value) && value >= 0);
    }

    function battleStateInvariants(scene) {
        if (!scene) {
            return {
                ok: false, state: null, battlePhase: null,
                phase: 4, failureMask: 1,
                failures: ['scene_missing'],
                guardMask: 0, guardFailures: [],
                invalidMask: 0, selectorChecked: false,
                logCount: 0,
                logCapacity: BATTLE_STATE_LOG_CAPACITY,
                seq: 0
            };
        }
        var derived = battleStateDerive(scene, {
            state: null, phase: null, step: null,
            activeStep: null, nextStep: null, action: null,
            battler: null, invalidMask: 0, flags: 0
        });
        var guardMask = battleStateGuardMask(scene, derived);
        var idx = battleStateIndex(derived.state);
        var mask = 0;
        if (derived.state === 'unknown') mask |= 2;
        if (guardMask) mask |= 4;
        if (!Array.isArray(scene._turnQueue)) mask |= 8;
        if (!Array.isArray(scene._hitQueue)) mask |= 16;
        if (scene._targetPool != null &&
                !Array.isArray(scene._targetPool)) {
            mask |= 32;
        }
        if (!scene._counteredBattlerIds ||
                typeof scene._counteredBattlerIds !== 'object' ||
                Array.isArray(scene._counteredBattlerIds)) {
            mask |= 64;
        }
        if (!battleStateTimerValid(scene._resolveTimer) ||
                !battleStateTimerValid(scene._outroTimer) ||
                !battleStateTimerValid(scene._deathOutroTimer) ||
                !battleStateTimerValid(scene._chargeDelayTimer)) {
            mask |= 128;
        }
        var resolving = idx === 6 || idx === 7;
        var executeStep = !!(derived.activeStep &&
            derived.activeStep.kind === 'action_execute');
        if (scene._pendingAction && !resolving) mask |= 256;
        if (scene._pendingAction &&
                !scene._pendingAction.attacker) {
            mask |= 512;
        }
        if (scene._pendingTargetAction &&
                derived.state !== 'target_select') {
            mask |= 1024;
        }
        if (derived.state === 'target_select' &&
                Array.isArray(scene._targetPool) &&
                scene._targetPool.length > 0 &&
                (!isFinite(scene._targetIndex) ||
                 scene._targetIndex < 0 ||
                 scene._targetIndex >=
                     scene._targetPool.length)) {
            mask |= 2048;
        }
        if (Array.isArray(scene._targetPool) &&
                scene._targetPool.length > 0 &&
                !scene._pendingTargetAction) {
            mask |= 4096;
        }
        if (scene._magicalCastState && !scene._pendingAction &&
                !executeStep) {
            mask |= 8192;
        }
        if (scene._itemUseState && !scene._pendingAction &&
                !executeStep) {
            mask |= 16384;
        }
        if (scene._magicalCastState && scene._itemUseState) {
            mask |= 32768;
        }
        if (scene._actionStarted && !scene._pendingAction &&
                !executeStep) {
            mask |= 65536;
        }
        if (scene._fleeSucceeded && !resolving &&
                scene._phase !== 'end') {
            mask |= 131072;
        }
        var counterStep = derived.step &&
            derived.step.kind === 'counter_attack' ?
            derived.step : null;
        var queuedCounter = derived.nextStep &&
            derived.nextStep.kind === 'counter_attack' ?
            derived.nextStep : null;
        if ((counterStep && (!counterStep.counterer ||
                !counterStep.originalAttacker)) ||
                (queuedCounter && (!queuedCounter.counterer ||
                 !queuedCounter.originalAttacker))) {
            mask |= 262144;
        }
        if (Array.isArray(scene._turnQueue)) {
            for (var qi = 0; qi < scene._turnQueue.length;
                    qi++) {
                var queued = scene._turnQueue[qi];
                var kind = queued && queued.kind;
                if (kind !== 'turn_start_negative_status' &&
                        kind !== 'turn_start_positive_status' &&
                        kind !== 'action_select_target' &&
                        kind !== 'action_execute' &&
                        kind !== 'counter_attack' &&
                        kind !== 'turn_end_status') {
                    mask |= 134217728;
                    break;
                }
            }
        }
        if (scene._counteredBattlerIds &&
                typeof scene._counteredBattlerIds === 'object') {
            for (var uid in scene._counteredBattlerIds) {
                if (Object.prototype.hasOwnProperty.call(
                        scene._counteredBattlerIds, uid) &&
                        scene._counteredBattlerIds[uid] !== true) {
                    mask |= 268435456;
                    break;
                }
            }
        }
        if (Array.isArray(scene._hitQueue)) {
            for (var hi = 0; hi < scene._hitQueue.length;
                    hi++) {
                var hit = scene._hitQueue[hi];
                if (!hit || !isFinite(hit.triggerFrame) ||
                        hit.triggerFrame < 0) {
                    mask |= 128;
                    break;
                }
            }
        }
        var endName = battleStateResultName(scene._endResult);
        var deathName = battleStateResultName(
            scene._pendingDeathResult);
        if (idx <= 8 && (endName || deathName)) mask |= 524288;
        if ((scene._endResult && !endName) ||
                (scene._pendingDeathResult && !deathName) ||
                (endName && deathName && endName !== deathName) ||
                (idx >= 9 && idx <= 11 &&
                 (endName || deathName) !== derived.state) ||
                (derived.state === 'battle_end' &&
                 scene._pendingDeathResult)) {
            mask |= 1048576;
        }
        if ((scene._battleEndScreen || scene._battleEndState) &&
                !endName) {
            mask |= 2097152;
        }
        if (scene._basicDashState && !scene._pendingAction &&
                !executeStep &&
                scene._basicDashState.phase !== 'goal_hold' &&
                scene._basicDashState.phase !== 'done') {
            mask |= 33554432;
        }
        if (Array.isArray(scene._hitQueue) &&
                scene._hitQueue.length > 0 &&
                !scene._pendingAction && !executeStep &&
                !scene._basicDashState) {
            mask |= 67108864;
        }
        // Selector consistency, cache-read only: a settled
        // cached presentation must agree with derived target
        // selection. No cache means not checked, never built.
        var selectorChecked = false;
        var cached = (typeof selectorCachedPresentation ===
            'function') ? selectorCachedPresentation(scene) :
            null;
        if (cached && cached.targetSelection) {
            selectorChecked = true;
            var selection = cached.targetSelection;
            var expectActive =
                derived.state === 'target_select';
            if (!!selection.active !== expectActive) {
                mask |= 4194304;
            } else if (expectActive) {
                var caster = derived.battler;
                var scope = getActionScope(
                    scene._pendingTargetAction, caster);
                if (!!selection.allMode !==
                        isAllTargetScope(scope) ||
                        selection.selectedIndex !==
                            scene._targetIndex) {
                    mask |= 4194304;
                }
            }
        }
        var logCount = scene._battleStateLogCount || 0;
        if (logCount < 0 ||
                logCount > BATTLE_STATE_LOG_CAPACITY ||
                (scene._battleStateLogEntries &&
                 scene._battleStateLogEntries.length !==
                     BATTLE_STATE_LOG_CAPACITY) ||
                (scene._battleStateLogHead != null &&
                 (scene._battleStateLogHead < 0 ||
                  scene._battleStateLogHead >=
                      BATTLE_STATE_LOG_CAPACITY))) {
            mask |= 8388608;
        }
        var counters = [
            scene._battleStateWarningCount,
            scene._battleStateIllegalCount,
            scene._battleStateGuardCount,
            scene._battleStateCleanupCount,
            scene._battleStateRecoveryCount,
            scene._battleStateRecoverySuppressedCount,
            scene._battleStateRecoveryFailureCount,
            scene._battleStateSeq
        ];
        for (var ci = 0; ci < counters.length; ci++) {
            if (counters[ci] != null &&
                    (!isFinite(counters[ci]) ||
                     counters[ci] < 0)) {
                mask |= 16777216;
                break;
            }
        }
        var failureText = battleStateMaskText(
            mask, BATTLE_STATE_INVARIANT_CODES);
        var guardText = battleStateInvalidText(guardMask);
        return {
            ok: mask === 0,
            state: derived.state,
            battlePhase: derived.phase,
            phase: 4,
            failureMask: mask,
            failures: failureText ? failureText.split(',') : [],
            guardMask: guardMask,
            guardFailures: guardText ?
                guardText.split(',') : [],
            invalidMask: derived.invalidMask,
            selectorChecked: selectorChecked,
            logCount: logCount,
            logCapacity: BATTLE_STATE_LOG_CAPACITY,
            seq: scene._battleStateSeq || 0
        };
    }

    function battleStateLogSnapshot(scene) {
        if (!scene) return [];
        ensureBattleStateLog(scene);
        var result = [];
        var start = (scene._battleStateLogHead -
            scene._battleStateLogCount +
            BATTLE_STATE_LOG_CAPACITY) %
            BATTLE_STATE_LOG_CAPACITY;
        for (var i = 0; i < scene._battleStateLogCount; i++) {
            var entry = scene._battleStateLogEntries[
                (start + i) % BATTLE_STATE_LOG_CAPACITY];
            var copy = {};
            for (var key in entry) {
                if (Object.prototype.hasOwnProperty.call(
                        entry, key)) {
                    copy[key] = entry[key];
                }
            }
            result.push(copy);
        }
        return result;
    }

    function battleStateWarningsSnapshot(scene) {
        var log = battleStateLogSnapshot(scene);
        var result = [];
        for (var i = 0; i < log.length; i++) {
            if (log[i].warningMask) result.push(log[i]);
        }
        return result;
    }

    function battleStateCleanupReport(scene, from, to) {
        var counteredCount = battleStateCounteredCount(scene);
        var mask = battleStateCleanupWouldClear(
            scene, from, to, counteredCount);
        var text = battleStateMaskText(
            mask, BATTLE_STATE_CLEANUP_FIELDS);
        return {
            mode: 'apply',
            applied: false,
            from: from || null,
            to: to || null,
            mask: mask,
            fields: text ? text.split(',') : []
        };
    }

    function clearBattleStateLog(scene) {
        if (!scene) return null;
        ensureBattleStateLog(scene);
        scene._battleStateLogHead = 0;
        scene._battleStateLogCount = 0;
        scene._battleStateSeq = 0;
        scene._battleStateLast = null;
        scene._battleStateLastInvalidMask = -1;
        scene._battleStateLastFlags = -1;
        scene._battleStateLastGuardMask = -1;
        scene._battleStateWarningCount = 0;
        scene._battleStateIllegalCount = 0;
        scene._battleStateGuardCount = 0;
        scene._battleStateCleanupCount = 0;
        scene._battleStateRecoveryCount = 0;
        scene._battleStateRecoverySuppressedCount = 0;
        scene._battleStateRecoveryFailureCount = 0;
        scene._battleStateLastRecovery = null;
        scene._battleStateRecoverySignature = null;
        return observeBattleState(scene, 'log_clear', null);
    }

    var BattleStateMachine = Object.freeze({
        phase: 4,
        enforcement: true,
        warningOnly: false,
        cleanupMode: 'apply',
        capacity: BATTLE_STATE_LOG_CAPACITY,
        states: BATTLE_STATE_NAMES,
        inventory: BATTLE_STATE_INVENTORY,
        transitions: BATTLE_STATE_TRANSITIONS,
        guards: BATTLE_STATE_GUARDS,
        cleanup: BATTLE_STATE_CLEANUP,
        recoveryPolicy: BATTLE_STATE_RECOVERY_POLICY,
        invariantCodes: BATTLE_STATE_INVARIANT_CODES,
        flagAudit: BATTLE_STATE_FLAG_AUDIT,
        validateTransition: battleStateValidateTransition,
        cleanupWouldClear: battleStateCleanupReport,
        derive: battleStateSnapshot,
        invariants: battleStateInvariants,
        validateInvariants: battleStateInvariants,
        observe: observeBattleState,
        log: battleStateLogSnapshot,
        warnings: battleStateWarningsSnapshot,
        lastRecovery: battleStateLastRecoverySnapshot,
        clear: clearBattleStateLog
    });

    function Scene_Battle() { this.initialize.apply(this, arguments); }
    Scene_Battle.prototype = Object.create(Scene_Base.prototype);
    Scene_Battle.prototype.constructor = Scene_Battle;

    Scene_Battle.prototype._observeBattleState =
        function(event, reason) {
            return observeBattleState(this, event, reason);
        };
    Scene_Battle.prototype.battleState = function() {
        return battleStateSnapshot(this);
    };
    Scene_Battle.prototype.battleStateLog = function() {
        return battleStateLogSnapshot(this);
    };
    Scene_Battle.prototype.clearBattleStateLog = function() {
        return clearBattleStateLog(this);
    };
    Scene_Battle.prototype.battleStateWarnings = function() {
        return battleStateWarningsSnapshot(this);
    };
    Scene_Battle.prototype.battleStateRecovery = function() {
        return battleStateLastRecoverySnapshot(this);
    };
    Scene_Battle.prototype.battleStateInvariants = function() {
        return battleStateInvariants(this);
    };

    Scene_Battle.prototype.initialize = function() {
        Scene_Base.prototype.initialize.call(this);
        this._phase = 'init';
        this._battlerSprites = [];
        this._gaugeSprites = [];
        this._currentBattler = null;
        this._pendingAction = null;
        this._endResult = null;
        this._resolveTimer = null;
        this._chargeDelayTimer = 0;
        this._actionStarted = false;
        this._hitQueue = [];
        this._multiHitElapsedFrames = 0;
        this._multiHitMaxFrames = MAX_ACTION_WAIT_FRAMES;
        this._hitStopFrames = 0;
        this._screenShakeTimer = 0;
        this._screenShakeDuration = 0;
        this._screenShakeIntensity = 0;
        this._screenShakeLastAction = null;
        this._screenShakeLastHitIndex = -1;
        this._screenShakeLastFrame = -1;
        this._activeBattleAnims = [];
        this._animFxJobs = [];
        this._magicalCastState = null;
        this._itemUseState = null;
        this._fleeSucceeded = false;
        this._turnQueue = [];
        this._activeStep = null;
        this._counteredBattlerIds = {};
        this._backScaleCache = { w: 0, h: 0 };
        resetBattleStateLog(this);
        observeBattleState(this, 'initialize', null);
    };

    Scene_Battle.prototype.create = function() {
        validateRequiredBattlePlugins();
        Scene_Base.prototype.create.call(this);
        this.createBattleField();
        this.createBattlerSprites();
        this.createCommandWindow();
        this._phase = 'start';
        observeBattleState(this, 'create', null);
    };

    Scene_Battle.prototype.createBattleField = function() {
        this._battleField = new BattleField();
        this.addChild(this._battleField);
        var b1 = this._battlebackName(1);
        var b2 = this._battlebackName(2);
        if (b1) {
            this._back1Sprite = new Sprite(ImageManager.loadBattleback1(b1));
            this._battleField.addChild(this._back1Sprite);
        }
        if (b2) {
            this._back2Sprite = new Sprite(ImageManager.loadBattleback2(b2));
            this._battleField.addChild(this._back2Sprite);
        }
        if (!b1 && !b2) {
            var bmp = new Bitmap(Graphics.width, Graphics.height);
            bmp.fillRect(0, 0, Graphics.width, Graphics.height, '#29366e');
            this._back1Sprite = new Sprite(bmp);
            this._battleField.addChild(this._back1Sprite);
        }
    };

    Scene_Battle.prototype._battlebackName = function(slot) {
        if (BattleManager.isBattleTest && BattleManager.isBattleTest()) {
            return slot === 1 ? $dataSystem.battleback1Name : $dataSystem.battleback2Name;
        }
        var troop = $gameTroop.troop();
        if (troop) {
            var n = slot === 1 ? troop.battleback1Name : troop.battleback2Name;
            if (n) return n;
        }
        if ($dataMap) {
            return slot === 1 ? $dataMap.battleback1Name : $dataMap.battleback2Name;
        }
        return '';
    };

    Scene_Battle.prototype._updateBattlebackScale = function(sprite) {
        if (!sprite || !sprite.bitmap || !sprite.bitmap.isReady()) return;
        var sw = sprite.bitmap.width, sh = sprite.bitmap.height;
        if (sw === 0 || sh === 0) return;
        var gw = Graphics.width || 960;
        var gh = Graphics.height || 540;
        if (sprite._lastBackW === gw && sprite._lastBackH === gh &&
            sprite._lastSrcW === sw && sprite._lastSrcH === sh) {
            return;
        }
        sprite._lastBackW = gw;
        sprite._lastBackH = gh;
        sprite._lastSrcW = sw;
        sprite._lastSrcH = sh;
        var scale = Math.max(gw / sw, gh / sh);
        sprite.scale.x = scale;
        sprite.scale.y = scale;
        sprite.x = (gw - sw * scale) / 2;
        sprite.y = (gh - sh * scale) / 2;
    };

    Scene_Battle.prototype.createBattlerSprites = function() {
        var self = this;
        var party = battleMembersRef();
        for (var pi = 0; pi < party.length; pi++) {
            self._battlerSprites.push(
                new Sprite_BattlerSV(party[pi], false));
        }
        var troop = troopMembersRef();
        for (var ti = 0; ti < troop.length; ti++) {
            var sprite = new Sprite_BattlerSV(troop[ti], true);
            self._battlerSprites.push(sprite);
            self._gaugeSprites.push(
                new Sprite_ChargeGauge(troop[ti], sprite));
        }
        if (window.PixieBattle && PixieBattle.isActive()) {
            var pixiePos = formationPos(true, 3, 4, true);
            var pixieSprite = PixieBattle.createSprite(pixiePos);
            pixieSprite._isPixieSprite = true;
            self._battlerSprites.push(pixieSprite);
            // No Pixie action gauge / upcoming-turn diamond:
            // CTB charge still drives her turn internally.
        }
        this._battlerSprites.forEach(function(s) { self._battleField.addChild(s); });
        this._gaugeSprites.forEach(function(g) { self._battleField.addChild(g); });
    };

    // M9: mid-battle roster reconciliation. Summoned/added battlers
    // charge through CTB roster reconciliation; presentation must
    // follow. Identity signature compare is O(roster); construction
    // and disposal run only on roster change.
    Scene_Battle.prototype._reconcileBattlerSprites = function() {
        if (!this._battleField || !Array.isArray(this._battlerSprites)) return;
        var party = battleMembersRef();
        var troop = troopMembersRef();
        var sig = this._rosterSpriteSig;
        var total = party.length + troop.length;
        var same = !!sig && sig.length === total;
        if (same) {
            for (var i = 0; i < party.length; i++) {
                if (sig[i] !== party[i]) { same = false; break; }
            }
            if (same) {
                for (var j = 0; j < troop.length; j++) {
                    if (sig[party.length + j] !== troop[j]) {
                        same = false; break;
                    }
                }
            }
        }
        if (same) return;
        this._rosterSpriteSig = party.concat(troop);
        var wanted = party.concat(troop);
        for (var k = this._battlerSprites.length - 1; k >= 0; k--) {
            var spr = this._battlerSprites[k];
            if (spr._isPixieSprite) continue;
            if (wanted.indexOf(spr._battler) < 0) {
                if (spr.parent) spr.parent.removeChild(spr);
                this._battlerSprites.splice(k, 1);
            }
        }
        for (var g = this._gaugeSprites.length - 1; g >= 0; g--) {
            var gauge = this._gaugeSprites[g];
            if (troop.indexOf(gauge._battler) < 0) {
                if (gauge.parent) gauge.parent.removeChild(gauge);
                this._gaugeSprites.splice(g, 1);
            }
        }
        var self = this;
        party.forEach(function(actor) {
            if (!self._spriteFor(actor)) {
                var actorSpr = new Sprite_BattlerSV(actor, false);
                self._battlerSprites.push(actorSpr);
                self._battleField.addChild(actorSpr);
            }
        });
        troop.forEach(function(enemy) {
            var enemySpr = self._spriteFor(enemy);
            if (!enemySpr) {
                enemySpr = new Sprite_BattlerSV(enemy, true);
                self._battlerSprites.push(enemySpr);
                self._battleField.addChild(enemySpr);
            }
            var hasGauge = false;
            for (var gi = 0; gi < self._gaugeSprites.length; gi++) {
                if (self._gaugeSprites[gi]._battler === enemy) {
                    hasGauge = true; break;
                }
            }
            if (!hasGauge) {
                var newGauge = new Sprite_ChargeGauge(enemy, enemySpr);
                self._gaugeSprites.push(newGauge);
                self._battleField.addChild(newGauge);
            }
        });
        this._battlerSprites.forEach(function(sprite) {
            if (!sprite._isPixieSprite && sprite._setupPosition) {
                var keepX = sprite.x, keepY = sprite.y;
                sprite._setupPosition();
                if (sprite._dashPhase) { sprite.x = keepX; sprite.y = keepY; }
            }
        });
        invalidateBattlePresentationCache();
    };

    Scene_Battle.prototype.createCommandWindow = function() {
        if (typeof Window_BattleCommand === 'function') {
            this._commandWindow = new Window_BattleCommand();
            var self = this;
            this._commandWindow.setHandler('attack', function() {
                dispatchBattleInputIntent(self, {
                    type: 'command', command: 'attack'
                });
            });
            this._commandWindow.setHandler('escape', function() {
                dispatchBattleInputIntent(self, {
                    type: 'command', command: 'escape'
                });
            });
            this.addChild(this._commandWindow);
        }
    };

    Scene_Battle.prototype._spriteFor = function(battler) {
        for (var i = 0; i < this._battlerSprites.length; i++) {
            if (this._battlerSprites[i]._battler === battler) return this._battlerSprites[i];
        }
        return null;
    };

    Scene_Battle.prototype._gaugeFor = function(battler) {
        for (var i = 0; i < this._gaugeSprites.length; i++) {
            if (this._gaugeSprites[i]._battler === battler) return this._gaugeSprites[i];
        }
        return null;
    };

    Scene_Battle.prototype._hasActiveEnemies = function() {
        var members = troopMembersRef();
        for (var i = 0; i < members.length; i++) {
            var e = members[i];
            if (e && e.isActiveCombatant && e.isActiveCombatant()) return true;
        }
        return false;
    };

    Scene_Battle.prototype._hasActiveAllies = function() {
        var members = battleMembersRef();
        for (var i = 0; i < members.length; i++) {
            var a = members[i];
            if (a && a.isActiveCombatant && a.isActiveCombatant()) return true;
        }
        return false;
    };

    Scene_Battle.prototype.start = function() {
        Scene_Base.prototype.start.call(this);
        BattleManager.startBattle();
        BattleManager.playBattleBgm();

        this._phase = 'start';
        this._hitStopFrames = 0;
        this._resetScreenShake();
        this._resetActionState();
        this._battleStateFinished = false;
        observeBattleState(this, 'start', null);

        this._battlerSprites.forEach(function(sprite) {
            sprite.x = sprite._targetX;
            sprite.y = sprite._targetY;
            sprite.visible = true;
            sprite.opacity = 255;
        });

        this._fadeDuration = 0;
        this._fadeOpacity = 0;
    };

    Scene_Battle.prototype.triggerHitStop = function(frames) {
        var f = Math.max(0, Math.min(HITSTOP_MAX_FRAMES, Math.floor(Number(frames) || 0)));
        if (f <= 0) return;
        this._hitStopFrames = Math.max(this._hitStopFrames || 0, f);
    };

    Scene_Battle.prototype.isHitStopActive = function() {
        return (this._hitStopFrames || 0) > 0;
    };

    Scene_Battle.prototype._updateHitStop = function() {
        if ((this._hitStopFrames || 0) <= 0) return false;
        this._hitStopFrames--;

        if (typeof BattleManager !== 'undefined' && BattleManager.updateAnnouncement) {
            this._reconcileBattlerSprites();
        BattleManager.updateAnnouncement();
        }
        if (this._updateBattlebackScale) {
            this._updateBattlebackScale(this._back1Sprite);
            this._updateBattlebackScale(this._back2Sprite);
        }

        var animSprites = this._activeBattleAnims;
        if (Array.isArray(animSprites)) {
            for (var i = 0; i < animSprites.length; i++) {
                var spr = animSprites[i];
                if (spr && spr._animation && Array.isArray(spr._animation.frames)) {
                    var maxDur = spr._animation.frames.length * Math.max(1, spr._rate || 4);
                    if (spr._duration < maxDur) {
                        spr._duration++;
                    }
                }
            }
        }

        if (this._damagePopupPool) {
            for (var j = 0; j < this._damagePopupPool.length; j++) {
                if (this._damagePopupPool[j].isActive()) {
                    this._damagePopupPool[j].update();
                }
            }
        }
        return true;
    };

    Scene_Battle.prototype.update = function() {
        // Presentation facts are cached for one update segment:
        // child/HUD updates share the snapshot taken after this
        // invalidation. The phase mutation below invalidates again
        // so no later full-presentation read can reuse pre-phase
        // facts; post-update dimming/target wrappers use the
        // lightweight live dimming selector instead of forcing a
        // second full build.
        invalidateBattlePresentationCache();
        observeBattleState(this, 'update_before', null);
        if (this._updateHitStop()) return;

        this._updateScreenShake();
        Scene_Base.prototype.update.call(this);
        if ($gameTroop && $gameTroop.updateInterpreter) $gameTroop.updateInterpreter();
        if ($gameTroop && $gameTroop.setupBattleEvent) $gameTroop.setupBattleEvent();
        this._updateBattlebackScale(this._back1Sprite);
        this._updateBattlebackScale(this._back2Sprite);
        BattleManager.updateAnnouncement();
        this._updateAnimFxJobs();

        switch (this._phase) {
            case 'start':      this.updateStartPhase(); break;
            case 'charge':     this.updateChargePhase(); break;
            case 'turn_queue': this.updateTurnQueuePhase(); break;
            case 'enemy_turn': this.updateEnemyTurnPhase(); break;
            case 'resolve':    this.updateResolvePhase(); break;
            case 'end':        this.updateEndPhase(); break;
        }
        // N81: after the phase update applied any lethal hit,
        // stop beam sequences whose target died or fled.
        updateBeamSequenceHandles(this);
        observeBattleState(this, 'update_after', null);
        invalidateBattlePresentationCache();
    };

    Scene_Battle.prototype._buildTurnQueueForBattler = function(battler) {
        return [
            { kind: 'turn_start_negative_status', battler: battler },
            { kind: 'turn_start_positive_status', battler: battler },
            { kind: 'action_select_target',       battler: battler },
            { kind: 'turn_end_status',            battler: battler }
        ];
    };

    Scene_Battle.prototype._enqueueStep = function(step, front) {
        if (!step) return;
        if (!Array.isArray(this._turnQueue)) this._turnQueue = [];
        if (front) {
            this._turnQueue.unshift(step);
        } else {
            this._turnQueue.push(step);
        }
    };

    Scene_Battle.prototype._insertNextStep = function(step) {
        if (!step) return;
        if (!Array.isArray(this._turnQueue)) this._turnQueue = [];
        this._turnQueue.unshift(step);
    };

    Scene_Battle.prototype._battlerUid = function(battler) {
        if (!battler) return '';
        if (battler.isActor && battler.isActor()) return 'actor_' + battler._actorId;
        if (battler.isEnemy && battler.isEnemy()) return 'enemy_' + battler.index() + '_' + (battler._enemyId || 0);
        return 'b_' + (battler.index ? battler.index() : 0);
    };

    Scene_Battle.prototype.updateTurnQueuePhase = function() {
        var battler = this._currentBattler;
        if (!battler || !battler.isActiveCombatant || !battler.isActiveCombatant()) {
            this._turnQueue = [];
            this._activeStep = null;
            this.finishTurn();
            return;
        }

        if (!this._activeStep) {
            if (!Array.isArray(this._turnQueue) || this._turnQueue.length === 0) {
                this.finishTurn();
                return;
            }
            this._activeStep = this._turnQueue.shift();
            this._activeStep.elapsed = 0;
        }

        var step = this._activeStep;
        switch (step.kind) {
            case 'turn_start_negative_status':
                this._runTurnStartNegativeStatus(step);
                break;
            case 'turn_start_positive_status':
                this._runTurnStartPositiveStatus(step);
                break;
            case 'action_select_target':
                this._runActionSelectTarget(step);
                break;
            case 'action_execute':
                this._runActionExecuteStep(step);
                break;
            case 'counter_attack':
                this._runCounterAttackStep(step);
                break;
            case 'turn_end_status':
                this._runTurnEndStatus(step);
                break;
            default:
                this._activeStep = null;
                break;
        }
    };

    Scene_Battle.prototype._runTurnStartNegativeStatus = function(step) {
        var battler = step.battler || this._currentBattler;

        // Party MP refill lands at the actor's turn start (moved from
        // turn end, OP order 2026-12-22), before status processing so
        // a skipped turn still refills. The actual capped delta
        // shows as a rising mana-star popup (OP order 2026-12-29);
        // a full-MP ally gains 0 and shows nothing.
        if (battler && battler.isActor && battler.isActor() &&
                battler.isActiveCombatant && battler.isActiveCombatant()) {
            var maxMp = battler.mmp || 0;
            if (maxMp > 0 && battler.gainMp) {
                var mpBeforeRefill = battler.mp || 0;
                battler.gainMp(Math.max(1,
                    Math.floor(maxMp * PARTY_TURN_START_MP_RATIO)));
                var refillDelta = (battler.mp || 0) - mpBeforeRefill;
                if (refillDelta > 0 && window.BattleDamage &&
                        typeof BattleDamage.spawnMpPopup === 'function') {
                    BattleDamage.spawnMpPopup(battler, refillDelta, 0);
                }
            }
        }
        if (window.BattleStatus && typeof BattleStatus.processTurnStartNegative === 'function') {
            var res = BattleStatus.processTurnStartNegative(battler, this);
            if (res && res.died) {
                this._turnQueue = [];
                this._activeStep = null;
                this.finishTurn();
                return;
            }
            if (res && res.skipTurn) {
                BattleManager.announce(battler.name ? battler.name() : '', res && res.stunned ? 'Stunned' : 'Asleep');
                this._turnQueue = [{ kind: 'turn_end_status', battler: battler }];
                this._activeStep = null;
                return;
            }
        } else if (window.BattleStatus && typeof BattleStatus.processBattlerTurnStart === 'function') {
            var legacyRes = BattleStatus.processBattlerTurnStart(battler, this);
            if (legacyRes && legacyRes.diedFromDot) {
                this._turnQueue = [];
                this._activeStep = null;
                this.finishTurn();
                return;
            }
            if (legacyRes && legacyRes.skipTurn) {
                BattleManager.announce(battler.name ? battler.name() : '', res && res.stunned ? 'Stunned' : 'Asleep');
                this._turnQueue = [{ kind: 'turn_end_status', battler: battler }];
                this._activeStep = null;
                return;
            }
        }
        this._activeStep = null;
    };

    Scene_Battle.prototype._runTurnStartPositiveStatus = function(step) {
        var battler = step.battler || this._currentBattler;
        if (window.BattleStatus && typeof BattleStatus.processTurnStartPositive === 'function') {
            BattleStatus.processTurnStartPositive(battler, this);
        }
        this._activeStep = null;
    };


    // Enemy thinking window: one FFXII target-line pulse (48f) plus
    // 32f delay = 80f minimum; line gone, then the enemy acts.
    function enemyThinkFrames() {
        var base = (window.BattleEnemyAI &&
            typeof BattleEnemyAI.thinkDelayFrames === 'number')
            ? BattleEnemyAI.thinkDelayFrames : 80;
        var cycle = (window.BattleTargetLines && BattleTargetLines.cycleFrames) || 80;
        return Math.max(cycle, base);
    }
    function showThinkTargetLines(scene, battler, targets) {
        if (window.BattleTargetLines) {
            BattleTargetLines.showOnce(scene, battler, targets || []);
        }
    }
    function hideThinkTargetLines(scene) {
        if (window.BattleTargetLines) BattleTargetLines.hide(scene);
    }

    Scene_Battle.prototype._runActionSelectTarget = function(step) {
        var battler = step.battler || this._currentBattler;
        if (!battler || !battler.isActiveCombatant || !battler.isActiveCombatant()) {
            this._activeStep = null;
            return;
        }

        if (battler.restriction && battler.restriction() >= 4) {
            this._turnQueue = [{ kind: 'turn_end_status', battler: battler }];
            this._activeStep = null;
            return;
        }
        // M3 confusion: restriction 1-3 from a state without an $sv tag
        // (Confusion) forces a basic attack; tagged states carrying a
        // restriction value (Fury=1, Regen=3 in the database) keep their
        // tagged behavior and do not force actions.
        var forcedRestriction = 0;
        if (battler.states) {
            var battlerStates = battler.states();
            for (var fs = 0; fs < battlerStates.length; fs++) {
                var fst = battlerStates[fs];
                if (!fst || !(fst.restriction >= 1 && fst.restriction <= 3)) continue;
                if (window.BattleStatus && BattleStatus.getTagForStateId &&
                        BattleStatus.getTagForStateId(fst.id)) continue;
                if (fst.restriction > forcedRestriction) forcedRestriction = fst.restriction;
            }
        }
        if (forcedRestriction >= 1) {
            if (step.thinkTimer == null) {
                var isActorBattler = !!(battler.isActor && battler.isActor());
                var allyPool = (isActorBattler ? $gameParty.battleMembers() : $gameTroop.members())
                    .filter(function(b) { return b && b.isAlive() && (!b.hasFled || !b.hasFled()); });
                var foePool = (isActorBattler ? $gameTroop.members() : $gameParty.battleMembers())
                    .filter(function(b) { return b && b.isAlive() && (!b.hasFled || !b.hasFled()); });
                var forcedPool = forcedRestriction === 1 ? foePool
                    : forcedRestriction === 3 ? allyPool
                    : allyPool.concat(foePool).filter(function(b) { return b !== battler; });
                if (forcedPool.length === 0) forcedPool = foePool;
                if (forcedPool.length === 0) {
                    this._turnQueue = [{ kind: 'turn_end_status', battler: battler }];
                    this._activeStep = null;
                    return;
                }
                step._forcedTarget = forcedPool[Math.floor(Math.random() * forcedPool.length)];
                step.thinkTimer = enemyThinkFrames();
                showThinkTargetLines(this, battler, [step._forcedTarget]);
            }
            if (step.thinkTimer > 0) {
                step.thinkTimer--;
                return;
            }
            hideThinkTargetLines(this);
            var forcedTarget = step._forcedTarget;
            BattleManager.announce(battler.name ? battler.name() : '', 'Confused');
            this._activeStep = null;
            this._insertNextStep({
                kind: 'action_execute',
                battler: battler,
                action: {
                    type: 'attack',
                    source: 'action',
                    attacker: battler,
                    targets: [forcedTarget],
                    _dimParticipants: true
                }
            });
            return;
        }
        if (battler._isPixie && window.PixieBattle) {
            // Pixie AI: no fake-thinking window and no target
            // lines; both are troop-exclusive telegraphs. Decide
            // and queue execution in the same update so party /
            // troop turn transitions stay fast and fluid. The
            // announcement fires once in _beginAction.
            hideThinkTargetLines(this);
            var pixieAction = PixieBattle.chooseAction(this);
            this._activeStep = null;
            this._insertNextStep({
                kind: 'action_execute',
                battler: battler,
                action: pixieAction
            });
            return;
        }
        if (battler.isActor && battler.isActor()) {
            if (this._subMenuWindow && this._subMenuWindow.visible &&
                    this._subMenuWindow.isOpen && this._subMenuWindow.isOpen()) {
                step.menuOpened = true;
                return;
            }
            if (!step.menuOpened) {
                step.menuOpened = true;
                if (typeof this.openCommandMenu === 'function') {
                    this.openCommandMenu();
                } else if (this._commandWindow) {
                    this._commandWindow.setup(battler);
                    this._commandWindow.open();
                    this._commandWindow.activate();
                }
            }
            return;
        }

        // MAJOR-05: Think Delay Frames (BattleEnemyAI) drives the enemy
        // decision delay; the former enemy_turn phase was unreachable.
        // Action + targets are decided at think start so the target
        // line telegraphs them for one 48f pulse + 32f delay (80f);
        // the line is gone before the enemy acts.
        if (step.thinkTimer == null) {
            step._chosenAction = this._chooseEnemyTurnAction(battler);
            step.thinkTimer = enemyThinkFrames();
            if (step._chosenAction.type !== 'flee' &&
                    step._chosenAction.type !== 'escape') {
                showThinkTargetLines(this, battler, step._chosenAction.targets);
            }
        }
        if (step.thinkTimer > 0) {
            step.thinkTimer--;
            return;
        }
        hideThinkTargetLines(this);
        var chosenAction = step._chosenAction;
        step._chosenAction = null;
        this._activeStep = null;
        this._insertNextStep({
            kind: 'action_execute',
            battler: battler,
            action: chosenAction
        });
    };

    Scene_Battle.prototype._chooseEnemyTurnAction = function(battler) {
        var chosenAction = null;
        if (window.BattleEnemyAI && typeof window.BattleEnemyAI.selectTurnAction === 'function') {
            chosenAction = window.BattleEnemyAI.selectTurnAction(battler, this);
        }

        if (!chosenAction) {
            chosenAction = { type: 'attack' };
            if (battler.enemy && battler.enemy().actions && battler.enemy().actions.length > 0 && typeof $dataSkills !== 'undefined') {
                var validActions = battler.enemy().actions.filter(function(act) {
                    if (!act || !act.skillId || !$dataSkills[act.skillId]) return false;
                    if (battler.isActionValid && !battler.isActionValid(act)) return false;
                    return true;
                });
                if (validActions.length > 0) {
                    var maxRating = Math.max.apply(null, validActions.map(function(a) { return a.rating || 5; }));
                    var rated = validActions.filter(function(a) { return (a.rating || 5) > maxRating - 3; });
                    var pick = rated[Math.floor(Math.random() * rated.length)];
                    var sk = $dataSkills[pick.skillId];
                    chosenAction = {
                        type: 'skill',
                        skillId: sk.id,
                        mpCost: 0,
                        tpCost: 0
                    };
                }
            }
        }

        if (chosenAction.type === 'skill' && chosenAction.mpCost) {
            chosenAction.mpCost = 0;
        }

        chosenAction.source = 'action';
        chosenAction.attacker = battler;
        chosenAction.targets = this._normalizeActionTargets(battler, chosenAction);
        return chosenAction;
    };

    Scene_Battle.prototype._runActionExecuteStep = function(step) {
        var action = step.action || this._pendingAction;
        if (!action) {
            this._activeStep = null;
            return;
        }
        if (!step.action) step.action = action;

        if (!step.started) {
            step.started = true;
            step.isItemAction = action.type === 'item';
            this._counteredBattlerIds = {};
            this._pendingAction = action;
            this._actionStarted = false;
            this._multiHitElapsedFrames = 0;
            this._hitQueue = [];
            this._magicalCastState = null;
            this._itemUseState = null;
            delete action._itemRowCompleted;
            this._fleeSucceeded = false;
            this._resolveTimer = null;
            if (!Array.isArray(action.targets) || action.targets.length === 0) {
                action.targets = this._normalizeActionTargets(step.battler || action.attacker || this._currentBattler, action);
            }
        }

        if (this._updateDashResolve && this._updateDashResolve()) {
            return;
        }

        if (this._updateItemUseResolve && this._updateItemUseResolve()) {
            return;
        }

        if (this._updateMagicalCastResolve && this._updateMagicalCastResolve()) {
            return;
        }

        if (!this._actionStarted) {
            this._actionStarted = true;
            this._multiHitElapsedFrames = 0;
            this._beginAction(action);
            return;
        }

        this._multiHitElapsedFrames = (this._multiHitElapsedFrames || 0) + 1;
        // Resolve deadline counts concurrently with the hit queue
        // (N72/N79): it is a duration from action begin, not a tail
        // added after the last trigger fires.
        if (this._resolveTimer != null && this._resolveTimer > 0) {
            this._resolveTimer--;
        }
        if (this._hitQueue && this._hitQueue.length > 0) {
            while (this._hitQueue.length > 0 && this._hitQueue[0].triggerFrame <= this._multiHitElapsedFrames) {
                var nextHit = this._hitQueue.shift();
                this._fireHit(nextHit);
            }
            if (this._hitQueue.length > 0 && this._multiHitElapsedFrames < this._multiHitMaxFrames) {
                return;
            }
            if (this._multiHitElapsedFrames >= this._multiHitMaxFrames) {
                this._hitQueue = [];
            }
        }

        var animsPlaying = this._isAnyBattleAnimPlaying &&
            this._isAnyBattleAnimPlaying();
        var dashActionComplete = !animsPlaying &&
            (!this._hitQueue || this._hitQueue.length === 0) &&
            (this._resolveTimer == null || this._resolveTimer <= 0);

        if (dashActionComplete && this._updateDashResolve &&
                this._updateDashResolve(true)) {
            return;
        }

        if (this._resolveTimer == null) this._resolveTimer = 20;
        if (this._resolveTimer > 0) {
            return;
        }
        step.animWaitFrames = (step.animWaitFrames || 0) + 1;
        if (animsPlaying && step.animWaitFrames < 240) {
            return;
        }
        // Counter waits for the triggering action to fully conclude:
        // attacker one-shot sprite state (dashing/casting/itemUsage)
        // must return to its persistent state before counter starts.
        var nextStep = (Array.isArray(this._turnQueue) && this._turnQueue.length > 0)
            ? this._turnQueue[0] : null;
        if (nextStep && nextStep.kind === 'counter_attack') {
            var atkSpr = this._spriteFor ? this._spriteFor(step.battler || action.attacker) : null;
            step.counterWaitFrames = (step.counterWaitFrames || 0) + 1;
            var dashReturning = !!(this._basicDashState &&
                this._basicDashState.phase === 'dash_return');
            if (!dashReturning && atkSpr && atkSpr._oneShotPlaying &&
                    (atkSpr._currentState === 'dashing' ||
                     atkSpr._currentState === 'attack' ||
                     atkSpr._currentState === 'casting' ||
                     atkSpr._currentState === 'itemUsage') &&
                    step.counterWaitFrames < 240) {
                return;
            }
            if (!dashReturning && this._basicDashState &&
                    step.counterWaitFrames < 240) {
                return;
            }
        }

        var escaped = !!this._fleeSucceeded;
        var itemUsed = !!step.isItemAction;
        var actor = step.battler || action.attacker || this._currentBattler;

        this._resolveTimer = null;
        this._multiHitElapsedFrames = 0;
        this._actionStarted = false;
        this._magicalCastState = null;
        this._itemUseState = null;
        this._pendingAction = null;
        this._fleeSucceeded = false;
        this._activeStep = null;
        if (this._basicDashState &&
                this._basicDashState.phase === 'done') {
            this._basicDashState = null;
        }

        if (escaped) {
            this._turnQueue = [];
            this._endResult = 'escape';
            this._phase = 'end';
            this._outroTimer = 20;
            if (this._commandWindow) this._commandWindow.close();
            if (this._subMenuWindow) this._subMenuWindow.close();
            if (this._targetCursorSprite) this._targetCursorSprite.visible = false;
            AudioManager.fadeOutBgm(1);
            return;
        }

        if (itemUsed && actor && actor.isActor && actor.isActor()) {
            actor._itemUsedThisTurn = true;
            this._insertNextStep({
                kind: 'action_select_target',
                battler: actor,
                menuOpened: false
            });
        }
    };

    Scene_Battle.prototype._runCounterAttackStep = function(step) {
        var counterer = step.counterer;
        var originalAttacker = step.originalAttacker;
        var stance = step.stance;

        if (!counterer || !counterer.isActiveCombatant || !counterer.isActiveCombatant()) {
            this._activeStep = null;
            return;
        }
        // MAJOR-03: stance snapshot taken at queue time is authoritative.
        // Stance removal between queue and execution does not drop the
        // counter; it executes from the snapshot.
        if (!originalAttacker || !originalAttacker.isActiveCombatant || !originalAttacker.isActiveCombatant()) {
            this._activeStep = null;
            return;
        }
        if (areSameSideBattlers(counterer, originalAttacker)) {
            this._activeStep = null;
            return;
        }

        var counterSkill = (stance && stance.skillId && typeof $dataSkills !== 'undefined')
            ? $dataSkills[stance.skillId] : null;
        var counterMpCost = counterSkill ? (counterSkill.mpCost || 0) : 0;
        var useCounterSkill = !!(stance && stance.skillId && counterSkill);
        if (counterMpCost > 0) {
            if ((counterer.mp || 0) < counterMpCost) {
                // Clean fallback instead of silent drop: basic counter
                // attack, no MP deducted.
                useCounterSkill = false;
                counterMpCost = 0;
            } else if (counterer.gainMp) {
                counterer.gainMp(-counterMpCost);
            }
        }

        var counterAction = {
            type: useCounterSkill ? 'skill' : 'attack',
            skillId: useCounterSkill ? stance.skillId : undefined,
            mpCost: counterMpCost,
            source: 'counter',
            attacker: counterer,
            label: 'Counter',
            targets: [originalAttacker],
            _dimParticipants: true
        };

        this._activeStep = null;
        this._insertNextStep({
            kind: 'action_execute',
            battler: counterer,
            action: counterAction
        });
    };

    Scene_Battle.prototype._runTurnEndStatus = function(step) {
        var battler = step.battler || this._currentBattler;

        if (window.BattleStatus && typeof BattleStatus.processBattlerTurnEnd === 'function') {
            BattleStatus.processBattlerTurnEnd(battler, this);
        }

        this._activeStep = null;
        this.finishTurn();
    };

    Scene_Battle.prototype._parseAnimationFxSpec = function(action, attacker, animId, animData) {
        var dbObj = getActionDatabaseObject(action, attacker);
        var presetName = null;
        var fxFrame = 0;
        var hasFxFrameTag = false;
        var travelMode = false;
        var originAnchor = 'chest';
        var targetAnchor = 'chest';

        if (dbObj && dbObj.note) {
            var entry = parsedNoteEntry(dbObj);
            if (!entry.fxSpecReady) {
                var rawNote = parsedNoteText(entry);
                var spec = {
                    presetName: null, fxFrame: 0,
                    hasFxFrameTag: false, travelMode: false,
                    originAnchor: 'chest',
                    targetAnchor: 'chest',
                    invalidFxFrame: null,
                    unsupportedTravel: null
                };
                var fxMatch = rawNote.match(
                    /\$fx:\s*([^\r\n]+)/i);
                if (fxMatch) {
                    spec.presetName = String(fxMatch[1]).trim()
                        .split(/[\s,;]/)[0] || null;
                }
                var frameMatch = rawNote.match(
                    /\$fxframe:\s*([^\r\n]+)/i);
                if (frameMatch) {
                    spec.hasFxFrameTag = true;
                    var rawFrame = Number(String(frameMatch[1])
                        .trim().split(/[\s,;]/)[0]);
                    if (isNaN(rawFrame) || rawFrame < 0) {
                        spec.invalidFxFrame =
                            frameMatch[1].trim();
                    } else {
                        spec.fxFrame = Math.floor(rawFrame);
                    }
                }
                var travelMatch = rawNote.match(
                    /\$fxtravel:\s*([^\r\n]+)/i);
                if (travelMatch) {
                    var tToken = String(travelMatch[1]).trim()
                        .toLowerCase();
                    var cleanToken = tToken
                        .replace(/^\[|\]$/g, '')
                        .replace(/\s+/g, '');
                    if (cleanToken === 'caster,target' ||
                            cleanToken === 'caster->target' ||
                            cleanToken === 'true' ||
                            cleanToken === '1') {
                        spec.travelMode = true;
                    } else {
                        spec.unsupportedTravel =
                            travelMatch[1].trim();
                    }
                }
                var anchorMatch = rawNote.match(
                    /\$fxanchor:\s*([^\r\n]+)/i);
                if (anchorMatch) {
                    var aParts = String(anchorMatch[1]).trim()
                        .split(/\s*(?:,|->)\s*/);
                    if (aParts[0] && aParts[0].trim()) {
                        spec.originAnchor =
                            aParts[0].trim().toLowerCase();
                    }
                    if (aParts[1] && aParts[1].trim()) {
                        spec.targetAnchor =
                            aParts[1].trim().toLowerCase();
                    }
                }
                entry.fxSpec = Object.freeze(spec);
                entry.fxSpecReady = true;
            }
            var cachedSpec = entry.fxSpec;
            if (cachedSpec.invalidFxFrame !== null) {
                console.warn('[BattleEngine] Invalid $fxframe value "' + cachedSpec.invalidFxFrame + '" in action #' + (dbObj ? dbObj.id : '?'));
                return null;
            }
            if (cachedSpec.unsupportedTravel !== null) {
                console.warn('[BattleEngine] Unsupported $fxtravel value "' + cachedSpec.unsupportedTravel + '" (expected [caster,target])');
            }
            presetName = cachedSpec.presetName;
            fxFrame = cachedSpec.fxFrame;
            hasFxFrameTag = cachedSpec.hasFxFrameTag;
            travelMode = cachedSpec.travelMode;
            originAnchor = cachedSpec.originAnchor;
            targetAnchor = cachedSpec.targetAnchor;
        }

        if (!presetName && animId && ANIM_ID_PARTICLE_PRESETS[animId]) {
            presetName = ANIM_ID_PARTICLE_PRESETS[animId];
        }

        if (!presetName) {
            var elem = 'physical';
            if (dbObj && action && action.type === 'skill') elem = getSkillElement(dbObj);
            else if (dbObj && action && action.type === 'item') elem = getItemElement(dbObj);
            else elem = getBattlerAttackElement(attacker);
            if (ELEMENT_PARTICLE_PRESETS[elem]) {
                presetName = ELEMENT_PARTICLE_PRESETS[elem];
            }
        }

        if (!presetName) return null;

        if (!window.ParticleCore || typeof window.ParticleCore.getPreset !== 'function') {
            return null;
        }
        var presetObj = window.ParticleCore.getPreset(presetName);
        if (!presetObj) {
            console.warn('[BattleEngine] Unknown particle preset "' + presetName + '" referenced by $fx.');
            return null;
        }

        var maxAnimFrame = (animData && Array.isArray(animData.frames) && animData.frames.length > 0)
            ? animData.frames.length - 1
            : 0;
        if (hasFxFrameTag && fxFrame > maxAnimFrame) {
            console.warn('[BattleEngine] $fxframe ' + fxFrame + ' exceeds animation #' + animId + ' max frame ' + maxAnimFrame + '; clamping.');
            fxFrame = maxAnimFrame;
        }

        return {
            presetName:   presetName,
            presetConfig: presetObj,
            fxFrame:      fxFrame,
            travelMode:   travelMode,
            originAnchor: originAnchor,
            targetAnchor: targetAnchor
        };
    };

    Scene_Battle.prototype._resolveLiveBattlerAnchorPos = function(battler, targetSprite, animData, anchorName, isOrigin) {
        var gw = Graphics.width || 960;
        var gh = Graphics.height || 540;
        var isScreenAnim = !!(animData && animData.position === 3);

        if (isScreenAnim) {
            return { x: gw * 0.5, y: gh * 0.5, layer: 'overlay', space: 'screen' };
        }

        var pt = null;
        if (window.ParticleBeams && typeof window.ParticleBeams.getBattlerAnchor === 'function') {
            pt = window.ParticleBeams.getBattlerAnchor(battler, this, anchorName || 'chest', !!isOrigin);
        }

        var bx = pt && typeof pt.x === 'number' ? pt.x : (targetSprite ? (targetSprite._targetX != null ? targetSprite._targetX : targetSprite.x) : gw * 0.5);
        var by = pt && typeof pt.y === 'number' ? pt.y : (targetSprite ? (targetSprite._targetY != null ? targetSprite._targetY : targetSprite.y) : gh * 0.5);

        if (!pt && targetSprite) {
            var h = (targetSprite.bitmap && targetSprite.bitmap.isReady() && targetSprite.bitmap.height > 0)
                ? (targetSprite.bitmap.height / Math.max(1, (battler && battler.svRows && battler.svRows()) || 9)) * Math.abs(targetSprite.scale ? targetSprite.scale.y : 1)
                : 64;
            if (anchorName === 'head') by -= h * 0.9;
            else if (anchorName === 'chest' || anchorName === 'hand') by -= h * 0.48;
        }

        if (targetSprite) {
            bx += (targetSprite._shakeOffsetX || 0) + (targetSprite._dashOffsetX || 0);
            by += (targetSprite._shakeOffsetY || 0) + (targetSprite._dashOffsetY || 0);
        }

        return { x: bx, y: by, layer: 'world', space: 'world' };
    };

    Scene_Battle.prototype._spawnAnimParticleEmitter = function(fxSpec, startPos, endPos, remainingGameFrames, animSprite) {
        if (!window.ParticleCore || typeof window.ParticleCore.createEmitter !== 'function') return null;

        var cfg = fxSpec.presetConfig || {};
        var emitterOpts = {
            x: startPos.x,
            y: startPos.y,
            layer: startPos.layer || cfg.layer || 'world',
            space: startPos.space || cfg.space || 'world'
        };

        if (cfg.duration == null || Number(cfg.duration) <= 0) {
            emitterOpts.duration = Math.max(1, remainingGameFrames);
        }

        if (fxSpec.travelMode && startPos && endPos) {
            var travelFrames = Math.max(1, remainingGameFrames);
            var dx = endPos.x - startPos.x;
            var dy = endPos.y - startPos.y;
            emitterOpts.vx = dx / travelFrames;
            emitterOpts.vy = dy / travelFrames;
        }

        var emitter = window.ParticleCore.createEmitter(fxSpec.presetName, emitterOpts);
        if (emitter && animSprite) {
            if (!animSprite._boundParticleEmitters) animSprite._boundParticleEmitters = [];
            animSprite._boundParticleEmitters.push(emitter);
        }
        if (ANIM_PARTICLE_DEBUG) {
            console.log('[BattleEngine FX] Spawned emitter "' + fxSpec.presetName + '" at (' + startPos.x.toFixed(1) + ',' + startPos.y.toFixed(1) + ') dur=' + (emitter ? emitter.duration : 0));
        }
        return emitter;
    };

    Scene_Battle.prototype._scheduleAnimationParticles = function(targetBattler, targetSprite, animId, animData, animSprite, behindSprite) {
        if (!ENABLE_ANIM_PARTICLES || !animData || !Array.isArray(animData.frames) || animData.frames.length === 0) {
            return;
        }
        if (!window.ParticleCore) return;

        var action = this._pendingAction;
        var attacker = (this._activeStep && this._activeStep.battler) || (action && action.attacker) || this._currentBattler || targetBattler;
        var fxSpec = this._parseAnimationFxSpec(action, attacker, animId, animData);
        if (!fxSpec) return;

        var step = Math.max(1, getAnimationFrameStep(animData));
        var totalAnimFrames = animData.frames.length * step;
        var triggerDelayFrames = Math.max(0, fxSpec.fxFrame * step);
        if (triggerDelayFrames >= totalAnimFrames) {
            triggerDelayFrames = Math.max(0, totalAnimFrames - 1);
        }
        var remainingGameFrames = Math.max(1, totalAnimFrames - triggerDelayFrames);

        var attackerSprite = this._spriteFor(attacker);
        var scope = getActionScope(action, attacker);
        var targets = [targetBattler];

        if (!targets || targets.length === 0) targets = [targetBattler];

        var self = this;
        if (!this._animFxJobs) this._animFxJobs = [];

        for (var i = 0; i < targets.length; i++) {
            var destBattler = targets[i] || targetBattler;
            var destSprite = this._spriteFor(destBattler) || targetSprite;
            var job = {
                fxSpec:            fxSpec,
                attacker:          attacker,
                attackerSprite:    attackerSprite,
                targetBattler:     destBattler,
                targetSprite:      destSprite,
                animData:          animData,
                animSprite:        animSprite,
                behindSprite:      !!behindSprite,
                delayRemaining:    triggerDelayFrames,
                travelElapsed:     0,
                travelDuration:    remainingGameFrames,
                emitter:           null,
                started:           false,
                finished:          false
            };
            this._animFxJobs.push(job);
            if (animSprite) {
                if (!animSprite._boundFxJobs) animSprite._boundFxJobs = [];
                animSprite._boundFxJobs.push(job);
            }
        }

        if (ANIM_PARTICLE_DEBUG) {
            console.log('[BattleEngine FX] Scheduled "' + fxSpec.presetName + '" on anim #' + animId + ' delay=' + triggerDelayFrames + 'f travel=' + fxSpec.travelMode + ' targets=' + targets.length);
        }
        return self._animFxJobs;
    };

    Scene_Battle.prototype._updateAnimFxJobs = function() {
        if (!this._animFxJobs || this._animFxJobs.length === 0) return;

        for (var i = this._animFxJobs.length - 1; i >= 0; i--) {
            var job = this._animFxJobs[i];
            if (!job || job.finished) {
                this._animFxJobs.splice(i, 1);
                continue;
            }

            if (job.delayRemaining > 0) {
                job.delayRemaining--;
                continue;
            }

            if (!job.started) {
                job.started = true;
                var startPt = this._resolveLiveBattlerAnchorPos(
                    job.fxSpec.travelMode ? job.attacker : job.targetBattler,
                    job.fxSpec.travelMode ? job.attackerSprite : job.targetSprite,
                    job.animData,
                    job.fxSpec.travelMode ? job.fxSpec.originAnchor : job.fxSpec.targetAnchor,
                    !!job.fxSpec.travelMode
                );
                var endPt = job.fxSpec.travelMode
                    ? this._resolveLiveBattlerAnchorPos(job.targetBattler, job.targetSprite, job.animData, job.fxSpec.targetAnchor, false)
                    : startPt;

                job.emitter = this._spawnAnimParticleEmitter(job.fxSpec, startPt, endPt, job.travelDuration, job.animSprite);
                if (job.behindSprite && job.targetSprite && job.targetSprite.parent && window.ParticleCore && typeof window.ParticleCore.getLayerContainer === 'function') {
                    var pLayer = window.ParticleCore.getLayerContainer(startPt.layer || 'world');
                    var spIdx = job.targetSprite.parent.children.indexOf(job.targetSprite);
                    if (pLayer && pLayer.parent === job.targetSprite.parent && spIdx >= 0 && typeof job.targetSprite.parent.setChildIndex === 'function') {
                        var pIdx = job.targetSprite.parent.children.indexOf(pLayer);
                        if (pIdx > spIdx) {
                            job.targetSprite.parent.setChildIndex(pLayer, spIdx);
                        }
                    }
                }
            }

            if (job.fxSpec.travelMode && job.emitter && job.emitter.active) {
                job.travelElapsed++;
                var t = Math.max(0, Math.min(1, job.travelElapsed / Math.max(1, job.travelDuration)));
                var curStart = this._resolveLiveBattlerAnchorPos(job.attacker, job.attackerSprite, job.animData, job.fxSpec.originAnchor, true);
                var curEnd   = this._resolveLiveBattlerAnchorPos(job.targetBattler, job.targetSprite, job.animData, job.fxSpec.targetAnchor, false);

                var lx = curStart.x + (curEnd.x - curStart.x) * t;
                var ly = curStart.y + (curEnd.y - curStart.y) * t;

                if (DEFAULT_TRAVEL_ARC_HEIGHT !== 0) {
                    var dx = curEnd.x - curStart.x;
                    var dy = curEnd.y - curStart.y;
                    var len = Math.sqrt(dx * dx + dy * dy) || 1;
                    var nx = -dy / len;
                    var ny = dx / len;
                    var arc = Math.sin(t * Math.PI) * DEFAULT_TRAVEL_ARC_HEIGHT;
                    lx += nx * arc;
                    ly += ny * arc;
                }

                if (window.ParticleCore && typeof window.ParticleCore.setEmitterPos === 'function') {
                    window.ParticleCore.setEmitterPos(job.emitter, lx, ly);
                }
            }

            if (job.travelElapsed >= job.travelDuration || (job.emitter && !job.emitter.active)) {
                job.finished = true;
                this._animFxJobs.splice(i, 1);
            }
        }
    };

    Scene_Battle.prototype._cleanupAnimFxForSprite = function(animSprite) {
        if (!animSprite) return;
        if (Array.isArray(animSprite._boundFxJobs)) {
            for (var j = 0; j < animSprite._boundFxJobs.length; j++) {
                var job = animSprite._boundFxJobs[j];
                if (job) {
                    job.finished = true;
                    if (job.emitter && window.ParticleCore && typeof window.ParticleCore.stopEmitter === 'function') {
                        window.ParticleCore.stopEmitter(job.emitter, false);
                    }
                }
                if (this._animFxJobs) {
                    var idx = this._animFxJobs.indexOf(job);
                    if (idx >= 0) this._animFxJobs.splice(idx, 1);
                }
            }
            animSprite._boundFxJobs = [];
        }
        if (Array.isArray(animSprite._boundParticleEmitters)) {
            for (var e = 0; e < animSprite._boundParticleEmitters.length; e++) {
                var em = animSprite._boundParticleEmitters[e];
                if (em && window.ParticleCore && typeof window.ParticleCore.stopEmitter === 'function') {
                    window.ParticleCore.stopEmitter(em, false);
                }
            }
            animSprite._boundParticleEmitters = [];
        }
    };

    Scene_Battle.prototype._cleanupAllAnimFx = function() {
        // m4: bound emitters on still-active anim sprites were left
        // running at battle terminate (only job emitters stopped).
        if (Array.isArray(this._activeBattleAnims)) {
            for (var a = this._activeBattleAnims.length - 1; a >= 0; a--) {
                var animSpr = this._activeBattleAnims[a];
                if (animSpr) {
                    this._cleanupAnimFxForSprite(animSpr);
                    if (animSpr.parent) animSpr.parent.removeChild(animSpr);
                }
            }
            this._activeBattleAnims = [];
        }
        if (Array.isArray(this._animFxJobs)) {
            for (var i = 0; i < this._animFxJobs.length; i++) {
                var job = this._animFxJobs[i];
                if (job && job.emitter && window.ParticleCore && typeof window.ParticleCore.stopEmitter === 'function') {
                    window.ParticleCore.stopEmitter(job.emitter, false);
                }
            }
            this._animFxJobs = [];
        }
    };

    Scene_Battle.prototype.updateStartPhase = function() {
        if (!this._startWaitFrames) {
            this._startWaitFrames = 1;
            return;
        }
        this._startWaitFrames = 0;
        this._chargeDelayTimer = 14;
        this._phase = 'charge';
    };

    Scene_Battle.prototype.updateChargePhase = function() {
        if (this._chargeDelayTimer > 0) { this._chargeDelayTimer--; return; }
        var ready = BattleManager.ctb.update();
        if (!ready) return;
        this._currentBattler = ready;
        this._resolveTimer = null;
        this._turnQueue = this._buildTurnQueueForBattler(ready);
        this._activeStep = null;
        this._phase = 'turn_queue';
    };

    Scene_Battle.prototype.openCommandMenu = function() {
        var cmdWin = this._commandWindow || this._actorCommandWindow;
        var actor = this._currentBattler;
        if (!cmdWin) {
            this._phase = 'turn_queue';
            return;
        }
        if (actor && typeof cmdWin.setup === 'function') {
            cmdWin.setup(actor);
        }
        if (typeof cmdWin.refresh === 'function') {
            cmdWin.refresh();
        }
        if (typeof cmdWin.open === 'function') {
            cmdWin.open();
        }
        if (typeof cmdWin.activate === 'function') {
            cmdWin.activate();
        }
    };

    Scene_Battle.prototype._normalizeActionTargets = function(attacker, action) {
        if (!action) return [];
        if (action.type === 'flee' || action.type === 'escape') {
            return attacker ? [attacker] : [];
        }
        var scope = getActionScope(action, attacker);
        if (scope === 0) return [];
        if (scope === 11) return attacker ? [attacker] : [];
        if (isAllTargetScope(scope)) {
            var allPicked = this._autoPickTarget(attacker, {
                type: action.type, skillId: action.skillId, itemId: action.itemId
            });
            if (Array.isArray(allPicked) && allPicked.length > 0) return allPicked;
        }
        if (Array.isArray(action.targets) && action.targets.length > 0) {
            var valid = action.targets.filter(function(t) {
                return t && (!t.hasFled || !t.hasFled());
            });
            if (scope >= 3 && scope <= 6 && valid.length < scope - 2) {
                var poolPick = this._autoPickTarget(attacker, {
                    type: action.type, skillId: action.skillId, itemId: action.itemId
                });
                if (Array.isArray(poolPick) && poolPick.length > 0) return poolPick;
            }
            if (scope === 9 && valid.length > 0) {
                valid = valid.filter(function(t) { return t.isDead && t.isDead(); });
            }
            return valid;
        }
        if (action.target) {
            return [action.target];
        }
        var picked = this._autoPickTarget(attacker, action);
        if (Array.isArray(picked)) return picked.filter(Boolean);
        return picked ? [picked] : [];
    };

    Scene_Battle.prototype._queueAction = function(action) {
        var actor = (this._activeStep && this._activeStep.battler) || this._currentBattler;
        var act = action || { type: 'attack' };
        act.source = act.source || 'action';
        act.attacker = act.attacker || actor;
        act.targets = this._normalizeActionTargets(actor, act);

        if (!this._currentBattler && actor) {
            this._currentBattler = actor;
        }

        if (this._phase === 'turn_queue' || (this._activeStep && this._activeStep.kind === 'action_select_target')) {
            this._phase = 'turn_queue';
            this._activeStep = null;
            this._insertNextStep({
                kind: 'action_execute',
                battler: actor,
                action: act
            });
            observeBattleState(this, 'queue_action', act.type);
            return;
        }

        this._pendingAction = act;
        this._actionStarted = false;
        this._hitQueue = [];
        this._phase = 'resolve';
        observeBattleState(this, 'queue_action', act.type);
    };

    Scene_Battle.prototype.onCommandAttack = function() {
        var actor = (this._activeStep && this._activeStep.battler) || this._currentBattler;
        if (actor && actor.isActor && actor.isActor() &&
                !isBasicAttackEnabled(actor)) {
            if (window.DoctrineCore) DoctrineCore.audio.buzzer();
            return;
        }
        if (this._commandWindow) {
            this._commandWindow.deactivate();
            this._commandWindow.close();
        }
        var act = makeBasicAttackAction(actor);
        // No BattleTarget confirm step on this path: deduct here.
        if (actor && act.mpCost > 0) actor.gainMp(-act.mpCost);
        if (act.tpCost > 0 && $gameParty && $gameParty.gainGroupTp) {
            $gameParty.gainGroupTp(-act.tpCost);
        }
        this._queueAction(act);
    };

    Scene_Battle.prototype.onCommandEscape = function() {
        if (BattleManager.canEscape && !BattleManager.canEscape()) {
            SoundManager.playBuzzer();
            return;
        }
        if (this._commandWindow) {
            this._commandWindow.deactivate();
            this._commandWindow.close();
        }
        if (this._subMenuWindow) {
            this._subMenuWindow.deactivate();
            this._subMenuWindow.close();
        }
        this._queueAction({ type: 'flee', label: 'Escape', source: 'action' });
    };

    Scene_Battle.prototype.onMagicSkillSelected = function(skillId) {
        if (this._subMenuWindow) {
            this._subMenuWindow.close();
            this._subMenuWindow.deactivate();
        }
        var skill = (typeof $dataSkills !== 'undefined') ? $dataSkills[skillId] : null;
        var actor = (this._activeStep && this._activeStep.battler) || this._currentBattler;
        if (!skill || !actor) return;
        var mpCost = skill.mpCost || 0;
        if (actor.mp < mpCost) return;
        actor.gainMp(-mpCost);
        this._queueAction({
            type:    'skill',
            skillId: skillId,
            mpCost:  mpCost,
            tpCost:  0,
            source:  'action'
        });
    };

    Scene_Battle.prototype.onSpecialSkillSelected = function(skillId) {
        if (this._subMenuWindow) {
            this._subMenuWindow.close();
            this._subMenuWindow.deactivate();
        }
        var skill = (typeof $dataSkills !== 'undefined') ? $dataSkills[skillId] : null;
        var actor = (this._activeStep && this._activeStep.battler) || this._currentBattler;
        if (!skill || !actor) return;
        var cost = getSkillTpCost(skill);
        if (cost <= 0 || $gameParty.groupTp() < cost) return;
        $gameParty.gainGroupTp(-cost);
        this._queueAction({
            type:    'skill',
            skillId: skillId,
            tpCost:  cost,
            source:  'action'
        });
    };

    Scene_Battle.prototype.onItemSelected = function(itemId) {
        var actor = (this._activeStep && this._activeStep.battler) || this._currentBattler;
        if (actor && actor.hasUsedItemThisTurn && actor.hasUsedItemThisTurn()) {
            return;
        }
        if (this._subMenuWindow) {
            this._subMenuWindow.close();
            this._subMenuWindow.deactivate();
        }
        var item = (typeof $dataItems !== 'undefined') ? $dataItems[itemId] : null;
        if (!item || !$gameParty.hasItem(item)) return;
        $gameParty.consumeItem(item);
        this._queueAction({
            type:   'item',
            itemId: itemId,
            source: 'action'
        });
    };

    Scene_Battle.prototype.updateEnemyTurnPhase = function() {
        this._phase = 'turn_queue';
        this.updateTurnQueuePhase();
    };

    // MAJOR-18 authoritative casting duration: BattleSprite casting row
    // (frames x per-frame duration, honoring $svframes overrides).
    // The former computation read nonexistent speed/frameDuration fields
    // and produced 24f against the actual 112f row; the sprite-done gate
    // already waited the full row, so effective timing is unchanged.
    Scene_Battle.prototype._computeCastingRowDuration = function(attacker, attackerSpr) {
        if (attackerSpr && typeof attackerSpr.castingDurationFrames === 'function') {
            var fromSprite = attackerSpr.castingDurationFrames();
            if (fromSprite > 0) return fromSprite;
        }
        if (window.BattleSprite && typeof BattleSprite.castingDurationFrames === 'function') {
            var fromApi = BattleSprite.castingDurationFrames(attackerSpr);
            if (fromApi > 0) return fromApi;
        }
        if (window.BattleSprite && window.BattleSprite.STATES && window.BattleSprite.STATES.casting) {
            var st = window.BattleSprite.STATES.casting;
            return Math.max(1, (Number(st.frames) || 8) * (Number(st.duration) || 14));
        }
        return 112;
    };

    Scene_Battle.prototype._computeDbAnimDuration = function(animId) {
        if (!ENABLE_DB_ANIMATIONS || !animId || animId <= 0) return 0;
        if (typeof $dataAnimations === 'undefined' || !$dataAnimations[animId]) return 0;
        var anim = $dataAnimations[animId];
        if (!Array.isArray(anim.frames) || anim.frames.length === 0) return 0;
        var step = getAnimationFrameStep(anim);
        return Math.max(1, anim.frames.length * step);
    };

    Scene_Battle.prototype._startBattlerCastingState = function(attackerSpr) {
        if (!attackerSpr || (attackerSpr._isLegacySheet && attackerSpr._isLegacySheet())) return;
        var damagePlaying = attackerSpr._oneShotPlaying &&
            (attackerSpr._currentState === 'damageGraze' ||
             attackerSpr._currentState === 'damageHit' ||
             attackerSpr._currentState === 'damageCrit');
        var deathPlaying = typeof attackerSpr._isDeathVisualActive ===
            'function' && attackerSpr._isDeathVisualActive();
        if (!damagePlaying && !deathPlaying) {
            attackerSpr._oneShotPlaying = false;
            attackerSpr._frozen = false;
        }
        if (typeof attackerSpr.playState === 'function') {
            // BattleSprite queues casting behind hit/crit so the
            // damage row reaches all 8 frames.
            attackerSpr.playState('casting');
        }
        if (typeof attackerSpr._updateFrame === 'function') {
            attackerSpr._updateFrame();
        }
    };

    Scene_Battle.prototype._isSpriteCastingDone = function(attackerSpr) {
        if (!attackerSpr || (attackerSpr._isLegacySheet && attackerSpr._isLegacySheet())) return true;
        if (attackerSpr._queuedOneShotState === 'casting') {
            return false;
        }
        if (attackerSpr._oneShotPlaying && attackerSpr._currentState === 'casting') {
            return false;
        }
        return true;
    };

    Scene_Battle.prototype._computeItemRowDuration = function(attackerSpr) {
        if (attackerSpr && typeof attackerSpr.itemDurationFrames === 'function') {
            var fromSprite = attackerSpr.itemDurationFrames();
            if (fromSprite > 0) return fromSprite;
        }
        if (window.BattleSprite && typeof BattleSprite.itemDurationFrames === 'function') {
            var fromApi = BattleSprite.itemDurationFrames(attackerSpr);
            if (fromApi > 0) return fromApi;
        }
        if (window.BattleSprite && window.BattleSprite.STATES &&
                window.BattleSprite.STATES.itemUsage) {
            var st = window.BattleSprite.STATES.itemUsage;
            return Math.max(1, (Number(st.frames) || 8) *
                (Number(st.duration) || 18));
        }
        return 144;
    };

    Scene_Battle.prototype._startBattlerItemState = function(attackerSpr) {
        if (!attackerSpr || (attackerSpr._isLegacySheet &&
                attackerSpr._isLegacySheet())) return;
        var damagePlaying = attackerSpr._oneShotPlaying &&
            (attackerSpr._currentState === 'damageGraze' ||
             attackerSpr._currentState === 'damageHit' ||
             attackerSpr._currentState === 'damageCrit');
        var deathPlaying = typeof attackerSpr._isDeathVisualActive ===
            'function' && attackerSpr._isDeathVisualActive();
        if (!damagePlaying && !deathPlaying) {
            attackerSpr._oneShotPlaying = false;
            attackerSpr._frozen = false;
        }
        if (typeof attackerSpr.playState === 'function') {
            // BattleSprite queues itemUsage behind hit/crit so the
            // damage row reaches all 8 frames first.
            attackerSpr.playState('itemUsage');
        }
        if (typeof attackerSpr._updateFrame === 'function') {
            attackerSpr._updateFrame();
        }
    };

    Scene_Battle.prototype._isSpriteItemDone = function(attackerSpr) {
        if (!attackerSpr || (attackerSpr._isLegacySheet &&
                attackerSpr._isLegacySheet())) return true;
        if (attackerSpr._queuedOneShotState === 'itemUsage') {
            return false;
        }
        if (attackerSpr._oneShotPlaying &&
                attackerSpr._currentState === 'itemUsage') {
            return false;
        }
        return true;
    };

    // Item presentation mirrors $magical casting: BattleSprite
    // row 10 plays in full first; only then _beginAction starts
    // the database/preset item animation and queues its effect.
    Scene_Battle.prototype._updateItemUseResolve = function() {
        var action = this._pendingAction;
        if (!action || action.type !== 'item') return false;
        var attacker = (this._activeStep && this._activeStep.battler) ||
            action.attacker || this._currentBattler;
        if (!attacker) return false;
        var attackerSpr = this._spriteFor ? this._spriteFor(attacker) : null;
        if (!attackerSpr || (attackerSpr._isLegacySheet &&
                attackerSpr._isLegacySheet())) {
            return false;
        }

        if (!this._itemUseState) {
            var itemFrames = this._computeItemRowDuration(attackerSpr);
            this._itemUseState = {
                elapsed: 0,
                minFrames: itemFrames,
                // Allow a full hit/crit row queued ahead of itemUsage.
                safetyFrames: itemFrames + MAGICAL_CAST_SAFETY_MAX_FRAMES,
                completed: false
            };
            this._startBattlerItemState(attackerSpr);
            return true;
        }

        var iState = this._itemUseState;
        if (iState.completed) return false;
        iState.elapsed++;
        var spriteDone = this._isSpriteItemDone(attackerSpr);
        var safetyHit = iState.elapsed >= iState.safetyFrames;
        if ((iState.elapsed >= iState.minFrames && spriteDone) ||
                safetyHit) {
            iState.completed = true;
            action._itemRowCompleted = true;
            this._actionStarted = true;
            this._multiHitElapsedFrames = 0;
            this._hitQueue = [];
            this._beginAction(action);
        }
        return true;
    };

    Scene_Battle.prototype._updateMagicalCastResolve = function() {
        var action = this._pendingAction;
        var attacker = (this._activeStep && this._activeStep.battler) || (action && action.attacker) || this._currentBattler;
        if (!isMagicalSkillAction(action, attacker) || !attacker) {
            return false;
        }

        var attackerSpr = this._spriteFor(attacker);
        var extraDelay = Math.max(0, Math.floor(Number(MAGICAL_POST_CAST_EXTRA_DELAY) || 0));

        if (!this._magicalCastState) {
            var castFrames = this._computeCastingRowDuration(attacker, attackerSpr);
            var dbAnimFrames = this._computeDbAnimDuration(MAGICAL_CAST_ANIM_ID);
            var minCastFrames = Math.max(1, Math.min(castFrames, dbAnimFrames || castFrames));

            this._magicalCastState = {
                elapsed: 0,
                minFrames: minCastFrames,
                extraDelay: extraDelay,
                extraElapsed: 0,
                animsDone: false,
                completed: false
            };

            this._playBattlerAnimation(attacker, MAGICAL_CAST_ANIM_ID, true);
            this._startBattlerCastingState(attackerSpr);
            spawnMagicalCastFx(this, attacker, attackerSpr, action);
            return true;
        }

        var mState = this._magicalCastState;
        if (mState.completed) {
            return false;
        }

        mState.elapsed++;
        var spriteDone = this._isSpriteCastingDone(attackerSpr);
        var dbAnimPlaying = this._isAnyBattleAnimPlaying ? this._isAnyBattleAnimPlaying() : false;
        var safetyHit = mState.elapsed >= MAGICAL_CAST_SAFETY_MAX_FRAMES;

        if (!mState.animsDone) {
            if ((mState.elapsed >= mState.minFrames && spriteDone && !dbAnimPlaying) || safetyHit) {
                mState.animsDone = true;
                if (attackerSpr && !(attackerSpr._isLegacySheet && attackerSpr._isLegacySheet()) &&
                        attackerSpr._currentState === 'casting' &&
                        !attackerSpr._oneShotPlaying) {
                    attackerSpr._currentState = attackerSpr._persistentState || 'idle';
                    attackerSpr._spritePattern = 0;
                    attackerSpr._spriteTimer = 0;
                    if (typeof attackerSpr._updateFrame === 'function') {
                        attackerSpr._updateFrame();
                    }
                }
            }
            return true;
        }

        if (mState.extraElapsed < mState.extraDelay) {
            mState.extraElapsed++;
            return true;
        }

        mState.completed = true;
        this._actionStarted = true;
        this._multiHitElapsedFrames = 0;
        this._hitQueue = [];
        this._beginAction(action);
        return true;
    };

    Scene_Battle.prototype.updateResolvePhase = function() {
        this._phase = 'turn_queue';
        this.updateTurnQueuePhase();
    };

    Scene_Battle.prototype._autoPickTarget = function(attacker, action) {
        if (action && Array.isArray(action.targets) && action.targets.length > 0) {
            var validExisting = action.targets.filter(function(t) {
                return t && (!t.hasFled || !t.hasFled());
            });
            if (validExisting.length > 0) return validExisting;
        }

        var scope = (action && typeof getActionScope === 'function') ? getActionScope(action, attacker) : 1;
        var category = 'damage';
        if (action && typeof getActionCategory === 'function') {
            category = getActionCategory(action, attacker);
        }

        if (category === 'flee') {
            return attacker ? [attacker] : [];
        }

        if (category === 'revive') {
            var deadPool;
            if (attacker && attacker.isActor && attacker.isActor()) {
                deadPool = $gameParty.battleMembers().filter(function(a) { return a.isDead(); });
            } else {
                deadPool = $gameTroop.members().filter(function(e) {
                    return e.isDead() && (!e.hasFled || !e.hasFled()) && e !== attacker;
                });
            }
            if (deadPool.length === 0) return [];
            return isAllTargetScope(scope) ? deadPool : [deadPool[Math.floor(Math.random() * deadPool.length)]];
        }

        var isActor = !!(attacker && attacker.isActor && attacker.isActor());
        var allyScope = isAllyTargetScope(scope) || category === 'heal' || category === 'buff';
        var pool;
        if (allyScope) {
            pool = isActor
                ? $gameParty.battleMembers().filter(function(a) { return a.isAlive(); })
                : $gameTroop.members().filter(function(e) { return e.isActiveCombatant && e.isActiveCombatant(); });
        } else {
            pool = isActor
                ? $gameTroop.members().filter(function(e) { return e.isActiveCombatant && e.isActiveCombatant(); })
                : $gameParty.battleMembers().filter(function(a) { return a.isAlive(); });
        }

        if (!pool || pool.length === 0) return [];
        if (scope === 0) return [];
        if (scope === 11) return attacker ? [attacker] : [];
        if (isAllTargetScope(scope)) return pool;
        if (scope >= 3 && scope <= 6) {
            var picks = [];
            for (var pi = 0; pi < scope - 2; pi++) {
                picks.push(pool[Math.floor(Math.random() * pool.length)]);
            }
            return picks;
        }
        return [pool[Math.floor(Math.random() * pool.length)]];
    };

    Scene_Battle.prototype._playBattlerAnimation = function(target, animId, behindSprite) {
        if (!ENABLE_DB_ANIMATIONS || !animId || animId <= 0) return;
        if (typeof $dataAnimations === 'undefined') return;
        var anim = $dataAnimations[animId];
        if (!anim) {
            console.warn('[BattleEngine] Animation ID ' + animId + ' does not exist in $dataAnimations.');
            return;
        }
        if (!anim.animation1Name && !anim.animation2Name) {
            console.warn('[BattleEngine] Animation #' + animId + ' ("' + anim.name + '") has no image 1 or image 2 set in the Database.');
            return;
        }
        if (!Array.isArray(anim.frames) || anim.frames.length === 0) {
            console.warn('[BattleEngine] Animation #' + animId + ' ("' + anim.name + '") has no frames defined.');
            return;
        }

        var sp = this._spriteFor(target);
        if (!sp || !sp.parent) {
            console.warn(
                '[BattleEngine] Cannot play animation #' + animId +
                ': target sprite or parent battleField was not found.'
            );
            return;
        }

        sp._effectTarget = sp;
        if (!sp._animationSprites) sp._animationSprites = [];
        if (!this._activeBattleAnims) this._activeBattleAnims = [];

        if (typeof Sprite_Animation === 'function') {
            var self = this;
            var animSprite = new Sprite_Animation();
            animSprite.setup(sp._effectTarget, anim, false, 0);

            var origUpdateFrame = animSprite.updateFrame;
            animSprite.updateFrame = function() {
                if (!this._animation || !Array.isArray(this._animation.frames) || this._animation.frames.length === 0) {
                    this._duration = 0;
                    return;
                }
                var maxIdx = this._animation.frames.length - 1;
                var rate = Math.max(1, this._rate || 4);
                var rawIdx = Math.floor((this._animation.frames.length * rate - this._duration + rate - 1) / rate) - 1;
                var safeIdx = Math.max(0, Math.min(maxIdx, rawIdx));
                if (!this._animation.frames[safeIdx]) {
                    return;
                }
                if (origUpdateFrame) {
                    origUpdateFrame.call(this);
                }
            };

            if (anim.position === 3) {
                var origUpdatePos = animSprite.updatePosition;
                animSprite.updatePosition = function() {
                    if (origUpdatePos) origUpdatePos.call(this);
                    this.x = Graphics.width * 0.5;
                    this.y = Graphics.height * 0.5;
                };
                animSprite.x = Graphics.width * 0.5;
                animSprite.y = Graphics.height * 0.5;
            }

            animSprite.remove = function() {
                self._cleanupAnimFxForSprite(this);
                this._duration = 0;
                this.visible = false;
                this.opacity = 0;
                if (this._screenFlashSprite) {
                    this._screenFlashSprite.visible = false;
                    this._screenFlashSprite.opacity = 0;
                }
                if (Array.isArray(this._cellSprites)) {
                    for (var c = 0; c < this._cellSprites.length; c++) {
                        var cell = this._cellSprites[c];
                        if (cell) {
                            cell.visible = false;
                            cell.opacity = 0;
                        }
                    }
                }
                // N10: target is the battler sprite itself; clear the
                // flash blend and restore visibility like stock remove,
                // or residual tint persists after the animation ends.
                if (sp.setBlendColor) sp.setBlendColor([0, 0, 0, 0]);
                if (sp.show) sp.show();
                if (this.parent) {
                    this.parent.removeChild(this);
                }
                var sIdx = sp._animationSprites.indexOf(this);
                if (sIdx >= 0) sp._animationSprites.splice(sIdx, 1);
                if (self._activeBattleAnims) {
                    var aIdx = self._activeBattleAnims.indexOf(this);
                    if (aIdx >= 0) self._activeBattleAnims.splice(aIdx, 1);
                }
            };

            // N1: stock MV removes finished animations from Sprite_Battler.update;
            // these sprites live on the battleField, so self-remove at duration end
            // or the final frame stays burned on screen.
            var origAnimUpdate = animSprite.update;
            animSprite.update = function() {
                if (origAnimUpdate) origAnimUpdate.call(this);
                if (this._duration <= 0 && this.parent) {
                    this.remove();
                }
            };

            if (behindSprite) {
                var spIdx = sp.parent.children.indexOf(sp);
                if (spIdx >= 0 && typeof sp.parent.addChildAt === 'function') {
                    sp.parent.addChildAt(animSprite, spIdx);
                } else {
                    sp.parent.addChild(animSprite);
                }
            } else {
                sp.parent.addChild(animSprite);
            }
            sp._animationSprites.push(animSprite);
            this._activeBattleAnims.push(animSprite);
            this._scheduleAnimationParticles(target, sp, animId, anim, animSprite, behindSprite);
        } else if (sp.startAnimation) {
            sp.startAnimation(anim, false, 0);
        }
    };

    Scene_Battle.prototype._isAnyBattleAnimPlaying = function() {
        if (!this._activeBattleAnims || this._activeBattleAnims.length === 0) return false;
        for (var i = this._activeBattleAnims.length - 1; i >= 0; i--) {
            var a = this._activeBattleAnims[i];
            if (!a || !a.parent || !a.visible || (a.isPlaying && !a.isPlaying())) {
                this._activeBattleAnims.splice(i, 1);
            }
        }
        return this._activeBattleAnims.length > 0;
    };

    // $multihit:[frame:mult, ...] from the skill/item/attack
    // note. Frames may be fractional (N78): the queued trigger
    // is round(frame * 4) game frames, so 2.5 lands at 10f.
    // Frame and multiplier must be finite and >= 0; any invalid
    // token invalidates the whole tag (null), and a preset tag
    // then falls back to its synthesized default split.
    Scene_Battle.prototype._parseMultiHitEntries = function(action, attacker) {
        var dbObj = actionNoteDbObj(action, attacker);
        if (!dbObj || !dbObj.note) return null;
        var entry = parsedNoteEntry(dbObj);
        if (!entry.multihitReady) {
            var parsed = { entries: null, warnKind: null,
                warnToken: null };
            var match = parsedNoteText(entry).match(
                /\$multihit:\s*\[([\s\S]*?)\]/i);
            if (match) {
                var parts = match[1].split(',');
                var entries = [];
                var baseElements = baseElementsOf(dbObj);
                for (var i = 0; i < parts.length; i++) {
                    var token = parts[i].trim();
                    if (!token) continue;
                    var segs = token.split(':');
                    var frameText = segs[0].trim();
                    var animFrame = Number(frameText);
                    if (segs.length > 3 || frameText === '' ||
                            !isFinite(animFrame) ||
                            animFrame < 0) {
                        parsed.warnKind = 'frame';
                        parsed.warnToken = segs[0];
                        entries = null;
                        break;
                    }
                    var mult = 1.0;
                    if (segs.length > 1 &&
                            segs[1].trim() !== '') {
                        var parsedMult = Number(segs[1].trim());
                        if (!isFinite(parsedMult) ||
                                parsedMult < 0) {
                            parsed.warnKind = 'multiplier';
                            parsed.warnToken = segs[1];
                            entries = null;
                            break;
                        }
                        mult = parsedMult;
                    }
                    var hitElement = '';
                    if (segs.length > 2 &&
                            segs[2].trim() !== '') {
                        var rawElement =
                            segs[2].trim().toLowerCase();
                        if (!ELEMENT_GRADIENTS[rawElement]) {
                            parsed.warnKind = 'element';
                            parsed.warnToken = segs[2];
                            entries = null;
                            break;
                        }
                        hitElement = rawElement;
                    } else if (baseElements.length > 1) {
                        hitElement = baseElements[
                            entries.length %
                                baseElements.length];
                    } else {
                        hitElement = baseElements[0];
                    }
                    entries.push(Object.freeze({
                        animFrame: animFrame,
                        multiplier: mult,
                        element: hitElement,
                        hitIndex: entries.length
                    }));
                }
                if (entries && entries.length > 0) {
                    if (entries.length > 20) {
                        entries = entries.slice(0, 20);
                    }
                    parsed.entries = Object.freeze(entries);
                }
            }
            entry.multihit = Object.freeze(parsed);
            entry.multihitReady = true;
        }
        var cached = entry.multihit;
        if (cached.warnKind) {
            var ownerLabel = ((action &&
                action.type === 'item') ? 'item #' :
                'skill #') + (dbObj.id || '?');
            console.warn('[BattleEngine] Invalid $multihit ' +
                cached.warnKind + ' "' + cached.warnToken +
                '" in ' + ownerLabel);
            return null;
        }
        return cached.entries;
    };

    Scene_Battle.prototype._executeFleeAction = function(attacker, action) {
        var isActor = !!(attacker && attacker.isActor && attacker.isActor());
        var label = (action && action.label) ? action.label : (isActor ? 'Escape' : 'Flee');
        var name = (attacker && attacker.name) ? attacker.name() : '';

        if (isActor) {
            var escaped = (attacker && attacker.fleeBattle) ? attacker.fleeBattle() : true;
            if (escaped) {
                if (typeof SoundManager !== 'undefined' && SoundManager.playEscape) {
                    SoundManager.playEscape();
                }
                BattleManager.announce(name, label);
                this._fleeSucceeded = true;
            } else {
                BattleManager.announce(name, label + ' failed');
                this._fleeSucceeded = false;
            }
            return;
        }

        var enemyFled = (attacker && attacker.fleeBattle) ? attacker.fleeBattle() : true;
        if (enemyFled) {
            if (typeof SoundManager !== 'undefined' && SoundManager.playEscape) {
                SoundManager.playEscape();
            }
            BattleManager.announce(name, label);
            if (BattleManager.ctb && BattleManager.ctb.consume) {
                BattleManager.ctb.consume(attacker);
            }
            var sp = this._spriteFor(attacker);
            if (sp && sp.hideForFlee) {
                sp.hideForFlee();
            }
            var gauge = this._gaugeFor(attacker);
            if (gauge) {
                gauge.visible = false;
            }
        } else {
            BattleManager.announce(name, label + ' failed');
        }
    };

    Scene_Battle.prototype._resolveActionLabel = function(action, attacker) {
        if (action.label) return action.label;
        if (action.type === 'skill' && action.skillId && typeof $dataSkills !== 'undefined' && $dataSkills[action.skillId]) {
            return $dataSkills[action.skillId].name;
        }
        if (action.type === 'item' && action.itemId && typeof $dataItems !== 'undefined' && $dataItems[action.itemId]) {
            return $dataItems[action.itemId].name;
        }
        if (attacker && attacker.attackSkillId && typeof $dataSkills !== 'undefined' && $dataSkills[attacker.attackSkillId()]) {
            return $dataSkills[attacker.attackSkillId()].name || 'Attack';
        }
        return 'Attack';
    };

    // M2: heal/revive variance mirrors the damage-path variance rule.
    function applyHealVariance(amount, dbObj) {
        if (!dbObj || !dbObj.damage || !(dbObj.damage.variance > 0)) return amount;
        var amp = Math.floor(Math.abs(amount) * dbObj.damage.variance / 100);
        if (amp <= 0) return amount;
        return Math.max(1, amount + Math.floor(Math.random() * (amp * 2 + 1)) - amp);
    }

    // Pixie charge empowerment: +100% effect per charge.
    function pixieEffectMultiplier(action) {
        var m = action && Number(action._pixieMultiplier);
        return (isFinite(m) && m > 1) ? m : 1;
    }
    function pixieCharge(action) {
        var c = action && Number(action._pixieCharge);
        return isFinite(c) ? Math.max(0, Math.floor(c)) : 0;
    }
    // Pixie status charge: +1 duration turn per charge on every
    // status the action applies (note tags handled through
    // BattleStatus.applyActionStatuses extraTurns).
    function extendPixieStateDuration(target, stateId, charge) {
        if (!target || !stateId || charge <= 0) return;
        if (!target.isStateAffected ||
                !target.isStateAffected(stateId)) return;
        var st = (typeof $dataStates !== 'undefined') ?
            $dataStates[stateId] : null;
        if (st && st.autoRemovalTiming === 0) return;
        if (target._stateTurns &&
                isFinite(Number(target._stateTurns[stateId]))) {
            target._stateTurns[stateId] += charge;
        }
        if (window.BattleStatus &&
                BattleStatus.getTagForStateId && target._svStatusTurns) {
            var tag = BattleStatus.getTagForStateId(stateId);
            if (tag && target._svStatusTurns[tag] > 0 &&
                    target._svStatusTurns[tag] < 9999) {
                target._svStatusTurns[tag] += charge;
            }
        }
    }

    // One revive/heal amount. First queued hit revives a dead
    // target; later queued hits only heal (a target dead again
    // by then is not re-revived by the tail of the split).
    // A zero first-hit amount is the holy_wings contract:
    // setHp(1) below is the entire first-hit restoration.
    Scene_Battle.prototype._applyReviveAmount = function(target, animId, healAmount, queuedTail, suppressHealFx) {
        if (queuedTail && target.isDead()) return;
        if (target.isDead() || target._wasDeadBeforeEffects) {
            target._wasDeadBeforeEffects = false;
            target.removeState(target.deathStateId());
            target.setHp(1);
            target.gainHp(healAmount);
            target.refresh();
            target._charge = 0;
            markQueueRankDirty();
            var revSprite = this._spriteFor(target);
            if (revSprite && revSprite.reviveFromDeath) {
                revSprite.reviveFromDeath();
            }
            if (revSprite && revSprite._allyDimState) {
                revSprite._allyDimState.wasDimmed = false;
                revSprite._allyDimState.factor = 1;
            }
            if (window.BattleDamage && BattleDamage.spawnStatusPopup) {
                BattleDamage.spawnStatusPopup(target, healAmount, true, 'revive');
            }
        } else {
            target._wasDeadBeforeEffects = false;
            target.gainHp(healAmount);
            if (window.BattleDamage && BattleDamage.spawnStatusPopup) {
                BattleDamage.spawnStatusPopup(target, healAmount, true, 'heal');
            }
        }
        if (!suppressHealFx && healAmount > 0) {
            spawnHealSecondary(this, target, 0, 1,
                this._pendingAction, this._currentBattler);
        }
        this._playBattlerAnimation(target, animId);
    };

    Scene_Battle.prototype._resolveReviveTarget = function(attacker, action, target, animId, multiHitEntries, frameStep, maxTriggerRef) {
        var reviveAction = new Game_Action(attacker);
        if (action.type === 'item' && action.itemId) {
            reviveAction.setItem(action.itemId);
        } else if (action.type === 'skill' && action.skillId) {
            reviveAction.setSkill(action.skillId);
        }
        var healAmount = 1;
        try {
            var rawHeal = reviveAction.evalDamageFormula(target);
            healAmount = Math.max(1, Math.floor(Math.abs(rawHeal)));
        } catch (e) {
            healAmount = 1;
        }
        healAmount = Math.max(1, Math.floor(healAmount * pixieEffectMultiplier(action)));
        healAmount = applyHealVariance(healAmount, getActionDatabaseObject(action, attacker));
        // $pixie_revive contract: exactly 1 HP after revival.
        // _applyReviveAmount sets HP 1 then gains this amount.
        if (action._pixiePreset === 'pixie_revive') healAmount = 0;

        // $holy_wings revive: queue the split on the preset hit
        // frames (default 54 revive / 96 heal) instead of
        // resolving frame-0 under the wings. Effects already
        // defer to the first trigger and sort before this hit.
        // First chronological hit revives to exactly 1 HP and
        // heals nothing. Remaining hits share the full heal
        // once, preserving their relative authored multipliers
        // (default 0.5/0.5 therefore becomes 0/full). A lone
        // authored hit has no tail, so it revives and heals.
        if (multiHitEntries && multiHitEntries.length > 0 && maxTriggerRef) {
            var reviveOrder = multiHitEntries.map(function(entry, index) {
                return {entry: entry, index: index,
                    triggerFrame: multihitTriggerFrame(entry, frameStep)};
            }).sort(function(a, b) {
                return (a.triggerFrame - b.triggerFrame) ||
                    ((a.entry.hitIndex || 0) -
                    (b.entry.hitIndex || 0)) || (a.index - b.index);
            });
            var tailMultiplierTotal = 0;
            for (var tailIdx = 1; tailIdx < reviveOrder.length;
                    tailIdx++) {
                tailMultiplierTotal += Math.max(0,
                    Number(reviveOrder[tailIdx].entry.multiplier) || 0);
            }
            var allocatedHeal = 0;
            for (var rIdx = 0; rIdx < reviveOrder.length; rIdx++) {
                var rOrder = reviveOrder[rIdx];
                var rEntry = rOrder.entry;
                var rTrig = rOrder.triggerFrame;
                if (rTrig > maxTriggerRef.value) maxTriggerRef.value = rTrig;
                var rHealAmount = 0;
                if (action._pixiePreset === 'pixie_revive') {
                    rHealAmount = 0;
                } else if (reviveOrder.length === 1) {
                    rHealAmount = healAmount;
                } else if (rIdx > 0) {
                    if (tailMultiplierTotal > 0) {
                        var cumulativeMultiplier = 0;
                        for (var cumIdx = 1; cumIdx <= rIdx; cumIdx++) {
                            cumulativeMultiplier += Math.max(0,
                                Number(reviveOrder[cumIdx].entry.multiplier) || 0);
                        }
                        var cumulativeHeal = rIdx ===
                            reviveOrder.length - 1 ? healAmount :
                            Math.floor(healAmount *
                            cumulativeMultiplier / tailMultiplierTotal);
                        rHealAmount = cumulativeHeal - allocatedHeal;
                        allocatedHeal = cumulativeHeal;
                    } else if (rIdx === 1) {
                        rHealAmount = healAmount;
                    }
                }
                this._hitQueue.push({
                    kind: 'revive',
                    triggerFrame: rTrig,
                    target: target,
                    attacker: attacker,
                    action: action,
                    animId: animId,
                    healAmount: rHealAmount,
                    hitIndex: rEntry.hitIndex,
                    totalHits: multiHitEntries.length,
                    queuedTail: rIdx > 0,
                    suppressHealFx: reviveOrder.length > 1 && rIdx === 0
                });
            }
            return;
        }
        this._applyReviveAmount(target, animId, healAmount, false);
    };

    Scene_Battle.prototype._resolveHealTarget = function(attacker, action, dbObj, target, animId, multiHitEntries, frameStep, maxTriggerRef) {
        var healAction = new Game_Action(attacker);
        if (action.type === 'item' && action.itemId) {
            healAction.setItem(action.itemId);
        } else if (action.type === 'skill' && action.skillId) {
            healAction.setSkill(action.skillId);
        }
        var amount = 0;
        try {
            var rawHeal = healAction.evalDamageFormula(target);
            amount = Math.max(1, Math.floor(Math.abs(rawHeal)));
        } catch (e) {
            amount = (dbObj && dbObj.damage && dbObj.damage.type === 4) ? 25 : 50;
        }

        amount = Math.max(1, Math.floor(amount * pixieEffectMultiplier(action)));
        amount = applyHealVariance(amount, dbObj);
        var isMpHeal = !!(dbObj && dbObj.damage && dbObj.damage.type === 4);
        if (!isMpHeal && target.isUndead && target.isUndead()) {
            this._playBattlerAnimation(target, animId);
            // Heal-on-undead queues on the same multihit clock
            // instead of resolving at frame 0 under the preset.
            if (multiHitEntries && multiHitEntries.length > 0 &&
                    maxTriggerRef) {
                for (var uIdx = 0; uIdx < multiHitEntries.length; uIdx++) {
                    var uEntry = multiHitEntries[uIdx];
                    var uTrig = multihitTriggerFrame(uEntry, frameStep);
                    if (uTrig > maxTriggerRef.value)
                        maxTriggerRef.value = uTrig;
                    this._hitQueue.push({
                        triggerFrame: uTrig,
                        target: target,
                        damage: Math.max(1,
                            Math.floor(amount * uEntry.multiplier)),
                        style: 'hit',
                        element: uEntry.element,
                        hitIndex: uEntry.hitIndex,
                        totalHits: multiHitEntries.length,
                        action: action
                    });
                }
                return;
            }
            this.applyDamage(attacker, target, amount, 'hit', 0, 1, action);
            return;
        }

        this._playBattlerAnimation(target, animId);

        if (multiHitEntries && multiHitEntries.length > 0 && maxTriggerRef) {
            var totalHits = multiHitEntries.length;
            for (var hIdx = 0; hIdx < totalHits; hIdx++) {
                var entry = multiHitEntries[hIdx];
                var hAmt = Math.max(1, Math.floor(amount * entry.multiplier));
                var trigFrame = multihitTriggerFrame(entry, frameStep);
                if (trigFrame > maxTriggerRef.value) maxTriggerRef.value = trigFrame;
                this._hitQueue.push({
                    kind: 'heal',
                    triggerFrame: trigFrame,
                    target: target,
                    healAmount: hAmt,
                    isMpHeal: isMpHeal,
                    hitIndex: entry.hitIndex,
                    totalHits: totalHits,
                    action: action,
                    attacker: attacker
                });
            }
            return;
        }

        if (isMpHeal) {
            var mpBeforeHeal = target.mp || 0;
            target.gainMp(amount);
            var mpHealDelta = (target.mp || 0) - mpBeforeHeal;
            if (mpHealDelta > 0 && window.BattleDamage && typeof BattleDamage.spawnMpPopup === 'function') {
                BattleDamage.spawnMpPopup(target, mpHealDelta, 0);
            }
        } else {
            target.gainHp(amount);
            spawnHealSecondary(this, target, 0, 1, action, attacker);
            if (amount > 0 && window.BattleDamage && BattleDamage.spawnPopup) {
                BattleDamage.spawnPopup(target, amount, 'hit', true, 0, 0, 1);
            }
        }
    };

    Scene_Battle.prototype._resolveDamageTarget = function(attacker, action, target, animId, multiHitEntries, frameStep, maxTriggerRef) {
        var style = rollDamageStyle(attacker, target);
        var baseDamage;
        var element = 'physical';

        if (action.type === 'skill' && action.skillId && typeof $dataSkills !== 'undefined') {
            var skill = $dataSkills[action.skillId];
            element = getSkillElement(skill);
            var gameAction = new Game_Action(attacker);
            gameAction.setSkill(action.skillId);
            var rawDamage = 0;
            try {
                rawDamage = gameAction.evalDamageFormula(target);
            } catch (e) {
                console.warn('[BattleEngine] Skill ' + action.skillId + ' formula failed:', e.message);
                rawDamage = attacker.atk * 4 - target.def * 2;
            }
            baseDamage = Math.max(1, Math.floor(rawDamage));
        } else if (action.type === 'item' && action.itemId && typeof $dataItems !== 'undefined') {
            var dmgItem = $dataItems[action.itemId];
            element = getItemElement(dmgItem);
            var itemAction = new Game_Action(attacker);
            itemAction.setItem(action.itemId);
            var rawItemDmg = 0;
            try {
                rawItemDmg = itemAction.evalDamageFormula(target);
            } catch (e) {
                rawItemDmg = attacker.atk * 2;
            }
            baseDamage = Math.max(1, Math.floor(rawItemDmg));
        } else {
            element = getBattlerAttackElement(attacker);
            baseDamage = Math.max(1, Math.floor(attacker.atk * 4 - target.def * 2));
        }
        action.element = element;
        var dmgDbObj = getActionDatabaseObject(action, attacker);
        var dbElementRate = 1;
        if (dmgDbObj && dmgDbObj.damage) {
            if (dmgDbObj.damage.type === 0) {
                baseDamage = 0;
            } else {
                if (dmgDbObj.damage.elementId > 0 && target.elementRate) {
                    dbElementRate = target.elementRate(dmgDbObj.damage.elementId);
                    if (dbElementRate !== 0) {
                        baseDamage = Math.floor(baseDamage * dbElementRate);
                    }
                }
                if (dmgDbObj.damage.variance > 0) {
                    var amp = Math.floor(Math.max(Math.abs(baseDamage) * dmgDbObj.damage.variance / 100, 0));
                    if (amp > 0) baseDamage += Math.floor(Math.random() * (amp * 2 + 1)) - amp;
                }
                if (dmgDbObj.hitType === 1 && target.pdr != null) baseDamage = Math.floor(baseDamage * target.pdr);
                if (dmgDbObj.hitType === 2 && target.mdr != null) baseDamage = Math.floor(baseDamage * target.mdr);
                if (target.isGuard && target.isGuard()) baseDamage = Math.floor(baseDamage / 2);
                baseDamage = Math.max(1, Math.floor(
                    baseDamage * pixieEffectMultiplier(action)));
            }
        }

        this._playBattlerAnimation(target, animId);

        if (multiHitEntries && multiHitEntries.length > 0) {
            var totalHits = multiHitEntries.length;
            for (var hIdx = 0; hIdx < totalHits; hIdx++) {
                var entry = multiHitEntries[hIdx];
                var hitElement = entry.element || element;
                var hitRate = target.elementRate && ELEMENT_IDS[hitElement]
                    ? target.elementRate(ELEMENT_IDS[hitElement]) : 1;
                var elementalBase = dbElementRate === 0
                    ? baseDamage * hitRate
                    : baseDamage * hitRate / dbElementRate;
                var hitDmg = elementalBase > 0 ? Math.max(1, Math.floor(elementalBase * styleMultiplier(style) * entry.multiplier)) : 0;
                var triggerGameFrame = multihitTriggerFrame(entry, frameStep);
                if (triggerGameFrame > maxTriggerRef.value) maxTriggerRef.value = triggerGameFrame;
                this._hitQueue.push({
                    triggerFrame: triggerGameFrame,
                    target:       target,
                    damage:       hitDmg,
                    style:        style,
                    element:      hitElement,
                    hitIndex:     entry.hitIndex,
                    totalHits:    totalHits,
                    action:       action
                });
            }
        } else {
            var singleRate = target.elementRate && ELEMENT_IDS[element]
                ? target.elementRate(ELEMENT_IDS[element]) : 1;
            var singleBase = dbElementRate === 0
                ? baseDamage * singleRate
                : baseDamage * singleRate / dbElementRate;
            var singleDamage = singleBase > 0 ? Math.max(1, Math.floor(singleBase * styleMultiplier(style))) : 0;
            if (singleDamage > 0) {
                this.applyDamage(attacker, target, singleDamage, style, 0, 1, action, element);
            }
        }
    };

    function applyCounterStanceFromAction(dbObj, attacker, target, action) {
        if (!dbObj || !dbObj.note) return;
        var entry = parsedNoteEntry(dbObj);
        if (!entry.counterstanceReady) {
            var m = parsedNoteText(entry).match(
                /\$counterstance:\s*(\d+)(?:\s*,\s*(\d+))?/i);
            entry.counterstance = m ? Object.freeze({
                stateId: Number(m[1]),
                turns: Math.max(1,
                    Math.floor(Number(m[2]) || 1))
            }) : null;
            entry.counterstanceReady = true;
        }
        if (!entry.counterstance) return;
        var stateId = entry.counterstance.stateId;
        var turns = entry.counterstance.turns;
        var recipient = target || attacker;
        if (!recipient || !recipient.isAlive || !recipient.isAlive()) return;
        if (typeof $dataStates === 'undefined' || !$dataStates[stateId]) return;

        if (!recipient.isStateAffected(stateId) && recipient.addState) {
            recipient.addState(stateId);
        }
        recipient._ensureSvStatusData && recipient._ensureSvStatusData();
        if (recipient._svStatusTurns) {
            recipient._svStatusTurns['counter_stance_' + stateId] =
                turns + pixieCharge(action);
        }
    }

    Scene_Battle.prototype._applyDatabaseEffects = function(attacker, action, target, dbObj) {
        if (!dbObj || !Array.isArray(dbObj.effects) || dbObj.effects.length === 0) return;
        if (action.type !== 'skill' && action.type !== 'item') return;
        var ga = new Game_Action(attacker);
        if (action.type === 'item') ga.setItem(action.itemId); else ga.setSkill(action.skillId);
        var pixieMult = pixieEffectMultiplier(action);
        var charge = pixieCharge(action);
        for (var i = 0; i < dbObj.effects.length; i++) {
            var eff = dbObj.effects[i];
            if (eff.code === Game_Action.EFFECT_COMMON_EVENT) continue;
            if (pixieMult > 1 && (eff.code === 11 || eff.code === 12)) {
                // Recover values scale +100% per charge.
                eff = {
                    code: eff.code, dataId: eff.dataId,
                    value1: eff.value1 * pixieMult,
                    value2: eff.value2 * pixieMult
                };
            } else if (charge > 0 &&
                    (eff.code === 31 || eff.code === 32)) {
                // Buff/debuff value1 is duration in turns:
                // +1 turn per charge, never multiplied.
                eff = {
                    code: eff.code, dataId: eff.dataId,
                    value1: Math.max(1,
                        Math.floor(Number(eff.value1) || 1)) + charge,
                    value2: eff.value2
                };
            }
            var addedBefore = (target._result &&
                Array.isArray(target._result.addedStates)) ?
                target._result.addedStates.length : 0;
            var turnsBefore = (eff.code === 21 && eff.dataId > 0 &&
                target._stateTurns) ?
                target._stateTurns[eff.dataId] : null;
            try { ga.applyItemEffect(target, eff); } catch (e) {}
            if (charge > 0 && eff.code === 21) {
                // State-add chance does not scale; duration does.
                var added = (target._result &&
                    Array.isArray(target._result.addedStates)) ?
                    target._result.addedStates.slice(addedBefore) : [];
                if (eff.dataId > 0 && added.indexOf(eff.dataId) < 0 &&
                        target.isStateAffected &&
                        target.isStateAffected(eff.dataId) &&
                        target._stateTurns &&
                        target._stateTurns[eff.dataId] !== turnsBefore) {
                    added.push(eff.dataId);
                }
                for (var ai = 0; ai < added.length; ai++) {
                    extendPixieStateDuration(target, added[ai], charge);
                }
            }
        }
        if (!action._globalEffectsApplied) {
            action._globalEffectsApplied = true;
            try { ga.applyGlobal(); } catch (e2) {}
            try { ga.applyItemUserEffect(target); } catch (e3) {}
        }
    };

    // Database effects + note statuses + $counterstance for one
    // target, applied together either at frame 0 (single-hit /
    // revive / buff / scope-0 resolution) or deferred to the
    // first queued multihit trigger (kind:'effects' queue entry
    // fired by _fireHit before that hit's damage/healing).
    Scene_Battle.prototype._applyActionEffects = function(attacker, action, target, dbObj) {
        var wasAsleep = !!(target && target.hasSvStatus &&
            target.hasSvStatus('sleep'));
        this._applyDatabaseEffects(attacker, action, target, dbObj);
        if (window.BattleStatus && BattleStatus.applyActionStatuses && dbObj) {
            BattleStatus.applyActionStatuses(dbObj, target,
                pixieCharge(action));
        }
        if (dbObj) applyCounterStanceFromAction(dbObj, attacker, target, action);
        // Sleep newly applied by this action survives this
        // action's own direct hits; pre-existing sleep does not.
        if (!wasAsleep && target && target.hasSvStatus &&
                target.hasSvStatus('sleep')) {
            target._sleepGraceAction = action;
        }
    };

    Scene_Battle.prototype._beginAction = function(action) {
        var attacker = (this._activeStep && this._activeStep.battler) || (action && action.attacker) || this._currentBattler;
        if (!attacker) {
            this._resolveTimer = 1;
            return;
        }

        this._hitQueue = [];
        this._multiHitElapsedFrames = 0;
        this._fleeSucceeded = false;
        action.source = action.source || 'action';
        action._presentationDurationFrames = 0;

        var category = getActionCategory(action, attacker);
        if (category === 'flee') {
            this._executeFleeAction(attacker, action);
            this._resolveTimer = 24;
            return;
        }

        BattleManager.announce(attacker.name ? attacker.name() : '', this._resolveActionLabel(action, attacker));

        var targets = this._normalizeActionTargets(attacker, action);
        action.targets = targets;
        if (targets.length === 0 && getActionScope(action, attacker) === 0) {
            targets = [attacker];
            action.targets = targets;
        }
        if (targets.length === 0) {
            if (!action._costRefunded) {
                action._costRefunded = true;
                if (action.mpCost > 0 && attacker.gainMp) attacker.gainMp(action.mpCost);
                if (action.tpCost > 0 && $gameParty.gainGroupTp) $gameParty.gainGroupTp(action.tpCost);
                if (action.type === 'item' && action.itemId && $dataItems[action.itemId]) {
                    $gameParty.gainItem($dataItems[action.itemId], 1);
                }
            }
            this._resolveTimer = 1;
            return;
        }

        var dbObj = getActionDatabaseObject(action, attacker);
        var scope = getActionScope(action, attacker);
        var frameStep = getAnimationFrameStep(null);

        // Preset hookup decision, once per action. A preset only
        // spawns when a queued hit can align with it: damage/heal
        // always, revive only for $holy_wings (its split queues
        // revive/heal on the wing hit frames). Other presets on
        // revive, and every preset on buff/scope-0, are
        // suppressed there (warned once) and the database
        // animation plays as normal. Multiple preset
        // tags cannot all align with one $multihit split, so
        // only one spawns, priority beam > tri > holy > helix (warned
        // once; $helix_rise+$beam_sequence spawns beam only).
        var presetTags = actionPresetTags(action, attacker);
        var taggedPresets = [];
        if (presetTags.beam) taggedPresets.push('beam');
        if (presetTags.tri) taggedPresets.push('tri');
        if (presetTags.holy) taggedPresets.push('holy');
        if (presetTags.helix) taggedPresets.push('helix');
        if (presetTags.beamMalformed) {
            console.warn('[BattleEngine] $beam_sequence takes no ' +
                'argument; ignoring the ":..." suffix.');
        }
        var holyRevive = category === 'revive' && scope !== 0 &&
            presetTags.holy;
        // Pixie dash/chain presets are tag-authoritative. Dash
        // impact is 42f; chain arrivals are planned per target by
        // PixieBattle before this wrapper runs. Effects queue on
        // arrival even for buff category (earth utility).
        var pixiePreset = pixieActionPreset(action, attacker);
        var pixieChain = !!(pixiePreset &&
            pixiePreset.name === 'pixie_chain_heal');
        var pixieRevive = !!(pixiePreset &&
            pixiePreset.name === 'pixie_revive');
        var pixieBarrage = !!(pixiePreset &&
            pixiePreset.name === 'pixie_prismatic_barrage');
        var pixiePresentation = !!(pixiePreset && scope !== 0 &&
            (!pixieChain || category === 'heal') &&
            (!pixieRevive || category === 'revive') &&
            (!pixieBarrage || category === 'damage'));
        if (pixiePreset && !pixiePresentation) {
            console.warn('[BattleEngine] ' + pixiePreset.name +
                ' suppressed: scope ' + scope + ' / category ' +
                category + ' has no Pixie arrival to align with.');
            pixiePreset = null;
            pixieChain = false;
            pixieRevive = false;
            pixieBarrage = false;
        }
        if (pixiePreset) {
            action._pixiePreset = pixiePreset.name;
            action._pixiePresetElement = pixiePreset.element;
            if (pixiePreset.tags.length > 1) {
                console.warn('[BattleEngine] Multiple Pixie preset ' +
                    'tags (' + pixiePreset.tags.join(', ') +
                    '); using ' + pixiePreset.name + ' only.');
            }
            if (taggedPresets.length > 0) {
                console.warn('[BattleEngine] Pixie preset ' +
                    pixiePreset.name + ' overrides preset tag(s) ' +
                    taggedPresets.join(', ') + '.');
                taggedPresets = [];
                holyRevive = false;
            }
        }
        var alignable = ((category === 'damage' ||
                category === 'heal') && scope !== 0) || holyRevive ||
            pixiePresentation;
        var spawnPreset = null;
        if (taggedPresets.length > 0 && alignable &&
                window.ParticlePresets &&
                window.ParticlePresets.spawn) {
            spawnPreset = holyRevive ? 'holy' : taggedPresets[0];
            if (taggedPresets.length > 1) {
                console.warn('[BattleEngine] Multiple preset tags (' +
                    taggedPresets.join(', ') + ') cannot align with ' +
                    'one $multihit split; spawning ' + spawnPreset +
                    ' only.');
            }
        } else if (taggedPresets.length > 0 && !alignable) {
            console.warn('[BattleEngine] Preset tag(s) ' +
                taggedPresets.join(', ') + ' suppressed: ' +
                category + ' / scope ' + scope + ' resolution has ' +
                'no queued hit to align with; resolving at frame 0.');
        }

        // $multihit (skill/item/attack note). Buff/scope-0 and
        // non-holy revive never queue hits, so their effects
        // stay frame-0. A
        // spawned preset with no valid authored $multihit
        // synthesizes the preset default split so damage/healing
        // lands on the preset hit frames, not frame 0.
        var multiHitEntries = null;
        if (alignable) {
            multiHitEntries =
                this._parseMultiHitEntries(action, attacker);
            if (pixieRevive) {
                if (multiHitEntries) {
                    console.warn('[BattleEngine] $multihit ignored ' +
                        'on $pixie_revive; revive lands at 294f.');
                }
                multiHitEntries = [{animFrame: 73.5, multiplier: 1,
                    hitIndex: 0, element: pixiePreset.element}];
            } else if (pixieBarrage) {
                if (multiHitEntries) {
                    console.warn('[BattleEngine] $multihit ignored ' +
                        'on $pixie_prismatic_barrage; three random ' +
                        'shots land at 42/60/78f.');
                }
                multiHitEntries = null;
            } else if (pixieChain) {
                // Chain arrival frames are the preset contract;
                // an authored split cannot also describe the
                // per-target sequence.
                if (multiHitEntries) {
                    console.warn('[BattleEngine] $multihit ignored ' +
                        'on $pixie_chain_heal; heals land on chain ' +
                        'arrival frames.');
                }
                multiHitEntries = null;
            } else if (!multiHitEntries && spawnPreset) {
                multiHitEntries = presetDefaultEntries(spawnPreset);
            } else if (!multiHitEntries && pixiePresentation) {
                // 10.5 authored frames x4 = impact frame 42.
                multiHitEntries = [{animFrame: 10.5,
                    multiplier: 1, hitIndex: 0,
                    element: pixiePreset.element}];
            }
            // Revive queues only for holy_wings or a tagged Pixie
            // dash; otherwise it remains frame-0.
            if (category === 'revive' && spawnPreset !== 'holy' &&
                    !pixiePresentation) {
                multiHitEntries = null;
            }
        }
        var pixieChainPlan = pixieChain &&
            Array.isArray(action._pixieChainPlan) ?
            action._pixieChainPlan : null;
        if (pixieChain && !pixieChainPlan) {
            // PixieBattle normally plans this before _beginAction.
            // Direct BattleEngine execution still sequences the
            // normalized targets in lowest-current-HP order.
            pixieChainPlan = targets.filter(function(target) {
                return target && target.isAlive && target.isAlive() &&
                    target.hp < target.mhp &&
                    !(target.hasFled && target.hasFled());
            }).sort(function(a, b) {
                return (a.hp - b.hp) ||
                    ((a.hp / Math.max(1, a.mhp)) -
                    (b.hp / Math.max(1, b.mhp)));
            }).map(function(target, index) {
                return {target: target,
                    frame: 42 + index * 20, hitIndex: index};
            });
            action._pixieChainPlan = pixieChainPlan;
            action._pixiePresentationFrames = pixieChainPlan.length ?
                pixieChainPlan[pixieChainPlan.length - 1].frame + 78 :
                36;
        }
        var firstTriggerFrame = null;
        if (!pixieChain && multiHitEntries &&
                multiHitEntries.length > 0) {
            for (var eIdx = 0; eIdx < multiHitEntries.length; eIdx++) {
                var eTrig = multihitTriggerFrame(
                    multiHitEntries[eIdx], frameStep);
                if (firstTriggerFrame == null ||
                        eTrig < firstTriggerFrame) {
                    firstTriggerFrame = eTrig;
                }
            }
        }

        if (spawnPreset === 'helix') {
            spawnHelixRiseFx(this, action, targets);
        } else if (spawnPreset === 'beam') {
            spawnBeamSequenceFx(this, attacker, action, targets);
        } else if (spawnPreset === 'tri') {
            spawnTriSlashFx(this, action, targets);
        } else if (spawnPreset === 'holy') {
            spawnHolyWingsFx(this, action, targets);
        }

        // A spawned preset is the animation: suppress the
        // database animation (including the default attack
        // animation) so nothing plays at frame 0 under it.
        var animId = (spawnPreset || pixiePresentation) ? 0
            : getActionAnimationId(action, attacker);
        var animData = (ENABLE_DB_ANIMATIONS && animId > 0 && typeof $dataAnimations !== 'undefined')
            ? $dataAnimations[animId]
            : null;

        this._multiHitMaxFrames = MAX_ACTION_WAIT_FRAMES;
        if (animData && Array.isArray(animData.frames)) {
            this._multiHitMaxFrames = Math.max(
                MAX_ACTION_WAIT_FRAMES,
                animData.frames.length * frameStep + 12
            );
        }

        var maxTriggerRef = { value: 0 };

        if (pixieBarrage) {
            // PixieBattle shuffles once before spawning the
            // orbs so each minor orb disappears on its own
            // launch frame; reuse that order. Shuffle here
            // only when BattleEngine runs without PixieBattle.
            var barrageElements =
                Array.isArray(action._pixieBarrageElements) &&
                action._pixieBarrageElements.length === 3 ?
                action._pixieBarrageElements.slice() :
                ['fire', 'water', 'earth'];
            if (!Array.isArray(action._pixieBarrageElements)) {
                for (var bIdx = barrageElements.length - 1;
                        bIdx > 0; bIdx--) {
                    var swapIdx = Math.floor(Math.random() *
                        (bIdx + 1));
                    var heldElement = barrageElements[bIdx];
                    barrageElements[bIdx] =
                        barrageElements[swapIdx];
                    barrageElements[swapIdx] = heldElement;
                }
            }
            action._pixieBarrageElements = barrageElements;
            action._pixieBarrageEffectTargets = [];
            action._pixiePresentationFrames = 126;
            for (var shotIdx = 0; shotIdx < 3; shotIdx++) {
                this._hitQueue.push({
                    kind: 'pixieBarrageLaunch',
                    triggerFrame: 24 + shotIdx * 18,
                    target: attacker,
                    attacker: attacker,
                    action: action,
                    dbObj: dbObj,
                    element: barrageElements[shotIdx],
                    hitIndex: shotIdx,
                    totalHits: 3
                });
            }
            maxTriggerRef.value = 78;
        }

        for (var tIdx = 0; !pixieBarrage &&
                tIdx < targets.length; tIdx++) {
            var target = targets[tIdx];
            if (!target || (target.hasFled && target.hasFled())) continue;
            var targetEntries = multiHitEntries;
            var targetFirstTrigger = firstTriggerFrame;
            if (pixieChain) {
                var chainEntry = null;
                for (var cIdx = 0; cIdx < pixieChainPlan.length;
                        cIdx++) {
                    if (pixieChainPlan[cIdx].target === target) {
                        chainEntry = pixieChainPlan[cIdx];
                        break;
                    }
                }
                // Dead/full-HP allies are not visited and receive
                // neither the heal nor deferred database effects.
                if (!chainEntry) continue;
                targetEntries = [{
                    animFrame: chainEntry.frame / frameStep,
                    multiplier: 1,
                    hitIndex: chainEntry.hitIndex,
                    element: pixiePreset.element
                }];
                targetFirstTrigger = chainEntry.frame;
            }
            // N11: database effects may remove the death state before
            // revive resolution; remember pre-effect death so the
            // sprite revive path still runs.
            target._wasDeadBeforeEffects = target.isDead();
            if (targetFirstTrigger != null) {
                // Defer database effects/statuses/counterstance
                // to this target's first queued hit trigger;
                // _fireHit applies them before damage/healing.
                this._hitQueue.push({
                    kind: 'effects',
                    triggerFrame: targetFirstTrigger,
                    target: target,
                    attacker: attacker,
                    action: action,
                    dbObj: dbObj,
                    hitIndex: -1,
                    totalHits: targetEntries.length
                });
            } else {
                this._applyActionEffects(attacker, action, target, dbObj);
            }

            if (scope === 0) {
                this._playBattlerAnimation(target, animId);
            } else if (category === 'revive') {
                this._resolveReviveTarget(attacker, action, target, animId, targetEntries, frameStep, maxTriggerRef);
            } else if (category === 'heal' && (action.type === 'item' || action.type === 'skill')) {
                this._resolveHealTarget(attacker, action, dbObj, target, animId, targetEntries, frameStep, maxTriggerRef);
            } else if (category === 'buff') {
                this._playBattlerAnimation(target, animId);
            } else {
                this._resolveDamageTarget(attacker, action, target, animId, targetEntries, frameStep, maxTriggerRef);
            }
        }

        // Shared-clock preset timing (Model 1): the multihit queue
        // cap must never clear a queued hit before its trigger
        // frame. A $helix_rise skill with $multihit:[30:1] queues
        // damage at 30*4=120f (helix touch); with a short database
        // animation the cap floor (90f) would clear it first.
        // Extend the cap past the latest queued trigger; the 4x
        // frame scaling itself is unchanged (OP order).
        if (maxTriggerRef.value > 0) {
            this._multiHitMaxFrames = Math.max(
                this._multiHitMaxFrames, maxTriggerRef.value + 16);
        }

        if (this._hitQueue.length > 1) {
            this._hitQueue.sort(function(a, b) {
                // Effects entries fire before damage/heal hits
                // sharing their trigger frame.
                var aFx = a.kind === 'effects' ? 0 : 1;
                var bFx = b.kind === 'effects' ? 0 : 1;
                return (a.triggerFrame - b.triggerFrame) ||
                    (aFx - bFx) || (a.hitIndex - b.hitIndex);
            });
        }

        // BattleDashFX default-melee attack hold reads this exact
        // database/preset presentation length. Hit timing itself
        // is unchanged; this only decides attack-row loop count.
        var presentationFrames = Math.max(
            maxTriggerRef.value,
            pixiePresentation ?
                (Number(action._pixiePresentationFrames) || 120) : 0,
            spawnPreset ? (PRESET_PRESENTATION_FRAMES[spawnPreset] || 0) : 0,
            (animData && Array.isArray(animData.frames))
                ? animData.frames.length * frameStep : 0);
        action._presentationDurationFrames = presentationFrames;
        // Deadline from action begin, decremented concurrently with
        // the hit queue in _runActionExecuteStep (N72/N79). Formerly
        // maxTrigger+16 only started counting after the queue
        // drained, double-counting the trigger span as dead tail.
        // The action concludes at the latest of: base tail, last
        // hit + 16f settle, or full database/preset presentation.
        var baseTail = ((multiHitEntries &&
            multiHitEntries.length > 0) || pixieChain ||
            pixieBarrage) ? 24 : 30;
        this._resolveTimer = Math.max(baseTail,
            maxTriggerRef.value + 16, presentationFrames);
    };

    Scene_Battle.prototype._pixieBarrageDamage = function(
            attacker, action, target, element) {
        var skill = action && action.skillId &&
            typeof $dataSkills !== 'undefined' ?
            $dataSkills[action.skillId] : null;
        if (!skill || !skill.damage || skill.damage.type === 0) {
            return 0;
        }
        var rawDamage = 0;
        try {
            var gameAction = new Game_Action(attacker);
            gameAction.setSkill(action.skillId);
            rawDamage = gameAction.evalDamageFormula(target);
        } catch (e) {
            console.warn('[BattleEngine] Pixie barrage skill ' +
                action.skillId + ' formula failed:', e.message);
            rawDamage = attacker.atk * 4 - target.def * 2;
        }
        var baseDamage = Math.max(1, Math.floor(rawDamage));
        var dbElementRate = 1;
        if (skill.damage.elementId > 0 && target.elementRate) {
            dbElementRate =
                target.elementRate(skill.damage.elementId);
            if (dbElementRate !== 0) {
                baseDamage =
                    Math.floor(baseDamage * dbElementRate);
            }
        }
        if (skill.damage.variance > 0) {
            var amp = Math.floor(Math.max(
                Math.abs(baseDamage) *
                skill.damage.variance / 100, 0));
            if (amp > 0) {
                baseDamage += Math.floor(
                    Math.random() * (amp * 2 + 1)) - amp;
            }
        }
        if (skill.hitType === 1 && target.pdr != null) {
            baseDamage = Math.floor(baseDamage * target.pdr);
        }
        if (skill.hitType === 2 && target.mdr != null) {
            baseDamage = Math.floor(baseDamage * target.mdr);
        }
        if (target.isGuard && target.isGuard()) {
            baseDamage = Math.floor(baseDamage / 2);
        }
        baseDamage = Math.max(1, Math.floor(
            baseDamage * pixieEffectMultiplier(action)));
        var hitRate = target.elementRate &&
            ELEMENT_IDS[element] ?
            target.elementRate(ELEMENT_IDS[element]) : 1;
        var elementalBase = dbElementRate === 0 ?
            baseDamage * hitRate :
            baseDamage * hitRate / dbElementRate;
        var style = rollDamageStyle(attacker, target);
        return {
            damage: elementalBase > 0 ? Math.max(1,
                Math.floor(elementalBase *
                    styleMultiplier(style) / 3)) : 0,
            style: style
        };
    };

    Scene_Battle.prototype._firePixieBarrageLaunch =
            function(hit) {
        var attacker = hit.attacker;
        var action = hit.action;
        var pool = (typeof $gameTroop !== 'undefined' &&
            $gameTroop && $gameTroop.members ?
            $gameTroop.members() : []).filter(function(target) {
                return target && !target._isPixie &&
                    target.isAlive && target.isAlive() &&
                    !(target.hasFled && target.hasFled()) &&
                    (!target.isActiveCombatant ||
                    target.isActiveCombatant());
            });
        if (!pool.length) return;
        var target = pool[Math.floor(Math.random() *
            pool.length)];
        var result = this._pixieBarrageDamage(
            attacker, action, target, hit.element);
        var attackerSpr = this._spriteFor ?
            this._spriteFor(attacker) : null;
        var targetSpr = this._spriteFor ?
            this._spriteFor(target) : null;
        if (window.ParticlePresets &&
                ParticlePresets.spawn && attackerSpr &&
                targetSpr) {
            var bounds = window.DoctrineCore &&
                DoctrineCore.anchor &&
                DoctrineCore.anchor.battlerBounds ?
                DoctrineCore.anchor.battlerBounds(targetSpr) :
                null;
            // Launch from the minor orb of this element
            // (charge-dot triangle relative to Pixie center),
            // exactly where the orb disappears.
            var orbOffset = hit.element === 'water' ?
                {x:0, y:-38} : hit.element === 'earth' ?
                {x:-36, y:0} : {x:36, y:0};
            ParticlePresets.spawn('pixie_prismatic_missile',
                (attackerSpr._targetX != null ?
                    attackerSpr._targetX : attackerSpr.x) +
                    orbOffset.x,
                (attackerSpr._targetY != null ?
                    attackerSpr._targetY : attackerSpr.y) - 34 +
                    orbOffset.y, {
                    space: 'screen',
                    element: hit.element,
                    targetX: bounds ? bounds.centerX :
                        targetSpr.x,
                    targetY: bounds ? bounds.centerY :
                        targetSpr.y - 34,
                    travelFrames: 18
                });
        }
        var effectTargets =
            action._pixieBarrageEffectTargets || [];
        action._pixieBarrageEffectTargets = effectTargets;
        var firstForTarget =
            effectTargets.indexOf(target) < 0;
        if (firstForTarget) effectTargets.push(target);
        this._hitQueue.push({
            kind: firstForTarget ? 'pixieBarrageImpact' :
                undefined,
            triggerFrame: hit.triggerFrame + 18,
            target: target,
            attacker: attacker,
            action: action,
            dbObj: hit.dbObj,
            damage: result.damage,
            style: result.style,
            element: hit.element,
            hitIndex: hit.hitIndex,
            totalHits: 3
        });
        this._hitQueue.sort(function(a, b) {
            var aLaunch = a.kind === 'pixieBarrageLaunch' ?
                1 : 0;
            var bLaunch = b.kind === 'pixieBarrageLaunch' ?
                1 : 0;
            return (a.triggerFrame - b.triggerFrame) ||
                (aLaunch - bLaunch) ||
                ((a.hitIndex || 0) - (b.hitIndex || 0));
        });
    };

    Scene_Battle.prototype._fireHit = function(hit) {
        if (!hit || !hit.target) return;
        if (hit.kind === 'pixieBarrageLaunch') {
            this._firePixieBarrageLaunch(hit);
            return;
        }
        if (hit.kind === 'pixieBarrageImpact') {
            if (hit.target.isAlive && hit.target.isAlive() &&
                    !(hit.target.hasFled &&
                    hit.target.hasFled())) {
                this._applyActionEffects(hit.attacker,
                    hit.action, hit.target, hit.dbObj);
            }
            hit.kind = undefined;
        }
        if (hit.kind === 'effects') {
            // Deferred database effects/statuses/counterstance:
            // fire even if the target died before the first hit
            // trigger (effects may remove states / revive via
            // database codes; status and counterstance helpers
            // keep their own alive guards), but never on a fled
            // target.
            if (hit.target.hasFled && hit.target.hasFled()) return;
            var fxAttacker = hit.attacker ||
                (this._activeStep && this._activeStep.battler) ||
                this._currentBattler;
            this._applyActionEffects(fxAttacker, hit.action,
                hit.target, hit.dbObj);
            return;
        }
        if (hit.target.hasFled && hit.target.hasFled()) return;
        if (hit.kind === 'revive') {
            // Dead target is the point: no isAlive guard here.
            this._applyReviveAmount(hit.target, hit.animId,
                hit.healAmount,
                hit.queuedTail != null ? hit.queuedTail :
                    hit.hitIndex > 0,
                !!hit.suppressHealFx);
            return;
        }
        if (!hit.target.isAlive()) {
            return;
        }
        if (hit.kind === 'heal') {
            if (hit.isMpHeal) {
                var mpBeforeHitHeal = hit.target.mp || 0;
                hit.target.gainMp(hit.healAmount);
                var mpHitHealDelta =
                    (hit.target.mp || 0) - mpBeforeHitHeal;
                if (mpHitHealDelta > 0 && window.BattleDamage && typeof BattleDamage.spawnMpPopup === 'function') {
                    BattleDamage.spawnMpPopup(hit.target,
                        mpHitHealDelta, 0, hit.hitIndex,
                        hit.totalHits);
                }
            } else {
                hit.target.gainHp(hit.healAmount);
                spawnHealSecondary(this, hit.target, hit.hitIndex,
                    hit.totalHits, hit.action, hit.attacker);
                if (hit.healAmount > 0 && window.BattleDamage && BattleDamage.spawnPopup) {
                    BattleDamage.spawnPopup(hit.target, hit.healAmount, 'hit', true, 0, hit.hitIndex, hit.totalHits);
                }
            }
            return;
        }
        if (!hit.damage || Number(hit.damage) <= 0) return;
        var attacker = (this._activeStep && this._activeStep.battler) || (hit.action && hit.action.attacker) || this._currentBattler;
        this.applyDamage(attacker, hit.target, hit.damage, hit.style, hit.hitIndex, hit.totalHits, hit.action || this._pendingAction, hit.element);
    };

    Scene_Battle.prototype._maybeQueueCounterAttack = function(attacker, target, damage, action) {
        var act = action || this._pendingAction;
        var dmgSource = (act && act.source) ? act.source : 'action';
        if (dmgSource === 'status' || dmgSource === 'counter') return;
        if (!attacker || !target || attacker === target) return;
        // Pixie is untargetable: no counter ever resolves onto it.
        if (attacker._isPixie || target._isPixie) return;
        if (areSameSideBattlers(attacker, target)) return;
        if (!damage || Number(damage) <= 0) return;

        if (!target.isAlive || !target.isAlive() || target.hp <= 0) return;
        if (target.hasFled && target.hasFled()) return;

        var stance = getCounterStanceForBattler(target);
        if (!stance) return;

        var scope = getActionScope(act, attacker);
        var isAoE = isAllTargetScope(scope) || (Array.isArray(act && act.targets) && act.targets.length > 1);
        if (stance.mode === 'partial' && isAoE) return;

        if (!this._counteredBattlerIds) this._counteredBattlerIds = {};
        var uid = this._battlerUid(target);
        if (this._counteredBattlerIds[uid]) return;
        this._counteredBattlerIds[uid] = true;

        this._enqueueStep({
            kind: 'counter_attack',
            counterer: target,
            originalAttacker: attacker,
            stance: stance
        }, true);
    };


    Scene_Battle.prototype._resetScreenShake = function() {
        this._screenShakeTimer = 0;
        this._screenShakeDuration = 0;
        this._screenShakeIntensity = 0;
        this._screenShakeLastAction = null;
        this._screenShakeLastHitIndex = -1;
        this._screenShakeLastFrame = -1;
        if (this._battleField) {
            this._battleField.x = 0;
            this._battleField.y = 0;
        }
    };

    Scene_Battle.prototype._triggerScreenShake = function(
            intensity, duration, action, hitIndex) {
        intensity = Math.max(0, Number(intensity) || 0);
        duration = Math.max(0, Math.round(Number(duration) || 0));
        if (intensity <= 0 || duration <= 0) return;
        var frame = (typeof Graphics !== 'undefined' &&
            Graphics.frameCount != null) ? Graphics.frameCount : -1;
        var sameHit = action && this._screenShakeLastAction === action &&
            this._screenShakeLastHitIndex === hitIndex &&
            this._screenShakeLastFrame === frame;
        if (sameHit) {
            // All-target damage calls applyDamage once per target
            // in the same hit. Coalesce to the strongest request
            // (crit upgrades all-target to the crit-all cap);
            // never add intensities or restart per target.
            if (intensity > this._screenShakeIntensity) {
                this._screenShakeIntensity = intensity;
            }
            if (duration > this._screenShakeDuration) {
                this._screenShakeDuration = duration;
                this._screenShakeTimer = Math.max(
                    this._screenShakeTimer, duration);
            }
            return;
        }
        this._screenShakeIntensity = intensity;
        this._screenShakeDuration = duration;
        this._screenShakeTimer = duration;
        this._screenShakeLastAction = action || null;
        this._screenShakeLastHitIndex = hitIndex;
        this._screenShakeLastFrame = frame;
    };

    Scene_Battle.prototype._updateScreenShake = function() {
        if (!this._battleField) return;
        if ((this._screenShakeTimer || 0) <= 0) {
            this._battleField.x = 0;
            this._battleField.y = 0;
            return;
        }
        this._screenShakeTimer--;
        var duration = Math.max(1, this._screenShakeDuration || 1);
        var progress = Math.max(0, this._screenShakeTimer / duration);
        var amp = (this._screenShakeIntensity || 0) * progress;
        // Integer-snapped battle-layer offset (S13); HUD is not
        // parented to _battleField and remains stable.
        this._battleField.x = Math.round(
            Math.sin(this._screenShakeTimer * 2.7) * amp);
        this._battleField.y = Math.round(
            Math.cos(this._screenShakeTimer * 3.4) * amp * 0.45);
        if (this._screenShakeTimer <= 0) {
            this._battleField.x = 0;
            this._battleField.y = 0;
            this._screenShakeIntensity = 0;
            this._screenShakeDuration = 0;
        }
    };

    Scene_Battle.prototype._applyScreenShakeForDamage = function(
            attacker, target, damage, style, hitIndex, totalHits,
            action) {
        if (!target || damage == null || Number(damage) <= 0) return;
        var act = action || this._pendingAction;
        var scope = getActionScope(act, attacker);
        var isCrit = style === 'crit';
        var isAllTarget = isAllTargetScope(scope);
        if (!isCrit && !isAllTarget) return;

        var intensity;
        var duration;
        if (isCrit && isAllTarget) {
            intensity = SCREEN_SHAKE_CRIT_ALL_INTENSITY;
            duration = SCREEN_SHAKE_CRIT_ALL_DURATION;
        } else if (isCrit) {
            intensity = SCREEN_SHAKE_CRIT_INTENSITY;
            duration = SCREEN_SHAKE_CRIT_DURATION;
        } else {
            intensity = SCREEN_SHAKE_ALL_INTENSITY;
            duration = SCREEN_SHAKE_ALL_DURATION;
        }

        var hits = Math.max(1, Number(totalHits) || 1);
        var hitIdx = Math.max(0, Number(hitIndex) || 0);
        if (hits > 1) {
            var critBookend = isCrit &&
                (hitIdx === 0 || hitIdx >= hits - 1);
            if (!critBookend) {
                var decay = Math.pow(MULTIHIT_SHAKE_DECAY,
                    Math.min(hitIdx, 6));
                intensity *= SCREEN_SHAKE_MULTIHIT_INTENSITY_FRACTION *
                    decay;
                duration *= SCREEN_SHAKE_MULTIHIT_DURATION_FRACTION;
            }
        }
        this._triggerScreenShake(intensity, duration, act, hitIdx);
    };

    Scene_Battle.prototype._applyDamageVisuals = function(target, hitIndex) {
        var sprite = this._spriteFor(target);
        if (!sprite) return;
        sprite.flashDamage();
        var hitIdx = hitIndex || 0;
        var scaleFactor = Math.pow(MULTIHIT_SHAKE_DECAY, Math.min(hitIdx, 6));
        sprite.shakeDamage(
            Math.max(2, DAMAGE_SHAKE_INTENSITY * scaleFactor),
            Math.max(6, Math.round(DAMAGE_SHAKE_DURATION * Math.max(0.7, scaleFactor)))
        );
    };

    Scene_Battle.prototype._applyHitStopForDamage = function(attacker, target, damage, style, hitIndex, totalHits) {
        if (!target || damage == null || Number(damage) <= 0) return;
        var overrideFrames = getActionHitStopOverride(this._pendingAction, attacker);
        if (overrideFrames === 0) return;

        var framesToTrigger = 0;
        var isHeavy = Number(damage) >= Math.max(20, Math.floor((target.mhp || 1) * 0.2));
        var isFinalMultiHit = (Number(totalHits) || 1) > 1 &&
            (Number(hitIndex) || 0) >= (Number(totalHits) - 1);

        if (typeof overrideFrames === 'number') {
            if (style === 'crit' || isHeavy || isFinalMultiHit || (Number(totalHits) || 1) === 1) {
                framesToTrigger = overrideFrames;
            }
        } else {
            if (style === 'crit') {
                framesToTrigger = Math.max(framesToTrigger, HITSTOP_CRIT_FRAMES);
            }
            if (isHeavy) {
                framesToTrigger = Math.max(framesToTrigger, HITSTOP_HEAVY_FRAMES);
            }
            if (isFinalMultiHit) {
                framesToTrigger = Math.max(framesToTrigger, HITSTOP_FINISHER_FRAMES);
            }
        }

        if (framesToTrigger > 0) {
            this.triggerHitStop(framesToTrigger);
        }
    };

    Scene_Battle.prototype.applyDamage = function(attacker, target, damage, style, hitIndex, totalHits, action, hitElement) {
        if (!damage || Number(damage) <= 0) return;
        var act = action || this._pendingAction;
        var dmgSource = (act && act.source) ? act.source : 'action';
        var dmgTypeObj = act ? getActionDatabaseObject(act, attacker) : null;
        var dmgType = (dmgTypeObj && dmgTypeObj.damage) ? dmgTypeObj.damage.type : 1;
        // Any direct damage instance wakes the target:
        // targeted skills/items, counters and AoE all funnel
        // through applyDamage. Indirect status damage (poison
        // turn-start) bypasses this path and never wakes.
        if ((dmgType === 1 || dmgType === 2 || dmgType === 5 ||
                dmgType === 6) && target && target.hasSvStatus &&
                target.hasSvStatus('sleep') &&
                target._sleepGraceAction !== act) {
            target.removeSvStatus('sleep');
        }
        if (dmgType === 2 || dmgType === 6) {
            // M2: MP damage (type 2) / MP drain (type 6). Drains MP, not
            // HP; type 6 transfers the drained amount to the attacker.
            var mpBefore = target.mp || 0;
            target.gainMp(-damage);
            var drained = Math.max(0, mpBefore - (target.mp || 0));
            if (dmgType === 6 && attacker && attacker.gainMp && drained > 0) {
                var attackerMpBefore = attacker.mp || 0;
                attacker.gainMp(drained);
                var attackerMpDelta =
                    (attacker.mp || 0) - attackerMpBefore;
                if (attackerMpDelta > 0 && window.BattleDamage &&
                        typeof BattleDamage.spawnMpPopup ===
                            'function') {
                    BattleDamage.spawnMpPopup(attacker,
                        attackerMpDelta, 0, hitIndex, totalHits);
                }
            }
            this._applyDamageVisuals(target, hitIndex);
            spawnImpactSecondary(this, attacker, target, style,
                hitIndex, totalHits, act, hitElement);
            this._applyScreenShakeForDamage(attacker, target, damage,
                style, hitIndex, totalHits, act);
            this._applyHitStopForDamage(attacker, target, damage, style, hitIndex, totalHits);
            return;
        }
        var hpBefore = target.hp || 0;
        target.gainHp(-damage);
        // HP drain heals a percent of HP actually removed,
        // minimum 1: overkill beyond remaining HP never counts.
        // Innate drain skills (type 5) contribute 33%; relic
        // <RelicHpDrain: N%> adds N on every HP-damage hit the
        // wearer deals (action/counter, incl. multihits; never
        // self-damage or status ticks). Total capped at 100%.
        // The healed number shows the attacker's actual capped
        // gain, green, on drain_health mote arrival. Damage
        // number unchanged.
        var relicDrainPct = 0;
        if (attacker && attacker !== target &&
                attacker.isActor && attacker.isActor() &&
                (dmgSource === 'action' || dmgSource === 'counter') &&
                window.RelicGridCore &&
                RelicGridCore.getHpDrainPercent) {
            relicDrainPct = RelicGridCore.getHpDrainPercent(attacker) || 0;
        }
        var drainPct = Math.min(100,
            (dmgType === 5 ? 33 : 0) + relicDrainPct);
        if (drainPct > 0 && attacker && attacker.gainHp) {
            var removed = Math.max(0, hpBefore - (target.hp || 0));
            var attackerHpBefore = attacker.hp || 0;
            if (removed > 0) {
                attacker.gainHp(Math.max(1,
                    Math.floor(removed * drainPct / 100)));
            }
            var drainedGain = Math.max(0,
                (attacker.hp || 0) - attackerHpBefore);
            if (removed > 0 && drainedGain > 0) {
                // Motes represent healing still to be done. Drain
                // HP is credited when its mote spawns, so an
                // in-flight mote that tops the attacker off makes
                // later multihit tails gain 0; those tails spawn
                // neither another mote nor a green number.
                var drainDelay = spawnDrainHealthSecondary(this,
                    attacker, target, hitIndex, totalHits, act);
                if (this.spawnDamagePopup) {
                    this.spawnDamagePopup(attacker, drainedGain,
                        'heal', true, drainDelay, hitIndex,
                        totalHits, null);
                }
            }
        }

        var isAllyAttack = !!(attacker && attacker.isActor && attacker.isActor());
        if (isAllyAttack && window.BattleDamage && BattleDamage.addComboDamage) {
            BattleDamage.addComboDamage(target, damage);
        }

        this._applyDamageVisuals(target, hitIndex);
        spawnImpactSecondary(this, attacker, target, style,
            hitIndex, totalHits, act, hitElement);

        if ((attacker && attacker.isActor && attacker.isActor()) ||
            (target && target.isActor && target.isActor())) {
            // TP charge: 1 TP per point of HP damage. BattleStagger
            // adds the same amount again for a weakness hit, making
            // weakness damage charge 2 TP per point.
            $gameParty.gainGroupTp(Math.max(0, Math.floor(damage)));
        }

        if (target.hp <= 0 && !target.isStateAffected(target.deathStateId())) {
            target.addNewState(target.deathStateId());
            target.refresh();
            target._hp = 0;
            if (window.BattleDamage && BattleDamage.onBattlerKO) {
                BattleDamage.onBattlerKO(target);
            }
        }

        this._applyScreenShakeForDamage(attacker, target, damage,
            style, hitIndex, totalHits, act);
        this._applyHitStopForDamage(attacker, target, damage, style, hitIndex, totalHits);

        if (dmgSource === 'action' || dmgSource === 'counter') {
            this._maybeQueueCounterAttack(attacker, target, damage, act);
        }
    };

    Scene_Battle.prototype.finishTurn = function() {
        var didEscape = !!this._fleeSucceeded;
        this._fleeSucceeded = false;
        this._turnQueue = [];
        this._activeStep = null;
        this._counteredBattlerIds = {};

        BattleManager._announcement.timer = 0;
        BattleManager._announcement.name = '';
        BattleManager._announcement.action = '';
        if (this._currentBattler) BattleManager.ctb.consume(this._currentBattler);
        this._currentBattler = null;

        if (didEscape) {
            this._resetActionState();
            this.endBattle('escape');
            observeBattleState(this, 'finish_turn', 'escape');
            return;
        }

        var hasEnemies = $gameTroop.members().length > 0;
        var hasAllies  = $gameParty.battleMembers().length > 0;
        var anyActiveEnemies = this._hasActiveEnemies();
        var anyActiveAllies  = this._hasActiveAllies();

        if (hasEnemies && (!anyActiveEnemies || $gameTroop.isAllDead())) {
            this.endBattle('victory');
        } else if (hasAllies && (!anyActiveAllies || $gameParty.isAllDead())) {
            this.endBattle('defeat');
        } else {
            this._phase = 'charge';
            this._chargeDelayTimer = 0;
        }
        this._resetActionState();
        observeBattleState(this, 'finish_turn', null);
    };

    Scene_Battle.prototype.endBattle = function(result) {
        if (this._phase === 'end') return;
        invalidateBattlePresentationCache();
        this._endResult = result;
        this._phase = 'end';
        this._outroTimer = 20;

        if (this._commandWindow) this._commandWindow.close();
        if (this._subMenuWindow) this._subMenuWindow.close();
        if (this._targetCursorSprite) this._targetCursorSprite.visible = false;

        if (result === 'victory' || result === 'escape') {
            AudioManager.fadeOutBgm(1);
        }
        observeBattleState(this, 'end_battle', result);
        invalidateBattlePresentationCache();
    };

    Scene_Battle.prototype.updateEndPhase = function() {
        if (this._outroTimer == null) this._outroTimer = 20;
        this._outroTimer--;
        if (this._outroTimer <= 0) {
            this._outroTimer = null;
            this.finishBattle();
        }
    };

    Scene_Battle.prototype.finishBattle = function() {
        this._battleStateFinished = true;
        observeBattleState(this, 'finish_battle', this._endResult);
        var result = this._endResult;
        if (!result) {
            if (!this._hasActiveEnemies() || ($gameTroop && typeof $gameTroop.isAllDead === 'function' && $gameTroop.isAllDead())) {
                result = 'victory';
            } else if (!this._hasActiveAllies() || ($gameParty && typeof $gameParty.isAllDead === 'function' && $gameParty.isAllDead())) {
                result = 'defeat';
            } else {
                result = 'victory';
            }
        }

        var cb = BattleManager._eventCallback;
        BattleManager._eventCallback = null;

        try {
            if (result === 'victory') {
                if (!this._rewardsGranted) {
                    this._rewardsGranted = true;
                    var exp = $gameTroop.expTotal ? $gameTroop.expTotal() : 0;
                    var gold = $gameTroop.goldTotal ? $gameTroop.goldTotal() : 0;
                    if (gold > 0) $gameParty.gainGold(gold);
                    var drops = $gameTroop.makeDropItems ? $gameTroop.makeDropItems() : [];
                    if (window.GroundLoot && GroundLoot.queueBattleDrops) {
                        GroundLoot.queueBattleDrops(drops);
                    } else {
                        for (var di = 0; di < drops.length; di++) $gameParty.gainItem(drops[di], 1);
                    }
                    var members = $gameParty.battleMembers();
                    for (var mi = 0; mi < members.length; mi++) {
                        if (members[mi].isAlive && members[mi].isAlive() && exp > 0) members[mi].gainExp(exp);
                    }
                }
                if ($gameParty && $gameParty.performVictory) $gameParty.performVictory();
                if (typeof cb === 'function') cb(0);
                if ($dataSystem && $dataSystem.victoryMe) AudioManager.playMe($dataSystem.victoryMe);
                restoreMapAudioAfterBattle();
                if ($gamePlayer && $gamePlayer.makeEncounterCount) $gamePlayer.makeEncounterCount();
            } else if (result === 'defeat') {
                if (typeof cb === 'function') cb(2);
                if (BattleManager.canLose && BattleManager.canLose()) {
                    restoreMapAudioAfterBattle();
                    if ($gamePlayer && $gamePlayer.makeEncounterCount) $gamePlayer.makeEncounterCount();
                } else {
                    AudioManager.stopBgm();
                    AudioManager.stopBgs();
                    SceneManager.goto(Scene_Gameover);
                    return;
                }
            } else if (result === 'escape') {
                if ($gameParty && $gameParty.performEscape) $gameParty.performEscape();
                if (typeof cb === 'function') cb(1);
                restoreMapAudioAfterBattle();
                if ($gamePlayer && $gamePlayer.makeEncounterCount) $gamePlayer.makeEncounterCount();
            }
        } catch (err) {
            console.error('[BattleEngine] Error in finishBattle:', err);
        }

        if (SceneManager._stack && SceneManager._stack.length > 0) {
            SceneManager.pop();
        } else {
            SceneManager.goto(Scene_Map);
        }
    };

    Scene_Battle.prototype.terminate = function() {
        Scene_Base.prototype.terminate.call(this);
        this._cleanupAllAnimFx();
        // m4: announcement/combo are module state; do not carry a
        // stale banner or combo chain into the next battle/scene.
        if (BattleManager._announcement) {
            BattleManager._announcement.timer = 0;
            BattleManager._announcement.name = '';
            BattleManager._announcement.action = '';
        }
        if (window.BattleDamage && typeof BattleDamage.resetCombo === 'function') {
            BattleDamage.resetCombo();
        }
        this._resetActionState();
        this._turnQueue = [];
        this._activeStep = null;
        this._counteredBattlerIds = {};
        if ($gameParty && $gameParty.onBattleEnd) $gameParty.onBattleEnd();
        if ($gameTroop && $gameTroop.onBattleEnd) $gameTroop.onBattleEnd();
        if ($gameSystem && $gameSystem.onBattleEnd) $gameSystem.onBattleEnd();
        this._battleStateFinished = true;
        observeBattleState(this, 'terminate', this._endResult);
    };

    Scene_Battle.prototype._resetActionState = function() {
        this._actionStarted = false;
        this._hitQueue = [];
        this._multiHitElapsedFrames = 0;
        this._resolveTimer = null;
        this._multiHitMaxFrames = MAX_ACTION_WAIT_FRAMES;
        this._magicalCastState = null;
        this._itemUseState = null;
        this._fleeSucceeded = false;
    };

    // m4: battle-transient fields on saved objects. _svCache is a
    // derived note cache (stale after DB edits / unversioned in old
    // saves): drop it, it rebuilds on demand. _charge/_groupTp/
    // _svStatusTurns are clamped to finite in-range values so a
    // malformed or pre-plugin save cannot poison CTB/TP/status.
    function sanitizeBattleSaveFields() {
        var actors = (typeof $gameActors !== 'undefined' && $gameActors &&
            Array.isArray($gameActors._data)) ? $gameActors._data : [];
        for (var i = 0; i < actors.length; i++) {
            var a = actors[i];
            if (!a) continue;
            delete a._svCache;
            delete a._svCacheObj;
            delete a._svCacheNote;
            var ch = Number(a._charge);
            a._charge = isFinite(ch) ? Math.max(0, Math.min(1, ch)) : 0;
            if (a._svStatusTurns && typeof a._svStatusTurns === 'object') {
                for (var k in a._svStatusTurns) {
                    if (!Object.prototype.hasOwnProperty.call(a._svStatusTurns, k)) continue;
                    var turns = Number(a._svStatusTurns[k]);
                    if (!isFinite(turns) || turns <= 0) {
                        delete a._svStatusTurns[k];
                    } else {
                        a._svStatusTurns[k] = Math.floor(turns);
                    }
                }
            } else if (a._svStatusTurns != null) {
                a._svStatusTurns = {};
            }
        }
        if (typeof $gameParty !== 'undefined' && $gameParty) {
            var tp = Number($gameParty._groupTp);
            $gameParty._groupTp = isFinite(tp) ?
                Math.max(0, Math.min(999, Math.floor(tp))) : 0;
        }
        markQueueRankDirty();
    }
    if (typeof DataManager !== 'undefined' && DataManager.makeSaveContents &&
            DataManager.extractSaveContents) {
        var _BE_makeSaveContents = DataManager.makeSaveContents;
        DataManager.makeSaveContents = function() {
            sanitizeBattleSaveFields();
            return _BE_makeSaveContents.call(this);
        };
        var _BE_extractSaveContents = DataManager.extractSaveContents;
        DataManager.extractSaveContents = function(contents) {
            _BE_extractSaveContents.call(this, contents);
            sanitizeBattleSaveFields();
        };
    }

    // ================================================================
    // Battle presentation selector (phases 1-4)
    // BattleEngine owns battle-state interpretation. BattleUI and
    // other presentation plugins consume these facts instead of
    // reconstructing participant, dimming, turn-ownership,
    // target-selection, boss, gauge, status, command, preview,
    // announcement, combo, and escape rules from Scene_Battle or
    // battler internals. Input producers likewise
    // send intents through the dispatcher below; BattleEngine
    // validates the current state before routing an intent to the
    // existing command/submenu/target execution hooks.
    //
    // Dirty-field cache: profiling showed consumers
    // reconstructing the full presentation roughly twenty times
    // per battle update, re-reading actor parameters (and
    // therefore relic totals) hundreds of times. Every field
    // group (member lists, per-battler facts, fact lists, boss,
    // party TP, announcement, target selection, participant
    // dimming, submenu preview, dimming, presentation) is a
    // slot validated by a cheap scalar/identity signature on
    // every assembly: unchanged fields keep their frozen object
    // identity across frames and invalidation epochs, changed
    // fields rebuild alone. Signatures capture every input the
    // builders read (see each signature function); the one
    // documented residual is in-place mutation of a database
    // object's traits/params/effects arrays, shared with the
    // parameter-signature caches. flushFieldCache() is the hard
    // recovery path if that ever bites.
    // Segment semantics are preserved on top: within one
    // scene+frame+epoch segment, select() returns the identical
    // presentation and battler() the identical facts, so a
    // segment is one consistent snapshot even if state mutates
    // mid-segment. Scene_Battle.update invalidates before child
    // updates and again after the phase mutation; invalidation
    // now marks every field dirty-for-revalidation instead of
    // dropping it, so the next assembly reuses whatever the
    // phase mutation did not touch. Post-phase dimming, target
    // input, and render-time cursor reads use
    // selectBattleDimming: live turn/target/participant facts
    // only, signature-validated per call, with no battler fact
    // lists, parameter reads, boss/TP/announcement/combo facts,
    // or damage previews. Input dispatch still invalidates
    // before validation and after its hook runs, so an actual
    // intent validates against fresh facts; endBattle
    // invalidates around the phase change. Code that mutates
    // battle state outside those boundaries and immediately
    // reads presentation facts must call
    // BattlePresentationSelector.invalidateCache() first.
    // ================================================================
    var _selectorCacheEpoch = 0;
    // Event-dirty queue-rank cache: the ranked battler order
    // survives presentation-cache invalidation (which happens
    // once or twice per frame). Mutation events (CTB setup /
    // consume / ready selection / roster growth, revive charge
    // reset, save sanitize) set the dirty flag. Between events
    // a cheap O(n) signature validation proves the cached order
    // is still exact: same eligible set (alive, not fled) and
    // adjacent charges still descending (pool order breaks
    // ties, matching the stable sort). Charge crossing another
    // battler, death, revive, or flee therefore rebuilds on
    // the next read even without an explicit event, while the
    // common case skips the slice/filter/sort allocation.
    // Queue rank itself (top 3, charge >= 0.5) is still
    // computed live from the cached order, so crossing the
    // 0.5 display threshold needs no rebuild.
    var _queueRankCache = {
        ranked: null,
        rankedPoolIndex: null,
        pool: null,
        eligible: null,
        dirty: true,
        validations: 0,
        hits: 0,
        rebuilds: 0
    };

    function markQueueRankDirty() {
        _queueRankCache.dirty = true;
    }

    function queueRankCacheStats() {
        return Object.freeze({
            dirty: _queueRankCache.dirty,
            size: _queueRankCache.ranked ?
                _queueRankCache.ranked.length : 0,
            validations: _queueRankCache.validations,
            hits: _queueRankCache.hits,
            rebuilds: _queueRankCache.rebuilds
        });
    }

    // Segment snapshot memo: one consistent presentation per
    // scene+frame+epoch. Field slots below survive segment
    // changes; the segment only pins identity within itself.
    var _selectorCache = {
        scene: null,
        frame: null,
        epoch: -1,
        presentation: null,
        rankedBattlers: null,
        battlerIdentities: [],
        battlerFacts: []
    };

    // Dirty-field slots. Each slot stores the frozen value plus
    // the signature of every input its builder read. Assembly
    // revalidates the signature against live state; equality
    // reuses the value by identity, inequality rebuilds that
    // field alone. Dirty bits name fields awaiting validation
    // after an invalidation boundary; validation clears the
    // bit whether the outcome is reuse or rebuild.
    var FIELD_MEMBERS = 1;
    var FIELD_BATTLER_FACTS = 2;
    var FIELD_FACT_LISTS = 4;
    var FIELD_BOSS = 8;
    var FIELD_PARTY_TP = 16;
    var FIELD_ANNOUNCEMENT = 32;
    var FIELD_TARGET = 64;
    var FIELD_PARTICIPANT = 128;
    var FIELD_SUBMENU = 256;
    var FIELD_DIMMING = 512;
    var FIELD_PRESENTATION = 1024;
    var FIELD_ALL = 2047;

    function makeFieldSlot(bit) {
        return { bit: bit, signature: null, value: null,
            rebuilds: 0, reuses: 0 };
    }
    var _fieldCache = {
        dirtyMask: FIELD_ALL,
        invalidations: 0,
        flushes: 0,
        partyMembers: makeFieldSlot(FIELD_MEMBERS),
        battleMembers: makeFieldSlot(FIELD_MEMBERS),
        troopMembers: makeFieldSlot(FIELD_MEMBERS),
        partyFacts: makeFieldSlot(FIELD_FACT_LISTS),
        battlePartyFacts: makeFieldSlot(FIELD_FACT_LISTS),
        troopFacts: makeFieldSlot(FIELD_FACT_LISTS),
        boss: makeFieldSlot(FIELD_BOSS),
        partyTp: makeFieldSlot(FIELD_PARTY_TP),
        announcement: makeFieldSlot(FIELD_ANNOUNCEMENT),
        targetLight: makeFieldSlot(FIELD_TARGET),
        targetFull: makeFieldSlot(FIELD_TARGET),
        participant: makeFieldSlot(FIELD_PARTICIPANT),
        submenu: makeFieldSlot(FIELD_SUBMENU),
        dimming: makeFieldSlot(FIELD_DIMMING),
        presentation: makeFieldSlot(FIELD_PRESENTATION),
        battlerEntries: [],
        battlerRebuilds: 0,
        battlerReuses: 0
    };
    var BATTLER_FACT_CACHE_MAX = 32;
    var _fieldSigA = [];
    var _fieldSigB = [];

    function fieldSlotReuse(slot, signature) {
        _fieldCache.dirtyMask &= ~slot.bit;
        if (slot.value !== null &&
                signatureEquals(signature, slot.signature)) {
            slot.reuses++;
            return true;
        }
        return false;
    }
    function fieldSlotStore(slot, signature, value) {
        _fieldCache.dirtyMask &= ~slot.bit;
        slot.signature = signature.slice();
        slot.value = value;
        slot.rebuilds++;
        return value;
    }
    // Scalar/identity assembly fields (dimming, presentation)
    // compare field-by-field against the previous frozen
    // object instead of a signature array.
    function fieldObjectReuse(slot, candidate) {
        _fieldCache.dirtyMask &= ~slot.bit;
        var previous = slot.value;
        if (!previous) return null;
        for (var key in candidate) {
            if (Object.prototype.hasOwnProperty.call(
                    candidate, key) &&
                    previous[key] !== candidate[key]) {
                return null;
            }
        }
        slot.reuses++;
        return previous;
    }
    function fieldObjectStore(slot, candidate) {
        _fieldCache.dirtyMask &= ~slot.bit;
        slot.signature = null;
        slot.value = Object.freeze(candidate);
        slot.rebuilds++;
        return slot.value;
    }

    function invalidateBattlePresentationCache() {
        _selectorCacheEpoch++;
        _selectorCache.scene = null;
        _selectorCache.frame = null;
        _selectorCache.epoch = -1;
        _selectorCache.presentation = null;
        _selectorCache.rankedBattlers = null;
        _selectorCache.battlerIdentities.length = 0;
        _selectorCache.battlerFacts.length = 0;
        // Fields survive for signature revalidation; only the
        // segment snapshot is dropped.
        _fieldCache.dirtyMask = FIELD_ALL;
        _fieldCache.invalidations++;
    }

    // Hard flush: drops every field value/signature. Recovery
    // path for the documented in-place database-mutation
    // residual; normal invalidation never needs it.
    function flushBattlePresentationFieldCache() {
        invalidateBattlePresentationCache();
        var slots = [
            _fieldCache.partyMembers, _fieldCache.battleMembers,
            _fieldCache.troopMembers, _fieldCache.partyFacts,
            _fieldCache.battlePartyFacts, _fieldCache.troopFacts,
            _fieldCache.boss, _fieldCache.partyTp,
            _fieldCache.announcement, _fieldCache.targetLight,
            _fieldCache.targetFull, _fieldCache.participant,
            _fieldCache.submenu, _fieldCache.dimming,
            _fieldCache.presentation
        ];
        for (var i = 0; i < slots.length; i++) {
            slots[i].signature = null;
            slots[i].value = null;
        }
        _fieldCache.battlerEntries.length = 0;
        _fieldCache.flushes++;
    }

    function fieldCacheStats() {
        function slotStats(slot) {
            return Object.freeze({
                rebuilds: slot.rebuilds, reuses: slot.reuses
            });
        }
        return Object.freeze({
            dirtyMask: _fieldCache.dirtyMask,
            invalidations: _fieldCache.invalidations,
            flushes: _fieldCache.flushes,
            partyMembers: slotStats(_fieldCache.partyMembers),
            battleMembers: slotStats(_fieldCache.battleMembers),
            troopMembers: slotStats(_fieldCache.troopMembers),
            partyFacts: slotStats(_fieldCache.partyFacts),
            battlePartyFacts:
                slotStats(_fieldCache.battlePartyFacts),
            troopFacts: slotStats(_fieldCache.troopFacts),
            boss: slotStats(_fieldCache.boss),
            partyTp: slotStats(_fieldCache.partyTp),
            announcement: slotStats(_fieldCache.announcement),
            targetLight: slotStats(_fieldCache.targetLight),
            targetFull: slotStats(_fieldCache.targetFull),
            participant: slotStats(_fieldCache.participant),
            submenu: slotStats(_fieldCache.submenu),
            dimming: slotStats(_fieldCache.dimming),
            presentation: slotStats(_fieldCache.presentation),
            battlerFacts: Object.freeze({
                rebuilds: _fieldCache.battlerRebuilds,
                reuses: _fieldCache.battlerReuses,
                entries: _fieldCache.battlerEntries.length,
                capacity: BATTLER_FACT_CACHE_MAX
            })
        });
    }

    function selectorFrameCount() {
        return (typeof Graphics !== 'undefined' && Graphics &&
            isFinite(Graphics.frameCount)) ?
            Graphics.frameCount : null;
    }

    function selectorCacheIsValid(scene, frame) {
        return !!(scene && frame !== null &&
            _selectorCache.scene === scene &&
            _selectorCache.frame === frame &&
            _selectorCache.epoch === _selectorCacheEpoch);
    }

    function selectorCacheBegin(scene, frame) {
        _selectorCache.scene = scene;
        _selectorCache.frame = frame;
        _selectorCache.epoch = _selectorCacheEpoch;
        _selectorCache.presentation = null;
        _selectorCache.rankedBattlers = null;
        _selectorCache.battlerIdentities.length = 0;
        _selectorCache.battlerFacts.length = 0;
    }

    function selectorCurrentBattleScene() {
        if (typeof SceneManager === 'undefined' || !SceneManager ||
                !SceneManager._scene ||
                typeof Scene_Battle !== 'function') {
            return null;
        }
        return SceneManager._scene instanceof Scene_Battle ?
            SceneManager._scene : null;
    }

    function selectorCachedPresentation(scene) {
        var frame = selectorFrameCount();
        return selectorCacheIsValid(scene, frame) ?
            _selectorCache.presentation : null;
    }

    function selectorIsEnemy(battler) {
        return !!(battler && battler.isEnemy && battler.isEnemy());
    }

    function selectorIsActor(battler) {
        return !!(battler && battler.isActor && battler.isActor());
    }

    function selectorNumber(value) {
        var number = Number(value);
        return isFinite(number) ? number : 0;
    }

    function selectorRatio(value, max) {
        max = selectorNumber(max);
        if (max <= 0) return 0;
        return Math.max(0, Math.min(1, selectorNumber(value) / max));
    }

    function selectorPartyMembers() {
        if (typeof $gameParty === 'undefined' || !$gameParty) return [];
        var source = $gameParty.formationMembersRef ?
            $gameParty.formationMembersRef() :
            $gameParty.formationMembers ?
                $gameParty.formationMembers() :
                battleMembersRef();
        var result = [];
        for (var i = 0; i < source.length; i++) {
            if (source[i]) result.push(source[i]);
        }
        return result;
    }

    function selectorBattleMembers() {
        return battleMembersRef().slice();
    }

    function selectorTroopMembers() {
        return troopMembersRef().slice();
    }

    // Member-list field slots: signature is the exact member
    // sequence (identity + order). The frozen array is reused
    // while roster/formation order is unchanged; the public
    // partyMembers()/troopMembers() helpers still return
    // caller-owned slices of it.
    function selectorMemberListCached(slot, source, filterNull) {
        var signature = _fieldSigA;
        signature.length = 0;
        for (var i = 0; i < source.length; i++) {
            if (filterNull && !source[i]) continue;
            signature.push(source[i]);
        }
        if (fieldSlotReuse(slot, signature)) return slot.value;
        return fieldSlotStore(slot, signature,
            Object.freeze(signature.slice()));
    }
    function selectorPartyMembersCached() {
        if (typeof $gameParty === 'undefined' || !$gameParty) {
            return selectorMemberListCached(
                _fieldCache.partyMembers, EMPTY_BATTLER_LIST,
                false);
        }
        var source = $gameParty.formationMembersRef ?
            $gameParty.formationMembersRef() :
            $gameParty.formationMembers ?
                $gameParty.formationMembers() :
                battleMembersRef();
        return selectorMemberListCached(
            _fieldCache.partyMembers, source, true);
    }
    function selectorBattleMembersCached() {
        return selectorMemberListCached(
            _fieldCache.battleMembers, battleMembersRef(), false);
    }
    function selectorTroopMembersCached() {
        return selectorMemberListCached(
            _fieldCache.troopMembers, troopMembersRef(), false);
    }

    // Static battler fact cache (audit item 18, C2/C5):
    // boss/portrait regex, basic-attack resolution and
    // can-attack trait/target checks were recomputed on every
    // fact build. Identity-keyed entries validate against
    // data-object+note identity, relic epochs, skill-object
    // identity and a scalar can-attack signature (states,
    // equipment, MP/TP, group TP, skill fields, roster
    // alive/dead/fled masks). Explicit invalidation:
    // invalidateStaticBattlerFacts([battler]).
    var STATIC_FACT_CACHE_MAX = 32;
    var _staticFactCache = [];
    var _staticFactStats = { hits: 0, misses: 0,
        canAttackHits: 0, canAttackMisses: 0 };
    var _canAttackScratch = [];

    function staticFactEntry(battler) {
        for (var i = 0; i < _staticFactCache.length; i++) {
            if (_staticFactCache[i].battler === battler) {
                var entry = _staticFactCache[i];
                if (i > 0) {
                    _staticFactCache.splice(i, 1);
                    _staticFactCache.unshift(entry);
                }
                return entry;
            }
        }
        var created = {
            battler: battler, dataObj: null, note: null,
            isActorFn: null, isEnemyFn: null,
            actorId: null, enemyId: null, isPixie: null,
            isActor: false, isEnemy: false, isBoss: false,
            portraitName: '', basicSkill: null,
            basicSkillId: 0, basicFacts: null,
            basicSignature: null, canAttack: false,
            canSignature: null, stateFacts: null,
            stateSignature: null, statusIcons: null,
            partyStatusIcons: null, svFacts: null,
            svSignature: null
        };
        _staticFactCache.unshift(created);
        if (_staticFactCache.length > STATIC_FACT_CACHE_MAX) {
            _staticFactCache.length = STATIC_FACT_CACHE_MAX;
        }
        return created;
    }
    function invalidateStaticBattlerFacts(battler) {
        if (!battler) {
            _staticFactCache.length = 0;
            return;
        }
        for (var i = 0; i < _staticFactCache.length; i++) {
            if (_staticFactCache[i].battler === battler) {
                _staticFactCache.splice(i, 1);
                return;
            }
        }
    }
    function staticFactCacheStats() {
        return Object.freeze({
            hits: _staticFactStats.hits,
            misses: _staticFactStats.misses,
            canAttackHits: _staticFactStats.canAttackHits,
            canAttackMisses: _staticFactStats.canAttackMisses,
            entries: _staticFactCache.length,
            capacity: STATIC_FACT_CACHE_MAX
        });
    }
    function relicEpochPair(battler, out) {
        if (window.RelicGridCore &&
                RelicGridCore.stateEpoch &&
                RelicGridCore.dataEpoch) {
            out.push(RelicGridCore.stateEpoch(battler));
            out.push(RelicGridCore.dataEpoch());
        } else {
            out.push(-1, -1);
        }
    }
    function staticBattlerFacts(battler) {
        if (!battler) return null;
        var entry = staticFactEntry(battler);
        var dataObj = getBattlerDataObj(battler);
        var note = dataObj ? dataObj.note : null;
        if (entry.dataObj === dataObj && entry.note === note &&
                entry.isActorFn === battler.isActor &&
                entry.isEnemyFn === battler.isEnemy &&
                entry.actorId === (battler._actorId || 0) &&
                entry.enemyId === (battler._enemyId || 0) &&
                entry.isPixie === !!battler._isPixie &&
                entry.basicSignature) {
            // Basic-attack source may change without a note
            // change (relic equip, skill database replacement).
            var scratch = _canAttackScratch;
            scratch.length = 0;
            relicEpochPair(battler, scratch);
            scratch.push(typeof $dataSkills !== 'undefined' ?
                $dataSkills : null);
            var currentBasic = entry.basicSkillId &&
                typeof $dataSkills !== 'undefined' ?
                $dataSkills[entry.basicSkillId] : null;
            scratch.push(currentBasic);
            scratch.push(currentBasic ?
                selectorNumber(currentBasic.iconIndex) : null);
            if (signatureEquals(scratch,
                    entry.basicSignature)) {
                _staticFactStats.hits++;
                return entry;
            }
        }
        _staticFactStats.misses++;
        entry.dataObj = dataObj;
        entry.note = note;
        entry.isActorFn = battler.isActor;
        entry.isEnemyFn = battler.isEnemy;
        entry.actorId = battler._actorId || 0;
        entry.enemyId = battler._enemyId || 0;
        entry.isPixie = !!battler._isPixie;
        entry.isActor = selectorIsActor(battler);
        entry.isEnemy = selectorIsEnemy(battler);
        var noteEntry = parsedNoteEntry(dataObj);
        if (entry.isEnemy && noteEntry) {
            if (!noteEntry.bossReady) {
                noteEntry.boss = /\$boss\b/i.test(
                    parsedNoteText(noteEntry));
                noteEntry.bossReady = true;
            }
            entry.isBoss = noteEntry.boss;
        } else {
            entry.isBoss = false;
        }
        if (entry.isActor && battler._actorId && noteEntry) {
            if (!noteEntry.portraitReady) {
                var match = parsedNoteText(noteEntry).match(
                    /\$portrait\s*:\s*([^\s\r\n<>,]+)/i);
                noteEntry.portraitName = match ?
                    match[1].replace(/\.png$/i, '') : '';
                noteEntry.portraitReady = true;
            }
            entry.portraitName = noteEntry.portraitName;
        } else {
            entry.portraitName = '';
        }
        entry.basicSkill = entry.isActor ?
            getBasicAttackSkill(battler) : null;
        entry.basicSkillId = entry.basicSkill ?
            entry.basicSkill.id : 0;
        entry.basicFacts = entry.basicSkill ?
            Object.freeze({
                id: selectorNumber(entry.basicSkill.id),
                iconIndex: selectorNumber(
                    entry.basicSkill.iconIndex)
            }) : null;
        var signature = [];
        relicEpochPair(battler, signature);
        signature.push(typeof $dataSkills !== 'undefined' ?
            $dataSkills : null);
        signature.push(entry.basicSkill || null);
        signature.push(entry.basicSkill ?
            selectorNumber(entry.basicSkill.iconIndex) : null);
        entry.basicSignature = signature;
        entry.canSignature = null;
        return entry;
    }
    // Append form: callers reset `out` when they need a
    // standalone signature (selectorCanAttack); the dirty-field
    // battler signature appends it after mhp/mmp inputs.
    function canAttackSignatureInto(battler, entry, out) {
        battlerParamSignatureAppend(battler, 6, out);
        return canAttackSignatureTailInto(battler, entry, out);
    }
    function canAttackSignatureTailInto(battler, entry, out) {
        out.push(battler.isAlive && battler.isAlive() ? 1 : 0);
        out.push(battler.isDead && battler.isDead() ? 1 : 0);
        out.push(battler.hasFled && battler.hasFled() ? 1 : 0);
        out.push(battler._hidden ? 1 : 0);
        out.push(battler._mp || 0, battler._tp || 0);
        out.push(typeof $gameParty !== 'undefined' &&
            $gameParty ? ($gameParty._groupTp || 0) : 0);
        out.push(typeof $gameParty !== 'undefined' &&
            $gameParty && $gameParty._inBattle ? 1 : 0);
        var skill = entry.isActor ? entry.basicSkill :
            (battler.attackSkillId &&
             typeof $dataSkills !== 'undefined' ?
                $dataSkills[battler.attackSkillId()] : null);
        out.push(skill || null);
        if (skill) {
            out.push(skill.id, skill.stypeId, skill.mpCost,
                skill.tpCost, skill.note, skill.scope,
                skill.requiredWtypeId1,
                skill.requiredWtypeId2, skill.occasion);
        }
        for (var l = 0; l < 2; l++) {
            var list = l === 0 ? battleMembersRef() :
                troopMembersRef();
            out.push(list);
            for (var i = 0; i < list.length; i++) {
                var member = list[i];
                out.push(member,
                    member && member.isAlive &&
                        member.isAlive() ? 1 : 0,
                    member && member.isDead &&
                        member.isDead() ? 1 : 0,
                    member && member.hasFled &&
                        member.hasFled() ? 1 : 0);
            }
        }
        return out;
    }
    function selectorCanAttack(battler, entry) {
        entry = entry || staticBattlerFacts(battler);
        if (!entry) return false;
        _canAttackScratch.length = 0;
        var scratch = canAttackSignatureInto(
            battler, entry, _canAttackScratch);
        if (signatureEquals(scratch, entry.canSignature)) {
            _staticFactStats.canAttackHits++;
            return entry.canAttack;
        }
        _staticFactStats.canAttackMisses++;
        entry.canAttack = entry.isActor ?
            isBasicAttackEnabled(battler, entry.basicSkill) :
            !!(battler.canAttack && battler.canAttack());
        entry.canSignature = scratch.slice();
        return entry.canAttack;
    }

    function selectorIsBoss(battler) {
        var entry = staticBattlerFacts(battler);
        return entry ? entry.isBoss : false;
    }

    function selectorFindBoss() {
        var members = troopMembersRef();
        var best = null;
        var bestMhp = 0;
        for (var i = 0; i < members.length; i++) {
            var enemy = members[i];
            if (!enemy || !enemy.isAlive ||
                    !enemy.isAlive() ||
                    !selectorIsBoss(enemy)) {
                continue;
            }
            var mhp = selectorNumber(enemy.mhp);
            if (!best || mhp > bestMhp) {
                best = enemy;
                bestMhp = mhp;
            }
        }
        return best;
    }

    function selectorSpeedState(battler) {
        if (!battler || !battler.hasSvStatus) return 'normal';
        var haste = battler.hasSvStatus('haste');
        var slow = battler.hasSvStatus('slow');
        if (haste && slow) {
            // BattleStatus enforces exclusivity on application;
            // if a stale pair reaches presentation, last applied
            // wins exactly as in the AGI calculation.
            var order = battler._svStatusOrder || [];
            return order.indexOf('slow') > order.indexOf('haste') ?
                'slow' : 'haste';
        }
        if (haste) return 'haste';
        if (slow) return 'slow';
        return 'normal';
    }

    function selectorQueueEligible(battler) {
        return !!(battler && battler.isAlive && battler.isAlive() &&
            (!battler.hasFled || !battler.hasFled()));
    }

    function selectorQueueCacheValid(pool) {
        var ranked = _queueRankCache.ranked;
        var snapshot = _queueRankCache.pool;
        if (_queueRankCache.dirty || !ranked || !snapshot ||
                pool.length !== snapshot.length) {
            return false;
        }
        _queueRankCache.validations++;
        for (var i = 0; i < pool.length; i++) {
            if (pool[i] !== snapshot[i] ||
                    selectorQueueEligible(pool[i]) !==
                        _queueRankCache.eligible[i]) {
                return false;
            }
        }
        for (var j = 0; j + 1 < ranked.length; j++) {
            var chargeA = selectorNumber(ranked[j]._charge);
            var chargeB = selectorNumber(ranked[j + 1]._charge);
            if (chargeA < chargeB) return false;
            // Ties resolve by pool order in the stable sort;
            // charges converging to equality (e.g. capped at
            // 1.0) must rebuild if cached tie order differs.
            if (chargeA === chargeB &&
                    _queueRankCache.rankedPoolIndex[j] >
                        _queueRankCache.rankedPoolIndex[j + 1]) {
                return false;
            }
        }
        return true;
    }

    var _rankPoolScratch = [];
    function selectorRankedBattlers(members) {
        var pool = members;
        if (!pool) {
            pool = _rankPoolScratch;
            pool.length = 0;
            var party = battleMembersRef();
            var troop = troopMembersRef();
            for (var p = 0; p < party.length; p++) {
                pool.push(party[p]);
            }
            for (var t = 0; t < troop.length; t++) {
                pool.push(troop[t]);
            }
        }
        if (selectorQueueCacheValid(pool)) {
            _queueRankCache.hits++;
            return _queueRankCache.ranked;
        }
        var eligible = [];
        var order = [];
        for (var i = 0; i < pool.length; i++) {
            var isEligible = selectorQueueEligible(pool[i]);
            eligible.push(isEligible);
            if (isEligible) order.push(i);
        }
        order.sort(function(a, b) {
            var diff = selectorNumber(pool[b]._charge) -
                selectorNumber(pool[a]._charge);
            return diff !== 0 ? diff : a - b;
        });
        var ranked = [];
        var rankedPoolIndex = [];
        for (var j = 0; j < order.length; j++) {
            ranked.push(pool[order[j]]);
            rankedPoolIndex.push(order[j]);
        }
        _queueRankCache.pool = pool.slice();
        _queueRankCache.eligible = eligible;
        _queueRankCache.rankedPoolIndex = rankedPoolIndex;
        _queueRankCache.ranked = Object.freeze(ranked);
        _queueRankCache.dirty = false;
        _queueRankCache.rebuilds++;
        return _queueRankCache.ranked;
    }

    function selectorQueueRank(battler, rankedBattlers) {
        if (!battler || battler._isPixie || !battler.isAlive ||
                !battler.isAlive()) {
            return 0;
        }
        var ranked = rankedBattlers || selectorRankedBattlers();
        var index = ranked.indexOf(battler);
        return index >= 0 && index < 3 &&
            selectorNumber(battler._charge) >= 0.5 ? index + 1 : 0;
    }

    // Scalar enemy-gauge selector (audit item 02): the gauge
    // needs five scalars, but formerly built full battler facts
    // twice per enemy per frame (states/icons/regex/parameter
    // chains). This reads charge/alive/fled/speed directly and
    // reuses the event-dirty ranked order. The ranked pool is
    // rebuilt at most once per frame segment (frame + selector
    // epoch), shared by every enemy gauge; charge/alive/fled/
    // speed stay live per gauge. Writes into caller scratch
    // when supplied: zero allocation on the gauge path.
    var _enemyGaugeRankMemo = { frame: null, epoch: -1,
        ranked: null };
    function selectorEnemyGauge(battler, out) {
        var facts = out || {};
        if (!battler) {
            facts.alive = false;
            facts.fled = false;
            facts.chargeRatio = 0;
            facts.speedState = 'normal';
            facts.queueRank = 0;
            return facts;
        }
        var charge = selectorNumber(battler._charge);
        facts.alive = !!(battler.isAlive && battler.isAlive());
        facts.fled = !!(battler.hasFled && battler.hasFled());
        facts.chargeRatio = Math.max(0, Math.min(1, charge));
        facts.speedState = selectorSpeedState(battler);
        facts.queueRank = 0;
        if (facts.alive && !facts.fled && !battler._isPixie &&
                charge >= 0.5) {
            var frame = selectorFrameCount();
            if (_enemyGaugeRankMemo.frame !== frame ||
                    _enemyGaugeRankMemo.epoch !==
                        _selectorCacheEpoch ||
                    !_enemyGaugeRankMemo.ranked) {
                _enemyGaugeRankMemo.frame = frame;
                _enemyGaugeRankMemo.epoch = _selectorCacheEpoch;
                _enemyGaugeRankMemo.ranked =
                    selectorRankedBattlers();
            }
            var index = _enemyGaugeRankMemo.ranked
                .indexOf(battler);
            if (index < 0) {
                // Gauge created before roster registration (or
                // summon): one forced pool rebuild, then memoize.
                _enemyGaugeRankMemo.ranked =
                    selectorRankedBattlers();
                index = _enemyGaugeRankMemo.ranked
                    .indexOf(battler);
            }
            if (index >= 0 && index < 3) {
                facts.queueRank = index + 1;
            }
        }
        return facts;
    }

    function selectorPortraitName(battler) {
        var entry = staticBattlerFacts(battler);
        return entry ? entry.portraitName : '';
    }

    function selectorBasicAttackFacts(battler) {
        var entry = staticBattlerFacts(battler);
        return entry ? entry.basicFacts : null;
    }

    // State/status fact caches (audit item 37 support):
    // reconciliation and fact builds formerly re-collected
    // states/statuses and re-ran note regex on a cadence.
    // Signatures are scalar (state IDs/objects/icon/name;
    // sv order + tag/turn pairs) built into scratch without
    // Object.keys/filter/map allocation.
    var _stateFactScratch = [];
    function selectorStateFacts(battler, entry) {
        var scratch = _stateFactScratch;
        scratch.length = 0;
        var rawStates = null;
        if (Array.isArray(battler._states) &&
                typeof $dataStates !== 'undefined') {
            for (var i = 0; i < battler._states.length; i++) {
                var state = $dataStates[battler._states[i]];
                scratch.push(battler._states[i], state || null,
                    state ? state.id : null,
                    state ? state.iconIndex : null,
                    state ? state.name : null);
            }
        } else {
            rawStates = battler.states ? battler.states() : [];
            if (!Array.isArray(rawStates)) rawStates = [];
            for (var j = 0; j < rawStates.length; j++) {
                var raw = rawStates[j];
                scratch.push(raw || null,
                    raw ? raw.id : null,
                    raw ? raw.iconIndex : null,
                    raw ? raw.name : null);
            }
        }
        if (signatureEquals(scratch, entry.stateSignature)) {
            return entry;
        }
        var states = [];
        var statusIcons = [];
        var partyStatusIcons = [];
        var list = rawStates;
        if (!list) {
            list = [];
            for (var k = 0; k < battler._states.length; k++) {
                list.push($dataStates[battler._states[k]]);
            }
        }
        for (var m = 0; m < list.length; m++) {
            var item = list[m];
            if (!item) continue;
            var fact = Object.freeze({
                id: selectorNumber(item.id),
                iconIndex: selectorNumber(item.iconIndex),
                name: item.name ? String(item.name) : ''
            });
            states.push(fact);
            if (fact.iconIndex > 0) {
                statusIcons.push(fact.iconIndex);
                if (fact.id !== 1) {
                    partyStatusIcons.push(fact.iconIndex);
                }
            }
        }
        entry.stateFacts = Object.freeze(states);
        entry.statusIcons = Object.freeze(statusIcons);
        entry.partyStatusIcons =
            Object.freeze(partyStatusIcons);
        entry.stateSignature = scratch.slice();
        return entry;
    }
    function selectorSvStatusFacts(battler, entry) {
        var turns = battler._svStatusTurns || null;
        var order = battler._svStatusOrder || null;
        var scratch = _stateFactScratch;
        scratch.length = 0;
        scratch.push(turns, order);
        if (Array.isArray(order)) {
            for (var i = 0; i < order.length; i++) {
                scratch.push(order[i],
                    turns ? turns[order[i]] : null);
            }
        }
        if (turns) {
            for (var key in turns) {
                if (Object.prototype.hasOwnProperty.call(
                        turns, key)) {
                    scratch.push(key, turns[key]);
                }
            }
        }
        if (signatureEquals(scratch, entry.svSignature)) {
            return entry.svFacts;
        }
        var tags = [];
        var i2, tag;
        if (Array.isArray(order)) {
            for (i2 = 0; i2 < order.length; i2++) {
                tag = order[i2];
                if (selectorNumber(turns ? turns[tag] : 0) > 0 &&
                        tags.indexOf(tag) < 0) {
                    tags.push(tag);
                }
            }
        }
        if (turns) {
            for (tag in turns) {
                if (Object.prototype.hasOwnProperty.call(
                        turns, tag) &&
                        selectorNumber(turns[tag]) > 0 &&
                        tags.indexOf(tag) < 0) {
                    tags.push(tag);
                }
            }
        }
        var facts = [];
        for (i2 = 0; i2 < tags.length; i2++) {
            facts.push(Object.freeze({
                tag: String(tags[i2]),
                turns: selectorNumber(turns[tags[i2]])
            }));
        }
        entry.svFacts = Object.freeze(facts);
        entry.svSignature = scratch.slice();
        return entry.svFacts;
    }
    function battlerStateObjects(battler, out) {
        out.length = 0;
        if (Array.isArray(battler._states) &&
                typeof $dataStates !== 'undefined') {
            for (var i = 0; i < battler._states.length; i++) {
                var state = $dataStates[battler._states[i]];
                if (state) out.push(state);
            }
            return out;
        }
        var states = battler.states ? battler.states() : [];
        if (Array.isArray(states)) {
            for (var j = 0; j < states.length; j++) {
                if (states[j]) out.push(states[j]);
            }
        }
        return out;
    }
    var _reconcileStateScratch = [];
    function hasCounterAuraStance(battler) {
        if (!battler) return false;
        var states = battlerStateObjects(
            battler, _reconcileStateScratch);
        var i;
        for (i = 0; i < states.length; i++) {
            if (noteObjectFlag(states[i], 'nocounteraura')) {
                return false;
            }
        }
        var turns = battler._svStatusTurns;
        if (turns) {
            for (var key in turns) {
                if (Object.prototype.hasOwnProperty.call(
                        turns, key) &&
                        key.indexOf('counter_stance_') === 0 &&
                        (turns[key] || 0) > 0) {
                    return true;
                }
            }
        }
        for (i = 0; i < states.length; i++) {
            var entry = parsedNoteEntry(states[i]);
            if (!entry.counterAuraReady) {
                entry.counterAura =
                    /\$counter:\s*(?:full|partial)(?![\w])/i
                        .test(parsedNoteText(entry));
                entry.counterAuraReady = true;
            }
            if (entry.counterAura) return true;
        }
        return false;
    }
    function hasStunStatus(battler) {
        if (!battler) return false;
        var states = battlerStateObjects(
            battler, _reconcileStateScratch);
        var i;
        for (i = 0; i < states.length; i++) {
            if (noteObjectFlag(states[i], 'nostunstars')) {
                return false;
            }
        }
        if (battler.hasSvStatus &&
                battler.hasSvStatus('stun')) {
            return true;
        }
        for (i = 0; i < states.length; i++) {
            if (noteObjectFlag(states[i], 'stun')) return true;
        }
        return false;
    }
    // Scalar reconciliation signature for aura/boss consumers:
    // compare against a stored copy and skip collection/regex
    // work while unchanged. Phase is the caller's to append.
    function reconciliationSignatureInto(battler, out) {
        out.length = 0;
        if (!battler) return out;
        var entry = staticBattlerFacts(battler);
        out.push(battler,
            battler.isAlive && battler.isAlive() ? 1 : 0,
            battler.hasFled && battler.hasFled() ? 1 : 0,
            entry && entry.isBoss ? 1 : 0,
            hasCounterAuraStance(battler) ? 1 : 0,
            hasStunStatus(battler) ? 1 : 0);
        var turns = battler._svStatusTurns;
        if (turns) {
            for (var key in turns) {
                if (Object.prototype.hasOwnProperty.call(
                        turns, key)) {
                    out.push(key, turns[key]);
                }
            }
        }
        if (Array.isArray(battler._states)) {
            for (var i = 0; i < battler._states.length; i++) {
                out.push(battler._states[i]);
            }
        }
        return out;
    }

    var _nullBattlerFacts = null;
    function selectorNullBattlerFacts() {
        if (!_nullBattlerFacts) {
            _nullBattlerFacts = Object.freeze({
                battler: null,
                actorId: 0,
                enemyId: 0,
                name: '',
                isActor: false,
                isEnemy: false,
                isPixie: false,
                isBoss: false,
                alive: false,
                dead: false,
                fled: false,
                guarding: false,
                hp: 0,
                mhp: 0,
                hpRatio: 0,
                lowHp: false,
                mp: 0,
                mmp: 0,
                mpRatio: 0,
                charge: 0,
                chargeRatio: 0,
                chargeFull: false,
                ready: false,
                queueRank: 0,
                speedState: 'normal',
                states: Object.freeze([]),
                svStatuses: Object.freeze([]),
                silenced: false,
                statusIcons: Object.freeze([]),
                partyStatusIcons: Object.freeze([]),
                portraitName: '',
                canAttack: false,
                basicAttackSkill: null,
                itemUsedThisTurn: false
            });
        }
        return _nullBattlerFacts;
    }

    // Per-battler dirty-field facts: the signature captures
    // every input the fact builder reads, so an unchanged
    // battler keeps its frozen facts object across frames and
    // invalidation epochs, and mhp/mmp parameter chains (relic
    // totals included) re-run only when a parameter input
    // actually changed. Parameter inputs enter through the
    // scalar parameter signatures for mhp (0), mmp (1) and
    // can-attack (6 + skill/roster/group-TP inputs) instead of
    // reading the getters during validation. Charge is a fact
    // field, so a charging battler rebuilds each frame its
    // charge moves; settled battlers reuse.
    function selectorBattlerFacts(battler, rankedBattlers, factCache) {
        if (factCache) {
            var cachedIndex = factCache.identities.indexOf(battler);
            if (cachedIndex >= 0) {
                return factCache.facts[cachedIndex];
            }
        }
        _fieldCache.dirtyMask &= ~FIELD_BATTLER_FACTS;
        var facts;
        if (!battler) {
            facts = selectorNullBattlerFacts();
        } else {
            var hp = selectorNumber(battler.hp);
            var mp = selectorNumber(battler.mp);
            var charge = selectorNumber(battler._charge);
            var dead = !!(battler.isDead && battler.isDead());
            var alive = !!(battler.isAlive && battler.isAlive());
            var fled = !!(battler.hasFled && battler.hasFled());
            var guarding = !!(battler._guarding ||
                (battler.isGuard && battler.isGuard()));
            var name = battler.name ? String(battler.name()) : '';
            var silenced = !!(battler.hasSvStatus &&
                battler.hasSvStatus('silence'));
            var itemUsed = !!(battler.hasUsedItemThisTurn &&
                battler.hasUsedItemThisTurn());
            var queueRank = selectorQueueRank(
                battler, rankedBattlers);
            var speedState = selectorSpeedState(battler);
            var staticEntry = staticBattlerFacts(battler);
            selectorStateFacts(battler, staticEntry);
            var svStatuses = selectorSvStatusFacts(
                battler, staticEntry);
            var signature = _fieldSigA;
            signature.length = 0;
            signature.push(
                battler,
                selectorNumber(battler._actorId),
                selectorNumber(battler._enemyId),
                name,
                staticEntry.isActor, staticEntry.isEnemy,
                !!battler._isPixie, staticEntry.isBoss,
                alive, dead, fled, guarding,
                hp, mp, charge, queueRank, speedState,
                staticEntry.stateFacts, svStatuses, silenced,
                staticEntry.statusIcons,
                staticEntry.partyStatusIcons,
                staticEntry.portraitName,
                staticEntry.basicFacts, itemUsed);
            battlerParamSignatureAppend(battler, -1, signature);
            signature.push(
                Array.isArray(battler._paramPlus) ?
                    battler._paramPlus[0] : null,
                Array.isArray(battler._buffs) ?
                    battler._buffs[0] : null,
                Array.isArray(battler._paramPlus) ?
                    battler._paramPlus[1] : null,
                Array.isArray(battler._buffs) ?
                    battler._buffs[1] : null,
                Array.isArray(battler._paramPlus) ?
                    battler._paramPlus[6] : null,
                Array.isArray(battler._buffs) ?
                    battler._buffs[6] : null);
            canAttackSignatureTailInto(
                battler, staticEntry, signature);
            var entry = null;
            var entries = _fieldCache.battlerEntries;
            for (var i = 0; i < entries.length; i++) {
                if (entries[i].battler === battler) {
                    entry = entries[i];
                    if (i > 0) {
                        entries.splice(i, 1);
                        entries.unshift(entry);
                    }
                    break;
                }
            }
            if (entry && signatureEquals(
                    signature, entry.signature)) {
                _fieldCache.battlerReuses++;
                facts = entry.facts;
            } else {
                var mhp = selectorNumber(battler.mhp);
                var mmp = selectorNumber(battler.mmp);
                var hpRatio = selectorRatio(hp, mhp);
                facts = Object.freeze({
                    battler: battler,
                    actorId: selectorNumber(battler._actorId),
                    enemyId: selectorNumber(battler._enemyId),
                    name: name,
                    isActor: staticEntry.isActor,
                    isEnemy: staticEntry.isEnemy,
                    isPixie: !!battler._isPixie,
                    isBoss: staticEntry.isBoss,
                    alive: alive,
                    dead: dead,
                    fled: fled,
                    guarding: guarding,
                    hp: hp,
                    mhp: mhp,
                    hpRatio: hpRatio,
                    lowHp: !dead && hpRatio > 0 && hpRatio <= 0.30,
                    mp: mp,
                    mmp: mmp,
                    mpRatio: selectorRatio(mp, mmp),
                    charge: charge,
                    chargeRatio: Math.max(0, Math.min(1, charge)),
                    chargeFull: charge >= 1,
                    ready: !dead && charge >= 1,
                    queueRank: queueRank,
                    speedState: speedState,
                    states: staticEntry.stateFacts,
                    svStatuses: svStatuses,
                    silenced: silenced,
                    statusIcons: staticEntry.statusIcons,
                    partyStatusIcons: staticEntry.partyStatusIcons,
                    portraitName: staticEntry.portraitName,
                    canAttack: selectorCanAttack(
                        battler, staticEntry),
                    basicAttackSkill: staticEntry.basicFacts,
                    itemUsedThisTurn: itemUsed
                });
                _fieldCache.battlerRebuilds++;
                if (!entry) {
                    entry = { battler: battler,
                        signature: null, facts: null };
                    entries.unshift(entry);
                    if (entries.length > BATTLER_FACT_CACHE_MAX) {
                        entries.length = BATTLER_FACT_CACHE_MAX;
                    }
                }
                entry.signature = signature.slice();
                entry.facts = facts;
            }
        }
        if (factCache) {
            factCache.identities.push(battler);
            factCache.facts.push(facts);
        }
        return facts;
    }

    function selectorBossFacts(scene, rankedBattlers, factCache,
            troopFacts) {
        var boss = null;
        var facts = null;
        if (troopFacts) {
            // Reuse the troop snapshot: boss identity, liveness and
            // max HP were already read for the troop fact list.
            facts = null;
            for (var bi = 0; bi < troopFacts.length; bi++) {
                var candidate = troopFacts[bi];
                if (candidate && candidate.battler &&
                        candidate.alive && candidate.isBoss &&
                        (!facts || candidate.mhp > facts.mhp)) {
                    facts = candidate;
                }
            }
            boss = facts ? facts.battler : null;
            if (!facts) {
                facts = selectorBattlerFacts(
                    null, rankedBattlers, factCache);
            }
        } else {
            boss = selectorFindBoss();
            facts = selectorBattlerFacts(
                boss, rankedBattlers, factCache);
        }
        var revealReady = !scene || !scene._phase ||
            scene._phase !== 'start';
        // Boss slot signature: boss identity, its facts object
        // (name/hpRatio ride inside), reveal phase. A non-boss
        // troop change leaves this object untouched.
        var signature = _fieldSigB;
        signature.length = 0;
        signature.push(boss, facts, revealReady);
        var slot = _fieldCache.boss;
        if (fieldSlotReuse(slot, signature)) return slot.value;
        return fieldSlotStore(slot, signature, Object.freeze({
            active: !!boss,
            battler: boss,
            facts: facts,
            name: facts.name,
            hpRatio: facts.hpRatio,
            numericLabel: boss ? '??/??' : '',
            exactHpHidden: true,
            revealReady: revealReady
        }));
    }

    function selectorPartyTpFacts() {
        var value = (typeof $gameParty !== 'undefined' && $gameParty &&
            $gameParty.groupTp) ? selectorNumber($gameParty.groupTp()) : 0;
        var signature = _fieldSigB;
        signature.length = 0;
        signature.push(value);
        var slot = _fieldCache.partyTp;
        if (fieldSlotReuse(slot, signature)) return slot.value;
        return fieldSlotStore(slot, signature, Object.freeze({
            value: value,
            max: 999,
            ratio: selectorRatio(value, 999),
            segments: value >= 999 ? 3 :
                value >= 666 ? 2 : value >= 333 ? 1 : 0
        }));
    }

    // Fact-list slot: signature is the facts-object sequence.
    // One battler changing rebuilds only the lists containing
    // it; the other lists keep identity.
    function selectorBattlerFactList(members, rankedBattlers,
            factCache, slot) {
        var result = [];
        for (var i = 0; i < members.length; i++) {
            result.push(selectorBattlerFacts(
                members[i], rankedBattlers, factCache));
        }
        if (!slot) return Object.freeze(result);
        if (fieldSlotReuse(slot, result)) return slot.value;
        return fieldSlotStore(slot, result,
            Object.freeze(result));
    }

    function selectorInputBattler(scene) {
        if (!scene) return null;
        if (scene._phase === 'turn_queue' && scene._activeStep &&
                scene._activeStep.kind === 'action_select_target' &&
                scene._activeStep.battler) {
            return scene._activeStep.battler;
        }
        return scene._currentBattler || null;
    }

    function selectorActionSnapshot(action) {
        if (!action) return null;
        return Object.freeze({
            type: action.type || null,
            skillId: action.skillId || 0,
            itemId: action.itemId || 0,
            mpCost: action.mpCost || 0,
            tpCost: action.tpCost || 0,
            source: action.source || null,
            basicAttack: !!action.basicAttack,
            label: action.label || null
        });
    }

    // Target-preview formula cache (S24): presentation rebuilds
    // during target selection formerly re-evaluated the damage
    // formula for every selected target every frame. Entries are
    // keyed by action/caster/target/database-object identity plus
    // a stat/status signature, so any HP/MP/TP, state, buff,
    // param-plus, equipment, level, or referenced-variable change
    // recomputes. Bounded; cleared when target selection ends.
    var _previewCache = [];
    var _previewCacheStats = { hits: 0, misses: 0 };

    function previewCacheStats() {
        return {
            hits: _previewCacheStats.hits,
            misses: _previewCacheStats.misses,
            entries: _previewCache.length
        };
    }

    function selectorPreviewBattlerSignature(battler) {
        if (!battler) return 'null';
        var equips = '';
        if (Array.isArray(battler._equips)) {
            equips = battler._equips.map(function(equip) {
                return equip ? (equip._dataClass + ':' +
                    equip._itemId) : '-';
            }).join(',');
        }
        return [
            battler._hp, battler._mp, battler._tp,
            battler._level || 0,
            Array.isArray(battler._states) ?
                battler._states.join(',') : '',
            Array.isArray(battler._buffs) ?
                battler._buffs.join(',') : '',
            Array.isArray(battler._paramPlus) ?
                battler._paramPlus.join(',') : '',
            equips
        ].join('|');
    }

    function selectorPreviewSignature(action, attacker, target, obj) {
        var formula = obj && obj.damage ?
            String(obj.damage.formula || '') : '';
        var variables = '';
        if ((formula.indexOf('v[') >= 0 ||
                formula.indexOf('$gameVariables') >= 0) &&
                typeof $gameVariables !== 'undefined' &&
                $gameVariables &&
                Array.isArray($gameVariables._data)) {
            variables = $gameVariables._data.join('|');
        }
        return [
            action.type || '', action.skillId || 0,
            action.itemId || 0,
            selectorPreviewBattlerSignature(attacker),
            selectorPreviewBattlerSignature(target),
            variables
        ].join('~');
    }

    function selectorEstimateActionDelta(action, attacker, target) {
        var result = { hp: 0, mp: 0 };
        if (!action || !target) return Object.freeze(result);
        var obj = null;
        if (action.type === 'item' &&
                typeof $dataItems !== 'undefined') {
            obj = $dataItems[action.itemId];
        } else if (action.type === 'skill' &&
                typeof $dataSkills !== 'undefined') {
            obj = $dataSkills[action.skillId];
        } else if (typeof $dataSkills !== 'undefined') {
            obj = $dataSkills[attacker && attacker.attackSkillId ?
                attacker.attackSkillId() : 1];
        }
        if (!obj) return Object.freeze(result);
        var signature = selectorPreviewSignature(
            action, attacker, target, obj);
        for (var ci = 0; ci < _previewCache.length; ci++) {
            var entry = _previewCache[ci];
            if (entry.action === action &&
                    entry.attacker === attacker &&
                    entry.target === target &&
                    entry.obj === obj &&
                    entry.signature === signature) {
                _previewCacheStats.hits++;
                if (ci > 0) {
                    _previewCache.splice(ci, 1);
                    _previewCache.unshift(entry);
                }
                return entry.result;
            }
        }
        _previewCacheStats.misses++;
        var computed = selectorComputeActionDelta(
            action, attacker, target, obj);
        _previewCache.unshift({
            action: action, attacker: attacker, target: target,
            obj: obj, signature: signature, result: computed
        });
        if (_previewCache.length > 32) {
            _previewCache.length = 32;
        }
        return computed;
    }

    function selectorComputeActionDelta(action, attacker, target, obj) {
        var result = { hp: 0, mp: 0 };
        if (obj.damage && obj.damage.type > 0) {
            var formula = String(obj.damage.formula || '0');
            var value = 0;
            try {
                var a = attacker;
                var b = target;
                var v = (typeof $gameVariables !== 'undefined' &&
                    $gameVariables) ? $gameVariables._data : [];
                value = Number(eval(formula)) || 0;
            } catch (e) {
                value = 0;
            }
            if (obj.damage.type === 1) {
                result.hp -= Math.max(0, value);
            } else if (obj.damage.type === 2) {
                result.mp -= Math.max(0, value);
            } else if (obj.damage.type === 3) {
                result.hp += Math.max(0, value);
            } else if (obj.damage.type === 4) {
                result.mp += Math.max(0, value);
            }
        }
        // Only max HP/MP are needed here; building full battler
        // facts for every preview target re-read every parameter.
        var targetMhp = null;
        var targetMmp = null;
        (obj.effects || []).forEach(function(effect) {
            if (effect.code === 11) {
                if (targetMhp === null) {
                    targetMhp = selectorNumber(target.mhp);
                }
                result.hp += Math.round(targetMhp *
                    (effect.value1 || 0) + (effect.value2 || 0));
            } else if (effect.code === 12) {
                if (targetMmp === null) {
                    targetMmp = selectorNumber(target.mmp);
                }
                result.mp += Math.round(targetMmp *
                    (effect.value1 || 0) + (effect.value2 || 0));
            }
        });
        return Object.freeze(result);
    }

    var _emptySubmenuPreview = null;
    function selectorSubmenuPreview(scene, actor) {
        if (!_emptySubmenuPreview) {
            _emptySubmenuPreview = Object.freeze({
                active: false,
                actor: null,
                entryType: null,
                id: 0,
                mpCost: 0
            });
        }
        _fieldCache.dirtyMask &= ~FIELD_SUBMENU;
        if (!scene || !actor || !scene._subMenuWindow ||
                !scene._subMenuWindow.visible ||
                !scene._subMenuWindow._getSelectedEntry) {
            return _emptySubmenuPreview;
        }
        var entry = scene._subMenuWindow._getSelectedEntry();
        if (!entry || entry.type !== 'skill' ||
                typeof $dataSkills === 'undefined') {
            return _emptySubmenuPreview;
        }
        var skill = $dataSkills[entry.id];
        if (!skill || !skill.mpCost) return _emptySubmenuPreview;
        // Signature: actor, entry identity/type/id, skill
        // identity and its live mpCost.
        var signature = _fieldSigB;
        signature.length = 0;
        signature.push(actor, entry, entry.type,
            selectorNumber(entry.id), skill,
            selectorNumber(skill.mpCost));
        var slot = _fieldCache.submenu;
        if (fieldSlotReuse(slot, signature)) return slot.value;
        return fieldSlotStore(slot, signature, Object.freeze({
            active: true,
            actor: actor,
            entryType: entry.type,
            id: selectorNumber(entry.id),
            mpCost: selectorNumber(skill.mpCost)
        }));
    }

    function selectorAnnouncementFacts() {
        var announcement = (typeof BattleManager !== 'undefined' &&
            BattleManager.announcement) ?
            BattleManager.announcement() : null;
        var name = announcement && announcement.name ?
            String(announcement.name) : '';
        var action = announcement && announcement.action ?
            String(announcement.action) : '';
        var timer = announcement ?
            selectorNumber(announcement.timer) : 0;
        // Timer is in the signature: it decrements per frame
        // while the banner runs and gates banner visibility.
        var signature = _fieldSigB;
        signature.length = 0;
        signature.push(name, action, timer);
        var slot = _fieldCache.announcement;
        if (fieldSlotReuse(slot, signature)) return slot.value;
        return fieldSlotStore(slot, signature, Object.freeze({
            name: name,
            action: action,
            timer: timer
        }));
    }

    function selectorIntroRevealDone() {
        return !(typeof BattleManager !== 'undefined' &&
            BattleManager.isIntroRevealDone &&
            !BattleManager.isIntroRevealDone());
    }

    function selectorComboTotal() {
        if (window.BattleDamage &&
                typeof window.BattleDamage.comboState === 'function') {
            var damageCombo = window.BattleDamage.comboState();
            if (damageCombo) {
                if (typeof damageCombo.totalDamage === 'number') {
                    return damageCombo.totalDamage;
                }
                if (typeof damageCombo.total === 'number') {
                    return damageCombo.total;
                }
            }
        }
        if (typeof BattleManager !== 'undefined' && BattleManager &&
                typeof BattleManager.comboState === 'function') {
            var managerCombo = BattleManager.comboState();
            if (managerCombo) {
                if (typeof managerCombo.total === 'number') {
                    return managerCombo.total;
                }
                if (typeof managerCombo.totalDamage === 'number') {
                    return managerCombo.totalDamage;
                }
            }
        }
        return 0;
    }

    function selectorCanEscape() {
        return !!(typeof BattleManager !== 'undefined' &&
            BattleManager.canEscape && BattleManager.canEscape());
    }

    // Target-selection field slots (light = dimming/input,
    // full = presentation with previews). Signature captures
    // every output input: caster, pending-action snapshot
    // fields, scope, pool sequence, selected index, return
    // source, and for the full slot each preview's formula
    // signature. Inactive output is constant apart from
    // selectedIndex, so its signature is just those two.
    function selectorTargetSelection(scene, includePreviews) {
        var caster = selectorInputBattler(scene);
        var poolRef = scene && Array.isArray(scene._targetPool) ?
            scene._targetPool : null;
        var poolLength = poolRef ? poolRef.length : 0;
        var pending = scene ? scene._pendingTargetAction : null;
        var active = !!(pending && poolLength > 0 &&
            (scene._phase === 'target_select' ||
             (scene._phase === 'turn_queue' && scene._activeStep &&
              scene._activeStep.kind === 'action_select_target')));
        if (!active && _previewCache.length) {
            _previewCache.length = 0;
        }
        var selectedIndex = scene && isFinite(scene._targetIndex) ?
            Math.floor(scene._targetIndex) : 0;
        var full = includePreviews !== false;
        var slot = full ? _fieldCache.targetFull :
            _fieldCache.targetLight;
        var signature = _fieldSigB;
        signature.length = 0;
        var scope = null;
        var allMode = false;
        var selectedTargets = null;
        if (!active) {
            signature.push(false, selectedIndex);
        } else {
            // Phase 04: all-mode derives from the pending action
            // scope computed here; no duplicate scene latch and no
            // second scope lookup (S24).
            scope = getActionScope(pending, caster);
            allMode = isAllTargetScope(scope);
            selectedTargets = [];
            if (allMode) {
                for (var pi = 0; pi < poolLength; pi++) {
                    selectedTargets.push(poolRef[pi]);
                }
            } else if (poolRef[selectedIndex]) {
                selectedTargets.push(poolRef[selectedIndex]);
            }
            signature.push(true, caster,
                pending.type || null, pending.skillId || 0,
                pending.itemId || 0, pending.mpCost || 0,
                pending.tpCost || 0, pending.source || null,
                !!pending.basicAttack, pending.label || null,
                scope, selectedIndex,
                scene._targetReturnSource || 'command',
                poolLength);
            for (var i = 0; i < poolLength; i++) {
                signature.push(poolRef[i]);
            }
            if (full) {
                var obj = getActionDatabaseObject(pending, caster);
                signature.push(obj,
                    obj && obj.damage ? obj.damage : null,
                    obj && obj.damage ? obj.damage.type : null,
                    obj && obj.damage ?
                        String(obj.damage.formula || '') : null,
                    obj && obj.effects ? obj.effects : null,
                    selectedTargets.length);
                for (var ti = 0; ti < selectedTargets.length;
                        ti++) {
                    signature.push(selectedTargets[ti],
                        selectorIsActor(selectedTargets[ti]),
                        selectorPreviewSignature(pending, caster,
                            selectedTargets[ti], obj));
                }
            }
        }
        if (fieldSlotReuse(slot, signature)) return slot.value;
        var pool = active ? poolRef.slice() : [];
        if (!active) selectedTargets = [];
        var previews = (active && full) ?
            selectedTargets.map(function(target) {
                var delta = selectorEstimateActionDelta(
                    pending, caster, target);
                return Object.freeze({
                    target: target,
                    isActor: selectorIsActor(target),
                    hpDelta: delta.hp,
                    mpDelta: delta.mp
                });
            }) : [];
        return fieldSlotStore(slot, signature, Object.freeze({
            active: active,
            caster: active ? caster : null,
            action: active ? selectorActionSnapshot(pending) : null,
            scope: scope,
            pool: Object.freeze(pool),
            selectedIndex: selectedIndex,
            selectedTargets: Object.freeze(selectedTargets),
            previews: Object.freeze(previews),
            allMode: allMode,
            returnSource: active ?
                (scene._targetReturnSource || 'command') : null,
            canMove: !!(active && !allMode && poolLength > 1),
            canConfirm: !!(active && selectedTargets.length > 0),
            canCancel: active
        }));
    }

    function selectorCommandAvailable(scene, inputBattler,
            targetSelection) {
        if (!scene || !inputBattler || targetSelection.active) {
            return false;
        }
        if (inputBattler._isPixie || !inputBattler.isActor ||
                !inputBattler.isActor() ||
                (inputBattler.isAlive && !inputBattler.isAlive()) ||
                (inputBattler.hasFled && inputBattler.hasFled())) {
            return false;
        }
        return !!(scene._phase === 'command' ||
            (scene._phase === 'turn_queue' && scene._activeStep &&
             scene._activeStep.kind === 'action_select_target' &&
             scene._activeStep.battler === inputBattler));
    }

    function selectorParticipantDimmingBuild(scene, targetSelection) {
        function inactive(caster) {
            return {
                active: false,
                caster: caster || null,
                targets: [],
                participants: []
            };
        }
        if (!scene) return inactive(null);

        if (scene._phase === 'turn_queue') {
            var step = scene._activeStep;
            var queued = (!step && Array.isArray(scene._turnQueue) &&
                scene._turnQueue.length > 0) ? scene._turnQueue[0] : null;
            // Bridge one-frame handoffs think -> execute and
            // execute -> counter -> execute so dimming does not pulse
            // back toward full opacity between participant sets.
            if (queued && (queued.kind === 'action_execute' ||
                    queued.kind === 'counter_attack')) {
                step = queued;
            }

            if (step && step.kind === 'counter_attack') {
                if (step.counterer && step.originalAttacker) {
                    return {
                        active: true,
                        caster: step.counterer,
                        targets: [step.originalAttacker],
                        participants: [step.counterer,
                            step.originalAttacker]
                    };
                }
            } else if (step && step.kind === 'action_select_target') {
                var thinkCaster = step.battler || scene._currentBattler;
                if (step._forcedTarget) {
                    return {
                        active: true,
                        caster: thinkCaster,
                        targets: [step._forcedTarget],
                        participants: [thinkCaster, step._forcedTarget]
                    };
                }
                var chosen = step._chosenAction;
                if ((selectorIsEnemy(thinkCaster) ||
                        (thinkCaster && thinkCaster._isPixie)) && chosen &&
                        chosen.type !== 'flee' &&
                        chosen.type !== 'escape') {
                    var chosenTargets = Array.isArray(chosen.targets) ?
                        chosen.targets.slice() : [];
                    return {
                        active: true,
                        caster: thinkCaster,
                        targets: chosenTargets,
                        participants: [thinkCaster].concat(chosenTargets)
                    };
                }
            } else if (step && step.kind === 'action_execute') {
                var action = step.action || scene._pendingAction;
                if (action && action.type !== 'flee' &&
                        action.type !== 'escape') {
                    var caster = step.battler || action.attacker ||
                        scene._currentBattler;
                    // Enemy actions dim from think through execution.
                    // Counter and forced actions carry the same rule
                    // for actors; ordinary actor execution retains
                    // its post-selection restore.
                    if (selectorIsEnemy(caster) ||
                            action.source === 'counter' ||
                            action._dimParticipants) {
                        var actionTargets = Array.isArray(action.targets) ?
                            action.targets.slice() : [];
                        return {
                            active: true,
                            caster: caster,
                            targets: actionTargets,
                            participants: [caster].concat(actionTargets)
                        };
                    }
                }
            }
        }

        if (!targetSelection.active) {
            return inactive(selectorInputBattler(scene));
        }
        var selectionTargets = targetSelection.selectedTargets.slice();
        return {
            active: true,
            caster: targetSelection.caster,
            targets: selectionTargets,
            participants: [targetSelection.caster].concat(selectionTargets)
        };
    }

    // Participant-dimming field slot. The signature lists
    // every scene/step/action input the builder branches on,
    // including chosen/execute target sequences and the
    // target-selection fallback, so a participant set that did
    // not change keeps identity across frames and epochs.
    function selectorParticipantDimming(scene, targetSelection) {
        var signature = _fieldSigB;
        signature.length = 0;
        var step = scene ? scene._activeStep : null;
        var queued = scene && !step &&
            Array.isArray(scene._turnQueue) &&
            scene._turnQueue.length > 0 ?
            scene._turnQueue[0] : null;
        var effectiveStep = step;
        if (queued && (queued.kind === 'action_execute' ||
                queued.kind === 'counter_attack')) {
            effectiveStep = queued;
        }
        var chosen = effectiveStep ?
            effectiveStep._chosenAction : null;
        var action = effectiveStep && effectiveStep.action ?
            effectiveStep.action :
            (scene ? scene._pendingAction : null);
        var thinkCaster = effectiveStep ?
            (effectiveStep.battler ||
                (scene ? scene._currentBattler : null)) : null;
        var execCaster = effectiveStep ?
            (effectiveStep.battler ||
                (action ? action.attacker : null) ||
                (scene ? scene._currentBattler : null)) : null;
        signature.push(
            scene, scene ? scene._phase : null,
            scene ? scene._currentBattler : null,
            selectorInputBattler(scene),
            step, queued, effectiveStep,
            effectiveStep ? effectiveStep.kind : null,
            effectiveStep ? effectiveStep.battler : null,
            effectiveStep ? effectiveStep.counterer : null,
            effectiveStep ? effectiveStep.originalAttacker : null,
            effectiveStep ? effectiveStep._forcedTarget : null,
            chosen, chosen ? chosen.type : null,
            action, action ? action.type : null,
            action ? action.source : null,
            action ? !!action._dimParticipants : false,
            action ? action.attacker : null,
            selectorIsEnemy(thinkCaster),
            !!(thinkCaster && thinkCaster._isPixie),
            selectorIsEnemy(execCaster),
            targetSelection.active, targetSelection.caster,
            targetSelection.selectedTargets.length);
        var chosenTargets = chosen &&
            Array.isArray(chosen.targets) ? chosen.targets : null;
        signature.push(chosenTargets ?
            chosenTargets.length : -1);
        if (chosenTargets) {
            for (var i = 0; i < chosenTargets.length; i++) {
                signature.push(chosenTargets[i]);
            }
        }
        var actionTargets = action &&
            Array.isArray(action.targets) ? action.targets : null;
        signature.push(actionTargets ?
            actionTargets.length : -1);
        if (actionTargets) {
            for (var j = 0; j < actionTargets.length; j++) {
                signature.push(actionTargets[j]);
            }
        }
        for (var k = 0;
                k < targetSelection.selectedTargets.length; k++) {
            signature.push(targetSelection.selectedTargets[k]);
        }
        var slot = _fieldCache.participant;
        if (fieldSlotReuse(slot, signature)) return slot.value;
        var built = selectorParticipantDimmingBuild(
            scene, targetSelection);
        Object.freeze(built.targets);
        Object.freeze(built.participants);
        Object.freeze(built);
        return fieldSlotStore(slot, signature, built);
    }

    function selectorAllySelectionActive(scene) {
        return !!(scene &&
            (scene._phase === 'command' ||
             scene._phase === 'target_select' ||
             (scene._phase === 'turn_queue' && scene._activeStep &&
              scene._activeStep.kind === 'action_select_target')));
    }

    function selectorActiveHighlightAlly(scene, turnOwner,
            allySelectionActive) {
        var isAllyTurn = !!(turnOwner && turnOwner.isActor &&
            turnOwner.isActor() && turnOwner.isAlive &&
            turnOwner.isAlive());
        return (isAllyTurn && allySelectionActive) ?
            turnOwner : null;
    }

    function selectorTurnHighlightBattler(scene, turnOwner) {
        return (turnOwner && !turnOwner._isPixie && scene &&
            scene._phase !== 'end' &&
            (!turnOwner.isAlive || turnOwner.isAlive()) &&
            (!turnOwner.hasFled || !turnOwner.hasFled())) ?
            turnOwner : null;
    }

    // Lightweight post-phase selector. Dimming and target input
    // need settled phase/turn/target/participant identity, not
    // the full HUD fact graph. This intentionally reads live
    // scene state and member identity only: no selectorBattlerFacts
    // (hence no mhp/mmp parameter chain, states, icons, portrait
    // or boss regex), no ranked queue, no boss/TP/announcement/
    // combo facts, and no target damage-preview formula eval.
    // Member arrays are the same battleMembers/troopMembers the
    // full presentation exposes; consumers read isAlive/isDead
    // directly for the dimming skip/dim decision. All fields
    // are dirty-field slots validated on every call, so a
    // post-mutation read never returns a stale dimming object.
    function selectBattleDimming(scene) {
        var turnOwner = scene ? (scene._currentBattler || null) : null;
        var inputBattler = selectorInputBattler(scene);
        var targetSelection = selectorTargetSelection(scene, false);
        var allySelectionActive =
            selectorAllySelectionActive(scene);
        var participantDimming = selectorParticipantDimming(
            scene, targetSelection);
        var candidate = {
            phase: scene ? (scene._phase || null) : null,
            turnOwner: turnOwner,
            inputBattler: inputBattler,
            selectingBattler: targetSelection.caster,
            allySelectionActive: allySelectionActive,
            targetSelection: targetSelection,
            activeHighlightAlly: selectorActiveHighlightAlly(
                scene, turnOwner, allySelectionActive),
            turnHighlightBattler: selectorTurnHighlightBattler(
                scene, turnOwner),
            participantDimming: participantDimming,
            battleMembers: selectorBattleMembersCached(),
            troopMembers: selectorTroopMembersCached()
        };
        // Every field above is either a reused slot value or a
        // scalar/identity recomputed this call, so field-wise
        // equality is exact: reuse keeps dimming identity
        // stable between input/phase changes while post-mutation
        // reads still validate live state on every call.
        var reused = fieldObjectReuse(
            _fieldCache.dimming, candidate);
        if (reused) return reused;
        return fieldObjectStore(_fieldCache.dimming, candidate);
    }

    // Presentation assembly from dirty-field slots. There is
    // no full-build fallback: scene-less/frame-less reads go
    // through the same signature validation, and the segment
    // memo in selectBattlePresentation only pins identity
    // within one scene+frame+epoch snapshot.
    function buildBattlePresentation(scene, factCache,
            rankedBattlers) {
        var turnOwner = scene ? (scene._currentBattler || null) : null;
        var inputBattler = selectorInputBattler(scene);
        var targetSelection = selectorTargetSelection(scene);
        var selectingBattler = targetSelection.caster;
        var allySelectionActive =
            selectorAllySelectionActive(scene);
        var participantDimming = selectorParticipantDimming(
            scene, targetSelection);
        var partyMembers = selectorPartyMembersCached();
        var battleMembers = selectorBattleMembersCached();
        var troopMembers = selectorTroopMembersCached();
        if (!rankedBattlers) {
            rankedBattlers = selectorRankedBattlers();
        }
        var partyFacts = selectorBattlerFactList(
            partyMembers, rankedBattlers, factCache,
            _fieldCache.partyFacts);
        var battlePartyFacts = selectorBattlerFactList(
            battleMembers, rankedBattlers, factCache,
            _fieldCache.battlePartyFacts);
        var troopFacts = selectorBattlerFactList(
            troopMembers, rankedBattlers, factCache,
            _fieldCache.troopFacts);
        var candidate = {
            phase: scene ? (scene._phase || null) : null,
            turnOwner: turnOwner,
            turnOwnerFacts: selectorBattlerFacts(
                turnOwner, rankedBattlers, factCache),
            inputBattler: inputBattler,
            selectingBattler: selectingBattler,
            partyChoosingTarget: selectorIsActor(selectingBattler),
            allySelectionActive: allySelectionActive,
            commandAvailable: selectorCommandAvailable(
                scene, inputBattler, targetSelection),
            targetSelection: targetSelection,
            activeHighlightAlly: selectorActiveHighlightAlly(
                scene, turnOwner, allySelectionActive),
            turnHighlightBattler: selectorTurnHighlightBattler(
                scene, turnOwner),
            participantDimming: participantDimming,
            partyMembers: partyMembers,
            battleMembers: battleMembers,
            troopMembers: troopMembers,
            party: partyFacts,
            battleParty: battlePartyFacts,
            troop: troopFacts,
            boss: selectorBossFacts(
                scene, rankedBattlers, factCache, troopFacts),
            partyTp: selectorPartyTpFacts(),
            announcement: selectorAnnouncementFacts(),
            introRevealDone: selectorIntroRevealDone(),
            comboTotal: selectorComboTotal(),
            canEscape: selectorCanEscape(),
            submenuPreview: selectorSubmenuPreview(
                scene, turnOwner)
        };
        var reused = fieldObjectReuse(
            _fieldCache.presentation, candidate);
        return {
            presentation: reused || fieldObjectStore(
                _fieldCache.presentation, candidate),
            rankedBattlers: rankedBattlers
        };
    }

    function selectBattlePresentation(scene) {
        var frame = selectorFrameCount();
        if (!scene || frame === null) {
            return buildBattlePresentation(scene, {
                identities: [],
                facts: []
            }, null).presentation;
        }
        if (selectorCacheIsValid(scene, frame)) {
            if (_selectorCache.presentation) {
                return _selectorCache.presentation;
            }
        } else {
            selectorCacheBegin(scene, frame);
        }
        var built = buildBattlePresentation(scene, {
            identities: _selectorCache.battlerIdentities,
            facts: _selectorCache.battlerFacts
        }, _selectorCache.rankedBattlers);
        _selectorCache.rankedBattlers = built.rankedBattlers;
        _selectorCache.presentation = built.presentation;
        return built.presentation;
    }

    function selectorBattlerPresentation(battler) {
        var scene = selectorCurrentBattleScene();
        var frame = selectorFrameCount();
        if (!scene || frame === null) {
            return selectorBattlerFacts(battler);
        }
        if (!selectorCacheIsValid(scene, frame)) {
            selectorCacheBegin(scene, frame);
        }
        if (!_selectorCache.rankedBattlers) {
            _selectorCache.rankedBattlers =
                selectorRankedBattlers();
        }
        return selectorBattlerFacts(
            battler, _selectorCache.rankedBattlers, {
                identities: _selectorCache.battlerIdentities,
                facts: _selectorCache.battlerFacts
            });
    }

    function selectorIsBossPresentation(battler) {
        var scene = selectorCurrentBattleScene();
        var presentation = scene ?
            selectorCachedPresentation(scene) : null;
        if (presentation) {
            var lists = [presentation.party,
                presentation.battleParty, presentation.troop];
            for (var i = 0; i < lists.length; i++) {
                for (var j = 0; j < lists[i].length; j++) {
                    if (lists[i][j].battler === battler) {
                        return lists[i][j].isBoss;
                    }
                }
            }
        }
        return selectorIsBoss(battler);
    }

    function selectorFindBossPresentation() {
        var scene = selectorCurrentBattleScene();
        var presentation = scene ?
            selectorCachedPresentation(scene) : null;
        return presentation ? presentation.boss.battler :
            selectorFindBoss();
    }

    function selectorBossPresentation(scene) {
        var presentation = scene ?
            selectorCachedPresentation(scene) : null;
        if (presentation) return presentation.boss;
        var frame = selectorFrameCount();
        if (scene && frame !== null &&
                selectorCacheIsValid(scene, frame)) {
            if (!_selectorCache.rankedBattlers) {
                _selectorCache.rankedBattlers =
                    selectorRankedBattlers();
            }
            return selectorBossFacts(
                scene, _selectorCache.rankedBattlers, {
                    identities: _selectorCache.battlerIdentities,
                    facts: _selectorCache.battlerFacts
                });
        }
        return selectorBossFacts(scene);
    }

    function selectorPartyTpPresentation() {
        var scene = selectorCurrentBattleScene();
        var presentation = scene ?
            selectorCachedPresentation(scene) : null;
        return presentation ? presentation.partyTp :
            selectorPartyTpFacts();
    }

    function selectorPartyMembersPresentation() {
        var scene = selectorCurrentBattleScene();
        var presentation = scene ?
            selectorCachedPresentation(scene) : null;
        return presentation ? presentation.partyMembers.slice() :
            selectorPartyMembersCached().slice();
    }

    function selectorBattleMembersPresentation() {
        var scene = selectorCurrentBattleScene();
        var presentation = scene ?
            selectorCachedPresentation(scene) : null;
        return presentation ? presentation.battleMembers.slice() :
            selectorBattleMembersCached().slice();
    }

    function selectorTroopMembersPresentation() {
        var scene = selectorCurrentBattleScene();
        var presentation = scene ?
            selectorCachedPresentation(scene) : null;
        return presentation ? presentation.troopMembers.slice() :
            selectorTroopMembersCached().slice();
    }

    function selectorIsParticipant(dimming, battler) {
        return !!(dimming && dimming.active && battler &&
            dimming.participants.indexOf(battler) >= 0);
    }

    // Input intent boundary: presentation plugins report what the
    // player asked for, never which Scene_Battle fields to mutate.
    // Stale or malformed intents return false and leave state alone.
    // Valid intents route to the established execution hooks, whose
    // behavior (costs, audio, animation, queue insertion) is
    // unchanged by this phase.
    function dispatchBattleInputIntentInternal(scene, intent) {
        if (!scene || !intent || typeof intent.type !== 'string') {
            return false;
        }
        var presentation = selectBattlePresentation(scene);
        var targetSelection = presentation.targetSelection;

        if (intent.type === 'command') {
            if (!presentation.commandAvailable) return false;
            if (intent.command === 'attack' &&
                    typeof scene.onCommandAttack === 'function') {
                scene.onCommandAttack();
                return true;
            }
            if (intent.command === 'escape' &&
                    typeof scene.onCommandEscape === 'function') {
                scene.onCommandEscape();
                return true;
            }
            if ((intent.command === 'magic' ||
                    intent.command === 'special' ||
                    intent.command === 'items') &&
                    typeof scene.onCommandSubmenu === 'function') {
                scene.onCommandSubmenu(intent.command);
                return true;
            }
            if (intent.command === 'cancel' &&
                    typeof scene.onCommandCancel === 'function') {
                scene.onCommandCancel();
                return true;
            }
            return false;
        }

        if (intent.type === 'submenu_select') {
            if (!presentation.commandAvailable ||
                    !isFinite(intent.id) || intent.id <= 0 ||
                    Math.floor(intent.id) !== intent.id) {
                return false;
            }
            if (intent.mode === 'item' && intent.entryType === 'item' &&
                    typeof scene.onItemSelected === 'function') {
                scene.onItemSelected(intent.id);
                return true;
            }
            if (intent.mode === 'special' &&
                    intent.entryType === 'skill' &&
                    typeof scene.onSpecialSkillSelected === 'function') {
                scene.onSpecialSkillSelected(intent.id);
                return true;
            }
            if (intent.mode === 'magic' &&
                    intent.entryType === 'skill' &&
                    typeof scene.onMagicSkillSelected === 'function') {
                scene.onMagicSkillSelected(intent.id);
                return true;
            }
            return false;
        }

        if (intent.type === 'submenu_cancel') {
            if (!presentation.commandAvailable) return false;
            if (presentation.phase === 'turn_queue' &&
                    typeof scene.onTurnQueueSubmenuCancelled ===
                        'function') {
                scene.onTurnQueueSubmenuCancelled();
                return true;
            }
            if (typeof scene.openCommandMenu === 'function') {
                scene.openCommandMenu();
                return true;
            }
            if (scene._commandWindow) {
                scene._commandWindow.open();
                scene._commandWindow.activate();
                return true;
            }
            return false;
        }

        if (intent.type === 'target_move') {
            if (!targetSelection.canMove ||
                    (intent.delta !== -1 && intent.delta !== 1) ||
                    typeof scene._moveTargetCursor !== 'function') {
                return false;
            }
            scene._moveTargetCursor(intent.delta);
            return true;
        }

        if (intent.type === 'target_hover' ||
                intent.type === 'target_click') {
            if (!targetSelection.active || !isFinite(intent.index) ||
                    Math.floor(intent.index) !== intent.index ||
                    intent.index < 0 ||
                    intent.index >= targetSelection.pool.length) {
                return false;
            }
            if (intent.type === 'target_click' &&
                    (targetSelection.allMode ||
                     targetSelection.selectedIndex === intent.index)) {
                if (!targetSelection.canConfirm ||
                        typeof scene._confirmTargetSelection !==
                            'function') {
                    return false;
                }
                scene._confirmTargetSelection();
                return true;
            }
            if (targetSelection.allMode ||
                    targetSelection.selectedIndex === intent.index ||
                    typeof scene._setTargetSelectionIndex !==
                        'function') {
                return false;
            }
            scene._setTargetSelectionIndex(intent.index);
            return true;
        }

        if (intent.type === 'target_confirm') {
            if (!targetSelection.canConfirm ||
                    typeof scene._confirmTargetSelection !== 'function') {
                return false;
            }
            scene._confirmTargetSelection();
            return true;
        }

        if (intent.type === 'target_cancel') {
            if (!targetSelection.canCancel ||
                    typeof scene._cancelTargetSelection !== 'function') {
                return false;
            }
            scene._cancelTargetSelection(!!intent.fromTouch);
            return true;
        }

        return false;
    }

    function dispatchBattleInputIntent(scene, intent) {
        // Validation must never consume a snapshot taken before an
        // earlier same-frame mutation, and consumers after the
        // hook must not reuse the pre-intent snapshot.
        invalidateBattlePresentationCache();
        observeBattleState(scene, 'input_before',
            intent && intent.type);
        try {
            return dispatchBattleInputIntentInternal(scene, intent);
        } finally {
            observeBattleState(scene, 'input_after',
                intent && intent.type);
            invalidateBattlePresentationCache();
        }
    }

    var BattlePresentationSelector = Object.freeze({
        select: selectBattlePresentation,
        dimming: selectBattleDimming,
        enemyGauge: selectorEnemyGauge,
        battler: selectorBattlerPresentation,
        isBoss: selectorIsBossPresentation,
        findBoss: selectorFindBossPresentation,
        boss: selectorBossPresentation,
        partyTp: selectorPartyTpPresentation,
        partyMembers: selectorPartyMembersPresentation,
        battleMembers: selectorBattleMembersPresentation,
        troopMembers: selectorTroopMembersPresentation,
        isParticipant: selectorIsParticipant,
        invalidateCache: invalidateBattlePresentationCache,
        flushFieldCache: flushBattlePresentationFieldCache,
        fieldCacheStats: fieldCacheStats,
        invalidateQueueRank: markQueueRankDirty,
        queueRankCacheStats: queueRankCacheStats,
        previewCacheStats: previewCacheStats,
        dispatchInputIntent: dispatchBattleInputIntent
    });
    window.BattlePresentationSelector = BattlePresentationSelector;

    window.Scene_Battle = Scene_Battle;
    window.BattleStateMachine = BattleStateMachine;
    window.BattleCTB = BattleCTB;
    window.BattleField = BattleField;
    window.Sprite_ChargeGauge = Sprite_ChargeGauge;
    window.Sprite_BattlerSV = Sprite_BattlerSV;

    var engineApi = {
        forceStyle: null,
        ELEMENT_GRADIENTS: ELEMENT_GRADIENTS,
        SPECIAL_GRADIENT: SPECIAL_GRADIENT,
        SPECIAL_GRAD_ROT_SPEED: SPECIAL_GRAD_ROT_SPEED,
        MAX_ACTION_WAIT_FRAMES: MAX_ACTION_WAIT_FRAMES,
        ANNOUNCEMENT_FRAMES: ANNOUNCEMENT_FRAMES,
        MAGICAL_POST_CAST_EXTRA_DELAY: MAGICAL_POST_CAST_EXTRA_DELAY,
        ENABLE_ANIM_PARTICLES: ENABLE_ANIM_PARTICLES,
        ANIM_PARTICLE_DEBUG: ANIM_PARTICLE_DEBUG,
        ANIM_ID_PARTICLE_PRESETS: ANIM_ID_PARTICLE_PRESETS,
        ELEMENT_PARTICLE_PRESETS: ELEMENT_PARTICLE_PRESETS,
        getSkillElement: getSkillElement,
        getItemElement: getItemElement,
        getSkillElements: getSkillElements,
        getItemElements: getItemElements,
        getObjectElements: getObjectElements,
        parseNoteElements: parseNoteElements,
        ELEMENT_IDS: ELEMENT_IDS,
        getBattlerAttackElement: getBattlerAttackElement,
        isSpecialSkill: isSpecialSkill,
        getActionScope: getActionScope,
        isAllTargetScope: isAllTargetScope,
        isAllyTargetScope: isAllyTargetScope,
        getActionCategory: getActionCategory,
        pixieActionPreset: pixieActionPreset,
        getActionAnimationId: getActionAnimationId,
        getAnimationFrameStep: getAnimationFrameStep,
        getSkillTpCost: getSkillTpCost,
        resolveBasicAttackSkillId: resolveBasicAttackSkillId,
        getBasicAttackSkill: getBasicAttackSkill,
        isBasicAttackEnabled: isBasicAttackEnabled,
        makeBasicAttackAction: makeBasicAttackAction,
        isSkillEnabledInBattle: isSkillEnabledInBattle,
        skillScopeHasTargets: skillScopeHasTargets,
        rollDamageStyle: rollDamageStyle,
        styleMultiplier: styleMultiplier,
        getCounterStanceForBattler: getCounterStanceForBattler,
        queueRank: battleHudQueueRank,
        queueRankCacheStats: queueRankCacheStats,
        previewCacheStats: previewCacheStats,
        noteCacheStats: noteCacheStats,
        invalidateNoteCache: invalidateNoteCache,
        rosterCacheStats: rosterCacheStats,
        battleMembersRef: battleMembersRef,
        troopMembersRef: troopMembersRef,
        paramSignatureInto: battlerParamSignatureInto,
        signatureEquals: signatureEquals,
        staticFactCacheStats: staticFactCacheStats,
        invalidateStaticBattlerFacts:
            invalidateStaticBattlerFacts,
        isBossBattler: selectorIsBoss,
        hasCounterAuraStance: hasCounterAuraStance,
        hasStunStatus: hasStunStatus,
        reconciliationSignatureInto:
            reconciliationSignatureInto,
        presentationSelector: BattlePresentationSelector,
        selectPresentation: selectBattlePresentation,
        selectDimming: selectBattleDimming,
        selectEnemyGauge: selectorEnemyGauge,
        invalidatePresentationCache:
            invalidateBattlePresentationCache,
        flushPresentationFieldCache:
            flushBattlePresentationFieldCache,
        presentationFieldCacheStats: fieldCacheStats,
        dispatchInputIntent: dispatchBattleInputIntent,
        stateMachine: BattleStateMachine,
        observeBattleState: observeBattleState
    };

    window.BattleEngine = engineApi;
})();