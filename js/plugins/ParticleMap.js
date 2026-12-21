/*:
 * @plugindesc v1.0.0 Map ambience from note tags: region/terrain/weather/switch/variable gated ParticlePresets emitters.
 * @author Calico
 *
 * @param Enabled
 * @desc Master switch at boot (true/false). Runtime: ParticleMap.setEnabled(bool).
 * @default true
 *
 * @param Check Interval
 * @desc Frames between switch/variable/weather condition rechecks.
 * @default 30
 *
 * @help
 * ParticleMap.js v1.0.0
 * ===================================
 * Load AFTER ParticleCore.js and ParticlePresets.js. ES5 / RPG Maker MV.
 * Ambient map effects only. No automatic skill/status hooks. Audio is
 * opt-in only: it is passed through when a tag or opts supply an audio
 * config; nothing here invents a sound.
 *
 * NOTE TAGS (map note or event note, one tag per effect, repeatable):
 *
 *   <ParticleAmbient: preset=fireflies region=12 density=0.7 seed=123 id=flies>
 *   <ParticleAmbient: preset=pollen terrain=3 density=1.5 id=pollenField>
 *   <ParticleAmbient: preset=rain weather=rain id=rainFx>
 *   <ParticleAmbient: preset=torch follow=event id=torch1>
 *   <ParticleAmbient: preset=magic_ambience follow=player switch=5 id=aura>
 *   <ParticleAmbient: preset=frost_mist x=10 y=8 switchOff=6 variable=7>=2>
 *   <ParticleAmbientStop:flies>
 *
 * Keys:
 *   preset=<name>     Required. Any ParticlePresets name (fireflies, rain,
 *                     snow, pollen, torch, ember_rise, ...).
 *   id=<name>         Stable id for stop/list/dedupe. Auto-generated if absent.
 *   region=<id>       Spawner mode: periodically spawns the preset at a
 *                     random tile of this region (world coordinates).
 *   terrain=<tag>     Same spawner mode over tiles with this terrain tag.
 *   weather=<type>    Gate: none|rain|storm|snow|any. Compared against
 *                     $gameScreen weather when available.
 *   switch=<id>       Gate: switch must be ON.
 *   switchOff=<id>    Gate: switch must be OFF.
 *   variable=<id><op><value>
 *                     Gate: op is >=, <=, ==, !=, >, < or = (==).
 *                     Example: variable=7>=2
 *   density=<n>       Default 1. Scales spawn interval/count/maxParticles
 *                     in the opts handed to ParticlePresets.start/spawn
 *                     (base values read from the registered preset when
 *                     ParticleCore.getPreset is available).
 *   seed=<n>          Passed to the emitter config (Phase 3 seed support);
 *                     also seeds region/terrain tile selection so a given
 *                     seed reproduces the same tile sequence.
 *   x=<tile> y=<tile> Anchor tile for a continuous emitter (tile coords,
 *                     converted to world pixels at tile center/bottom).
 *   follow=player     Emitter follows the player.
 *   follow=event      Emitter follows the event carrying the tag.
 *   follow=<eventId>  Emitter follows that event id. follow=camera works too.
 *   interval=<frames> Region/terrain spawner period before density scaling
 *                     (default 45). duration=<frames> lifetime of each
 *                     region/terrain spawn emitter (default 240).
 *   audio=<seName>    Opt-in spawn sound: becomes audio:{spawn:<seName>}.
 *                     audiovolume=<0-100> sets audio.volume.
 *   tag=<tag>         ParticleCore tag override (default particlemap:<id>).
 *
 * A map-note tag with no region/terrain/follow/x/y anchors at the player
 * (world space) or screen center-top for weather presets (rain/snow).
 * An event-note tag with no anchor sits on its event.
 * <ParticleAmbientStop:id> in a map/event note suppresses that id on
 * that map. Identical definitions are de-duplicated.
 *
 * Conditions (switch/variable/weather) are rechecked every Check
 * Interval frames; effects start/stop as gates open and close.
 * Map transfer and scene terminate stop all runtime emitters; Scene_Map
 * start (transfer arrival and battle return) refreshes from notes.
 *
 * API (window.ParticleMap):
 *   refresh()                 Re-read notes + manual defs, reconcile.
 *   startPreset(name, opts)   Add a manual ambient definition and start
 *                             it. opts: id, region, terrain, weather,
 *                             switch, switchOff, variable ({id,op,value}
 *                             or "7>=2"), density, seed, x, y (world px,
 *                             or tile coords with tileCoords:true),
 *                             follow ('player'|'camera'|eventId|object),
 *                             interval, duration, audio (object), tag,
 *                             mapId (restrict to one map; default all).
 *                             Returns the id, or null on bad input.
 *                             Manual definitions persist in save data.
 *   stop(idOrTag)             Stop one effect; removes a manual def, or
 *                             suppresses a note def until map change /
 *                             setEnabled(true). Returns true if matched.
 *   stopAll()                 Stop everything, drop manual defs,
 *                             suppress note defs until map change.
 *   list()                    [{id,preset,source,active,condition,
 *                               density,region,terrain,weather,follow,tag}]
 *   parseNote(note)           {ambient:[def,...], stops:[id,...]}
 *   setEnabled(bool)          Master switch; persisted in save data.
 *   isEnabled()
 *
 * Plugin commands:
 *   ParticleMap refresh
 *   ParticleMap start <preset> [id]
 *   ParticleMap stop <id>
 *   ParticleMap stopAll
 *   ParticleMap enable | disable
 *
 * Save data: DataManager contents.particleMap = {enabled, manual:[...]}.
 * Manual defs are stored serializably (function/object follows are
 * reduced to player/camera/eventId where possible, else dropped).
 */
