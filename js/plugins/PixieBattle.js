/*:
 * @plugindesc v1.3 PixieBattle: untargetable fourth party member, hidden CTB gauge, PixieAI database skills, charge dots, soft glow/glitter, defeat/victory mote sequences.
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
 * and pixie_<element>.png, 32x32 cells, 8x9 (256x288), with
 * 8 frames in every row. Battle uses row 4 (battle idle side),
 * rows 5/6/7 (fire/water/earth action) and row 8 (retreat).
 * The former 192x288 Pixie sheet is not accepted. Missing art
 * falls back to a procedural four-wing pixie tinted by
 * dominant element.
 *
 * Casting motion: water/earth use pixie_beneficial_dash and
 * fire uses pixie_fire_dash (both 120f, impact 42f): Pixie
 * backs away facing opposite the target, shoots rapidly to
 * the target (fire: as a small fireball leaving an ember and
 * smoke trail), bursts in a small element explosion, waits
 * as residue, then reforms from a mote at her original
 * position. Water HP healing is skipped while every ally
 * is at full HP. Targeting: water/earth lowest-HP party
 * member, fire lowest-HP troop member, default skill 32
 * lowest-current-MP party member (random tie); Pixie never
 * targets herself. Pixie has no fake-thinking delay and no
 * target lines; both telegraphs are troop-exclusive.
 *
 * Glow/glitter: the element glow uses a narrow bright core
 * and a wide, faint elliptical tail, preserving integrated
 * brightness without a hard circular halo edge. One tiny
 * white-centered element glitter mote falls every 12f for
 * 45f, drifting outward with sway, including during dash
 * and casting sequences.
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

    var CELL = 32;
    var ROWS = { battleIdle: 4, fire: 5, water: 6, earth: 7, retreat: 8 };
    var SHEET_COLUMNS = 8;
    var SHEET_ROWS = 9;
    var FRAME_COUNT = 8;
    // Total cycle durations are unchanged from the former
    // 4-frame idle/retreat and 6-frame action rows; the same
    // duration is now redistributed across 8 frames.
    var FRAME_CYCLES = {
        battleIdle: 44, fire: 42, water: 42, earth: 42, retreat: 28
    };
    var ELEMENT_COLORS = {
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
    function dominant() { return PixieCore.dominantElement() || 'water'; }

    function partyMembers() {
        if (typeof $gameParty === 'undefined' || !$gameParty ||
                !$gameParty.battleMembers) return [];
        return $gameParty.battleMembers().filter(function(m) {
            return m && !m._isPixie;
        });
    }
    function averageStat(key) {
        var members = partyMembers();
        if (!members.length) return 1;
        var total = 0;
        for (var i = 0; i < members.length; i++) {
            total += Number(members[i][key]) || 0;
        }
        return Math.max(1, Math.round(total / members.length));
    }
    // Secondary rates are trait-derived on real battlers. Pixie
    // has no actor/class/equipment trait objects, so inherited
    // xparam() returned 0 for hit/cri/etc.; BattleEngine then
    // classified every non-critical Pixie hit as a 0.75x graze.
    // Average the party's live rates like ATK/AGI/LUK instead.
    function averageRate(method, id, fallback) {
        var members = partyMembers();
        if (!members.length) return fallback;
        var total = 0;
        for (var i = 0; i < members.length; i++) {
            var value = members[i][method] ?
                Number(members[i][method](id)) : NaN;
            total += isFinite(value) ? value : fallback;
        }
        return total / members.length;
    }
    function anyAllyAlive() {
        var members = partyMembers();
        for (var i = 0; i < members.length; i++) {
            if (members[i].isAlive && members[i].isAlive() &&
                    (!members[i].hasFled || !members[i].hasFled())) {
                return true;
            }
        }
        return false;
    }
    function isActive() {
        return PixieCore.isUnlocked() && partyMembers().length > 0 &&
            anyAllyAlive();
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
        return partyMembers().length;
    };
    Game_PixieBattler.prototype.name = function() { return 'Pixie'; };
    Game_PixieBattler.prototype.battlerName = function() {
        return PixieCore.spriteName();
    };
    Game_PixieBattler.prototype.svRows = function() { return 9; };
    Game_PixieBattler.prototype.svCols = function() { return 6; };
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
    Game_PixieBattler.prototype.setHp = function() { this._hp = 1; };
    Game_PixieBattler.prototype.setMp = function() { this._mp = 0; };
    Game_PixieBattler.prototype.setTp = function() { this._tp = 0; };
    Game_PixieBattler.prototype.refresh = function() { this._hp = 1; };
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
                    (desiredBmp.width === CELL * 6 &&
                     desiredBmp.height === CELL * 9)) {
                return _artCache.art;
            }
        }
        var names = [desired, 'pixie'];
        for (var i = 0; i < names.length; i++) {
            var bmp = sheetBitmap(names[i]);
            if (!bitmapUsable(bmp)) continue;
            // Former 6-column Pixie sheets are intentionally
            // rejected instead of being sliced as legacy MV art.
            if (bmp.width === CELL * 6 && bmp.height === CELL * 9) {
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
    // Soft glow shape (soft=true): integrated brightness is
    // preserved by layering a narrow bright core over a wide
    // faint tail, instead of the former opaque plateau with a
    // readable circular edge. The slight vertical ellipse
    // follows the body/wings. Shadow/mote keep the compact
    // radial form. Cached per element/size/form.
    function glowBitmap(el, size, soft) {
        var key = el + ':' + size + (soft ? ':soft' : '');
        if (_glowBitmaps[key]) return _glowBitmaps[key];
        var bmp = new Bitmap(size, size);
        var ctx = bmp._context;
        var c = ELEMENT_COLORS[el] || ELEMENT_COLORS.water;
        var r = size / 2;
        if (soft) {
            ctx.save();
            ctx.translate(r, r);
            ctx.scale(0.88, 1.06);
            var halo = ctx.createRadialGradient(0, 0, 1, 0, 0, r - 1);
            halo.addColorStop(0, c.main);
            halo.addColorStop(0.65, c.main);
            halo.addColorStop(1, 'rgba(38,43,68,0)');
            ctx.globalAlpha = 0.60;
            ctx.fillStyle = halo;
            ctx.fillRect(-size, -size, size * 2, size * 2);
            var mid = ctx.createRadialGradient(0, 0, 1, 0, 0,
                r * 0.625);
            mid.addColorStop(0, c.light);
            mid.addColorStop(0.45, c.main);
            mid.addColorStop(1, 'rgba(38,43,68,0)');
            ctx.globalAlpha = 0.56;
            ctx.fillStyle = mid;
            ctx.fillRect(-size, -size, size * 2, size * 2);
            var core = ctx.createRadialGradient(0, 0, 0, 0, 0,
                r * 0.28);
            core.addColorStop(0, '#f4f4f4');
            core.addColorStop(0.55, c.light);
            core.addColorStop(1, 'rgba(38,43,68,0)');
            ctx.globalAlpha = 0.95;
            ctx.fillStyle = core;
            ctx.fillRect(-size, -size, size * 2, size * 2);
            ctx.restore();
        } else {
            var grad = ctx.createRadialGradient(r, r, 1, r, r, r - 1);
            grad.addColorStop(0, '#f4f4f4');
            grad.addColorStop(0.3, c.light);
            grad.addColorStop(0.65, c.main);
            grad.addColorStop(1, 'rgba(38,43,68,0)');
            ctx.fillStyle = grad;
            ctx.fillRect(0, 0, size, size);
        }
        bmp._setDirty();
        _glowBitmaps[key] = bmp;
        return bmp;
    }

    // Glitter: exact 2x2 white core, element-colored edge
    // pixels, no halo. Cached per element.
    function glitterBitmap(el) {
        if (_glitterBitmaps[el]) return _glitterBitmaps[el];
        var bmp = new Bitmap(4, 4);
        var ctx = bmp._context;
        var c = ELEMENT_COLORS[el] || ELEMENT_COLORS.water;
        ctx.globalAlpha = 0.78;
        ctx.fillStyle = c.main;
        ctx.fillRect(1, 0, 2, 1);
        ctx.fillRect(0, 1, 1, 2);
        ctx.fillRect(3, 1, 1, 2);
        ctx.fillRect(1, 3, 2, 1);
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#f4f4f4';
        ctx.fillRect(1, 1, 2, 2);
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
    // _frame is a 32x64 logical frame (hover body above feet).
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
        this._frame = { x: 0, y: 0, width: 32, height: 64 };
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
        this._state = ROWS[element] != null ? element : 'battleIdle';
        this._stateFrame = 0;
        this._currentState = this._state;
        this._oneShotPlaying = this._state !== 'battleIdle';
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
        this.setIdleState();
    };
    // Casting motion, independent of dash offsets so charge dots
    // and anchors ride the root. All elements share the 120f
    // dash clock, impact 42f: back away facing opposite the
    // target (0-22f), shoot to the target (22-42f; fire body
    // collapses into the fireball mote), explosion residue
    // delay (42-72f), reform from a mote at home (72-102f),
    // settle (102-120f).
    Sprite_PixieBattle.prototype.startCastMotion = function(element,
            targetX, targetY) {
        if (element !== 'water' && element !== 'earth' &&
                element !== 'fire') return;
        this._castElement = element;
        this._castTimer = 0;
        this._castDuration = 120;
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
            ParticlePresets.spawn(element === 'fire' ?
                'pixie_fire_dash' : 'pixie_beneficial_dash',
                this._targetX, this._targetY - 34, {
                    space: 'screen', element: element,
                    targetX: this._castTargetX,
                    targetY: this._castTargetY - 34
                });
        }
    };
    Sprite_PixieBattle.prototype._updateCastMotion = function() {
        if (!this._castElement) {
            this._castOffsetX = 0;
            this._castOffsetY = 0;
            return;
        }
        this._castTimer++;
        var frame = this._castTimer;
        var fire = this._castElement === 'fire';
        var homeX = this._targetX, homeY = this._targetY;
        var goalX = this._castTargetX, goalY = this._castTargetY;
        var vx = goalX - homeX, vy = goalY - homeY;
        var vlen = Math.max(1, Math.sqrt(vx * vx + vy * vy));
        var ux = vx / vlen, uy = vy / vlen;
        var backX = homeX - ux * 30, backY = homeY - uy * 30 - 8;
        this._castBodyScale = 1;
        this._castBodyOpacity = 255;
        this._castMoteOpacity = 0;
        if (frame <= 22) {
            // Backtrack, facing opposite the target.
            var bt = frame / 22;
            var be = 1 - Math.pow(1 - bt, 3);
            this._castOffsetX = (backX - homeX) * be;
            this._castOffsetY = (backY - homeY) * be -
                Math.sin(bt * Math.PI) * 6;
            this._castFacing = ux >= 0 ? -1 : 1;
            this._castBodyScale = 1 - bt * 0.08;
        } else if (frame <= 42) {
            // Rapid shot to the target, facing travel. Fire:
            // body collapses into the fireball mote in flight.
            var st = (frame - 22) / 20;
            var se = st * st * (3 - 2 * st);
            se = Math.pow(se, 0.72);
            this._castOffsetX = (backX - homeX) +
                (goalX - backX) * se;
            this._castOffsetY = (backY - homeY) +
                (goalY - backY) * se -
                Math.sin(st * Math.PI) * 24;
            this._castFacing = ux >= 0 ? 1 : -1;
            if (fire) {
                var collapse = Math.min(1, st * 2.4);
                this._castBodyScale = 1 - collapse * 0.88;
                this._castBodyOpacity =
                    Math.round(255 * (1 - collapse));
                this._castMoteOpacity =
                    Math.round(255 * collapse);
            } else {
                this._castBodyScale =
                    1 + Math.sin(st * Math.PI) * 0.18;
            }
        } else if (frame <= 72) {
            // Explosion: body is residue at the target during
            // the reform delay.
            this._castOffsetX = goalX - homeX;
            this._castOffsetY = goalY - homeY;
            this._castFacing = ux >= 0 ? 1 : -1;
            this._castBodyScale = 0.12;
            this._castBodyOpacity = 0;
            this._castMoteOpacity = frame < 62 ? 255 :
                Math.round(255 * (72 - frame) / 10);
        } else if (frame <= 102) {
            // Reform from a mote at the original position.
            var rt = (frame - 72) / 30;
            var re = rt * rt * (3 - 2 * rt);
            this._castOffsetX = 0;
            this._castOffsetY = -Math.sin(rt * Math.PI) * 10;
            this._castFacing = 1;
            this._castBodyScale = 0.18 + re * 0.82;
            this._castBodyOpacity = Math.round(255 * re);
            this._castMoteOpacity = Math.round(255 * (1 - re));
        } else {
            var tt = (frame - 102) / 18;
            this._castOffsetX = 0;
            this._castOffsetY =
                -Math.sin(tt * Math.PI) * 4 * (1 - tt);
            this._castFacing = 1;
        }
        if (frame >= this._castDuration) {
            this._castElement = null;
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
    Sprite_PixieBattle.prototype._updateDots = function() {
        var elements = ['water', 'earth', 'fire'];
        for (var i = 0; i < elements.length; i++) {
            var el = elements[i];
            var dot = this._dots[el];
            var charge = PixieCore.charge(el);
            var show = charge > 0 && this._moteMode === 0;
            dot.visible = show;
            if (!show) continue;
            // Burning: flicker rate, size and brightness grow with
            // charge; embers rise off the dot.
            var flicker = 0.82 + 0.18 *
                Math.sin(this._tick * (0.35 + charge * 0.22) + i * 2.1) *
                Math.sin(this._tick * 0.13 + i);
            var base = charge >= 2 ? 1.25 : 0.85;
            dot.scale.x = dot.scale.y = base * flicker;
            dot.opacity = Math.round((charge >= 2 ? 255 : 185) * flicker);
            dot.y = DOT_POS[el].y + Math.sin(this._tick * 0.07 + i * 2.1) * 2;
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
                        ember.visible = true;
                    } else {
                        ember.visible = false;
                        continue;
                    }
                }
                ember._life++;
                ember.x += ember._vx;
                ember.y += ember._vy;
                var lt = ember._life / ember._maxLife;
                ember.scale.x = ember.scale.y = 0.32 * (1 - lt) + 0.05;
                ember.opacity = Math.round(200 * (1 - lt));
                if (ember._life >= ember._maxLife) {
                    ember._life = 0;
                    ember.visible = false;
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
            s.bitmap = glitterBitmap(el);
            s._age = 0;
            s._spawnX = this.x + side * (4 + Math.random() * 14);
            s._spawnY = this.y - 34 + bob +
                (Math.random() - 0.5) * 18;
            s._vx = side * (0.10 + Math.random() * 0.18);
            s._vy = 0.34 + Math.random() * 0.20;
            s._phase = Math.random() * Math.PI * 2;
            s.visible = true;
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
            if (s._age >= GLITTER_LIFE) { s.visible = false; continue; }
            s._age++;
            var age = s._age;
            var fadeIn = clamp(age / 6, 0, 1);
            var fadeOut = clamp((GLITTER_LIFE - age) / 15, 0, 1);
            var twinkle = 0.72 + 0.28 *
                Math.sin(age * 0.85 + s._phase);
            s.x = s._spawnX - this.x + s._vx * age +
                Math.sin(age * 0.18 + s._phase) * 2.2;
            s.y = s._spawnY - this.y + s._vy * age +
                age * age * 0.0035;
            s.opacity = Math.round(235 * fadeIn * fadeOut * twinkle);
            s.visible = age < GLITTER_LIFE;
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
        var action = this._state !== 'battleIdle';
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
            this._fallback.visible = false;
            this._body.visible = moteT < 1;
            if (this._body.bitmap !== art.bitmap) this._body.bitmap = art.bitmap;
            if (art.kind === 'sheet') {
                this._body.setFrame(this._stateFrame * CELL,
                    ROWS[this._state] * CELL, CELL, CELL);
            } else if (art.kind === 'legacy') {
                var fw = art.bitmap.width / 12;
                var fh = art.bitmap.height / 8;
                if (art.bitmap.width < 96 || art.bitmap.height < 128) {
                    fw = art.bitmap.width / 3;
                    fh = art.bitmap.height / 4;
                }
                this._body.setFrame(fw, 0, fw, fh);
            } else {
                this._body.setFrame(0, 0, art.bitmap.width, art.bitmap.height);
            }
            this._body.scale.x = 1.6 * bodyScale * this._castBodyScale *
                this._castFacing;
            this._body.scale.y = 1.6 * bodyScale * this._castBodyScale;
            this._body.y = -14 + bob;
            this._body.opacity = Math.round(bodyOpacity *
                this._castBodyOpacity / 255);
        } else {
            this._body.visible = false;
            this._fallback.visible = moteT < 1;
            drawProcedural(this._fallback.bitmap, el,
                this._stateFrame, this._tick, action);
            this._fallback.scale.x = 1.35 * bodyScale *
                this._castBodyScale * this._castFacing;
            this._fallback.scale.y = 1.35 * bodyScale *
                this._castBodyScale;
            this._fallback.y = -10 + bob;
            this._fallback.opacity = Math.round(bodyOpacity *
                this._castBodyOpacity / 255);
        }

        this._glow.bitmap = glowBitmap(el, 64, true);
        this._glow.y = -34 + bob;
        var glowPulse = 0.92 + 0.06 * Math.sin(this._tick * 0.09);
        this._glow.scale.x = glowPulse * 0.96;
        this._glow.scale.y = glowPulse * 1.04;
        this._glow.opacity = Math.round(128 * (1 - moteT * 0.5));

        this._mote.visible = moteT > 0 || this._castMoteOpacity > 0;
        if (this._mote.visible) {
            this._mote.bitmap = glowBitmap(
                this._castMoteElement || el, 64);
            var moteScale = 0.35 + moteT * 0.75 +
                Math.sin(this._tick * 0.3) * 0.06;
            if (this._endState === 'defeat' &&
                    this._moteFrame > DEFEAT_WAIT_FRAMES + 30) {
                var fadeT = clamp((this._moteFrame -
                    DEFEAT_WAIT_FRAMES - 30) / (EVAPORATE_FRAMES - 30),
                    0, 1);
                moteScale *= 1 - fadeT * 0.8;
                this._mote.opacity = Math.round(255 * (1 - fadeT));
                this._mote.y = -34 - fadeT * 46;
            } else if (this._endState === 'victory' &&
                    this._moteFrame > FIREWORKS_FRAMES - 24) {
                this._mote.opacity = Math.max(0, Math.round(255 *
                    (FIREWORKS_FRAMES - this._moteFrame) / 24));
                this._mote.y = -34 + bob;
            } else if (moteT <= 0) {
                this._mote.opacity = this._castMoteOpacity;
                this._mote.y = -34 + bob;
            } else {
                this._mote.opacity = 255;
                this._mote.y = -34 + bob;
            }
            this._mote.scale.x = this._mote.scale.y = Math.max(0.05, moteScale);
        }
        this._shadow.opacity = Math.round(70 * (1 - moteT));

        if (this._shakeTimer > 0) {
            this._shakeTimer--;
            var progress = this._shakeDuration > 0 ?
                this._shakeTimer / this._shakeDuration : 0;
            var amp = this._shakeIntensity * progress;
            this._shakeOffsetX = Math.sin(this._shakeTimer * 2.4) * amp;
            this._shakeOffsetY = Math.cos(this._shakeTimer * 3.1) * amp * 0.35;
        } else {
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
        this.x = this._targetX + this._dashOffsetX +
            this._castOffsetX + this._shakeOffsetX +
            this._recoilOffsetX;
        this.y = this._targetY + this._dashOffsetY +
            this._castOffsetY + this._shakeOffsetY +
            this._recoilOffsetY;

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
        this.opacity += (targetOpacity - this.opacity) * 0.25;
        if (Math.abs(targetOpacity - this.opacity) < 0.5) {
            this.opacity = targetOpacity;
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
                if (spr && spr.startCastMotion &&
                        (action.targets || []).length > 0) {
                    var dashTarget = lowestHp(action.targets || []);
                    var tspr = dashTarget && this._spriteFor ?
                        this._spriteFor(dashTarget) : null;
                    var element = action._pixieElement || dominant();
                    var goalX = tspr ? tspr.x : spr.x;
                    var goalY = tspr ? tspr.y : spr.y;
                    if (tspr && element !== 'fire') {
                        // Beneficial dash impact is the target
                        // sprite's visible center, not its feet.
                        // Pixie root is feet-anchored and her body
                        // center sits 34px above root, so place
                        // root 34px below target center; preset
                        // targetY (goalY - 34) then lands exactly
                        // on the visible center too.
                        var bounds = window.DoctrineCore &&
                            DoctrineCore.anchor &&
                            DoctrineCore.anchor.battlerBounds ?
                            DoctrineCore.anchor.battlerBounds(tspr) :
                            null;
                        if (bounds) {
                            goalX = bounds.centerX;
                            goalY = bounds.centerY + 34;
                        } else {
                            goalY = tspr.y -
                                ((tspr.height || 128) / 2) + 34;
                        }
                    }
                    spr.startCastMotion(element, goalX, goalY);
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
                    return;
                }
            }
            if (typeof _PB_beginAction === 'function') {
                _PB_beginAction.call(this, action);
            }
            if (attacker && attacker._isPixie &&
                    (action.targets || []).length > 0) {
                // Hold resolution through reform + settle (120f).
                this._resolveTimer = Math.max(
                    this._resolveTimer || 0, 124);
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
