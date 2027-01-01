/*:
 * @plugindesc v1.2 Ground loot: fake-3D spinning icons, rarity beams, run-over pickup.
 * @author Calico
 *
 * @param Default Anchor Type
 * @desc Battle drop search anchor: event, player, or tile. Event 0 means the event that started battle, falling back to player.
 * @default event
 *
 * @param Default Anchor Event ID
 * @desc Event ID for event anchor. 0 uses the battle-starting event.
 * @default 0
 *
 * @param Default Anchor Tile X
 * @desc Tile X for tile anchor.
 * @default 0
 *
 * @param Default Anchor Tile Y
 * @desc Tile Y for tile anchor.
 * @default 0
 *
 * @param Pickup Radius Tiles
 * @desc Pickup radius in tile widths.
 * @default 1
 *
 * @param Pickup SE
 * @desc SE played on pickup. Empty disables.
 * @default Item1
 *
 * @help
 * Battle item drops are withheld from inventory and spawned on the map.
 * Gold and EXP remain immediate. Loot persists through map transitions
 * for the current game session only; it is never written to a save file.
 * Loading or starting a game clears session loot.
 *
 * Item/weapon/armor note tag:
 *   $beam:white
 *   $beam:green
 *   $beam:blue
 *   $beam:purple
 *   $beam:yellow
 * Missing/invalid tags use white. Numeric 1-5 is also accepted.
 *
 * Anchor configuration:
 *   Plugin parameters set the default battle anchor.
 *   GroundLootAnchor player
 *   GroundLootAnchor event 12
 *   GroundLootAnchor tile 10 8
 *   GroundLootNextAnchor player
 *   GroundLootNextAnchor event 12
 *   GroundLootNextAnchor tile 10 8
 * Next-anchor applies to one battle only. Event 0 means the event that
 * started the battle; random encounters fall back to the player.
 *
 * Manual drops (chests/events):
 *   GroundLootDrop item 1 1 current
 *   GroundLootDrop weapon 1 1 player
 *   GroundLootDrop armor 1 1 event 12
 *   GroundLootDrop item 1 2 tile 10 8
 *   GroundLootClear
 *   GroundLootClear map 5
 *
 * Script API:
 *   GroundLoot.setDefaultAnchor({type:'player'})
 *   GroundLoot.setDefaultAnchor({type:'event', eventId:12})
 *   GroundLoot.setDefaultAnchor({type:'tile', x:10, y:8})
 *   GroundLoot.setNextBattleAnchor({type:'tile', x:10, y:8})
 *   GroundLoot.spawn('item', 1, 1, {type:'event', eventId:12})
 *   GroundLoot.spawnAt('item', 1, 1, mapId, x, y)
 *   GroundLoot.queueBattleDrops(dropObjects)
 *   GroundLoot.clear(mapId) // omit mapId for all maps
 *   GroundLoot.state()
 *
 * Icons render at native 32x32. Spin period is 300 frames; a 3px
 * white edge plane shows near 90 degrees. Pickup radius defaults to
 * 1 tile after a 48-frame (0.8s) grace period.
 *
 * Placement searches the anchor 3x3 first, then expanding rings to
 * radius 5. Tiles must be reachable by the player, passable, free of
 * blocking events, and preferably free of existing loot.
 * The player tile is used only when no other tile in the search
 * radius is available.
 */
