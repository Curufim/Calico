/*:
 * @plugindesc v1.4.0 RelicGridCore: pivot-anchored shapes, edge nudging, <=6x6 rotatable shapes, swap checks, stat/skill/state/drain grants, and PartyMenu_RelicGridSubView bridge.
 * @author
 *
 * @param Grid Size
 * @type number
 * @min 4
 * @max 20
 * @desc Width and height of each actor's square grid (default 20).
 * @default 20
 *
 * @param Points Per Level
 * @type number
 * @min 0
 * @desc Grid unlock points granted whenever an actor levels up.
 * @default 3
 *
 * @param Fixed Relics
 * @type struct<FixedRelicEntry>[]
 * @desc Shared fixed-position relics placed on every actor's grid when unlocked.
 * @default [{"Item ID":"7","Row":"6","Col":"7","Rotation":"0"}]
 *
 * @help
 * RelicGridCore.js
 * ================
 * Place this plugin near the top of your plugin list (before UI/scene plugins).
 *
 * Relic stat tags accept flat and percent values, for example:
 * <RelicParam: atk+5, def+10%, mhp-2.5%>
 * <RelicSprite: filename> draws one authored sprite over the whole
 * shape instead of repeating <RelicIcon> per cell. Author it at the
 * trimmed unrotated shape size in exact cell multiples: cols*20 by
 * rows*20 px, with no gap pixels. The renderer slices it into 20x20
 * cells and inserts the 1px grid gaps between them, so the sprite
 * never overlaps neighbouring cells. Rotation turns the sprite in
 * 90-degree steps. A missing or wrong-sized sprite falls back to
 * the per-cell icon/color.
 * Percent values are additive percentage points across active relics
 * and apply through paramRate to the stock (base + plus) value.
 * Negative values reduce stats: <RelicParam: agi-3, hp-50%> gives
 * -3 AGI and half Max HP (hp/maxhp alias mhp). Percent reductions
 * floor at -100% total; stock parameter minimums still apply.
 *
 * <RelicState: regen> or <RelicState: 9> grants a permanent state
 * while the relic is active (comma-separated for several; token is
 * a database state ID, state name, or BattleStatus tag such as
 * regen/haste/immune). It cannot be cured or expire while equipped,
 * returns after death/revive, and is removed on unequip unless the
 * state was already present from another source. Death state (ID 1)
 * and unknown tokens are rejected with a console warning. If both
 * immune and a negative state are granted, immune wins.
 * <RelicPermanentState: ...> is an accepted alias.
 *
 * <RelicHpDrain: 10%> heals the wearer for 10% of HP actually
 * removed by every HP-damage hit they deal (basic attacks, skills,
 * items, counters, multihits; not MP damage, self-damage, or
 * status ticks). Bare <RelicHpDrain> means 33%, matching innate
 * HP-drain skills. Percents stack additively across relics and add
 * to a drain skill's innate 33%, capped at 100% of HP removed;
 * overkill never counts, minimum heal 1. drain_health motes and
 * the green arrival number apply as for drain skills.
 * <RelicDrain: ...> is an accepted alias. Load after BattleStatus
 * so tagged permanent states use its status bookkeeping.
 */

/*~struct~FixedRelicEntry:
 * @param Item ID
 * @type item
 * @desc Relic item ID placed at this fixed coordinate.
 * @default 1
 *
 * @param Row
 * @type number
 * @min 0
 * @max 19
 * @desc Anchor row (0-based) on the grid.
 * @default 8
 *
 * @param Col
 * @type number
 * @min 0
 * @max 19
 * @desc Anchor column (0-based) on the grid.
 * @default 9
 *
 * @param Rotation
 * @type select
 * @option 0
 * @value 0
 * @option 90
 * @value 90
 * @option 180
 * @value 180
 * @option 270
 * @value 270
 * @desc Initial clockwise rotation in degrees.
 * @default 0
 */

