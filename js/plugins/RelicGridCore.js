/*:
 * @plugindesc v1.3 RelicGridCore: pivot-anchored shapes, edge nudging, <=6x6 rotatable shapes, swap checks, stat/skill grants, and PartyMenu_RelicGridSubView bridge.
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
    var _validationCount = 0;
    var SWAP_CANDIDATE_CAP = 240;
    var _shapeCache = {};
    var _metaCache = {};
    var _nextInstanceSeq = 1;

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

    function getRotatedShapeMatrix(itemId, rotStep) {
        var step = (((Number(rotStep) || 0) % 4) + 4) % 4;
        var base = getBaseShapeMatrix(itemId);
        var current = base;
        for (var s = 0; s < step; s++) {
            current = rotateMatrixCW(current);
        }
        return current;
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
            return [[1]];
        }

        var note = String(item.note);
        var match = note.match(/<RelicShape[^>]*>([\s\S]*?)<\/RelicShape>/i) ||
                    note.match(/<relicShape[^>]*>([\s\S]*?)<\/relicShape>/i);
        if (!match) {
            _shapeCache[itemId] = [[1]];
            return [[1]];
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

    function parseParamTokensInto(rawText, targetParams) {
        if (!rawText || !targetParams) return;
        var tokens = String(rawText).split(',');
        for (var t = 0; t < tokens.length; t++) {
            var part = tokens[t].trim().toLowerCase();
            if (!part) continue;
            var m = part.match(/^([a-z]+)\s*([+-]?\d+(?:\.\d+)?)(%?)$/);
            if (m && m[3] === '%') {
                // Percent params have no defined base; warn instead
                // of silently ignoring (m2).
                if (window.console && console.warn) {
                    console.warn('[RelicGridCore] Percent RelicParam "' +
                        part + '" unsupported; ignored.');
                }
            } else if (m) {
                var alias = PARAM_ALIASES[m[1]];
                var val = Number(m[2]);
                if (alias && isFinite(val)) {
                    targetParams[alias] += Math.round(val);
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
            color: '#f7b643',
            params: { mhp: 0, mmp: 0, atk: 0, def: 0, mat: 0, mdf: 0, agi: 0, luk: 0 },
            skills: [],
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

        var colorMatch = note.match(/<RelicColor:\s*([^>\r\n]+)>/i) || note.match(/<relicColor:\s*([^>\r\n]+)>/i);
        if (colorMatch) {
            meta.color = colorMatch[1].trim();
        }

        var paramMatches = note.match(/<(?:RelicParam|relicStats)\s*:\s*([^>]+)>/gi);
        if (paramMatches) {
            for (var pm = 0; pm < paramMatches.length; pm++) {
                var inner = paramMatches[pm].replace(/^<(?:RelicParam|relicStats)\s*:\s*|\s*>$/gi, '');
                parseParamTokensInto(inner, meta.params);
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

        _metaCache[itemId] = meta;
        return meta;
    }

    function isRelicItem(item) {
        if (!item || !item.note) return false;
        // <relicId:> alone is only an identifier (present on real
        // relics alongside shape/param tags); alone it must not
        // create a phantom 1x1 relic (m2).
        return /<RelicShape|<RelicParam:|<RelicSkill:|<relicStats:|\$attack:\s*\d+/i.test(String(item.note));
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
            entry.grantedSkills = null;
        }
        delete _syncSkillCache[actorId];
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

    function flushPendingInventoryReturns(state) {
        if (!state || !Array.isArray(state._pendingInventoryReturns) ||
                state._pendingInventoryReturns.length === 0) return;
        if (!$gameParty || typeof $gameParty.gainItem !== 'function' || !$dataItems) return;
        var pending = state._pendingInventoryReturns;
        state._pendingInventoryReturns = [];
        for (var i = 0; i < pending.length; i++) {
            var item = $dataItems[pending[i]];
            if (item) $gameParty.gainItem(item, 1, false);
        }
    }

    // M15: reconcile saved state with current params and repair malformed
    // shapes so unguarded state.cells[r][c] access cannot crash.
    function validateActorState(state, actorId, actorObj) {
        if (!state || typeof state !== 'object') return;
        _validationCount++;
        if (!Array.isArray(state._pendingInventoryReturns)) {
            state._pendingInventoryReturns = [];
        }
        if (!Array.isArray(state.relics)) state.relics = [];
        if (!state.equipped || typeof state.equipped !== 'object') state.equipped = {};
        if (!state.fixedDefinitions || typeof state.fixedDefinitions !== 'object') state.fixedDefinitions = {};
        if (typeof state.unlockPoints !== 'number' || isNaN(state.unlockPoints) || state.unlockPoints < 0) {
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
                    if (!cell || typeof cell !== 'object') { sizeOk = false; break; }
                    cell.row = r;
                    cell.col = c;
                    cell.unlocked = !!cell.unlocked;
                    if (cell.occupantId === undefined) cell.occupantId = null;
                    if (cell.fixedRelicId === undefined) cell.fixedRelicId = null;
                }
            }
        }
        if (!sizeOk) {
            // Resize/migrate: preserve unlocked overlap, drop placements
            // that no longer fit, rebuild fixed relics from blueprint.
            var oldCells = Array.isArray(state.cells) ? state.cells : [];
            var fresh = createActorGridState(actorId);
            var overlap = Math.min(GRID_SIZE, oldCells.length);
            for (var mr = 0; mr < overlap; mr++) {
                if (!Array.isArray(oldCells[mr])) continue;
                var overlapC = Math.min(GRID_SIZE, oldCells[mr].length);
                for (var mc = 0; mc < overlapC; mc++) {
                    if (oldCells[mr][mc] && oldCells[mr][mc].unlocked) {
                        fresh.cells[mr][mc].unlocked = true;
                    }
                }
            }
            for (var fKey in fresh.fixedDefinitions) {
                if (!fresh.fixedDefinitions.hasOwnProperty(fKey)) continue;
                var bpForKey = null;
                for (var bpi = 0; bpi < FIXED_RELIC_BLUEPRINT.length; bpi++) {
                    if (FIXED_RELIC_BLUEPRINT[bpi].fixedId === fKey) {
                        bpForKey = FIXED_RELIC_BLUEPRINT[bpi];
                        break;
                    }
                }
                var oldDef = bpForKey
                    ? findCarriedFixedDef(state.fixedDefinitions, bpForKey)
                    : state.fixedDefinitions[fKey];
                if (oldDef && oldDef.unlocked) {
                    fresh.fixedDefinitions[fKey].unlocked = true;
                    var fCells = fresh.fixedDefinitions[fKey].cells;
                    for (var fi = 0; fi < fCells.length; fi++) {
                        fresh.cells[fCells[fi].row][fCells[fi].col].unlocked = true;
                    }
                }
            }
            // MAJOR-08: equipped relics displaced by migration return to
            // party inventory; none are destroyed. If the party does not
            // exist yet (early load), queue the return on saved state.
            for (var eqKey in state.equipped) {
                if (!state.equipped.hasOwnProperty(eqKey)) continue;
                var eqInst = state.equipped[eqKey];
                if (eqInst && eqInst.itemId > 0) {
                    state._pendingInventoryReturns.push(eqInst.itemId);
                }
            }
            state.size = GRID_SIZE;
            state.cells = fresh.cells;
            state.fixedDefinitions = fresh.fixedDefinitions;
            state.equipped = {};
            flushPendingInventoryReturns(state);
        } else {
            // Fixed-relic param changes: drop definitions no longer in the
            // blueprint, add new ones, keep unlocked flags by fixedId.
            var blueprintIds = {};
            for (var bi = 0; bi < FIXED_RELIC_BLUEPRINT.length; bi++) {
                blueprintIds[FIXED_RELIC_BLUEPRINT[bi].fixedId] = true;
            }
            var stale = false;
            for (var sKey in state.fixedDefinitions) {
                if (state.fixedDefinitions.hasOwnProperty(sKey) && !blueprintIds[sKey]) stale = true;
            }
            for (var bj = 0; bj < FIXED_RELIC_BLUEPRINT.length; bj++) {
                var bpj = FIXED_RELIC_BLUEPRINT[bj];
                var curDef = state.fixedDefinitions[bpj.fixedId];
                if (!curDef || curDef.itemId !== bpj.itemId ||
                        curDef.rotStep !== bpj.rotStep ||
                        curDef.anchorRow !== bpj.row || curDef.anchorCol !== bpj.col) {
                    stale = true;
                }
            }
            if (stale) {
                var rebuilt = createActorGridState(actorId);
                for (var rKey in rebuilt.fixedDefinitions) {
                    if (!rebuilt.fixedDefinitions.hasOwnProperty(rKey)) continue;
                    var bpForRKey = null;
                    for (var bqi = 0; bqi < FIXED_RELIC_BLUEPRINT.length; bqi++) {
                        if (FIXED_RELIC_BLUEPRINT[bqi].fixedId === rKey) {
                            bpForRKey = FIXED_RELIC_BLUEPRINT[bqi];
                            break;
                        }
                    }
                    var prevDef = bpForRKey
                        ? findCarriedFixedDef(state.fixedDefinitions, bpForRKey)
                        : state.fixedDefinitions[rKey];
                    if (prevDef && prevDef.unlocked) {
                        rebuilt.fixedDefinitions[rKey].unlocked = true;
                    }
                }
                for (var rr = 0; rr < GRID_SIZE; rr++) {
                    for (var cc = 0; cc < GRID_SIZE; cc++) {
                        state.cells[rr][cc].fixedRelicId =
                            rebuilt.cells[rr][cc].fixedRelicId;
                        if (rebuilt.fixedDefinitions[state.cells[rr][cc].fixedRelicId] &&
                            rebuilt.fixedDefinitions[state.cells[rr][cc].fixedRelicId].unlocked) {
                            state.cells[rr][cc].unlocked = true;
                        }
                    }
                }
                state.fixedDefinitions = rebuilt.fixedDefinitions;
                // MAJOR-08: an equipped relic now overlapping a fixed
                // relic returns to inventory instead of sharing cells.
                var displacedIds = {};
                for (var dr2 = 0; dr2 < GRID_SIZE; dr2++) {
                    for (var dc2 = 0; dc2 < GRID_SIZE; dc2++) {
                        var cell2 = state.cells[dr2][dc2];
                        if (cell2.fixedRelicId && cell2.occupantId) {
                            displacedIds[cell2.occupantId] = true;
                        }
                    }
                }
                for (var dispId in displacedIds) {
                    if (!displacedIds.hasOwnProperty(dispId)) continue;
                    var dispInst = state.equipped[dispId];
                    if (dispInst && dispInst.itemId > 0) {
                        state._pendingInventoryReturns.push(dispInst.itemId);
                    }
                    delete state.equipped[dispId];
                    for (var cr2 = 0; cr2 < GRID_SIZE; cr2++) {
                        for (var cc2 = 0; cc2 < GRID_SIZE; cc2++) {
                            if (state.cells[cr2][cc2].occupantId === dispId) {
                                state.cells[cr2][cc2].occupantId = null;
                            }
                        }
                    }
                }
                flushPendingInventoryReturns(state);
            }
        }

        if (typeof state._highestLevelRewarded !== 'number' ||
            isNaN(state._highestLevelRewarded)) {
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
        var actorId = typeof actorOrId === 'object' && actorOrId ? actorOrId.actorId() : Number(actorOrId);
        if (!actorId || !$gameSystem) return null;
        if (!$gameSystem._relicGridStates) {
            $gameSystem._relicGridStates = {};
        }
        if (!$gameSystem._relicGridStates[actorId]) {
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
                entry.fixedSig !== FIXED_BLUEPRINT_SIG) {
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
                epoch: _stateEpochs[actorId] || 0,
                activeIds: null,
                paramTotals: null,
                grantedSkills: null
            };
        }
        flushPendingInventoryReturns(state);
        return state;
    };

    // Mutation entry points below call this; external editors of grid
    // state must call it too (or replace cells/equipped refs).
    RelicGridManager.invalidateActorState = function(actorOrId) {
        var actorId = typeof actorOrId === 'object' && actorOrId
            ? actorOrId.actorId() : Number(actorOrId);
        if (actorId) bumpStateEpoch(actorId);
    };

    RelicGridManager.validationCount = function() {
        return _validationCount;
    };

    RelicGridManager.getShapeMatrix = function(itemId, rotStep) {
        return getRotatedShapeMatrix(itemId, rotStep);
    };

    RelicGridManager.getPivotCell = function(itemId, rotStep) {
        return getCentermostPivotCell(getRotatedShapeMatrix(itemId, rotStep));
    };

    RelicGridManager.getRelicMeta = function(itemId) {
        return getRelicMeta(itemId);
    };

    RelicGridManager.isRelicItem = function(item) {
        return isRelicItem(item);
    };

    RelicGridManager.getRelics = function(actorOrId) {
        var state = this.getActorState(actorOrId);
        if (!state) return [];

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
                color: eqMeta.color,
                equipped: true
            });
            seenIds[inst.instanceId] = true;
        }

        if ($gameParty && typeof $gameParty.items === 'function') {
            var partyItems = $gameParty.items();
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
                        color: meta.color,
                        equipped: false
                    });
                }
            }
        }

        state.relics = list;
        return list;
    };

    RelicGridManager.getUnequippedRelics = function(actorOrId) {
        var all = this.getRelics(actorOrId);
        return all.filter(function(r) { return r && !r.equipped; });
    };

    RelicGridManager.hasAdjacentUnlocked = function(state, row, col) {
        if (!state || row < 0 || row >= state.size || col < 0 || col >= state.size) return false;
        var dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
        for (var i = 0; i < dirs.length; i++) {
            var nr = row + dirs[i][0];
            var nc = col + dirs[i][1];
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
            var ownCells = {};
            for (var oi = 0; oi < defCells.length; oi++) {
                ownCells[defCells[oi].row * state.size + defCells[oi].col] = true;
            }
            var dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
            for (var di = 0; di < defCells.length && !adjacent; di++) {
                for (var dj = 0; dj < dirs.length; dj++) {
                    var nr = defCells[di].row + dirs[dj][0];
                    var nc = defCells[di].col + dirs[dj][1];
                    if (nr < 0 || nr >= state.size || nc < 0 || nc >= state.size) continue;
                    if (ownCells[nr * state.size + nc]) continue;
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
        var shape = getRotatedShapeMatrix(itemId, rotStep);
        var list = [];
        for (var r = 0; r < shape.length; r++) {
            for (var c = 0; c < shape[r].length; c++) {
                if (!shape[r][c]) continue;
                var gr = anchorRow + r;
                var gc = anchorCol + c;
                if (gr < 0 || gr >= size || gc < 0 || gc >= size) {
                    return null;
                }
                list.push({ row: gr, col: gc });
            }
        }
        return list.length > 0 ? list : null;
    }

    function resolvePivotAnchor(itemId, hoveredRow, hoveredCol, rotStep, size) {
        var shape = getRotatedShapeMatrix(itemId, rotStep);
        var pivot = getCentermostPivotCell(shape);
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

        var candidates = [];
        for (var r = 0; r < state.size; r++) {
            for (var c = 0; c < state.size; c++) {
                candidates.push({ r: r, c: c, d: Math.abs(r - prefR) + Math.abs(c - prefC) });
            }
        }
        candidates.sort(function(a, b) { return a.d - b.d || a.r - b.r || a.c - b.c; });
        if (candidates.length > SWAP_CANDIDATE_CAP) {
            candidates.length = SWAP_CANDIDATE_CAP;
        }

        for (var rotIdx = 0; rotIdx < rotations.length; rotIdx++) {
            var tryRot = rotations[rotIdx];
            for (var i = 0; i < candidates.length; i++) {
                var pos = candidates[i];
                var fp = collectFootprintCellsFromAnchor(itemId, pos.r, pos.c, tryRot, state.size);
                if (!fp) continue;
                var fits = true;
                for (var k = 0; k < fp.length; k++) {
                    var cell = state.cells[fp[k].row][fp[k].col];
                    var occ = occupantAt ? occupantAt(fp[k].row, fp[k].col) : cell.occupantId;
                    if (!cell.unlocked || cell.fixedRelicId || occ) {
                        fits = false;
                        break;
                    }
                }
                if (fits) {
                    return { row: pos.r, col: pos.c, rotStep: tryRot, cells: fp };
                }
            }
        }
        return null;
    }

    function clearRelicOccupancy(state, instanceId) {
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
        var cacheKey = [state.actorId, _stateEpochs[state.actorId] || 0, itemId,
            hoveredRow, hoveredCol, rotStep || 0, movingInstanceId || ''].join('|');
        if (_placementCache[cacheKey]) return _placementCache[cacheKey];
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
        var ids = this.getActiveRelicItemIds(actorOrId);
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
            if (gItem && $gameParty) $gameParty.gainItem(gItem, 1, false);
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
            $gameParty.gainItem(item, 1, false);
        }

        bumpStateEpoch(state.actorId);
        this.refreshActorGrants(state.actorId);
        this.getRelics(state.actorId);
        return { ok: true, itemId: inst.itemId };
    };

    RelicGridManager.getActiveRelicItemIds = function(actorOrId) {
        var state = this.getActorState(actorOrId);
        if (!state) return [];
        var entry = _validatedStates[state.actorId];
        if (entry && entry.activeIds) return entry.activeIds.slice();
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
        if (entry) entry.activeIds = ids.slice();
        return ids;
    };

    RelicGridManager.computeTotalParamBonus = function(actorOrId, paramId) {
        var paramKeys = ['mhp', 'mmp', 'atk', 'def', 'mat', 'mdf', 'agi', 'luk'];
        var key = typeof paramId === 'number' ? paramKeys[paramId] : String(paramId || '').toLowerCase();
        if (!key) return 0;

        var state = this.getActorState(actorOrId);
        if (!state) return 0;
        var entry = _validatedStates[state.actorId];
        if (entry && entry.paramTotals) return entry.paramTotals[key] || 0;
        var totals = { mhp: 0, mmp: 0, atk: 0, def: 0, mat: 0, mdf: 0, agi: 0, luk: 0 };
        var activeIds = this.getActiveRelicItemIds(actorOrId);
        for (var i = 0; i < activeIds.length; i++) {
            var meta = getRelicMeta(activeIds[i]);
            for (var pk in totals) {
                if (totals.hasOwnProperty(pk)) totals[pk] += (meta.params[pk] || 0);
            }
        }
        if (entry) entry.paramTotals = totals;
        return totals[key] || 0;
    };

    RelicGridManager.getGrantedSkillIds = function(actorOrId) {
        var state = this.getActorState(actorOrId);
        if (!state) return [];
        var entry = _validatedStates[state.actorId];
        if (entry && entry.grantedSkills) return entry.grantedSkills.slice();
        var activeIds = this.getActiveRelicItemIds(actorOrId);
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

    RelicGridManager.refreshActorGrants = function(actorOrId) {
        var actor = typeof actorOrId === 'object' && actorOrId ? actorOrId : $gameActors.actor(Number(actorOrId));
        if (!actor) return;
        actor.refresh();
    };

    var _RGC_Game_Actor_initMembers = Game_Actor.prototype.initMembers;
    Game_Actor.prototype.initMembers = function() {
        _RGC_Game_Actor_initMembers.call(this);
        this._relicGrantedSkills = [];
    };

    var _RGC_Game_Actor_setup = Game_Actor.prototype.setup;
    Game_Actor.prototype.setup = function(actorId) {
        _RGC_Game_Actor_setup.call(this, actorId);
        RelicGridManager.getActorState(this);
        this.syncRelicSkills();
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