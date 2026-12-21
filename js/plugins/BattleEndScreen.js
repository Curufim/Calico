//=============================================================================
// BattleEndScreen.js
//=============================================================================
/*:
 * @plugindesc v2.1 Battle end screen: dynamic result frame, EXP slot phase, interactive loot, game over sequence.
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
 * Wraps Scene_Battle.finishBattle (register last). Victory grants
 * rewards once (rolled, cached, displayed); defeat/escape grant
 * nothing, matching BattleEngine semantics. Click/action finishes
 * the sequence instantly; second input exits by fading a snapshot
 * of the result screen out over Scene_Map (BattleTransition return
 * dither suppressed). Game over click resets to title.
 * Result title sits inside img/battle/result_frame.png (77x48:
 * 19px left segment, 39px stretchable middle, 19px right segment);
 * procedural fallback frame renders if the asset is absent.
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
    var HP_GAUGE_H = 11;
    var MP_GAUGE_H = 10;

    var _cache = {};
    function loadBmp(name) {
        if (!_cache[name]) _cache[name] = ImageManager.loadBitmap(IMG_DIR, name, 0, true);
        return _cache[name];
    }
    function dogicaWidth(text, size) { return String(text).length * size; }
    function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
    function easeOutCubic(t) { t = clamp(t, 0, 1); return 1 - Math.pow(1 - t, 3); }
    function easeInCubic(t) { t = clamp(t, 0, 1); return t * t * t; }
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

    // Nine-slice sprite: 96x96 sheet, 32px corners (PartyMenu subviews).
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

    // BattleUI gauge language: skewed polygon, #100e0e track, banded
    // fill (34% light / 28% dark), #493d34 outline + black inner stroke.
    function hudPolygon(ctx, x, y, w, h, skew) {
        ctx.beginPath();
        ctx.moveTo(x + skew, y);
        ctx.lineTo(x + w - 1, y);
        ctx.lineTo(x + w - 1 - skew, y + h - 1);
        ctx.lineTo(x, y + h - 1);
        ctx.closePath();
    }
    var GAUGE_PALETTES = {
        hp: ['#ff6b72', '#f23a42', '#621618'],
        mp: ['#8cecff', '#37cbe7', '#18515c']
    };
    function drawMiniGauge(bmp, kind, ratio, shineX) {
        var w = bmp.width, h = bmp.height, ctx = bmp._context;
        var colors = GAUGE_PALETTES[kind];
        ctx.save();
        ctx.clearRect(0, 0, w, h);
        hudPolygon(ctx, 0, 0, w, h, 4);
        ctx.fillStyle = '#100e0e';
        ctx.fill();
        ctx.clip();
        ctx.fillStyle = 'rgba(73,61,52,0.55)';
        ctx.fillRect(0, h - 2, w, 2);
        var fw = Math.floor((w - 5) * clamp(ratio, 0, 1));
        if (fw > 0) {
            ctx.fillStyle = colors[1];
            ctx.fillRect(0, 0, fw + 4, h);
            ctx.fillStyle = colors[0];
            ctx.fillRect(0, 0, fw + 4, Math.max(2, Math.floor(h * 0.34)));
            ctx.fillStyle = colors[2];
            ctx.fillRect(0, h - Math.max(2, Math.floor(h * 0.28)), fw + 4, h);
            if (shineX != null && shineX >= 0 && shineX <= fw + 4) {
                var grad = ctx.createLinearGradient(shineX - 14, 0, shineX + 14, 0);
                grad.addColorStop(0, 'rgba(255,255,255,0)');
                grad.addColorStop(0.5, 'rgba(255,255,255,0.55)');
                grad.addColorStop(1, 'rgba(255,255,255,0)');
                ctx.fillStyle = grad;
                ctx.fillRect(shineX - 14, 0, 28, h);
            }
        }
        ctx.restore();
        ctx.save();
        hudPolygon(ctx, 0.5, 0.5, w - 1, h - 1, 4);
        ctx.strokeStyle = '#493d34'; ctx.lineWidth = 2; ctx.stroke();
        hudPolygon(ctx, 1.5, 1.5, w - 3, h - 3, 3);
        ctx.strokeStyle = 'rgba(0,0,0,0.9)'; ctx.lineWidth = 1; ctx.stroke();
        ctx.restore();
        bmp._setDirty();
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
        this.hoverFrames = 0;
        this.idleFrame = 0;
        this.mouseX = -999; this.mouseY = -999;
        // MV TouchInput only updates coords while the mouse is pressed,
        // so hover needs its own mousemove listener (BattleUI/SubView
        // convention). Removed in destroy().
        var self = this;
        this._onHoverMove = function(event) {
            self.mouseX = Graphics.pageToCanvasX(event.pageX);
            self.mouseY = Graphics.pageToCanvasY(event.pageY);
        };
        document.addEventListener('mousemove', this._onHoverMove);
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
        var dimBmp = new Bitmap(Graphics.width, Graphics.height);
        dimBmp.fillRect(0, 0, Graphics.width, Graphics.height, '#000000');
        this.dim = new Sprite(dimBmp);
        this.dim.opacity = 0;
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
        this.goTitle = textSprite(480, 64, 44, '#f7f9ff', 3);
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
        ctx.fillStyle = '#faf8f2';
        ctx.strokeStyle = '#100e0e'; ctx.lineWidth = 3;
        ctx.fillRect(2, 2, 73, 44); ctx.strokeRect(2, 2, 73, 44);
        ctx.fillStyle = '#f2b01e';
        var dia = function(cx) {
            ctx.beginPath();
            ctx.moveTo(cx - 7, 24); ctx.lineTo(cx, 15); ctx.lineTo(cx + 7, 24); ctx.lineTo(cx, 33);
            ctx.closePath(); ctx.fill(); ctx.stroke();
        };
        dia(10); dia(67);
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

        this.buildSparkles(totalH);

        // Header: result_frame three-slice, segments slide together.
        this.header = new Sprite();
        this.header.y = 24;
        this.stage.addChild(this.header);
        var titleText = this.state === 'victory' ? 'VICTORY' : 'DEFEAT';
        var titleSize = 24;
        var textW = dogicaWidth(titleText, titleSize);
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
        this.title = textSprite(textW + 8, 34, titleSize, '#ffffff', 3);
        this.title.anchor.x = 0.5; this.title.anchor.y = 0.5;
        setText(this.title, titleText, 'center');
        this.header.addChild(this.title);
        this.syncFrameBitmap();

        // Status window floating over dimmed battlefield (no white card).
        var statusCY = 48 + 20 + statusH / 2;
        this.statusCont = new Sprite();
        this.statusCont.y = statusCY;
        this.stage.addChild(this.statusCont);
        this.statusWin = new NineSlice('status_window');
        this.statusWin.x = -WIN_W / 2; this.statusWin.y = -statusH / 2;
        this.statusWin.setSize(WIN_W, statusH);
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
            this.lootWin = new NineSlice('item_window');
            this.lootWin.x = -WIN_W / 2; this.lootWin.y = -lootH / 2;
            this.lootWin.setSize(WIN_W, lootH);
            this.lootCont.addChild(this.lootWin);
            this.buildLoot(entries, lootH);
        }
        this.tooltip = new Sprite(new Bitmap(220, 22));
        this.tooltip.visible = false;
        this.root.addChild(this.tooltip);
    };

    EndScreen.prototype.syncFrameBitmap = function() {
        var bmp = this.frameBmp;
        var ready = bmp && bmp.isReady() && bmp.width >= 77 && bmp.height >= 48 &&
            !(bmp.isError && bmp.isError());
        var src = ready ? bmp : this.frameFallback;
        if (this._frameSrc === src) return;
        this._frameSrc = src;
        this.frameLeft.bitmap = src; this.frameLeft.setFrame(0, 0, 19, 48);
        this.frameMid.bitmap = src; this.frameMid.setFrame(19, 0, 39, 48);
        this.frameMid.scale.x = this.frameMidW / 39;
        this.frameRight.bitmap = src; this.frameRight.setFrame(58, 0, 19, 48);
    };

    EndScreen.prototype.buildSparkles = function(totalH) {
        this.sparkles = [];
        var bmp = new Bitmap(10, 10), ctx = bmp._context;
        ctx.save();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(5, 0); ctx.lineTo(10, 5); ctx.lineTo(5, 10); ctx.lineTo(0, 5);
        ctx.closePath(); ctx.fill();
        ctx.restore(); bmp._setDirty();
        for (var i = 0; i < 26; i++) {
            var sp = new Sprite(bmp);
            sp.anchor.x = 0.5; sp.anchor.y = 0.5;
            sp._sx = (Math.random() - 0.5) * (WIN_W + 220);
            sp._sy = Math.random() * (totalH + 60) - 30;
            sp._speed = 0.15 + Math.random() * 0.35;
            sp._phase = Math.random() * Math.PI * 2;
            sp._size = 0.5 + Math.random() * 0.9;
            sp.tint = Math.random() < 0.5 ? 0xffd83b : 0xffffff;
            sp.opacity = 0;
            this.stage.addChild(sp);
            this.sparkles.push(sp);
        }
        this._sparkleSpan = totalH + 60;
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
        row.nameSpr = textSprite(dogicaWidth(nameText, 15) + 4, 20, 15,
            a.dead ? '#9aa3b2' : '#f7f9ff', 2);
        row.nameSpr.x = px; row.nameSpr.y = -4;
        setText(row.nameSpr, nameText);
        cont.addChild(row.nameSpr);
        row.lv = textSprite(280, 20, 13, '#ffd83b', 2);
        row.lv.x = px + dogicaWidth(nameText, 15) + 10; row.lv.y = -2;
        cont.addChild(row.lv);
        // Icon; gauges touch its right edge like BattleUI plates.
        var frame = new Sprite(loadBmp('empty_icon_frame'));
        frame.x = px; frame.y = 18;
        frame.opacity = a.dead ? 140 : 255;
        cont.addChild(frame);
        var portrait = new Sprite(loadBmp(portraitName(a.actor)));
        portrait.x = px; portrait.y = 18;
        portrait.opacity = a.dead ? 105 : 255;
        if (a.dead) portrait.setColorTone([0, 0, 0, 255]);
        cont.addChild(portrait);
        row.portrait = portrait;
        var gx = px + PORTRAIT_SIZE + 2;
        row.hpBmp = new Bitmap(GAUGE_W, HP_GAUGE_H);
        row.hpSpr = new Sprite(row.hpBmp);
        row.hpSpr.x = gx; row.hpSpr.y = 20;
        cont.addChild(row.hpSpr);
        row.mpBmp = new Bitmap(GAUGE_W, MP_GAUGE_H);
        row.mpSpr = new Sprite(row.mpBmp);
        row.mpSpr.x = gx; row.mpSpr.y = 20 + HP_GAUGE_H + 2;
        cont.addChild(row.mpSpr);
        row.expBmp = new Bitmap(EXP_GAUGE_W, EXP_GAUGE_H);
        row.expSpr = new Sprite(row.expBmp);
        row.expSpr.x = gx; row.expSpr.y = 20 + HP_GAUGE_H + 2 + MP_GAUGE_H + 3;
        cont.addChild(row.expSpr);
        // '+123 EXP' beside the EXP gauge, tight digits, no background.
        row.digits = textSprite(150, 24, 16, a.dead ? '#9aa3b2' : '#f7f9ff', 2);
        row.digits.x = gx + EXP_GAUGE_W + 12;
        // Aligned to the MP gauge row: middle of the actor panel.
        row.digits.y = row.mpSpr.y - 4;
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
        this.drawExpGauge(row, expRatio(a.actor, a.preLevel, a.preExp), 0, -1);
        drawMiniGauge(row.hpBmp, 'hp', 0, -1);
        drawMiniGauge(row.mpBmp, 'mp', 0, -1);
        setText(row.lv, 'Lv. ' + a.preLevel);
        setText(row.digits, '+' + row.slotStart.join('') + ' EXP');
    };

    EndScreen.prototype.drawExpGauge = function(row, ratio, hueShift, shineX) {
        var bmp = row.expBmp, ctx = bmp._context;
        var w = EXP_GAUGE_W, h = EXP_GAUGE_H;
        ctx.save();
        ctx.clearRect(0, 0, w, h);
        hudPolygon(ctx, 0, 0, w, h, 4);
        ctx.clip();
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
            if (shineX >= 0) {
                var grad = ctx.createLinearGradient(shineX - 16, 0, shineX + 16, 0);
                grad.addColorStop(0, 'rgba(255,255,255,0)');
                grad.addColorStop(0.5, 'rgba(255,255,255,0.75)');
                grad.addColorStop(1, 'rgba(255,255,255,0)');
                ctx.fillStyle = grad;
                ctx.fillRect(shineX - 16, 0, 32, h);
            }
        }
        ctx.restore();
        bmp._setDirty();
    };

    EndScreen.prototype.buildLoot = function(entries, lootH) {
        var iconSet = ImageManager.loadSystem('IconSet');
        var innerW = WIN_W - WIN_PAD_X * 2;
        var gridW = this.lootCols * (CELL_SIZE + CELL_GAP) - CELL_GAP;
        var startX = -gridW / 2;
        var startY = -lootH / 2 + 18;
        var maxCells = this.lootCols * 3;
        var shown = Math.min(entries.length, maxCells);
        for (var i = 0; i < shown; i++) {
            var entry = entries[i];
            var col = i % this.lootCols, r = Math.floor(i / this.lootCols);
            var cell = new Sprite();
            cell._baseX = startX + col * (CELL_SIZE + CELL_GAP) + CELL_SIZE / 2;
            cell._baseY = startY + r * (CELL_SIZE + CELL_GAP) + CELL_SIZE / 2;
            cell.x = cell._baseX; cell.y = cell._baseY;
            cell.opacity = 0;
            // Cell frame: soft plate + border, brightens on hover.
            var frameBmp = new Bitmap(CELL_SIZE, CELL_SIZE);
            cell._frameBmp = frameBmp;
            var frameSpr = new Sprite(frameBmp);
            frameSpr.anchor.x = 0.5; frameSpr.anchor.y = 0.5;
            cell.addChild(frameSpr);
            cell._frameSpr = frameSpr;
            this.drawCellFrame(cell, false);
            var icon;
            if (entry.gold) {
                icon = new Sprite(loadBmp('coin'));
                icon.anchor.x = 0.5; icon.anchor.y = 0.5;
                var syncCoin = function(spr) {
                    if (spr.bitmap && spr.bitmap.isReady() && spr.bitmap.width > 0) {
                        var s = 30 / spr.bitmap.width;
                        spr.scale.x = s; spr.scale.y = s;
                    }
                };
                syncCoin(icon);
                if (!this._coinSyncs) this._coinSyncs = [];
                this._coinSyncs.push(function() { syncCoin(icon); });
            } else {
                icon = new Sprite(iconSet);
                var idx = entry.item.iconIndex || 0;
                icon.setFrame((idx % 16) * 32, Math.floor(idx / 16) * 32, 32, 32);
                icon.anchor.x = 0.5; icon.anchor.y = 0.5;
            }
            cell.addChild(icon);
            cell._icon = icon;
            var cnt = textSprite(CELL_SIZE, 13, 11, '#ffd83b', 2);
            cnt.x = -CELL_SIZE / 2 + 2; cnt.y = -CELL_SIZE / 2;
            setText(cnt, entry.gold ? String(entry.count) : 'x' + entry.count);
            cell.addChild(cnt);
            // Snake highlight: two gold snakes chasing the cell border,
            // BattleUI edge-snake language (head #fff25c, tail #ffbe00).
            var snakeBmp = new Bitmap(CELL_SIZE + 8, CELL_SIZE + 8);
            var snakeSpr = new Sprite(snakeBmp);
            snakeSpr.anchor.x = 0.5; snakeSpr.anchor.y = 0.5;
            snakeSpr.visible = false;
            cell.addChild(snakeSpr);
            cell._snakeSpr = snakeSpr;
            cell._snakeBmp = snakeBmp;
            cell._entry = entry;
            cell._index = i;
            cell._hoverT = 0;
            this.lootCont.addChild(cell);
            this.lootCells.push(cell);
        }
        if (entries.length > maxCells) {
            var more = textSprite(120, 16, 11, '#f7f9ff', 2);
            more.x = startX; more.y = lootH / 2 - 24;
            setText(more, '+' + (entries.length - maxCells) + ' more');
            this.lootCont.addChild(more);
        }
    };

    EndScreen.prototype.drawCellFrame = function(cell, hovered) {
        var bmp = cell._frameBmp, ctx = bmp._context;
        ctx.save();
        ctx.clearRect(0, 0, CELL_SIZE, CELL_SIZE);
        ctx.fillStyle = hovered ? 'rgba(255,216,59,0.28)' : 'rgba(10,15,24,0.35)';
        ctx.strokeStyle = hovered ? '#ffd83b' : 'rgba(247,249,255,0.45)';
        ctx.lineWidth = hovered ? 2 : 1;
        roundRect(ctx, 1, 1, CELL_SIZE - 2, CELL_SIZE - 2, 5);
        ctx.fill(); ctx.stroke();
        ctx.restore();
        bmp._setDirty();
        cell._frameHovered = hovered;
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
            if (scene._bbFocusX != null) {
                layer.x = Math.round(-scene._bbFocusX * 18 * (cfg.depth || 0));
            }
        }
    };

    EndScreen.prototype.update = function() {
        this.updateParallax();
        if (this._coinSyncs) {
            for (var i = 0; i < this._coinSyncs.length; i++) this._coinSyncs[i]();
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
            // Idle clock keeps sparkles/snake/hover alive indefinitely
            // after the sequence completes; frame stays at total.
            this.idleFrame++;
            this.render(true);
        }
        this.updateHover();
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
                    child === scene._back1Sprite || child === scene._back2Sprite ||
                    child._bbKey) continue; // parallax layers never fade
                this.fadeNode(child, dimT, 0);
            }
        }
    };
    EndScreen.prototype.fadeNode = function(node, dimT, depth) {
        if (!node || depth > 6 || node._bbKey) return; // parallax layer
        if (node.opacity != null) {
            if (node._besFadeOp == null) node._besFadeOp = node.opacity;
            node.opacity = Math.round(node._besFadeOp * (1 - dimT));
        }
        if (node.contentsOpacity != null) {
            if (node._besFadeContentsOp == null) node._besFadeContentsOp = node.contentsOpacity;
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
        var dimT = easeOutCubic(f / DIM_FRAMES);
        this.dim.opacity = Math.round(DIM_ALPHA * dimT);
        this.applyFade(dimT);

        // Sparkles drift and twinkle behind the windows. Idle clock
        // keeps them moving after the sequence finishes.
        var af = f + this.idleFrame;
        for (var s = 0; s < this.sparkles.length; s++) {
            var sp = this.sparkles[s];
            var yy = sp._sy - (af * sp._speed) % this._sparkleSpan;
            if (yy < -30) yy += this._sparkleSpan;
            sp.x = sp._sx + Math.sin(af / 26 + sp._phase) * 7;
            sp.y = yy;
            var tw = 0.5 + 0.5 * Math.sin(af / 11 + sp._phase * 3);
            sp.opacity = Math.round(150 * dimT * tw);
            var sc = sp._size * (0.8 + 0.35 * tw);
            sp.scale.x = sc; sp.scale.y = sc;
            sp.rotation = af / 90 + sp._phase;
        }

        // Header frame segments slide together, title stamps in.
        this.syncFrameBitmap();
        var headT = clamp((f - DIM_FRAMES) / HEADER_FRAMES, 0, 1);
        var he = easeOutCubic(headT);
        var slide = (1 - he) * 90;
        this.frameLeft.x = -this.frameW / 2 - slide;
        this.frameMid.x = -this.frameMidW / 2;
        this.frameMid.scale.x = (this.frameMidW / 39) * Math.max(0.02, he);
        this.frameMid.x = -(this.frameMidW * he) / 2;
        this.frameRight.x = this.frameW / 2 - 19 + slide;
        this.frameLeft.opacity = this.frameMid.opacity = this.frameRight.opacity =
            Math.round(255 * he);
        var titleT = clamp((f - DIM_FRAMES - 10) / 22, 0, 1);
        var ts = 1.7 - 0.7 * easeOutBack(titleT);
        this.title.scale.x = ts; this.title.scale.y = ts;
        this.title.opacity = Math.round(255 * easeOutCubic(titleT));
        if (!this.mePlayed && f >= DIM_FRAMES) {
            this.mePlayed = true;
            this.playMe(this.state === 'victory' ? VICTORY_ME : DEFEAT_ME);
        }

        // Status window expands in; rows slide staggered.
        var winT = clamp((f - DIM_FRAMES - 6) / 30, 0, 1);
        var we = easeOutBack(winT);
        this.statusCont.scale.x = 0.94 + 0.06 * we;
        this.statusCont.scale.y = 0.82 + 0.18 * we;
        this.statusCont.opacity = Math.round(255 * easeOutCubic(winT));
        for (var i = 0; i < this.rowSprites.length; i++) {
            var row = this.rowSprites[i];
            var rt = clamp((f - DIM_FRAMES - 14 - i * 9) / 24, 0, 1);
            row.cont.x = -46 * (1 - easeOutCubic(rt));
            row.cont.opacity = Math.round(255 * easeOutCubic(rt));
            var ps = 0.7 + 0.3 * easeOutBack(rt);
            row.portrait.scale.x = ps; row.portrait.scale.y = ps;
        }

        // EXP phase.
        var expT = clamp((f - this.expStart()) / EXP_FRAMES, 0, 1);
        if ((f >= this.expStart() && expT < 1) || (expT >= 1 && !this._expFinalDrawn)) {
            if (expT >= 1) this._expFinalDrawn = true;
            for (var r = 0; r < this.rowSprites.length; r++) {
                this.renderRow(this.rowSprites[r], expT, f);
            }
        }

        // Loot window expands; cells pop in sequence.
        if (this.hasLoot()) {
            var lootF = f - this.lootStart();
            var lwT = clamp(lootF / 30, 0, 1);
            var lwe = easeOutBack(lwT);
            this.lootCont.scale.x = 0.94 + 0.06 * lwe;
            this.lootCont.scale.y = 0.7 + 0.3 * lwe;
            this.lootCont.opacity = Math.round(255 * easeOutCubic(lwT));
            for (var j = 0; j < this.lootCells.length; j++) {
                var cell = this.lootCells[j];
                var ct = clamp((lootF - 10 - j * LOOT_STAGGER) / 20, 0, 1);
                var ce = easeOutBack(ct);
                cell.opacity = Math.round(255 * easeOutCubic(ct));
                cell._popScale = Math.max(0.01, ce);
                cell.y = cell._baseY + 16 * (1 - easeOutCubic(ct)) - cell._hoverT * 4;
                var cs = cell._popScale * (1 + cell._hoverT * 0.14);
                cell.scale.x = cs; cell.scale.y = cs;
            }
        }
    };

    EndScreen.prototype.renderRow = function(row, expT, frame) {
        var a = row.data;
        var e = easeInOut(expT);
        // HP/MP fills sweep in early with shine, then hold.
        var fillT = easeOutCubic(clamp(expT / 0.22, 0, 1));
        var hpRatio = a.hpRate * fillT, mpRatio = a.mpRate * fillT;
        var shine = expT < 0.3 ? (expT / 0.3) * GAUGE_W : -1;
        var hpKey = Math.round(hpRatio * 200) + '|' + Math.round(shine);
        if (row._hpDrawn !== hpKey) { row._hpDrawn = hpKey; drawMiniGauge(row.hpBmp, 'hp', hpRatio, shine); }
        var mpKey = Math.round(mpRatio * 200) + '|' + Math.round(shine);
        if (row._mpDrawn !== mpKey) { row._mpDrawn = mpKey; drawMiniGauge(row.mpBmp, 'mp', mpRatio, shine); }

        var preProg = a.preLevel + expRatio(a.actor, a.preLevel, a.preExp);
        var postProg = a.postLevel + expRatio(a.actor, a.postLevel, a.postExp);
        var prog = preProg + (postProg - preProg) * e;
        var ratio = prog - Math.floor(prog);
        if (expT >= 1) ratio = expRatio(a.actor, a.postLevel, a.postExp);
        var hue = expT < 1 ? (frame * 1.2) % 360 : 0;
        var expShine = expT < 1 ? ((frame * 3) % (EXP_GAUGE_W + 80)) - 40 : -1;
        this.drawExpGauge(row, ratio, hue, expShine);

        var settleAt = [0.72, 0.86, 1.0];
        var chars = [];
        for (var i = 0; i < 3; i++) {
            var dt = clamp(expT / settleAt[i], 0, 1);
            var steps = Math.floor(row.slotSteps[i] * (1 - Math.pow(1 - dt, 2)));
            var digit = ((row.slotStart[i] + row.slotDir[i] * steps) % 10 + 10) % 10;
            if (dt >= 1) digit = row.targetDigits[i];
            chars.push(digit);
        }
        var digitText = '+' + chars.join('') + ' EXP';
        if (row._digitText !== digitText) {
            row._digitText = digitText;
            setText(row.digits, digitText);
            row._digitTick = 5;
        }
        if (row._digitTick > 0) {
            row._digitTick--;
            var ds = 1 + row._digitTick * 0.03;
            row.digits.scale.x = ds; row.digits.scale.y = ds;
        } else {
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
        var lvColor = gold > 0.03 ? mixColor('#ffd83b', '#fff3b0', gold) : '#ffd83b';
        row.lv._bmp.textColor = lvColor;
        if (row._lvText !== lvText || row._lvColor !== lvColor) {
            row._lvText = lvText; row._lvColor = lvColor;
            setText(row.lv, lvText);
        }
        var lvScale = 1 + gold * 0.18;
        row.lv.scale.x = lvScale; row.lv.scale.y = lvScale;
    };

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
        // Native size, never stretched.
        this.goImage.scale.x = 1; this.goImage.scale.y = 1;
        this.goImage.opacity = hasImage ? Math.round(255 * easeOutCubic(fadeT)) : 0;
        this.goTitle.opacity = Math.round(255 * easeOutCubic(fadeT));
        var ts = 1.35 - 0.35 * easeOutBack(fadeT);
        this.goTitle.scale.x = ts; this.goTitle.scale.y = ts;
    };

    EndScreen.prototype.updateHover = function() {
        if (!this.tooltip || !this.hasLoot() || this.frame < this.lootStart() + 16) {
            if (this.tooltip) this.tooltip.visible = false;
            return;
        }
        var px = this.mouseX, py = this.mouseY;
        var hovered = null;
        for (var i = 0; i < this.lootCells.length; i++) {
            var cell = this.lootCells[i];
            if (cell.opacity < 200) continue;
            var gx = this.stage.x + (this.lootCont.x + cell.x) * this.lootCont.scale.x;
            var gy = this.stage.y + this.lootCont.y + cell.y * this.lootCont.scale.y;
            var half = CELL_SIZE / 2 + 2;
            if (px >= gx - half && px <= gx + half && py >= gy - half && py <= gy + half) {
                hovered = cell; break;
            }
        }
        for (var j = 0; j < this.lootCells.length; j++) {
            var c = this.lootCells[j];
            var target = (c === hovered) ? 1 : 0;
            c._hoverT += (target - c._hoverT) * 0.35;
            if (Math.abs(target - c._hoverT) < 0.02) c._hoverT = target;
            var wantFrame = c._hoverT > 0.4;
            if (c._frameHovered !== wantFrame) this.drawCellFrame(c, wantFrame);
            var cs = (c._popScale || 1) * (1 + c._hoverT * 0.14);
            c.scale.x = cs; c.scale.y = cs;
            c.y = c._baseY - c._hoverT * 4;
            this.drawCellSnake(c, c === hovered);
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
        if (this.hoverFrames < 24) return;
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
        this.tooltip.x = clamp(px + 12, 8, Graphics.width - boxW - 8);
        this.tooltip.y = clamp(py - boxH - 8, 8, Graphics.height - boxH - 8);
        this.tooltip.visible = true;
    };

    // Two gold snakes chasing opposite points of the cell border.
    EndScreen.prototype.drawCellSnake = function(cell, active) {
        var spr = cell._snakeSpr;
        if (!spr) return;
        if (!active) { spr.visible = false; return; }
        var bmp = cell._snakeBmp, ctx = bmp._context;
        var size = CELL_SIZE + 8, inset = 2;
        var side = size - inset * 2;
        var perim = side * 4;
        var head = Math.floor(((this.frame + this.idleFrame) * 2) % perim);
        var len = 26, thick = 3;
        bmp.clear();
        ctx.save();
        for (var k = 0; k < 2; k++) {
            var h0 = head + k * Math.floor(perim / 2);
            for (var i = 0; i < len; i++) {
                var frac = len > 1 ? i / (len - 1) : 0;
                var idx = ((h0 - i) % perim + perim) % perim;
                var x, y;
                if (idx < side) { x = inset + idx; y = inset; }
                else if (idx < side * 2) { x = inset + side; y = inset + (idx - side); }
                else if (idx < side * 3) { x = inset + side - (idx - side * 2); y = inset + side; }
                else { x = inset; y = inset + side - (idx - side * 3); }
                var r = 255;
                var g = Math.round(242 + (190 - 242) * frac);
                var b = Math.round(92 + (0 - 92) * frac);
                var alpha = 1.0 + (0.12 - 1.0) * frac;
                ctx.fillStyle = 'rgba(' + r + ',' + g + ',' + b + ',' + alpha.toFixed(3) + ')';
                ctx.fillRect(Math.round(x - thick / 2), Math.round(y - thick / 2), thick, thick);
            }
        }
        ctx.restore();
        bmp._setDirty();
        spr.visible = true;
        cell._snakeHead = head;
    };

    EndScreen.prototype.destroy = function() {
        if (this._onHoverMove) {
            document.removeEventListener('mousemove', this._onHoverMove);
            this._onHoverMove = null;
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
        _BES_Map_start.call(this);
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
        _BES_Map_update.call(this);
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
            if (this._battleEndExiting) _BES_finishBattle.call(this);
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
        var members = $gameParty.battleMembers();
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
        _BES_update.call(this);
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
                screen.destroy();
                this._battleEndScreen = null;
                if ($dataSystem && $dataSystem.victoryMe) {
                    this._besSavedVictoryMe = $dataSystem.victoryMe;
                    $dataSystem.victoryMe = null;
                }
                window.BattleEndScreenSuppressReturn = true;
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
