//=============================================================================
// BattleEndScreen.js
//=============================================================================
/*:
 * @plugindesc v2.1.1 Requires DoctrineCore. Battle end screen: dynamic result frame, EXP slot phase, interactive loot, game over sequence.
 * @author Calico
 *
 * @param Victory ME
 * @desc ME played once on victory.
 * @default Victory2
 *
 * @param Defeat ME
 * @desc ME played once on defeat (party flee, scripted loss, wipe without game over).
 * @default Defeat2
 *
 * @param Gameover ME
 * @desc ME played at game over dim start.
 * @default Gameover2
 *
 * @param Level Up SE
 * @desc SE played when an actor level transforms.
 * @default Up4
 *
 * @param ME Volume
 * @desc Volume for result MEs.
 * @default 90
 *
 * @param Level Up SE Volume
 * @desc Volume for level up SE.
 * @default 90
 *
 * @help
 * Wraps Scene_Battle.finishBattle. Load DoctrineCore FIRST; register LAST, below
 * BattleTransition and TopMessageStrip, so finishBattle/update/
 * terminate wrap theirs. Wrapper contract: captured previous methods
 * are called through a typeof guard. Victory grants
 * rewards once (rolled, cached, displayed); defeat/escape grant
 * nothing, matching BattleEngine semantics. Click/action finishes
 * the sequence instantly; second input exits by fading a snapshot
 * of the result screen out over Scene_Map (BattleTransition return
 * dither suppressed). Game over click resets to title.
 * Result title sits inside img/battleui/result_frame.png (77x48:
 * 19px left segment, 39px stretchable middle, 19px right segment);
 * procedural fallback frame renders if the asset is absent.
 * Row portrait: empty_icon_frame_mini.png (img/shared/, 48x48) with
 * $portrait:<name> -> img/faces/<name>_mini.png; no tag ->
 * img/faces/actor<id>_mini.png; missing mini = frame only (no
 * fallback to the full portrait or to actor1).
 */
