/*:
 * @plugindesc v1.5.1 PixieBattle: untargetable fourth party member, hidden CTB gauge, PixieAI database skills, charge dots, glow/glitter, defeat/victory mote sequences.
 * @author
 *
 *
 * @help
 * PixieBattle.js
 * ==============
 * Phase 04 battle presence. Load after PixieCore, PixieAI and PixieMap;
 * BattleEngine supplies the formation slot (PARTY_FORMATIONS.pixie,
 * adjust Pixie's battle position there), CTB roster entry, action
 * execution, announcement banner and database animation/particles.
 *
 * Pixie is a pseudo-battler, never a $gameParty battle member:
 *   - cannot be targeted by allies or enemies (target pools,
 *     all-target scopes and counters never include Pixie);
 *   - no HP/DEF/MP, cannot die, no party status panel;
 *   - ATK/AGI/LUK and secondary xparam/sparam rates (hit, cri,
 *     etc.) are the simple average of the other party battle
 *     members; AGI drives Pixie's internal CTB charge
 *     (no visible action gauge, no upcoming-turn diamond,
 *     no snake highlight);
 *   - one AI action per Pixie turn by PixieCore priority
 *     (tier weight + charge x2, tie water > earth > fire,
 *     anti-repeat unless no other valid action is available), then
 *     executed immediately as the database skill chosen by
 *     PixieAI (highest unlocked
 *     tier first: fire 33/36/39, water 34/37/40, earth
 *     35/38/41; restriction/cooldown/target failure falls back
 *     to the previous tier) with its full animation, particles,
 *     audio and note-tag hookups ($magical, $fx, presets,
 *     $multihit).
 *   - database MP cost is not deducted: it is the per-ability
 *     cooldown in pixie turns (1 MP = 1 unavailable turn),
 *     counting from the next Pixie turn after use. Every
 *     unlocked ability with a cooldown starts the battle on a
 *     1-turn cooldown. No valid elemental ability (including
 *     zero allocation after Reset) produces default skill 32,
 *     targeted at the lowest-current-MP living party member
 *     (random tie); if that is also invalid, a no-effect
 *     mote sparkle. Charge is gained only by an element with a
 *     valid off-cooldown ability that priority passed over for
 *     another element; cooldown/invalid elements and fallback
 *     turns grant no elemental charge.
 *   - charge empowers the action by +100% per charge
 *     (multiplier 1 + charge) on damage/heal/revive amounts;
 *     status effects instead gain +1 duration turn per charge
 *     (note tags, database states, buffs/debuffs, counterstance;
 *     e.g. $haste:1 at 2 charges lasts 3 turns). Charge dots burn in a triangle
 *     around the sprite (water top, earth left, fire right),
 *     one dot per element, brighter/larger/faster with charge;
 *     no charge, no dot. Dots follow the battler sprite.
 *
 * Sprite sheet contract is PixieMap's: img/characters/pixie.png
 * and pixie_<element>.png, 48x48 cells, 8x5 (384x240), with
 * 8 frames in every row. Battle always uses row 4 (east);
 * skill presentation is carried by particle dash animations,
 * not elemental sprite rows. With no allocated points the
 * base pixie sheet is used. Former Pixie sheets are not
 * accepted. Missing art falls back to a procedural four-wing
 * pixie tinted by dominant element.
 *
 * Casting motion is tag-authoritative:
 *   $pixie_beneficial_dash (120f, impact 42f)
 *   $pixie_fire_dash       (120f, impact 42f)
 *   $pixie_revive          (378f, revive 294f)
 *   $pixie_chain_heal      (42f first arrival, then 8f zaps
 *                           every 20f; reform/settle 48f
 *                           after a 30f residue delay)
 *   $pixie_prismatic_barrage (126f; white major orb splits
 *                           into red/blue/green minor orbs,
 *                           missile launches 24/42/60f,
 *                           impacts 42/60/78f)
 * Beneficial/chain/revive: Pixie backs away facing opposite
 * the first target, shoots rapidly to it leaving a long
 * element-colored tail, bursts in a small element explosion,
 * waits as residue, then reforms from a mote at her original
 * position. Fire dash instead transforms her at home into
 * the prismatic missile, which launches at 24f and impacts
 * at 42f before she reforms at home.
 * Chain heal instead zaps from each healed ally to the next
 * living non-full ally in ascending current-HP order, never
 * repeating and skipping dead/full-HP allies; a soft water
 * connection remains until the next jump, then fades. Each
 * heal uses the skill formula and lands on arrival.
 * Element presentation auto-reads Pixie's selected element;
 * $element:<name> overrides it. Fallback skill 32 is neutral
 * unless overridden. Untagged Pixie skills use only their
 * database animation. Water HP healing is skipped while
 * every ally is at full HP. Targeting: water/earth
 * lowest-HP party member, fire lowest-HP troop member,
 * default skill 32 lowest-current-MP party member (random
 * tie); Pixie never targets herself. Pixie has no
 * fake-thinking delay and no target lines; both telegraphs
 * are troop-exclusive.
 *
 * Glow/glitter: the original circular element glow is
 * retained. One tiny 1px white-centered element glitter
 * mote falls every 12f for 45f, drifting outward with sway,
 * including during dash and casting sequences.
 *
 * Battle end: defeat waits 20f, then Pixie turns into a mote
 * and evaporates (pixie_mote_evaporate preset). Victory turns
 * Pixie into a mote that travels rightward in small arcs along
 * a strip slightly above screen middle, plays pixie_fireworks
 * once, and fades near the right edge. Escape evaporates fast.
 *
 * Script API:
 *   PixieBattle.battler() / isActive() / skillId(element, tier)
 *   PixieBattle.stats() average ATK/AGI/LUK diagnostic
 *   PixieBattle.state() diagnostic copy
 */