(function() {
    'use strict';

    var params = PluginManager.parameters('GroundLoot');

    // ================================================================
    // CONFIG — edit loot presentation and placement here.
    // ================================================================
    var CONFIG = {
        defaultAnchor: {
            type: String(params['Default Anchor Type'] || 'event').toLowerCase(),
            eventId: Math.max(0, Math.floor(Number(
                params['Default Anchor Event ID']) || 0)),
            x: Math.floor(Number(params['Default Anchor Tile X']) || 0),
            y: Math.floor(Number(params['Default Anchor Tile Y']) || 0)
        },
        pickupRadiusTiles: Math.max(0.1, Number(
            params['Pickup Radius Tiles']) || 1),
        pickupSe: String(params['Pickup SE'] == null ? 'Item1' :
            params['Pickup SE']),
        pickupSeVolume: 90,
        pickupSePitch: 100,
        searchRadius: 5,
        beamHeight: 128,
        iconSize: 32,
        iconCellSize: 32,
        iconColumns: 16,
        spinFrames: 300,
        bobFrames: 120,
        bobPixels: 3,
        spawnFrames: 24,
        spawnStaggerFrames: 4,
        pickupFrames: 18,
        pickupGraceFrames: 48,
        edgeThickness: 3,
        edgeHeight: 32,
        edgeColor: '#f4f4f4',
        edgeVisibleSpin: 0.22,
        iconGlowSize: 64,
        iconGlowOpacity: 112,
        beamTipHeight: 18,
        tiers: {
            white:  { rank: 0, color: '#f4f4f4', core: '#f4f4f4',
                width: 32, motes: 0, opacity: 150, ring: false,
                iconGlowSize: 52, iconGlowOpacity: 54 },
            green:  { rank: 1, color: '#a7f070', core: '#f4f4f4',
                width: 32, motes: 3, opacity: 175, ring: false,
                iconGlowSize: 60, iconGlowOpacity: 82 },
            blue:   { rank: 2, color: '#41a6f6', core: '#73eff7',
                width: 32, motes: 5, opacity: 200, ring: true,
                iconGlowSize: 68, iconGlowOpacity: 112 },
            purple: { rank: 3, color: '#b13e53', core: '#ef7d57',
                width: 32, motes: 8, opacity: 225, ring: true,
                iconGlowSize: 76, iconGlowOpacity: 146 },
            yellow: { rank: 4, color: '#ffcd75', core: '#f4f4f4',
                width: 32, motes: 12, opacity: 245, ring: true,
                iconGlowSize: 84, iconGlowOpacity: 182 }
        }
    };

    var _lootByMap = {};
    var _nextUid = 1;
    var _defaultAnchor = normalizeAnchor(CONFIG.defaultAnchor);
    var _nextBattleAnchor = null;
    var _battleContext = null;
    var _beamBitmaps = {};
    var _iconGlowBitmaps = {};
    var _moteBitmap = null;
    var _shadowBitmap = null;
    var _edgeBitmap = null;
    var _iconBitmaps = {};
    var _iconBitmapOrder = [];
    var _ICON_CACHE_MAX = 128;
    var _lootSeenStamp = 0;

    function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
    function easeOutCubic(t) { t = clamp(t, 0, 1); return 1 - Math.pow(1 - t, 3); }
    function easeInCubic(t) { t = clamp(t, 0, 1); return t * t * t; }

    function normalizeAnchor(anchor) {
        if (!anchor) return { type: 'player' };
        if (typeof anchor === 'string') anchor = { type: anchor };
        var type = String(anchor.type || 'player').toLowerCase();
        if (type === 'event') {
            return { type: 'event', eventId: Math.max(0,
                Math.floor(Number(anchor.eventId) || 0)) };
        }
        if (type === 'tile') {
            return { type: 'tile',
                x: Math.floor(Number(anchor.x) || 0),
                y: Math.floor(Number(anchor.y) || 0) };
        }
        if (type === 'current') {
            return { type: 'event', eventId: Math.max(0,
                Math.floor(Number(anchor.eventId) || 0)) };
        }
        return { type: 'player' };
    }

    function copyAnchor(anchor) {
        anchor = normalizeAnchor(anchor);
        var out = { type: anchor.type };
        if (anchor.type === 'event') out.eventId = anchor.eventId;
        if (anchor.type === 'tile') { out.x = anchor.x; out.y = anchor.y; }
        return out;
    }

    function dataFor(kind, id) {
        if (kind === 'weapon') return $dataWeapons && $dataWeapons[id];
        if (kind === 'armor') return $dataArmors && $dataArmors[id];
        return $dataItems && $dataItems[id];
    }

    function kindOf(item) {
        if (!item) return 'item';
        if (typeof DataManager !== 'undefined') {
            if (DataManager.isWeapon && DataManager.isWeapon(item)) return 'weapon';
            if (DataManager.isArmor && DataManager.isArmor(item)) return 'armor';
        }
        return 'item';
    }

    function beamTierOf(item) {
        var note = item && item.note ? String(item.note) : '';
        var m = note.match(/\$beam\s*:\s*(white|green|blue|purple|yellow|[1-5])(?![\w])/i);
        if (!m) return 'white';
        var value = m[1].toLowerCase();
        var names = ['white', 'green', 'blue', 'purple', 'yellow'];
        if (/^[1-5]$/.test(value)) return names[Number(value) - 1];
        return CONFIG.tiers[value] ? value : 'white';
    }

    function currentMapId() {
        return $gameMap && $gameMap.mapId ? $gameMap.mapId() : 0;
    }

    function lootList(mapId, create) {
        if (!_lootByMap[mapId] && create) _lootByMap[mapId] = [];
        return _lootByMap[mapId] || [];
    }

    function resolveAnchorTile(anchor, context) {
        anchor = normalizeAnchor(anchor);
        context = context || _battleContext || {};
        if (anchor.type === 'tile') return { x: anchor.x, y: anchor.y };
        if (anchor.type === 'event') {
            var eventId = anchor.eventId || context.eventId || 0;
            var ev = eventId > 0 && $gameMap && $gameMap.event ?
                $gameMap.event(eventId) : null;
            if (ev) return { x: ev.x, y: ev.y };
        }
        if ($gamePlayer) return { x: $gamePlayer.x, y: $gamePlayer.y };
        return { x: 0, y: 0 };
    }

    function tileKey(x, y) { return x + ',' + y; }

    function blockingEventAt(x, y) {
        if (!$gameMap || !$gameMap.eventsXyNt) return false;
        var events = $gameMap.eventsXyNt(x, y);
        for (var i = 0; i < events.length; i++) {
            var ev = events[i];
            if (ev && !ev._erased && ev.isNormalPriority &&
                    ev.isNormalPriority() && !ev.isThrough()) return true;
        }
        return false;
    }

    function reachableTiles() {
        var seen = {};
        if (!$gameMap || !$gamePlayer) return seen;
        var queue = [{ x: $gamePlayer.x, y: $gamePlayer.y }];
        seen[tileKey(queue[0].x, queue[0].y)] = true;
        var dirs = [2, 4, 6, 8];
        var dx = { 2: 0, 4: -1, 6: 1, 8: 0 };
        var dy = { 2: 1, 4: 0, 6: 0, 8: -1 };
        for (var head = 0; head < queue.length; head++) {
            var cur = queue[head];
            for (var i = 0; i < dirs.length; i++) {
                var d = dirs[i];
                var nx = $gameMap.roundX(cur.x + dx[d]);
                var ny = $gameMap.roundY(cur.y + dy[d]);
                var key = tileKey(nx, ny);
                if (seen[key]) continue;
                if (!$gameMap.isValid(nx, ny)) continue;
                if (!$gameMap.isPassable(cur.x, cur.y, d)) continue;
                var reverse = d === 2 ? 8 : d === 8 ? 2 : d === 4 ? 6 : 4;
                if (!$gameMap.isPassable(nx, ny, reverse)) continue;
                if (blockingEventAt(nx, ny)) continue;
                seen[key] = true;
                queue.push({ x: nx, y: ny });
            }
        }
        return seen;
    }

    function findDropTiles(anchorTile, count, mapId) {
        var result = [];
        if (!$gameMap || count <= 0) return result;
        var reachable = reachableTiles();
        var occupied = {};
        var existing = lootList(mapId, false);
        var i;
        for (i = 0; i < existing.length; i++) {
            occupied[tileKey(existing[i].x, existing[i].y)] = true;
        }
        var chosen = {};
        var playerKey = $gamePlayer ?
            tileKey($gamePlayer.x, $gamePlayer.y) : null;
        function collect(radius, allowOccupied, allowPlayerTile) {
            var candidates = [];
            var x, y;
            for (y = anchorTile.y - radius; y <= anchorTile.y + radius; y++) {
                for (x = anchorTile.x - radius; x <= anchorTile.x + radius; x++) {
                    var rx = $gameMap.roundX(x);
                    var ry = $gameMap.roundY(y);
                    var key = tileKey(rx, ry);
                    if (chosen[key] || !reachable[key]) continue;
                    if (!allowPlayerTile && key === playerKey) continue;
                    if (blockingEventAt(rx, ry)) continue;
                    if (!allowOccupied && occupied[key]) continue;
                    var dist = Math.max(Math.abs(x - anchorTile.x),
                        Math.abs(y - anchorTile.y));
                    if (allowPlayerTile) {
                        if (key !== playerKey || dist > radius) continue;
                    } else if (radius > 1 && dist !== radius) continue;
                    candidates.push({ x: rx, y: ry,
                        score: dist + Math.random() * 0.85 });
                }
            }
            candidates.sort(function(a, b) { return a.score - b.score; });
            for (var j = 0; j < candidates.length && result.length < count; j++) {
                chosen[tileKey(candidates[j].x, candidates[j].y)] = true;
                result.push(candidates[j]);
            }
        }
        collect(1, false, false);
        for (var r = 2; r <= CONFIG.searchRadius && result.length < count; r++) {
            collect(r, false, false);
        }
        if (result.length < count) {
            collect(1, true, false);
            for (var r2 = 2; r2 <= CONFIG.searchRadius && result.length < count; r2++) {
                collect(r2, true, false);
            }
        }
        if (result.length < count && $gamePlayer) {
            collect(CONFIG.searchRadius, true, true);
        }
        while (result.length < count) {
            result.push({ x: $gamePlayer ? $gamePlayer.x : anchorTile.x,
                y: $gamePlayer ? $gamePlayer.y : anchorTile.y });
        }
        return result;
    }

    function addLoot(kind, id, count, mapId, x, y, staggerIndex) {
        var item = dataFor(kind, id);
        if (!item || count <= 0 || !mapId) return null;
        var entry = {
            uid: _nextUid++,
            kind: kind,
            id: id,
            count: Math.max(1, Math.floor(count)),
            mapId: mapId,
            x: x,
            y: y,
            beam: beamTierOf(item),
            phase: Math.random() * Math.PI * 2,
            spawnDelay: (staggerIndex || 0) * CONFIG.spawnStaggerFrames,
            graceFrames: CONFIG.pickupGraceFrames +
                (staggerIndex || 0) * CONFIG.spawnStaggerFrames
        };
        lootList(mapId, true).push(entry);
        return entry;
    }

    function spawnEntries(entries, anchor, context) {
        if (!entries || !entries.length || !$gameMap) return [];
        var mapId = context && context.mapId ? context.mapId : currentMapId();
        var anchorTile = resolveAnchorTile(anchor, context);
        var tiles = findDropTiles(anchorTile, entries.length, mapId);
        var spawned = [];
        for (var i = 0; i < entries.length; i++) {
            var e = entries[i];
            var entry = addLoot(e.kind, e.id, e.count || 1, mapId,
                tiles[i].x, tiles[i].y, i);
            if (entry) spawned.push(entry);
        }
        return spawned;
    }

    function queueBattleDrops(drops) {
        if (!drops || !drops.length) return [];
        var entries = [];
        for (var i = 0; i < drops.length; i++) {
            if (drops[i]) entries.push({ kind: kindOf(drops[i]),
                id: drops[i].id, count: 1 });
        }
        var anchor = _nextBattleAnchor || _defaultAnchor;
        _nextBattleAnchor = null;
        return spawnEntries(entries, anchor, _battleContext);
    }

    function clearLoot(mapId) {
        if (mapId) delete _lootByMap[mapId];
        else _lootByMap = {};
    }

    // ---------------------------------------------------------------
    // Procedural beam/shadow/mote bitmaps, cached once per tier.
    // ---------------------------------------------------------------
    function hexRgb(hex) {
        var n = parseInt(hex.slice(1), 16);
        return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }
    function rgba(hex, alpha) {
        var c = hexRgb(hex);
        return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + alpha + ')';
    }

    function beamBitmap(tierName) {
        if (_beamBitmaps[tierName]) return _beamBitmaps[tierName];
        var tier = CONFIG.tiers[tierName] || CONFIG.tiers.white;
        var w = 96, h = CONFIG.beamHeight + 8;
        var bmp = new Bitmap(w, h);
        var ctx = bmp._context;
        var cx = w / 2;
        var baseY = CONFIG.beamHeight;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        var layers = [
            [tier.width * 1.9, 0.10], [tier.width * 1.25, 0.18],
            [tier.width * 0.72, 0.34], [Math.max(2, tier.width * 0.24), 0.72]
        ];
        for (var i = 0; i < layers.length; i++) {
            var half = layers[i][0] / 2;
            var grad = ctx.createLinearGradient(0, 0, 0, baseY);
            grad.addColorStop(0, rgba(tier.color, 0));
            grad.addColorStop(0.55, rgba(tier.color, layers[i][1] * 0.55));
            grad.addColorStop(1, rgba(i >= 2 ? tier.core : tier.color,
                layers[i][1]));
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.moveTo(cx, 0);
            ctx.lineTo(cx + half, CONFIG.beamTipHeight);
            ctx.lineTo(cx + half, baseY);
            ctx.lineTo(cx - half, baseY);
            ctx.lineTo(cx - half, CONFIG.beamTipHeight);
            ctx.closePath();
            ctx.fill();
        }
        var glow = ctx.createRadialGradient(cx, baseY - 4, 1,
            cx, baseY - 4, tier.width * 1.15);
        glow.addColorStop(0, rgba(tier.core, 0.72));
        glow.addColorStop(0.45, rgba(tier.color, 0.30));
        glow.addColorStop(1, rgba(tier.color, 0));
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.ellipse(cx, baseY - 4, tier.width * 1.15,
            Math.max(5, tier.width * 0.34), 0, 0, Math.PI * 2);
        ctx.fill();
        if (tier.ring) {
            ctx.strokeStyle = rgba(tier.core, 0.72);
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.ellipse(cx, baseY + 1, tier.width * 0.92,
                Math.max(3, tier.width * 0.22), 0, 0, Math.PI * 2);
            ctx.stroke();
        }
        ctx.restore();
        bmp._setDirty();
        if (bmp.smooth != null) bmp.smooth = true;
        _beamBitmaps[tierName] = bmp;
        return bmp;
    }

    function iconGlowBitmap(tierName) {
        if (_iconGlowBitmaps[tierName]) return _iconGlowBitmaps[tierName];
        var tier = CONFIG.tiers[tierName] || CONFIG.tiers.white;
        var size = tier.iconGlowSize || CONFIG.iconGlowSize;
        var center = size / 2;
        var bmp = new Bitmap(size, size);
        var ctx = bmp._context;
        var grad = ctx.createRadialGradient(center, center, 1,
            center, center, center);
        grad.addColorStop(0, rgba(tier.core, 0.62));
        grad.addColorStop(0.38, rgba(tier.color, 0.34));
        grad.addColorStop(0.72, rgba(tier.color, 0.12));
        grad.addColorStop(1, rgba(tier.color, 0));
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, size, size);
        ctx.restore();
        bmp._setDirty();
        if (bmp.smooth != null) bmp.smooth = true;
        _iconGlowBitmaps[tierName] = bmp;
        return bmp;
    }

    function moteBitmap() {
        if (_moteBitmap) return _moteBitmap;
        var bmp = new Bitmap(8, 8);
        var ctx = bmp._context;
        var grad = ctx.createRadialGradient(4, 4, 0, 4, 4, 4);
        grad.addColorStop(0, 'rgba(244,244,244,1)');
        grad.addColorStop(0.35, 'rgba(244,244,244,0.75)');
        grad.addColorStop(1, 'rgba(244,244,244,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 8, 8);
        bmp._setDirty();
        if (bmp.smooth != null) bmp.smooth = true;
        _moteBitmap = bmp;
        return bmp;
    }

    function shadowBitmap() {
        if (_shadowBitmap) return _shadowBitmap;
        var bmp = new Bitmap(36, 12);
        var ctx = bmp._context;
        var grad = ctx.createRadialGradient(18, 6, 1, 18, 6, 18);
        grad.addColorStop(0, 'rgba(38,43,68,0.52)');
        grad.addColorStop(1, 'rgba(38,43,68,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(18, 6, 18, 6, 0, 0, Math.PI * 2);
        ctx.fill();
        bmp._setDirty();
        if (bmp.smooth != null) bmp.smooth = true;
        _shadowBitmap = bmp;
        return bmp;
    }

    function edgeBitmap() {
        if (_edgeBitmap) return _edgeBitmap;
        var bmp = new Bitmap(CONFIG.edgeThickness, CONFIG.edgeHeight);
        bmp.fillRect(0, 0, CONFIG.edgeThickness, CONFIG.edgeHeight,
            CONFIG.edgeColor);
        if (bmp.smooth != null) bmp.smooth = false;
        _edgeBitmap = bmp;
        return bmp;
    }

    // Extract each used IconSet cell into its own cached bitmap.
    // The icon spins through fractional scaleX values; sampling a
    // cell directly from the shared sheet lets linear filtering /
    // minification reach texels across the cell boundary, showing
    // a stray line from the neighbouring cell at the icon edge.
    // An isolated 32x32 texture has no neighbour to bleed from,
    // and smooth filtering keeps the fake-3D flip from aliasing
    // the icon border away at fractional widths.
    function iconBitmap(iconIndex) {
        if (_iconBitmaps[iconIndex]) {
            var hitIdx = _iconBitmapOrder.indexOf(iconIndex);
            if (hitIdx >= 0 && hitIdx !== _iconBitmapOrder.length - 1) {
                _iconBitmapOrder.splice(hitIdx, 1);
                _iconBitmapOrder.push(iconIndex);
            }
            return _iconBitmaps[iconIndex];
        }
        var cell = CONFIG.iconCellSize;
        var bmp = new Bitmap(CONFIG.iconSize, CONFIG.iconSize);
        if (bmp.smooth != null) bmp.smooth = true;
        _iconBitmaps[iconIndex] = bmp;
        // C5: bounded LRU reference drop (never disposes bitmaps
        // that may still be attached to live map loot sprites).
        _iconBitmapOrder.push(iconIndex);
        while (_iconBitmapOrder.length > _ICON_CACHE_MAX) {
            delete _iconBitmaps[_iconBitmapOrder.shift()];
        }
        var sheet = ImageManager.loadSystem('IconSet');
        var sx = (iconIndex % CONFIG.iconColumns) * cell;
        var sy = Math.floor(iconIndex / CONFIG.iconColumns) * cell;
        var draw = function() {
            if (!sheet.isReady() || sheet.width <= sx ||
                    sheet.height <= sy) return;
            bmp.clear();
            bmp.blt(sheet, sx, sy, cell, cell, 0, 0,
                CONFIG.iconSize, CONFIG.iconSize);
        };
        if (sheet.isReady()) draw();
        else sheet.addLoadListener(draw);
        return bmp;
    }

    // ---------------------------------------------------------------
    // Map sprite.
    // ---------------------------------------------------------------
    function Sprite_GroundLoot(entry) {
        this.initialize(entry);
    }
    Sprite_GroundLoot.prototype = Object.create(Sprite.prototype);
    Sprite_GroundLoot.prototype.constructor = Sprite_GroundLoot;

    Sprite_GroundLoot.prototype.initialize = function(entry) {
        Sprite.prototype.initialize.call(this);
        this._entry = entry;
        this._frame = -(entry.spawnDelay || 0);
        this._pickupFrame = -1;
        this.z = 3;
        var tier = CONFIG.tiers[entry.beam] || CONFIG.tiers.white;
        this._tier = tier;

        this._shadow = new Sprite(shadowBitmap());
        this._shadow.anchor.x = 0.5;
        this._shadow.anchor.y = 0.5;
        this._shadow.y = -3;
        this.addChild(this._shadow);

        this._beam = new Sprite(beamBitmap(entry.beam));
        this._beam.anchor.x = 0.5;
        this._beam.anchor.y = 1;
        this._beam.y = 4;
        this._beam.blendMode = (window.PIXI && PIXI.BLEND_MODES) ?
            PIXI.BLEND_MODES.ADD : 1;
        this._beam.opacity = tier.opacity;
        this.addChild(this._beam);

        this._motes = [];
        for (var i = 0; i < tier.motes; i++) {
            var mote = new Sprite(moteBitmap());
            mote.anchor.x = 0.5;
            mote.anchor.y = 0.5;
            mote.blendMode = this._beam.blendMode;
            mote.tint = parseInt(tier.color.slice(1), 16);
            mote._seed = (i + 1) / Math.max(1, tier.motes);
            this.addChild(mote);
            this._motes.push(mote);
        }

        var item = dataFor(entry.kind, entry.id);
        var iconIndex = item ? Math.max(0, item.iconIndex || 0) : 0;
        this._icon = new Sprite(iconBitmap(iconIndex));
        this._icon.anchor.x = 0.5;
        this._icon.anchor.y = 0.5;
        this._icon.setFrame(0, 0, CONFIG.iconSize, CONFIG.iconSize);
        this.addChild(this._icon);

        this._iconGlow = new Sprite(iconGlowBitmap(entry.beam));
        this._iconGlow.anchor.x = 0.5;
        this._iconGlow.anchor.y = 0.5;
        this._iconGlow.blendMode = this._beam.blendMode;
        this._iconGlow.opacity = 0;
        this.addChild(this._iconGlow);

        this._edge = new Sprite(edgeBitmap());
        this._edge.anchor.x = 0.5;
        this._edge.anchor.y = 0.5;
        this._edge.opacity = 0;
        this.addChild(this._edge);
        this._syncPosition();
        this._updateVisual(0);
    };

    Sprite_GroundLoot.prototype._syncPosition = function() {
        if (!$gameMap) return;
        var tw = $gameMap.tileWidth();
        var th = $gameMap.tileHeight();
        var sx = $gameMap.adjustX(this._entry.x);
        var sy = $gameMap.adjustY(this._entry.y);
        var nx = Math.round((sx + 0.5) * tw);
        var ny = Math.round((sy + 1) * th);
        if (this.x !== nx) this.x = nx;
        if (this.y !== ny) this.y = ny;
    };

    Sprite_GroundLoot.prototype.startPickup = function() {
        if (this._pickupFrame < 0) this._pickupFrame = 0;
    };
    Sprite_GroundLoot.prototype.isPickupDone = function() {
        return this._pickupFrame >= CONFIG.pickupFrames;
    };

    Sprite_GroundLoot.prototype._updateVisual = function(frame) {
        if (frame < 0) {
            if (this.visible) this.visible = false;
            return;
        }
        var entry = this._entry;
        var spawnT = clamp(frame / CONFIG.spawnFrames, 0, 1);
        var spawnEase = easeOutCubic(spawnT);
        var drop = (1 - spawnEase) * -30;
        var settle = spawnT < 1 ? Math.sin(spawnT * Math.PI * 2) *
            (1 - spawnT) * 2 : 0;
        var bob = Math.sin((frame / CONFIG.bobFrames) * Math.PI * 2 +
            entry.phase) * CONFIG.bobPixels;
        var pickupT = this._pickupFrame >= 0 ?
            clamp(this._pickupFrame / CONFIG.pickupFrames, 0, 1) : 0;
        var pickupEase = easeInCubic(pickupT);

        var spin = Math.cos((frame / CONFIG.spinFrames) * Math.PI * 2 +
            entry.phase);
        var iconScaleY = 1 - pickupEase * 0.35;
        var iconScaleX = spin * iconScaleY;
        var iconY = -18 + drop + settle + bob - pickupEase * 34;
        var iconOp = Math.round(255 * spawnEase * (1 - pickupEase));
        if (this._icon.scale.x !== iconScaleX) this._icon.scale.x = iconScaleX;
        if (this._icon.scale.y !== iconScaleY) this._icon.scale.y = iconScaleY;
        if (this._icon.y !== iconY) this._icon.y = iconY;
        if (this._icon.opacity !== iconOp) this._icon.opacity = iconOp;
        var glowPulse = 0.92 + Math.sin(frame * 0.045 +
            entry.phase) * 0.08;
        var glowOp = Math.round(
            (this._tier.iconGlowOpacity || CONFIG.iconGlowOpacity) *
            glowPulse * spawnEase * (1 - pickupEase));
        if (this._iconGlow.y !== iconY) this._iconGlow.y = iconY;
        if (this._iconGlow.opacity !== glowOp) this._iconGlow.opacity = glowOp;
        var edgeT = clamp((CONFIG.edgeVisibleSpin - Math.abs(spin)) /
            CONFIG.edgeVisibleSpin, 0, 1);
        var edgeOp = Math.round(255 * edgeT * spawnEase * (1 - pickupEase));
        if (this._edge.y !== iconY) this._edge.y = iconY;
        if (this._edge.scale.y !== iconScaleY) this._edge.scale.y = iconScaleY;
        if (this._edge.opacity !== edgeOp) this._edge.opacity = edgeOp;

        var beamScaleX = glowPulse * (1 - pickupEase);
        var beamScaleY = spawnEase * (1 - pickupEase * 0.85);
        var beamOp = Math.round(this._tier.opacity * spawnEase * (1 - pickupEase));
        if (this._beam.scale.x !== beamScaleX) this._beam.scale.x = beamScaleX;
        if (this._beam.scale.y !== beamScaleY) this._beam.scale.y = beamScaleY;
        if (this._beam.opacity !== beamOp) this._beam.opacity = beamOp;

        var shadowScale = (0.82 - bob * 0.018) * spawnEase * (1 - pickupEase);
        var shadowOp = Math.round(190 * spawnEase * (1 - pickupEase));
        if (this._shadow.scale.x !== shadowScale) this._shadow.scale.x = shadowScale;
        if (this._shadow.scale.y !== shadowScale) this._shadow.scale.y = shadowScale;
        if (this._shadow.opacity !== shadowOp) this._shadow.opacity = shadowOp;

        for (var i = 0; i < this._motes.length; i++) {
            var mote = this._motes[i];
            var cycle = (frame * (0.004 + this._tier.rank * 0.0007) +
                mote._seed + entry.phase * 0.03) % 1;
            var sinCyc = Math.sin(cycle * Math.PI);
            var angle = entry.phase + mote._seed * Math.PI * 2 +
                frame * 0.018;
            var radius = 5 + this._tier.width * 0.38 * sinCyc;
            mote.x = Math.cos(angle) * radius;
            mote.y = -4 - cycle * (CONFIG.beamHeight * 0.72);
            var moteScale = 0.45 + sinCyc * 0.75;
            if (mote.scale.x !== moteScale) mote.scale.x = moteScale;
            if (mote.scale.y !== moteScale) mote.scale.y = moteScale;
            var moteOp = Math.round(190 * sinCyc * spawnEase * (1 - pickupEase));
            if (mote.opacity !== moteOp) mote.opacity = moteOp;
        }
        if (!this.visible) this.visible = true;
    };

    Sprite_GroundLoot.prototype.update = function() {
        // C1: child sprites carry no update logic; skip core forEach closure.
        if (this.isPickupDone()) {
            if (this.visible) this.visible = false;
            return;
        }
        this._syncPosition();
        if (this._pickupFrame >= 0) this._pickupFrame++;
        else this._frame++;
        this._updateVisual(this._frame);
    };

    // ---------------------------------------------------------------
    // Spriteset sync + pickup.
    // ---------------------------------------------------------------
    function collectEntry(entry) {
        var list = lootList(entry.mapId, false);
        var index = list.indexOf(entry);
        if (index < 0) return false;
        list.splice(index, 1);
        var item = dataFor(entry.kind, entry.id);
        if (item && $gameParty) $gameParty.gainItem(item, entry.count);
        if (CONFIG.pickupSe) {
            AudioManager.playSe({ name: CONFIG.pickupSe,
                volume: CONFIG.pickupSeVolume,
                pitch: CONFIG.pickupSePitch, pan: 0 });
        }
        return true;
    }

    function updatePickup(spriteset) {
        if (!$gamePlayer || !$gameMap || $gameMap.isEventRunning()) return;
        var list = lootList(currentMapId(), false);
        if (!list.length) return;
        var radius = CONFIG.pickupRadiusTiles;
        var px = $gamePlayer._realX + 0.5;
        var py = $gamePlayer._realY + 0.5;
        for (var i = list.length - 1; i >= 0; i--) {
            var entry = list[i];
            if (entry.graceFrames > 0) {
                entry.graceFrames--;
                if (entry.graceFrames > 0) continue;
            }
            var dx = $gameMap.deltaX(entry.x + 0.5, px);
            var dy = $gameMap.deltaY(entry.y + 0.5, py);
            if (dx * dx + dy * dy <= radius * radius) {
                if (collectEntry(entry)) {
                    var sprite = spriteset._groundLootSprites[entry.uid];
                    if (sprite) sprite.startPickup();
                }
            }
        }
    }

    function syncSprites(spriteset) {
        if (!spriteset._tilemap) return;
        if (!spriteset._groundLootSprites) {
            spriteset._groundLootSprites = {};
            spriteset._groundLootSpritesCount = 0;
        }
        var mapId = currentMapId();
        var list = lootList(mapId, false);
        // C3/C1: zero work when map has no loot and no live sprites.
        if (!list.length && !spriteset._groundLootSpritesCount) return;
        var stamp = ++_lootSeenStamp;
        var i, entry, sprite;
        for (i = 0; i < list.length; i++) {
            entry = list[i];
            sprite = spriteset._groundLootSprites[entry.uid];
            if (!sprite) {
                sprite = new Sprite_GroundLoot(entry);
                spriteset._groundLootSprites[entry.uid] = sprite;
                spriteset._groundLootSpritesCount++;
                spriteset._tilemap.addChild(sprite);
            }
            sprite._lootSeenStamp = stamp;
        }
        for (var uid in spriteset._groundLootSprites) {
            if (!Object.prototype.hasOwnProperty.call(
                    spriteset._groundLootSprites, uid)) continue;
            sprite = spriteset._groundLootSprites[uid];
            if (sprite._lootSeenStamp === stamp) continue;
            if (sprite._pickupFrame < 0 || sprite.isPickupDone()) {
                spriteset._tilemap.removeChild(sprite);
                delete spriteset._groundLootSprites[uid];
                spriteset._groundLootSpritesCount--;
            }
        }
    }

    if (typeof Spriteset_Map !== 'undefined') {
        var _Spriteset_Map_createCharacters =
            Spriteset_Map.prototype.createCharacters;
        Spriteset_Map.prototype.createCharacters = function() {
            _Spriteset_Map_createCharacters.call(this);
            this._groundLootSprites = {};
            this._groundLootSpritesCount = 0;
            syncSprites(this);
        };
        var _Spriteset_Map_update = Spriteset_Map.prototype.update;
        Spriteset_Map.prototype.update = function() {
            _Spriteset_Map_update.call(this);
            syncSprites(this);
            updatePickup(this);
        };
        var _Spriteset_Map_hideCharacters =
            Spriteset_Map.prototype.hideCharacters;
        Spriteset_Map.prototype.hideCharacters = function() {
            _Spriteset_Map_hideCharacters.call(this);
            if (this._groundLootSprites) {
                for (var uid in this._groundLootSprites) {
                    if (Object.prototype.hasOwnProperty.call(
                            this._groundLootSprites, uid)) {
                        this._groundLootSprites[uid].visible = false;
                    }
                }
            }
        };
    }

    // ---------------------------------------------------------------
    // Battle context + session lifecycle.
    // ---------------------------------------------------------------
    if (typeof Game_Interpreter !== 'undefined' &&
            Game_Interpreter.prototype.command301) {
        var _command301 = Game_Interpreter.prototype.command301;
        Game_Interpreter.prototype.command301 = function() {
            _battleContext = {
                mapId: currentMapId(),
                eventId: this.eventId ? this.eventId() : 0
            };
            return _command301.call(this);
        };
    }
    if (typeof Game_Player !== 'undefined' &&
            Game_Player.prototype.executeEncounter) {
        var _executeEncounter = Game_Player.prototype.executeEncounter;
        Game_Player.prototype.executeEncounter = function() {
            var result = _executeEncounter.call(this);
            if (result) {
                _battleContext = { mapId: currentMapId(), eventId: 0 };
            }
            return result;
        };
    }
    if (typeof DataManager !== 'undefined') {
        if (DataManager.setupNewGame) {
            var _setupNewGame = DataManager.setupNewGame;
            DataManager.setupNewGame = function() {
                clearLoot();
                _battleContext = null;
                _nextBattleAnchor = null;
                return _setupNewGame.call(this);
            };
        }
        if (DataManager.loadGame) {
            var _loadGame = DataManager.loadGame;
            DataManager.loadGame = function(savefileId) {
                var result = _loadGame.call(this, savefileId);
                if (result) {
                    clearLoot();
                    _battleContext = null;
                    _nextBattleAnchor = null;
                }
                return result;
            };
        }
    }

    // ---------------------------------------------------------------
    // Plugin commands.
    // ---------------------------------------------------------------
    function anchorFromArgs(args, start, interpreter) {
        var type = String(args[start] || 'player').toLowerCase();
        if (type === 'event') {
            return { type: 'event', eventId: Math.max(0,
                Math.floor(Number(args[start + 1]) || 0)) };
        }
        if (type === 'tile') {
            return { type: 'tile',
                x: Math.floor(Number(args[start + 1]) || 0),
                y: Math.floor(Number(args[start + 2]) || 0) };
        }
        if (type === 'current') {
            return { type: 'event', eventId: interpreter &&
                interpreter.eventId ? interpreter.eventId() : 0 };
        }
        return { type: 'player' };
    }

    if (typeof Game_Interpreter !== 'undefined' &&
            Game_Interpreter.prototype.pluginCommand) {
        var _pluginCommand = Game_Interpreter.prototype.pluginCommand;
        Game_Interpreter.prototype.pluginCommand = function(command, args) {
            _pluginCommand.call(this, command, args);
            args = args || [];
            if (command === 'GroundLootAnchor') {
                _defaultAnchor = normalizeAnchor(anchorFromArgs(args, 0, this));
            } else if (command === 'GroundLootNextAnchor') {
                _nextBattleAnchor = normalizeAnchor(
                    anchorFromArgs(args, 0, this));
            } else if (command === 'GroundLootDrop') {
                var kind = String(args[0] || 'item').toLowerCase();
                if (kind !== 'weapon' && kind !== 'armor') kind = 'item';
                var id = Math.max(1, Math.floor(Number(args[1]) || 1));
                var count = Math.max(1, Math.floor(Number(args[2]) || 1));
                var anchor = anchorFromArgs(args, 3, this);
                spawnEntries([{ kind: kind, id: id, count: count }], anchor,
                    { mapId: currentMapId(),
                      eventId: this.eventId ? this.eventId() : 0 });
            } else if (command === 'GroundLootClear') {
                if (String(args[0] || '').toLowerCase() === 'map') {
                    clearLoot(Math.floor(Number(args[1]) || 0));
                } else clearLoot();
            }
        };
    }

    window.GroundLoot = {
        CONFIG: CONFIG,
        setDefaultAnchor: function(anchor) {
            _defaultAnchor = normalizeAnchor(anchor);
            return copyAnchor(_defaultAnchor);
        },
        setNextBattleAnchor: function(anchor) {
            _nextBattleAnchor = anchor ? normalizeAnchor(anchor) : null;
            return _nextBattleAnchor ? copyAnchor(_nextBattleAnchor) : null;
        },
        defaultAnchor: function() { return copyAnchor(_defaultAnchor); },
        nextBattleAnchor: function() {
            return _nextBattleAnchor ? copyAnchor(_nextBattleAnchor) : null;
        },
        spawn: function(kind, id, count, anchor) {
            return spawnEntries([{ kind: kind || 'item', id: id,
                count: count || 1 }], anchor || _defaultAnchor,
                { mapId: currentMapId(), eventId: 0 })[0] || null;
        },
        spawnAt: function(kind, id, count, mapId, x, y) {
            return addLoot(kind || 'item', id, count || 1, mapId, x, y, 0);
        },
        queueBattleDrops: queueBattleDrops,
        clear: clearLoot,
        beamTierOf: beamTierOf,
        state: function() {
            var maps = {};
            var total = 0;
            for (var mapId in _lootByMap) {
                if (!Object.prototype.hasOwnProperty.call(_lootByMap, mapId)) {
                    continue;
                }
                maps[mapId] = _lootByMap[mapId].length;
                total += _lootByMap[mapId].length;
            }
            return { total: total, maps: maps,
                defaultAnchor: copyAnchor(_defaultAnchor),
                nextBattleAnchor: _nextBattleAnchor ?
                    copyAnchor(_nextBattleAnchor) : null,
                battleContext: _battleContext };
        }
    };
})();