(function() {
    'use strict';

    var PLUGIN_NAME = 'RelicGridCore';
    var params = PluginManager.parameters(PLUGIN_NAME);

    var GRID_SIZE        = Math.max(4, Math.min(20, Number(params['Grid Size'] || 20)));
    var POINTS_PER_LEVEL = Math.max(0, Number(params['Points Per Level'] != null ? params['Points Per Level'] : 3));
    var MAX_SHAPE_DIM    = 6;

    var PARAM_ALIASES = {
        mhp: 'mhp', maxhp: 'mhp', hp: 'mhp',
        mmp: 'mmp', maxmp: 'mmp', mp: 'mmp',
        atk: 'atk', attack: 'atk',
        def: 'def', defense: 'def',
        mat: 'mat', matk: 'mat', magicatk: 'mat',
        mdf: 'mdf', mdef: 'mdf', magicdef: 'mdf',
        agi: 'agi', agility: 'agi', speed: 'agi',
        luk: 'luk', luck: 'luk'
    };
    var PARAM_KEYS = ['mhp', 'mmp', 'atk', 'def',
        'mat', 'mdf', 'agi', 'luk'];
    var PARAM_INDEX = {
        mhp: 0, mmp: 1, atk: 2, def: 3,
        mat: 4, mdf: 5, agi: 6, luk: 7
    };

    function parseFixedRelicEntries() {
        var rawList = [];
        if (params['Fixed Relics']) {
            try {
                rawList = JSON.parse(params['Fixed Relics']);
            } catch (e) {
                rawList = [];
            }
        }
        var entries = [];
        for (var i = 0; i < rawList.length; i++) {
            var item = rawList[i];
            if (typeof item === 'string') {
                try {
                    item = JSON.parse(item);
                } catch (e2) {
                    continue;
                }
            }
            if (!item) continue;
            var itemId = Number(item['Item ID'] || 0);
            var row = Number(item['Row'] != null ? item['Row'] : -1);
            var col = Number(item['Col'] != null ? item['Col'] : -1);
            var rotDeg = Number(item['Rotation'] || 0);
            var rotStep = Math.floor((((rotDeg % 360) + 360) % 360) / 90) % 4;
            if (itemId > 0 && row >= 0 && row < GRID_SIZE && col >= 0 && col < GRID_SIZE) {
                entries.push({
                    index: i,
                    // MAJOR-08: identity encodes item+rotation so a param
                    // change yields a new id and forces definition refresh.
                    fixedId: 'fixed_' + i + '_' + row + '_' + col + '_' + itemId + '_' + rotStep,
                    itemId: itemId,
                    row: row,
                    col: col,
                    rotStep: rotStep
                });
            }
        }
        return entries;
    }

    var FIXED_RELIC_BLUEPRINT = parseFixedRelicEntries();
    var FIXED_BLUEPRINT_SIG = FIXED_RELIC_BLUEPRINT.map(function(bp) {
        return bp.fixedId;
    }).join(',');
    // MAJOR-09/22/24: validation, bonus and placement caches live in
    // module scope, never on saved state/actor objects. Entries key on
    // actorId and verify state/cells/equipped/fixedDefinitions identity,
    // so snapshot restores (which replace those refs) self-invalidate.
    var _validatedStates = {};
    var _stateEpochs = {};
    var _placementCache = {};
    var _placementCacheSize = 0;
    var _syncSkillCache = {};
    var _stateTokenWarned = {};
    var _validationCount = 0;
    var _relicDataEpoch = 0;
    var _paramTotalFastMiss = {};
    var SWAP_CANDIDATE_CAP = 240;
    var _shapeCache = {};
    var _metaCache = {};
    var _nextInstanceSeq = 1;
    // S24/C2/C5: rotated matrices, pivots and footprint offsets are
    // derived from the cached base shape; compute once per item.
    // Returned matrices/pivots/offsets are shared read-only (the base
    // shape already was). Bounded: clear-all at cap, and cleared with
    // the shape/meta caches in invalidateActorState.
    var _rotatedCache = {};
    var _rotatedCacheSize = 0;
    var ROTATED_CACHE_CAP = 512;
    var _isRelicCache = {};
    var _isRelicCacheSize = 0;
    var _relicsCache = {};
    var DIRS4 = [[-1, 0], [1, 0], [0, -1], [0, 1]];

    function generateInstanceId() {
        _nextInstanceSeq += 1;
        return 'relic_inst_' + Date.now().toString(36) + '_' + (_nextInstanceSeq++);
    }

    function normalizeMatrix(matrix) {
        var rows = matrix.length;
        var cols = rows > 0 ? matrix[0].length : 0;
        var minR = rows, maxR = -1, minC = cols, maxC = -1;

        for (var r = 0; r < rows; r++) {
            for (var c = 0; c < cols; c++) {
                if (matrix[r][c]) {
                    if (r < minR) minR = r;
                    if (r > maxR) maxR = r;
                    if (c < minC) minC = c;
                    if (c > maxC) maxC = c;
                }
            }
        }

        if (maxR < minR || maxC < minC) {
            return [[1]];
        }

        var trimmed = [];
        for (var tr = minR; tr <= maxR; tr++) {
            var rowArr = [];
            for (var tc = minC; tc <= maxC; tc++) {
                rowArr.push(matrix[tr][tc] ? 1 : 0);
            }
            trimmed.push(rowArr);
        }
        return trimmed;
    }

    function rotateMatrixCW(matrix) {
        var rows = matrix.length;
        var cols = rows > 0 ? matrix[0].length : 0;
        var rotated = [];
        for (var c = 0; c < cols; c++) {
            var newRow = [];
            for (var r = rows - 1; r >= 0; r--) {
                newRow.push(matrix[r][c] ? 1 : 0);
            }
            rotated.push(newRow);
        }
        return normalizeMatrix(rotated);
    }

    function rotatedEntry(itemId) {
        var entry = _rotatedCache[itemId];
        if (!entry) {
            if (_rotatedCacheSize >= ROTATED_CACHE_CAP) {
                _rotatedCache = {};
                _rotatedCacheSize = 0;
            }
            entry = {
                mats: [null, null, null, null],
                pivots: [null, null, null, null],
                offsets: [null, null, null, null]
            };
            _rotatedCache[itemId] = entry;
            _rotatedCacheSize++;
        }
        return entry;
    }

    function getRotatedShapeMatrix(itemId, rotStep) {
        var step = (((Number(rotStep) || 0) % 4) + 4) % 4;
        var entry = rotatedEntry(itemId);
        if (!entry.mats[step]) {
            var current = getBaseShapeMatrix(itemId);
            entry.mats[0] = current;
            for (var s = 1; s <= step; s++) {
                if (!entry.mats[s]) {
                    entry.mats[s] = rotateMatrixCW(entry.mats[s - 1]);
                }
            }
        }
        return entry.mats[step];
    }

    function getPivotFor(itemId, rotStep) {
        var step = (((Number(rotStep) || 0) % 4) + 4) % 4;
        var entry = rotatedEntry(itemId);
        if (!entry.pivots[step]) {
            entry.pivots[step] = getCentermostPivotCell(
                getRotatedShapeMatrix(itemId, step));
        }
        return entry.pivots[step];
    }

    // Filled-cell offsets plus bounds for one item/rotation, so
    // footprint checks are O(filled) with an O(1) bounds reject
    // instead of rescanning the whole matrix per candidate anchor.
    function footprintOffsets(itemId, rotStep) {
        var step = (((Number(rotStep) || 0) % 4) + 4) % 4;
        var entry = rotatedEntry(itemId);
        var cached = entry.offsets[step];
        if (cached) return cached;
        var shape = getRotatedShapeMatrix(itemId, step);
        var list = [];
        var minR = 0, maxR = -1, minC = 0, maxC = -1;
        for (var r = 0; r < shape.length; r++) {
            for (var c = 0; c < shape[r].length; c++) {
                if (!shape[r][c]) continue;
                if (list.length === 0 || r < minR) minR = r;
                if (r > maxR) maxR = r;
                if (list.length === 0 || c < minC) minC = c;
                if (c > maxC) maxC = c;
                list.push({ dr: r, dc: c });
            }
        }
        cached = {
            list: list, minR: minR, maxR: maxR,
            minC: minC, maxC: maxC
        };
        entry.offsets[step] = cached;
        return cached;
    }

    function getCentermostPivotCell(shapeMatrix) {
        if (!Array.isArray(shapeMatrix) || shapeMatrix.length === 0) {
            return { dr: 0, dc: 0 };
        }
        var filled = [];
        var sumR = 0;
        var sumC = 0;
        for (var r = 0; r < shapeMatrix.length; r++) {
            var row = shapeMatrix[r];
            if (!Array.isArray(row)) continue;
            for (var c = 0; c < row.length; c++) {
                if (row[c]) {
                    filled.push({ dr: r, dc: c });
                    sumR += r;
                    sumC += c;
                }
            }
        }
        if (filled.length === 0) {
            return { dr: 0, dc: 0 };
        }
        var avgR = sumR / filled.length;
        var avgC = sumC / filled.length;
        var best = filled[0];
        var bestDistSq = (best.dr - avgR) * (best.dr - avgR) + (best.dc - avgC) * (best.dc - avgC);
        for (var i = 1; i < filled.length; i++) {
            var cand = filled[i];
            var dSq = (cand.dr - avgR) * (cand.dr - avgR) + (cand.dc - avgC) * (cand.dc - avgC);
            if (dSq < bestDistSq - 1e-6 ||
                (Math.abs(dSq - bestDistSq) <= 1e-6 &&
                 (cand.dr < best.dr || (cand.dr === best.dr && cand.dc < best.dc)))) {
                best = cand;
                bestDistSq = dSq;
            }
        }
        return { dr: best.dr, dc: best.dc };
    }

    function parseShapeBlockToGrid(rawBlock) {
        var rawLines = String(rawBlock || '').replace(/\r\n/g, '\n').split('\n');
        // m2: trim only leading/trailing blank lines (tag formatting);
        // interior blank rows are shape rows and must not compress.
        var first = 0;
        var last = rawLines.length - 1;
        while (first <= last && rawLines[first].trim().length === 0) first++;
        while (last >= first && rawLines[last].trim().length === 0) last--;
        if (first > last) return null;
        var lines = [];
        for (var i = first; i <= last; i++) {
            lines.push(rawLines[i].trim());
        }
        if (lines.length > MAX_SHAPE_DIM && window.console && console.warn) {
            console.warn('[RelicGridCore] RelicShape has ' + lines.length +
                ' rows; only first ' + MAX_SHAPE_DIM + ' used.');
        }

        var rowCount = Math.min(MAX_SHAPE_DIM, lines.length);
        var grid = [];
        var maxCols = 0;

        for (var r = 0; r < rowCount; r++) {
            var line = lines[r];
            var tokens = line.indexOf(',') >= 0 ? line.split(',') : line.split(/\s+/);
            var rowCells = [];
            if (line.length === 0) {
                rowCells.push(0);
            } else if (tokens.length > 1) {
                if (tokens.length > MAX_SHAPE_DIM && window.console && console.warn) {
                    console.warn('[RelicGridCore] RelicShape row has ' +
                        tokens.length + ' cells; only first ' +
                        MAX_SHAPE_DIM + ' used.');
                }
                for (var t = 0; t < Math.min(MAX_SHAPE_DIM, tokens.length); t++) {
                    // m2: empty token is an empty cell; skipping it
                    // shifted every later cell left.
                    var tok = tokens[t].trim().toLowerCase();
                    rowCells.push((tok === '1' || tok === '#' || tok === 'x') ? 1 : 0);
                }
            } else {
                for (var c = 0; c < Math.min(MAX_SHAPE_DIM, line.length); c++) {
                    var ch = line.charAt(c).toLowerCase();
                    rowCells.push((ch === '#' || ch === '1' || ch === 'x') ? 1 : 0);
                }
            }
            if (rowCells.length > maxCols) maxCols = rowCells.length;
            grid.push(rowCells);
        }

        if (maxCols <= 0) return null;
        for (var gr = 0; gr < grid.length; gr++) {
            while (grid[gr].length < maxCols) {
                grid[gr].push(0);
            }
        }
        return normalizeMatrix(grid);
    }

    function getBaseShapeMatrix(itemId) {
        if (_shapeCache[itemId]) return _shapeCache[itemId];
        var item = $dataItems && $dataItems[itemId];
        if (!item || !item.note) {
            _shapeCache[itemId] = [[1]];
            return _shapeCache[itemId];
        }

        var note = String(item.note);
        var match = note.match(/<RelicShape[^>]*>([\s\S]*?)<\/RelicShape>/i) ||
                    note.match(/<relicShape[^>]*>([\s\S]*?)<\/relicShape>/i);
        if (!match) {
            _shapeCache[itemId] = [[1]];
            return _shapeCache[itemId];
        }

        var parsed = parseShapeBlockToGrid(match[1]);
        if (parsed) {
            var anyFilled = false;
            for (var pr = 0; pr < parsed.length && !anyFilled; pr++) {
                for (var pc = 0; pc < parsed[pr].length; pc++) {
                    if (parsed[pr][pc]) { anyFilled = true; break; }
                }
            }
            if (!anyFilled) {
                if (window.console && console.warn) {
                    console.warn('[RelicGridCore] RelicShape for item ' +
                        itemId + ' is all zero; using 1x1 fallback.');
                }
                parsed = null;
            }
        }
        var normalized = parsed || [[1]];
        _shapeCache[itemId] = normalized;
        return normalized;
    }

    function parseParamTokensInto(rawText, targetParams, targetPercents) {
        if (!rawText || !targetParams) return;
        var tokens = String(rawText).split(',');
        for (var t = 0; t < tokens.length; t++) {
            var part = tokens[t].trim().toLowerCase();
            if (!part) continue;
            var m = part.match(/^([a-z]+)\s*([+-]?\d+(?:\.\d+)?)(%?)$/);
            if (m) {
                var alias = PARAM_ALIASES[m[1]];
                var val = Number(m[2]);
                if (alias && isFinite(val)) {
                    if (m[3] === '%') {
                        // Percent params are additive percentage points
                        // applied through Game_Actor.paramRate. They
                        // therefore scale the stock (base + plus)
                        // value and stay current as level/equipment
                        // changes, without compounding between relics.
                        if (targetPercents) targetPercents[alias] += val;
                    } else {
                        targetParams[alias] += Math.round(val);
                    }
                } else if (window.console && console.warn) {
                    console.warn('[RelicGridCore] Unknown RelicParam "' +
                        part + '"; ignored.');
                }
            } else if (window.console && console.warn) {
                console.warn('[RelicGridCore] Unparseable RelicParam "' +
                    part + '"; ignored.');
            }
        }
    }

    function getRelicMeta(itemId) {
        if (_metaCache[itemId]) return _metaCache[itemId];
        var item = $dataItems && $dataItems[itemId];
        var meta = {
            itemId: itemId,
            rotatable: true,
            icon: '',
            singularSprite: '',
            color: '#f7b643',
            params: { mhp: 0, mmp: 0, atk: 0, def: 0, mat: 0, mdf: 0, agi: 0, luk: 0 },
            paramPercents: { mhp: 0, mmp: 0, atk: 0, def: 0, mat: 0, mdf: 0, agi: 0, luk: 0 },
            skills: [],
            states: [],
            hpDrainPercent: 0,
            attackSkillId: 0
        };
        if (!item || !item.note) {
            _metaCache[itemId] = meta;
            return meta;
        }

        var note = String(item.note);

        var rotMatch = note.match(/<RelicRot:\s*(true|false|yes|no|0|1)\s*>/i);
        if (rotMatch) {
            var v = rotMatch[1].toLowerCase();
            meta.rotatable = (v === 'true' || v === 'yes' || v === '1');
        }

        var iconMatch = note.match(/<RelicIcon:\s*([^>\r\n]+)>/i) || note.match(/<relicIcon:\s*([^>\r\n]+)>/i);
        if (iconMatch) {
            meta.icon = iconMatch[1].replace(/\.png$/i, '').trim();
        }

        var spriteMatch = note.match(/<RelicSprite:\s*([^>\r\n]+)>/i);
        if (spriteMatch) {
            meta.singularSprite = spriteMatch[1].replace(/\.png$/i, '').trim();
        }

        var colorMatch = note.match(/<RelicColor:\s*([^>\r\n]+)>/i) || note.match(/<relicColor:\s*([^>\r\n]+)>/i);
        if (colorMatch) {
            meta.color = colorMatch[1].trim();
        }

        var paramMatches = note.match(/<(?:RelicParam|relicStats)\s*:\s*([^>]+)>/gi);
        if (paramMatches) {
            for (var pm = 0; pm < paramMatches.length; pm++) {
                var inner = paramMatches[pm].replace(/^<(?:RelicParam|relicStats)\s*:\s*|\s*>$/gi, '');
                parseParamTokensInto(inner, meta.params, meta.paramPercents);
            }
        }

        var attackMatch = note.match(/\$attack:\s*(\d+)/i);
        if (attackMatch) {
            var atkId = Math.floor(Number(attackMatch[1]));
            if (atkId > 0 && isFinite(atkId)) meta.attackSkillId = atkId;
        }

        var skillMatches = note.match(/<RelicSkill:\s*([^>]+)>/gi);
        if (skillMatches) {
            for (var sm = 0; sm < skillMatches.length; sm++) {
                var innerSkills = skillMatches[sm].replace(
                    /^<RelicSkill:\s*|\s*>$/gi, '');
                var sParts = innerSkills.split(',');
                for (var s = 0; s < sParts.length; s++) {
                    var sid = Math.floor(Number(sParts[s].trim()));
                    if (sid > 0 && isFinite(sid) &&
                            meta.skills.indexOf(sid) === -1) {
                        meta.skills.push(sid);
                    }
                }
            }
        }

        var stateMatches = note.match(
            /<Relic(?:Permanent)?State:\s*([^>]+)>/gi);
        if (stateMatches) {
            for (var stm = 0; stm < stateMatches.length; stm++) {
                var innerStates = stateMatches[stm].replace(
                    /^<Relic(?:Permanent)?State:\s*|\s*>$/gi, '');
                var stParts = innerStates.split(',');
                for (var stp = 0; stp < stParts.length; stp++) {
                    var token = stParts[stp].trim().toLowerCase();
                    if (token && meta.states.indexOf(token) === -1) {
                        meta.states.push(token);
                    }
                }
            }
        }

        var drainMatches = note.match(
            /<Relic(?:Hp)?Drain(?:\s*:\s*([^>]+))?>/gi);
        if (drainMatches) {
            for (var dm = 0; dm < drainMatches.length; dm++) {
                var drainInner = drainMatches[dm].replace(
                    /^<Relic(?:Hp)?Drain\s*:?\s*|\s*>$/gi, '').trim();
                if (!drainInner) {
                    meta.hpDrainPercent += 33;
                    continue;
                }
                var drainVal = Number(drainInner.replace(/%$/, ''));
                if (isFinite(drainVal) && drainVal > 0) {
                    meta.hpDrainPercent += Math.min(100, drainVal);
                } else if (window.console && console.warn) {
                    console.warn('[RelicGridCore] Invalid RelicHpDrain "' +
                        drainInner + '" on item ' + itemId +
                        '; ignored (use e.g. <RelicHpDrain: 10%>).');
                }
            }
            meta.hpDrainPercent = Math.min(100, meta.hpDrainPercent);
        }

        _metaCache[itemId] = meta;
        return meta;
    }

    function isRelicItem(item) {
        if (!item || !item.note) return false;
        // S24: note regex ran per party item per getRelics/snapshot
        // scan. Cache by item id for canonical $dataItems entries,
        // verified against the note string; cleared on invalidate.
        var cacheable = item.id != null && typeof $dataItems !== 'undefined' &&
            $dataItems && $dataItems[item.id] === item;
        if (cacheable) {
            var hit = _isRelicCache[item.id];
            if (hit && hit.note === item.note) return hit.result;
        }
        // <relicId:> alone is only an identifier (present on real
        // relics alongside shape/param tags); alone it must not
        // create a phantom 1x1 relic (m2).
        var result = /<RelicShape|<RelicParam:|<RelicSkill:|<Relic(?:Permanent)?State:|<Relic(?:Hp)?Drain|<relicStats:|\$attack:\s*\d+/i.test(String(item.note));
        if (cacheable) {
            if (_isRelicCacheSize >= ROTATED_CACHE_CAP) {
                _isRelicCache = {};
                _isRelicCacheSize = 0;
            }
            if (!_isRelicCache[item.id]) _isRelicCacheSize++;
            _isRelicCache[item.id] = { note: item.note, result: result };
        }
        return result;
    }

    function createEmptyGrid(size) {
        var midStart = Math.floor(size / 2) - 1;
        var grid = [];
        for (var r = 0; r < size; r++) {
            var rowCells = [];
            for (var c = 0; c < size; c++) {
                var isStarter = (r === midStart || r === midStart + 1) &&
                                (c === midStart || c === midStart + 1);
                rowCells.push({
                    row: r,
                    col: c,
                    unlocked: isStarter,
                    occupantId: null,
                    fixedRelicId: null
                });
            }
            grid.push(rowCells);
        }
        return grid;
    }

    function createActorGridState(actorId) {
        var grid = createEmptyGrid(GRID_SIZE);
        var fixedDefinitions = {};

        for (var i = 0; i < FIXED_RELIC_BLUEPRINT.length; i++) {
            var bp = FIXED_RELIC_BLUEPRINT[i];
            var shape = getRotatedShapeMatrix(bp.itemId, bp.rotStep);
            var cells = [];
            var valid = true;

            for (var dr = 0; dr < shape.length; dr++) {
                for (var dc = 0; dc < shape[dr].length; dc++) {
                    if (!shape[dr][dc]) continue;
                    var gr = bp.row + dr;
                    var gc = bp.col + dc;
                    if (gr < 0 || gr >= GRID_SIZE || gc < 0 || gc >= GRID_SIZE) {
                        valid = false;
                        break;
                    }
                    cells.push({ row: gr, col: gc });
                }
                if (!valid) break;
            }

            if (!valid || cells.length === 0) continue;

            // M16: a fixed relic overlapping an earlier fixed relic would
            // have its cells overwritten and become unreachable; first wins.
            var overlapsFixed = false;
            var allStarterUnlocked = true;
            for (var oc = 0; oc < cells.length; oc++) {
                var existingCell = grid[cells[oc].row][cells[oc].col];
                if (existingCell.fixedRelicId) overlapsFixed = true;
                if (!existingCell.unlocked) allStarterUnlocked = false;
            }
            if (overlapsFixed) continue;

            fixedDefinitions[bp.fixedId] = {
                fixedId: bp.fixedId,
                itemId: bp.itemId,
                anchorRow: bp.row,
                anchorCol: bp.col,
                rotStep: bp.rotStep,
                // M16: fixed relic fully inside starter cells grants at once;
                // canUnlockCell would reject its already-unlocked cells.
                unlocked: allStarterUnlocked,
                cells: cells
            };

            for (var k = 0; k < cells.length; k++) {
                grid[cells[k].row][cells[k].col].fixedRelicId = bp.fixedId;
            }
        }

        return {
            actorId: actorId,
            size: GRID_SIZE,
            unlockPoints: 0,
            cells: grid,
            fixedDefinitions: fixedDefinitions,
            equipped: {},
            relics: []
        };
    }

    // Battle selectors may query epochs for any battler. Enemies have
    // no actorId(), so resolve non-actors to 0 instead of crashing.
    function resolveActorId(actorOrId) {
        if (actorOrId && typeof actorOrId === 'object') {
            if (typeof actorOrId.actorId === 'function') {
                return actorOrId.actorId();
            }
            return Number(actorOrId._actorId) || 0;
        }
        return Number(actorOrId) || 0;
    }

    function bumpStateEpoch(actorId) {
        _stateEpochs[actorId] = (_stateEpochs[actorId] || 0) + 1;
        // Keep the validation stamp (shape unchanged by in-place
        // mutation; identity checks in getActorState still catch ref
        // replacement) but drop derived bonus/skill caches.
        var entry = _validatedStates[actorId];
        if (entry) {
            entry.epoch = _stateEpochs[actorId];
            entry.activeIds = null;
            entry.paramTotals = null;
            entry.paramPercentTotals = null;
            entry.paramTotalsById = null;
            entry.paramPercentTotalsById = null;
            entry.grantedSkills = null;
            entry.grantedStates = null;
            entry.hpDrainPercent = null;
        }
        delete _syncSkillCache[actorId];
        delete _relicsCache[actorId];
        // Placement evaluations are keyed by epoch; pre-bump entries
        // can never hit again, so drop them instead of letting stale
        // results occupy the bounded cache.
        _placementCache = {};
        _placementCacheSize = 0;
    }

    function findCarriedFixedDef(oldDefs, bp) {
        if (!oldDefs) return null;
        if (oldDefs[bp.fixedId]) return oldDefs[bp.fixedId];
        // Pre-MAJOR-08 ids lacked item/rotation; carry the unlocked flag
        // by anchor so redefining a fixed relic does not re-lock it.
        for (var k in oldDefs) {
            if (!oldDefs.hasOwnProperty(k)) continue;
            var d = oldDefs[k];
            if (d && d.anchorRow === bp.row && d.anchorCol === bp.col) return d;
        }
        return null;
    }

    function gainRelicItemSilently(item, amount) {
        if (!item || !$gameParty ||
                typeof $gameParty.gainItem !== 'function') return;
        var gain = function() {
            $gameParty.gainItem(item, amount, false);
        };
        // Unequipped/displaced relics returning to inventory are
        // internal transfers, not pickups: never log them, and do
        // not consume a pending suppressNextPickup count.
        if (window.LogWindow &&
                typeof LogWindow.withItemGainsSuppressed ===
                    'function') {
            LogWindow.withItemGainsSuppressed(gain);
        } else {
            gain();
        }
    }

    function queueInventoryReturn(state, itemId) {
        var id = Math.floor(Number(itemId) || 0);
        if (!state || id <= 0) return;
        if (!Array.isArray(state._pendingInventoryReturns)) {
            state._pendingInventoryReturns = [];
        }
        state._pendingInventoryReturns.push(id);
    }

    function flushPendingInventoryReturns(state) {
        if (!state || !Array.isArray(state._pendingInventoryReturns) ||
                state._pendingInventoryReturns.length === 0) return;
        if (!$gameParty || typeof $gameParty.gainItem !== 'function' || !$dataItems) return;
        var pending = state._pendingInventoryReturns;
        var retained = [];
        for (var i = 0; i < pending.length; i++) {
            var itemId = Math.floor(Number(pending[i]) || 0);
            if (itemId <= 0) continue;
            var item = $dataItems[itemId];
            // A deleted item or a full inventory must not destroy the
            // displaced relic. Keep the return queued in saved state;
            // getActorState retries it on later accesses/loads.
            if (!item) {
                retained.push(itemId);
                continue;
            }
            if (typeof $gameParty.numItems === 'function' &&
                    typeof $gameParty.maxItems === 'function' &&
                    $gameParty.numItems(item) >= $gameParty.maxItems(item)) {
                retained.push(itemId);
                continue;
            }
            gainRelicItemSilently(item, 1);
        }
        state._pendingInventoryReturns = retained;
    }

    function rebuildFixedDefinitions(state, actorId) {
        var rebuilt = createActorGridState(actorId);
        var oldDefs = state.fixedDefinitions || {};
        for (var key in rebuilt.fixedDefinitions) {
            if (!rebuilt.fixedDefinitions.hasOwnProperty(key)) continue;
            var bp = null;
            for (var i = 0; i < FIXED_RELIC_BLUEPRINT.length; i++) {
                if (FIXED_RELIC_BLUEPRINT[i].fixedId === key) {
                    bp = FIXED_RELIC_BLUEPRINT[i];
                    break;
                }
            }
            var oldDef = bp ? findCarriedFixedDef(oldDefs, bp) : oldDefs[key];
            if (oldDef && oldDef.unlocked) {
                rebuilt.fixedDefinitions[key].unlocked = true;
            }
        }
        for (var r = 0; r < GRID_SIZE; r++) {
            for (var c = 0; c < GRID_SIZE; c++) {
                var cell = state.cells[r][c];
                cell.fixedRelicId = rebuilt.cells[r][c].fixedRelicId;
                var def = cell.fixedRelicId
                    ? rebuilt.fixedDefinitions[cell.fixedRelicId] : null;
                if (def && def.unlocked) cell.unlocked = true;
            }
        }
        state.fixedDefinitions = rebuilt.fixedDefinitions;
    }

    // M15: authored shape/rotation/attack tags are re-read during save
    // validation. A placement survives only if its current footprint is
    // wholly in bounds, on unlocked non-fixed cells, and does not overlap
    // an earlier accepted placement. Every displaced instance returns to
    // inventory (queued when inventory/party data is unavailable), and
    // occupancy is rebuilt from accepted placements so stale occupant ids
    // from the old shape cannot linger.
    function reconcileEquippedPlacements(state) {
        var r, c;
        for (r = 0; r < GRID_SIZE; r++) {
            for (c = 0; c < GRID_SIZE; c++) {
                state.cells[r][c].occupantId = null;
            }
        }
        var acceptedCells = {};
        var acceptedAttack = false;
        var keys = [];
        for (var key in state.equipped) {
            if (state.equipped.hasOwnProperty(key)) keys.push(key);
        }
        for (var i = 0; i < keys.length; i++) {
            var instanceId = keys[i];
            var inst = state.equipped[instanceId];
            if (!inst || typeof inst !== 'object') {
                delete state.equipped[instanceId];
                continue;
            }
            var itemId = Math.floor(Number(inst.itemId) || 0);
            var row = Math.floor(Number(inst.row));
            var col = Math.floor(Number(inst.col));
            var item = itemId > 0 && $dataItems ? $dataItems[itemId] : null;
            if (itemId <= 0 || !isFinite(row) || !isFinite(col) ||
                    !item || !isRelicItem(item)) {
                if (itemId > 0) queueInventoryReturn(state, itemId);
                delete state.equipped[instanceId];
                continue;
            }
            var meta = getRelicMeta(itemId);
            var rotStep = meta.rotatable
                ? ((((Math.floor(Number(inst.rotStep) || 0)) % 4) + 4) % 4)
                : 0;
            var footprint = collectFootprintCellsFromAnchor(
                itemId, row, col, rotStep, GRID_SIZE);
            var valid = !!footprint;
            if (valid && meta.attackSkillId > 0 && acceptedAttack) valid = false;
            if (valid) {
                for (var f = 0; f < footprint.length; f++) {
                    var cell = state.cells[footprint[f].row][footprint[f].col];
                    var cellKey = footprint[f].row * GRID_SIZE + footprint[f].col;
                    if (!cell.unlocked || cell.fixedRelicId || acceptedCells[cellKey]) {
                        valid = false;
                        break;
                    }
                }
            }
            if (!valid) {
                queueInventoryReturn(state, itemId);
                delete state.equipped[instanceId];
                continue;
            }
            inst.instanceId = instanceId;
            inst.itemId = itemId;
            inst.row = row;
            inst.col = col;
            inst.rotStep = rotStep;
            if (meta.attackSkillId > 0) acceptedAttack = true;
            for (var a = 0; a < footprint.length; a++) {
                var acceptedKey = footprint[a].row * GRID_SIZE + footprint[a].col;
                acceptedCells[acceptedKey] = instanceId;
                state.cells[footprint[a].row][footprint[a].col].occupantId = instanceId;
            }
        }
    }

    // M15: reconcile saved state with current params and repair malformed
    // shapes so unguarded state.cells[r][c] access cannot crash.
    function validateActorState(state, actorId, actorObj) {
        if (!state || typeof state !== 'object' || Array.isArray(state)) return;
        _validationCount++;
        state.actorId = actorId;
        if (!Array.isArray(state._pendingInventoryReturns)) {
            state._pendingInventoryReturns = [];
        } else {
            var pending = [];
            for (var pi = 0; pi < state._pendingInventoryReturns.length; pi++) {
                var pendingId = Math.floor(Number(
                    state._pendingInventoryReturns[pi]) || 0);
                if (pendingId > 0) pending.push(pendingId);
            }
            state._pendingInventoryReturns = pending;
        }
        if (!Array.isArray(state.relics)) state.relics = [];
        if (!state.equipped || typeof state.equipped !== 'object' ||
                Array.isArray(state.equipped)) {
            var equipped = {};
            if (Array.isArray(state.equipped)) {
                for (var ei = 0; ei < state.equipped.length; ei++) {
                    var savedInst = state.equipped[ei];
                    if (savedInst && typeof savedInst === 'object') {
                        equipped[savedInst.instanceId || ('migrated_' + ei)] = savedInst;
                    }
                }
            }
            state.equipped = equipped;
        }
        if (!state.fixedDefinitions || typeof state.fixedDefinitions !== 'object' ||
                Array.isArray(state.fixedDefinitions)) {
            state.fixedDefinitions = {};
        }
        if (typeof state.unlockPoints !== 'number' ||
                !isFinite(state.unlockPoints) || state.unlockPoints < 0) {
            state.unlockPoints = 0;
        }
        state.unlockPoints = Math.floor(state.unlockPoints);

        var sizeOk = state.size === GRID_SIZE && Array.isArray(state.cells) &&
            state.cells.length === GRID_SIZE;
        if (sizeOk) {
            for (var r = 0; r < GRID_SIZE && sizeOk; r++) {
                if (!Array.isArray(state.cells[r]) || state.cells[r].length !== GRID_SIZE) {
                    sizeOk = false;
                    break;
                }
                for (var c = 0; c < GRID_SIZE; c++) {
                    var cell = state.cells[r][c];
                    if (!cell || typeof cell !== 'object' || Array.isArray(cell)) {
                        sizeOk = false;
                        break;
                    }
                    cell.row = r;
                    cell.col = c;
                    cell.unlocked = !!cell.unlocked;
                    if (typeof cell.occupantId !== 'string') cell.occupantId = null;
                    if (typeof cell.fixedRelicId !== 'string') cell.fixedRelicId = null;
                }
            }
        }
        if (!sizeOk) {
            // Grid resize / malformed-cell migration: preserve unlocked
            // overlap and every equipped placement that still fits the
            // current grid, fixed relics, unlock state, and authored
            // shape. reconcileEquippedPlacements returns only displaced
            // instances to inventory; valid placements are not stripped.
            var oldCells = Array.isArray(state.cells) ? state.cells : [];
            var fresh = createActorGridState(actorId);
            var overlap = Math.min(GRID_SIZE, oldCells.length);
            for (var mr = 0; mr < overlap; mr++) {
                if (!Array.isArray(oldCells[mr])) continue;
                var overlapC = Math.min(GRID_SIZE, oldCells[mr].length);
                for (var mc = 0; mc < overlapC; mc++) {
                    var oldCell = oldCells[mr][mc];
                    if (oldCell && typeof oldCell === 'object' && oldCell.unlocked) {
                        fresh.cells[mr][mc].unlocked = true;
                    }
                }
            }
            state.size = GRID_SIZE;
            state.cells = fresh.cells;
            // rebuildFixedDefinitions reads the saved definitions for
            // carried unlock flags, then replaces them with definitions
            // derived from the current blueprint and current item shapes.
            rebuildFixedDefinitions(state, actorId);
        } else {
            // Always rebuild fixed definitions during validation. The
            // blueprint signature alone cannot detect a fixed item whose
            // RelicShape note changed while its id/anchor/rotation stayed
            // the same.
            rebuildFixedDefinitions(state, actorId);
        }

        reconcileEquippedPlacements(state);
        flushPendingInventoryReturns(state);

        if (typeof state._highestLevelRewarded !== 'number' ||
                !isFinite(state._highestLevelRewarded) ||
                state._highestLevelRewarded < 1) {
            // Never resolve via $gameActors.actor here: during
            // Game_Actor.setup the actor is not registered yet, so
            // actor() constructs a new one and recurses forever.
            var actor = actorObj || null;
            if (!actor && typeof $gameActors !== 'undefined' && $gameActors &&
                $gameActors._data && $gameActors._data[actorId]) {
                actor = $gameActors._data[actorId];
            }
            state._highestLevelRewarded = actor && actor._level ? actor._level : 1;
        }
        state._highestLevelRewarded = Math.max(1,
            Math.floor(state._highestLevelRewarded));
    }

    var RelicGridManager = {};

    RelicGridManager.gridSize = function() {
        return GRID_SIZE;
    };

    RelicGridManager.pointsPerLevel = function() {
        return POINTS_PER_LEVEL;
    };

    RelicGridManager.isBattleBlocked = function() {
        if ($gameParty && $gameParty.inBattle && $gameParty.inBattle()) return true;
        if (window.Scene_Battle && SceneManager && SceneManager._scene instanceof Scene_Battle) return true;
        return false;
    };

    RelicGridManager.getActorState = function(actorOrId) {
        var actorId = resolveActorId(actorOrId);
        if (!actorId || !$gameSystem) return null;
        if (!$gameSystem._relicGridStates) {
            $gameSystem._relicGridStates = {};
        }
        if (!$gameSystem._relicGridStates[actorId] ||
                typeof $gameSystem._relicGridStates[actorId] !== 'object' ||
                Array.isArray($gameSystem._relicGridStates[actorId])) {
            $gameSystem._relicGridStates[actorId] = createActorGridState(actorId);
        }
        var state = $gameSystem._relicGridStates[actorId];
        // MAJOR-09: validate once per epoch; param/skill reads hit this
        // cache instead of walking all 400 cells. Identity checks catch
        // external replacement (snapshot restore, load, migration).
        var entry = _validatedStates[actorId];
        if (!entry || entry.state !== state || entry.cells !== state.cells ||
                entry.equipped !== state.equipped ||
                entry.fixedDefinitions !== state.fixedDefinitions ||
                entry.size !== state.size || entry.gridSize !== GRID_SIZE ||
                entry.fixedSig !== FIXED_BLUEPRINT_SIG ||
                entry.dataEpoch !== _relicDataEpoch) {
            validateActorState(state, actorId,
                (typeof actorOrId === 'object' && actorOrId) ? actorOrId : null);
            _validatedStates[actorId] = {
                state: state,
                cells: state.cells,
                equipped: state.equipped,
                fixedDefinitions: state.fixedDefinitions,
                size: state.size,
                gridSize: GRID_SIZE,
                fixedSig: FIXED_BLUEPRINT_SIG,
                dataEpoch: _relicDataEpoch,
                epoch: _stateEpochs[actorId] || 0,
                activeIds: null,
                paramTotals: null,
                paramPercentTotals: null,
                paramTotalsById: null,
                paramPercentTotalsById: null,
                grantedSkills: null,
                grantedStates: null,
                hpDrainPercent: null
            };
        }
        flushPendingInventoryReturns(state);
        return state;
    };

    // External editors of grid state or relic item notes must call this
    // (or replace cells/equipped refs). Shape/meta caches are cleared and
    // every actor revalidates on next access, so authored shape changes
    // reconcile placements instead of leaving stale occupancy behind.
    RelicGridManager.invalidateActorState = function(actorOrId) {
        var actorId = resolveActorId(actorOrId);
        _shapeCache = {};
        _metaCache = {};
        _rotatedCache = {};
        _rotatedCacheSize = 0;
        _isRelicCache = {};
        _isRelicCacheSize = 0;
        _relicsCache = {};
        _placementCache = {};
        _placementCacheSize = 0;
        _syncSkillCache = {};
        _stateTokenWarned = {};
        _relicDataEpoch++;
        if (actorId) bumpStateEpoch(actorId);
    };

    RelicGridManager.validationCount = function() {
        return _validationCount;
    };

    // Read-only epochs for UI dirty checks (S24/C2): stateEpoch bumps
    // on every grid mutation, dataEpoch on invalidateActorState.
    RelicGridManager.stateEpoch = function(actorOrId) {
        var actorId = resolveActorId(actorOrId);
        return _stateEpochs[actorId] || 0;
    };

    RelicGridManager.dataEpoch = function() {
        return _relicDataEpoch;
    };

    RelicGridManager.getShapeMatrix = function(itemId, rotStep) {
        return getRotatedShapeMatrix(itemId, rotStep);
    };

    RelicGridManager.getPivotCell = function(itemId, rotStep) {
        return getPivotFor(itemId, rotStep);
    };

    RelicGridManager.getRelicMeta = function(itemId) {
        return getRelicMeta(itemId);
    };

    RelicGridManager.isRelicItem = function(item) {
        return isRelicItem(item);
    };

    // S24/C2: the display list is rebuilt only when the grid epoch,
    // data epoch, state refs, or the party relic inventory signature
    // changes. Menu refresh/hover paths call this constantly; the
    // returned list (and getUnequippedRelics list) is shared
    // read-only. External grid editors must invalidateActorState,
    // as documented there.
    RelicGridManager.getRelics = function(actorOrId) {
        var state = this.getActorState(actorOrId);
        if (!state) return [];

        var invSig = '';
        var partyItems = null;
        if ($gameParty && typeof $gameParty.items === 'function') {
            partyItems = $gameParty.items();
            for (var pi = 0; pi < partyItems.length; pi++) {
                var pItem = partyItems[pi];
                if (!pItem || !isRelicItem(pItem)) continue;
                invSig += pItem.id + ':' +
                    $gameParty.numItems(pItem) + ',';
            }
        }
        var epoch = _stateEpochs[state.actorId] || 0;
        var cachedRelics = _relicsCache[state.actorId];
        if (cachedRelics && cachedRelics.epoch === epoch &&
                cachedRelics.dataEpoch === _relicDataEpoch &&
                cachedRelics.invSig === invSig &&
                cachedRelics.equipped === state.equipped &&
                cachedRelics.fixedDefinitions ===
                    state.fixedDefinitions &&
                cachedRelics.size === state.size) {
            state.relics = cachedRelics.list;
            return cachedRelics.list;
        }

        var list = [];
        var seenIds = {};

        for (var k in state.equipped) {
            if (!state.equipped.hasOwnProperty(k)) continue;
            var inst = state.equipped[k];
            var eqItem = $dataItems && $dataItems[inst.itemId];
            var eqMeta = getRelicMeta(inst.itemId);
            var eqShape = getBaseShapeMatrix(inst.itemId);
            list.push({
                id: inst.instanceId,
                instanceId: inst.instanceId,
                itemId: inst.itemId,
                name: eqItem ? eqItem.name : ('Relic #' + inst.itemId),
                shape: eqShape,
                rotation: inst.rotStep || 0,
                gridRow: inst.row,
                gridCol: inst.col,
                icon: eqMeta.icon,
                singularSprite: eqMeta.singularSprite,
                color: eqMeta.color,
                equipped: true
            });
            seenIds[inst.instanceId] = true;
        }

        if (partyItems) {
            for (var i = 0; i < partyItems.length; i++) {
                var item = partyItems[i];
                if (!item || !isRelicItem(item)) continue;
                var count = $gameParty.numItems(item);
                var meta = getRelicMeta(item.id);
                var baseShape = getBaseShapeMatrix(item.id);
                for (var n = 0; n < count; n++) {
                    var invId = 'inv_' + item.id + '_' + n;
                    if (seenIds[invId]) continue;
                    seenIds[invId] = true;
                    list.push({
                        id: invId,
                        itemId: item.id,
                        name: item.name,
                        shape: baseShape,
                        rotation: 0,
                        icon: meta.icon,
                    singularSprite: meta.singularSprite,
                        color: meta.color,
                        equipped: false
                    });
                }
            }
        }

        var unequipped = [];
        for (var u = 0; u < list.length; u++) {
            if (list[u] && !list[u].equipped) unequipped.push(list[u]);
        }
        _relicsCache[state.actorId] = {
            epoch: epoch,
            dataEpoch: _relicDataEpoch,
            invSig: invSig,
            equipped: state.equipped,
            fixedDefinitions: state.fixedDefinitions,
            size: state.size,
            list: list,
            unequipped: unequipped
        };
        state.relics = list;
        return list;
    };

    RelicGridManager.getUnequippedRelics = function(actorOrId) {
        var all = this.getRelics(actorOrId);
        var actorId = resolveActorId(actorOrId);
        var entry = _relicsCache[actorId];
        if (entry && entry.list === all) return entry.unequipped;
        return all.filter(function(r) { return r && !r.equipped; });
    };

    RelicGridManager.hasAdjacentUnlocked = function(state, row, col) {
        if (!state || row < 0 || row >= state.size || col < 0 || col >= state.size) return false;
        for (var i = 0; i < DIRS4.length; i++) {
            var nr = row + DIRS4[i][0];
            var nc = col + DIRS4[i][1];
            if (nr >= 0 && nr < state.size && nc >= 0 && nc < state.size) {
                if (state.cells[nr][nc].unlocked) {
                    return true;
                }
            }
        }
        return false;
    };

    RelicGridManager.canUnlockCell = function(actorOrId, row, col) {
        if (this.isBattleBlocked()) return { ok: false, reason: 'battle' };
        var state = this.getActorState(actorOrId);
        if (!state) return { ok: false, reason: 'no_state' };
        if (row < 0 || row >= state.size || col < 0 || col >= state.size) {
            return { ok: false, reason: 'out_of_bounds' };
        }
        var cell = state.cells[row][col];
        if (cell.unlocked) {
            return { ok: false, reason: 'already_unlocked' };
        }
        var adjacent = this.hasAdjacentUnlocked(state, row, col);
        if (!adjacent && cell.fixedRelicId && state.fixedDefinitions[cell.fixedRelicId]) {
            // MAJOR-14: a multi-cell fixed relic is unlockable when any
            // of its cells borders an unlocked cell outside the relic,
            // not only the clicked cell.
            var defCells = state.fixedDefinitions[cell.fixedRelicId].cells;
            for (var di = 0; di < defCells.length && !adjacent; di++) {
                for (var dj = 0; dj < DIRS4.length; dj++) {
                    var nr = defCells[di].row + DIRS4[dj][0];
                    var nc = defCells[di].col + DIRS4[dj][1];
                    if (nr < 0 || nr >= state.size || nc < 0 || nc >= state.size) continue;
                    var ownCell = false;
                    for (var oi = 0; oi < defCells.length; oi++) {
                        if (defCells[oi].row === nr &&
                                defCells[oi].col === nc) {
                            ownCell = true;
                            break;
                        }
                    }
                    if (ownCell) continue;
                    if (state.cells[nr][nc].unlocked) { adjacent = true; break; }
                }
            }
        }
        if (!adjacent) {
            return { ok: false, reason: 'not_adjacent' };
        }
        // M16: unlocking a fixed relic costs one point per locked cell,
        // not one point for the whole multi-cell relic.
        var cost = 1;
        if (cell.fixedRelicId && state.fixedDefinitions[cell.fixedRelicId]) {
            var fDef = state.fixedDefinitions[cell.fixedRelicId];
            cost = 0;
            for (var i = 0; i < fDef.cells.length; i++) {
                if (!state.cells[fDef.cells[i].row][fDef.cells[i].col].unlocked) cost++;
            }
            cost = Math.max(1, cost);
        }
        if (state.unlockPoints < cost) {
            return { ok: false, reason: 'no_points', cost: cost };
        }
        return { ok: true, fixedRelicId: cell.fixedRelicId || null, cost: cost };
    };

    RelicGridManager.unlockCell = function(actorOrId, row, col) {
        var check = this.canUnlockCell(actorOrId, row, col);
        if (!check.ok) return check;

        var state = this.getActorState(actorOrId);
        var cell = state.cells[row][col];
        var unlockedFixed = null;

        if (cell.fixedRelicId && state.fixedDefinitions[cell.fixedRelicId]) {
            var fDef = state.fixedDefinitions[cell.fixedRelicId];
            fDef.unlocked = true;
            for (var i = 0; i < fDef.cells.length; i++) {
                var fc = fDef.cells[i];
                state.cells[fc.row][fc.col].unlocked = true;
            }
            unlockedFixed = fDef;
        } else {
            cell.unlocked = true;
        }

        state.unlockPoints -= (check.cost || 1);
        bumpStateEpoch(state.actorId);
        this.refreshActorGrants(state.actorId);

        return {
            ok: true,
            row: row,
            col: col,
            pointsRemaining: state.unlockPoints,
            unlockedFixed: unlockedFixed
        };
    };

    RelicGridManager.grantUnlockPoints = function(actorOrId, amount) {
        var state = this.getActorState(actorOrId);
        if (!state) return 0;
        var add = Math.max(0, Math.floor(Number(amount) || 0));
        state.unlockPoints += add;
        if (add > 0) bumpStateEpoch(state.actorId);
        return state.unlockPoints;
    };

    RelicGridManager.getUnlockPoints = function(actorOrId) {
        var state = this.getActorState(actorOrId);
        return state ? state.unlockPoints : 0;
    };

    function collectFootprintCellsFromAnchor(itemId, anchorRow, anchorCol, rotStep, size) {
        var fp = footprintOffsets(itemId, rotStep);
        if (fp.list.length === 0 ||
                anchorRow + fp.minR < 0 || anchorCol + fp.minC < 0 ||
                anchorRow + fp.maxR >= size ||
                anchorCol + fp.maxC >= size) {
            return null;
        }
        var list = [];
        for (var i = 0; i < fp.list.length; i++) {
            list.push({
                row: anchorRow + fp.list[i].dr,
                col: anchorCol + fp.list[i].dc
            });
        }
        return list;
    }

    function resolvePivotAnchor(itemId, hoveredRow, hoveredCol, rotStep, size) {
        var pivot = getPivotFor(itemId, rotStep);
        var baseAnchorR = hoveredRow - pivot.dr;
        var baseAnchorC = hoveredCol - pivot.dc;

        // First check exact pivot alignment
        var directFp = collectFootprintCellsFromAnchor(itemId, baseAnchorR, baseAnchorC, rotStep, size);
        if (directFp) {
            return { anchorRow: baseAnchorR, anchorCol: baseAnchorC, cells: directFp, nudged: false };
        }

        // Gentle edge nudge: search small inward offsets so odd shapes near borders stay inside grid
        var bestCandidate = null;
        var bestDist = 999999;
        for (var dr = -2; dr <= 2; dr++) {
            for (var dc = -2; dc <= 2; dc++) {
                if (dr === 0 && dc === 0) continue;
                var tryR = baseAnchorR + dr;
                var tryC = baseAnchorC + dc;
                var fp = collectFootprintCellsFromAnchor(itemId, tryR, tryC, rotStep, size);
                if (fp) {
                    var dist = Math.abs(dr) + Math.abs(dc);
                    if (dist < bestDist) {
                        bestDist = dist;
                        bestCandidate = { anchorRow: tryR, anchorCol: tryC, cells: fp, nudged: true };
                    }
                }
            }
        }
        return bestCandidate;
    }

    // MAJOR-22: occupantAt(r, c) supplies a virtual occupancy view so
    // evaluation never writes the live grid. Candidate anchors are
    // nearest-first from the preferred anchor and capped, bounding the
    // per-frame swap search (results are also cached per epoch).
    function findFitForRelicOnGrid(state, itemId, rotStep, preferredRow, preferredCol, occupantAt) {
        var meta = getRelicMeta(itemId);
        var rotations = meta.rotatable ? [rotStep, (rotStep + 1) % 4, (rotStep + 2) % 4, (rotStep + 3) % 4] : [rotStep];
        var prefR = preferredRow != null ? preferredRow : Math.floor(state.size / 2);
        var prefC = preferredCol != null ? preferredCol : Math.floor(state.size / 2);
        var size = state.size;

        // S24/C1: candidates in the exact legacy order (Manhattan
        // distance, then row, then col; capped) generated ring by
        // ring with no candidate objects and no sort. Rejected
        // anchors allocate nothing: the fit test runs over cached
        // footprint offsets and cells are built only for the fit.
        // Non-integer preferences keep the legacy sorted path.
        var ringOrder = Math.floor(prefR) === prefR &&
            Math.floor(prefC) === prefC;
        var legacyCandidates = null;
        if (!ringOrder) {
            legacyCandidates = [];
            for (var lr = 0; lr < size; lr++) {
                for (var lc = 0; lc < size; lc++) {
                    legacyCandidates.push({ r: lr, c: lc, d: Math.abs(lr - prefR) + Math.abs(lc - prefC) });
                }
            }
            legacyCandidates.sort(function(a, b) { return a.d - b.d || a.r - b.r || a.c - b.c; });
            if (legacyCandidates.length > SWAP_CANDIDATE_CAP) {
                legacyCandidates.length = SWAP_CANDIDATE_CAP;
            }
        }
        var maxDist = Math.max(
            Math.abs(prefR) + Math.abs(prefC),
            Math.abs(prefR) + Math.abs(size - 1 - prefC),
            Math.abs(size - 1 - prefR) + Math.abs(prefC),
            Math.abs(size - 1 - prefR) + Math.abs(size - 1 - prefC));

        for (var rotIdx = 0; rotIdx < rotations.length; rotIdx++) {
            var tryRot = rotations[rotIdx];
            var fp = footprintOffsets(itemId, tryRot);
            if (fp.list.length === 0) continue;
            var considered = 0;
            for (var dist = 0; dist <= maxDist; dist++) {
                var rFrom = ringOrder ? Math.max(0, prefR - dist) : 0;
                var rTo = ringOrder ?
                    Math.min(size - 1, prefR + dist) : -1;
                for (var r = rFrom; r <= rTo; r++) {
                    var dcAbs = dist - Math.abs(r - prefR);
                    for (var side = 0; side < 2; side++) {
                        if (side === 1 && dcAbs === 0) break;
                        var c = side === 0 ? prefC - dcAbs :
                            prefC + dcAbs;
                        if (c < 0 || c >= size) continue;
                        if (considered >= SWAP_CANDIDATE_CAP) break;
                        considered++;
                        var fit = fitAtAnchor(state, fp, r, c,
                            occupantAt);
                        if (fit) {
                            return {
                                row: r, col: c, rotStep: tryRot,
                                cells: collectFootprintCellsFromAnchor(
                                    itemId, r, c, tryRot, size)
                            };
                        }
                    }
                    if (considered >= SWAP_CANDIDATE_CAP) break;
                }
                if (!ringOrder) {
                    for (var i = 0; i < legacyCandidates.length; i++) {
                        var pos = legacyCandidates[i];
                        if (fitAtAnchor(state, fp, pos.r, pos.c,
                                occupantAt)) {
                            return {
                                row: pos.r, col: pos.c,
                                rotStep: tryRot,
                                cells: collectFootprintCellsFromAnchor(
                                    itemId, pos.r, pos.c, tryRot, size)
                            };
                        }
                    }
                    break;
                }
                if (considered >= SWAP_CANDIDATE_CAP) break;
            }
        }
        return null;
    }

    function fitAtAnchor(state, fp, anchorRow, anchorCol, occupantAt) {
        var size = state.size;
        if (anchorRow + fp.minR < 0 || anchorCol + fp.minC < 0 ||
                anchorRow + fp.maxR >= size ||
                anchorCol + fp.maxC >= size) {
            return false;
        }
        for (var k = 0; k < fp.list.length; k++) {
            var gr = anchorRow + fp.list[k].dr;
            var gc = anchorCol + fp.list[k].dc;
            var cell = state.cells[gr][gc];
            var occ = occupantAt ? occupantAt(gr, gc) : cell.occupantId;
            if (!cell.unlocked || cell.fixedRelicId || occ) {
                return false;
            }
        }
        return true;
    }

    function clearRelicOccupancy(state, instanceId) {
        // Occupancy is maintained from the instance footprint by
        // every mutator (and rebuilt by validation), so clearing the
        // footprint replaces the 400-cell scan; scan only as a
        // fallback when the instance/footprint is unavailable.
        var inst = state.equipped ? state.equipped[instanceId] : null;
        var cells = inst ? collectFootprintCellsFromAnchor(
            inst.itemId, inst.row, inst.col, inst.rotStep,
            state.size) : null;
        if (cells) {
            for (var i = 0; i < cells.length; i++) {
                var cell = state.cells[cells[i].row][cells[i].col];
                if (cell.occupantId === instanceId) {
                    cell.occupantId = null;
                }
            }
            return;
        }
        for (var r = 0; r < state.size; r++) {
            for (var c = 0; c < state.size; c++) {
                if (state.cells[r][c].occupantId === instanceId) {
                    state.cells[r][c].occupantId = null;
                }
            }
        }
    }

    function applyRelicOccupancy(state, instanceId, cells) {
        for (var i = 0; i < cells.length; i++) {
            state.cells[cells[i].row][cells[i].col].occupantId = instanceId;
        }
    }

    RelicGridManager.evaluatePlacementOrSwap = function(actorOrId, itemId, hoveredRow, hoveredCol, rotStep, movingInstanceId) {
        if (this.isBattleBlocked()) return { ok: false, canSwap: false, reason: 'battle' };
        var state = this.getActorState(actorOrId);
        if (!state) return { ok: false, canSwap: false, reason: 'no_state' };
        // MAJOR-22: identical drag frames (same epoch/hover/rotation)
        // reuse the prior evaluation instead of re-searching swaps.
        var cacheKey = state.actorId + '|' +
            (_stateEpochs[state.actorId] || 0) + '|' + itemId + '|' +
            hoveredRow + '|' + hoveredCol + '|' + (rotStep || 0) +
            '|' + (movingInstanceId || '');
        var cachedEval = _placementCache[cacheKey];
        if (cachedEval) {
            // LRU refresh: a hovered cell re-evaluated every drag
            // frame must not be evicted by the clear-all cap.
            delete _placementCache[cacheKey];
            _placementCache[cacheKey] = cachedEval;
            return cachedEval;
        }
        var result = this._evaluatePlacementOrSwap(state, itemId, hoveredRow, hoveredCol, rotStep, movingInstanceId);
        if (_placementCacheSize >= 128) {
            _placementCache = {};
            _placementCacheSize = 0;
        }
        _placementCache[cacheKey] = result;
        _placementCacheSize++;
        return result;
    };

    RelicGridManager._evaluatePlacementOrSwap = function(state, itemId, hoveredRow, hoveredCol, rotStep, movingInstanceId) {
        var item = $dataItems && $dataItems[itemId];
        if (!item || !isRelicItem(item)) return { ok: false, canSwap: false, reason: 'not_relic' };

        var meta = getRelicMeta(itemId);
        var effectiveRot = meta.rotatable ? ((((Number(rotStep) || 0) % 4) + 4) % 4) : 0;
        var resolved = resolvePivotAnchor(itemId, hoveredRow, hoveredCol, effectiveRot, state.size);
        if (!resolved || !resolved.cells) {
            return { ok: false, canSwap: false, reason: 'out_of_bounds' };
        }

        var row = resolved.anchorRow;
        var col = resolved.anchorCol;
        var fp = resolved.cells;

        var overlappingIds = [];
        for (var i = 0; i < fp.length; i++) {
            var cell = state.cells[fp[i].row][fp[i].col];
            if (!cell.unlocked) {
                return { ok: false, canSwap: false, reason: 'locked_slot' };
            }
            if (cell.fixedRelicId) {
                return { ok: false, canSwap: false, reason: 'fixed_relic' };
            }
            if (cell.occupantId && cell.occupantId !== movingInstanceId) {
                if (overlappingIds.indexOf(cell.occupantId) === -1) {
                    overlappingIds.push(cell.occupantId);
                }
            }
        }

        if (overlappingIds.length === 0) {
            return {
                ok: true,
                action: movingInstanceId ? 'move' : 'place',
                row: row,
                col: col,
                rotStep: effectiveRot,
                cells: fp
            };
        }

        if (overlappingIds.length > 1) {
            return { ok: false, canSwap: false, reason: 'multiple_overlap', wiggle: true };
        }

        var targetId = overlappingIds[0];
        var targetInst = state.equipped[targetId];
        if (!targetInst) {
            return { ok: false, canSwap: false, reason: 'missing_target', wiggle: true };
        }

        var movingInst = movingInstanceId ? state.equipped[movingInstanceId] : null;
        var prevRow = movingInst ? movingInst.row : null;
        var prevCol = movingInst ? movingInst.col : null;

        // MAJOR-22: evaluate against a virtual occupancy view; the live
        // grid is never written, so an exception mid-search cannot
        // corrupt occupancy and drag frames leave state untouched.
        var tempCells = {};
        for (var t = 0; t < fp.length; t++) {
            tempCells[fp[t].row * state.size + fp[t].col] = true;
        }
        var occupantAt = function(r, c, includeTemp) {
            if (includeTemp && tempCells[r * state.size + c]) return '__temp_new__';
            var occ = state.cells[r][c].occupantId;
            if (occ === targetId || (movingInstanceId && occ === movingInstanceId)) {
                return null;
            }
            return occ;
        };

        var movedFits = true;
        for (var m = 0; m < fp.length; m++) {
            var mCell = state.cells[fp[m].row][fp[m].col];
            if (!mCell.unlocked || mCell.fixedRelicId ||
                    occupantAt(fp[m].row, fp[m].col, false)) {
                movedFits = false;
                break;
            }
        }

        var displacedFit = null;
        if (movedFits) {
            displacedFit = findFitForRelicOnGrid(state, targetInst.itemId,
                targetInst.rotStep, prevRow, prevCol, function(r, c) {
                    return occupantAt(r, c, true);
                });
        }

        if (!movedFits || !displacedFit) {
            return { ok: false, canSwap: false, reason: 'swap_no_fit', wiggle: true };
        }

        return {
            ok: true,
            canSwap: true,
            action: 'swap',
            row: row,
            col: col,
            rotStep: effectiveRot,
            cells: fp,
            swapTargetId: targetId,
            swapTargetPlacement: displacedFit
        };
    };

    // $attack:<skillId> relic override: at most one slotted
    // $attack relic per actor. Equipping another returns the
    // previously slotted one to party inventory.
    RelicGridManager.getRelicAttackSkillId = function(itemId) {
        return getRelicMeta(itemId).attackSkillId || 0;
    };

    RelicGridManager.getAttackSkillOverride = function(actorOrId) {
        var ids = this._activeRelicItemIdsRef(actorOrId);
        for (var i = 0; i < ids.length; i++) {
            var sid = getRelicMeta(ids[i]).attackSkillId;
            if (sid > 0) return sid;
        }
        return 0;
    };

    RelicGridManager.equipFromInventory = function(actorOrId, itemId, hoveredRow, hoveredCol, rotStep) {
        if (this.isBattleBlocked()) return { ok: false, reason: 'battle' };
        var actor = typeof actorOrId === 'object' && actorOrId ? actorOrId : $gameActors.actor(Number(actorOrId));
        if (!actor) return { ok: false, reason: 'no_actor' };
        var item = $dataItems && $dataItems[itemId];
        if (!item || !isRelicItem(item)) return { ok: false, reason: 'not_relic' };
        if (!$gameParty || $gameParty.numItems(item) <= 0) {
            return { ok: false, reason: 'not_in_inventory' };
        }

        var state = this.getActorState(actor);
        // $attack exclusivity: detach slotted $attack relics first
        // so their cells free up for the incoming relic; restore
        // them untouched if placement fails.
        var detachedAttack = [];
        if (getRelicMeta(itemId).attackSkillId > 0 && state) {
            for (var dk in state.equipped) {
                if (!state.equipped.hasOwnProperty(dk)) continue;
                var dInst = state.equipped[dk];
                if (getRelicMeta(dInst.itemId).attackSkillId > 0) {
                    detachedAttack.push(dInst);
                }
            }
            for (var di = 0; di < detachedAttack.length; di++) {
                clearRelicOccupancy(state, detachedAttack[di].instanceId);
                delete state.equipped[detachedAttack[di].instanceId];
            }
            if (detachedAttack.length > 0) bumpStateEpoch(state.actorId);
        }

        var evalRes = this.evaluatePlacementOrSwap(actor, itemId, hoveredRow, hoveredCol, rotStep, null);
        if (!evalRes.ok) {
            for (var ri = 0; ri < detachedAttack.length; ri++) {
                var rInst = detachedAttack[ri];
                state.equipped[rInst.instanceId] = rInst;
                var rCells = collectFootprintCellsFromAnchor(rInst.itemId, rInst.row, rInst.col, rInst.rotStep, state.size);
                if (rCells) applyRelicOccupancy(state, rInst.instanceId, rCells);
            }
            if (detachedAttack.length > 0) bumpStateEpoch(state.actorId);
            return evalRes;
        }

        var displacedItemId = null;

        if (evalRes.action === 'swap') {
            var oldInst = state.equipped[evalRes.swapTargetId];
            displacedItemId = oldInst.itemId;
            clearRelicOccupancy(state, oldInst.instanceId);
            delete state.equipped[oldInst.instanceId];

            var rePlacedId = generateInstanceId();
            state.equipped[rePlacedId] = {
                instanceId: rePlacedId,
                itemId: displacedItemId,
                row: evalRes.swapTargetPlacement.row,
                col: evalRes.swapTargetPlacement.col,
                rotStep: evalRes.swapTargetPlacement.rotStep
            };
            applyRelicOccupancy(state, rePlacedId, evalRes.swapTargetPlacement.cells);
        }

        $gameParty.loseItem(item, 1, false);

        var newInstId = generateInstanceId();
        state.equipped[newInstId] = {
            instanceId: newInstId,
            itemId: itemId,
            row: evalRes.row,
            col: evalRes.col,
            rotStep: evalRes.rotStep
        };
        applyRelicOccupancy(state, newInstId, evalRes.cells);

        var returnedAttackItemIds = [];
        for (var gi = 0; gi < detachedAttack.length; gi++) {
            var gItem = $dataItems && $dataItems[detachedAttack[gi].itemId];
            if (gItem && $gameParty) gainRelicItemSilently(gItem, 1);
            returnedAttackItemIds.push(detachedAttack[gi].itemId);
        }

        bumpStateEpoch(state.actorId);
        this.refreshActorGrants(actor);
        this.getRelics(actor);

        return {
            ok: true,
            action: evalRes.action,
            instanceId: newInstId,
            swappedItemId: displacedItemId,
            returnedAttackItemIds: returnedAttackItemIds
        };
    };

    RelicGridManager.moveOrSwapEquipped = function(actorOrId, instanceId, hoveredRow, hoveredCol, rotStep) {
        if (this.isBattleBlocked()) return { ok: false, reason: 'battle' };
        var state = this.getActorState(actorOrId);
        if (!state || !state.equipped[instanceId]) {
            return { ok: false, reason: 'not_equipped', wiggle: true };
        }

        var inst = state.equipped[instanceId];
        var evalRes = this.evaluatePlacementOrSwap(state.actorId, inst.itemId, hoveredRow, hoveredCol, rotStep, instanceId);
        if (!evalRes.ok) {
            return evalRes;
        }

        if (evalRes.action === 'swap') {
            var otherInst = state.equipped[evalRes.swapTargetId];
            clearRelicOccupancy(state, instanceId);
            clearRelicOccupancy(state, otherInst.instanceId);

            inst.row = evalRes.row;
            inst.col = evalRes.col;
            inst.rotStep = evalRes.rotStep;
            applyRelicOccupancy(state, instanceId, evalRes.cells);

            otherInst.row = evalRes.swapTargetPlacement.row;
            otherInst.col = evalRes.swapTargetPlacement.col;
            otherInst.rotStep = evalRes.swapTargetPlacement.rotStep;
            applyRelicOccupancy(state, otherInst.instanceId, evalRes.swapTargetPlacement.cells);
        } else {
            clearRelicOccupancy(state, instanceId);
            inst.row = evalRes.row;
            inst.col = evalRes.col;
            inst.rotStep = evalRes.rotStep;
            applyRelicOccupancy(state, instanceId, evalRes.cells);
        }

        bumpStateEpoch(state.actorId);
        this.refreshActorGrants(state.actorId);
        this.getRelics(state.actorId);
        return { ok: true, action: evalRes.action, instanceId: instanceId };
    };

    RelicGridManager.removeEquippedRelic = function(actorOrId, instanceId) {
        if (this.isBattleBlocked()) return { ok: false, reason: 'battle' };
        var state = this.getActorState(actorOrId);
        if (!state || !state.equipped[instanceId]) {
            return { ok: false, reason: 'not_equipped' };
        }

        var inst = state.equipped[instanceId];
        var item = $dataItems && $dataItems[inst.itemId];
        clearRelicOccupancy(state, instanceId);
        delete state.equipped[instanceId];

        if (item && $gameParty) {
            gainRelicItemSilently(item, 1);
        }

        bumpStateEpoch(state.actorId);
        this.refreshActorGrants(state.actorId);
        this.getRelics(state.actorId);
        return { ok: true, itemId: inst.itemId };
    };

    // Internal read-only reference; public getter copies.
    RelicGridManager._activeRelicItemIdsRef = function(actorOrId) {
        var state = this.getActorState(actorOrId);
        if (!state) return [];
        var entry = _validatedStates[state.actorId];
        if (entry && entry.activeIds) return entry.activeIds;
        var ids = [];

        for (var k in state.equipped) {
            if (state.equipped.hasOwnProperty(k)) {
                ids.push(state.equipped[k].itemId);
            }
        }

        for (var fKey in state.fixedDefinitions) {
            if (state.fixedDefinitions.hasOwnProperty(fKey)) {
                var fDef = state.fixedDefinitions[fKey];
                if (fDef && fDef.unlocked) {
                    ids.push(fDef.itemId);
                }
            }
        }
        if (entry) entry.activeIds = ids;
        return ids;
    };

    RelicGridManager.getActiveRelicItemIds = function(actorOrId) {
        return this._activeRelicItemIdsRef(actorOrId).slice();
    };

    function paramKeyFor(paramId) {
        if (typeof paramId === 'number') {
            return PARAM_KEYS[paramId] || '';
        }
        var raw = String(paramId || '').toLowerCase();
        return PARAM_ALIASES[raw] || '';
    }

    function paramTotalsById(totals) {
        var byId = [];
        for (var i = 0; i < PARAM_KEYS.length; i++) {
            byId.push(totals[PARAM_KEYS[i]] || 0);
        }
        return byId;
    }

    function computeParamTotals(manager, actorOrId) {
        var state = manager.getActorState(actorOrId);
        if (!state) return null;
        var entry = _validatedStates[state.actorId];
        if (entry && entry.paramTotals && entry.paramPercentTotals) {
            if (!entry.paramTotalsById) {
                entry.paramTotalsById =
                    paramTotalsById(entry.paramTotals);
            }
            if (!entry.paramPercentTotalsById) {
                entry.paramPercentTotalsById =
                    paramTotalsById(entry.paramPercentTotals);
            }
            return {
                flat: entry.paramTotals,
                percent: entry.paramPercentTotals
            };
        }
        var totals = { mhp: 0, mmp: 0, atk: 0, def: 0, mat: 0, mdf: 0, agi: 0, luk: 0 };
        var percentTotals = { mhp: 0, mmp: 0, atk: 0, def: 0, mat: 0, mdf: 0, agi: 0, luk: 0 };
        var activeIds = manager._activeRelicItemIdsRef(actorOrId);
        for (var i = 0; i < activeIds.length; i++) {
            var meta = getRelicMeta(activeIds[i]);
            for (var pi2 = 0; pi2 < PARAM_KEYS.length; pi2++) {
                var pk = PARAM_KEYS[pi2];
                totals[pk] += (meta.params[pk] || 0);
                percentTotals[pk] +=
                    (meta.paramPercents && meta.paramPercents[pk]) || 0;
            }
        }
        if (entry) {
            entry.paramTotals = totals;
            entry.paramPercentTotals = percentTotals;
            entry.paramTotalsById = paramTotalsById(totals);
            entry.paramPercentTotalsById =
                paramTotalsById(percentTotals);
        }
        return { flat: totals, percent: percentTotals };
    }

    // paramPlus/paramRate run on every actor parameter read --
    // hundreds of times per battle update through the presentation
    // selector alone. Once totals are computed, serve them from
    // the validated entry by numeric param id instead of routing
    // through getActorState (identity walk plus pending-return
    // flush) on every read. Any doubt -- missing/stale entry,
    // replaced state refs, epoch/data-epoch drift, or a pending
    // inventory return waiting to flush -- falls back to the full
    // computeParamTotals path, which revalidates and flushes.
    function fastParamTotal(actorOrId, paramId, percent) {
        var actorId = resolveActorId(actorOrId);
        if (!actorId || typeof $gameSystem === 'undefined' ||
                !$gameSystem || !$gameSystem._relicGridStates) {
            return _paramTotalFastMiss;
        }
        var entry = _validatedStates[actorId];
        if (!entry) return _paramTotalFastMiss;
        var totalsById = percent ? entry.paramPercentTotalsById :
            entry.paramTotalsById;
        if (!totalsById) return _paramTotalFastMiss;
        var state = $gameSystem._relicGridStates[actorId];
        if (!state || state.actorId !== actorId ||
                entry.state !== state ||
                entry.cells !== state.cells ||
                entry.equipped !== state.equipped ||
                entry.fixedDefinitions !== state.fixedDefinitions ||
                entry.size !== state.size ||
                entry.gridSize !== GRID_SIZE ||
                entry.fixedSig !== FIXED_BLUEPRINT_SIG ||
                entry.dataEpoch !== _relicDataEpoch ||
                entry.epoch !== (_stateEpochs[actorId] || 0)) {
            return _paramTotalFastMiss;
        }
        var pending = state._pendingInventoryReturns;
        if (pending && pending.length > 0) {
            return _paramTotalFastMiss;
        }
        if (typeof paramId === 'number') {
            return totalsById[paramId] || 0;
        }
        var key = PARAM_ALIASES[String(paramId || '').toLowerCase()];
        return key ? (totalsById[PARAM_INDEX[key]] || 0) : 0;
    }

    RelicGridManager.computeTotalParamBonus = function(actorOrId, paramId) {
        if (typeof paramId === 'number' && PARAM_KEYS[paramId]) {
            var fastNum = fastParamTotal(actorOrId, paramId, false);
            if (fastNum !== _paramTotalFastMiss) return fastNum;
        }
        var key = paramKeyFor(paramId);
        if (!key) return 0;
        var fast = fastParamTotal(actorOrId, paramId, false);
        if (fast !== _paramTotalFastMiss) return fast;
        var totals = computeParamTotals(this, actorOrId);
        return totals ? (totals.flat[key] || 0) : 0;
    };

    RelicGridManager.computeTotalParamPercent = function(actorOrId, paramId) {
        if (typeof paramId === 'number' && PARAM_KEYS[paramId]) {
            var fastNum = fastParamTotal(actorOrId, paramId, true);
            if (fastNum !== _paramTotalFastMiss) return fastNum;
        }
        var key = paramKeyFor(paramId);
        if (!key) return 0;
        var fast = fastParamTotal(actorOrId, paramId, true);
        if (fast !== _paramTotalFastMiss) return fast;
        var totals = computeParamTotals(this, actorOrId);
        return totals ? (totals.percent[key] || 0) : 0;
    };

    RelicGridManager.getGrantedSkillIds = function(actorOrId) {
        var state = this.getActorState(actorOrId);
        if (!state) return [];
        var entry = _validatedStates[state.actorId];
        if (entry && entry.grantedSkills) return entry.grantedSkills.slice();
        var activeIds = this._activeRelicItemIdsRef(actorOrId);
        var granted = [];
        for (var i = 0; i < activeIds.length; i++) {
            var meta = getRelicMeta(activeIds[i]);
            for (var s = 0; s < meta.skills.length; s++) {
                var sid = meta.skills[s];
                if ($dataSkills && $dataSkills[sid] && granted.indexOf(sid) === -1) {
                    granted.push(sid);
                }
            }
        }
        if (entry) entry.grantedSkills = granted.slice();
        return granted;
    };

    function warnStateToken(itemId, token) {
        var key = itemId + ':' + token;
        if (_stateTokenWarned[key]) return;
        _stateTokenWarned[key] = true;
        if (window.console && console.warn) {
            console.warn('[RelicGridCore] RelicState "' + token +
                '" on item ' + itemId + ' does not resolve to a ' +
                'database state (or is the death state); ignored.');
        }
    }

    // Token: state ID, state name, or BattleStatus $tag. Resolved
    // lazily (database may load after plugin/meta parse) and cached
    // per validated entry; unknown tokens fail closed (C9).
    function resolveRelicStateToken(token, itemId) {
        if (typeof $dataStates === 'undefined' || !$dataStates) return 0;
        var raw = String(token || '').trim().toLowerCase();
        if (!raw) return 0;
        if (/^\d+$/.test(raw)) {
            var byId = Math.floor(Number(raw));
            if (byId > 1 && $dataStates[byId]) return byId;
            warnStateToken(itemId, raw);
            return 0;
        }
        for (var i = 2; i < $dataStates.length; i++) {
            var st = $dataStates[i];
            if (!st) continue;
            if (String(st.name || '').toLowerCase() === raw) return st.id;
            var note = String(st.note || '');
            if (new RegExp('\\$' + raw + '(?![\\w:])', 'i').test(note) ||
                    (raw === 'counter' &&
                     /\$counter:(?:full|partial)/i.test(note))) {
                return st.id;
            }
        }
        warnStateToken(itemId, raw);
        return 0;
    }

    RelicGridManager.getGrantedStateIds = function(actorOrId) {
        var state = this.getActorState(actorOrId);
        if (!state) return [];
        var entry = _validatedStates[state.actorId];
        if (entry && entry.grantedStates) {
            return entry.grantedStates.slice();
        }
        var activeIds = this._activeRelicItemIdsRef(actorOrId);
        var granted = [];
        for (var i = 0; i < activeIds.length; i++) {
            var meta = getRelicMeta(activeIds[i]);
            var tokens = meta.states || [];
            for (var t = 0; t < tokens.length; t++) {
                var sid = resolveRelicStateToken(tokens[t], activeIds[i]);
                if (sid > 1 && granted.indexOf(sid) === -1) {
                    granted.push(sid);
                }
            }
        }
        // Immune first so its negative-clearing wins deterministically.
        if (window.BattleStatus && BattleStatus.getTagForStateId) {
            granted.sort(function(a, b) {
                var ai = BattleStatus.getTagForStateId(a) === 'immune' ? 0 : 1;
                var bi = BattleStatus.getTagForStateId(b) === 'immune' ? 0 : 1;
                return ai - bi;
            });
        }
        if (entry) entry.grantedStates = granted.slice();
        return granted;
    };

    RelicGridManager.getHpDrainPercent = function(actorOrId) {
        if (!resolveActorId(actorOrId)) return 0;
        var state = this.getActorState(actorOrId);
        if (!state) return 0;
        var entry = _validatedStates[state.actorId];
        if (entry && entry.hpDrainPercent != null) {
            return entry.hpDrainPercent;
        }
        var activeIds = this._activeRelicItemIdsRef(actorOrId);
        var total = 0;
        for (var i = 0; i < activeIds.length; i++) {
            total += getRelicMeta(activeIds[i]).hpDrainPercent || 0;
        }
        total = Math.min(100, total);
        if (entry) entry.hpDrainPercent = total;
        return total;
    };

    RelicGridManager.refreshActorGrants = function(actorOrId) {
        var actor = typeof actorOrId === 'object' && actorOrId ? actorOrId : $gameActors.actor(Number(actorOrId));
        if (!actor) return;
        actor.refresh();
    };

    var _RGC_Game_Actor_initMembers = Game_Actor.prototype.initMembers;
    Game_Actor.prototype.initMembers = function() {
        _RGC_Game_Actor_initMembers.call(this);
        this._relicGrantedSkills = [];
        this._relicGrantedStates = [];
    };

    var _RGC_Game_Actor_setup = Game_Actor.prototype.setup;
    Game_Actor.prototype.setup = function(actorId) {
        _RGC_Game_Actor_setup.call(this, actorId);
        RelicGridManager.getActorState(this);
        this.syncRelicSkills();
        this.syncRelicStates();
    };

    var _RGC_Game_Actor_levelUp = Game_Actor.prototype.levelUp;
    Game_Actor.prototype.levelUp = function() {
        _RGC_Game_Actor_levelUp.call(this);
        if (POINTS_PER_LEVEL > 0) {
            // M15: grant once per level ever reached; level down/up
            // cycles must not farm unlock points.
            var state = RelicGridManager.getActorState(this);
            if (state && this._level > state._highestLevelRewarded) {
                var gained = this._level - state._highestLevelRewarded;
                state._highestLevelRewarded = this._level;
                RelicGridManager.grantUnlockPoints(this, POINTS_PER_LEVEL * gained);
            }
        }
    };

    var _RGC_Game_Actor_paramPlus = Game_Actor.prototype.paramPlus;
    Game_Actor.prototype.paramPlus = function(paramId) {
        var basePlus = _RGC_Game_Actor_paramPlus.call(this, paramId);
        return basePlus + RelicGridManager.computeTotalParamBonus(this, paramId);
    };

    var _RGC_Game_Actor_paramRate = Game_Actor.prototype.paramRate;
    Game_Actor.prototype.paramRate = function(paramId) {
        var baseRate = _RGC_Game_Actor_paramRate.call(this, paramId);
        var percent = RelicGridManager.computeTotalParamPercent(this, paramId);
        // Additive percentage points across active relics. The floor
        // prevents a stacked penalty from reversing the parameter;
        // stock Game_BattlerBase.param applies its own minimum.
        return baseRate * Math.max(0, 1 + percent / 100);
    };

    Game_Actor.prototype.syncRelicSkills = function() {
        if (!this._relicGrantedSkills) {
            this._relicGrantedSkills = [];
        }
        // MAJOR-09/24: skills()/refresh() call this constantly; skip when
        // epoch and skill list identity are unchanged. Cache is module
        // scope, not a saved actor field.
        var actorId = this.actorId();
        var epoch = _stateEpochs[actorId] || 0;
        var syncEntry = _syncSkillCache[actorId];
        if (syncEntry && syncEntry.epoch === epoch &&
                syncEntry.skillsRef === this._skills &&
                syncEntry.skillsLen === (this._skills ? this._skills.length : 0) &&
                syncEntry.grantedRef === this._relicGrantedSkills) {
            return;
        }
        var targetSkills = RelicGridManager.getGrantedSkillIds(this);

        for (var i = this._relicGrantedSkills.length - 1; i >= 0; i--) {
            var oldId = this._relicGrantedSkills[i];
            if (targetSkills.indexOf(oldId) === -1) {
                if (this._skills) {
                    var idx = this._skills.indexOf(oldId);
                    if (idx >= 0) {
                        this._skills.splice(idx, 1);
                    }
                }
                this._relicGrantedSkills.splice(i, 1);
            }
        }

        for (var g = 0; g < targetSkills.length; g++) {
            var sid = targetSkills[g];
            // M14: only claim provenance for skills the relic actually
            // added. A naturally learned skill already in _skills must
            // survive relic removal.
            if (this._skills && this._skills.indexOf(sid) === -1) {
                this._skills.push(sid);
                if (this._relicGrantedSkills.indexOf(sid) === -1) {
                    this._relicGrantedSkills.push(sid);
                }
            }
        }
        _syncSkillCache[actorId] = {
            epoch: epoch,
            skillsRef: this._skills,
            skillsLen: this._skills ? this._skills.length : 0,
            grantedRef: this._relicGrantedSkills
        };
    };

    // Permanent relic states: provenance mirrors granted skills.
    // A state already present from another source is not claimed,
    // so unequipping never strips a foreign application; once it
    // expires/is cured, the eraseState hook below re-adds it as
    // relic-owned. Claimed states are marked permanent in
    // BattleStatus bookkeeping so turn ticks never expire them.
    Game_Actor.prototype.syncRelicStates = function() {
        if (!this._relicGrantedStates) this._relicGrantedStates = [];
        if (this._relicStateSyncing) return;
        var target = RelicGridManager.getGrantedStateIds(this);
        this._relicStateSyncing = true;
        try {
            for (var i = this._relicGrantedStates.length - 1; i >= 0; i--) {
                var oldId = this._relicGrantedStates[i];
                if (target.indexOf(oldId) === -1) {
                    this._relicGrantedStates.splice(i, 1);
                    if (this.isStateAffected(oldId)) {
                        this.removeState(oldId);
                    }
                }
            }
            if ((this.hp || 0) <= 0) return;
            for (var g = 0; g < target.length; g++) {
                var sid = target[g];
                if (!this.isStateAffected(sid)) {
                    // Immune (relic or foreign) blocks negative
                    // grants; retrying every refresh would churn.
                    var tag = window.BattleStatus &&
                        BattleStatus.getTagForStateId ?
                        BattleStatus.getTagForStateId(sid) : null;
                    if (tag && BattleStatus.isNegativeTag(tag) &&
                            this.hasSvStatus && this.hasSvStatus('immune')) {
                        continue;
                    }
                    this.addState(sid);
                    if (this.isStateAffected(sid) &&
                            this._relicGrantedStates.indexOf(sid) === -1) {
                        this._relicGrantedStates.push(sid);
                    }
                }
                if (this._relicGrantedStates.indexOf(sid) >= 0 &&
                        this._ensureSvStatusData) {
                    var ownTag = window.BattleStatus &&
                        BattleStatus.getTagForStateId ?
                        BattleStatus.getTagForStateId(sid) : null;
                    if (ownTag) {
                        this._ensureSvStatusData();
                        if (!this._svStatusTurns[ownTag]) {
                            this._svStatusTurns[ownTag] = 9999;
                        }
                        this._svStatusPermanent[ownTag] = true;
                    }
                }
            }
        } finally {
            this._relicStateSyncing = false;
        }
    };

    // Cure/expire/battle-end removal of a relic state reasserts it
    // immediately (permanent while equipped). Death (hp<=0) and
    // unequip (target no longer lists it) do not reassert; revive
    // refresh re-adds. Guard flag prevents recursion via addState.
    if (Game_BattlerBase.prototype.eraseState) {
        var _RGC_GBB_eraseState = Game_BattlerBase.prototype.eraseState;
        Game_BattlerBase.prototype.eraseState = function(stateId) {
            _RGC_GBB_eraseState.call(this, stateId);
            if (this.isActor && this.isActor() &&
                    (this.hp || 0) > 0 && !this._relicStateSyncing &&
                    this.syncRelicStates &&
                    RelicGridManager.getGrantedStateIds(this)
                        .indexOf(stateId) >= 0) {
                // Removal ended any foreign ownership; claim now.
                if (!this._relicGrantedStates) {
                    this._relicGrantedStates = [];
                }
                if (this._relicGrantedStates.indexOf(stateId) === -1) {
                    this._relicGrantedStates.push(stateId);
                }
                this.syncRelicStates();
            }
        };
    }

    var _RGC_Game_Actor_learnSkill = Game_Actor.prototype.learnSkill;
    Game_Actor.prototype.learnSkill = function(skillId) {
        _RGC_Game_Actor_learnSkill.call(this, skillId);
        // M14: learning a relic-granted skill naturally transfers
        // ownership; later relic removal must not delete it.
        if (this._relicGrantedSkills) {
            var idx = this._relicGrantedSkills.indexOf(skillId);
            if (idx >= 0) this._relicGrantedSkills.splice(idx, 1);
        }
        delete _syncSkillCache[this.actorId()];
    };

    var _RGC_Game_Actor_forgetSkill = Game_Actor.prototype.forgetSkill;
    Game_Actor.prototype.forgetSkill = function(skillId) {
        _RGC_Game_Actor_forgetSkill.call(this, skillId);
        delete _syncSkillCache[this.actorId()];
    };

    var _RGC_Game_Actor_refresh = Game_Actor.prototype.refresh;
    Game_Actor.prototype.refresh = function() {
        this.syncRelicSkills();
        this.syncRelicStates();
        _RGC_Game_Actor_refresh.call(this);
    };

    var _RGC_Game_Actor_skills = Game_Actor.prototype.skills;
    Game_Actor.prototype.skills = function() {
        this.syncRelicSkills();
        return _RGC_Game_Actor_skills.call(this);
    };

    // MAJOR-24: state.relics is a derived display list (equipped +
    // inventory snapshot); persisting it leaks stale inventory into the
    // save. Strip it during save serialization, restore after.
    if (typeof DataManager !== 'undefined' && DataManager.makeSaveContents) {
        var _RGC_DataManager_makeSaveContents = DataManager.makeSaveContents;
        DataManager.makeSaveContents = function() {
            var stripped = [];
            var states = ($gameSystem && $gameSystem._relicGridStates) || {};
            for (var k in states) {
                if (!states.hasOwnProperty(k) || !states[k]) continue;
                stripped.push({ state: states[k], relics: states[k].relics });
                states[k].relics = [];
            }
            try {
                return _RGC_DataManager_makeSaveContents.call(this);
            } finally {
                for (var i = 0; i < stripped.length; i++) {
                    stripped[i].state.relics = stripped[i].relics;
                }
            }
        };
    }

    window.RelicGridCore = RelicGridManager;
})();