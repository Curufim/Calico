/*:
 * @plugindesc v1.0 PixieMap: particle-like map follower, directional state sheet, Y-sorted layer, glow/trail, cutscene visibility, discovery hooks.
 * @author
 *
 * @help
 * PixieMap.js
 * ===========
 * Phase 03 map presence. Pixie is a dedicated sprite with
 * particle-like spring motion, not a Game_Character: no collision,
 * no event interaction, no follower slot. The root is added to the
 * map tilemap at character z, with root y at the ground anchor, so
 * Tilemap Y-sorting layers Pixie against player/events by depth.
 *
 * Sprite sheets (authored later; procedural fallback until then):
 *   img/characters/pixie.png          base
 *   img/characters/pixie_water.png    dominant water
 *   img/characters/pixie_earth.png    dominant earth
 *   img/characters/pixie_fire.png     dominant fire
 * Accepted format: 32x32 cells, 6 columns x 9 rows (192x288),
 * anchor center-bottom. Rows:
 *   0 map south (4f)   1 map north (4f)
 *   2 map west  (4f)   3 map east  (4f)
 *   4 battle idle side (4f, reserved for PixieBattle)
 *   5 fire action (6f) 6 water action (6f) 7 earth action (6f)
 *   8 retreat (4f)
 * A single 32x32 image and legacy MV character sheets also load
 * (south frame) so placeholder art works before the full sheet.
 * Missing variant art falls back to base art, then to a procedural
 * four-wing pixie tinted by dominant element. Variant changes
 * crossfade. Bitmap.load is used directly so missing optional art
 * never poisons ImageManager readiness.
 *
 * Visibility:
 *   Locked pixie never shows. Default mode is auto: visible on map,
 *   hidden while a map event/cutscene is running. Scripted scenes
 *   may force show/hide; auto restores event-driven behavior.
 *
 * Plugin commands:
 *   PixieMapShow       force visible (even during cutscene)
 *   PixieMapHide       force hidden
 *   PixieMapAuto       restore auto cutscene behavior
 *   PixieDiscovery key fire discovery hook once per key
 *   PixieRetreat       leaving animation, then hidden
 *
 * Script API:
 *   PixieMap.show() / hide() / auto() / mode() / isVisible()
 *   PixieMap.discovery(key, options) -> bool fired
 *     options: { once: true|false } default once per key, stored
 *     as PixieCore tutorial flag "discovery:<key>".
 *   PixieMap.onDiscovery(function(key) {...}) -> unsubscribe fn
 *   PixieMap.retreat(onDone) / cancelRetreat()
 *   PixieMap.state() diagnostic copy
 *   PixieMap.SHEET row/frame contract for PixieBattle reuse.
 */

