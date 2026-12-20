//=============================================================================
// BattleEndScreen.js
//=============================================================================
/*:
 * @plugindesc v1.0 Battle end screen: dim, result card, EXP slot phase, loot phase, game over sequence.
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
 * Wraps Scene_Battle.finishBattle (register after BattleTransition).
 * Victory grants rewards once (rolled, cached, displayed); defeat/escape
 * grant nothing, matching BattleEngine semantics. Click/action finishes
 * the sequence instantly; second input exits. Game over click resets
 * to title after the black sequence.
 */
(function() {
    'use strict';

    var PLUGIN_NAME = 'BattleEndScreen';
    var params = PluginManager.parameters(PLUGIN_NAME);
    var VICTORY_ME = String(params['Victory ME'] || 'Victory2');
    var DEFEAT_ME = String(params['Defeat ME'] || 'Defeat2');
    var GAMEOVER_ME = String(params['Gameover ME'] || 'Gameover2');
    var LEVELUP_SE = String(params['Level Up SE'] || 'Up4');
    var ME_VOLUME = Math.max(0, Math.min(100, Number(params['ME Volume'] != null ? params['ME Volume'] : 90)));
    var SE_VOLUME = Math.max(0, Math.min(100, Number(params['Level Up SE Volume'] != null ? params['Level Up SE Volume'] : 90)));

    var IMG_DIR = 'img/battle/';
    // Phase budget (frames @60fps): 48+42+270+132+48 = 540 = 9.0s.
    var DIM_FRAMES = 48;
    var HEADER_FRAMES = 42;
    var EXP_FRAMES = 270;
    var LOOT_FRAMES = 132;
    var SETTLE_FRAMES = 48;
    var GAMEOVER_DIM_FRAMES = DIM_FRAMES * 2;
    var GAMEOVER_FADE_FRAMES = 60;

    var CARD_W = 550;
    var WIN_PAD_X = 26;      // PartyMenu subviews MAIN/PANEL_PAD_X
    var STATUS_PAD_Y = 20;
    var ROW_H = 74;
    var PORTRAIT_SIZE = 48;  // StatusSubView PORTRAIT_SIZE
    var ICON_SIZE = 32;      // ItemSubView ICON_SIZE
    var CELL_GAP = 1;        // ItemSubView CELL_GAP_X/Y
    var CORNER = 32;         // nine-slice corner, 96x96 skins
    var EXP_GAUGE_W = 270;
    var EXP_GAUGE_H = 12;
    var MINI_GAUGE_W = 168;
    var MINI_GAUGE_H = 9;

    var _cache = {};
    function loadBmp(name) {
        if (!_cache[name]) _cache[name] = ImageManager.loadBitmap(IMG_DIR, name, 0, true);
        return _cache[name];
    }
    function dogicaWidth(text, size) { return String(text).length * size; }
    function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
    function easeOutCubic(t) { t = clamp(t, 0, 1); return 1 - Math.pow(1 - t, 3); }
    function easeInOut(t) { t = clamp(t, 0, 1); return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
    function easeOutBack(t) {
        t = clamp(t, 0, 1);
        var c = 1.70158;
        return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
    }
    function textSprite(w, h, size, color, outlineW) {
        var bmp = new Bitmap(w, h);
        bmp.fontSize = size;
        bmp.textColor = color;
        bmp.outlineColor = 'rgba(0,0,0,0.85)';
        bmp.outlineWidth = outlineW != null ? outlineW : 2;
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
    function portraitName(actor) {
        var data = actor && actor.actor ? actor.actor() : null;
        var note = data && data.note ? String(data.note) : '';
        var m = note.match(/\$portrait\s*:\s*([^\s\r\n<>,]+)/i);
        if (m && m[1]) return m[1].replace(/\.png$/i, '');
        return 'actor' + (actor && actor.actorId ? actor.actorId() : 1);
    }

    // Nine-slice sprite matching PartyMenu subview implementation:
    // 96x96 sheet, 32px corners, edges/center scaled.
    function NineSlice() { this.initialize.apply(this, arguments); }
    NineSlice.prototype = Object.create(Sprite.prototype);
    NineSlice.prototype.constructor = NineSlice;
    NineSlice.prototype.initialize = function(sheetName) {
        Sprite.prototype.initialize.call(this);
        this._srcBmp = loadBmp(sheetName);
        this._winW = 256; this._winH = 96; this._parts = []; this._dirty = true;
        for (var i = 0; i < 9; i++) { var sp = new Sprite(); this._parts.push(sp); this.addChild(sp); }
    };
    NineSlice.prototype.setSize = function(w, h) {
        this._winW = Math.max(CORNER * 2, Math.round(w));
        this._winH = Math.max(CORNER * 2, Math.round(h));
        this._dirty = true;
    };
    NineSlice.prototype.update = function() {
        Sprite.prototype.update.call(this);
        var bmp = this._srcBmp;
        if (!bmp || !bmp.isReady() || bmp.width < 96) return;
        if (bmp !== this._lastBmp) { this._lastBmp = bmp; this._dirty = true; }
        if (!this._dirty) return;
        var c = CORNER, mid = 96 - c * 2;
        var innerW = Math.max(0, this._winW - c * 2);
        var innerH = Math.max(0, this._winH - c * 2);
        var sx = innerW / mid, sy = innerH / mid;
        var layout = [
            [0,0,0,0,1,1],[c,0,c,0,sx,1],[c*2,0,c+innerW,0,1,1],
            [0,c,0,c,1,sy],[c,c,c,c,sx,sy],[c*2,c,c+innerW,c,1,sy],
            [0,c*2,0,c+innerH,1,1],[c,c*2,c,c+innerH,sx,1],[c*2,c*2,c+innerW,c+innerH,1,1]
        ];
        for (var i = 0; i < 9; i++) {
            var p = this._parts[i], L = layout[i];
            p.bitmap = bmp;
            p.setFrame(L[0], L[1], c, c);
            p.x = L[2]; p.y = L[3]; p.scale.x = L[4]; p.scale.y = L[5];
            p.visible = L[4] > 0 && L[5] > 0;
        }
        this._dirty = false;
    };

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
            postExp: actor.currentExp()
        };
    }

    function EndScreen(scene, state, data) {
        this.scene = scene;
        this.state = state; // 'victory' | 'defeat' | 'gameover'
        this.data = data;
        this.frame = 0;
        this.finished = false;
        this.mePlayed = false;
        this.levelSePlayed = {};
        this.hoverKey = null;
        this.hoverFrames = 0;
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

    EndScreen.prototype.build = function() {
        var scene = this.scene;
        this.root = new Sprite();
        scene.addChild(this.root);

        // Fade battler sprites + UI, keep battleback under dim.
        this.fadeTargets = [];
        var i, child;
        if (scene._battleField) {
            var bf = scene._battleField.children;
            for (i = 0; i < bf.length; i++) {
                child = bf[i];
                if (child !== scene._back1Sprite && child !== scene._back2Sprite) {
                    this.fadeTargets.push({ spr: child, op: child.opacity });
                }
            }
        }
        for (i = 0; i < scene.children.length; i++) {
            child = scene.children[i];
            if (child !== scene._battleField && child !== this.root) {
                this.fadeTargets.push({ spr: child, op: child.opacity });
            }
        }

        var dimBmp = new Bitmap(Graphics.width, Graphics.height);
        dimBmp.fillRect(0, 0, Graphics.width, Graphics.height, '#000000');
        this.dim = new Sprite(dimBmp);
        this.dim.opacity = 0;
        this.root.addChild(this.dim);

        if (this.state === 'gameover') this.buildGameover();
        else this.buildCard();
    };

    EndScreen.prototype.buildGameover = function() {
        this.goImage = new Sprite(loadBmp('gameover'));
        this.goImage.anchor.x = 0.5; this.goImage.anchor.y = 0.5;
        this.goImage.x = Graphics.width / 2; this.goImage.y = Graphics.height / 2 + 50;
        this.goImage.opacity = 0;
        this.root.addChild(this.goImage);
        this.goTitle = textSprite(480, 64, 44, '#f7f9ff', 3);
        this.goTitle.anchor.x = 0.5; this.goTitle.anchor.y = 0.5;
        this.goTitle.x = Graphics.width / 2; this.goTitle.y = Graphics.height / 2 - 120;
        this.goTitle.opacity = 0;
        setText(this.goTitle, 'GAMEOVER', 'center');
        this.root.addChild(this.goTitle);
        this.prompt = textSprite(200, 24, 13, '#c8d2e4', 2);
        this.prompt.anchor.x = 0.5;
        this.prompt.x = Graphics.width / 2; this.prompt.y = Graphics.height - 64;
        this.prompt.opacity = 0;
        setText(this.prompt, 'CLICK', 'center');
        this.root.addChild(this.prompt);
    };

    EndScreen.prototype.buildCard = function() {
        var rows = this.data.actors.length;
        var statusH = STATUS_PAD_Y * 2 + rows * ROW_H - 14;
        var lootRows = 0, lootH = 0;
        if (this.hasLoot()) {
            var innerW = CARD_W - 48 - WIN_PAD_X * 2;
            this.lootCols = Math.max(1, Math.floor((innerW + CELL_GAP) / (ICON_SIZE + CELL_GAP)));
            lootRows = Math.max(1, Math.ceil(this.data.items.length / this.lootCols));
            lootRows = Math.min(lootRows, 3);
            lootH = 20 + lootRows * (ICON_SIZE + CELL_GAP) + 34;
        }
        var cardH = 62 + statusH + (this.hasLoot() ? 14 + lootH : 0) + 40;
        this.cardH = cardH;
        this.card = new Sprite();
        this.card.anchor.x = 0.5; this.card.anchor.y = 0.5;
        this.card.x = Graphics.width / 2; this.card.y = Graphics.height / 2;
        this.card.opacity = 0;
        this.root.addChild(this.card);
        var ox = -CARD_W / 2, oy = -cardH / 2;
        this.ox = ox; this.oy = oy;

        var cardBmp = new Bitmap(CARD_W + 12, cardH + 12);
        var ctx = cardBmp._context;
        ctx.save();
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        roundRect(ctx, 6, 8, CARD_W, cardH, 10); ctx.fill();
        ctx.fillStyle = '#faf8f2';
        ctx.strokeStyle = '#100e0e'; ctx.lineWidth = 3;
        roundRect(ctx, 0, 0, CARD_W, cardH, 10); ctx.fill(); ctx.stroke();
        ctx.restore();
        cardBmp._setDirty();
        var cardSpr = new Sprite(cardBmp);
        cardSpr.x = ox; cardSpr.y = oy;
        this.card.addChild(cardSpr);

        // Header: gold diamonds + title, top-middle.
        this.header = new Sprite();
        this.header.x = 0; this.header.y = oy + 34;
        this.card.addChild(this.header);
        var diaBmp = new Bitmap(360, 40);
        var dctx = diaBmp._context;
        dctx.save();
        dctx.fillStyle = '#f2b01e'; dctx.strokeStyle = '#100e0e'; dctx.lineWidth = 2;
        diamond(dctx, 42, 20, 12, 9); diamond(dctx, 318, 20, 12, 9);
        dctx.restore(); diaBmp._setDirty();
        var diaSpr = new Sprite(diaBmp);
        diaSpr.anchor.x = 0.5; diaSpr.anchor.y = 0.5;
        this.header.addChild(diaSpr);
        this.title = textSprite(320, 44, 30, '#100e0e', 0);
        this.title.anchor.x = 0.5; this.title.anchor.y = 0.5;
        setText(this.title, this.state === 'victory' ? 'VICTORY' : 'DEFEAT', 'center');
        this.header.addChild(this.title);

        // Status window + actor rows.
        var winX = ox + 24, winY = oy + 62, winW = CARD_W - 48;
        this.statusWin = new NineSlice('status_window');
        this.statusWin.x = winX; this.statusWin.y = winY;
        this.statusWin.setSize(winW, statusH);
        this.card.addChild(this.statusWin);
        this.rowSprites = [];
        for (var i = 0; i < rows; i++) this.buildRow(this.data.actors[i], winX, winY + STATUS_PAD_Y + i * ROW_H, winW);

        // Loot window.
        this.lootCells = [];
        if (this.hasLoot()) {
            var lootY = winY + statusH + 14;
            this.lootWin = new NineSlice('item_window');
            this.lootWin.x = winX; this.lootWin.y = lootY;
            this.lootWin.setSize(winW, lootH);
            this.card.addChild(this.lootWin);
            this.buildLoot(winX, lootY, winW, lootH);
        }

        this.prompt = textSprite(120, 22, 11, '#786e64', 0);
        this.prompt.x = ox + CARD_W - 140; this.prompt.y = oy + cardH - 28;
        this.prompt.opacity = 0;
        setText(this.prompt, 'CLICK', 'right');
        this.card.addChild(this.prompt);

        // Tooltip (ItemSubView style).
        this.tooltip = new Sprite(new Bitmap(220, 22));
        this.tooltip.visible = false;
        this.root.addChild(this.tooltip);
    };

    function roundRect(ctx, x, y, w, h, r) {
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
        ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
        ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
        ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
        ctx.closePath();
    }
    function diamond(ctx, cx, cy, w, h) {
        ctx.beginPath();
        ctx.moveTo(cx - w, cy); ctx.lineTo(cx, cy - h); ctx.lineTo(cx + w, cy); ctx.lineTo(cx, cy + h);
        ctx.closePath(); ctx.fill(); ctx.stroke();
    }

    EndScreen.prototype.buildRow = function(a, winX, ry, winW) {
        var row = { data: a };
        var px = winX + WIN_PAD_X;
        var frame = new Sprite(loadBmp('empty_icon_frame'));
        frame.x = px; frame.y = ry;
        frame.opacity = a.dead ? 140 : 255;
        this.card.addChild(frame);
        var portrait = new Sprite(loadBmp(portraitName(a.actor)));
        portrait.x = px; portrait.y = ry;
        portrait.opacity = a.dead ? 105 : 255;
        if (a.dead) portrait.setColorTone([0, 0, 0, 255]);
        this.card.addChild(portrait);
        row.portrait = portrait;

        var name = textSprite(180, 22, 15, a.dead ? '#9aa3b2' : '#f7f9ff', 2);
        name.x = px + PORTRAIT_SIZE + 12; name.y = ry - 2;
        setText(name, a.name.toUpperCase());
        this.card.addChild(name);

        row.lv = textSprite(150, 20, 13, '#ffd83b', 2);
        row.lv.x = px + PORTRAIT_SIZE + 12; row.lv.y = ry + 20;
        this.card.addChild(row.lv);

        // HP/MP mini gauges: StatusSubView bar bitmaps, no labels/numbers.
        row.hpFill = this.miniGauge('health_bar_empty', 'health_bar_full', a.hpRate,
            winX + winW - WIN_PAD_X - MINI_GAUGE_W, ry + 2);
        row.mpFill = this.miniGauge('mana_bar_empty', 'mana_bar_full', a.mpRate,
            winX + winW - WIN_PAD_X - MINI_GAUGE_W, ry + 2 + MINI_GAUGE_H + 2);

        // EXP gauge + slot digits (plain, no background).
        row.expBmp = new Bitmap(EXP_GAUGE_W, EXP_GAUGE_H);
        row.expSpr = new Sprite(row.expBmp);
        row.expSpr.x = px + PORTRAIT_SIZE + 12; row.expSpr.y = ry + 40;
        this.card.addChild(row.expSpr);
        row.digits = textSprite(90, 26, 16, a.dead ? '#9aa3b2' : '#100e0e', 0);
        row.digits.x = row.expSpr.x + EXP_GAUGE_W + 14; row.digits.y = ry + 33;
        this.card.addChild(row.digits);
        var expLabel = textSprite(60, 14, 9, a.dead ? '#9aa3b2' : '#3a3f4a', 0);
        expLabel.x = row.digits.x; expLabel.y = ry + 58;
        setText(expLabel, 'EXP');
        this.card.addChild(expLabel);

        // Slot spin setup: alternate increase/decrease/increase.
        row.slotStart = [0, 0, 0]; row.slotSteps = [0, 0, 0]; row.slotDir = [1, -1, 1];
        var target = a.gained;
        var tDigits = [Math.floor(target / 100) % 10, Math.floor(target / 10) % 10, target % 10];
        for (var i = 0; i < 3; i++) {
            row.slotStart[i] = Math.floor(Math.random() * 10);
            var base = 26 + i * 14;
            var rem = ((tDigits[i] - row.slotStart[i] - row.slotDir[i] * base) % 10 + 10) % 10;
            row.slotSteps[i] = base + (row.slotDir[i] > 0 ? rem : (10 - rem) % 10);
            // Verify landing; adjust by full turns if needed.
            var landed = ((row.slotStart[i] + row.slotDir[i] * row.slotSteps[i]) % 10 + 10) % 10;
            if (landed !== tDigits[i]) row.slotSteps[i] += ((tDigits[i] - landed) * row.slotDir[i] % 10 + 10) % 10;
        }
        row.targetDigits = tDigits;
        this.rowSprites.push(row);
        this.drawExpGauge(row, expRatio(a.actor, a.preLevel, a.preExp), 0);
        setText(row.lv, 'Lv. ' + a.preLevel);
        setText(row.digits, row.slotStart.join(' '));
    };

    EndScreen.prototype.miniGauge = function(emptyName, fullName, rate, x, y) {
        var bg = new Sprite(loadBmp(emptyName));
        bg.x = x; bg.y = y;
        this.card.addChild(bg);
        var fill = new Sprite(loadBmp(fullName));
        fill.x = x; fill.y = y;
        this.card.addChild(fill);
        var self = this;
        var sync = function() {
            var eb = bg.bitmap, fb = fill.bitmap;
            if (eb && eb.isReady() && eb.width > 0) {
                bg.setFrame(0, 0, eb.width, eb.height);
                bg.scale.x = MINI_GAUGE_W / eb.width;
                bg.scale.y = MINI_GAUGE_H / eb.height;
            }
            if (fb && fb.isReady() && fb.width > 0) {
                var fw = Math.floor(fb.width * clamp(rate, 0, 1));
                fill.setFrame(0, 0, fw, fb.height);
                fill.scale.x = MINI_GAUGE_W / fb.width;
                fill.scale.y = MINI_GAUGE_H / fb.height;
                fill.visible = fw > 0;
            }
        };
        sync();
        if (!this._gaugeSyncs) this._gaugeSyncs = [];
        this._gaugeSyncs.push(sync);
        return fill;
    };

    EndScreen.prototype.drawExpGauge = function(row, ratio, hueShift) {
        var bmp = row.expBmp, ctx = bmp._context;
        var w = EXP_GAUGE_W, h = EXP_GAUGE_H;
        ctx.save();
        ctx.clearRect(0, 0, w, h);
        for (var x = 0; x < w; x++) {
            var hue = ((x / w) * 300 + hueShift) % 360;
            ctx.fillStyle = 'hsl(' + hue + ',85%,55%)';
            ctx.fillRect(x, 0, 1, h);
        }
        ctx.fillStyle = '#282424';
        ctx.fillRect(2, 2, w - 4, h - 4);
        var fw = Math.floor((w - 4) * clamp(ratio, 0, 1));
        if (fw > 0) {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(2, 2, fw, 4);
            ctx.fillStyle = '#e1e4eb';
            ctx.fillRect(2, 6, fw, h - 8);
        }
        ctx.restore();
        bmp._setDirty();
    };

    EndScreen.prototype.buildLoot = function(winX, lootY, winW, lootH) {
        var iconSet = ImageManager.loadSystem('IconSet');
        var innerW = winW - WIN_PAD_X * 2;
        var gridW = this.lootCols * (ICON_SIZE + CELL_GAP) - CELL_GAP;
        var startX = winX + WIN_PAD_X + Math.max(0, Math.floor((innerW - gridW) / 2));
        var maxCells = this.lootCols * 3;
        var shown = Math.min(this.data.items.length, maxCells);
        for (var i = 0; i < shown; i++) {
            var entry = this.data.items[i];
            var col = i % this.lootCols, r = Math.floor(i / this.lootCols);
            var cell = new Sprite();
            cell.x = startX + col * (ICON_SIZE + CELL_GAP);
            cell.y = lootY + 20 + r * (ICON_SIZE + CELL_GAP);
            cell.opacity = 0;
            var icon = new Sprite(iconSet);
            var idx = entry.item.iconIndex || 0;
            icon.setFrame((idx % 16) * 32, Math.floor(idx / 16) * 32, 32, 32);
            icon.scale.x = ICON_SIZE / 32; icon.scale.y = ICON_SIZE / 32;
            cell.addChild(icon);
            var cnt = textSprite(ICON_SIZE, 13, 11, '#ffd83b', 2);
            cnt.x = 2; cnt.y = 0;
            setText(cnt, 'x' + entry.count);
            cell.addChild(cnt);
            cell._entry = entry;
            cell._index = i;
            this.card.addChild(cell);
            this.lootCells.push(cell);
        }
        if (this.data.items.length > maxCells) {
            var more = textSprite(120, 16, 11, '#f7f9ff', 2);
            more.x = startX; more.y = lootY + lootH - 58;
            setText(more, '+' + (this.data.items.length - maxCells) + ' more');
            this.card.addChild(more);
        }
        // Gold row bottom-left: coin + '+amount' (Scene_PartyMenu style).
        this.goldRow = new Sprite();
        this.goldRow.x = winX + WIN_PAD_X;
        this.goldRow.y = lootY + lootH - 34;
        this.goldRow.opacity = 0;
        var coin = new Sprite(loadBmp('coin'));
        coin.scale.x = 20 / 13; coin.scale.y = 20 / 13;
        this.goldRow.addChild(coin);
        var goldText = textSprite(160, 26, 18, '#ffd83b', 3);
        goldText.x = 26; goldText.y = -3;
        setText(goldText, '+ ' + this.data.gold);
        this.goldRow.addChild(goldText);
        this.card.addChild(this.goldRow);
    };

    EndScreen.prototype.playMe = function(name) {
        if (!name) return;
        try {
            AudioManager.playMe({ name: name, volume: ME_VOLUME, pitch: 100, pan: 0 });
        } catch (e) { /* missing ME fails silently */ }
    };
    EndScreen.prototype.playSe = function(name) {
        if (!name) return;
        try {
            AudioManager.playSe({ name: name, volume: SE_VOLUME, pitch: 100, pan: 0 });
        } catch (e) { /* missing SE fails silently */ }
    };

    EndScreen.prototype.skipToEnd = function() {
        this.frame = this.totalFrames();
        this.render(true);
        this.finished = true;
    };

    EndScreen.prototype.update = function() {
        if (this._gaugeSyncs) {
            for (var i = 0; i < this._gaugeSyncs.length; i++) this._gaugeSyncs[i]();
        }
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
            this.render(true);
        }
        this.updateTooltip();
        // Drive child sprites (nine-slice sync) even if another plugin
        // early-returns Scene_Battle.update (e.g. message busy).
        if (this.root) this.root.update();
        return null;
    };

    EndScreen.prototype.applyFade = function(dimT) {
        var scene = this.scene;
        var lists = [scene.children];
        if (scene._battleField) lists.push(scene._battleField.children);
        for (var li = 0; li < lists.length; li++) {
            var list = lists[li];
            for (var i = 0; i < list.length; i++) {
                var child = list[i];
                if (child === this.root || child === scene._battleField ||
                    child === scene._back1Sprite || child === scene._back2Sprite) continue;
                this.fadeNode(child, dimT, 0);
            }
        }
    };

    EndScreen.prototype.fadeNode = function(node, dimT, depth) {
        if (!node || depth > 6) return;
        if (node.opacity != null) {
            if (node._besFadeOp == null) node._besFadeOp = node.opacity;
            node.opacity = Math.round(node._besFadeOp * (1 - dimT));
        }
        if (node.contentsOpacity != null) {
            if (node._besFadeContentsOp == null) {
                node._besFadeContentsOp = node.contentsOpacity;
            }
            node.contentsOpacity = Math.round(node._besFadeContentsOp * (1 - dimT));
        }
        var kids = node.children;
        if (kids) {
            for (var i = 0; i < kids.length; i++) this.fadeNode(kids[i], dimT, depth + 1);
        }
    };

    EndScreen.prototype.render = function(final) {
        var f = this.frame;
        if (this.state === 'gameover') { this.renderGameover(f, final); return; }

        // Dim + fade sprites/UI (recapture each frame: HUD containers
        // may be added or re-opacitied by other plugins).
        var dimT = easeOutCubic(f / DIM_FRAMES);
        this.dim.opacity = Math.round(150 * dimT);
        this.applyFade(dimT);
        // Card pop + header.
        var cardT = clamp((f - DIM_FRAMES) / HEADER_FRAMES, 0, 1);
        this.card.opacity = Math.round(255 * easeOutCubic(cardT));
        var pop = 0.92 + 0.08 * easeOutBack(cardT);
        this.card.scale.x = pop; this.card.scale.y = pop;
        var headT = clamp((f - DIM_FRAMES) / 24, 0, 1);
        var hs = 1.6 - 0.6 * easeOutCubic(headT);
        this.header.scale.x = hs; this.header.scale.y = hs;
        this.header.opacity = Math.round(255 * easeOutCubic(headT));
        if (!this.mePlayed && f >= DIM_FRAMES) {
            this.mePlayed = true;
            this.playMe(this.state === 'victory' ? VICTORY_ME : DEFEAT_ME);
        }

        // EXP phase (redraw rows only while phase runs or final frame).
        var expT = clamp((f - this.expStart()) / EXP_FRAMES, 0, 1);
        if ((f >= this.expStart() && expT < 1) || (expT >= 1 && !this._expFinalDrawn)) {
            if (expT >= 1) this._expFinalDrawn = true;
            for (var i = 0; i < this.rowSprites.length; i++) {
                this.renderRow(this.rowSprites[i], expT, f);
            }
        }

        // Loot cascade.
        if (this.hasLoot()) {
            var lootF = f - this.lootStart();
            for (var j = 0; j < this.lootCells.length; j++) {
                var ct = clamp((lootF - j * 6) / 18, 0, 1);
                this.lootCells[j].opacity = Math.round(255 * easeOutCubic(ct));
                this.lootCells[j].y += 0; // position fixed; opacity cascade
            }
            var goldT = clamp((lootF - this.lootCells.length * 6 - 12) / 18, 0, 1);
            if (this.goldRow) this.goldRow.opacity = Math.round(255 * easeOutCubic(goldT));
        }

        // Prompt pulse after settle begins.
        var settleStart = this.totalFrames() - SETTLE_FRAMES;
        if (f >= settleStart) {
            var pulse = 0.65 + 0.35 * Math.sin((f - settleStart) / 9);
            this.prompt.opacity = Math.round(255 * clamp(pulse, 0, 1));
        }
    };

    EndScreen.prototype.renderRow = function(row, expT, frame) {
        var a = row.data;
        var e = easeInOut(expT);
        // Bar: pre progress -> post progress in level units, wraps per level.
        var preProg = a.preLevel + expRatio(a.actor, a.preLevel, a.preExp);
        var postProg = a.postLevel + expRatio(a.actor, a.postLevel, a.postExp);
        var prog = preProg + (postProg - preProg) * e;
        var ratio = prog - Math.floor(prog);
        if (expT >= 1) ratio = expRatio(a.actor, a.postLevel, a.postExp);
        var hue = expT < 1 ? (frame * 1.2) % 360 : 0;
        this.drawExpGauge(row, ratio, hue);

        // Slot digits settle staggered, all exact at expT=1.
        var settleAt = [0.72, 0.86, 1.0];
        var chars = [];
        for (var i = 0; i < 3; i++) {
            var dt = clamp(expT / settleAt[i], 0, 1);
            var steps = Math.floor(row.slotSteps[i] * (1 - Math.pow(1 - dt, 2)));
            var digit = ((row.slotStart[i] + row.slotDir[i] * steps) % 10 + 10) % 10;
            if (dt >= 1) digit = row.targetDigits[i];
            chars.push(digit);
        }
        var digitText = chars.join(' ');
        if (row._digitText !== digitText) {
            row._digitText = digitText;
            setText(row.digits, digitText);
        }

        // Level transform: gold tint bell around crossing, once to final.
        var leveled = a.postLevel > a.preLevel;
        var shownLevel = a.preLevel;
        var gold = 0;
        if (leveled) {
            var crossT = postProg > preProg ?
                clamp((a.preLevel + 1 - preProg) / (postProg - preProg), 0.15, 0.9) : 0.6;
            // Convert eased progress crossing back to expT approx via e.
            var crossE = crossT;
            if (e >= crossE) shownLevel = a.postLevel;
            var dist = Math.abs(e - crossE);
            gold = clamp(1 - dist / 0.28, 0, 1);
            if (expT >= 1) gold = 0;
            var key = a.actor.actorId ? a.actor.actorId() : a.name;
            if (e >= crossE && !this.levelSePlayed[key]) {
                this.levelSePlayed[key] = true;
                this.playSe(LEVELUP_SE);
            }
        }
        var lvColor = gold > 0.03 ? mixColor('#ffd83b', '#fff3b0', gold) : '#ffd83b';
        row.lv._bmp.textColor = lvColor;
        var lvText = 'Lv. ' + shownLevel + (leveled && shownLevel === a.postLevel && expT < 1 ? ' LEVEL UP' : '');
        if (row._lvText !== lvText || row._lvColor !== lvColor) {
            row._lvText = lvText; row._lvColor = lvColor;
            setText(row.lv, lvText);
        }
    };
    function mixColor(c1, c2, t) {
        function p(c) { return [parseInt(c.substr(1,2),16), parseInt(c.substr(3,2),16), parseInt(c.substr(5,2),16)]; }
        var a = p(c1), b = p(c2), out = '#';
        for (var i = 0; i < 3; i++) {
            var v = Math.round(a[i] + (b[i] - a[i]) * t).toString(16);
            out += v.length < 2 ? '0' + v : v;
        }
        return out;
    }

    EndScreen.prototype.renderGameover = function(f, final) {
        if (!this.mePlayed) {
            this.mePlayed = true;
            AudioManager.fadeOutBgm(1);
            this.playMe(GAMEOVER_ME);
        }
        var dimT = easeInOut(f / GAMEOVER_DIM_FRAMES);
        this.dim.opacity = Math.round(255 * dimT);
        this.applyFade(dimT);
        var fadeT = clamp((f - GAMEOVER_DIM_FRAMES * 0.7) / GAMEOVER_FADE_FRAMES, 0, 1);
        var bmp = this.goImage.bitmap;
        var hasImage = bmp && bmp.isReady() && bmp.width > 0 && !(bmp.isError && bmp.isError());
        if (hasImage) {
            // Integer scale only (384x128 asset -> 768x256 at 2x).
            var scale = Math.max(1, Math.floor(Math.min(
                (Graphics.width - 80) / bmp.width,
                (Graphics.height - 160) / bmp.height)));
            this.goImage.scale.x = scale; this.goImage.scale.y = scale;
        }
        this.goImage.opacity = hasImage ? Math.round(255 * easeOutCubic(fadeT)) : 0;
        this.goTitle.opacity = Math.round(255 * easeOutCubic(fadeT));
        if (f >= this.totalFrames() - 30) {
            var pulse = 0.65 + 0.35 * Math.sin(f / 9);
            this.prompt.opacity = Math.round(255 * clamp(pulse, 0, 1));
        }
    };

    EndScreen.prototype.updateTooltip = function() {
        if (!this.tooltip || !this.hasLoot() || this.frame < this.lootStart()) {
            if (this.tooltip) this.tooltip.visible = false;
            return;
        }
        var px = TouchInput.x, py = TouchInput.y;
        var hovered = null;
        for (var i = 0; i < this.lootCells.length; i++) {
            var cell = this.lootCells[i];
            if (cell.opacity < 200) continue;
            var gx = this.card.x + cell.x * this.card.scale.x;
            var gy = this.card.y + cell.y * this.card.scale.y;
            if (px >= gx - 2 && px <= gx + ICON_SIZE + 2 && py >= gy - 2 && py <= gy + ICON_SIZE + 2) {
                hovered = cell; break;
            }
        }
        if (!hovered) {
            this.hoverKey = null; this.hoverFrames = 0;
            this.tooltip.visible = false;
            return;
        }
        if (this.hoverKey !== hovered._index) {
            this.hoverKey = hovered._index; this.hoverFrames = 0;
            this.tooltip.visible = false;
            return;
        }
        this.hoverFrames++;
        if (this.hoverFrames < 60) return;
        var text = hovered._entry.item.name + ' · x' + hovered._entry.count;
        var boxW = Math.max(40, dogicaWidth(text, 14) + 16);
        var boxH = 22;
        if (this.tooltip.bitmap.width !== boxW || this.tooltip.bitmap.height !== boxH) {
            this.tooltip.bitmap = new Bitmap(boxW, boxH);
        }
        var bmp = this.tooltip.bitmap;
        bmp.clear();
        bmp.fillRect(0, 0, boxW, boxH, 'rgba(10,15,24,0.95)');
        bmp.fillRect(0, 0, boxW, 1, '#ffd83b');
        bmp.fillRect(0, boxH - 1, boxW, 1, '#ffd83b');
        bmp.fillRect(0, 0, 1, boxH, '#ffd83b');
        bmp.fillRect(boxW - 1, 0, 1, boxH, '#ffd83b');
        bmp.fontSize = 14; bmp.textColor = '#ffffff';
        bmp.outlineColor = 'rgba(0,0,0,0.9)'; bmp.outlineWidth = 2;
        bmp.drawText(text, 8, 2, boxW - 16, boxH - 4, 'center');
        bmp._setDirty();
        this.tooltip.x = clamp(px + 10, 8, Graphics.width - boxW - 8);
        this.tooltip.y = clamp(py - boxH - 6, 8, Graphics.height - boxH - 8);
        this.tooltip.visible = true;
    };

    EndScreen.prototype.destroy = function() {
        if (this.root && this.root.parent) this.root.parent.removeChild(this.root);
        this.root = null;
    };
    window.BattleEndScreen = {
        isActive: function(scene) { return !!(scene && scene._battleEndScreen); }
    };

    // ================================================================
    // Scene_Battle hooks. Registered after BattleTransition so this
    // finishBattle wrapper is outermost: screen first, then inner
    // finishBattle (pixel-dither return + callbacks + map audio).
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
            if (this._battleEndExiting) _BES_finishBattle.call(this);
            return;
        }
        var result = resultOf(this);
        var canLose = !!(BattleManager.canLose && BattleManager.canLose());
        var state;
        if (result === 'victory') state = 'victory';
        else if (result === 'escape') state = 'defeat';       // party flee
        else if (result === 'defeat' && canLose) state = 'defeat'; // scripted / wipe w/o gameover
        else state = 'gameover';

        var data = { actors: [], items: [], gold: 0, exp: 0 };
        var members = $gameParty.battleMembers();
        var i, actor;
        if (state === 'victory') {
            // Roll once, cache, grant once. Inner finishBattle checks
            // _rewardsGranted, so no double grant on exit.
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
                for (i = 0; i < drops.length; i++) $gameParty.gainItem(drops[i], 1);
                for (i = 0; i < members.length; i++) {
                    actor = members[i];
                    if (actor.isAlive && actor.isAlive() && exp > 0) actor.gainExp(exp);
                }
            }
            for (i = 0; i < data.actors.length; i++) {
                actor = data.actors[i].actor;
                data.actors[i].postLevel = actor.level;
                data.actors[i].postExp = actor.currentExp();
            }
            // Merge duplicates xN.
            var merged = {};
            for (i = 0; i < drops.length; i++) {
                var item = drops[i];
                var kind = DataManager.isWeapon(item) ? 'w' : (DataManager.isArmor(item) ? 'a' : 'i');
                var key = kind + item.id;
                if (!merged[key]) { merged[key] = { item: item, count: 0 }; data.items.push(merged[key]); }
                merged[key].count++;
            }
        } else {
            // Defeat/escape/gameover grant nothing (BattleEngine semantics).
            for (i = 0; i < members.length; i++) {
                data.actors.push(snapshotActor(members[i], 0));
            }
        }

        if (state !== 'gameover') AudioManager.fadeOutBgm(1);
        this._battleEndScreen = new EndScreen(this, state, data);
        this._battleEndState = state;
    };

    var _BES_update = Scene_Battle.prototype.update;
    Scene_Battle.prototype.update = function() {
        _BES_update.call(this);
        var screen = this._battleEndScreen;
        if (!screen) return;
        var action = screen.update();
        if (action === 'exit') {
            var state = this._battleEndState;
            screen.destroy();
            this._battleEndScreen = null;
            if (state === 'gameover') {
                var cb = BattleManager._eventCallback;
                BattleManager._eventCallback = null;
                if (typeof cb === 'function') cb(2);
                AudioManager.stopBgm();
                AudioManager.stopBgs();
                AudioManager.stopMe();
                SceneManager.goto(Scene_Title);
            } else {
                // Suppress inner Victory ME; result ME already played.
                if ($dataSystem && $dataSystem.victoryMe) {
                    this._besSavedVictoryMe = $dataSystem.victoryMe;
                    $dataSystem.victoryMe = null;
                }
                this._battleEndExiting = true;
                _BES_finishBattle.call(this);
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
        _BES_terminate.call(this);
    };
})();