(function() {
    'use strict';
    if (window.ParticleMap && window.ParticleMap._installed) return;

    var params = (typeof PluginManager !== 'undefined' && PluginManager.parameters)
        ? PluginManager.parameters('ParticleMap') : {};
    var CHECK_INTERVAL = Math.max(5, Number(params['Check Interval'] != null ? params['Check Interval'] : 30) || 30);

    var _enabled = String(params['Enabled'] != null ? params['Enabled'] : 'true').toLowerCase() !== 'false';
    var _manual = [];          // serializable manual definitions
    var _entries = {};         // key -> runtime entry
    var _order = [];           // entry keys in creation order
    var _suppressed = {};      // id -> true (stopped note defs, this map)
    var _mapId = null;
    var _frame = 0;
    var _pendingRefresh = false;

    // ---------------------------------------------------------------
    // Small helpers (ES5)
    // ---------------------------------------------------------------
    function has(obj, key) { return Object.prototype.hasOwnProperty.call(obj, key); }
    function isArray(v) { return Object.prototype.toString.call(v) === '[object Array]'; }
    function num(v, fallback) {
        var n = Number(v);
        return (v == null || v === '' || isNaN(n)) ? fallback : n;
    }
    function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
    function core() { return window.ParticleCore || null; }
    function presets() { return window.ParticlePresets || null; }
    function gameMap() { return (typeof $gameMap !== 'undefined' && $gameMap) ? $gameMap : null; }
    function currentMapId() {
        var m = gameMap();
        return (m && m.mapId) ? m.mapId() : null;
    }
    function tileW() { var m = gameMap(); return (m && m.tileWidth) ? m.tileWidth() : 48; }
    function tileH() { var m = gameMap(); return (m && m.tileHeight) ? m.tileHeight() : 48; }

    // Deterministic RNG for seeded tile selection (LCG).
    function makeRng(seed) {
        var state = (Math.floor(Math.abs(Number(seed) || 0)) % 2147483647) || 1;
        return function() {
            state = (state * 48271) % 2147483647;
            return (state - 1) / 2147483646;
        };
    }

    // ---------------------------------------------------------------
    // Definition normalization / note parsing
    // ---------------------------------------------------------------
    function parseVariable(raw) {
        if (raw == null) return null;
        if (typeof raw === 'object') {
            if (raw.id == null) return null;
            return { id: Math.floor(num(raw.id, 0)), op: String(raw.op || '>='),
                     value: num(raw.value, 0) };
        }
        var m = String(raw).match(/^\s*(\d+)\s*(>=|<=|==|!=|>|<|=)\s*(-?\d+(?:\.\d+)?)\s*$/);
        if (m) return { id: parseInt(m[1], 10), op: m[2] === '=' ? '==' : m[2], value: Number(m[3]) };
        var idOnly = parseInt(raw, 10);
        if (!isNaN(idOnly)) return { id: idOnly, op: '>=', value: 1 };
        return null;
    }

    function normalizeDef(raw, source) {
        if (!raw || !raw.preset) return null;
        var def = {
            preset: String(raw.preset),
            source: source || raw.source || 'manual',
            id: raw.id != null && raw.id !== '' ? String(raw.id) : null,
            region: raw.region != null && raw.region !== '' ? Math.floor(num(raw.region, -1)) : null,
            terrain: raw.terrain != null && raw.terrain !== '' ? Math.floor(num(raw.terrain, -1)) : null,
            weather: raw.weather ? String(raw.weather).toLowerCase() : null,
            switchId: raw.switch != null && raw.switch !== '' ? Math.floor(num(raw.switch, 0))
                : (raw.switchId != null ? Math.floor(num(raw.switchId, 0)) : null),
            switchOffId: raw.switchOff != null && raw.switchOff !== '' ? Math.floor(num(raw.switchOff, 0))
                : (raw.switchOffId != null ? Math.floor(num(raw.switchOffId, 0)) : null),
            variable: parseVariable(raw.variable),
            density: clamp(num(raw.density, 1), 0.05, 8),
            seed: raw.seed != null && raw.seed !== '' ? Math.floor(num(raw.seed, 0)) : null,
            x: raw.x != null && raw.x !== '' ? num(raw.x, null) : null,
            y: raw.y != null && raw.y !== '' ? num(raw.y, null) : null,
            tileCoords: !!raw.tileCoords,
            follow: raw.follow != null && raw.follow !== '' ? raw.follow : null,
            eventId: raw.eventId != null ? Math.floor(num(raw.eventId, 0)) : null,
            interval: raw.interval != null ? Math.max(4, Math.floor(num(raw.interval, 45))) : null,
            duration: raw.duration != null ? Math.floor(num(raw.duration, 240)) : null,
            tag: raw.tag ? String(raw.tag) : null,
            mapId: raw.mapId != null ? Math.floor(num(raw.mapId, 0)) : null,
            audio: null
        };
        if (def.region != null && def.region < 0) def.region = null;
        if (def.terrain != null && def.terrain < 0) def.terrain = null;
        if (raw.audio && typeof raw.audio === 'object') {
            def.audio = {};
            for (var k in raw.audio) if (has(raw.audio, k)) def.audio[k] = raw.audio[k];
        } else if (raw.audio) {
            def.audio = { spawn: String(raw.audio) };
            if (raw.audiovolume != null) def.audio.volume = num(raw.audiovolume, 70);
            if (raw.audioVolume != null) def.audio.volume = num(raw.audioVolume, 70);
        }
        if (!def.id) def.id = autoId(def);
        if (!def.tag) def.tag = 'particlemap:' + def.id;
        return def;
    }

    function autoId(def) {
        var parts = [def.source, def.preset];
        if (def.region != null) parts.push('r' + def.region);
        if (def.terrain != null) parts.push('t' + def.terrain);
        if (def.eventId != null) parts.push('e' + def.eventId);
        if (def.follow != null && typeof def.follow !== 'object') parts.push('f' + def.follow);
        if (def.x != null) parts.push('x' + def.x + 'y' + def.y);
        if (def.weather) parts.push('w' + def.weather);
        if (def.switchId != null) parts.push('s' + def.switchId);
        if (def.switchOffId != null) parts.push('so' + def.switchOffId);
        if (def.variable) parts.push('v' + def.variable.id + def.variable.op + def.variable.value);
        if (def.seed != null) parts.push('seed' + def.seed);
        return parts.join(':');
    }

    function parseNote(note) {
        var out = { ambient: [], stops: [] };
        if (!note) return out;
        var text = String(note);
        // Allow '>' inside variable conditions (variable=7>=2, variable=7>2):
        // a '>' followed by '=' or a digit is content, not the tag close.
        var re = /<ParticleAmbient\s*:\s*((?:[^>]|>(?=[=\d]))*)>/gi;
        var m;
        while ((m = re.exec(text)) !== null) {
            var raw = {};
            var tokens = m[1].split(/\s+/);
            for (var i = 0; i < tokens.length; i++) {
                var tok = tokens[i];
                if (!tok) continue;
                var eq = tok.indexOf('=');
                if (eq <= 0) continue;
                raw[tok.substring(0, eq).toLowerCase()] = tok.substring(eq + 1);
            }
            // Normalize key spellings from note tags.
            if (raw.switchoff != null && raw.switchOff == null) raw.switchOff = raw.switchoff;
            if (raw.audiovolume != null && raw.audioVolume == null) raw.audioVolume = raw.audiovolume;
            raw.tileCoords = true; // note x/y are tile coordinates
            var def = normalizeDef(raw, 'note');
            if (def) out.ambient.push(def);
        }
        var reStop = /<ParticleAmbientStop\s*:\s*([^>\s]+)\s*>/gi;
        while ((m = reStop.exec(text)) !== null) out.stops.push(m[1]);
        return out;
    }

    // ---------------------------------------------------------------
    // Conditions
    // ---------------------------------------------------------------
    function currentWeather() {
        if (typeof $gameScreen !== 'undefined' && $gameScreen) {
            var w = $gameScreen.weatherType;
            if (typeof w === 'function') w = w.call($gameScreen);
            if (w) return String(w).toLowerCase();
        }
        return 'none';
    }

    function conditionMet(def) {
        if (def.mapId != null && def.source === 'manual' && currentMapId() !== def.mapId) return false;
        if (def.switchId != null) {
            if (typeof $gameSwitches === 'undefined' || !$gameSwitches ||
                !$gameSwitches.value(def.switchId)) return false;
        }
        if (def.switchOffId != null) {
            if (typeof $gameSwitches !== 'undefined' && $gameSwitches &&
                $gameSwitches.value(def.switchOffId)) return false;
        }
        if (def.variable) {
            if (typeof $gameVariables === 'undefined' || !$gameVariables) return false;
            var v = num($gameVariables.value(def.variable.id), 0);
            var t = def.variable.value;
            var op = def.variable.op;
            if (op === '>=' && !(v >= t)) return false;
            if (op === '<=' && !(v <= t)) return false;
            if (op === '>' && !(v > t)) return false;
            if (op === '<' && !(v < t)) return false;
            if (op === '==' && !(v === t)) return false;
            if (op === '!=' && !(v !== t)) return false;
        }
        if (def.weather && def.weather !== 'any') {
            if (currentWeather() !== def.weather) return false;
        }
        return true;
    }

    // ---------------------------------------------------------------
    // Density-scaled opts for ParticlePresets.start/spawn
    // ---------------------------------------------------------------
    function densityOpts(def, extra) {
        // Explicit ambient priority: global ambient budget applies
        // (MAJOR-11) instead of relying on tag inference in core.
        var opts = { tag: def.tag, priority: 'ambient' };
        var density = def.density || 1;
        if (density !== 1) {
            var pc = core();
            var base = null;
            if (pc && pc.getPreset) {
                try { base = pc.getPreset('particlepreset_' + def.preset) || pc.getPreset(def.preset); }
                catch (e) { base = null; }
            }
            if (base) {
                if (base.interval != null) {
                    opts.interval = Math.max(1, Math.round(Number(base.interval) / density));
                }
                if (base.burstCount != null) {
                    opts.burstCount = Math.max(1, Math.round(Number(base.burstCount) *
                        (density > 1 ? density : 1)));
                }
                if (base.maxParticles != null) {
                    opts.maxParticles = Math.max(4, Math.round(Number(base.maxParticles) * density));
                }
            } else {
                // No base config readable: scale from neutral defaults.
                opts.interval = Math.max(1, Math.round(8 / density));
                opts.burstCount = Math.max(1, Math.round(2 * (density > 1 ? density : 1)));
            }
        }
        if (def.seed != null) opts.seed = def.seed;
        if (def.audio) opts.audio = def.audio;
        if (extra) for (var k in extra) if (has(extra, k)) opts[k] = extra[k];
        return opts;
    }

    // ---------------------------------------------------------------
    // Anchors / follow resolution
    // ---------------------------------------------------------------
    function eventObject(eventId) {
        var m = gameMap();
        if (!m || eventId == null) return null;
        if (m.event) { try { return m.event(eventId) || null; } catch (e) { return null; } }
        return null;
    }

    function resolveFollow(def) {
        var f = def.follow;
        if (f == null) return null;
        if (f === 'player' || f === 'camera') return f;
        if (f === 'event') return eventObject(def.eventId);
        if (typeof f === 'number' || /^\d+$/.test(String(f))) {
            return eventObject(Math.floor(num(f, 0)));
        }
        if (typeof f === 'object') return f;
        return null;
    }

    function anchorPos(def) {
        var tw = tileW(), th = tileH();
        if (def.x != null && def.y != null) {
            if (def.tileCoords) return { x: def.x * tw + tw * 0.5, y: def.y * th + th };
            return { x: def.x, y: def.y };
        }
        if (def.eventId != null) {
            var ev = eventObject(def.eventId);
            if (ev) {
                var ex = ev._realX != null ? ev._realX : ev.x;
                var ey = ev._realY != null ? ev._realY : ev.y;
                if (ex != null && ey != null) return { x: ex * tw + tw * 0.5, y: ey * th + th };
            }
        }
        if (def.preset === 'rain' || def.preset === 'snow' || def.weather) {
            var gw = (typeof Graphics !== 'undefined' && Graphics.width) ? Graphics.width : 816;
            return { x: gw * 0.5, y: 10 };
        }
        if (typeof $gamePlayer !== 'undefined' && $gamePlayer) {
            var px = $gamePlayer._realX != null ? $gamePlayer._realX : $gamePlayer.x;
            var py = $gamePlayer._realY != null ? $gamePlayer._realY : $gamePlayer.y;
            if (px != null && py != null) return { x: px * tw + tw * 0.5, y: py * th + th };
        }
        var w2 = (typeof Graphics !== 'undefined' && Graphics.width) ? Graphics.width : 816;
        var h2 = (typeof Graphics !== 'undefined' && Graphics.height) ? Graphics.height : 624;
        return { x: w2 * 0.5, y: h2 * 0.5 };
    }

    // ---------------------------------------------------------------
    // Region / terrain tile sampling
    // ---------------------------------------------------------------
    function collectTiles(def) {
        var m = gameMap();
        var tiles = [];
        if (!m || !m.width || !m.height) return tiles;
        var w = m.width(), h = m.height();
        var total = w * h;
        var stride = total > 20000 ? Math.ceil(Math.sqrt(total / 20000)) : 1;
        for (var x = 0; x < w; x += stride) {
            for (var y = 0; y < h; y += stride) {
                var match = false;
                if (def.region != null && m.regionId) match = m.regionId(x, y) === def.region;
                else if (def.terrain != null && m.terrainTag) match = m.terrainTag(x, y) === def.terrain;
                if (match) tiles.push({ x: x, y: y });
            }
        }
        return tiles;
    }

    // ---------------------------------------------------------------
    // Runtime entries
    // ---------------------------------------------------------------
    function isSpawner(def) { return def.region != null || def.terrain != null; }

    function startEntry(entry) {
        var def = entry.def;
        if (entry.active) return;
        entry.condition = conditionMet(def);
        if (!_enabled || !entry.condition) return;
        if (isSpawner(def)) {
            entry.tiles = collectTiles(def);
            entry.timer = 1;
            entry.active = entry.tiles.length > 0;
            return;
        }
        var pos = anchorPos(def);
        var extra = {};
        var follow = resolveFollow(def);
        if (follow) extra.follow = follow;
        var opts = densityOpts(def, extra);
        var handle = null;
        var pp = presets();
        if (pp && pp.start) {
            try { handle = pp.start(def.preset, pos.x, pos.y, opts); } catch (e) { handle = null; }
        }
        if (!handle) {
            var pc = core();
            if (pc && pc.createEmitter) {
                opts.x = pos.x; opts.y = pos.y;
                try {
                    handle = pc.createEmitter('particlepreset_' + def.preset, opts) ||
                             pc.createEmitter(def.preset, opts);
                } catch (e2) { handle = null; }
            }
        }
        entry.handle = handle;
        entry.active = !!handle;
    }

    function stopEntry(entry, killParticles) {
        var def = entry.def;
        if (entry.handle) {
            var stopped = false;
            if (entry.handle.stop) {
                try { entry.handle.stop(); stopped = true; } catch (e) { stopped = false; }
            }
            if (!stopped) {
                var pp = presets();
                if (pp && pp.stop) { try { pp.stop(entry.handle); } catch (e2) {} }
                var pc = core();
                if (pc && pc.stopEmitter && entry.handle.config) {
                    try { pc.stopEmitter(entry.handle, true); } catch (e3) {}
                }
            }
            entry.handle = null;
        }
        if (killParticles !== false) {
            var pc2 = core();
            if (pc2 && pc2.killByTag) { try { pc2.killByTag(def.tag); } catch (e4) {} }
        }
        entry.active = false;
        entry.timer = 0;
    }

    function spawnFromSpawner(entry) {
        var def = entry.def;
        if (!entry.tiles || entry.tiles.length === 0) return;
        var tw = tileW(), th = tileH();
        var count = Math.max(1, Math.round(def.density > 1 ? def.density : 1));
        for (var i = 0; i < count; i++) {
            var r = entry.rng ? entry.rng() : Math.random();
            var tile = entry.tiles[Math.floor(r * entry.tiles.length) % entry.tiles.length];
            var jx = entry.rng ? entry.rng() : Math.random();
            var jy = entry.rng ? entry.rng() : Math.random();
            var wx = tile.x * tw + tw * (0.25 + jx * 0.5);
            var wy = tile.y * th + th * (0.5 + jy * 0.5);
            var extra = { duration: def.duration != null ? def.duration : 240 };
            if (def.seed != null) extra.seed = def.seed + entry.spawnCount;
            var opts = densityOpts(def, extra);
            entry.spawnCount++;
            var pp = presets();
            var done = false;
            if (pp && pp.spawn) {
                try { done = !!pp.spawn(def.preset, wx, wy, opts); } catch (e) { done = false; }
            }
            if (!done) {
                var pc = core();
                if (pc && pc.createEmitter) {
                    opts.x = wx; opts.y = wy;
                    try {
                        pc.createEmitter('particlepreset_' + def.preset, opts) ||
                        pc.createEmitter(def.preset, opts);
                    } catch (e2) {}
                }
            }
        }
    }

    function spawnerPeriod(def) {
        var base = def.interval != null ? def.interval : 45;
        return Math.max(6, Math.round(base / (def.density || 1)));
    }

    // ---------------------------------------------------------------
    // Definition collection / refresh
    // ---------------------------------------------------------------
    function collectDefs() {
        var defs = [];
        var seen = {};
        var stops = {};
        function add(def) {
            if (!def || seen[def.id] || stops[def.id] || _suppressed[def.id]) return;
            seen[def.id] = true;
            defs.push(def);
        }
        var dataMap = (typeof $dataMap !== 'undefined') ? $dataMap : null;
        if (dataMap) {
            var mapParsed = parseNote(dataMap.note);
            var i;
            for (i = 0; i < mapParsed.stops.length; i++) stops[mapParsed.stops[i]] = true;
            var events = dataMap.events || [];
            var eventParsed = [];
            for (i = 0; i < events.length; i++) {
                var ev = events[i];
                if (!ev || !ev.note) continue;
                var parsed = parseNote(ev.note);
                var j;
                for (j = 0; j < parsed.stops.length; j++) stops[parsed.stops[j]] = true;
                for (j = 0; j < parsed.ambient.length; j++) {
                    parsed.ambient[j].source = 'event';
                    parsed.ambient[j].eventId = ev.id;
                    // Re-derive auto id/tag now that eventId is known,
                    // unless the author pinned an explicit id.
                    if (parsed.ambient[j].id.indexOf('note:') === 0) {
                        parsed.ambient[j].id = autoId(parsed.ambient[j]);
                        parsed.ambient[j].tag = 'particlemap:' + parsed.ambient[j].id;
                    }
                    eventParsed.push(parsed.ambient[j]);
                }
            }
            for (i = 0; i < mapParsed.ambient.length; i++) {
                mapParsed.ambient[i].source = 'map';
                add(mapParsed.ambient[i]);
            }
            for (i = 0; i < eventParsed.length; i++) add(eventParsed[i]);
        }
        for (var k = 0; k < _manual.length; k++) {
            var md = normalizeDef(_manual[k], 'manual');
            if (md) add(md);
        }
        return defs;
    }

    function refresh() {
        var mapId = currentMapId();
        if (mapId !== _mapId) {
            // Map transfer: runtime belongs to the old map.
            stopAllRuntime();
            _suppressed = {};
            _mapId = mapId;
        }
        var defs = collectDefs();
        var wanted = {};
        var i, key, entry;
        for (i = 0; i < defs.length; i++) wanted[defs[i].id] = defs[i];
        // Remove entries no longer defined.
        for (i = _order.length - 1; i >= 0; i--) {
            key = _order[i];
            if (!wanted[key]) {
                stopEntry(_entries[key], true);
                delete _entries[key];
                _order.splice(i, 1);
            }
        }
        // Add / reconcile entries.
        for (i = 0; i < defs.length; i++) {
            var def = defs[i];
            entry = _entries[def.id];
            if (!entry) {
                entry = {
                    def: def, handle: null, active: false, condition: false,
                    tiles: null, timer: 0, spawnCount: 0,
                    rng: def.seed != null ? makeRng(def.seed) : null
                };
                _entries[def.id] = entry;
                _order.push(def.id);
            } else {
                entry.def = def;
                if (isSpawner(def) && entry.active) entry.tiles = collectTiles(def);
            }
            entry.condition = conditionMet(def);
            if (_enabled && entry.condition && !entry.active) startEntry(entry);
            if ((!_enabled || !entry.condition) && entry.active) stopEntry(entry, true);
        }
        _pendingRefresh = false;
        return list();
    }

    function stopAllRuntime() {
        for (var i = 0; i < _order.length; i++) {
            var entry = _entries[_order[i]];
            if (entry) stopEntry(entry, true);
        }
        _entries = {};
        _order = [];
    }

    function recheckConditions() {
        for (var i = 0; i < _order.length; i++) {
            var entry = _entries[_order[i]];
            if (!entry) continue;
            var met = conditionMet(entry.def);
            entry.condition = met;
            if (_enabled && met && !entry.active) startEntry(entry);
            else if ((!_enabled || !met) && entry.active) stopEntry(entry, true);
        }
    }

    function update() {
        if (!_enabled) return;
        _frame++;
        var mapId = currentMapId();
        if (mapId !== _mapId && mapId != null) { refresh(); return; }
        if (_pendingRefresh) { refresh(); return; }
        if (_frame % CHECK_INTERVAL === 0) recheckConditions();
        var pc = core();
        if (pc && pc.isPaused) {
            var paused = false;
            try { paused = !!pc.isPaused(); } catch (e) { paused = false; }
            if (paused) return;
        }
        for (var i = 0; i < _order.length; i++) {
            var entry = _entries[_order[i]];
            if (!entry || !entry.active || !isSpawner(entry.def)) continue;
            entry.timer--;
            if (entry.timer <= 0) {
                spawnFromSpawner(entry);
                entry.timer = spawnerPeriod(entry.def);
            }
        }
    }

    // ---------------------------------------------------------------
    // Public API
    // ---------------------------------------------------------------
    function serializable(def) {
        var out = {
            preset: def.preset, id: def.id, region: def.region, terrain: def.terrain,
            weather: def.weather, switch: def.switchId, switchOff: def.switchOffId,
            variable: def.variable, density: def.density, seed: def.seed,
            x: def.x, y: def.y, tileCoords: def.tileCoords, eventId: def.eventId,
            interval: def.interval, duration: def.duration, tag: def.tag,
            mapId: def.mapId, audio: def.audio, follow: null
        };
        var f = def.follow;
        if (f === 'player' || f === 'camera' || f === 'event') out.follow = f;
        else if (typeof f === 'number' || (typeof f === 'string' && /^\d+$/.test(f))) out.follow = Math.floor(num(f, 0));
        else if (f && typeof f === 'object' && f.eventId) {
            try { out.follow = f.eventId(); } catch (e) { out.follow = null; }
        }
        return out;
    }

    function startPreset(name, opts) {
        if (!name) return null;
        var raw = { preset: String(name) };
        if (opts) for (var k in opts) if (has(opts, k)) raw[k] = opts[k];
        var def = normalizeDef(raw, 'manual');
        if (!def) return null;
        delete _suppressed[def.id];
        var stored = serializable(def);
        var replaced = false;
        for (var i = 0; i < _manual.length; i++) {
            if (_manual[i].id === def.id) { _manual[i] = stored; replaced = true; break; }
        }
        if (!replaced) _manual.push(stored);
        // Restart cleanly if it was already running with old options.
        if (_entries[def.id]) {
            stopEntry(_entries[def.id], true);
            delete _entries[def.id];
            var idx = _order.indexOf(def.id);
            if (idx >= 0) _order.splice(idx, 1);
        }
        refresh();
        return def.id;
    }

    function stop(idOrTag) {
        if (idOrTag == null) return false;
        var key = String(idOrTag);
        var matched = false;
        var i;
        for (i = _manual.length - 1; i >= 0; i--) {
            if (_manual[i].id === key || _manual[i].tag === key) {
                _manual.splice(i, 1);
                matched = true;
            }
        }
        for (i = _order.length - 1; i >= 0; i--) {
            var entry = _entries[_order[i]];
            if (entry && (entry.def.id === key || entry.def.tag === key)) {
                _suppressed[entry.def.id] = true;
                stopEntry(entry, true);
                delete _entries[_order[i]];
                _order.splice(i, 1);
                matched = true;
            }
        }
        if (!matched) _suppressed[key] = true; // pre-emptive stop tag
        return matched;
    }

    function stopAll() {
        for (var i = 0; i < _order.length; i++) {
            var entry = _entries[_order[i]];
            if (entry) _suppressed[entry.def.id] = true;
        }
        _manual = [];
        stopAllRuntime();
        return true;
    }

    function list() {
        var out = [];
        for (var i = 0; i < _order.length; i++) {
            var entry = _entries[_order[i]];
            if (!entry) continue;
            var def = entry.def;
            out.push({
                id: def.id, preset: def.preset, source: def.source,
                active: !!entry.active, condition: !!entry.condition,
                density: def.density, region: def.region, terrain: def.terrain,
                weather: def.weather,
                follow: (def.follow && typeof def.follow === 'object') ? 'event' : def.follow,
                tag: def.tag
            });
        }
        return out;
    }

    function setEnabled(value) {
        _enabled = !!value;
        if (_enabled) {
            _suppressed = {};
            refresh();
        } else {
            stopAllRuntime();
        }
        return _enabled;
    }

    // ---------------------------------------------------------------
    // Save / load persistence
    // ---------------------------------------------------------------
    if (typeof DataManager !== 'undefined' && DataManager.makeSaveContents) {
        var _PM_makeSaveContents = DataManager.makeSaveContents;
        DataManager.makeSaveContents = function() {
            var contents = _PM_makeSaveContents.call(this);
            contents.particleMap = { enabled: _enabled, manual: _manual };
            return contents;
        };
        var _PM_extractSaveContents = DataManager.extractSaveContents;
        DataManager.extractSaveContents = function(contents) {
            _PM_extractSaveContents.call(this, contents);
            stopAllRuntime();
            _suppressed = {};
            _mapId = null;
            var data = contents ? contents.particleMap : null;
            if (data) {
                _enabled = data.enabled !== false;
                _manual = isArray(data.manual) ? data.manual : [];
            } else {
                _manual = [];
            }
            _pendingRefresh = true;
        };
    }

    // ---------------------------------------------------------------
    // Scene / map hooks
    // ---------------------------------------------------------------
    if (typeof Game_Map !== 'undefined' && Game_Map.prototype && Game_Map.prototype.setup) {
        var _PM_GameMap_setup = Game_Map.prototype.setup;
        Game_Map.prototype.setup = function(mapId) {
            stopAllRuntime();
            _suppressed = {};
            _mapId = null;
            _pendingRefresh = true;
            _PM_GameMap_setup.call(this, mapId);
        };
    }

    if (typeof Scene_Map !== 'undefined' && Scene_Map.prototype) {
        var _PM_SceneMap_start = Scene_Map.prototype.start;
        Scene_Map.prototype.start = function() {
            _PM_SceneMap_start.call(this);
            // Arrival from transfer, battle return, or load.
            refresh();
        };
        var _PM_SceneMap_update = Scene_Map.prototype.update;
        Scene_Map.prototype.update = function() {
            _PM_SceneMap_update.call(this);
            update();
        };
        var _PM_SceneMap_terminate = Scene_Map.prototype.terminate;
        Scene_Map.prototype.terminate = function() {
            // Runtime emitters do not survive scene exit; definitions and
            // manual state persist and refresh() rebuilds on return.
            stopAllRuntime();
            _PM_SceneMap_terminate.call(this);
        };
    }

    if (typeof Game_Interpreter !== 'undefined' && Game_Interpreter.prototype &&
        Game_Interpreter.prototype.pluginCommand) {
        var _PM_pluginCommand = Game_Interpreter.prototype.pluginCommand;
        Game_Interpreter.prototype.pluginCommand = function(command, args) {
            if (command === 'ParticleMap') {
                var sub = String(args[0] || '').toLowerCase();
                if (sub === 'refresh') refresh();
                else if (sub === 'start' && args[1]) startPreset(args[1], args[2] ? { id: args[2] } : null);
                else if (sub === 'stop' && args[1]) stop(args[1]);
                else if (sub === 'stopall') stopAll();
                else if (sub === 'enable') setEnabled(true);
                else if (sub === 'disable') setEnabled(false);
                return;
            }
            _PM_pluginCommand.call(this, command, args);
        };
    }

    window.ParticleMap = {
        _installed: true,
        refresh: refresh,
        startPreset: startPreset,
        stop: stop,
        stopAll: stopAll,
        list: list,
        parseNote: parseNote,
        setEnabled: setEnabled,
        isEnabled: function() { return _enabled; }
    };
})();