(function() {
    'use strict';

    if (typeof PixieCore === 'undefined') {
        throw new Error('PixieBattle requires PixieCore (load PixieCore.js first)');
    }
    if (typeof PixieAI === 'undefined') {
        throw new Error('PixieBattle requires PixieAI (load PixieAI.js first)');
    }

    var CELL = 48;
    var ROWS = { battleIdle: 4 };
    var SHEET_COLUMNS = 8;
    var SHEET_ROWS = 5;
    var FRAME_COUNT = 8;
    var FRAME_CYCLES = { battleIdle: 44 };
    var ELEMENT_COLORS = {
        none:  { main: '#94b0c2', light: '#f4f4f4', dark: '#566c86', tint: 0x94b0c2 },
        water: { main: '#41a6f6', light: '#73eff7', dark: '#3b5dc9', tint: 0x41a6f6 },
        earth: { main: '#38b764', light: '#a7f070', dark: '#257179', tint: 0x38b764 },
        fire:  { main: '#ef7d57', light: '#ffcd75', dark: '#b13e53', tint: 0xef7d57 }
    };
    // Triangle around the sprite body (root = feet anchor).
    var DOT_POS = {
        water: { x: 0, y: -72 },
        earth: { x: -36, y: -34 },
        fire:  { x: 36, y: -34 }
    };
    var GLITTER_MAX = 6;       // 45f life / 12f interval = 4 live
    var GLITTER_INTERVAL = 12;
    var GLITTER_LIFE = 45;
    var DEFEAT_WAIT_FRAMES = 20;
    var EVAPORATE_FRAMES = 84;
    var FIREWORKS_FRAMES = 150;

    function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
    function dominant() { return PixieCore.dominantElement() || 'none'; }

    // Roster reference (audit items 19/21): BattleEngine's
    // cached party roster avoids the stock battleMembers()
    // map/slice/filter on every Pixie query. Pixie is never a
    // party battle member; loops still skip her defensively.
    // The returned array is an internal reference: never
    // mutate or freeze it.
    function partyMembersRef() {
        if (typeof BattleEngine !== 'undefined' &&
                BattleEngine &&
                BattleEngine.battleMembersRef) {
            return BattleEngine.battleMembersRef();
        }
        if (typeof $gameParty === 'undefined' || !$gameParty ||
                !$gameParty.battleMembers) return [];
        return $gameParty.battleMembers();
    }
    function partyMemberCount() {
        var members = partyMembersRef();
        var count = 0;
        for (var i = 0; i < members.length; i++) {
            if (members[i] && !members[i]._isPixie) count++;
        }
        return count;
    }
    // Average cache: CTB reads Pixie AGI every charge frame,
    // which formerly filtered the party and re-ran every
    // member's trait chain per frame. Entries validate against
    // BattleEngine's scalar parameter signature per member
    // (level/class/database objects, paramPlus, buffs, states,
    // equipment trait objects, haste/slow, relic epochs), so
    // any AGI/ATK/LUK/rate input change recomputes next read.
    // Without BattleEngine's helper the average is computed
    // scalarly per read (standalone fallback).
    var _averageCache = {};
    var _averageScratch = [];
    var _averageMemberScratch = [];
    var _averageStats = { hits: 0, misses: 0 };
    function averageSignature(paramId) {
        if (typeof BattleEngine === 'undefined' ||
                !BattleEngine ||
                !BattleEngine.paramSignatureInto ||
                !BattleEngine.signatureEquals) {
            return null;
        }
        var members = partyMembersRef();
        var scratch = _averageScratch;
        scratch.length = 0;
        scratch.push(members, members.length);
        for (var i = 0; i < members.length; i++) {
            var member = members[i];
            if (!member || member._isPixie) {
                scratch.push(member || null);
                continue;
            }
            var memberSig = BattleEngine.paramSignatureInto(
                member, paramId, _averageMemberScratch);
            for (var j = 0; j < memberSig.length; j++) {
                scratch.push(memberSig[j]);
            }
        }
        return scratch;
    }
    function cachedAverage(key, paramId, compute) {
        var signature = averageSignature(paramId);
        if (!signature) return compute();
        var entry = _averageCache[key];
        if (entry && BattleEngine.signatureEquals(
                signature, entry.signature)) {
            _averageStats.hits++;
            return entry.value;
        }
        _averageStats.misses++;
        var value = compute();
        _averageCache[key] = {
            signature: signature.slice(),
            value: value
        };
        return value;
    }
    var STAT_PARAM_IDS = { atk: 2, agi: 6, luk: 7 };
    function averageStat(key) {
        return cachedAverage('stat:' + key,
            STAT_PARAM_IDS[key] || 0, function() {
                var members = partyMembersRef();
                var count = 0;
                var total = 0;
                for (var i = 0; i < members.length; i++) {
                    var member = members[i];
                    if (!member || member._isPixie) continue;
                    count++;
                    total += Number(member[key]) || 0;
                }
                if (!count) return 1;
                return Math.max(1, Math.round(total / count));
            });
    }
    // Secondary rates are trait-derived on real battlers. Pixie
    // has no actor/class/equipment trait objects, so inherited
    // xparam() returned 0 for hit/cri/etc.; BattleEngine then
    // classified every non-critical Pixie hit as a 0.75x graze.
    // Average the party's live rates like ATK/AGI/LUK instead.
    function averageRate(method, id, fallback) {
        var paramId = (method === 'xparam' ? 100 : 200) +
            (Number(id) || 0);
        return cachedAverage(method + ':' + id + ':' + fallback,
            paramId, function() {
                var members = partyMembersRef();
                var count = 0;
                var total = 0;
                for (var i = 0; i < members.length; i++) {
                    var member = members[i];
                    if (!member || member._isPixie) continue;
                    count++;
                    var value = member[method] ?
                        Number(member[method](id)) : NaN;
                    total += isFinite(value) ? value : fallback;
                }
                if (!count) return fallback;
                return total / count;
            });
    }
    // Speed epoch for BattleEngine CTB: increments only when
    // the validated AGI average value actually changes, so the
    // CTB charge rate stays cached across settled frames and
    // recomputes the frame after any member AGI input change.
    var _speedEpoch = 0;
    var _speedValue = null;
    function speedEpoch() {
        var agi = averageStat('agi');
        if (_speedValue !== agi) {
            _speedValue = agi;
            _speedEpoch++;
        }
        return _speedEpoch;
    }
    function anyAllyAlive() {
        var members = partyMembersRef();
        for (var i = 0; i < members.length; i++) {
            var member = members[i];
            if (member && !member._isPixie &&
                    member.isAlive && member.isAlive() &&
                    (!member.hasFled || !member.hasFled())) {
                return true;
            }
        }
        return false;
    }
    function isActive() {
        if (!PixieCore.isUnlocked()) return false;
        // One scalar pass proves both former conditions
        // (party non-empty, some ally alive) instead of two
        // filtered-array builds; isAlive() reaches here.
        var members = partyMembersRef();
        for (var i = 0; i < members.length; i++) {
            var member = members[i];
            if (!member || member._isPixie) continue;
            if (member.isAlive && member.isAlive() &&
                    (!member.hasFled || !member.hasFled())) {
                return true;
            }
        }
        return false;
    }

    //-----------------------------------------------------------------
    // Pseudo-battler. Inherits Game_BattlerBase result/trait plumbing;
    // every damage/death/state entry point is a no-op so Pixie can
    // never be hurt, killed, or statused even if a stray effect
    // resolves onto it.
    //-----------------------------------------------------------------
    function Game_PixieBattler() { this.initialize.apply(this, arguments); }
    Game_PixieBattler.prototype = Object.create(Game_BattlerBase.prototype);
    Game_PixieBattler.prototype.constructor = Game_PixieBattler;

    Game_PixieBattler.prototype.initialize = function() {
        Game_BattlerBase.prototype.initialize.call(this);
        this._isPixie = true;
        this._actorId = 0;
        this._hp = 1;
        this._mp = 0;
        this._tp = 0;
        this._charge = 0;
        this._fled = false;
        this._battleTurnCount = 0;
        this._itemUsedThisTurn = false;
    };
    Game_PixieBattler.prototype.isActor = function() { return true; };
    Game_PixieBattler.prototype.isEnemy = function() { return false; };
    Game_PixieBattler.prototype.isPixie = function() { return true; };
    Game_PixieBattler.prototype.actorId = function() { return 0; };
    Game_PixieBattler.prototype.index = function() {
        return partyMemberCount();
    };
    Game_PixieBattler.prototype.name = function() { return 'Pixie'; };
    Game_PixieBattler.prototype.battlerName = function() {
        return PixieCore.spriteName();
    };
    Game_PixieBattler.prototype.svRows = function() { return 5; };
    Game_PixieBattler.prototype.svCols = function() { return 8; };
    Game_PixieBattler.prototype.attackSkillId = function() {
        return PixieAI.skillId('fire', PixieCore.tier('fire')) ||
            PixieAI.FALLBACK_SKILL_ID;
    };
    Game_PixieBattler.prototype.friendsUnit = function() { return $gameParty; };
    Game_PixieBattler.prototype.opponentsUnit = function() { return $gameTroop; };
    // Param ids: 0 MHP, 1 MMP, 2 ATK, 3 DEF, 4 MAT, 5 MDF, 6 AGI, 7 LUK.
    // Only ATK/AGI/LUK exist, as the party average; the rest are 0.
    Game_PixieBattler.prototype.paramBase = function(paramId) {
        if (paramId === 2) return averageStat('atk');
        if (paramId === 6) return averageStat('agi');
        if (paramId === 7) return averageStat('luk');
        return 0;
    };
    Game_PixieBattler.prototype.param = function(paramId) {
        return this.paramBase(paramId);
    };
    Game_PixieBattler.prototype.xparam = function(xparamId) {
        return averageRate('xparam', xparamId, 0);
    };
    Game_PixieBattler.prototype.sparam = function(sparamId) {
        return averageRate('sparam', sparamId, 1);
    };
    Game_PixieBattler.prototype.isAlive = function() { return isActive(); };
    Game_PixieBattler.prototype.isDead = function() { return false; };
    Game_PixieBattler.prototype.isActiveCombatant = function() {
        return isActive() && !this._fled;
    };
    Game_PixieBattler.prototype.hasFled = function() { return !!this._fled; };
    Game_PixieBattler.prototype.hpRate = function() { return 1; };
    Game_PixieBattler.prototype.mpRate = function() { return 0; };
    Game_PixieBattler.prototype.gainHp = function() {};
    Game_PixieBattler.prototype.gainMp = function() {};
    Game_PixieBattler.prototype.gainTp = function() {};
    Game_PixieBattler.prototype.gainSilentTp = function() {};
    Game_PixieBattler.prototype.setHp = function() {
        if (this._hp !== 1) this._hp = 1;
    };
    Game_PixieBattler.prototype.setMp = function() {
        if (this._mp !== 0) this._mp = 0;
    };
    Game_PixieBattler.prototype.setTp = function() {
        if (this._tp !== 0) this._tp = 0;
    };
    Game_PixieBattler.prototype.refresh = function() {
        if (this._hp !== 1) this._hp = 1;
    };
    Game_PixieBattler.prototype.states = function() { return []; };
    Game_PixieBattler.prototype.isStateAffected = function() { return false; };
    Game_PixieBattler.prototype.addState = function() {};
    Game_PixieBattler.prototype.addNewState = function() {};
    Game_PixieBattler.prototype.removeState = function() {};
    Game_PixieBattler.prototype.clearStates = function() {};
    Game_PixieBattler.prototype.restriction = function() { return 0; };
    Game_PixieBattler.prototype.isGuard = function() { return false; };
    Game_PixieBattler.prototype.elementRate = function() { return 1; };
    Game_PixieBattler.prototype.attackElements = function() { return [0]; };
    Game_PixieBattler.prototype.attackStates = function() { return []; };
    Game_PixieBattler.prototype.attackStatesRate = function() { return 0; };
    Game_PixieBattler.prototype.canUse = function() { return true; };
    Game_PixieBattler.prototype.isUndead = function() { return false; };

    // Stock Game_Action identifies actor subjects by actorId and
    // enemy subjects by troop index. Pixie is neither (actorId 0),
    // so subject() resolved to troop member -1 and every database
    // formula threw inside evalDamageFormula, returned 0, and was
    // clamped to the 1-point minimum (charge then multiplied 1).
    // Retain the Pixie object directly as the action subject so
    // a.atk / a.agi / a.luk read the live party averages.
    if (typeof Game_Action !== 'undefined' && Game_Action.prototype) {
        var _PB_GameAction_setSubject =
            Game_Action.prototype.setSubject;
        Game_Action.prototype.setSubject = function(subject) {
            this._pixieSubject =
                subject && subject._isPixie ? subject : null;
            if (this._pixieSubject) {
                this._subjectActorId = 0;
                this._subjectEnemyIndex = -1;
                return;
            }
            return _PB_GameAction_setSubject.call(this, subject);
        };
        var _PB_GameAction_subject = Game_Action.prototype.subject;
        Game_Action.prototype.subject = function() {
            return this._pixieSubject ||
                _PB_GameAction_subject.call(this);
        };
    }

    var _battler = null;
    function battler() {
        if (!_battler) _battler = new Game_PixieBattler();
        return _battler;
    }

    //-----------------------------------------------------------------
    // Art resolution (same contract/fallback order as PixieMap).
    //-----------------------------------------------------------------
    var _bitmapCache = {};
    var _artCache = null;
    var _glowBitmaps = {};
    var _glitterBitmaps = {};
    var _dotBitmaps = {};
    function sheetBitmap(name) {
        if (!_bitmapCache[name]) {
            var bmp = Bitmap.load('img/characters/' +
                encodeURIComponent(name) + '.png');
            bmp.smooth = false;
            _bitmapCache[name] = bmp;
        }
        return _bitmapCache[name];
    }
    function bitmapUsable(bmp) {
        return !!(bmp && bmp.isReady && bmp.isReady() &&
            bmp.width > 0 && bmp.height > 0 &&
            !(bmp.isError && bmp.isError()));
    }
    function resolveArt() {
        var desired = PixieCore.spriteName();
        if (_artCache && _artCache.desired === desired &&
                bitmapUsable(_artCache.art.bitmap) &&
                _artCache.art.bitmap.width === _artCache.width &&
                _artCache.art.bitmap.height === _artCache.height) {
            if (_artCache.art.name === desired) return _artCache.art;
            // Base art may be cached while the desired variant is
            // still loading. Switch as soon as that variant becomes
            // usable, unless it is the rejected former sheet.
            var desiredBmp = sheetBitmap(desired);
            if (!bitmapUsable(desiredBmp) ||
                    (desiredBmp.width === 256 &&
                     desiredBmp.height === 288) ||
                    (desiredBmp.width === 192 &&
                     desiredBmp.height === 288)) {
                return _artCache.art;
            }
        }
        var names = [desired, 'pixie'];
        for (var i = 0; i < names.length; i++) {
            var bmp = sheetBitmap(names[i]);
            if (!bitmapUsable(bmp)) continue;
            // Former Pixie sheets are intentionally rejected
            // instead of being sliced as legacy MV art.
            if ((bmp.width === 256 && bmp.height === 288) ||
                    (bmp.width === 192 && bmp.height === 288)) {
                continue;
            }
            var kind = 'single';
            if (bmp.width === CELL * SHEET_COLUMNS &&
                    bmp.height === CELL * SHEET_ROWS) {
                kind = 'sheet';
            } else if (bmp.width % 3 === 0 && bmp.height % 4 === 0 &&
                    !(bmp.width === CELL && bmp.height === CELL)) {
                kind = 'legacy';
            }
            var art = { bitmap: bmp, name: names[i], kind: kind };
            _artCache = {
                desired: desired, art: art,
                width: bmp.width, height: bmp.height
            };
            return art;
        }
        _artCache = null;
        return null;
    }
    function glowBitmap(el, size) {
        var key = el + ':' + size;
        if (_glowBitmaps[key]) return _glowBitmaps[key];
        var bmp = new Bitmap(size, size);
        var ctx = bmp._context;
        var c = ELEMENT_COLORS[el] || ELEMENT_COLORS.water;
        var r = size / 2;
        var grad = ctx.createRadialGradient(r, r, 1, r, r, r - 1);
        grad.addColorStop(0, '#f4f4f4');
        grad.addColorStop(0.3, c.light);
        grad.addColorStop(0.65, c.main);
        grad.addColorStop(1, 'rgba(38,43,68,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, size, size);
        bmp._setDirty();
        _glowBitmaps[key] = bmp;
        return bmp;
    }

    // Glitter: exact 1px white core, element-colored edge
    // pixels, no halo. Cached per element.
    function glitterBitmap(el) {
        if (_glitterBitmaps[el]) return _glitterBitmaps[el];
        var bmp = new Bitmap(3, 3);
        var ctx = bmp._context;
        var c = ELEMENT_COLORS[el] || ELEMENT_COLORS.water;
        ctx.globalAlpha = 0.78;
        ctx.fillStyle = c.main;
        ctx.fillRect(1, 0, 1, 1);
        ctx.fillRect(0, 1, 1, 1);
        ctx.fillRect(2, 1, 1, 1);
        ctx.fillRect(1, 2, 1, 1);
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#f4f4f4';
        ctx.fillRect(1, 1, 1, 1);
        bmp._setDirty();
        _glitterBitmaps[el] = bmp;
        return bmp;
    }
    function dotBitmap(el) {
        if (_dotBitmaps[el]) return _dotBitmaps[el];
        var bmp = new Bitmap(20, 20);
        var ctx = bmp._context;
        var c = ELEMENT_COLORS[el] || ELEMENT_COLORS.water;
        var grad = ctx.createRadialGradient(10, 10, 0, 10, 10, 10);
        grad.addColorStop(0, '#f4f4f4');
        grad.addColorStop(0.35, c.light);
        grad.addColorStop(0.7, c.main);
        grad.addColorStop(1, 'rgba(38,43,68,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 20, 20);
        bmp._setDirty();
        _dotBitmaps[el] = bmp;
        return bmp;
    }
    function drawProcedural(bmp, el, frame, tick, action) {
        var ctx = bmp._context;
        var c = ELEMENT_COLORS[el] || ELEMENT_COLORS.water;
        var flap = Math.sin(tick * (action ? 0.9 : 0.55)) * 0.35;
        bmp.clear();
        ctx.save();
        ctx.translate(22, 24);
        ctx.lineWidth = 1;
        ctx.strokeStyle = c.dark;
        var wing;
        for (wing = -1; wing <= 1; wing += 2) {
            ctx.fillStyle = c.light;
            ctx.globalAlpha = 0.82;
            ctx.beginPath();
            ctx.ellipse(wing * 10, -6 - flap * 4, 11, 5,
                wing * (-0.55 - flap * 0.4), 0, Math.PI * 2);
            ctx.fill(); ctx.stroke();
            ctx.globalAlpha = 0.62;
            ctx.beginPath();
            ctx.ellipse(wing * 9, 4 + flap * 3, 9, 4,
                wing * (0.45 + flap * 0.3), 0, Math.PI * 2);
            ctx.fill(); ctx.stroke();
        }
        ctx.globalAlpha = 1;
        ctx.fillStyle = c.main;
        ctx.beginPath();
        ctx.ellipse(0, 6, 6, 10, 0, 0, Math.PI * 2);
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#f4f4f4';
        ctx.beginPath();
        ctx.arc(2, -7, 7, 0, Math.PI * 2);
        ctx.fill(); ctx.stroke();
        ctx.strokeStyle = c.dark;
        ctx.beginPath();
        ctx.moveTo(-3, -13); ctx.lineTo(-6, -19);
        ctx.moveTo(3, -13); ctx.lineTo(6, -19);
        ctx.stroke();
        ctx.fillStyle = c.light;
        ctx.beginPath(); ctx.arc(-6, -19, 2, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(6, -19, 2, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#262b44';
        ctx.fillRect(4, -8, 2, 2);
        if (action) {
            ctx.fillStyle = c.light;
            ctx.beginPath();
            ctx.arc(13, 2 + Math.sin(tick * 0.9) * 2, 3.5, 0,
                Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();
        bmp._setDirty();
    }

    //-----------------------------------------------------------------
    // Sprite_PixieBattle. Root anchor = feet, like battler sprites,
    // so target lines, gauges and anchors resolve identically.
    // _frame is a 48x64 logical frame (hover body above feet).
    //-----------------------------------------------------------------
    function Sprite_PixieBattle() { this.initialize.apply(this, arguments); }
    Sprite_PixieBattle.prototype = Object.create(Sprite.prototype);
    Sprite_PixieBattle.prototype.constructor = Sprite_PixieBattle;

    Sprite_PixieBattle.prototype.initialize = function(pixieBattler, pos) {
        Sprite.prototype.initialize.call(this);
        this._battler = pixieBattler;
        this._isEnemy = false;
        this._isPixieSprite = true;
        this.anchor.x = 0.5;
        this.anchor.y = 1;
        this._frame = { x: 0, y: 0, width: 48, height: 64 };
        this.x = this._targetX = pos ? pos.x : 170;
        this.y = this._targetY = pos ? pos.y : 375;
        this._tick = Math.floor(Math.random() * 60);
        this._state = 'battleIdle';
        this._stateFrame = 0;
        this._currentState = 'idle';
        this._oneShotPlaying = false;
        this._flashTimer = 0;
        this._shakeTimer = 0;
        this._shakeDuration = 30;
        this._shakeIntensity = 6;
        this._shakeOffsetX = 0;
        this._shakeOffsetY = 0;
        this._dashOffsetX = 0;
        this._dashOffsetY = 0;
        this._dashPhase = null;
        this._dashTimer = 0;
        this._dashDuration = 1;
        this._dashFromX = 0;
        this._dashFromY = 0;
        this._dashGoalX = 0;
        this._dashGoalY = 0;
        this._recoilTimer = 0;
        this._recoilDuration = 18;
        this._recoilAmp = 0;
        this._recoilDir = 1;
        this._recoilOffsetX = 0;
        this._recoilOffsetY = 0;
        this._dimFactor = 1;
        this._endState = null;
        this._moteMode = 0; // 0 body, 1 evaporate, 2 fireworks
        this._moteFrame = 0;
        this._fireworkTimer = 0;
        this._fireworkIndex = 0;
        this._fireworkPlayed = false;
        this._castElement = null;
        this._castTimer = 0;
        this._castDuration = 1;
        this._castOffsetX = 0;
        this._castOffsetY = 0;
        this._castTargetX = 0;
        this._castTargetY = 0;
        this._castPreset = null;
        this._castChainPoints = null;
        this._castChainHitFrames = null;
        this._castFacing = 1;
        this._castBodyScale = 1;
        this._castBodyOpacity = 255;
        this._castMoteOpacity = 0;
        this._castMoteElement = null;
        this._glitterTimer = 0;
        this._glitter = [];

        this._shadow = new Sprite(glowBitmap('earth', 28));
        this._shadow.anchor.x = 0.5;
        this._shadow.anchor.y = 0.5;
        this._shadow.y = -2;
        this._shadow.scale.x = 1;
        this._shadow.scale.y = 0.32;
        this._shadow.opacity = 70;
        this._shadow.tint = 0x262b44;
        this.addChild(this._shadow);

        this._glow = new Sprite();
        this._glow.anchor.x = 0.5;
        this._glow.anchor.y = 0.5;
        this._glow.y = -34;
        this._glow.blendMode = 1;
        this.addChild(this._glow);

        this._body = new Sprite();
        this._body.anchor.x = 0.5;
        this._body.anchor.y = 1;
        this._body.y = -14;
        this._body.visible = false;
        this.addChild(this._body);

        this._fallback = new Sprite(new Bitmap(44, 48));
        this._fallback.anchor.x = 0.5;
        this._fallback.anchor.y = 1;
        this._fallback.y = -10;
        this.addChild(this._fallback);

        this._mote = new Sprite();
        this._mote.anchor.x = 0.5;
        this._mote.anchor.y = 0.5;
        this._mote.y = -34;
        this._mote.blendMode = 1;
        this._mote.visible = false;
        this.addChild(this._mote);

        // Fixed glitter pool. Motes store their spawn screen
        // position and counteract root motion each frame, so
        // they keep falling where shed during dash/casting.
        for (var g = 0; g < GLITTER_MAX; g++) {
            var mote = new Sprite();
            mote.anchor.x = 0.5;
            mote.anchor.y = 0.5;
            mote.blendMode = 1;
            mote.visible = false;
            mote._age = GLITTER_LIFE;
            mote._spawnX = 0;
            mote._spawnY = 0;
            mote._vx = 0;
            mote._vy = 0;
            mote._phase = 0;
            this.addChild(mote);
            this._glitter.push(mote);
        }

        // Charge dots: one per element, triangle around the body.
        this._dots = {};
        var elements = ['water', 'earth', 'fire'];
        for (var i = 0; i < elements.length; i++) {
            var el = elements[i];
            var dot = new Sprite(dotBitmap(el));
            dot.anchor.x = 0.5;
            dot.anchor.y = 0.5;
            dot.x = DOT_POS[el].x;
            dot.y = DOT_POS[el].y;
            dot.blendMode = 1;
            dot.visible = false;
            dot._embers = [];
            for (var e = 0; e < 3; e++) {
                var ember = new Sprite(dotBitmap(el));
                ember.anchor.x = 0.5;
                ember.anchor.y = 0.5;
                ember.blendMode = 1;
                ember.visible = false;
                ember._life = 0;
                ember._maxLife = 1;
                ember._vx = 0;
                ember._vy = 0;
                dot.addChild(ember);
                dot._embers.push(ember);
            }
            this.addChild(dot);
            this._dots[el] = dot;
        }
    };

    Sprite_PixieBattle.prototype._isLegacySheet = function() { return true; };
    Sprite_PixieBattle.prototype.flashDamage = function() {
        this._flashTimer = 15;
    };
    Sprite_PixieBattle.prototype.shakeDamage = function(intensity, duration) {
        this._shakeIntensity = intensity != null ? intensity : 6;
        this._shakeDuration = duration != null ? duration : 30;
        this._shakeTimer = this._shakeDuration;
    };
    Sprite_PixieBattle.prototype.recoilDamage = function(dir, amp, duration) {
        this._recoilDir = Number(dir) < 0 ? -1 : 1;
        this._recoilAmp = Math.max(0, Number(amp) || 0);
        this._recoilDuration = Math.max(8, Math.round(Number(duration) || 18));
        this._recoilTimer = this._recoilDuration;
    };
    Sprite_PixieBattle.prototype.hideForFlee = function() {
        this.visible = false;
        this.opacity = 0;
    };
    Sprite_PixieBattle.prototype.reviveFromDeath = function() {
        this.visible = true;
        this.opacity = 255;
    };
    Sprite_PixieBattle.prototype.playState = function(stateName) {
        if (stateName === 'victory' || stateName === 'escape') return;
        if (ROWS[stateName] != null) this.setActionState(stateName);
    };
    Sprite_PixieBattle.prototype.setActionState = function(element) {
        // Battle sprite remains on the east row for every skill;
        // elemental presentation is particle/dash motion only.
        this._state = 'battleIdle';
        this._stateFrame = 0;
        this._currentState = element || 'idle';
        this._oneShotPlaying = false;
    };
    Sprite_PixieBattle.prototype.setIdleState = function() {
        this._state = 'battleIdle';
        this._currentState = 'idle';
        this._oneShotPlaying = false;
    };
    // BattleDashFX contract ($melee skills): fly to the stop goal
    // and back; charge dots ride the root.
    Sprite_PixieBattle.prototype.startBasicAttackDashOut = function(x, y, frames) {
        this._dashPhase = 'dash_out';
        this._dashTimer = 0;
        this._dashDuration = Math.max(1, frames || 18);
        this._dashFromX = this._targetX + this._dashOffsetX;
        this._dashFromY = this._targetY + this._dashOffsetY;
        this._dashGoalX = x;
        this._dashGoalY = y;
    };
    Sprite_PixieBattle.prototype.setBasicAttackAtGoal = function(x, y) {
        this._dashPhase = 'at_goal';
        this._dashOffsetX = x - this._targetX;
        this._dashOffsetY = y - this._targetY;
    };
    Sprite_PixieBattle.prototype.startBasicAttackDashReturn = function(frames) {
        this._dashPhase = 'dash_return';
        this._dashTimer = 0;
        this._dashDuration = Math.max(1, frames || 18);
        this._dashFromX = this._targetX + this._dashOffsetX;
        this._dashFromY = this._targetY + this._dashOffsetY;
        this._dashGoalX = this._targetX;
        this._dashGoalY = this._targetY;
    };
    Sprite_PixieBattle.prototype.cancelBasicAttackAnim = function() {
        this._dashPhase = null;
        this._dashOffsetX = 0;
        this._dashOffsetY = 0;
        this._castElement = null;
        this._castTimer = 0;
        this._castOffsetX = 0;
        this._castOffsetY = 0;
        this._castFacing = 1;
        this._castBodyScale = 1;
        this._castBodyOpacity = 255;
        this._castMoteOpacity = 0;
        this._castMoteElement = null;
        this._castPreset = null;
        this._castChainPoints = null;
        this._castChainHitFrames = null;
        this.setIdleState();
    };
    // Casting motion, independent of dash offsets so charge dots
    // and anchors ride the root. Tagged dash presets share the
    // 120f clock, impact 42f. Beneficial: back away facing
    // opposite the target (0-22f), shoot to the target
    // (22-42f), explosion residue delay (42-72f), reform at
    // home (72-102f), settle (102-120f). Fire dash stays home,
    // collapses into the missile orb (0-20f), launches the
    // prismatic missile at 24f, and reforms on the same
    // 72-102f clock. Chain heal keeps the beneficial dash and the
    // same 30f residue + 30f reform + 18f settle after its
    // last arrival, inserting 8f zaps every 20f between
    // arrivals (42/62/82f for three allies).
    Sprite_PixieBattle.prototype.startCastMotion = function(element,
            targetX, targetY, opts) {
        opts = opts || {};
        var preset = opts.preset ||
            (element === 'fire' ? 'pixie_fire_dash' :
            'pixie_beneficial_dash');
        if (element !== 'water' && element !== 'earth' &&
                element !== 'fire' && element !== 'none') {
            element = preset === 'pixie_revive' ? 'earth' :
                preset === 'pixie_chain_heal' ? 'water' :
                preset === 'pixie_fire_dash' ||
                preset === 'pixie_prismatic_barrage' ?
                'fire' : 'none';
        }
        this._castElement = element;
        this._castPreset = preset;
        this._castTimer = 0;
        this._castChainPoints = preset === 'pixie_chain_heal' &&
            Array.isArray(opts.chainPoints) ?
            opts.chainPoints.slice() : null;
        this._castChainHitFrames =
            preset === 'pixie_chain_heal' &&
            Array.isArray(opts.chainHitFrames) ?
            opts.chainHitFrames.slice() : null;
        var lastHit = this._castChainHitFrames &&
            this._castChainHitFrames.length ?
            this._castChainHitFrames[
                this._castChainHitFrames.length - 1] : 42;
        this._castDuration = preset === 'pixie_revive' ? 378 :
            preset === 'pixie_prismatic_barrage' ? 126 :
            Math.max(120, lastHit + 78);
        this._castOffsetX = 0;
        this._castOffsetY = 0;
        this._castTargetX = Number(targetX != null ? targetX :
            this._targetX);
        this._castTargetY = Number(targetY != null ? targetY :
            this._targetY);
        this._castFacing = 1;
        this._castBodyScale = 1;
        this._castBodyOpacity = 255;
        this._castMoteOpacity = 0;
        this._castMoteElement = element;
        if (window.ParticlePresets) {
            var presetOpts = {
                space: 'screen', element: element,
                targetX: this._castTargetX,
                targetY: this._castTargetY - 34
            };
            if (preset === 'pixie_revive' &&
                    isFinite(Number(opts.targetPlantBaseY))) {
                presetOpts.targetPlantBaseY =
                    Number(opts.targetPlantBaseY);
            }
            if (preset === 'pixie_prismatic_barrage') {
                presetOpts.orbOnly = true;
                if (Array.isArray(opts.elements)) {
                    presetOpts.elements = opts.elements.slice();
                }
            }
            if (this._castChainPoints) {
                presetOpts.targets = this._castChainPoints;
                presetOpts.hitFrames = this._castChainHitFrames;
            }
            ParticlePresets.spawn(preset,
                this._targetX, this._targetY - 34, presetOpts);
        }
        return this._castDuration;
    };
    Sprite_PixieBattle.prototype._updateCastMotion = function() {
        if (!this._castElement) {
            this._castOffsetX = 0;
            this._castOffsetY = 0;
            return;
        }
        this._castTimer++;
        var frame = this._castTimer;
        var fire = this._castPreset === 'pixie_fire_dash';
        var homeX = this._targetX, homeY = this._targetY;
        var goalX = this._castTargetX, goalY = this._castTargetY;
        var vx = goalX - homeX, vy = goalY - homeY;
        var vlen = Math.max(1, Math.sqrt(vx * vx + vy * vy));
        var ux = vx / vlen, uy = vy / vlen;
        var backX = homeX - ux * 30, backY = homeY - uy * 30 - 8;
        var chainPoints = this._castChainPoints;
        var chainHits = this._castChainHitFrames;
        var lastHit = chainHits && chainHits.length ?
            chainHits[chainHits.length - 1] : 42;
        var reformStart = this._castPreset === 'pixie_revive' ?
            330 : lastHit + 30;
        this._castBodyScale = 1;
        this._castBodyOpacity = 255;
        this._castMoteOpacity = 0;
        if (this._castPreset ===
                'pixie_prismatic_barrage') {
            this._castOffsetX = 0;
            this._castOffsetY =
                -Math.sin(Math.min(1, frame / 84) *
                    Math.PI) * 5;
            this._castFacing = 1;
            if (frame <= 18) {
                var collapseT = frame / 18;
                var collapseE = collapseT * collapseT *
                    (3 - 2 * collapseT);
                this._castBodyScale =
                    1 - collapseE * 0.88;
                this._castBodyOpacity = Math.round(
                    255 * (1 - collapseE));
            } else if (frame <= 84) {
                this._castBodyScale = 0.12;
                this._castBodyOpacity = 0;
            } else if (frame <= 114) {
                var reformT = (frame - 84) / 30;
                var reformE = reformT * reformT *
                    (3 - 2 * reformT);
                this._castOffsetY =
                    -Math.sin(reformT * Math.PI) * 10;
                this._castBodyScale =
                    0.18 + reformE * 0.82;
                this._castBodyOpacity =
                    Math.round(255 * reformE);
            } else {
                var settleT = (frame - 114) / 12;
                this._castOffsetY =
                    -Math.sin(settleT * Math.PI) * 4 *
                    (1 - settleT);
            }
        } else if (fire && frame <= 72) {
            // Fire dash: stationary transformation into the
            // prismatic missile. Body collapses into the orb
            // by 20f, missile launches at 24f and impacts at
            // 42f; body stays hidden until the shared reform
            // branch below (72-102f).
            this._castOffsetX = 0;
            this._castOffsetY = 0;
            this._castFacing = ux >= 0 ? 1 : -1;
            if (frame <= 20) {
                var fireCollapseT = frame / 20;
                var fireCollapseE = fireCollapseT *
                    fireCollapseT *
                    (3 - 2 * fireCollapseT);
                this._castBodyScale =
                    1 - fireCollapseE * 0.88;
                this._castBodyOpacity = Math.round(
                    255 * (1 - fireCollapseE));
            } else {
                this._castBodyScale = 0.12;
                this._castBodyOpacity = 0;
            }
            this._castMoteOpacity = 0;
        } else if (frame <= 22) {
            // Backtrack, facing opposite the target.
            var bt = frame / 22;
            var be = 1 - Math.pow(1 - bt, 3);
            this._castOffsetX = (backX - homeX) * be;
            this._castOffsetY = (backY - homeY) * be -
                Math.sin(bt * Math.PI) * 6;
            this._castFacing = ux >= 0 ? -1 : 1;
            this._castBodyScale = 1 - bt * 0.08;
        } else if (frame <= 42) {
            // Rapid shot to the first target, facing travel.
            var st = (frame - 22) / 20;
            var se = st * st * (3 - 2 * st);
            se = Math.pow(se, 0.72);
            this._castOffsetX = (backX - homeX) +
                (goalX - backX) * se;
            this._castOffsetY = (backY - homeY) +
                (goalY - backY) * se -
                Math.sin(st * Math.PI) * 24;
            this._castFacing = ux >= 0 ? 1 : -1;
            this._castBodyScale =
                1 + Math.sin(st * Math.PI) * 0.18;
        } else if (frame <= reformStart) {
            // Residue at the current arrival, interrupted by
            // 8f lightning zaps to each next chain ally. The
            // body stays collapsed; the mote is the travelling
            // core and the preset draws tail + soft connection.
            var currentX = goalX, currentY = goalY;
            var zapFrom = null, zapTo = null, zapT = 0;
            if (chainPoints && chainHits) {
                for (var ci = 0; ci < chainPoints.length; ci++) {
                    if (frame >= chainHits[ci]) {
                        currentX = chainPoints[ci].x;
                        currentY = chainPoints[ci].y + 34;
                    }
                    if (ci > 0 && frame > chainHits[ci] - 8 &&
                            frame <= chainHits[ci]) {
                        zapFrom = chainPoints[ci - 1];
                        zapTo = chainPoints[ci];
                        zapT = (frame - (chainHits[ci] - 8)) / 8;
                    }
                }
            }
            if (zapFrom && zapTo) {
                var ze = zapT * zapT * (3 - 2 * zapT);
                var zdx = zapTo.x - zapFrom.x;
                var zdy = zapTo.y - zapFrom.y;
                var zlen = Math.max(1,
                    Math.sqrt(zdx * zdx + zdy * zdy));
                var jag = Math.sin(zapT * Math.PI * 3) * 7 *
                    Math.sin(zapT * Math.PI);
                currentX = zapFrom.x + zdx * ze -
                    zdy / zlen * jag;
                currentY = zapFrom.y + zdy * ze +
                    zdx / zlen * jag + 34 -
                    Math.sin(zapT * Math.PI) * 12;
                this._castFacing = zdx >= 0 ? 1 : -1;
                this._castMoteOpacity = 255;
            } else {
                this._castFacing = ux >= 0 ? 1 : -1;
                this._castMoteOpacity =
                    frame < reformStart - 10 ? 255 :
                    Math.round(255 *
                        (reformStart - frame) / 10);
            }
            this._castOffsetX = currentX - homeX;
            this._castOffsetY = currentY - homeY;
            this._castBodyScale = 0.12;
            this._castBodyOpacity = 0;
        } else if (frame <= reformStart + 30) {
            // Reform from a mote at the original position,
            // exactly the beneficial-dash reform duration.
            var rt = (frame - reformStart) / 30;
            var re = rt * rt * (3 - 2 * rt);
            this._castOffsetX = 0;
            this._castOffsetY = -Math.sin(rt * Math.PI) * 10;
            this._castFacing = 1;
            this._castBodyScale = 0.18 + re * 0.82;
            this._castBodyOpacity = Math.round(255 * re);
            this._castMoteOpacity = Math.round(255 * (1 - re));
        } else {
            var tt = (frame - reformStart - 30) / 18;
            this._castOffsetX = 0;
            this._castOffsetY =
                -Math.sin(tt * Math.PI) * 4 * (1 - tt);
            this._castFacing = 1;
        }
        if (frame >= this._castDuration) {
            this._castElement = null;
            this._castPreset = null;
            this._castChainPoints = null;
            this._castChainHitFrames = null;
            this._castTimer = 0;
            this._castOffsetX = 0;
            this._castOffsetY = 0;
            this._castFacing = 1;
            this._castBodyScale = 1;
            this._castBodyOpacity = 255;
            this._castMoteOpacity = 0;
            this._castMoteElement = null;
        }
    };
    Sprite_PixieBattle.prototype._updateDash = function() {
        if (this._dashPhase !== 'dash_out' &&
                this._dashPhase !== 'dash_return') return;
        this._dashTimer++;
        var t = clamp(this._dashTimer / this._dashDuration, 0, 1);
        var e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
        var x = this._dashFromX + (this._dashGoalX - this._dashFromX) * e;
        var y = this._dashFromY + (this._dashGoalY - this._dashFromY) * e -
            Math.sin(t * Math.PI) * 14;
        this._dashOffsetX = x - this._targetX;
        this._dashOffsetY = y - this._targetY;
        if (t >= 1) {
            this._dashOffsetX = this._dashGoalX - this._targetX;
            this._dashOffsetY = this._dashGoalY - this._targetY;
            this._dashPhase = this._dashPhase === 'dash_out' ?
                'at_goal' : null;
        }
    };
    var DOT_ELEMENTS = ['water', 'earth', 'fire'];
    Sprite_PixieBattle.prototype._updateDots = function() {
        for (var i = 0; i < DOT_ELEMENTS.length; i++) {
            var el = DOT_ELEMENTS[i];
            var dot = this._dots[el];
            var charge = PixieCore.charge(el);
            var show = charge > 0 && this._moteMode === 0;
            if (dot.visible !== show) dot.visible = show;
            if (!show) continue;
            // Burning: flicker rate, size and brightness grow with
            // charge; embers rise off the dot.
            var flicker = 0.82 + 0.18 *
                Math.sin(this._tick * (0.35 + charge * 0.22) + i * 2.1) *
                Math.sin(this._tick * 0.13 + i);
            var base = charge >= 2 ? 1.25 : 0.85;
            var dotScale = base * flicker;
            if (dot.scale.x !== dotScale) {
                dot.scale.x = dotScale;
            }
            if (dot.scale.y !== dotScale) {
                dot.scale.y = dotScale;
            }
            var dotOpacity = Math.round(
                (charge >= 2 ? 255 : 185) * flicker);
            if (dot.opacity !== dotOpacity) {
                dot.opacity = dotOpacity;
            }
            var dotY = DOT_POS[el].y +
                Math.sin(this._tick * 0.07 + i * 2.1) * 2;
            if (dot.y !== dotY) dot.y = dotY;
            for (var e = 0; e < dot._embers.length; e++) {
                var ember = dot._embers[e];
                if (ember._life <= 0) {
                    if (Math.random() < 0.05 + charge * 0.05) {
                        ember._life = 0;
                        ember._maxLife = 16 + Math.random() * 14;
                        ember.x = (Math.random() - 0.5) * 6;
                        ember.y = 0;
                        ember._vx = (Math.random() - 0.5) * 0.35;
                        ember._vy = -0.45 - Math.random() * 0.4;
                        if (!ember.visible) ember.visible = true;
                    } else {
                        if (ember.visible) ember.visible = false;
                        continue;
                    }
                }
                ember._life++;
                ember.x += ember._vx;
                ember.y += ember._vy;
                var lt = ember._life / ember._maxLife;
                var emberScale = 0.32 * (1 - lt) + 0.05;
                if (ember.scale.x !== emberScale) {
                    ember.scale.x = emberScale;
                }
                if (ember.scale.y !== emberScale) {
                    ember.scale.y = emberScale;
                }
                var emberOpacity = Math.round(200 * (1 - lt));
                if (ember.opacity !== emberOpacity) {
                    ember.opacity = emberOpacity;
                }
                if (ember._life >= ember._maxLife) {
                    ember._life = 0;
                    if (ember.visible) ember.visible = false;
                }
            }
        }
    };
    Sprite_PixieBattle.prototype.startEndSequence = function(result) {
        // Battle-end movement plays exactly once per battle:
        // repeat end calls never restart victory/defeat travel.
        if (this._endState) return;
        this._endState = result;
        this._moteFrame = 0;
        this._fireworkTimer = 0;
        this._fireworkIndex = 0;
        this._fireworkPlayed = false;
        this._castElement = null;
        this._castOffsetX = 0;
        this._castOffsetY = 0;
        this._castFacing = 1;
        this._castBodyScale = 1;
        this._castBodyOpacity = 255;
        this._castMoteOpacity = 0;
        this._castMoteElement = null;
        this._castPreset = null;
        this._castChainPoints = null;
        this._castChainHitFrames = null;
        this.setIdleState();
        if (result === 'defeat') {
            this._moteMode = 0; // 20f wait, then evaporate
        } else if (result === 'victory') {
            this._moteMode = 2;
        } else {
            this._moteMode = 1;
        }
    };
    Sprite_PixieBattle.prototype.endSequenceDone = function() {
        if (!this._endState) return true;
        if (this._endState === 'defeat') {
            return this._moteFrame >= DEFEAT_WAIT_FRAMES + EVAPORATE_FRAMES;
        }
        if (this._endState === 'victory') {
            return this._moteFrame >= FIREWORKS_FRAMES;
        }
        return this._moteFrame >= 36;
    };
    Sprite_PixieBattle.prototype._spawnPreset = function(name, x, y, opts) {
        if (window.ParticlePresets && ParticlePresets.spawn) {
            ParticlePresets.spawn(name, x, y, opts || {});
        }
    };
    Sprite_PixieBattle.prototype._updateEndSequence = function() {
        if (!this._endState) return;
        this._moteFrame++;
        var el = dominant();
        var cx = this.x;
        var cy = this.y - 34;
        if (this._endState === 'defeat') {
            if (this._moteFrame === DEFEAT_WAIT_FRAMES + 1) {
                this._moteMode = 1;
                this._spawnPreset('pixie_mote_evaporate', cx, cy, {
                    space: 'screen', audio: false,
                    colorStart: ELEMENT_COLORS[el].tint
                });
                if (typeof AudioManager !== 'undefined') {
                    AudioManager.playSe({ name: 'Wind1', volume: 45,
                        pitch: 88, pan: 0 });
                }
            }
            return;
        }
        if (this._endState === 'victory') {
            // Mote travels rightward toward the troop in small
            // arcs along a strip slightly above screen middle,
            // plays the firework preset exactly once, then fades
            // out close to the right screen edge.
            var t = clamp(this._moteFrame / FIREWORKS_FRAMES, 0, 1);
            var gw = (typeof Graphics !== 'undefined' && Graphics.width) || 960;
            var gh = (typeof Graphics !== 'undefined' && Graphics.height) || 624;
            var startX = this._targetX;
            var endX = gw - 34;
            // Ease in gently, keep travelling, ease into the fade.
            var eased = t * t * (3 - 2 * t);
            var travelX = startX + (endX - startX) * eased;
            // Root anchor sits 34px below the mote center; aim
            // the mote at 47.5% of screen height (above middle),
            // rising from formation height into the strip.
            var stripRootY = gh * 0.475 + 34;
            var rise = clamp(t / 0.22, 0, 1);
            rise = 1 - Math.pow(1 - rise, 3);
            var baseY = this._targetY +
                (stripRootY - this._targetY) * rise;
            this._dashOffsetX = travelX - this._targetX;
            this._dashOffsetY = baseY - this._targetY -
                Math.abs(Math.sin(t * Math.PI * 3)) * 20 * rise;
            if (!this._fireworkPlayed && this._moteFrame >= 54) {
                this._fireworkPlayed = true;
                this._fireworkIndex = 1;
                this._spawnPreset('pixie_fireworks', this.x,
                    this.y - 34, {
                        space: 'screen',
                        colorStart: ELEMENT_COLORS[el].tint,
                        audio: { spawn: 'Explosion1', volume: 34,
                            pitch: 122, cooldown: 0,
                            maxConcurrent: 1 }
                    });
            }
            return;
        }
        // Escape: quick evaporate.
        if (this._moteFrame === 1) {
            this._spawnPreset('pixie_mote_evaporate', cx, cy, {
                space: 'screen', audio: false,
                colorStart: ELEMENT_COLORS[el].tint
            });
        }
    };
    Sprite_PixieBattle.prototype._spawnGlitter = function(el, bob) {
        for (var i = 0; i < this._glitter.length; i++) {
            var s = this._glitter[i];
            if (s._age < GLITTER_LIFE) continue;
            var side = Math.random() < 0.5 ? -1 : 1;
            var glitterBmp = glitterBitmap(el);
            if (s.bitmap !== glitterBmp) s.bitmap = glitterBmp;
            s._age = 0;
            s._spawnX = this.x + side * (4 + Math.random() * 14);
            s._spawnY = this.y - 34 + bob +
                (Math.random() - 0.5) * 18;
            s._vx = side * (0.10 + Math.random() * 0.18);
            s._vy = 0.34 + Math.random() * 0.20;
            s._phase = Math.random() * Math.PI * 2;
            if (!s.visible) s.visible = true;
            return;
        }
    };

    // Glitter emission never pauses for dash/casting: it is
    // shed whenever Pixie herself is materially visible, and
    // existing motes always finish their 45f fall.
    Sprite_PixieBattle.prototype._updateGlitter = function(el, bob) {
        this._glitterTimer--;
        if (this.visible && this.opacity > 32 &&
                this._glitterTimer <= 0) {
            this._spawnGlitter(el, bob);
            this._glitterTimer = GLITTER_INTERVAL;
        }
        for (var i = 0; i < this._glitter.length; i++) {
            var s = this._glitter[i];
            if (s._age >= GLITTER_LIFE) {
                if (s.visible) s.visible = false;
                continue;
            }
            s._age++;
            var age = s._age;
            var fadeIn = clamp(age / 6, 0, 1);
            var fadeOut = clamp((GLITTER_LIFE - age) / 15, 0, 1);
            var twinkle = 0.72 + 0.28 *
                Math.sin(age * 0.85 + s._phase);
            var glitterX = s._spawnX - this.x + s._vx * age +
                Math.sin(age * 0.18 + s._phase) * 2.2;
            var glitterY = s._spawnY - this.y + s._vy * age +
                age * age * 0.0035;
            if (s.x !== glitterX) s.x = glitterX;
            if (s.y !== glitterY) s.y = glitterY;
            var glitterOpacity = Math.round(
                235 * fadeIn * fadeOut * twinkle);
            if (s.opacity !== glitterOpacity) {
                s.opacity = glitterOpacity;
            }
            var glitterVisible = age < GLITTER_LIFE;
            if (s.visible !== glitterVisible) {
                s.visible = glitterVisible;
            }
        }
    };

    Sprite_PixieBattle.prototype.update = function() {
        Sprite.prototype.update.call(this);
        this._tick++;
        this._updateDash();
        this._updateCastMotion();
        this._updateEndSequence();

        var el = dominant();
        var bob = Math.sin(this._tick * 0.06) * 3;
        var action = !!this._castElement;
        var frameCycle = FRAME_CYCLES[this._state] ||
            FRAME_CYCLES.battleIdle;
        this._stateFrame = Math.floor((this._tick % frameCycle) *
            FRAME_COUNT / frameCycle);

        // Collapse to mote during end sequences.
        var moteT = 0;
        if (this._endState === 'defeat' &&
                this._moteFrame > DEFEAT_WAIT_FRAMES) {
            moteT = clamp((this._moteFrame - DEFEAT_WAIT_FRAMES) / 30, 0, 1);
        } else if (this._endState === 'victory') {
            moteT = clamp(this._moteFrame / 20, 0, 1);
        } else if (this._endState === 'escape') {
            moteT = clamp(this._moteFrame / 16, 0, 1);
        }
        var bodyScale = 1 - moteT * 0.92;
        var bodyOpacity = Math.round(255 * (1 - moteT));

        var art = resolveArt();
        if (art) {
            if (this._fallback.visible) {
                this._fallback.visible = false;
            }
            var bodyVisible = moteT < 1;
            if (this._body.visible !== bodyVisible) {
                this._body.visible = bodyVisible;
            }
            if (this._body.bitmap !== art.bitmap) {
                this._body.bitmap = art.bitmap;
                this._lastFrameW = null;
            }
            var frameX, frameY, frameW, frameH;
            if (art.kind === 'sheet') {
                frameX = this._stateFrame * CELL;
                frameY = ROWS[this._state] * CELL;
                frameW = CELL;
                frameH = CELL;
            } else if (art.kind === 'legacy') {
                frameW = art.bitmap.width / 12;
                frameH = art.bitmap.height / 8;
                if (art.bitmap.width < 96 ||
                        art.bitmap.height < 128) {
                    frameW = art.bitmap.width / 3;
                    frameH = art.bitmap.height / 4;
                }
                frameX = frameW;
                frameY = 0;
            } else {
                frameX = 0;
                frameY = 0;
                frameW = art.bitmap.width;
                frameH = art.bitmap.height;
            }
            if (this._lastFrameX !== frameX ||
                    this._lastFrameY !== frameY ||
                    this._lastFrameW !== frameW ||
                    this._lastFrameH !== frameH) {
                this._lastFrameX = frameX;
                this._lastFrameY = frameY;
                this._lastFrameW = frameW;
                this._lastFrameH = frameH;
                this._body.setFrame(frameX, frameY,
                    frameW, frameH);
            }
            var bodyScaleX = bodyScale * this._castBodyScale *
                this._castFacing;
            var bodyScaleY = bodyScale * this._castBodyScale;
            if (this._body.scale.x !== bodyScaleX) {
                this._body.scale.x = bodyScaleX;
            }
            if (this._body.scale.y !== bodyScaleY) {
                this._body.scale.y = bodyScaleY;
            }
            var bodyY = -14 + bob;
            if (this._body.y !== bodyY) this._body.y = bodyY;
            var bodyOpacityValue = Math.round(bodyOpacity *
                this._castBodyOpacity / 255);
            if (this._body.opacity !== bodyOpacityValue) {
                this._body.opacity = bodyOpacityValue;
            }
        } else {
            if (this._body.visible) this._body.visible = false;
            var fallbackVisible = moteT < 1;
            if (this._fallback.visible !== fallbackVisible) {
                this._fallback.visible = fallbackVisible;
            }
            drawProcedural(this._fallback.bitmap, el,
                this._stateFrame, this._tick, action);
            var fallbackScaleX = bodyScale *
                this._castBodyScale * this._castFacing;
            var fallbackScaleY = bodyScale *
                this._castBodyScale;
            if (this._fallback.scale.x !== fallbackScaleX) {
                this._fallback.scale.x = fallbackScaleX;
            }
            if (this._fallback.scale.y !== fallbackScaleY) {
                this._fallback.scale.y = fallbackScaleY;
            }
            var fallbackY = -10 + bob;
            if (this._fallback.y !== fallbackY) {
                this._fallback.y = fallbackY;
            }
            var fallbackOpacity = Math.round(bodyOpacity *
                this._castBodyOpacity / 255);
            if (this._fallback.opacity !== fallbackOpacity) {
                this._fallback.opacity = fallbackOpacity;
            }
        }

        var glowBmp = glowBitmap(el, 64);
        if (this._glow.bitmap !== glowBmp) {
            this._glow.bitmap = glowBmp;
        }
        var glowY = -34 + bob;
        if (this._glow.y !== glowY) this._glow.y = glowY;
        var glowPulse = 0.85 + 0.15 * Math.sin(this._tick * 0.09);
        if (this._glow.scale.x !== glowPulse) {
            this._glow.scale.x = glowPulse;
        }
        if (this._glow.scale.y !== glowPulse) {
            this._glow.scale.y = glowPulse;
        }
        var glowOpacity = Math.round(120 * (1 - moteT * 0.5));
        if (this._glow.opacity !== glowOpacity) {
            this._glow.opacity = glowOpacity;
        }

        var moteVisible = moteT > 0 ||
            this._castMoteOpacity > 0;
        if (this._mote.visible !== moteVisible) {
            this._mote.visible = moteVisible;
        }
        if (moteVisible) {
            var moteBmp = glowBitmap(
                this._castMoteElement || el, 64);
            if (this._mote.bitmap !== moteBmp) {
                this._mote.bitmap = moteBmp;
            }
            var moteScale = 0.35 + moteT * 0.75 +
                Math.sin(this._tick * 0.3) * 0.06;
            var moteOpacity, moteY;
            if (this._endState === 'defeat' &&
                    this._moteFrame > DEFEAT_WAIT_FRAMES + 30) {
                var fadeT = clamp((this._moteFrame -
                    DEFEAT_WAIT_FRAMES - 30) / (EVAPORATE_FRAMES - 30),
                    0, 1);
                moteScale *= 1 - fadeT * 0.8;
                moteOpacity = Math.round(255 * (1 - fadeT));
                moteY = -34 - fadeT * 46;
            } else if (this._endState === 'victory' &&
                    this._moteFrame > FIREWORKS_FRAMES - 24) {
                moteOpacity = Math.max(0, Math.round(255 *
                    (FIREWORKS_FRAMES - this._moteFrame) / 24));
                moteY = -34 + bob;
            } else if (moteT <= 0) {
                moteOpacity = this._castMoteOpacity;
                moteY = -34 + bob;
            } else {
                moteOpacity = 255;
                moteY = -34 + bob;
            }
            if (this._mote.opacity !== moteOpacity) {
                this._mote.opacity = moteOpacity;
            }
            if (this._mote.y !== moteY) this._mote.y = moteY;
            var moteScaleValue = Math.max(0.05, moteScale);
            if (this._mote.scale.x !== moteScaleValue) {
                this._mote.scale.x = moteScaleValue;
            }
            if (this._mote.scale.y !== moteScaleValue) {
                this._mote.scale.y = moteScaleValue;
            }
        }
        var shadowOpacity = Math.round(70 * (1 - moteT));
        if (this._shadow.opacity !== shadowOpacity) {
            this._shadow.opacity = shadowOpacity;
        }

        if (this._shakeTimer > 0) {
            this._shakeTimer--;
            var progress = this._shakeDuration > 0 ?
                this._shakeTimer / this._shakeDuration : 0;
            var amp = this._shakeIntensity * progress;
            this._shakeOffsetX = Math.sin(this._shakeTimer * 2.4) * amp;
            this._shakeOffsetY = Math.cos(this._shakeTimer * 3.1) * amp * 0.35;
        } else if (this._shakeOffsetX ||
                this._shakeOffsetY) {
            this._shakeOffsetX = 0;
            this._shakeOffsetY = 0;
        }
        if (this._recoilTimer > 0) {
            this._recoilTimer--;
            var rt = 1 - this._recoilTimer / Math.max(1, this._recoilDuration);
            var curve = rt < 0.28 ? 1 - Math.pow(1 - rt / 0.28, 3) :
                Math.pow(Math.cos((rt - 0.28) / 0.72 * Math.PI * 0.5), 1.35);
            this._recoilOffsetX = this._recoilDir * this._recoilAmp * curve;
            this._recoilOffsetY = -1.6 * curve;
            if (this._recoilTimer <= 0) {
                this._recoilOffsetX = 0;
                this._recoilOffsetY = 0;
                this._recoilAmp = 0;
            }
        }
        var rootX = this._targetX + this._dashOffsetX +
            this._castOffsetX + this._shakeOffsetX +
            this._recoilOffsetX;
        var rootY = this._targetY + this._dashOffsetY +
            this._castOffsetY + this._shakeOffsetY +
            this._recoilOffsetY;
        if (this.x !== rootX) this.x = rootX;
        if (this.y !== rootY) this.y = rootY;

        // Participant dimming (BattleUI context): Pixie dims like
        // every non-participant; full when caster/target.
        var targetOpacity = 255;
        if (!this._endState && window.BattleTargetDimContext &&
                typeof SceneManager !== 'undefined' && SceneManager._scene) {
            var ctx = BattleTargetDimContext(SceneManager._scene);
            if (ctx && ctx.active && window.BattleTargetDimParticipant &&
                    !BattleTargetDimParticipant(ctx, this._battler)) {
                targetOpacity = 140;
            }
        }
        if (this._flashTimer > 0) {
            this._flashTimer--;
            targetOpacity = this._flashTimer % 4 < 2 ? 128 : 255;
        }
        if (this.opacity !== targetOpacity) {
            var nextOpacity = this.opacity +
                (targetOpacity - this.opacity) * 0.25;
            if (Math.abs(targetOpacity - nextOpacity) < 0.5) {
                nextOpacity = targetOpacity;
            }
            if (this.opacity !== nextOpacity) {
                this.opacity = nextOpacity;
            }
        }
        this._updateGlitter(this._castElement || el, bob);
        this._updateDots();
    };

    //-----------------------------------------------------------------
    // AI action choice lives in PixieAI: element priority from
    // PixieCore, highest unlocked tier ability first with
    // restriction/cooldown/target fallback to previous tiers,
    // per-ability cooldowns, fallback skill 32. This plugin
    // only wraps the decision in the BattleEngine action shape.
    //-----------------------------------------------------------------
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
    // Called by BattleEngine on Pixie's turn. Returns the
    // action object queued for immediate execution.
    function chooseAction(scene) {
        var decision = PixieAI.chooseDecision();
        var skill = decision.skill;
        return {
            type: 'skill',
            skillId: decision.skillId,
            label: (skill && String(skill.name || '').trim()) ||
                'Sparkle',
            source: 'action',
            attacker: battler(),
            targets: decision.targets,
            mpCost: 0, // MP cost is cooldown, never deducted
            tpCost: 0,
            _pixieElement: decision.element,
            _pixieTier: decision.tier,
            _pixieSkillId: decision.skillId,
            _pixieCharge: decision.charge,
            _pixieMultiplier: decision.multiplier,
            _pixieCooldown: decision.cooldownTurns,
            _pixieFallback: decision.fallback,
            _pixieFallbackValid: decision.fallbackValid,
            _pixieDecision: decision,
            _pixieChargeElements: decision.chargeElements,
            _pixieNoChargeElements: decision.noChargeElements,
            _dimParticipants: true
        };
    }
    // Called by BattleEngine when the action actually begins:
    // PixieAI starts the selected ability cooldown and commits
    // element charge through PixieCore.
    function commitAction(action) {
        if (!action || !action._pixieDecision) return null;
        return PixieAI.commitDecision(action._pixieDecision);
    }

    // Battle start: PixieAI resets charges and applies the
    // 1-turn initial cooldown to every unlocked ability whose
    // database skill has a cooldown (MP cost > 0).
    function startBattleState() {
        return PixieAI.startBattleState();
    }

    //-----------------------------------------------------------------
    // Scene hooks: action-row state, end sequences. BattleEngine
    // owns roster/formation/execution integration.
    //-----------------------------------------------------------------
    if (typeof Scene_Battle !== 'undefined' && Scene_Battle.prototype) {
        var _PB_start = Scene_Battle.prototype.start;
        Scene_Battle.prototype.start = function() {
            startBattleState();
            if (typeof _PB_start === 'function') {
                _PB_start.call(this);
            }
        };

        var _PB_beginAction = Scene_Battle.prototype._beginAction;
        Scene_Battle.prototype._beginAction = function(action) {
            var attacker = action && action.attacker;
            if (attacker && attacker._isPixie) {
                commitAction(action);
                var spr = this._spriteFor ? this._spriteFor(attacker) : null;
                if (spr && spr.setActionState) {
                    spr.setActionState(action._pixieElement || dominant());
                }
                var pixiePreset = window.BattleEngine &&
                    BattleEngine.pixieActionPreset ?
                    BattleEngine.pixieActionPreset(action, attacker) :
                    null;
                if (pixiePreset) {
                    action._pixiePreset = pixiePreset.name;
                    action._pixiePresetElement =
                        pixiePreset.element;
                }
                if (spr && spr.startCastMotion && pixiePreset &&
                        (action.targets || []).length > 0) {
                    var element = pixiePreset.element;
                    var scene = this;
                    function targetPoint(target) {
                        var tspr = target && scene._spriteFor ?
                            scene._spriteFor(target) : null;
                        if (!tspr) {
                            return {x: spr.x, y: spr.y - 34};
                        }
                        if (pixiePreset.name !==
                                'pixie_fire_dash') {
                            var bounds = window.DoctrineCore &&
                                DoctrineCore.anchor &&
                                DoctrineCore.anchor.battlerBounds ?
                                DoctrineCore.anchor.battlerBounds(
                                    tspr) : null;
                            if (bounds) {
                                return {x: bounds.centerX,
                                    y: bounds.centerY,
                                    plantBaseY: bounds.top +
                                        bounds.height * 0.28};
                            }
                            return {x: tspr.x,
                                y: tspr.y -
                                    ((tspr.height || 128) / 2),
                                plantBaseY: tspr.y -
                                    (tspr.height || 128) * 0.72};
                        }
                        return {x: tspr.x, y: tspr.y - 34};
                    }
                    if (pixiePreset.name ===
                            'pixie_chain_heal') {
                        var seen = [];
                        var eligible = [];
                        var chainTargets = action.targets || [];
                        for (var cti = 0;
                                cti < chainTargets.length; cti++) {
                            var chainTarget = chainTargets[cti];
                            if (!chainTarget ||
                                    chainTarget._isPixie ||
                                    seen.indexOf(chainTarget) >= 0) {
                                continue;
                            }
                            seen.push(chainTarget);
                            if (chainTarget.isAlive &&
                                    chainTarget.isAlive() &&
                                    chainTarget.hp <
                                        chainTarget.mhp &&
                                    !(chainTarget.hasFled &&
                                    chainTarget.hasFled())) {
                                eligible.push({
                                    target: chainTarget,
                                    order: eligible.length
                                });
                            }
                        }
                        eligible.sort(function(a, b) {
                            var diff = (a.target.hp -
                                b.target.hp) ||
                                ((a.target.hp /
                                    Math.max(1, a.target.mhp)) -
                                (b.target.hp /
                                    Math.max(1, b.target.mhp)));
                            return diff !== 0 ? diff :
                                a.order - b.order;
                        });
                        var chainPlan = [];
                        var chainPoints = [];
                        var chainHitFrames = [];
                        for (var cpi = 0;
                                cpi < eligible.length; cpi++) {
                            var planTarget = eligible[cpi].target;
                            chainPlan.push({
                                target: planTarget,
                                frame: 42 + cpi * 20,
                                hitIndex: cpi
                            });
                            chainPoints.push(
                                targetPoint(planTarget));
                            chainHitFrames.push(42 + cpi * 20);
                        }
                        action._pixieChainPlan = chainPlan;
                        action._pixiePresentationFrames =
                            eligible.length ?
                            42 + (eligible.length - 1) * 20 + 78 :
                            36;
                        if (eligible.length) {
                            spr.startCastMotion(element,
                                chainPoints[0].x,
                                chainPoints[0].y + 34, {
                                    preset: pixiePreset.name,
                                    chainPoints: chainPoints,
                                    chainHitFrames: chainHitFrames
                                });
                        }
                    } else if (pixiePreset.name ===
                            'pixie_prismatic_barrage') {
                        action._pixiePresentationFrames = 126;
                        // Shuffle once here so the minor orbs
                        // know which launch frame each of them
                        // disappears on; BattleEngine reuses
                        // this exact order for the missiles.
                        var barrageElements =
                            ['fire', 'water', 'earth'];
                        for (var bIdx = barrageElements.length - 1;
                                bIdx > 0; bIdx--) {
                            var swapIdx = Math.floor(
                                Math.random() * (bIdx + 1));
                            var heldElement =
                                barrageElements[bIdx];
                            barrageElements[bIdx] =
                                barrageElements[swapIdx];
                            barrageElements[swapIdx] =
                                heldElement;
                        }
                        action._pixieBarrageElements =
                            barrageElements;
                        spr.startCastMotion(element,
                            spr._targetX, spr._targetY, {
                                preset: pixiePreset.name,
                                elements: barrageElements
                            });
                    } else {
                        var dashTarget =
                            lowestHp(action.targets || []);
                        var point = targetPoint(dashTarget);
                        action._pixiePresentationFrames =
                            pixiePreset.name === 'pixie_revive' ?
                            378 : 120;
                        spr.startCastMotion(element, point.x,
                            point.y + 34, {
                                preset: pixiePreset.name,
                                targetPlantBaseY: point.plantBaseY
                            });
                    }
                }
                if (action._pixieFallback &&
                        !(action.targets || []).length) {
                    // Fallback skill 32 invalid/targetless:
                    // no-effect Sparkle.
                    BattleManager.announce('Pixie', 'Sparkle');
                    if (spr && window.ParticlePresets) {
                        ParticlePresets.spawn('heal_motes', spr.x,
                            spr.y - 10, { space: 'screen', audio: false });
                    }
                    this._resolveTimer = 36;
                    if (this._observeBattleState) {
                        this._observeBattleState(
                            'pixie_fallback', action.type);
                    }
                    return;
                }
            }
            if (typeof _PB_beginAction === 'function') {
                _PB_beginAction.call(this, action);
            }
            if (attacker && attacker._isPixie &&
                    action._pixiePreset &&
                    (action.targets || []).length > 0) {
                // Hold resolution through reform + settle.
                this._resolveTimer = Math.max(
                    this._resolveTimer || 0,
                    (Number(action._pixiePresentationFrames) ||
                        120) + 4);
                if (this._observeBattleState) {
                    this._observeBattleState(
                        'pixie_action_hold', action.type);
                }
            }
        };

        var _PB_endBattle = Scene_Battle.prototype.endBattle;
        Scene_Battle.prototype.endBattle = function(result) {
            var alreadyEnding = this._phase === 'end';
            if (typeof _PB_endBattle === 'function') {
                _PB_endBattle.call(this, result);
            }
            if (alreadyEnding || this._pixieEndStarted ||
                    !PixieCore.isUnlocked()) return;
            this._pixieEndStarted = true;
            var spr = this._spriteFor ? this._spriteFor(battler()) : null;
            if (!spr || !spr.startEndSequence) return;
            spr.startEndSequence(result);
            var gauge = this._gaugeFor ? this._gaugeFor(battler()) : null;
            if (gauge) gauge.visible = false;
            // Hold the outro until the mote sequence completes;
            // defeat includes its 20f wait inside the sequence.
            this._pixieEndHold = true;
            this._outroTimer = Math.max(this._outroTimer || 0, 30);
            if (this._observeBattleState) {
                this._observeBattleState('pixie_end_hold', result);
            }
        };

        var _PB_updateEndPhase = Scene_Battle.prototype.updateEndPhase;
        Scene_Battle.prototype.updateEndPhase = function() {
            var spr = this._spriteFor ? this._spriteFor(battler()) : null;
            if (this._pixieEndHold && spr && spr.endSequenceDone &&
                    !spr.endSequenceDone()) {
                if (typeof BattleManager !== 'undefined' &&
                        BattleManager.updateAnnouncement) {
                    BattleManager.updateAnnouncement();
                }
                return;
            }
            this._pixieEndHold = false;
            if (typeof _PB_updateEndPhase === 'function') {
                _PB_updateEndPhase.call(this);
            }
        };

        var _PB_terminate = Scene_Battle.prototype.terminate;
        Scene_Battle.prototype.terminate = function() {
            PixieAI.resetBattleState();
            PixieCore.resetBattleState();
            if (typeof _PB_terminate === 'function') {
                _PB_terminate.call(this);
            }
        };
    }

    window.PixieBattle = {
        SKILL_IDS: PixieAI.SKILL_IDS,
        FALLBACK_SKILL_ID: PixieAI.FALLBACK_SKILL_ID,
        battler: battler,
        isActive: isActive,
        speedEpoch: speedEpoch,
        averageCacheStats: function() {
            return {
                hits: _averageStats.hits,
                misses: _averageStats.misses
            };
        },
        skillId: function(element, tier) {
            return PixieAI.skillId(element,
                tier || PixieCore.tier(element));
        },
        chooseAction: chooseAction,
        commitAction: commitAction,
        startBattleState: startBattleState,
        createSprite: function(pos) {
            return new Sprite_PixieBattle(battler(), pos);
        },
        stats: function() {
            return {
                atk: averageStat('atk'),
                agi: averageStat('agi'),
                luk: averageStat('luk')
            };
        },
        state: function() {
            return {
                active: isActive(),
                unlocked: PixieCore.isUnlocked(),
                dominant: dominant(),
                stats: this.stats(),
                charges: {
                    water: PixieCore.charge('water'),
                    earth: PixieCore.charge('earth'),
                    fire: PixieCore.charge('fire')
                },
                cooldowns: {
                    water: PixieAI.cooldownFor('water',
                        PixieCore.tier('water')),
                    earth: PixieAI.cooldownFor('earth',
                        PixieCore.tier('earth')),
                    fire: PixieAI.cooldownFor('fire',
                        PixieCore.tier('fire'))
                },
                abilityCooldowns: PixieAI.state().cooldowns
            };
        }
    };
    window.Sprite_PixieBattle = Sprite_PixieBattle;
    window.Game_PixieBattler = Game_PixieBattler;
})();