(function() {
    'use strict';

    if (typeof PixieCore === 'undefined') {
        throw new Error('PixieMap requires PixieCore (load PixieCore.js first)');
    }

    var CELL = 32;
    var ROWS = {
        south: 0, north: 1, west: 2, east: 3,
        battleIdle: 4, fire: 5, water: 6, earth: 7, retreat: 8
    };
    var FRAME_COUNTS = [4, 4, 4, 4, 4, 6, 6, 6, 4];
    var ELEMENT_COLORS = {
        water: { main: '#41a6f6', light: '#73eff7', dark: '#3b5dc9' },
        earth: { main: '#38b764', light: '#a7f070', dark: '#257179' },
        fire:  { main: '#ef7d57', light: '#ffcd75', dark: '#b13e53' }
    };
    var HOVER_Y = 34;          // px above ground anchor
    var FOLLOW_BACK = 0.72;    // tiles behind player facing
    var FOLLOW_SIDE = 0.38;    // tiles perpendicular offset
    var SPRING = 0.045;
    var DAMPING = 0.82;
    var SNAP_TILES = 6;
    var TRAIL_MAX = 18;
    var TRAIL_LIFE = 26;
    var FADE_FRAMES = 14;

    var _mode = 'auto';        // auto | show | hide
    var _discoveryHandlers = [];
    var _retreat = null;       // { frame, onDone }
    var _reaction = 0;         // discovery hop frames remaining
    var _bitmapCache = {};
    var _glowBitmaps = {};
    var _moteBitmaps = {};
    var _shadowBitmap = null;

    function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

    function element() {
        return PixieCore.dominantElement() || 'water';
    }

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

    // Resolve desired variant art, then base art, then null
    // (procedural fallback). Returns {bitmap, name, kind} where
    // kind is 'sheet' (accepted 6x9), 'single', or 'legacy'.
    function resolveArt() {
        var names = [PixieCore.spriteName(), 'pixie'];
        for (var i = 0; i < names.length; i++) {
            var bmp = sheetBitmap(names[i]);
            if (!bitmapUsable(bmp)) continue;
            var kind = null;
            if (bmp.width >= CELL * 6 && bmp.height >= CELL * 9 &&
                    bmp.width % CELL === 0 && bmp.height % CELL === 0) {
                kind = 'sheet';
            } else if (bmp.width === CELL && bmp.height === CELL) {
                kind = 'single';
            } else if (bmp.width % 3 === 0 && bmp.height % 4 === 0) {
                kind = 'legacy';
            } else {
                kind = 'single';
            }
            return { bitmap: bmp, name: names[i], kind: kind };
        }
        return null;
    }

    function frameRect(art, row, frame) {
        var bmp = art.bitmap;
        if (art.kind === 'sheet') {
            return { x: frame * CELL, y: row * CELL, w: CELL, h: CELL };
        }
        if (art.kind === 'legacy') {
            var fw = bmp.width / 12;
            var fh = bmp.height / 8;
            if (bmp.width < 96 || bmp.height < 128) {
                fw = bmp.width / 3;
                fh = bmp.height / 4;
                return { x: fw, y: 0, w: fw, h: fh };
            }
            return { x: fw, y: 0, w: fw, h: fh };
        }
        return { x: 0, y: 0, w: bmp.width, h: bmp.height };
    }

    function glowBitmap(el) {
        if (_glowBitmaps[el]) return _glowBitmaps[el];
        var bmp = new Bitmap(64, 64);
        var ctx = bmp._context;
        var c = ELEMENT_COLORS[el] || ELEMENT_COLORS.water;
        var grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
        grad.addColorStop(0, c.light);
        grad.addColorStop(0.35, c.main);
        grad.addColorStop(1, 'rgba(38,43,68,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 64, 64);
        bmp._setDirty();
        _glowBitmaps[el] = bmp;
        return bmp;
    }

    function moteBitmap(el) {
        if (_moteBitmaps[el]) return _moteBitmaps[el];
        var bmp = new Bitmap(8, 8);
        var ctx = bmp._context;
        var c = ELEMENT_COLORS[el] || ELEMENT_COLORS.water;
        var grad = ctx.createRadialGradient(4, 4, 0, 4, 4, 4);
        grad.addColorStop(0, '#f4f4f4');
        grad.addColorStop(0.4, c.light);
        grad.addColorStop(1, 'rgba(38,43,68,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 8, 8);
        bmp._setDirty();
        _moteBitmaps[el] = bmp;
        return bmp;
    }

    function shadowBitmap() {
        if (_shadowBitmap) return _shadowBitmap;
        var bmp = new Bitmap(28, 10);
        var ctx = bmp._context;
        ctx.fillStyle = 'rgba(38,43,68,0.55)';
        ctx.beginPath();
        ctx.ellipse(14, 5, 13, 4, 0, 0, Math.PI * 2);
        ctx.fill();
        bmp._setDirty();
        _shadowBitmap = bmp;
        return bmp;
    }

    function drawProcedural(bmp, el, facing, frame, tick) {
        var ctx = bmp._context;
        var c = ELEMENT_COLORS[el] || ELEMENT_COLORS.water;
        var flap = Math.sin(tick * 0.55) * 0.35;
        var side = (facing === 'west') ? -1 : (facing === 'east' ? 1 : 0);
        bmp.clear();
        ctx.save();
        ctx.translate(22 + side * 2, 22);
        ctx.lineWidth = 1;
        ctx.strokeStyle = c.dark;
        // Four wings: upper pair + lower pair, flap by frame phase.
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
        // Body + head; north hides face, side shifts features.
        ctx.fillStyle = c.main;
        ctx.beginPath();
        ctx.ellipse(0, 6, 6, 10, 0, 0, Math.PI * 2);
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#f4f4f4';
        ctx.beginPath();
        ctx.arc(side * 2, -7, 7, 0, Math.PI * 2);
        ctx.fill(); ctx.stroke();
        // Antennae with element tips.
        ctx.strokeStyle = c.dark;
        ctx.beginPath();
        ctx.moveTo(-3, -13); ctx.lineTo(-6, -19);
        ctx.moveTo(3, -13); ctx.lineTo(6, -19);
        ctx.stroke();
        ctx.fillStyle = c.light;
        ctx.beginPath(); ctx.arc(-6, -19, 2, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(6, -19, 2, 0, Math.PI * 2); ctx.fill();
        if (facing !== 'north') {
            ctx.fillStyle = '#262b44';
            if (side === 0) {
                ctx.fillRect(-3, -8, 2, 2);
                ctx.fillRect(2, -8, 2, 2);
            } else {
                ctx.fillRect(side * 4 - 1, -8, 2, 2);
            }
        }
        ctx.restore();
        bmp._setDirty();
    }

    function desiredVisible() {
        if (!PixieCore.isUnlocked()) return false;
        if (_retreat) return true;
        if (_mode === 'show') return true;
        if (_mode === 'hide') return false;
        // auto: hide during cutscene/event execution.
        if (typeof $gameMap !== 'undefined' && $gameMap &&
                $gameMap.isEventRunning && $gameMap.isEventRunning()) {
            return false;
        }
        return true;
    }

    //-----------------------------------------------------------------
    // Sprite_PixieMap: root (ground anchor, Y-sort) + children.
    //-----------------------------------------------------------------
    function Sprite_PixieMap() {
        this.initialize.apply(this, arguments);
    }
    Sprite_PixieMap.prototype = Object.create(Sprite.prototype);
    Sprite_PixieMap.prototype.constructor = Sprite_PixieMap;

    Sprite_PixieMap.prototype.initialize = function() {
        Sprite.prototype.initialize.call(this);
        this.z = 3; // character priority band; Tilemap sorts by y
        this._tick = 0;
        this._worldX = null;   // tile coords, float
        this._worldY = null;
        this._velX = 0;
        this._velY = 0;
        this._facing = 'south';
        this._opacity = 0;
        this._artName = '';
        this._artKind = '';
        this._ghostFrame = 0;
        this._trailTimer = 0;
        this._mapId = -1;

        this._shadow = new Sprite(shadowBitmap());
        this._shadow.anchor.x = 0.5;
        this._shadow.anchor.y = 0.5;
        this._shadow.y = -2;
        this.addChild(this._shadow);

        this._glow = new Sprite();
        this._glow.anchor.x = 0.5;
        this._glow.anchor.y = 0.5;
        this._glow.blendMode = 1; // additive
        this.addChild(this._glow);

        this._ghost = new Sprite();
        this._ghost.anchor.x = 0.5;
        this._ghost.anchor.y = 1;
        this._ghost.visible = false;
        this.addChild(this._ghost);

        this._body = new Sprite();
        this._body.anchor.x = 0.5;
        this._body.anchor.y = 1;
        this._body.visible = false;
        this.addChild(this._body);

        this._fallback = new Sprite(new Bitmap(44, 44));
        this._fallback.anchor.x = 0.5;
        this._fallback.anchor.y = 1;
        this.addChild(this._fallback);

        this._trail = [];
        this._trailLayer = null;
    };

    Sprite_PixieMap.prototype.attachTrail = function(tilemap) {
        this._trailLayer = new Sprite();
        this._trailLayer.z = 2; // below characters, above ground
        tilemap.addChild(this._trailLayer);
        for (var i = 0; i < TRAIL_MAX; i++) {
            var s = new Sprite();
            s.anchor.x = 0.5;
            s.anchor.y = 0.5;
            s.blendMode = 1;
            s.visible = false;
            s._life = 0;
            s._worldX = 0;
            s._worldY = 0;
            this._trailLayer.addChild(s);
            this._trail.push(s);
        }
    };

    Sprite_PixieMap.prototype._target = function() {
        var p = $gamePlayer;
        var dir = p.direction ? p.direction() : 2;
        var dx = 0, dy = 0;
        if (dir === 2) dy = 1;
        else if (dir === 8) dy = -1;
        else if (dir === 4) dx = -1;
        else if (dir === 6) dx = 1;
        // Behind facing, offset to one shoulder so Pixie stays
        // visible beside the player instead of under the sprite.
        return {
            x: p._realX - dx * FOLLOW_BACK - dy * FOLLOW_SIDE,
            y: p._realY - dy * FOLLOW_BACK + dx * FOLLOW_SIDE - 0.25
        };
    };

    Sprite_PixieMap.prototype._snapToTarget = function() {
        var t = this._target();
        this._worldX = t.x;
        this._worldY = t.y;
        this._velX = 0;
        this._velY = 0;
    };

    Sprite_PixieMap.prototype._updateMotion = function() {
        var mapId = ($gameMap && $gameMap.mapId) ? $gameMap.mapId() : -1;
        var t = this._target();
        if (this._worldX === null || mapId !== this._mapId ||
                Math.abs(t.x - this._worldX) > SNAP_TILES ||
                Math.abs(t.y - this._worldY) > SNAP_TILES) {
            this._mapId = mapId;
            this._snapToTarget();
            return;
        }
        this._mapId = mapId;
        // Spring toward target; velocity retained for facing/trail.
        this._velX = (this._velX + (t.x - this._worldX) * SPRING) * DAMPING;
        this._velY = (this._velY + (t.y - this._worldY) * SPRING) * DAMPING;
        this._worldX += this._velX;
        this._worldY += this._velY;
        var speed = Math.sqrt(this._velX * this._velX +
            this._velY * this._velY);
        if (speed > 0.012) {
            if (Math.abs(this._velX) > Math.abs(this._velY)) {
                this._facing = this._velX < 0 ? 'west' : 'east';
            } else {
                this._facing = this._velY < 0 ? 'north' : 'south';
            }
        }
    };

    Sprite_PixieMap.prototype._spawnTrail = function(el) {
        for (var i = 0; i < this._trail.length; i++) {
            var s = this._trail[i];
            if (s._life > 0) continue;
            s.bitmap = moteBitmap(el);
            s._life = TRAIL_LIFE;
            s._worldX = this._worldX + (Math.random() - 0.5) * 0.18;
            s._worldY = this._worldY - 0.55 +
                (Math.random() - 0.5) * 0.18;
            s.visible = true;
            return;
        }
    };

    Sprite_PixieMap.prototype._updateTrail = function(visible, el) {
        var tw = $gameMap.tileWidth();
        var th = $gameMap.tileHeight();
        var speed = Math.sqrt(this._velX * this._velX +
            this._velY * this._velY);
        this._trailTimer--;
        if (visible && this._opacity > 160 && this._trailTimer <= 0 &&
                (speed > 0.008 || _reaction > 0)) {
            this._spawnTrail(el);
            this._trailTimer = _reaction > 0 ? 2 : 4;
        }
        for (var i = 0; i < this._trail.length; i++) {
            var s = this._trail[i];
            if (s._life <= 0) { s.visible = false; continue; }
            s._life--;
            var rate = s._life / TRAIL_LIFE;
            s.x = Math.round($gameMap.adjustX(s._worldX) * tw + tw / 2);
            s.y = Math.round($gameMap.adjustY(s._worldY) * th + th);
            s.opacity = Math.round(150 * rate * (this._opacity / 255));
            var scale = 0.5 + rate * 0.9;
            s.scale.x = scale;
            s.scale.y = scale;
            s.visible = s._life > 0;
        }
    };

    Sprite_PixieMap.prototype._applyArt = function(el, row, frame) {
        var art = resolveArt();
        if (!art) {
            this._body.visible = false;
            this._ghost.visible = false;
            this._fallback.visible = true;
            drawProcedural(this._fallback.bitmap, el,
                this._facing, frame, this._tick);
            this._artName = '';
            return;
        }
        this._fallback.visible = false;
        var rect = frameRect(art, row, frame);
        if (art.name !== this._artName && this._body.bitmap) {
            // Crossfade: previous art ghosts out under new art.
            this._ghost.bitmap = this._body.bitmap;
            this._ghost.setFrame(this._body._frame.x, this._body._frame.y,
                this._body._frame.width, this._body._frame.height);
            this._ghost.scale.x = this._body.scale.x;
            this._ghost.scale.y = this._body.scale.y;
            this._ghostFrame = FADE_FRAMES;
            this._ghost.visible = true;
        }
        this._artName = art.name;
        this._artKind = art.kind;
        this._body.bitmap = art.bitmap;
        this._body.setFrame(rect.x, rect.y, rect.w, rect.h);
        this._body.visible = true;
        if (this._ghostFrame > 0) {
            this._ghostFrame--;
            this._ghost.opacity = Math.round(
                255 * this._ghostFrame / FADE_FRAMES);
            this._ghost.visible = this._ghostFrame > 0;
        } else {
            this._ghost.visible = false;
        }
    };

    Sprite_PixieMap.prototype.update = function() {
        Sprite.prototype.update.call(this);
        if (typeof $gamePlayer === 'undefined' || !$gamePlayer ||
                typeof $gameMap === 'undefined' || !$gameMap) {
            this.visible = false;
            return;
        }
        this._tick++;
        var el = element();
        var want = desiredVisible();
        var step = 255 / FADE_FRAMES;
        this._opacity = clamp(this._opacity + (want ? step : -step), 0, 255);
        this.visible = this._opacity > 0;
        if (!this.visible) {
            this._updateTrail(false, el);
            return;
        }
        this._updateMotion();

        var tw = $gameMap.tileWidth();
        var th = $gameMap.tileHeight();
        this.x = Math.round($gameMap.adjustX(this._worldX) * tw + tw / 2);
        this.y = Math.round($gameMap.adjustY(this._worldY) * th + th);

        var bob = Math.sin(this._tick * 0.075) * 3;
        var rise = 0;
        var row = ROWS[this._facing];
        if (_reaction > 0) {
            _reaction--;
            rise = Math.sin((48 - _reaction) / 48 * Math.PI) * 14;
        }
        if (_retreat) {
            _retreat.frame++;
            row = ROWS.retreat;
            rise = _retreat.frame * 1.6;
            this._opacity = clamp(255 -
                _retreat.frame * (255 / 60), 0, 255);
            if (_retreat.frame >= 60) {
                var done = _retreat.onDone;
                _retreat = null;
                _mode = 'hide';
                this._opacity = 0;
                this.visible = false;
                if (done) done();
                return;
            }
        }
        var bodyY = -HOVER_Y + bob - rise;
        var frameCount = FRAME_COUNTS[row] || 4;
        var frame = Math.floor(this._tick / 6) % frameCount;
        this._applyArt(el, row, frame);
        this._body.y = bodyY;
        this._ghost.y = bodyY;
        this._fallback.y = bodyY + 22; // anchor bottom of 44px canvas
        this.opacity = Math.round(this._opacity);
        this._shadow.opacity = Math.round(
            clamp(150 - rise * 1.2 - bob * 4, 40, 170));
        this._glow.bitmap = glowBitmap(el);
        this._glow.y = bodyY - 14;
        var pulse = 0.82 + Math.sin(this._tick * 0.09) * 0.14;
        this._glow.scale.x = pulse;
        this._glow.scale.y = pulse;
        this._glow.opacity = Math.round(88 + (_reaction > 0 ? 70 : 0));
        this._updateTrail(true, el);
    };

    //-----------------------------------------------------------------
    // Spriteset_Map integration: same tilemap as characters.
    //-----------------------------------------------------------------
    var _Spriteset_Map_createCharacters =
        Spriteset_Map.prototype.createCharacters;
    Spriteset_Map.prototype.createCharacters = function() {
        _Spriteset_Map_createCharacters.call(this);
        this._pixieSprite = new Sprite_PixieMap();
        this._tilemap.addChild(this._pixieSprite);
        this._pixieSprite.attachTrail(this._tilemap);
    };

    var _Spriteset_Map_hideCharacters =
        Spriteset_Map.prototype.hideCharacters;
    Spriteset_Map.prototype.hideCharacters = function() {
        _Spriteset_Map_hideCharacters.call(this);
        if (this._pixieSprite) this._pixieSprite.visible = false;
    };

    //-----------------------------------------------------------------
    // Public API + plugin commands.
    //-----------------------------------------------------------------
    function discovery(key, options) {
        key = String(key || '');
        if (!key || !PixieCore.isUnlocked()) return false;
        options = options || {};
        var once = options.once !== false;
        var flag = 'discovery:' + key;
        if (once && PixieCore.tutorialFlag(flag)) return false;
        if (once) PixieCore.setTutorialFlag(flag, true);
        _reaction = 48;
        var handlers = _discoveryHandlers.slice();
        for (var i = 0; i < handlers.length; i++) {
            handlers[i](key);
        }
        return true;
    }

    window.PixieMap = {
        SHEET: {
            cell: CELL,
            columns: 6,
            rows: ROWS,
            frameCounts: FRAME_COUNTS.slice(),
            anchor: 'center-bottom',
            files: ['pixie', 'pixie_water', 'pixie_earth', 'pixie_fire']
        },
        show: function() { _mode = 'show'; _retreat = null; },
        hide: function() { _mode = 'hide'; },
        auto: function() { _mode = 'auto'; _retreat = null; },
        mode: function() { return _mode; },
        isVisible: desiredVisible,
        discovery: discovery,
        onDiscovery: function(handler) {
            if (typeof handler !== 'function') return function() {};
            _discoveryHandlers.push(handler);
            return function() {
                var i = _discoveryHandlers.indexOf(handler);
                if (i >= 0) _discoveryHandlers.splice(i, 1);
            };
        },
        retreat: function(onDone) {
            if (!PixieCore.isUnlocked()) {
                if (onDone) onDone();
                return;
            }
            _retreat = { frame: 0, onDone: onDone || null };
        },
        cancelRetreat: function() { _retreat = null; },
        state: function() {
            return {
                mode: _mode,
                visible: desiredVisible(),
                unlocked: PixieCore.isUnlocked(),
                element: element(),
                spriteName: PixieCore.spriteName(),
                retreating: !!_retreat,
                reaction: _reaction
            };
        }
    };

    if (typeof Game_Interpreter !== 'undefined' && Game_Interpreter &&
            Game_Interpreter.prototype &&
            Game_Interpreter.prototype.pluginCommand) {
        var _Game_Interpreter_pluginCommand =
            Game_Interpreter.prototype.pluginCommand;
        Game_Interpreter.prototype.pluginCommand = function(command, args) {
            _Game_Interpreter_pluginCommand.call(this, command, args);
            args = args || [];
            if (command === 'PixieMapShow') window.PixieMap.show();
            else if (command === 'PixieMapHide') window.PixieMap.hide();
            else if (command === 'PixieMapAuto') window.PixieMap.auto();
            else if (command === 'PixieDiscovery') {
                discovery(args[0], { once: args[1] !== 'repeat' });
            } else if (command === 'PixieRetreat') {
                window.PixieMap.retreat();
            }
        };
    }
})();