(function() {
    'use strict';
    if (!window.DoctrineCore) {
        throw new Error('BattleEndScreen requires DoctrineCore loaded first');
    }
    var DC = window.DoctrineCore;

    var PLUGIN_NAME = 'BattleEndScreen';
    var params = PluginManager.parameters(PLUGIN_NAME);
    var VICTORY_ME = String(params['Victory ME'] || 'Victory2');
    var DEFEAT_ME = String(params['Defeat ME'] || 'Defeat2');
    var GAMEOVER_ME = String(params['Gameover ME'] || 'Gameover2');
    var LEVELUP_SE = String(params['Level Up SE'] || 'Up4');
    var ME_VOLUME = Math.max(0, Math.min(100, Number(params['ME Volume'] != null ? params['ME Volume'] : 90)));
    var SE_VOLUME = Math.max(0, Math.min(100, Number(params['Level Up SE Volume'] != null ? params['Level Up SE Volume'] : 90)));

    var IMG_DIR = 'img/battleui/';
    var MENU_DIR = 'img/menu/';
    var SHARED_DIR = 'img/shared/';
    var FACE_DIR = 'img/faces/';
    // Phase budget (frames @60fps): 48+42+270+132+48 = 540 = 9.0s.
    var DIM_FRAMES = 48;
    var HEADER_FRAMES = 42;
    var EXP_FRAMES = 270;
    var LOOT_FRAMES = 132;
    var SETTLE_FRAMES = 48;
    var GAMEOVER_DIM_FRAMES = DIM_FRAMES * 2;
    var GAMEOVER_FADE_FRAMES = 60;
    var REVEAL_FRAMES = 36;
    var DIM_ALPHA = 115; // simple dim; parallax stays visible/animated
    var LOOT_STAGGER = 12; // frames between item cell pops (was 7)

    var WIN_W = 470;
    var WIN_PAD_X = 26;
    var ROW_H = 76;
    var PORTRAIT_SIZE = 48;
    var ICON_SIZE = 32;
    var CELL_SIZE = 48;
    var CELL_GAP = 2;
    var CORNER = 32;
    var GAUGE_W = 184;
    var EXP_GAUGE_W = 200;
    var EXP_GAUGE_H = 12;
    var HP_GAUGE_H = 10;
    var MP_GAUGE_H = 8;
    // coin.png sheet/timing single-sourced in DoctrineCore.coin:
    // frame 0 settled, one 0..6 loop at 8f/frame after every 9s.
    // Each EndScreen owns an independent animator.
    var COIN_FRAME_W = DC.coin.frameW;
    var COIN_FRAME_H = DC.coin.frameH;
    var COIN_DISPLAY_SIZE = 30;

    // Retained only for the direct result_frame Bitmap.load below
    // (ImageManager cache would stall on a missing asset).
    var _cache = {};
    function loadBmp(name) {
        var dir = (name === 'status_window' || name === 'item_window') ?
            MENU_DIR : (name === 'coin' ||
            name === 'empty_icon_frame_mini') ? SHARED_DIR : IMG_DIR;
        return DC.skin.load(dir, name);
    }
    var clamp = DC.clamp;
    var easeOutCubic = DC.motion.easeOutCubic;
    var easeOutBack = DC.motion.easeOutBack;
    // Normalized: quad in-out replaced by the core cubic in-out.
    var easeInOut = DC.motion.easeInOutCubic;
    function textSprite(w, h, size, color, outlineW) {
        var bmp = DC.text.bitmap(w, h, '', size, color, 'left',
            outlineW != null ? outlineW : 2);
        var spr = new Sprite(bmp);
        spr._bmp = bmp;
        return spr;
    }
    function setText(spr, text, align) {
        var bmp = spr._bmp;
        bmp.clear();
        bmp.drawText(text, 0, 0, bmp.width, bmp.height, align || 'left');
        bmp._setDirty();
    }
    // Mini portrait only (see header): missing mini renders nothing
    // inside the frame; no full-portrait/actor1 fallback.
    function portraitName(actor) {
        var data = actor && actor.actor ? actor.actor() : null;
        var note = data && data.note ? String(data.note) : '';
        var m = note.match(/\$portrait\s*:\s*([^\s\r\n<>,]+)/i);
        if (m && m[1]) return m[1].replace(/\.png$/i, '').trim() + '_mini';
        return 'actor' + (actor && actor.actorId ? actor.actorId() : 1) + '_mini';
    }
    // Actor panels read formation order (slot 1,2,3), matching
    // BattleUI plates and the PartyMenu formation column.
    // BattleEngine owns the slot API; fall back to battle
    // members when it is absent (load-order safety).
    function formationMembers() {
        if (typeof $gameParty !== 'undefined' && $gameParty &&
                $gameParty.formationMembers) {
            return $gameParty.formationMembers().filter(function(a) {
                return !!a;
            });
        }
        if (typeof $gameParty !== 'undefined' && $gameParty &&
                $gameParty.battleMembers) {
            return $gameParty.battleMembers();
        }
        return [];
    }
    function gridPointsOf(actor) {
        if (window.RelicGridCore && RelicGridCore.getUnlockPoints) {
            var v = RelicGridCore.getUnlockPoints(actor);
            return typeof v === 'number' ? v : 0;
        }
        return 0;
    }
    function mixColor(c1, c2, t) {
        function p(c) { return [parseInt(c.substr(1,2),16), parseInt(c.substr(3,2),16), parseInt(c.substr(5,2),16)]; }
        var a = p(c1), b = p(c2), out = '#';
        for (var i = 0; i < 3; i++) {
            var v = Math.round(a[i] + (b[i] - a[i]) * t).toString(16);
            out += v.length < 2 ? '0' + v : v;
        }
        return out;
    }

    function expRatio(actor, level, exp) {
        if (!actor || !actor.expForLevel) return 0;
        var cur = actor.expForLevel(level);
        var next = actor.expForLevel(level + 1);
        if (next <= cur) return 1;
        return clamp((exp - cur) / (next - cur), 0, 1);
    }
    function snapshotActor(actor, gained) {
        return {
            actor: actor,
            name: actor.name(),
            dead: !!(actor.isDead && actor.isDead()),
            hpRate: actor.mhp > 0 ? clamp(actor.hp / actor.mhp, 0, 1) : 0,
            mpRate: actor.mmp > 0 ? clamp(actor.mp / actor.mmp, 0, 1) : 0,
            preLevel: actor.level,
            preExp: actor.currentExp(),
            gained: gained,
            postLevel: actor.level,
            postExp: actor.currentExp(),
            prePoints: gridPointsOf(actor),
            postPoints: gridPointsOf(actor)
        };
    }

    function EndScreen(scene, state, data) {
        this.scene = scene;
        this.state = state;
        this.data = data;
        this.frame = 0;
        this.finished = false;
        this.mePlayed = false;
        this.levelSePlayed = {};
        this.hoverKey = null;
        this.idleFrame = 0;
        this._coinAnimator = DC.coin.createAnimator();
        this._coinIcons = [];
        this.build();
    }

    EndScreen.prototype.totalFrames = function() {
        if (this.state === 'gameover') return GAMEOVER_DIM_FRAMES + GAMEOVER_FADE_FRAMES;
        return DIM_FRAMES + HEADER_FRAMES + EXP_FRAMES +
            (this.hasLoot() ? LOOT_FRAMES : 0) + SETTLE_FRAMES;
    };
    EndScreen.prototype.hasLoot = function() {
        return this.data.items.length > 0 || this.data.gold > 0;
    };
    EndScreen.prototype.expStart = function() { return DIM_FRAMES + HEADER_FRAMES; };
    EndScreen.prototype.lootStart = function() { return this.expStart() + EXP_FRAMES; };
    // Loot entries: items merged xN, gold as a normal cell last.
    EndScreen.prototype.lootEntries = function() {
        var entries = this.data.items.slice();
        if (this.data.gold > 0) {
            entries.push({ gold: true, count: this.data.gold,
                item: { name: 'Gold', iconIndex: -1 } });
        }
        return entries;
    };

    EndScreen.prototype.build = function() {
        var scene = this.scene;
        this.root = new Sprite();
        scene.addChild(this.root);
        this.dim = DC.dim.create({ opacity: 0 });
        this.root.addChild(this.dim);
        if (this.state === 'gameover') this.buildGameover();
        else this.buildStage();
    };

    EndScreen.prototype.buildGameover = function() {
        this.goImage = new Sprite(loadBmp('gameover'));
        this.goImage.anchor.x = 0.5; this.goImage.anchor.y = 0.5;
        this.goImage.x = Graphics.width / 2; this.goImage.y = Graphics.height / 2 + 50;
        this.goImage.opacity = 0;
        this.root.addChild(this.goImage);
        this.goTitle = textSprite(480, 64, 44, '#f4f4f4', 3);
        this.goTitle.anchor.x = 0.5; this.goTitle.anchor.y = 0.5;
        this.goTitle.x = Graphics.width / 2; this.goTitle.y = Graphics.height / 2 - 120;
        this.goTitle.opacity = 0;
        setText(this.goTitle, 'GAMEOVER', 'center');
        this.root.addChild(this.goTitle);
    };

    // Procedural 77x48 result frame fallback (19/39/19 segments).
    function fallbackFrameBitmap() {
        var bmp = new Bitmap(77, 48), ctx = bmp._context;
        ctx.save();
        ctx.fillStyle = '#faf3e5';
        ctx.strokeStyle = '#262b44'; ctx.lineWidth = 3;
        ctx.fillRect(2, 2, 73, 44); ctx.strokeRect(2, 2, 73, 44);
        DC.diamond.draw(ctx, 10, 24, 7, 9, '#f5a61b', '#262b44', 3);
        DC.diamond.draw(ctx, 67, 24, 7, 9, '#f5a61b', '#262b44', 3);
        ctx.restore();
        bmp._setDirty();
        return bmp;
    }

    EndScreen.prototype.buildStage = function() {
        var rows = this.data.actors.length;
        var statusH = 18 + rows * ROW_H + 6;
        var entries = this.lootEntries();
        var lootH = 0;
        this.lootCols = Math.max(1, Math.floor((WIN_W - WIN_PAD_X * 2 + CELL_GAP) / (CELL_SIZE + CELL_GAP)));
        if (this.hasLoot()) {
            var lootRows = Math.min(3, Math.max(1, Math.ceil(entries.length / this.lootCols)));
            lootH = 18 + lootRows * (CELL_SIZE + CELL_GAP) + 14;
        }
        var totalH = 48 + 20 + statusH + (this.hasLoot() ? 14 + lootH : 0);
        var top = Math.round((Graphics.height - totalH) / 2);
        this.stage = new Sprite();
        this.stage.x = Graphics.width / 2;
        this.stage.y = top;
        this.root.addChild(this.stage);

        this.buildFireflies();

        // Header: result_frame three-slice, segments slide together.
        this.header = new Sprite();
        this.header.y = 24;
        this.stage.addChild(this.header);
        var titleText = this.state === 'victory' ? 'VICTORY' : 'DEFEAT';
        var titleSize = 24;
        var textW = DC.text.width(titleText, titleSize);
        var midW = Math.max(39, textW + 28);
        var frameW = 19 + midW + 19;
        this.frameW = frameW; this.frameMidW = midW;
        // Bitmap.load directly, NOT ImageManager: a missing result_frame
        // in the ImageManager cache makes isReady() throw forever and
        // Scene_Map never starts. Fallback frame covers absence.
        if (!_cache.result_frame_direct) {
            _cache.result_frame_direct = Bitmap.load(IMG_DIR + 'result_frame.png');
            _cache.result_frame_direct.smooth = false;
        }
        this.frameBmp = _cache.result_frame_direct;
        this.frameFallback = fallbackFrameBitmap();
        this.frameLeft = new Sprite(); this.frameMid = new Sprite(); this.frameRight = new Sprite();
        this.frameLeft.anchor.y = 0.5; this.frameMid.anchor.y = 0.5; this.frameRight.anchor.y = 0.5;
        this.header.addChild(this.frameLeft);
        this.header.addChild(this.frameMid);
        this.header.addChild(this.frameRight);
        this.title = textSprite(textW + 8, 34, titleSize, '#f4f4f4', 3);
        this.title.anchor.x = 0.5; this.title.anchor.y = 0.5;
        setText(this.title, titleText, 'center');
        this.header.addChild(this.title);
        this.syncFrameBitmap();

        // Status window floating over dimmed battlefield (no white card).
        var statusCY = 48 + 20 + statusH / 2;
        this.statusCont = new Sprite();
        this.statusCont.y = statusCY;
        this.stage.addChild(this.statusCont);
        this.statusWin = DC.skin.createNineSlice(MENU_DIR, 'status_window',
            { fallbackKind: 'status', corner: CORNER, width: WIN_W, height: statusH });
        this.statusWin.x = -WIN_W / 2; this.statusWin.y = -statusH / 2;
        this.statusCont.addChild(this.statusWin);
        this.rowSprites = [];
        for (var i = 0; i < rows; i++) {
            this.buildRow(this.data.actors[i],
                -statusH / 2 + 18 + i * ROW_H);
        }

        // Loot window.
        this.lootCells = [];
        if (this.hasLoot()) {
            var lootCY = 48 + 20 + statusH + 14 + lootH / 2;
            this.lootCont = new Sprite();
            this.lootCont.y = lootCY;
            this.stage.addChild(this.lootCont);
            this.lootWin = DC.skin.createNineSlice(MENU_DIR, 'item_window',
                { fallbackKind: 'item', corner: CORNER, width: WIN_W, height: lootH });
            this.lootWin.x = -WIN_W / 2; this.lootWin.y = -lootH / 2;
            this.lootCont.addChild(this.lootWin);
            this.buildLoot(entries, lootH);
        }
        this.tooltip = DC.tooltip.create(
            { delay: 24, fontSize: 14, border: '#f7b643' });
        this.root.addChild(this.tooltip);
    };

    EndScreen.prototype.syncFrameBitmap = function() {
        // Settled: authored frame applied, or fallback applied
        // after a load error; neither can change afterwards.
        if (this._frameSettled) return;
        var bmp = this.frameBmp;
        var ready = bmp && bmp.isReady() && bmp.width >= 77 && bmp.height >= 48 &&
            !(bmp.isError && bmp.isError());
        var src = ready ? bmp : this.frameFallback;
        if (ready || (bmp && bmp.isError && bmp.isError())) {
            this._frameSettled = true;
        }
        if (this._frameSrc === src) return;
        this._frameSrc = src;
        this.frameLeft.bitmap = src; this.frameLeft.setFrame(0, 0, 19, 48);
        this.frameMid.bitmap = src; this.frameMid.setFrame(19, 0, 39, 48);
        this.frameMid.scale.x = this.frameMidW / 39;
        this.frameRight.bitmap = src; this.frameRight.setFrame(58, 0, 19, 48);
    };

    // Fireflies preset across the whole screen, behind the windows:
    // screen-space emitter centered on Graphics, spawn rect covering
    // the full frame. Particle sprites are reparented into root
    // above the dim and below the stage (index 1) on spawn, so they
    // stay behind header/status/loot and exempt from applyFade,
    // which would fade the shared particle layer container to 0.
    // Density: preset max is 42 over 520x300; 72 over the full
    // frame is about half that density. Burst 2 / interval 3 fills
    // in ~108f with spread opacity-pulse phases (an initialBurst
    // would pulse in unison). Victory/defeat only: buildStage is
    // not called for gameover, whose black sequence is unchanged.
    // Stopped in destroy(), so nothing leaks into Scene_Map; the
    // exit snapshot still carries the fireflies in its fade.
    EndScreen.prototype.buildFireflies = function() {
        this._fireflies = null;
        if (!window.ParticlePresets || !window.ParticlePresets.start) return;
        var self = this;
        this._fireflies = window.ParticlePresets.start('fireflies',
            Graphics.width / 2, Graphics.height / 2, {
                tag: 'battleendscreen:fireflies', priority: 'high',
                layer: 'overlay', space: 'screen', depthSort: false,
                width: Graphics.width, height: Graphics.height,
                interval: 3, burstCount: 2, maxParticles: 72,
                onSpawn: function(p) {
                    if (!self.root || !p || !p.sprite) return;
                    if (p.sprite.parent === self.root) return;
                    if (p.sprite.parent) p.sprite.parent.removeChild(p.sprite);
                    self.root.addChildAt(p.sprite,
                        Math.min(1, self.root.children.length));
                }
            });
    };

    EndScreen.prototype.buildRow = function(a, ry) {
        var row = { data: a };
        var cont = new Sprite();
        cont.y = ry;
        cont.opacity = 0;
        this.statusCont.addChild(cont);
        row.cont = cont;
        var px = -WIN_W / 2 + WIN_PAD_X;
        // Name + Lv. on one line above the icon: 'Harold Lv. 5'.
        var nameText = a.name;
        row.nameSpr = textSprite(DC.text.width(nameText, 15) + 4, 20, 15,
            a.dead ? '#88a3b6' : '#f4f4f4', 2);
        row.nameSpr.x = px; row.nameSpr.y = -4;
        setText(row.nameSpr, nameText);
        cont.addChild(row.nameSpr);
        row.lv = textSprite(280, 20, 13, '#f7b643', 2);
        row.lv.x = px + DC.text.width(nameText, 15) + 10; row.lv.y = -2;
        cont.addChild(row.lv);
        // Icon; gauges touch its right edge like BattleUI plates.
        var frame = new Sprite(loadBmp('empty_icon_frame_mini'));
        frame.x = px; frame.y = 18;
        frame.opacity = a.dead ? 140 : 255;
        cont.addChild(frame);
        var portrait = new Sprite(DC.skin.load(FACE_DIR, portraitName(a.actor)));
        portrait.x = px; portrait.y = 18;
        portrait.opacity = a.dead ? 105 : 255;
        if (a.dead) DC.state.setDesaturation(portrait, 1);
        cont.addChild(portrait);
        row.portrait = portrait;
        var gx = px + PORTRAIT_SIZE + 3;
        row.miniGaugeSpr = DC.gauge.createMini(a.actor);
        row.miniGaugeSpr.x = gx; row.miniGaugeSpr.y = 18;
        cont.addChild(row.miniGaugeSpr);
        row.hpSpr = row.miniGaugeSpr;
        row.mpSpr = row.miniGaugeSpr;
        row.expBmp = new Bitmap(EXP_GAUGE_W, EXP_GAUGE_H);
        row.expSpr = new Sprite(row.expBmp);
        row.expSpr.x = gx; row.expSpr.y = 18 + DC.gauge.miniH + 3;
        cont.addChild(row.expSpr);
        // '+123 EXP' beside the EXP gauge, tight digits, no background.
        row.digits = textSprite(150, 24, 16, a.dead ? '#88a3b6' : '#f4f4f4', 2);
        row.digits.x = gx + EXP_GAUGE_W + 12;
        // Aligned to the MP gauge row: middle of the actor panel.
        row.digits.y = row.miniGaugeSpr.y - 4;
        cont.addChild(row.digits);
        row.slotStart = [0, 0, 0]; row.slotSteps = [0, 0, 0]; row.slotDir = [1, -1, 1];
        var target = a.gained;
        var tDigits = [Math.floor(target / 100) % 10, Math.floor(target / 10) % 10, target % 10];
        for (var i = 0; i < 3; i++) {
            row.slotStart[i] = Math.floor(Math.random() * 10);
            var base = 26 + i * 14;
            var rem = ((tDigits[i] - row.slotStart[i] - row.slotDir[i] * base) % 10 + 10) % 10;
            row.slotSteps[i] = base + (row.slotDir[i] > 0 ? rem : (10 - rem) % 10);
            var landed = ((row.slotStart[i] + row.slotDir[i] * row.slotSteps[i]) % 10 + 10) % 10;
            if (landed !== tDigits[i]) row.slotSteps[i] += ((tDigits[i] - landed) * row.slotDir[i] % 10 + 10) % 10;
        }
        row.targetDigits = tDigits;
        row._hpDrawn = -1; row._mpDrawn = -1;
        this.rowSprites.push(row);
        DC.gauge.draw(row.expBmp, { kind: 'exp', rainbow: true, hue: 0,
            ratio: expRatio(a.actor, a.preLevel, a.preExp) });
        row.miniGaugeSpr.refreshMini({ hp: 0, mp: 0 });
        setText(row.lv, 'Lv. ' + a.preLevel);
        setText(row.digits, '+' + row.slotStart.join('') + ' EXP');
    };

    EndScreen.prototype.buildLoot = function(entries, lootH) {
        var iconSet = ImageManager.loadSystem('IconSet');
        var innerW = WIN_W - WIN_PAD_X * 2;
        var gridW = this.lootCols * (CELL_SIZE + CELL_GAP) - CELL_GAP;
        var startX = -gridW / 2;
        var startY = -lootH / 2 + 18;
        var maxCells = this.lootCols * 3;
        var shown = Math.min(entries.length, maxCells);
        // Empty-slot grid under loot cells (loot window only exists
        // when hasLoot; zero loot stays collapsed, no window/grid).
        var lootRows = Math.min(3, Math.max(1,
            Math.ceil(entries.length / this.lootCols)));
        var lootGrid = DC.iconCell.grid({
            cols: this.lootCols, rows: lootRows,
            cellW: CELL_SIZE, cellH: CELL_SIZE,
            pitchX: CELL_SIZE + CELL_GAP,
            pitchY: CELL_SIZE + CELL_GAP
        });
        lootGrid.x = startX;
        lootGrid.y = startY;
        this.lootCont.addChild(lootGrid);
        this.lootGrid = lootGrid;
        for (var i = 0; i < shown; i++) {
            var entry = entries[i];
            var col = i % this.lootCols, r = Math.floor(i / this.lootCols);
            var cell = new Sprite();
            cell._baseX = startX + col * (CELL_SIZE + CELL_GAP) + CELL_SIZE / 2;
            cell._baseY = startY + r * (CELL_SIZE + CELL_GAP) + CELL_SIZE / 2;
            cell.x = cell._baseX; cell.y = cell._baseY;
            cell.opacity = 0;
            var iconCell = DC.iconCell.create({
                size: CELL_SIZE,
                plateFill: 'rgba(12,14,24,0.35)',
                plateStroke: 'rgba(244,244,244,0.45)'
            });
            cell.addChild(iconCell);
            cell._iconCell = iconCell;
            if (entry.gold) {
                iconCell.setIcon(loadBmp('coin'), {
                    x: (this._coinAnimator ?
                        this._coinAnimator.frame : 0) * COIN_FRAME_W,
                    y: 0,
                    width: COIN_FRAME_W, height: COIN_FRAME_H
                });
                if (!this._coinIcons) this._coinIcons = [];
                this._coinIcons.push(iconCell._icon);
                this._syncCoinIcons();
            } else {
                var idx = entry.item.iconIndex || 0;
                iconCell.setIcon(iconSet, {
                    x: (idx % 16) * 32, y: Math.floor(idx / 16) * 32,
                    width: 32, height: 32
                });
            }
            iconCell.setQuantity(entry.gold ? String(entry.count)
                : 'x' + entry.count);
            // Gold snake highlight chasing the cell border (core rect
            // snake, gold semantics preserved).
            cell._snakeSpr = DC.snake.createRect({
                color: 'gold', thickness: 3, length: 26, speed: 2,
                pad: 2, glide: 1, autoUpdate: false
            });
            cell.addChild(cell._snakeSpr);
            cell._entry = entry;
            cell._index = i;
            cell._hoverT = 0;
            this.lootCont.addChild(cell);
            this.lootCells.push(cell);
        }
        if (entries.length > maxCells) {
            var more = textSprite(120, 16, 11, '#f4f4f4', 2);
            more.x = startX; more.y = lootH / 2 - 24;
            setText(more, '+' + (entries.length - maxCells) + ' more');
            this.lootCont.addChild(more);
        }
    };

    EndScreen.prototype._syncCoinIcons = function() {
        var frame = this._coinAnimator ? this._coinAnimator.frame : 0;
        var icons = this._coinIcons || [];
        // C3: settled frame + icon set already synced (and the
        // bitmap was ready then) = no setFrame re-assert. A
        // not-ready bitmap leaves _coinSynced false so late
        // load still retries next frame.
        if (this._coinSynced && this._coinSyncedFrame === frame &&
                this._coinSyncedCount === icons.length) return;
        var allReady = true;
        for (var i = 0; i < icons.length; i++) {
            if (!DC.coin.setFrame(icons[i], frame,
                    COIN_DISPLAY_SIZE)) {
                allReady = false;
            }
        }
        this._coinSynced = allReady;
        this._coinSyncedFrame = frame;
        this._coinSyncedCount = icons.length;
    };

    EndScreen.prototype.playMe = function(name) {
        if (!name) return;
        try { AudioManager.playMe({ name: name, volume: ME_VOLUME, pitch: 100, pan: 0 }); }
        catch (e) { /* missing ME fails silently */ }
    };
    EndScreen.prototype.playSe = function(name) {
        if (!name) return;
        try { AudioManager.playSe({ name: name, volume: SE_VOLUME, pitch: 100, pan: 0 }); }
        catch (e) { /* missing SE fails silently */ }
    };

    EndScreen.prototype.skipToEnd = function() {
        this.frame = this.totalFrames();
        this.render(true);
        this.finished = true;
    };

    // BattleBack drift normally runs in an inner Scene_Battle.update
    // wrapper; outer wrappers (message-busy gating) can stall it during
    // the end screen. The scene hook detects the stall; drive drift
    // here so parallax plays normally behind the dim.
    EndScreen.prototype.updateParallax = function() {
        var scene = this.scene;
        if (!scene || !scene._bbLayers || !this._parallaxStalled) return;
        if (scene._bbFocusX != null) {
            scene._bbFocusX += (0 - scene._bbFocusX) * 0.1666;
        }
        for (var i = 0; i < scene._bbLayers.length; i++) {
            var layer = scene._bbLayers[i];
            var cfg = layer._bbCfg;
            if (!cfg || !layer.origin) continue;
            layer.origin.x += cfg.drift || 0;
            var layerBmp = layer.bitmap;
            if (layerBmp && layerBmp.isReady() &&
                    layerBmp.width > 0) {
                layer.origin.x %= layerBmp.width;
            }
            if (scene._bbFocusX != null) {
                layer.x = -scene._bbFocusX * 18 * (cfg.depth || 0);
            }
        }
    };

    EndScreen.prototype.update = function() {
        this.updateParallax();
        // Inner-update gates (TopMessageStrip message gate,
        // BattleTransition phases) can stall the inner battle
        // update, so Scene_Base (and with it the ParticleCore
        // clock) never ticks and the fireflies would freeze at
        // their initial burst. The wrapper's parallax probe
        // detects the stall; drive Scene_Base once per frame in
        // that case, as updateParallax drives drift. render()'s
        // applyFade below re-fades battlers/windows after their
        // updates. Gameover has no fireflies and is not driven.
        if (this._fireflies && (this._parallaxStalled ||
            (typeof $gameMessage !== 'undefined' &&
            $gameMessage.isBusy && $gameMessage.isBusy() &&
            !($gameMessage.scrollMode && $gameMessage.scrollMode())))) {
            Scene_Base.prototype.update.call(this.scene);
        }
        if (!this._coinAnimator) {
            this._coinAnimator = DC.coin.createAnimator();
        }
        DC.coin.updateAnimator(this._coinAnimator);
        // Gated sync: frame changes and late bitmap load only.
        this._syncCoinIcons();
        var input = this.frame > 6 &&
            (TouchInput.isTriggered() || Input.isTriggered('ok') ||
             Input.isTriggered('cancel') || Input.isTriggered('escape'));
        if (input) {
            if (!this.finished) { this.skipToEnd(); return 'skipped'; }
            return 'exit';
        }
        if (!this.finished) {
            this.frame++;
            if (this.frame >= this.totalFrames()) {
                this.frame = this.totalFrames();
                this.finished = true;
            }
            this.render(false);
        } else {
            // Idle clock keeps snake/hover alive indefinitely
            // after the sequence completes; frame stays at total.
            this.idleFrame++;
            this.render(true);
        }
        this.updateHover();
        if (this.root) this.root.update();
        return null;
    };

    // C2/C3: fade targets are collected once (rebuilt only
    // when scene/battleField child counts change); per frame
    // is a scalar compare-write per cached node, so settled
    // dim re-asserts against battler opacity resets without
    // re-traversing the display list or allocating list arrays.
    EndScreen.prototype._collectFadeTargets = function() {
        var scene = this.scene;
        var targets = [];
        var self = this;
        function walk(node, depth) {
            if (!node || depth > 6 || node._bbKey) return;
            var entry = { node: node, op: null, contentsOp: null };
            if (!node._subMenuGrayHudLayer && node.opacity != null) {
                if (node._besFadeOp == null) {
                    node._besFadeOp = node.opacity;
                }
                entry.op = node._besFadeOp;
            }
            if (node.contentsOpacity != null) {
                if (node._besFadeContentsOp == null) {
                    node._besFadeContentsOp = node.contentsOpacity;
                }
                entry.contentsOp = node._besFadeContentsOp;
            }
            if (entry.op != null || entry.contentsOp != null) {
                targets.push(entry);
            }
            var kids = node.children;
            if (kids) {
                for (var i = 0; i < kids.length; i++) {
                    walk(kids[i], depth + 1);
                }
            }
        }
        var sceneKids = scene.children || [];
        for (var i = 0; i < sceneKids.length; i++) {
            var child = sceneKids[i];
            if (child === self.root || child === scene._battleField ||
                child === scene._back1Sprite ||
                child === scene._back2Sprite ||
                child._bbKey) continue;
            walk(child, 0);
        }
        if (scene._battleField && scene._battleField.children) {
            var fieldKids = scene._battleField.children;
            for (var j = 0; j < fieldKids.length; j++) {
                if (fieldKids[j]._bbKey) continue;
                walk(fieldKids[j], 0);
            }
        }
        this._fadeTargets = targets;
        this._fadeSceneCount = sceneKids.length;
        this._fadeFieldCount = scene._battleField &&
            scene._battleField.children ?
            scene._battleField.children.length : -1;
    };
    EndScreen.prototype.applyFade = function(dimT) {
        var scene = this.scene;
        var sceneCount = scene.children ? scene.children.length : 0;
        var fieldCount = scene._battleField &&
            scene._battleField.children ?
            scene._battleField.children.length : -1;
        if (!this._fadeTargets ||
                this._fadeSceneCount !== sceneCount ||
                this._fadeFieldCount !== fieldCount) {
            this._collectFadeTargets();
        }
        var keep = 1 - dimT;
        var targets = this._fadeTargets;
        for (var i = 0; i < targets.length; i++) {
            var entry = targets[i];
            if (entry.op != null) {
                var nextOp = Math.round(entry.op * keep);
                if (entry.node.opacity !== nextOp) {
                    entry.node.opacity = nextOp;
                }
            }
            if (entry.contentsOp != null) {
                var nextContents = Math.round(
                    entry.contentsOp * keep);
                if (entry.node.contentsOpacity !== nextContents) {
                    entry.node.contentsOpacity = nextContents;
                }
            }
        }
    };

    EndScreen.prototype.render = function(final) {
        var f = this.frame;
        if (this.state === 'gameover') { this.renderGameover(f, final); return; }
        var dimT = easeOutCubic(f / DIM_FRAMES);
        var dimTarget = Math.round(DIM_ALPHA * dimT);
        if (this.dim.opacity !== dimTarget ||
                this.dim._targetOpacity !== dimTarget) {
            this.dim.setTarget(dimTarget, true);
        }
        this.applyFade(dimT);

        // Fireflies run on the particle core clock behind the
        // windows; no per-frame work here.

        // Header frame segments slide together, title stamps in.
        // C3: once both tweens complete and final values are
        // applied, the section is settled and skipped.
        this.syncFrameBitmap();
        if (!this._headerSettled) {
            var headT = clamp((f - DIM_FRAMES) / HEADER_FRAMES, 0, 1);
            var he = easeOutCubic(headT);
            var slide = (1 - he) * 90;
            this.frameLeft.x = -this.frameW / 2 - slide;
            this.frameMid.scale.x = (this.frameMidW / 39) *
                Math.max(0.02, he);
            this.frameMid.x = -(this.frameMidW * he) / 2;
            this.frameRight.x = this.frameW / 2 - 19 + slide;
            this.frameLeft.opacity = this.frameMid.opacity =
                this.frameRight.opacity = Math.round(255 * he);
            var titleT = clamp((f - DIM_FRAMES - 10) / 22, 0, 1);
            var ts = 1.7 - 0.7 * easeOutBack(titleT);
            this.title.scale.x = ts; this.title.scale.y = ts;
            this.title.opacity = Math.round(255 * easeOutCubic(titleT));
            if (headT >= 1 && titleT >= 1) this._headerSettled = true;
        }
        if (!this.mePlayed && f >= DIM_FRAMES) {
            this.mePlayed = true;
            this.playMe(this.state === 'victory' ? VICTORY_ME : DEFEAT_ME);
        }

        // Status window expands in; rows slide staggered.
        if (!this._statusSettled) {
            var winT = clamp((f - DIM_FRAMES - 6) / 30, 0, 1);
            var we = easeOutBack(winT);
            this.statusCont.scale.x = 0.94 + 0.06 * we;
            this.statusCont.scale.y = 0.82 + 0.18 * we;
            this.statusCont.opacity =
                Math.round(255 * easeOutCubic(winT));
            var rowsDone = winT >= 1;
            for (var i = 0; i < this.rowSprites.length; i++) {
                var row = this.rowSprites[i];
                var rt = DC.motion.staggerT(f - DIM_FRAMES - 14,
                    i * 3, 24);
                if (rt < 1) rowsDone = false;
                row.cont.x = -46 * (1 - easeOutCubic(rt));
                row.cont.opacity = Math.round(255 * easeOutCubic(rt));
                var ps = 0.7 + 0.3 * easeOutBack(rt);
                row.portrait.scale.x = ps; row.portrait.scale.y = ps;
            }
            if (rowsDone) this._statusSettled = true;
        }

        // EXP phase.
        var expT = clamp((f - this.expStart()) / EXP_FRAMES, 0, 1);
        if ((f >= this.expStart() && expT < 1) || (expT >= 1 && !this._expFinalDrawn)) {
            if (expT >= 1) this._expFinalDrawn = true;
            for (var r = 0; r < this.rowSprites.length; r++) {
                this.renderRow(this.rowSprites[r], expT, f);
            }
        }

        // Loot window expands; cells pop in sequence. After
        // settling, updateHover owns cell scale/y (hover lift).
        if (this.hasLoot() && !this._lootSettled) {
            var lootF = f - this.lootStart();
            var lwT = clamp(lootF / 30, 0, 1);
            var lwe = easeOutBack(lwT);
            this.lootCont.scale.x = 0.94 + 0.06 * lwe;
            this.lootCont.scale.y = 0.7 + 0.3 * lwe;
            this.lootCont.opacity = Math.round(255 * easeOutCubic(lwT));
            var cellsDone = lwT >= 1;
            for (var j = 0; j < this.lootCells.length; j++) {
                var cell = this.lootCells[j];
                var ct = DC.motion.staggerT(lootF - 10,
                    j * (LOOT_STAGGER / 3), 20);
                if (ct < 1) cellsDone = false;
                var ce = easeOutBack(ct);
                cell.opacity = Math.round(255 * easeOutCubic(ct));
                cell._popScale = Math.max(0.01, ce);
                cell.y = cell._baseY + 16 * (1 - easeOutCubic(ct)) -
                    cell._hoverT * 4;
                var cs = cell._popScale * (1 + cell._hoverT * 0.14);
                cell.scale.x = cs; cell.scale.y = cs;
            }
            if (cellsDone) this._lootSettled = true;
        }
    };

    EndScreen.prototype.renderRow = function(row, expT, frame) {
        var a = row.data;
        var e = easeInOut(expT);
        // HP/MP fills sweep in early with shine, then hold.
        var fillT = easeOutCubic(clamp(expT / 0.22, 0, 1));
        var hpRatio = a.hpRate * fillT, mpRatio = a.mpRate * fillT;
        var shine = expT < 0.3 ? (expT / 0.3) * GAUGE_W : -1;
        var miniKey = Math.round(hpRatio * 200) * 1000 +
            Math.round(mpRatio * 200);
        if (row._hpDrawn !== miniKey) {
            row._hpDrawn = miniKey; row._mpDrawn = miniKey;
            if (!row._miniOpts) row._miniOpts = { hp: 0, mp: 0 };
            row._miniOpts.hp = Math.round(a.actor.mhp * hpRatio);
            row._miniOpts.mp = Math.round(a.actor.mmp * mpRatio);
            row.miniGaugeSpr.refreshMini(row._miniOpts);
        }

        // EXP endpoints are snapshot constants: compute once.
        if (row._preProg == null) {
            row._preProg = a.preLevel +
                expRatio(a.actor, a.preLevel, a.preExp);
            row._postProg = a.postLevel +
                expRatio(a.actor, a.postLevel, a.postExp);
            row._postRatio = expRatio(a.actor, a.postLevel,
                a.postExp);
        }
        var preProg = row._preProg;
        var postProg = row._postProg;
        var prog = preProg + (postProg - preProg) * e;
        var ratio = prog - Math.floor(prog);
        if (expT >= 1) ratio = row._postRatio;
        var hue = expT < 1 ? (frame * 1.2) % 360 : 0;
        var expShine = expT < 1 ?
            ((frame * 3) % (EXP_GAUGE_W + 80)) - 40 : -1;
        if (!row._expDrawOpts) {
            row._expDrawOpts = { kind: 'exp', ratio: 0,
                rainbow: true, hue: 0, shineX: null };
        }
        row._expDrawOpts.ratio = ratio;
        row._expDrawOpts.hue = hue;
        row._expDrawOpts.shineX = expShine >= 0 ? expShine : null;
        DC.gauge.draw(row.expBmp, row._expDrawOpts);

        var digitKey = 0;
        for (var i = 0; i < 3; i++) {
            var settleAt = i === 0 ? 0.72 : (i === 1 ? 0.86 : 1.0);
            var dt = clamp(expT / settleAt, 0, 1);
            var steps = Math.floor(row.slotSteps[i] *
                (1 - Math.pow(1 - dt, 2)));
            var digit = ((row.slotStart[i] +
                row.slotDir[i] * steps) % 10 + 10) % 10;
            if (dt >= 1) digit = row.targetDigits[i];
            digitKey = digitKey * 10 + digit;
        }
        if (row._digitKey !== digitKey) {
            row._digitKey = digitKey;
            var d0 = Math.floor(digitKey / 100);
            var d1 = Math.floor(digitKey / 10) % 10;
            var d2 = digitKey % 10;
            setText(row.digits, '+' + d0 + d1 + d2 + ' EXP');
            row._digitTick = 5;
        }
        if (row._digitTick > 0) {
            row._digitTick--;
            var ds = 1 + row._digitTick * 0.03;
            row.digits.scale.x = ds; row.digits.scale.y = ds;
        } else if (row.digits.scale.x !== 1 ||
                row.digits.scale.y !== 1) {
            row.digits.scale.x = 1; row.digits.scale.y = 1;
        }

        var leveled = a.postLevel > a.preLevel;
        var shownLevel = a.preLevel;
        var gold = 0;
        if (leveled) {
            var crossE = postProg > preProg ?
                clamp((a.preLevel + 1 - preProg) / (postProg - preProg), 0.15, 0.9) : 0.6;
            if (e >= crossE) shownLevel = a.postLevel;
            gold = clamp(1 - Math.abs(e - crossE) / 0.28, 0, 1);
            if (expT >= 1) gold = 0;
            var key = a.actor.actorId ? a.actor.actorId() : a.name;
            if (e >= crossE && !this.levelSePlayed[key]) {
                this.levelSePlayed[key] = true;
                this.playSe(LEVELUP_SE);
            }
        }
        var points = Math.max(0, a.postPoints - a.prePoints);
        var lvText = 'Lv. ' + shownLevel;
        if (leveled && shownLevel === a.postLevel) {
            lvText += ' + ' + points + ' Grid Points';
        }
        // Quantized gold: mixColor string built only when the
        // rendered color step changes.
        var goldQ = gold > 0.03 ? Math.round(gold * 50) : 0;
        if (row._lvGoldQ !== goldQ) {
            row._lvGoldQ = goldQ;
            row._lvColor = goldQ > 0 ?
                mixColor('#f7b643', '#fce2b3', goldQ / 50) : '#f7b643';
        }
        var lvColor = row._lvColor;
        if (row.lv._bmp.textColor !== lvColor) {
            row.lv._bmp.textColor = lvColor;
        }
        if (row._lvText !== lvText || row._lvDrawnColor !== lvColor) {
            row._lvText = lvText; row._lvDrawnColor = lvColor;
            setText(row.lv, lvText);
        }
        var lvScale = 1 + gold * 0.18;
        if (row.lv.scale.x !== lvScale) row.lv.scale.x = lvScale;
        if (row.lv.scale.y !== lvScale) row.lv.scale.y = lvScale;
    };

    EndScreen.prototype.renderGameover = function(f, final) {
        if (!this.mePlayed) {
            this.mePlayed = true;
            AudioManager.fadeOutBgm(1);
            this.playMe(GAMEOVER_ME);
        }
        var dimT = easeInOut(f / GAMEOVER_DIM_FRAMES);
        var dimTarget = Math.round(255 * dimT);
        if (this.dim.opacity !== dimTarget ||
                this.dim._targetOpacity !== dimTarget) {
            this.dim.setTarget(dimTarget, true);
        }
        this.applyFade(dimT);
        var fadeT = clamp((f - GAMEOVER_DIM_FRAMES * 0.7) /
            GAMEOVER_FADE_FRAMES, 0, 1);
        var bmp = this.goImage.bitmap;
        var hasImage = bmp && bmp.isReady() && bmp.width > 0 &&
            !(bmp.isError && bmp.isError());
        // C3: settled once fade completes with the image state
        // resolved (ready or error); late load reopens the gate.
        if (this._gameoverSettled &&
                this._gameoverHasImage === hasImage) return;
        // Native size, never stretched.
        if (this.goImage.scale.x !== 1) this.goImage.scale.x = 1;
        if (this.goImage.scale.y !== 1) this.goImage.scale.y = 1;
        var goOpacity = hasImage ?
            Math.round(255 * easeOutCubic(fadeT)) : 0;
        if (this.goImage.opacity !== goOpacity) {
            this.goImage.opacity = goOpacity;
        }
        var titleOpacity = Math.round(255 * easeOutCubic(fadeT));
        if (this.goTitle.opacity !== titleOpacity) {
            this.goTitle.opacity = titleOpacity;
        }
        var ts = 1.35 - 0.35 * easeOutBack(fadeT);
        if (this.goTitle.scale.x !== ts) this.goTitle.scale.x = ts;
        if (this.goTitle.scale.y !== ts) this.goTitle.scale.y = ts;
        if (fadeT >= 1 && dimT >= 1 &&
                (hasImage || (bmp && bmp.isError && bmp.isError()))) {
            this._gameoverSettled = true;
            this._gameoverHasImage = hasImage;
        }
    };

    EndScreen.prototype.updateHover = function() {
        if (!this.tooltip || !this.hasLoot() ||
                this.frame < this.lootStart() + 16) {
            if (this.tooltip) this.tooltip.hide();
            return;
        }
        // C1: scalar pointer read, no pos object per frame.
        var px = DC.pointer.x(), py = DC.pointer.y();
        var hovered = null;
        for (var i = 0; i < this.lootCells.length; i++) {
            var cell = this.lootCells[i];
            if (cell.opacity < 200) continue;
            var gx = this.stage.x +
                (this.lootCont.x + cell.x) * this.lootCont.scale.x;
            var gy = this.stage.y + this.lootCont.y +
                cell.y * this.lootCont.scale.y;
            var half = CELL_SIZE / 2 + 2;
            if (px >= gx - half && px <= gx + half &&
                    py >= gy - half && py <= gy + half) {
                hovered = cell; break;
            }
        }
        for (var j = 0; j < this.lootCells.length; j++) {
            var c = this.lootCells[j];
            var target = (c === hovered) ? 1 : 0;
            if (c._hoverT !== target) {
                c._hoverT += (target - c._hoverT) * 0.35;
                if (Math.abs(target - c._hoverT) < 0.02) {
                    c._hoverT = target;
                }
            }
            var cs = (c._popScale || 1) * (1 + c._hoverT * 0.14);
            if (c.scale.x !== cs) c.scale.x = cs;
            if (c.scale.y !== cs) c.scale.y = cs;
            var cellY = c._baseY - c._hoverT * 4;
            if (c.y !== cellY) c.y = cellY;
            if (c === hovered) {
                // Snake phase advances per frame by design.
                c._snakeSpr.showRect(-CELL_SIZE / 2, -CELL_SIZE / 2,
                    CELL_SIZE, CELL_SIZE, true, c._iconCell);
                c._snakeShown = true;
            } else if (c._snakeShown) {
                c._snakeSpr.hide();
                c._snakeShown = false;
            }
        }
        if (!hovered) {
            this.hoverKey = null;
            this.tooltip.hide();
            return;
        }
        this.hoverKey = hovered._index;
        if (this._hoverTextIndex !== hovered._index) {
            this._hoverTextIndex = hovered._index;
            this._hoverText = hovered._entry.item.name +
                ' \u00b7 x' + hovered._entry.count;
        }
        this.tooltip.updateHover(hovered._index,
            this._hoverText, px, py);
    };

    EndScreen.prototype.destroy = function() {
        // Stop the firefly emitter and kill its particles before the
        // root goes, so none survive into Scene_Map / Scene_Title.
        if (this._fireflies) {
            if (this._fireflies.stop) this._fireflies.stop();
            this._fireflies = null;
        }
        if (this.root && this.root.parent) this.root.parent.removeChild(this.root);
        this.root = null;
    };
    window.BattleEndScreen = {
        isActive: function(scene) { return !!(scene && scene._battleEndScreen); },
        _pendingReveal: function() { return !!_pendingReveal; }
    };

    // ================================================================
    // Exit reveal: snapshot of the result screen fades out over
    // Scene_Map. BattleTransition return dither suppressed via flag.
    // ================================================================
    var _pendingReveal = null;
    var _BES_Map_start = Scene_Map.prototype.start;
    Scene_Map.prototype.start = function() {
        if (_BES_Map_start) _BES_Map_start.call(this);
        if (_pendingReveal) {
            var spr = new Sprite(_pendingReveal);
            spr.opacity = 255;
            this.addChild(spr);
            this._besReveal = { spr: spr, frame: 0 };
            _pendingReveal = null;
        }
    };
    var _BES_Map_update = Scene_Map.prototype.update;
    Scene_Map.prototype.update = function() {
        // Attach here too: Scene_Map.start does not refire on battle pop
        // in this project (scene instance retained across battle).
        if (_pendingReveal && !this._besReveal) {
            var spr2 = new Sprite(_pendingReveal);
            spr2.opacity = 255;
            this.addChild(spr2);
            this._besReveal = { spr: spr2, frame: 0 };
            _pendingReveal = null;
        }
        if (_BES_Map_update) _BES_Map_update.call(this);
        var reveal = this._besReveal;
        if (!reveal) return;
        reveal.frame++;
        var t = clamp(reveal.frame / REVEAL_FRAMES, 0, 1);
        reveal.spr.opacity = Math.round(255 * (1 - easeInOut(t)));
        if (t >= 1) {
            this.removeChild(reveal.spr);
            this._besReveal = null;
        }
    };

    // ================================================================
    // Scene_Battle hooks. Registered last: screen first, then inner
    // finishBattle (callbacks + map audio; return dither suppressed).
    // ================================================================
    function resultOf(scene) {
        var result = scene._endResult;
        if (!result) {
            if (!scene._hasActiveEnemies() ||
                ($gameTroop && $gameTroop.isAllDead && $gameTroop.isAllDead())) {
                result = 'victory';
            } else if (!scene._hasActiveAllies() ||
                ($gameParty && $gameParty.isAllDead && $gameParty.isAllDead())) {
                result = 'defeat';
            } else {
                result = 'victory';
            }
        }
        return result;
    }

    var _BES_finishBattle = Scene_Battle.prototype.finishBattle;
    Scene_Battle.prototype.finishBattle = function() {
        if (this._battleEndScreen || this._battleEndExiting) {
            if (this._battleEndExiting && _BES_finishBattle) _BES_finishBattle.call(this);
            return;
        }
        var result = resultOf(this);
        var canLose = !!(BattleManager.canLose && BattleManager.canLose());
        var state;
        if (result === 'victory') state = 'victory';
        else if (result === 'escape') state = 'defeat';
        else if (result === 'defeat' && canLose) state = 'defeat';
        else state = 'gameover';

        var data = { actors: [], items: [], gold: 0, exp: 0 };
        var members = formationMembers();
        var i, actor;
        if (state === 'victory') {
            var exp = $gameTroop.expTotal ? $gameTroop.expTotal() : 0;
            var gold = $gameTroop.goldTotal ? $gameTroop.goldTotal() : 0;
            var drops = $gameTroop.makeDropItems ? $gameTroop.makeDropItems() : [];
            data.exp = exp; data.gold = gold;
            for (i = 0; i < members.length; i++) {
                actor = members[i];
                var gained = (actor.isAlive && actor.isAlive()) ? exp : 0;
                data.actors.push(snapshotActor(actor, gained));
            }
            if (!this._rewardsGranted) {
                this._rewardsGranted = true;
                if (gold > 0) $gameParty.gainGold(gold);
                if (window.GroundLoot && GroundLoot.queueBattleDrops) {
                    GroundLoot.queueBattleDrops(drops);
                } else {
                    for (i = 0; i < drops.length; i++) $gameParty.gainItem(drops[i], 1);
                }
                for (i = 0; i < members.length; i++) {
                    actor = members[i];
                    if (actor.isAlive && actor.isAlive() && exp > 0) actor.gainExp(exp);
                }
            }
            for (i = 0; i < data.actors.length; i++) {
                actor = data.actors[i].actor;
                data.actors[i].postLevel = actor.level;
                data.actors[i].postExp = actor.currentExp();
                data.actors[i].postPoints = gridPointsOf(actor);
            }
            var merged = {};
            for (i = 0; i < drops.length; i++) {
                var item = drops[i];
                var kind = DataManager.isWeapon(item) ? 'w' : (DataManager.isArmor(item) ? 'a' : 'i');
                var key = kind + item.id;
                if (!merged[key]) { merged[key] = { item: item, count: 0 }; data.items.push(merged[key]); }
                merged[key].count++;
            }
        } else {
            for (i = 0; i < members.length; i++) {
                data.actors.push(snapshotActor(members[i], 0));
            }
        }

        if (state !== 'gameover') AudioManager.fadeOutBgm(1);
        this._battleEndScreen = new EndScreen(this, state, data);
        this._battleEndState = state;
        if (this._observeBattleState) {
            this._observeBattleState('end_screen', result);
        }
    };

    var _BES_update = Scene_Battle.prototype.update;
    Scene_Battle.prototype.update = function() {
        var probe = null, probeOx = null;
        if (this._battleEndScreen && this._bbLayers) {
            for (var i = 0; i < this._bbLayers.length; i++) {
                if (this._bbLayers[i].origin && this._bbLayers[i]._bbCfg &&
                    this._bbLayers[i]._bbCfg.drift) {
                    probe = this._bbLayers[i]; probeOx = probe.origin.x; break;
                }
            }
        }
        if (_BES_update) _BES_update.call(this);
        var screen = this._battleEndScreen;
        if (!screen) return;
        if (probe) screen._parallaxStalled = (probe.origin.x === probeOx);
        var action = screen.update();
        if (action === 'exit') {
            var state = this._battleEndState;
            if (state === 'gameover') {
                screen.destroy();
                this._battleEndScreen = null;
                var cb = BattleManager._eventCallback;
                BattleManager._eventCallback = null;
                if (typeof cb === 'function') cb(2);
                AudioManager.stopBgm();
                AudioManager.stopBgs();
                AudioManager.stopMe();
                SceneManager.goto(Scene_Title);
            } else {
                // Snapshot result screen; it fades out over Scene_Map.
                try { _pendingReveal = Bitmap.snap(this); }
                catch (e) { _pendingReveal = null; window.BattleEndScreen._snapError = String(e && e.message || e); }
                // N12: battler updates reset opacity each frame; hide the
                // field so the exit-frame render cannot flash party sprites
                // before the map reveal snapshot attaches.
                if (this._battleField) this._battleField.visible = false;
                screen.destroy();
                this._battleEndScreen = null;
                if ($dataSystem && $dataSystem.victoryMe) {
                    this._besSavedVictoryMe = $dataSystem.victoryMe;
                    $dataSystem.victoryMe = null;
                }
                window.BattleEndScreenSuppressReturn = true;
                this._battleEndExiting = true;
                if (_BES_finishBattle) _BES_finishBattle.call(this);
            }
        }
    };

    var _BES_terminate = Scene_Battle.prototype.terminate;
    Scene_Battle.prototype.terminate = function() {
        if (this._battleEndScreen) {
            this._battleEndScreen.destroy();
            this._battleEndScreen = null;
        }
        if (this._besSavedVictoryMe && $dataSystem) {
            $dataSystem.victoryMe = this._besSavedVictoryMe;
            this._besSavedVictoryMe = null;
        }
        if (_BES_terminate) _BES_terminate.call(this);
    };
})();
