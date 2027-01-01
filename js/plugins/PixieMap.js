/*:
 * @plugindesc v1.6 PixieMap: elastic arc-following map pixie, idle roaming/looping, hide/show sequences, directional state sheet, Y-sorted layer, glow/glitter/trail, cutscene visibility, discovery hooks.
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
 * Accepted format: 48x48 cells, 8 columns x 5 rows (384x240),
 * anchor center-bottom. Every row has 8 frames. Rows:
 *   0 map south        1 map east
 *   2 map west         3 map north
 *   4 battle east (reserved for PixieBattle)
 * Former Pixie sheets are not accepted. A single 48x48 image
 * and legacy MV character sheets also load (south frame) so
 * placeholder art works before the full sheet.
 * With no allocated points the base pixie sheet is used.
 * Missing variant art falls back to base art, then to a procedural
 * four-wing pixie tinted by dominant element. Variant changes
 * crossfade. Bitmap.load is used directly so missing optional art
 * never poisons ImageManager readiness.
 *
 * Movement:
 *   Pixie trails behind with momentum: the shoulder anchor itself
 *   swings slowly around the player, velocity turns in arcs rather
 *   than snapping to a new heading, and arrival uses a long, soft
 *   deceleration with a slight elastic settle. The resting position
 *   is tentative, drifting a few pixels around its slot instead of
 *   locking to it. Speed and turning stretch/lean the sprite.
 *
 * Glow/glitter:
 *   The original circular element glow is retained. One tiny
 *   1px white-centered element glitter mote falls every 12f
 *   for 45f, drifting outward with sway, including during
 *   hide/show/loop.
 *
 * Visibility:
 *   Locked pixie never shows. Default mode is auto: visible on map,
 *   hidden while a map event/cutscene is running. Scripted scenes
 *   may force show/hide; auto restores event-driven behavior.
 *
 * Idle roaming / looping:
 *   After 10-14s of player idleness Pixie either roams for a
 *   few seconds (inspect an empty nearby tile or a nearby
 *   visible event; $nocursor events ignored; arc, S-curve,
 *   loop, and zigzag paths) or flies three circles over the
 *   player head showering stars (pixie_loop), then returns.
 *   Either way the next roam/loop cannot start for 30s.
 *   Player movement, an event/cutscene, hiding, discovery, or
 *   retreat cancels roaming/looping into follow.
 *
 * Hide / show sequences (sprite + particle preset together):
 *   pixie_hide (150f): backtrack away from the player, then
 *   slingshot into the actor sprite center, burst into motes
 *   that scatter slightly, gather back into a small pulsating
 *   orb at the actor, and fade out after a delay.
 *   pixie_show (240f): the pulsating orb fades in at the actor
 *   center, sends motes out in a noisy circle, Pixie bursts
 *   out and rides a slightly larger, slower spiral around the
 *   actor, then settles smoothly into follower position.
 *   pixie_loop (270f): three circles over the player head
 *   showering small stars, then settle into follower position.
 *
 * Plugin commands:
 *   PixieRoam [empty|event] start roaming now (authoring/test)
 *   PixieShow / PixieMapShow  pixie_show sequence, then visible
 *   PixieHide / PixieMapHide  pixie_hide sequence, then hidden
 *   PixieLoop          pixie_loop sequence now (authoring/test)
 *   PixieMapAuto       restore auto cutscene behavior
 *   PixieDiscovery key fire discovery hook once per key
 *   PixieRetreat       leaving animation, then hidden
 *
 * Script API:
 *   PixieMap.show([onDone|{instant,onDone}]) animated show
 *   PixieMap.hide([onDone|{instant,onDone}]) animated hide
 *   PixieMap.loop([onDone]) head-circle star shower now
 *   PixieMap.auto() / mode() / isVisible()
 *   PixieMap.roamNow('empty'|'event') / cancelRoam()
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

    var CELL = 48;
    var ROWS = {
        south: 0, east: 1, west: 2, north: 3, battle: 4
    };
    var SHEET_COLUMNS = 8;
    var SHEET_ROWS = 5;
    var FRAME_COUNT = 8;
    var FRAME_CYCLE = 24; // unchanged 4-frame x 6f cycle duration
    var FRAME_COUNTS = [8, 8, 8, 8, 8];
    var ELEMENT_COLORS = {
        none:  { main: '#94b0c2', light: '#f4f4f4', dark: '#566c86' },
        water: { main: '#41a6f6', light: '#73eff7', dark: '#3b5dc9' },
        earth: { main: '#38b764', light: '#a7f070', dark: '#257179' },
        fire:  { main: '#ef7d57', light: '#ffcd75', dark: '#b13e53' }
    };
    var HOVER_Y = 34;          // px above ground anchor
    var FOLLOW_BACK = 0.72;    // tiles behind player facing
    var FOLLOW_SIDE = 0.38;    // tiles perpendicular offset
    var FOLLOW_MAX_SPEED = 0.108;  // tiles/frame, catch-up ceiling
    var FOLLOW_BRAKE_RADIUS = 0.62; // long soft arrival
    var FOLLOW_ACCEL = 0.0020;     // tiles/frame^2, gentle start
    var FOLLOW_DECEL = 0.0022;     // long glide, still controlled
    var FOLLOW_TURN = 0.050;       // radians/frame at speed
    var ANCHOR_SWING = 0.016;      // shoulder anchor arc rate
    var SNAP_TILES = 6;
    var TRAIL_MAX = 18;
    var TRAIL_LIFE = 26;
    var GLITTER_MAX = 6;       // 45f life / 12f interval = 4 live
    var GLITTER_INTERVAL = 12;
    var GLITTER_LIFE = 45;
    var FADE_FRAMES = 14;
    var ROAM_IDLE_MIN = 600;       // 10s at 60fps
    var ROAM_IDLE_VARIANCE = 240;  // +0-4s noise
    var ROAM_MIN_INTERVAL = 1800;  // start-to-start, 30s at 60fps
    var ROAM_SPEED = 0.030;        // tiles/frame, ~1.4px/frame
    var ROAM_INSPECT_MIN = 90;
    var ROAM_INSPECT_VARIANCE = 60;
    var ROAM_PATHS = ['arc', 's-curve', 'loop', 'zigzag'];

    var _mode = 'auto';        // auto | show | hide
    var _discoveryHandlers = [];
    var _retreat = null;       // { frame, onDone }
    var _reaction = 0;         // discovery hop frames remaining
    var _bitmapCache = {};
    var _artCache = null;
    var _glowBitmaps = {};
    var _glitterBitmaps = {};
    var _moteBitmaps = {};
    var _shadowBitmap = null;
    var _activeSprite = null;
    var _lastRoamType = '';
    var _lastRoamPath = -1;
    var _lastIdleKind = '';   // 'roam' | 'loop', alternates
    var SEQUENCE_FRAMES = { hide: 150, show: 240, loop: 270 };
    // C1: preallocated scratch objects for hot per-frame helpers.
    var _offsetScratch = { x: 0, y: 0 };
    var _targetScratch = { x: 0, y: 0 };
    var _tentativeScratch = { x: 0, y: 0 };
    var _frameRectScratch = { x: 0, y: 0, w: 0, h: 0 };
    var _seqPointScratch = { x: 0, y: 0 };
    var _roamPointScratch = { x: 0, y: 0 };

    function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
    function easeOutCubic(t) { t = clamp(t, 0, 1); return 1 - Math.pow(1 - t, 3); }
    function easeInCubic(t) { t = clamp(t, 0, 1); return t * t * t; }

    function element() {
        return PixieCore.dominantElement() || 'none';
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
    // kind is 'sheet' (accepted 8x5), 'single', or 'legacy'.
    // Successful resolution is cached by desired sprite name;
    // bitmap identity/dimensions validate the cache each frame.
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
            var kind = null;
            if (bmp.width === CELL * SHEET_COLUMNS &&
                    bmp.height === CELL * SHEET_ROWS) {
                kind = 'sheet';
            } else if (bmp.width === CELL && bmp.height === CELL) {
                kind = 'single';
            } else if (bmp.width % 3 === 0 && bmp.height % 4 === 0) {
                kind = 'legacy';
            } else {
                kind = 'single';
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

    function frameRect(art, row, frame, out) {
        var bmp = art.bitmap;
        var r = out || _frameRectScratch;
        if (art.kind === 'sheet') {
            r.x = frame * CELL; r.y = row * CELL; r.w = CELL; r.h = CELL;
            return r;
        }
        if (art.kind === 'legacy') {
            var fw = bmp.width / 12;
            var fh = bmp.height / 8;
            if (bmp.width < 96 || bmp.height < 128) {
                fw = bmp.width / 3;
                fh = bmp.height / 4;
            }
            r.x = fw; r.y = 0; r.w = fw; r.h = fh;
            return r;
        }
        r.x = 0; r.y = 0; r.w = bmp.width; r.h = bmp.height;
        return r;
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

    function eventNote(ev) {
        var data = ev && ev.event ? ev.event() : null;
        return data && data.note ? String(data.note) : '';
    }

    function eventInspectable(ev) {
        if (!ev || ev._erased) return false;
        if (eventNote(ev).indexOf('$nocursor') >= 0) return false;
        var page = ev.page ? ev.page() : null;
        if (!page) return false;
        var image = page.image || {};
        // Invisible trigger/autorun helpers are not sights to inspect.
        return !!(image.characterName || image.tileId > 0);
    }

    function desiredVisible() {
        if (!PixieCore.isUnlocked()) return false;
        if (_retreat) return true;
        if (_activeSprite && _activeSprite._sequence) return true;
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
        this._offsetX = null;  // smoothed shoulder anchor offset
        this._offsetY = null;
        this._headingX = 0;    // smoothed travel heading (unit)
        this._headingY = 1;
        this._playerVelX = 0;
        this._playerVelY = 0;
        this._motionPrevPlayerX = null;
        this._motionPrevPlayerY = null;
        this._stretch = 0;
        this._stretchVel = 0;
        this._lean = 0;
        this._leanVel = 0;
        this._motionAccel = 0;
        this._turnAmount = 0;
        this._facing = 'south';
        this._opacity = 0;
        this._fadeT = 0;
        this._artName = '';
        this._artKind = '';
        this._ghostFrame = 0;
        this._trailTimer = 0;
        this._glitterTimer = 0;
        this._activeTrailCount = 0;
        this._activeGlitterCount = 0;
        this._mapId = -1;
        this._idleFrames = 0;
        this._idleThreshold = ROAM_IDLE_MIN +
            Math.floor(Math.random() * ROAM_IDLE_VARIANCE);
        this._roamCooldown = 0;
        this._roam = null;
        this._sequence = null;   // hide/show/loop choreography
        this._seqOpacity = 1;
        this._seqScale = 1;
        this._lastPlayerX = null;
        this._lastPlayerY = null;
        this._lastPlayerDir = 0;
        _activeSprite = this;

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
        this._elasticSprites = [this._body, this._ghost, this._fallback];

        this._trail = [];
        this._glitter = [];
        this._trailLayer = null;
    };

    Sprite_PixieMap.prototype.destroy = function(options) {
        if (this._fallback && this._fallback.bitmap &&
                this._fallback.bitmap._baseTexture &&
                typeof this._fallback.bitmap._baseTexture.destroy === 'function') {
            this._fallback.bitmap._baseTexture.destroy();
        }
        if (this._fallback) this._fallback.bitmap = null;
        if (_activeSprite === this) _activeSprite = null;
        if (Sprite.prototype.destroy) {
            return Sprite.prototype.destroy.call(this, options);
        }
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
        // Fixed glitter pool in world space, so motes keep
        // falling where they were shed while Pixie moves on.
        for (var g = 0; g < GLITTER_MAX; g++) {
            var mote = new Sprite();
            mote.anchor.x = 0.5;
            mote.anchor.y = 0.5;
            mote.blendMode = 1;
            mote.visible = false;
            mote._age = GLITTER_LIFE;
            mote._worldX = 0;
            mote._worldY = 0;
            mote._vx = 0;
            mote._vy = 0;
            mote._phase = 0;
            this._trailLayer.addChild(mote);
            this._glitter.push(mote);
        }
    };

    Sprite_PixieMap.prototype._desiredOffset = function(out) {
        var p = $gamePlayer;
        var dir = p.direction ? p.direction() : 2;
        var dx = 0, dy = 0;
        if (dir === 2) dy = 1;
        else if (dir === 8) dy = -1;
        else if (dir === 4) dx = -1;
        else if (dir === 6) dx = 1;
        // Behind facing, offset to one shoulder so Pixie stays
        // visible beside the player instead of under the sprite.
        var o = out || _offsetScratch;
        o.x = -dx * FOLLOW_BACK - dy * FOLLOW_SIDE;
        o.y = -dy * FOLLOW_BACK + dx * FOLLOW_SIDE - 0.25;
        return o;
    };

    Sprite_PixieMap.prototype._target = function(out) {
        var o = this._desiredOffset(_offsetScratch);
        var t = out || _targetScratch;
        t.x = $gamePlayer._realX + o.x;
        t.y = $gamePlayer._realY + o.y;
        return t;
    };

    // Tentative resting slot: the shoulder offset swings slowly
    // around the player on turns (arc, not teleport), and the slot
    // itself drifts a few pixels so Pixie never locks rigidly.
    Sprite_PixieMap.prototype._tentativeTarget = function(playerSpeed) {
        var desired = this._desiredOffset(_offsetScratch);
        if (this._offsetX === null) {
            this._offsetX = desired.x;
            this._offsetY = desired.y;
        }
        var rate = ANCHOR_SWING * (playerSpeed > 0.01 ? 1.35 : 0.8);
        this._offsetX += (desired.x - this._offsetX) * rate;
        this._offsetY += (desired.y - this._offsetY) * rate;
        var drift = playerSpeed > 0.01 ? 0.035 : 0.075;
        _tentativeScratch.x = $gamePlayer._realX + this._offsetX +
            Math.sin(this._tick * 0.011) * drift +
            Math.sin(this._tick * 0.0047 + 1.7) * drift * 0.6;
        _tentativeScratch.y = $gamePlayer._realY + this._offsetY +
            Math.cos(this._tick * 0.0093 + 0.6) * drift * 0.72;
        return _tentativeScratch;
    };

    Sprite_PixieMap.prototype._snapToTarget = function() {
        var t = this._target();
        this._worldX = t.x;
        this._worldY = t.y;
        this._velX = 0;
        this._velY = 0;
        var o = this._desiredOffset();
        this._offsetX = o.x;
        this._offsetY = o.y;
        this._playerVelX = 0;
        this._playerVelY = 0;
        this._motionPrevPlayerX = $gamePlayer._realX;
        this._motionPrevPlayerY = $gamePlayer._realY;
        this._stretch = 0;
        this._stretchVel = 0;
        this._lean = 0;
        this._leanVel = 0;
    };


    // Body-center pixel point for a root tile position. Root y
    // sits at (worldY + 1) tiles; the body center rides about
    // 50px above the root (hover + half sprite).
    Sprite_PixieMap.prototype._bodyCenterPx = function(rootX, rootY) {
        var tw = $gameMap.tileWidth();
        var th = $gameMap.tileHeight();
        return { x: (rootX + 0.5) * tw,
                 y: (rootY + 1) * th - 50 };
    };

    Sprite_PixieMap.prototype._actorCenterPx = function() {
        var tw = $gameMap.tileWidth();
        var th = $gameMap.tileHeight();
        return { x: ($gamePlayer._realX + 0.5) * tw,
                 y: ($gamePlayer._realY + 1) * th - 24 };
    };

    // Root tile position whose body center is the actor center.
    Sprite_PixieMap.prototype._actorRoot = function() {
        return { x: $gamePlayer._realX,
                 y: $gamePlayer._realY + 26 / $gameMap.tileHeight() };
    };

    Sprite_PixieMap.prototype._spawnSequencePreset = function(seq) {
        if (!window.ParticlePresets ||
                !ParticlePresets.spawn) return null;
        var follower = this._bodyCenterPx(seq.startX, seq.startY);
        var actor = this._actorCenterPx();
        var home = this._bodyCenterPx(seq.homeX, seq.homeY);
        return ParticlePresets.spawn('pixie_' + seq.kind,
            follower.x, follower.y, {
                space: 'world',
                element: element(),
                actorX: actor.x, actorY: actor.y,
                homeX: home.x, homeY: home.y
            });
    };

    // Start a hide/show/loop sequence. Sprite motion and the
    // matching particle preset share one clock (see
    // ParticlePresets spawnPixieMapSequence timelines).
    Sprite_PixieMap.prototype.startSequence = function(kind, onDone) {
        if (!PixieCore.isUnlocked() || this._sequence || _retreat ||
                this._worldX === null ||
                !SEQUENCE_FRAMES[kind]) return false;
        this._cancelRoam(true);
        var home = this._target();
        var actorRoot = this._actorRoot();
        var seq = {
            kind: kind,
            frame: 0,
            duration: SEQUENCE_FRAMES[kind],
            startX: this._worldX,
            startY: this._worldY,
            homeX: home.x,
            homeY: home.y,
            actorX: actorRoot.x,
            actorY: actorRoot.y,
            onDone: onDone || null,
            preset: null
        };
        if (kind === 'hide') {
            var awayX = seq.startX - seq.actorX;
            var awayY = seq.startY - seq.actorY;
            var awayLen = Math.sqrt(awayX * awayX +
                awayY * awayY) || 1;
            // Medium backtrack away from the player.
            seq.backX = seq.startX + awayX / awayLen * 1.15;
            seq.backY = seq.startY + awayY / awayLen * 0.85 - 0.2;
        } else if (kind === 'show') {
            this._worldX = seq.actorX;
            this._worldY = seq.actorY;
            seq.startX = seq.actorX;
            seq.startY = seq.actorY;
            this._seqOpacity = 0;
            this._seqScale = 0.4;
        } else { // loop
            seq.headX = seq.actorX;
            seq.headY = seq.actorY - 30 / $gameMap.tileHeight();
            seq.loopStart = Math.atan2(
                (seq.startY - seq.headY) / 0.5,
                (seq.startX - seq.headX) / (52 / $gameMap.tileWidth()));
        }
        this._velX = 0;
        this._velY = 0;
        this._sequence = seq;
        seq.preset = this._spawnSequencePreset(seq);
        return true;
    };

    Sprite_PixieMap.prototype._finishSequence = function() {
        var seq = this._sequence;
        if (!seq) return;
        this._sequence = null;
        this._seqOpacity = 1;
        this._seqScale = 1;
        this._velX = 0;
        this._velY = 0;
        if (seq.kind === 'hide') {
            _mode = 'hide';
            this._opacity = 0;
            this.visible = false;
        } else {
            if (seq.kind === 'show') _mode = 'show';
            var home = this._target();
            this._worldX = home.x;
            this._worldY = home.y;
        }
        this._idleFrames = 0;
        this._idleThreshold = ROAM_IDLE_MIN +
            Math.floor(Math.random() * ROAM_IDLE_VARIANCE);
        if (seq.onDone) seq.onDone();
    };

    // Interrupt a sequence into its resting state (map change,
    // player movement during loop, forced mode change).
    Sprite_PixieMap.prototype._cancelSequence = function() {
        if (!this._sequence) return;
        var seq = this._sequence;
        this._sequence = null;
        this._seqOpacity = 1;
        this._seqScale = 1;
        this._velX = 0;
        this._velY = 0;
        if (seq.kind === 'hide') {
            _mode = 'hide';
            this._opacity = 0;
            this.visible = false;
        } else {
            var home = this._target();
            this._worldX = home.x;
            this._worldY = home.y;
        }
    };

    Sprite_PixieMap.prototype._sequencePoint = function(seq) {
        var frame = seq.frame;
        var out = _seqPointScratch;
        function smooth(t) {
            t = clamp(t, 0, 1);
            return t * t * (3 - 2 * t);
        }
        if (seq.kind === 'hide') {
            if (frame < 28) {
                var e1 = 1 - Math.pow(1 - frame / 28, 3);
                out.x = seq.startX + (seq.backX - seq.startX) * e1;
                out.y = seq.startY + (seq.backY - seq.startY) * e1 -
                    Math.sin(frame / 28 * Math.PI) * 0.12;
                return out;
            }
            if (frame < 48) {
                var t2 = (frame - 28) / 20;
                var e2 = Math.pow(t2, 2.4); // slingshot snap
                out.x = seq.backX + (seq.actorX - seq.backX) * e2;
                out.y = seq.backY + (seq.actorY - seq.backY) * e2 -
                    Math.sin(t2 * Math.PI) * 0.38;
                return out;
            }
            out.x = seq.actorX; out.y = seq.actorY;
            return out;
        }
        if (seq.kind === 'show') {
            if (frame < 72) {
                out.x = seq.actorX; out.y = seq.actorY;
                return out;
            }
            var t = clamp((frame - 72) / 168, 0, 1);
            var rx = 122 / $gameMap.tileWidth();
            var ry = 68 / $gameMap.tileHeight();
            var homeAngle = Math.atan2(
                (seq.homeY - seq.actorY) / ry,
                (seq.homeX - seq.actorX) / rx);
            var angleEase = smooth(t);
            var ang = homeAngle - Math.PI * 2.5 * (1 - angleEase);
            var radius = t < 0.38 ? smooth(t / 0.38) :
                1 - smooth((t - 0.38) / 0.62) * 0.18;
            var sx = seq.actorX + Math.cos(ang) * rx * radius;
            var sy = seq.actorY + Math.sin(ang) * ry * radius;
            if (t < 0.78) { out.x = sx; out.y = sy; return out; }
            var homeEase = smooth((t - 0.78) / 0.22);
            out.x = sx + (seq.homeX - sx) * homeEase;
            out.y = sy + (seq.homeY - sy) * homeEase;
            return out;
        }
        // loop: approach, three head circles, settle home.
        var lrx = 52 / $gameMap.tileWidth();
        var lry = 24 / $gameMap.tileHeight();
        if (frame < 36) {
            var e6 = smooth(frame / 36);
            out.x = seq.startX + (seq.headX +
                Math.cos(seq.loopStart) * lrx - seq.startX) * e6;
            out.y = seq.startY + (seq.headY +
                Math.sin(seq.loopStart) * lry - seq.startY) * e6;
            return out;
        }
        if (frame < 216) {
            var lang = seq.loopStart + (frame - 36) / 180 * Math.PI * 6;
            out.x = seq.headX + Math.cos(lang) * lrx;
            out.y = seq.headY + Math.sin(lang) * lry;
            return out;
        }
        var e7 = smooth((frame - 216) / 54);
        var lex = seq.headX + Math.cos(seq.loopStart) * lrx;
        var ley = seq.headY + Math.sin(seq.loopStart) * lry;
        out.x = lex + (seq.homeX - lex) * e7;
        out.y = ley + (seq.homeY - ley) * e7 -
            Math.sin(e7 * Math.PI) * 0.25;
        return out;
    };

    Sprite_PixieMap.prototype._updateSequence = function() {
        var seq = this._sequence;
        if (!seq) return false;
        seq.frame++;
        var prevX = this._worldX, prevY = this._worldY;
        var point = this._sequencePoint(seq);
        this._worldX = point.x;
        this._worldY = point.y;
        this._velX = this._worldX - prevX;
        this._velY = this._worldY - prevY;
        var speed = Math.sqrt(this._velX * this._velX +
            this._velY * this._velY);
        if (speed > 0.004) {
            this._headingX = this._velX / speed;
            this._headingY = this._velY / speed;
            this._updateFacing();
        }
        this._motionAccel = speed * 0.35;
        this._turnAmount = seq.kind === 'loop' ? 0.05 : 0.02;
        if (seq.kind === 'hide') {
            // Body collapses into the mote explosion at 48f.
            if (seq.frame < 42) {
                this._seqOpacity = 1;
                this._seqScale = 1;
            } else if (seq.frame < 60) {
                var ht = (seq.frame - 42) / 18;
                this._seqOpacity = 1 - ht;
                this._seqScale = 1 - ht * 0.75;
            } else {
                this._seqOpacity = 0;
                this._seqScale = 0.25;
            }
        } else if (seq.kind === 'show') {
            if (seq.frame < 72) {
                this._seqOpacity = 0;
                this._seqScale = 0.4;
            } else if (seq.frame < 92) {
                var st = (seq.frame - 72) / 20;
                this._seqOpacity = st;
                this._seqScale = 0.4 +
                    Math.sin(st * Math.PI * 0.5) * 0.75;
            } else {
                this._seqOpacity = 1;
                this._seqScale = 1 +
                    Math.max(0, 1 - (seq.frame - 92) / 28) * 0.12;
            }
        } else {
            this._seqOpacity = 1;
            this._seqScale = 1;
        }
        if (seq.frame >= seq.duration) this._finishSequence();
        return true;
    };

    Sprite_PixieMap.prototype._cancelRoam = function(resetIdle) {
        this._roam = null;
        if (resetIdle) {
            this._idleFrames = 0;
            this._idleThreshold = ROAM_IDLE_MIN +
                Math.floor(Math.random() * ROAM_IDLE_VARIANCE);
        }
    };

    Sprite_PixieMap.prototype._emptyTileTarget = function() {
        var px = Math.round($gamePlayer._realX);
        var py = Math.round($gamePlayer._realY);
        var candidates = [];
        for (var dy = -4; dy <= 4; dy++) {
            for (var dx = -4; dx <= 4; dx++) {
                var dist = Math.sqrt(dx * dx + dy * dy);
                if (dist < 2 || dist > 4.25) continue;
                var x = px + dx, y = py + dy;
                if (!$gameMap.isValid(x, y)) continue;
                if ($gameMap.eventsXy(x, y).length > 0) continue;
                var passable = $gameMap.isPassable(x, y, 2) ||
                    $gameMap.isPassable(x, y, 4) ||
                    $gameMap.isPassable(x, y, 6) ||
                    $gameMap.isPassable(x, y, 8);
                if (!passable) continue;
                candidates.push({ x: x, y: y - 0.12, tileX: x, tileY: y,
                    focusX: x, focusY: y, dist: dist });
            }
        }
        if (!candidates.length) return null;
        return candidates[Math.floor(Math.random() * candidates.length)];
    };

    Sprite_PixieMap.prototype._eventTarget = function() {
        var events = $gameMap.events ? $gameMap.events() : [];
        var candidates = [];
        for (var i = 0; i < events.length; i++) {
            var ev = events[i];
            if (!eventInspectable(ev)) continue;
            var dx = ev._realX - $gamePlayer._realX;
            var dy = ev._realY - $gamePlayer._realY;
            var dist = Math.sqrt(dx * dx + dy * dy);
            if (dist < 1.2 || dist > 5.25) continue;
            candidates.push({ event: ev, dist: dist });
        }
        if (!candidates.length) return null;
        candidates.sort(function(a, b) { return a.dist - b.dist; });
        // Prefer nearby sights without always choosing the nearest.
        var pool = candidates.slice(0, Math.min(4, candidates.length));
        var chosen = pool[Math.floor(Math.random() * pool.length)];
        return this._eventHoverPoint(chosen.event);
    };

    Sprite_PixieMap.prototype._eventHoverPoint = function(ev) {
        // Hover on the player-facing side, clear of the event sprite.
        var dx = $gamePlayer._realX - ev._realX;
        var dy = $gamePlayer._realY - ev._realY;
        var len = Math.sqrt(dx * dx + dy * dy) || 1;
        return {
            x: ev._realX + dx / len * 0.62,
            y: ev._realY + dy / len * 0.42 - 0.38,
            focusX: ev._realX,
            focusY: ev._realY,
            event: ev,
            eventId: ev.eventId ? ev.eventId() : 0
        };
    };

    Sprite_PixieMap.prototype._roamWaypoints = function(from, to, path) {
        var dx = to.x - from.x, dy = to.y - from.y;
        var len = Math.sqrt(dx * dx + dy * dy) || 1;
        var px = -dy / len, py = dx / len;
        var side = Math.random() < 0.5 ? -1 : 1;
        function point(t, offset) {
            return { x: from.x + dx * t + px * offset * side,
                     y: from.y + dy * t + py * offset * side };
        }
        var points;
        if (path === 1) {          // S-curve
            points = [point(0.32, 0.55), point(0.68, -0.55)];
        } else if (path === 2) {   // loose loop / overshoot arc
            points = [point(0.28, 0.85), point(0.62, 0.95),
                      point(0.92, 0.28)];
        } else if (path === 3) {   // gentle zigzag
            points = [point(0.25, 0.45), point(0.5, -0.45),
                      point(0.75, 0.35)];
        } else {                   // arc
            points = [point(0.5, 0.72)];
        }
        points.push({ x: to.x, y: to.y });
        return points;
    };

    Sprite_PixieMap.prototype.startRoam = function(type) {
        if (!desiredVisible() || _retreat || _reaction > 0 ||
                this._sequence || this._worldX === null) return false;
        var empty = null, event = null;
        if (type !== 'event') empty = this._emptyTileTarget();
        if (type !== 'empty') event = this._eventTarget();
        var chosenType = type;
        if (type !== 'empty' && type !== 'event') {
            if (empty && event) {
                // Alternate when possible so both curiosities show.
                if (_lastRoamType === 'empty') chosenType = 'event';
                else if (_lastRoamType === 'event') chosenType = 'empty';
                else chosenType = Math.random() < 0.55 ? 'event' : 'empty';
            } else {
                chosenType = event ? 'event' : 'empty';
            }
        }
        var target = chosenType === 'event' ? event : empty;
        if (!target) {
            target = event || empty;
            chosenType = event ? 'event' : 'empty';
        }
        if (!target) return false;
        var path = Math.floor(Math.random() * ROAM_PATHS.length);
        if (path === _lastRoamPath) path = (path + 1) % ROAM_PATHS.length;
        _lastRoamPath = path;
        _lastRoamType = chosenType;
        this._roam = {
            type: chosenType,
            phase: 'out',
            path: ROAM_PATHS[path],
            pathIndex: path,
            target: target,
            waypoints: this._roamWaypoints(
                { x: this._worldX, y: this._worldY }, target, path),
            waypoint: 0,
            inspectFrames: ROAM_INSPECT_MIN +
                Math.floor(Math.random() * ROAM_INSPECT_VARIANCE),
            inspectTick: 0,
            frames: 0
        };
        this._idleFrames = 0;
        this._roamCooldown = ROAM_MIN_INTERVAL;
        return true;
    };

    // Momentum steering: velocity direction rotates toward the
    // desired direction at a capped rate (wide arcs at speed,
    // tighter when slow) and speed changes under separate gentle
    // acceleration / slower deceleration caps. Returns nothing;
    // records accel/turn for elastic stretch.
    Sprite_PixieMap.prototype._steerVelocity = function(
            desiredX, desiredY, accel, decel, turnRate) {
        var speed = Math.sqrt(this._velX * this._velX +
            this._velY * this._velY);
        var desiredSpeed = Math.sqrt(desiredX * desiredX +
            desiredY * desiredY);
        var oldSpeed = speed;
        var alignment = 1;
        this._turnAmount = 0;
        if (desiredSpeed > 0.0001) {
            var targetAngle = Math.atan2(desiredY, desiredX);
            if (speed > 0.0001) {
                var angle = Math.atan2(this._velY, this._velX);
                var diff = targetAngle - angle;
                while (diff > Math.PI) diff -= Math.PI * 2;
                while (diff < -Math.PI) diff += Math.PI * 2;
                alignment = Math.cos(diff);
                // Faster travel turns wider; near-hover can pivot.
                var maxTurn = turnRate *
                    clamp(0.055 / Math.max(speed, 0.02), 0.55, 2.2);
                var turn = clamp(diff, -maxTurn, maxTurn);
                angle += turn;
                this._turnAmount = Math.abs(turn);
                this._velX = Math.cos(angle) * speed;
                this._velY = Math.sin(angle) * speed;
            } else {
                this._velX = desiredX / desiredSpeed * 0.0001;
                this._velY = desiredY / desiredSpeed * 0.0001;
                speed = 0.0001;
            }
        }
        // Brake into turns: thrusting at full speed while the
        // heading is still swinging wide would slingshot Pixie
        // into a growing orbit instead of an arc back.
        var effectiveSpeed = desiredSpeed;
        if (speed > 0.012) {
            effectiveSpeed = desiredSpeed * (alignment < 0 ? 0.20 :
                0.45 + 0.55 * alignment);
        }
        var rate = effectiveSpeed > speed ? accel : decel;
        var newSpeed = speed + clamp(effectiveSpeed - speed, -rate, rate);
        if (newSpeed < 0.0001) {
            this._velX = 0;
            this._velY = 0;
        } else if (speed > 0.0001) {
            var scale = newSpeed / speed;
            this._velX *= scale;
            this._velY *= scale;
        }
        this._motionAccel = Math.abs(newSpeed - oldSpeed);
        var finalSpeed = Math.sqrt(this._velX * this._velX +
            this._velY * this._velY);
        if (finalSpeed > 0.004) {
            // Heading trails velocity, so facing changes lag turns.
            var hx = this._headingX + (this._velX / finalSpeed -
                this._headingX) * 0.045;
            var hy = this._headingY + (this._velY / finalSpeed -
                this._headingY) * 0.045;
            var hLen = Math.sqrt(hx * hx + hy * hy) || 1;
            this._headingX = hx / hLen;
            this._headingY = hy / hLen;
            this._updateFacing();
        }
    };

    // Facing hysteresis: the current axis holds until the other
    // clearly dominates, preventing diagonal flicker mid-arc.
    Sprite_PixieMap.prototype._updateFacing = function() {
        var ax = Math.abs(this._headingX);
        var ay = Math.abs(this._headingY);
        var horizontal = this._facing === 'west' ||
            this._facing === 'east';
        if (horizontal && ay > ax * 1.35) {
            this._facing = this._headingY < 0 ? 'north' : 'south';
        } else if (!horizontal && ax > ay * 1.35) {
            this._facing = this._headingX < 0 ? 'west' : 'east';
        } else if (horizontal && ax > 0.2) {
            this._facing = this._headingX < 0 ? 'west' : 'east';
        } else if (!horizontal && ay > 0.2) {
            this._facing = this._headingY < 0 ? 'north' : 'south';
        }
    };

    Sprite_PixieMap.prototype._steerTo = function(point, speedScale) {
        var dx = point.x - this._worldX;
        var dy = point.y - this._worldY;
        var dist = Math.sqrt(dx * dx + dy * dy);
        // Long braking curve: speed eases down well before arrival.
        var speed = ROAM_SPEED * (speedScale || 1) *
            (1 - Math.exp(-dist / 0.72));
        if (dist > 0.16) speed = Math.max(speed, 0.007);
        var desiredX = dist > 0.001 ? dx / dist * speed : 0;
        var desiredY = dist > 0.001 ? dy / dist * speed : 0;
        this._steerVelocity(desiredX, desiredY,
            0.0011, 0.0014, 0.042);
        this._worldX += this._velX;
        this._worldY += this._velY;
        return dist;
    };

    Sprite_PixieMap.prototype._faceToward = function(x, y) {
        // Inspect focus only nudges heading; facing follows with lag.
        var dx = x - this._worldX, dy = y - this._worldY;
        var len = Math.sqrt(dx * dx + dy * dy);
        if (len < 0.01) return;
        var hx = this._headingX + (dx / len - this._headingX) * 0.03;
        var hy = this._headingY + (dy / len - this._headingY) * 0.03;
        var hLen = Math.sqrt(hx * hx + hy * hy) || 1;
        this._headingX = hx / hLen;
        this._headingY = hy / hLen;
        this._updateFacing();
    };

    Sprite_PixieMap.prototype._updateRoam = function() {
        var roam = this._roam;
        if (!roam) return false;
        roam.frames++;
        if (roam.type === 'event') {
            if (!eventInspectable(roam.target.event)) {
                this._cancelRoam(true);
                return false;
            }
            var hover = this._eventHoverPoint(roam.target.event);
            roam.target.x = hover.x;
            roam.target.y = hover.y;
            roam.target.focusX = hover.focusX;
            roam.target.focusY = hover.focusY;
            if (roam.phase === 'out') {
                var last = roam.waypoints[roam.waypoints.length - 1];
                last.x = hover.x;
                last.y = hover.y;
            }
        }
        if (roam.phase === 'inspect') {
            roam.inspectTick++;
            var orbit = roam.inspectTick * 0.045;
            _roamPointScratch.x = roam.target.x + Math.cos(orbit) * 0.13;
            _roamPointScratch.y = roam.target.y + Math.sin(orbit) * 0.07;
            this._steerTo(_roamPointScratch, 0.42);
            this._faceToward(roam.target.focusX, roam.target.focusY);
            if (roam.inspectTick >= roam.inspectFrames) {
                var home = this._target();
                var returnPath = (roam.pathIndex + 1 +
                    Math.floor(Math.random() * (ROAM_PATHS.length - 1))) %
                    ROAM_PATHS.length;
                roam.phase = 'return';
                roam.returnPath = ROAM_PATHS[returnPath];
                roam.waypoints = this._roamWaypoints(
                    { x: this._worldX, y: this._worldY }, home, returnPath);
                roam.waypoint = 0;
            }
            return true;
        }
        var waypoint = roam.waypoints[roam.waypoint];
        if (!waypoint) {
            if (roam.phase === 'out') {
                roam.phase = 'inspect';
                roam.inspectTick = 0;
            } else {
                this._roam = null;
                this._idleFrames = 0;
                this._idleThreshold = ROAM_IDLE_MIN +
                    Math.floor(Math.random() * ROAM_IDLE_VARIANCE);
            }
            return true;
        }
        var dist = this._steerTo(waypoint, roam.phase === 'return' ? 1.12 : 1);
        var isFinal = roam.waypoint === roam.waypoints.length - 1;
        // Generous acceptance rounds waypoint corners into arcs.
        if (dist < (isFinal ? 0.17 : 0.34)) roam.waypoint++;
        return true;
    };

    Sprite_PixieMap.prototype._updateIdleRoam = function(want) {
        var p = $gamePlayer;
        var moved = this._lastPlayerX !== null &&
            (Math.abs(p._realX - this._lastPlayerX) > 0.001 ||
             Math.abs(p._realY - this._lastPlayerY) > 0.001);
        var turned = this._lastPlayerDir !== 0 &&
            p.direction && p.direction() !== this._lastPlayerDir;
        this._lastPlayerX = p._realX;
        this._lastPlayerY = p._realY;
        this._lastPlayerDir = p.direction ? p.direction() : 0;
        if (this._roamCooldown > 0) this._roamCooldown--;
        if (this._sequence) {
            // Loop is idle play: input/event interrupts it.
            // Hide/show are scripted and run to completion.
            if (this._sequence.kind === 'loop' &&
                    (moved || turned || !want || _retreat ||
                     _reaction > 0 ||
                     ($gameMap.isEventRunning &&
                      $gameMap.isEventRunning()))) {
                this._cancelSequence();
                this._cancelRoam(true);
            }
            return;
        }
        if (!want || _retreat || _reaction > 0 ||
                ($gameMap.isEventRunning && $gameMap.isEventRunning()) ||
                (typeof $gameMessage !== 'undefined' && $gameMessage &&
                 $gameMessage.isBusy && $gameMessage.isBusy())) {
            this._cancelRoam(true);
            return;
        }
        if (moved || turned) {
            // Input interrupts roaming immediately into normal follow.
            this._cancelRoam(true);
            return;
        }
        if (this._roam) return;
        if (this._idleFrames < this._idleThreshold) {
            this._idleFrames++;
        }
        if (this._roamCooldown <= 0 &&
                this._idleFrames >= this._idleThreshold) {
            // Roam or loop, alternating when possible; either
            // start resets the shared 30s start-to-start gate.
            var preferLoop = _lastIdleKind === 'roam' ||
                (_lastIdleKind !== 'loop' && Math.random() < 0.5);
            var started = false;
            if (preferLoop) {
                started = this.startSequence('loop');
                if (started) {
                    _lastIdleKind = 'loop';
                    this._roamCooldown = ROAM_MIN_INTERVAL;
                } else {
                    started = this.startRoam();
                    if (started) _lastIdleKind = 'roam';
                }
            } else {
                started = this.startRoam();
                if (started) {
                    _lastIdleKind = 'roam';
                } else if (this.startSequence('loop')) {
                    _lastIdleKind = 'loop';
                    this._roamCooldown = ROAM_MIN_INTERVAL;
                    started = true;
                }
            }
            if (!started) {
                // No suitable sight: retry after a shorter pause.
                this._idleFrames = Math.max(0, this._idleThreshold - 240);
            }
        }
    };

    Sprite_PixieMap.prototype._updateMotion = function() {
        var mapId = ($gameMap && $gameMap.mapId) ? $gameMap.mapId() : -1;
        var t = this._target();
        if (this._worldX === null || mapId !== this._mapId ||
                Math.abs(t.x - this._worldX) > SNAP_TILES ||
                Math.abs(t.y - this._worldY) > SNAP_TILES) {
            this._mapId = mapId;
            this._cancelSequence();
            this._cancelRoam(true);
            this._snapToTarget();
            return;
        }
        this._mapId = mapId;
        // Smoothed player velocity: partial feed-forward keeps Pixie
        // trailing smoothly instead of chasing a jumping slot.
        if (this._motionPrevPlayerX !== null) {
            var pvx = $gamePlayer._realX - this._motionPrevPlayerX;
            var pvy = $gamePlayer._realY - this._motionPrevPlayerY;
            if (Math.abs(pvx) > 1 || Math.abs(pvy) > 1) {
                pvx = 0; pvy = 0;
            }
            this._playerVelX += (pvx - this._playerVelX) * 0.10;
            this._playerVelY += (pvy - this._playerVelY) * 0.10;
        }
        this._motionPrevPlayerX = $gamePlayer._realX;
        this._motionPrevPlayerY = $gamePlayer._realY;
        if (this._updateSequence()) return;
        if (this._updateRoam()) return;

        var playerSpeed = Math.sqrt(this._playerVelX * this._playerVelX +
            this._playerVelY * this._playerVelY);
        var slot = this._tentativeTarget(playerSpeed);
        var dx = slot.x - this._worldX;
        var dy = slot.y - this._worldY;
        var dist = Math.sqrt(dx * dx + dy * dy);
        // Desired speed rises gently with distance (lag while the
        // player moves), then brakes over a long radius so stopping
        // is a slow glide into the slot, with momentum overshoot
        // absorbed by the elastic settle below.
        var maxSpeed = FOLLOW_MAX_SPEED *
            (1 + clamp((dist - 1.4) * 0.22, 0, 0.45));
        var desiredSpeed = maxSpeed *
            (1 - Math.exp(-dist / FOLLOW_BRAKE_RADIUS));
        var desiredX = 0, desiredY = 0;
        if (dist > 0.001) {
            desiredX = dx / dist * desiredSpeed;
            desiredY = dy / dist * desiredSpeed;
        }
        desiredX += this._playerVelX * 0.38;
        desiredY += this._playerVelY * 0.38;
        var desiredLen = Math.sqrt(desiredX * desiredX +
            desiredY * desiredY);
        if (desiredLen > maxSpeed) {
            desiredX *= maxSpeed / desiredLen;
            desiredY *= maxSpeed / desiredLen;
        }
        if (playerSpeed < 0.004 && dist < 0.30) {
            // Elastic settle: weak spring lets Pixie drift past the
            // tentative slot and ease back instead of parking dead.
            desiredX = dx * 0.045;
            desiredY = dy * 0.045;
        }
        this._steerVelocity(desiredX, desiredY,
            FOLLOW_ACCEL, FOLLOW_DECEL, FOLLOW_TURN);
        this._worldX += this._velX;
        this._worldY += this._velY;
    };

    // Elastic body language: stretch along travel, squash across,
    // lean into lateral motion/turns. Both run on under-damped
    // springs so changes overshoot slightly and settle.
    Sprite_PixieMap.prototype._updateElastic = function() {
        var speed = Math.sqrt(this._velX * this._velX +
            this._velY * this._velY);
        var targetStretch = clamp(speed * 1.15 +
            this._motionAccel * 26 + this._turnAmount * 0.55, 0, 0.17);
        this._stretchVel += (targetStretch - this._stretch) * 0.055;
        this._stretchVel *= 0.80;
        this._stretch += this._stretchVel;
        var targetLean = clamp(this._velX * 1.55, -0.17, 0.17);
        this._leanVel += (targetLean - this._lean) * 0.045;
        this._leanVel *= 0.82;
        this._lean += this._leanVel;
        var stretch = clamp(this._stretch, -0.05, 0.20);
        var sx, sy;
        if (Math.abs(this._velX) >= Math.abs(this._velY)) {
            sx = 1 + stretch;
            sy = 1 - stretch * 0.55;
        } else {
            sx = 1 - stretch * 0.55;
            sy = 1 + stretch;
        }
        var sprites = this._elasticSprites;
        for (var i = 0; i < sprites.length; i++) {
            var sp = sprites[i];
            var sx2 = sx * this._seqScale;
            var sy2 = sy * this._seqScale;
            if (sp.scale.x !== sx2) sp.scale.x = sx2;
            if (sp.scale.y !== sy2) sp.scale.y = sy2;
            if (sp.rotation !== this._lean) sp.rotation = this._lean;
        }
        var shSx = 0.5 * (1 + stretch * 0.55) * this._seqScale;
        var shSy = 0.5 * (1 - stretch * 0.20) * this._seqScale;
        if (this._shadow.scale.x !== shSx) this._shadow.scale.x = shSx;
        if (this._shadow.scale.y !== shSy) this._shadow.scale.y = shSy;
        return stretch;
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
            this._activeTrailCount++;
            return;
        }
    };

    Sprite_PixieMap.prototype._updateTrail = function(visible, el) {
        var tw = $gameMap.tileWidth();
        var th = $gameMap.tileHeight();
        var speed = Math.sqrt(this._velX * this._velX +
            this._velY * this._velY);
        if (this._trailTimer > 0) this._trailTimer--;
        var inspecting = !!(this._roam &&
            this._roam.phase === 'inspect');
        var sequencing = !!(this._sequence &&
            this._seqOpacity > 0.2);
        if (visible && this._opacity > 160 && this._trailTimer <= 0 &&
                (speed > 0.008 || _reaction > 0 || inspecting ||
                 sequencing)) {
            this._spawnTrail(el);
            this._trailTimer = _reaction > 0 ? 2 :
                (inspecting || sequencing ? 5 : 4);
        }
        // C3: skip full pool scan when no trail motes are alive.
        if (this._activeTrailCount <= 0) return;
        for (var i = 0; i < this._trail.length; i++) {
            var s = this._trail[i];
            if (s._life <= 0) { if (s.visible) s.visible = false; continue; }
            s._life--;
            if (s._life <= 0) {
                if (s.visible) s.visible = false;
                this._activeTrailCount = Math.max(0, this._activeTrailCount - 1);
                continue;
            }
            var rate = s._life / TRAIL_LIFE;
            var sx = Math.round($gameMap.adjustX(s._worldX) * tw + tw / 2);
            var sy = Math.round($gameMap.adjustY(s._worldY) * th + th);
            var op = Math.round(150 * rate * (this._opacity / 255));
            var scale = 0.5 + rate * 0.9;
            if (s.x !== sx) s.x = sx;
            if (s.y !== sy) s.y = sy;
            if (s.opacity !== op) s.opacity = op;
            if (s.scale.x !== scale) s.scale.x = scale;
            if (s.scale.y !== scale) s.scale.y = scale;
            if (!s.visible) s.visible = true;
        }
    };

    Sprite_PixieMap.prototype._spawnGlitter = function(el, bodyY) {
        var tw = $gameMap.tileWidth();
        var th = $gameMap.tileHeight();
        for (var i = 0; i < this._glitter.length; i++) {
            var s = this._glitter[i];
            if (s._age < GLITTER_LIFE) continue;
            var side = Math.random() < 0.5 ? -1 : 1;
            var offsetX = side * (3 + Math.random() * 10);
            s.bitmap = glitterBitmap(el);
            s._age = 0;
            s._worldX = this._worldX + offsetX / tw;
            s._worldY = this._worldY +
                (bodyY - 14 + (Math.random() - 0.5) * 14) / th;
            s._vx = side * (0.10 + Math.random() * 0.18);
            s._vy = 0.34 + Math.random() * 0.20;
            s._phase = Math.random() * Math.PI * 2;
            s.visible = true;
            this._activeGlitterCount++;
            return;
        }
    };

    // Glitter emission never pauses for hide/show/loop: it is
    // shed whenever Pixie herself is materially visible, and
    // existing motes always finish their 45f fall.
    Sprite_PixieMap.prototype._updateGlitter = function(el, bodyY) {
        if (this._glitterTimer > 0) this._glitterTimer--;
        if (this.visible && this._opacity > 32 &&
                this._glitterTimer <= 0) {
            this._spawnGlitter(el, bodyY);
            this._glitterTimer = GLITTER_INTERVAL;
        }
        // C3: skip full pool scan when no glitter motes are alive.
        if (this._activeGlitterCount <= 0) return;
        var tw = $gameMap.tileWidth();
        var th = $gameMap.tileHeight();
        for (var i = 0; i < this._glitter.length; i++) {
            var s = this._glitter[i];
            if (s._age >= GLITTER_LIFE) { if (s.visible) s.visible = false; continue; }
            s._age++;
            var age = s._age;
            if (age >= GLITTER_LIFE) {
                if (s.visible) s.visible = false;
                this._activeGlitterCount = Math.max(0, this._activeGlitterCount - 1);
                continue;
            }
            var fadeIn = clamp(age / 6, 0, 1);
            var fadeOut = clamp((GLITTER_LIFE - age) / 15, 0, 1);
            var twinkle = 0.72 + 0.28 *
                Math.sin(age * 0.85 + s._phase);
            var gx = Math.round($gameMap.adjustX(s._worldX) * tw +
                tw / 2 + s._vx * age +
                Math.sin(age * 0.18 + s._phase) * 2.2);
            var gy = Math.round($gameMap.adjustY(s._worldY) * th + th +
                s._vy * age + age * age * 0.0035);
            var gop = Math.round(235 * fadeIn * fadeOut * twinkle *
                (this._opacity / 255));
            if (s.x !== gx) s.x = gx;
            if (s.y !== gy) s.y = gy;
            if (s.opacity !== gop) s.opacity = gop;
            if (!s.visible) s.visible = true;
        }
    };

    Sprite_PixieMap.prototype._applyArt = function(el, row, frame) {
        var art = resolveArt();
        if (!art) {
            if (this._body.visible) this._body.visible = false;
            if (this._ghost.visible) this._ghost.visible = false;
            if (!this._fallback.visible) this._fallback.visible = true;
            // C4: redraw procedural fallback only when element, facing,
            // or quantized wing-flap step changes.
            var flapBucket = Math.round(Math.sin(this._tick * 0.55) * 12);
            if (this._procEl !== el || this._procFacing !== this._facing ||
                    this._procFlap !== flapBucket) {
                this._procEl = el;
                this._procFacing = this._facing;
                this._procFlap = flapBucket;
                drawProcedural(this._fallback.bitmap, el,
                    this._facing, frame, this._tick);
            }
            this._artName = '';
            return;
        }
        if (this._fallback.visible) this._fallback.visible = false;
        var rect = frameRect(art, row, frame, _frameRectScratch);
        if (art.name !== this._artName && this._body.bitmap) {
            // Crossfade: previous art ghosts out under new art.
            this._ghost.bitmap = this._body.bitmap;
            this._ghost.setFrame(this._body._frame.x, this._body._frame.y,
                this._body._frame.width, this._body._frame.height);
            this._ghost.scale.x = this._body.scale.x;
            this._ghost.scale.y = this._body.scale.y;
            this._ghostFrame = FADE_FRAMES;
            if (!this._ghost.visible) this._ghost.visible = true;
        }
        this._artName = art.name;
        this._artKind = art.kind;
        if (this._body.bitmap !== art.bitmap) this._body.bitmap = art.bitmap;
        var bf = this._body._frame;
        if (!bf || bf.x !== rect.x || bf.y !== rect.y ||
                bf.width !== rect.w || bf.height !== rect.h) {
            this._body.setFrame(rect.x, rect.y, rect.w, rect.h);
        }
        if (!this._body.visible) this._body.visible = true;
        if (this._ghostFrame > 0) {
            this._ghostFrame--;
            var gop = Math.round(255 * this._ghostFrame / FADE_FRAMES);
            if (this._ghost.opacity !== gop) this._ghost.opacity = gop;
            var gvis = this._ghostFrame > 0;
            if (this._ghost.visible !== gvis) this._ghost.visible = gvis;
        } else if (this._ghost.visible) {
            this._ghost.visible = false;
        }
    };

    Sprite_PixieMap.prototype.update = function() {
        // C1: owned children carry no update logic; skip core forEach closure.
        if (typeof $gamePlayer === 'undefined' || !$gamePlayer ||
                typeof $gameMap === 'undefined' || !$gameMap) {
            if (this.visible) this.visible = false;
            return;
        }
        this._tick++;
        var el = element();
        var want = desiredVisible();
        // S1/S20/A4: ease-out fade in, ease-in fade out.
        var stepT = 1 / FADE_FRAMES;
        if (want && this._fadeT < 1) {
            this._fadeT = clamp(this._fadeT + stepT, 0, 1);
            this._opacity = 255 * easeOutCubic(this._fadeT);
        } else if (!want && this._fadeT > 0) {
            this._fadeT = clamp(this._fadeT - stepT, 0, 1);
            this._opacity = 255 * (1 - easeInCubic(1 - this._fadeT));
        }
        var vis = this._opacity > 0;
        if (this.visible !== vis) this.visible = vis;
        if (!vis) {
            this._cancelRoam(true);
            if (this._activeTrailCount > 0) this._updateTrail(false, el);
            if (this._activeGlitterCount > 0) this._updateGlitter(el, -HOVER_Y);
            return;
        }
        this._updateIdleRoam(want);
        this._updateMotion();

        var tw = $gameMap.tileWidth();
        var th = $gameMap.tileHeight();
        var rx = Math.round($gameMap.adjustX(this._worldX) * tw + tw / 2);
        var ry = Math.round($gameMap.adjustY(this._worldY) * th + th);
        if (this.x !== rx) this.x = rx;
        if (this.y !== ry) this.y = ry;

        var bob = Math.sin(this._tick * 0.075) * 3;
        var rise = 0;
        var row = ROWS[this._facing];
        if (_reaction > 0) {
            _reaction--;
            rise = Math.sin((48 - _reaction) / 48 * Math.PI) * 14;
        }
        if (_retreat) {
            _retreat.frame++;
            row = ROWS.battle;
            rise = _retreat.frame * 1.6;
            this._opacity = clamp(255 -
                _retreat.frame * (255 / 60), 0, 255);
            this._fadeT = this._opacity / 255;
            if (_retreat.frame >= 60) {
                var done = _retreat.onDone;
                _retreat = null;
                _mode = 'hide';
                this._opacity = 0;
                this._fadeT = 0;
                if (this.visible) this.visible = false;
                if (done) done();
                return;
            }
        }
        var bodyY = -HOVER_Y + bob - rise;
        var frame = Math.floor((this._tick % FRAME_CYCLE) *
            FRAME_COUNT / FRAME_CYCLE);
        this._applyArt(el, row, frame);
        var stretch = this._updateElastic();
        if (this._body.y !== bodyY) this._body.y = bodyY;
        if (this._ghost.y !== bodyY) this._ghost.y = bodyY;
        var fbY = bodyY + 22;
        if (this._fallback.y !== fbY) this._fallback.y = fbY;
        var op = Math.round(this._opacity);
        if (this.opacity !== op) this.opacity = op;
        var seqOp = Math.round(255 * this._seqOpacity);
        if (this._body.opacity !== seqOp) this._body.opacity = seqOp;
        if (this._fallback.opacity !== seqOp) this._fallback.opacity = seqOp;
        var shOp = Math.round(clamp(150 - rise * 1.2 - bob * 4, 40, 170) *
            this._seqOpacity);
        if (this._shadow.opacity !== shOp) this._shadow.opacity = shOp;
        var glowBmp = glowBitmap(el);
        if (this._glow.bitmap !== glowBmp) this._glow.bitmap = glowBmp;
        var gy = bodyY - 14;
        if (this._glow.y !== gy) this._glow.y = gy;
        var pulse = 0.82 + Math.sin(this._tick * 0.09) * 0.14;
        var gSx = pulse * (1 + stretch * 0.45);
        var gSy = pulse * (1 + stretch * 0.20);
        if (this._glow.scale.x !== gSx) this._glow.scale.x = gSx;
        if (this._glow.scale.y !== gSy) this._glow.scale.y = gSy;
        var gRot = this._lean * 0.6;
        if (this._glow.rotation !== gRot) this._glow.rotation = gRot;
        var gOp = Math.round((88 + (_reaction > 0 ? 70 :
            (this._roam && this._roam.phase === 'inspect' ? 34 : 0)) +
            (this._sequence ? 46 : 0)) * this._seqOpacity);
        if (this._glow.opacity !== gOp) this._glow.opacity = gOp;
        this._updateTrail(true, el);
        this._updateGlitter(el, bodyY);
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
        if (_activeSprite) {
            _activeSprite._cancelSequence();
            _activeSprite._cancelRoam(true);
        }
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
            columns: SHEET_COLUMNS,
            rowCount: SHEET_ROWS,
            width: CELL * SHEET_COLUMNS,
            height: CELL * SHEET_ROWS,
            frameCount: FRAME_COUNT,
            frameCycle: FRAME_CYCLE,
            rows: ROWS,
            frameCounts: FRAME_COUNTS.slice(),
            anchor: 'center-bottom',
            files: ['pixie', 'pixie_water', 'pixie_earth', 'pixie_fire']
        },
        show: function(options) {
            var onDone = typeof options === 'function' ? options :
                options && options.onDone;
            _retreat = null;
            if (!PixieCore.isUnlocked() ||
                    (options && options.instant) || !_activeSprite ||
                    _activeSprite._worldX === null) {
                _mode = 'show';
                if (onDone) onDone();
                return false;
            }
            if (_activeSprite._sequence) {
                if (_activeSprite._sequence.kind === 'show') {
                    return true;
                }
                _activeSprite._cancelSequence();
            }
            _mode = 'show';
            if (_activeSprite._opacity > 200 &&
                    desiredVisible()) {
                if (onDone) onDone();
                return false; // already visible
            }
            return _activeSprite.startSequence('show', onDone);
        },
        hide: function(options) {
            var onDone = typeof options === 'function' ? options :
                options && options.onDone;
            if (!PixieCore.isUnlocked() ||
                    (options && options.instant) || !_activeSprite ||
                    _activeSprite._worldX === null) {
                _mode = 'hide';
                if (_activeSprite) _activeSprite._cancelRoam(true);
                if (onDone) onDone();
                return false;
            }
            if (_activeSprite._sequence) {
                if (_activeSprite._sequence.kind === 'hide') {
                    return true;
                }
                _activeSprite._cancelSequence();
            }
            if (_activeSprite._opacity <= 0 && !desiredVisible()) {
                _mode = 'hide';
                if (onDone) onDone();
                return false; // already hidden
            }
            return _activeSprite.startSequence('hide', onDone);
        },
        loop: function(onDone) {
            if (!_activeSprite || !desiredVisible()) return false;
            if (_activeSprite.startSequence('loop', onDone)) {
                _lastIdleKind = 'loop';
                _activeSprite._roamCooldown = ROAM_MIN_INTERVAL;
                return true;
            }
            return false;
        },
        auto: function() {
            _mode = 'auto'; _retreat = null;
            if (_activeSprite) _activeSprite._cancelSequence();
        },
        mode: function() { return _mode; },
        isVisible: desiredVisible,
        roamNow: function(type) {
            var scene = typeof SceneManager !== 'undefined' ?
                SceneManager._scene : null;
            if (!scene || !scene._spriteset ||
                    scene._spriteset._pixieSprite !== _activeSprite) {
                return false;
            }
            return !!(_activeSprite && _activeSprite.startRoam(type));
        },
        cancelRoam: function() {
            if (_activeSprite) _activeSprite._cancelRoam(true);
        },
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
            if (_activeSprite) {
                _activeSprite._cancelSequence();
                _activeSprite._cancelRoam(true);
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
                reaction: _reaction,
                sequence: _activeSprite && _activeSprite._sequence ? {
                    kind: _activeSprite._sequence.kind,
                    frame: _activeSprite._sequence.frame,
                    duration: _activeSprite._sequence.duration
                } : null,
                lastIdleKind: _lastIdleKind,
                speed: _activeSprite ? Math.sqrt(
                    _activeSprite._velX * _activeSprite._velX +
                    _activeSprite._velY * _activeSprite._velY) : 0,
                stretch: _activeSprite ? _activeSprite._stretch : 0,
                lean: _activeSprite ? _activeSprite._lean : 0,
                facing: _activeSprite ? _activeSprite._facing : '',
                idleFrames: _activeSprite ?
                    _activeSprite._idleFrames : 0,
                idleThreshold: _activeSprite ?
                    _activeSprite._idleThreshold : 0,
                roamCooldown: _activeSprite ?
                    _activeSprite._roamCooldown : 0,
                roam: _activeSprite && _activeSprite._roam ? {
                    type: _activeSprite._roam.type,
                    phase: _activeSprite._roam.phase,
                    path: _activeSprite._roam.path,
                    returnPath: _activeSprite._roam.returnPath || '',
                    eventId: _activeSprite._roam.target.eventId || 0,
                    tileX: _activeSprite._roam.target.tileX,
                    tileY: _activeSprite._roam.target.tileY,
                    frames: _activeSprite._roam.frames
                } : null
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
            if (command === 'PixieRoam') window.PixieMap.roamNow(args[0]);
            else if (command === 'PixieShow' ||
                    command === 'PixieMapShow') window.PixieMap.show();
            else if (command === 'PixieHide' ||
                    command === 'PixieMapHide') window.PixieMap.hide();
            else if (command === 'PixieLoop') window.PixieMap.loop();
            else if (command === 'PixieMapAuto') window.PixieMap.auto();
            else if (command === 'PixieDiscovery') {
                discovery(args[0], { once: args[1] !== 'repeat' });
            } else if (command === 'PixieRetreat') {
                window.PixieMap.retreat();
            }
        };
    }
})();
