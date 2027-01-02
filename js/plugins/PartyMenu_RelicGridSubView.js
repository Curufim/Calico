/*:
 * @plugindesc v1.12.1 DoctrineCore Phase 4 Party Menu Relic Grid Sub-View: fixed relic states, icon-or-color mode, locked fixed relics, equip-mode cell desaturation and neon handling highlights, smooth open transitions, wheel scroll, live snake cursor, and compact tooltip.
 * @author
 *
 * @param Image Directory
 * @desc Folder path for UI sprites (with trailing slash). Mini portraits load from img/faces/.
 * @default img/menu/
 *
 * @param Left Arrow Key
 * @desc Keyboard key code for cycling to previous actor tab (default 81 = Q).
 * @default 81
 *
 * @param Right Arrow Key
 * @desc Keyboard key code for cycling to next actor tab (default 69 = E).
 * @default 69
 *
 * @param Rotate Key
 * @desc Keyboard key code for Rotate action (default 82 = R).
 * @default 82
 *
 * @help
 * PartyMenu_RelicGridSubView.js (v1.10)
 * ======================================
 * Load AFTER DoctrineCore.js (hard requirement), RelicGridCore.js and Scene_PartyMenu.js.
 *
 * PORTRAIT: $portrait:<name> -> img/faces/<name>_mini.png in
 * empty_icon_frame_mini.png (img/shared/, 48x48); no tag ->
 * img/faces/actor<id>_mini.png; missing mini = frame only.
 * Dead actors render full grayscale.
 * Inventory and description are separate navy windows bordered by
 * img/menu/panel_border_001.png (48x48 nine-slice, 16px slices),
 * with a 4px gap between them. Their heights animate inversely
 * over 12 frames as Status/Skill/New default Attack lines appear
 * or disappear; the combined top, gap and bottom stay fixed.
 * Missing border art falls back to a plain light outline.
 * Equip mode keeps locked/possible/fixed-locked cells at full
 * opacity with partial desaturation only. Possible cells use
 * grid_2 in Equip mode, making them indistinguishable from locked
 * cells; swapping modes closes/opens them with a white flash at
 * the midpoint while swapping grid_1/grid_2. DoctrineCore neon
 * highlight marks the whole grid in Unlock mode with a 3px
 * invisible bounds pad; in Equip mode adjacent unlocked cells
 * merge into single-entity outer contours at slightly reduced
 * thickness, alongside the inventory window and never the
 * description window.
 */
(function() {
    'use strict';

    if (!window.DoctrineCore) {
        throw new Error('PartyMenu_RelicGridSubView requires DoctrineCore (load DoctrineCore.js first)');
    }
    var DC = window.DoctrineCore;

    var PLUGIN_NAME    = 'PartyMenu_RelicGridSubView';
    var params         = PluginManager.parameters(PLUGIN_NAME);
    var IMG_DIR        = String(params['Image Directory'] || 'img/menu/');
    var SHARED_DIR = 'img/shared/';
    var FACE_DIR       = 'img/faces/';
    var KEY_LEFT_TAB   = Number(params['Left Arrow Key'] != null ? params['Left Arrow Key'] : 81);  // Q
    var KEY_RIGHT_TAB  = Number(params['Right Arrow Key'] != null ? params['Right Arrow Key'] : 69); // E
    var KEY_ROTATE     = Number(params['Rotate Key'] != null ? params['Rotate Key'] : 82);         // R

    // Input._currentState is keyed by mapped symbol, not key code.
    // Resolve through Input.keyMapper at poll time so keys claimed
    // by later plugins (R -> particlePreviewR) still read correctly;
    // an unclaimed configured code gets a fallback symbol on first
    // poll, after every plugin has registered its mappings (N100).
    function configuredKeyHeld(code, fallbackSymbol) {
        if (typeof Input === 'undefined' || !Input._currentState) {
            return false;
        }
        var symbol = Input.keyMapper ? Input.keyMapper[code] : null;
        if (!symbol && Input.keyMapper && fallbackSymbol) {
            Input.keyMapper[code] = fallbackSymbol;
            symbol = fallbackSymbol;
        }
        return !!(symbol && Input._currentState[symbol]);
    }

    function formatRelicPercent(value) {
        var rounded = Math.round(Number(value) * 100) / 100;
        var text = String(rounded);
        return (rounded > 0 ? '+' : '') + text + '%';
    }

    var UNLOCK_INV_DIM_OPACITY    = 180;
    // Unlock mode: window skin desaturates fully with a green cast
    // composed into the desaturation matrix (P5 light green
    // #a7f070). A setBlendColor green is erased under WebGL: the
    // sprite shader applies blend first, the grayscale filter then
    // removes its hue. Equip mode normal.
    // Equip mode: locked/possible cells (and fixed_locked cell +
    // piece) keep full opacity and use partial desaturation only,
    // so handling state remains readable without dimming.
    var UNLOCK_GRAYSCALE_INTENSITY  = 1.00;
    var UNLOCK_GREEN_TINT_INTENSITY = 0.85;
    var UNLOCK_GREEN_TINT_RGB       = { r: 167, g: 240, b: 112 };
    var UNLOCK_TINT_EASE_SPEED      = 0.10;
    var EDIT_DIM_CELL_DESATURATION = 0.60;
    var EDIT_DIM_FADE_STEP        = 13; // ~6 frames = S19 fast 100ms

    var MODE_EDIT_COLOR           = '#a3eebd';
    var MODE_UNLOCK_COLOR         = '#f7b643';

    var SCREEN_W           = Graphics.width || 960;
    var SCREEN_H           = Graphics.height || 540;

    var NINE_CORNER_SIZE   = 32;

    var BTN_SRC_W          = 42;
    var BTN_SRC_H          = 36;
    var BTN_LEFT_W         = 12;
    var BTN_MID_W          = 17;
    var BTN_RIGHT_W        = 12;
    var BTN_RENDER_H       = 36;
    var BTN_MIN_INNER      = 24;
    var BTN_PAD_X          = 2;
    var BTN_GAP_X          = 2;

    var BTN_VIBRATE_FRAMES = DC.motion.FAST;
    var BTN_VIBRATE_AMP_X  = 2.2;
    var BTN_VIBRATE_AMP_Y  = 1.4;

    // Typography — Font Sizes & Text X/Y Offsets
    var BTN_FONT_SIZE          = 15;
    var POINTS_FONT_SIZE       = 15;
    var MODE_BADGE_FONT_SIZE   = 14;
    var INV_HEADER_FONT_SIZE   = 15;
    var INV_ROW_FONT_SIZE      = 14;
    var INV_EMPTY_FONT_SIZE    = 13;
    var INV_BONUS_FONT_SIZE    = 13;
    var TOOLTIP_FONT_SIZE      = INV_ROW_FONT_SIZE;
    var TEXT_OUTLINE_WIDTH     = 2;
    var SMALL_OUTLINE_WIDTH    = 2;

    var INV_HEADER_OFFSET_X    = 0;
    var INV_HEADER_OFFSET_Y    = 0;
    var INV_ROW_TEXT_OFFSET_X  = 0;
    var INV_ROW_TEXT_OFFSET_Y  = 0;
    var INV_META_OFFSET_X      = 0;
    var INV_META_OFFSET_Y      = 0;
    var INV_BONUS_OFFSET_X     = 0;
    var INV_BONUS_OFFSET_Y     = 0;

    // Inventory dot-shape & cell-count badge constants
    var INV_DOT_SIZE           = 3;
    var INV_DOT_GAP            = 1;
    var INV_QTY_SHAPE_GAP      = 8;
    var INV_NAME_QTY_GAP       = 6;
    var INV_PANEL_BORDER       = 'panel_border_001';
    var INV_PANEL_BORDER_SLICE = 16;
    var INV_DESC_GAP           = 4;
    var INV_DESC_LINE_H        = 18;
    var INV_DESC_PAD_Y         = 12;
    var INV_DESC_MIN_H         = INV_DESC_PAD_Y * 2 + INV_DESC_LINE_H;
    var INV_DESC_MAX_H         = INV_DESC_PAD_Y * 2 + INV_DESC_LINE_H * 3;
    var INV_DESC_ANIM_FRAMES   = 12;
    var INV_PANEL_BG           = 'rgba(38,43,68,0.90)';
    var INV_PANEL_FALLBACK_BORDER = 'rgba(244,244,244,0.28)';
    var INV_STAR_COLOR         = '#f7b643';
    var INV_COUNT_COLOR        = '#a3d4fb';
    var INV_CELLS_COLOR        = '#fad18a';

    var ROTATE_BTN_SIZE    = 28;
    var ROTATE_BTN_GAP_X   = 4;

    var PORTRAIT_BOX_SIZE  = 44;
    var PORTRAIT_GAP_X     = 12;

    var GRID_DIM           = (window.RelicGridCore && typeof window.RelicGridCore.gridSize === 'function')
        ? Math.max(4, Math.min(20, window.RelicGridCore.gridSize())) : 20;
    var CELL_SPRITE_SIZE   = 20;
    var GRID_CELL_GAP      = 1;
    var CELL_NEON_THICKNESS = 3.5;
    var GRID_NEON_PAD       = 3;
    var RELIC_MAX_BOX      = 6;
    var PAGE_MARGIN        = 10;
    var PAGE_PAD_X         = 16;
    var PAGE_PAD_Y         = 14;
    var COL_GAP_X          = 12;
    var TOP_ROW_H          = 46;
    var TOP_TO_BODY_GAP    = 8;

    var LIFT_OFFSET_Y      = 4;
    var LIFT_SCALE_BOOST   = 0.08;
    var LIFT_EASE_SPEED    = 0.24;
    var FLASH_WHITE_FRAMES = 5;
    var MODE_SWAP_FRAMES   = DC.motion.STANDARD; // 12f / 200ms
    var MODE_SWAP_MIN_SCALE_X = 0.08;
    var MODE_SWAP_MIN_SCALE_Y = 0.82;
    var DROP_BOUNCE_AMP    = 2.6;
    var DROP_SETTLE_SPEED  = 0.26;

    var WIGGLE_DURATION    = DC.motion.STANDARD;
    var WIGGLE_AMPLITUDE_X = 6;
    var WIGGLE_FREQ        = 1.25;

    var PAGE_TRANS_SPEED   = 1 / DC.motion.STANDARD;
    var PAGE_SLIDE_X       = 28;

    var SNAKE_THICKNESS    = 2;
    var SNAKE_LENGTH       = 48;
    var SNAKE_SPEED        = 1.4;

    var ATTR_COLORS = {
        ATK: 'rgba(240,145,162,0.58)',
        AGI: 'rgba(142,166,243,0.58)',
        DEF: 'rgba(136,229,168,0.58)',
        LCK: 'rgba(249,153,121,0.58)',
        LUK: 'rgba(249,153,121,0.58)'
    };

    // S24/C2/C5 bounded caches. Keys are item ids / names / text;
    // clear-all at cap. Bitmap entries validate by identity where
    // the source can change (meta object, shape reference, data
    // epoch); names/text are static authored content.
    var CACHE_CAP = 256;
    var _gridBitmapCache = {};
    var _gridBitmapCacheSize = 0;
    var _fallbackCellBmps = {};
    var _fallbackRotateBmp = null;
    var _cellCursorBmp = null;
    var _attrPartsCache = {};
    var _attrPartsCacheSize = 0;
    var _textWidthCache = {};
    var _textWidthCacheSize = 0;
    var _offsetsCache = {};
    var _offsetsCacheSize = 0;
    var _bonusTextCache = {};
    var _bonusTextCacheSize = 0;
    var _compactTextCache = {};
    var _compactTextCacheSize = 0;
    var _portraitNameCache = {};
    var BLEND_CLEAR = [0, 0, 0, 0];
    var _blendScratch = [0, 0, 0, 0];
    var _toneScratch = [0, 0, 0, 0];
    var PARAM_ORDER = ['mhp', 'mmp', 'atk', 'def',
        'mat', 'mdf', 'agi', 'luk'];
    var PARAM_LABELS = {
        mhp: 'Max HP', mmp: 'Max MP', atk: 'ATK', def: 'DEF',
        mat: 'MAT', mdf: 'MDF', agi: 'AGI', luk: 'LUK'
    };
    var PARAM_SHORT_LABELS = {
        mhp: 'HP', mmp: 'MP', atk: 'ATK', def: 'DEF',
        mat: 'MAT', mdf: 'MDF', agi: 'AGI', luk: 'LUK'
    };
    var FOCUS_ORDER = ['btn_rotate', 'btn_mode', 'btn_cancel',
        'btn_save'];
    var NEON_DIR_PREFERENCE = [1, 0, 3, 2];
    var NEON_COORDS = [0];
    for (var _nc = 0; _nc < GRID_DIM * 2 - 1; _nc++) {
        NEON_COORDS.push(NEON_COORDS[_nc] + (_nc % 2 === 0 ?
            CELL_SPRITE_SIZE : GRID_CELL_GAP));
    }

    function textWidthCached(text, fontSize) {
        var key = fontSize + '|' + text;
        var hit = _textWidthCache[key];
        if (hit != null) return hit;
        var width = DC.text.width(text, fontSize);
        if (_textWidthCacheSize >= CACHE_CAP) {
            _textWidthCache = {};
            _textWidthCacheSize = 0;
        }
        _textWidthCache[key] = width;
        _textWidthCacheSize++;
        return width;
    }

    function coreEpochs(actor) {
        var core = window.RelicGridCore;
        return {
            state: core && core.stateEpoch && actor ?
                core.stateEpoch(actor) : 0,
            data: core && core.dataEpoch ? core.dataEpoch() : 0
        };
    }
    // Builds one neon polygon per connected unlocked-cell entity.
    // Coordinate compression keeps the exact 20px cells and 1px
    // gaps: occupied bands are cells, bridges between orthogonal
    // neighbours, and corner junctions for L/T/cross shapes. The
    // directed boundary therefore omits every shared internal edge
    // while disconnected groups (including diagonal-only contact)
    // remain separate. Enclosed holes keep their inner boundary.
    function buildCellNeonEntries(unlocked, originX, originY) {
        var bands = GRID_DIM * 2 - 1;
        var occupied = [];
        var i, r, c;
        for (i = 0; i < bands * bands; i++) occupied.push(false);
        function cellAt(row, col) {
            return row >= 0 && row < GRID_DIM &&
                col >= 0 && col < GRID_DIM &&
                !!unlocked[row * GRID_DIM + col];
        }
        for (r = 0; r < GRID_DIM; r++) {
            for (c = 0; c < GRID_DIM; c++) {
                if (!cellAt(r, c)) continue;
                occupied[(r * 2) * bands + c * 2] = true;
                if (cellAt(r, c + 1)) {
                    occupied[(r * 2) * bands + c * 2 + 1] = true;
                }
                if (cellAt(r + 1, c)) {
                    occupied[(r * 2 + 1) * bands + c * 2] = true;
                }
            }
        }
        for (r = 0; r < GRID_DIM - 1; r++) {
            for (c = 0; c < GRID_DIM - 1; c++) {
                var tl = cellAt(r, c), tr = cellAt(r, c + 1);
                var bl = cellAt(r + 1, c), br = cellAt(r + 1, c + 1);
                var count = (tl ? 1 : 0) + (tr ? 1 : 0) +
                    (bl ? 1 : 0) + (br ? 1 : 0);
                if (count >= 3) {
                    occupied[(r * 2 + 1) * bands + c * 2 + 1] = true;
                }
            }
        }

        var coords = NEON_COORDS;
        var vertexCols = bands + 1;
        var edgesByStart = [];
        for (i = 0; i < vertexCols * vertexCols; i++) {
            edgesByStart.push([]);
        }
        function addEdge(x1, y1, x2, y2, dir) {
            var edge = {
                from: y1 * vertexCols + x1,
                to: y2 * vertexCols + x2,
                dir: dir,
                used: false
            };
            edgesByStart[edge.from].push(edge);
        }
        function occupiedAt(br, bc) {
            return br >= 0 && br < bands && bc >= 0 && bc < bands &&
                occupied[br * bands + bc];
        }
        for (var br = 0; br < bands; br++) {
            for (var bc = 0; bc < bands; bc++) {
                if (!occupiedAt(br, bc)) continue;
                // Directions: 0 east, 1 south, 2 west, 3 north.
                // Each directed edge keeps occupied area on its right.
                if (!occupiedAt(br - 1, bc)) {
                    addEdge(bc, br, bc + 1, br, 0);
                }
                if (!occupiedAt(br, bc + 1)) {
                    addEdge(bc + 1, br, bc + 1, br + 1, 1);
                }
                if (!occupiedAt(br + 1, bc)) {
                    addEdge(bc + 1, br + 1, bc, br + 1, 2);
                }
                if (!occupiedAt(br, bc - 1)) {
                    addEdge(bc, br + 1, bc, br, 3);
                }
            }
        }

        function nextEdge(vertex, incomingDir) {
            var candidates = edgesByStart[vertex];
            // Right turn first separates diagonal pinch points into
            // their own loops; then straight, left, and back.
            var preference = NEON_DIR_PREFERENCE;
            for (var p = 0; p < preference.length; p++) {
                var wanted = (incomingDir + preference[p]) % 4;
                for (var e = 0; e < candidates.length; e++) {
                    if (!candidates[e].used &&
                            candidates[e].dir === wanted) {
                        return candidates[e];
                    }
                }
            }
            return null;
        }

        var entries = [];
        for (i = 0; i < edgesByStart.length; i++) {
            for (var j = 0; j < edgesByStart[i].length; j++) {
                var first = edgesByStart[i][j];
                if (first.used) continue;
                var points = [];
                var current = first;
                var start = first.from;
                var lastDir = -1;
                var guard = bands * bands * 4 + 4;
                while (current && !current.used && guard-- > 0) {
                    current.used = true;
                    if (current.dir !== lastDir) {
                        points.push({
                            x: originX + coords[current.from % vertexCols],
                            y: originY + coords[Math.floor(
                                current.from / vertexCols)]
                        });
                    }
                    lastDir = current.dir;
                    if (current.to === start) break;
                    current = nextEdge(current.to, current.dir);
                }
                if (points.length < 4) continue;
                var minX = Infinity, minY = Infinity;
                var maxX = -Infinity, maxY = -Infinity;
                for (var k = 0; k < points.length; k++) {
                    minX = Math.min(minX, points[k].x);
                    minY = Math.min(minY, points[k].y);
                    maxX = Math.max(maxX, points[k].x);
                    maxY = Math.max(maxY, points[k].y);
                }
                entries.push({
                    x: minX, y: minY,
                    w: Math.max(1, maxX - minX),
                    h: Math.max(1, maxY - minY),
                    points: points
                });
            }
        }
        return entries;
    }

    // Draws text segment by segment; ATK/AGI/DEF/LCK substrings always
    // take their attribute color, including inside relic names.
    function drawAttrText(bmp, text, x, y, fontSize, baseColor, lineH, maxW) {
        var raw = String(text == null ? '' : text);
        var parts = _attrPartsCache[raw];
        if (!parts) {
            parts = raw.replace(/LUK/g, 'LCK')
                .split(/(ATK|AGI|DEF|LCK)/g);
            if (_attrPartsCacheSize >= CACHE_CAP) {
                _attrPartsCache = {};
                _attrPartsCacheSize = 0;
            }
            _attrPartsCache[raw] = parts;
            _attrPartsCacheSize++;
        }
        var cx = Math.round(x);
        var limit = (maxW != null) ? Math.round(x + maxW) : Infinity;
        bmp.fontSize = fontSize;
        for (var i = 0; i < parts.length; i++) {
            var part = parts[i];
            if (!part) continue;
            var w = textWidthCached(part, fontSize);
            if (cx + w > limit) {
                var fit = Math.floor((limit - cx) / fontSize);
                if (fit <= 0) break;
                part = part.substring(0, fit);
                w = textWidthCached(part, fontSize);
            }
            bmp.textColor = ATTR_COLORS[part] || baseColor;
            bmp.drawText(part, cx, Math.round(y), w + 4, lineH, 'left');
            cx += w;
            if (cx >= limit) break;
        }
        bmp.textColor = baseColor;
        return cx - Math.round(x);
    }

    function getModeAccentColor(mode) {
        return mode === 'unlock' ? MODE_UNLOCK_COLOR : MODE_EDIT_COLOR;
    }

    function loadGridBitmap(name) {
        if (!name) return null;
        var cached = _gridBitmapCache[name];
        if (cached !== undefined) return cached;
        var clean = String(name).replace(/\.png$/i, '').trim();
        var bmp = clean ? DC.skin.load(
            clean === 'empty_icon_frame_mini' ? SHARED_DIR : IMG_DIR,
            clean) : null;
        if (_gridBitmapCacheSize >= CACHE_CAP) {
            _gridBitmapCache = {};
            _gridBitmapCacheSize = 0;
        }
        _gridBitmapCache[name] = bmp;
        _gridBitmapCacheSize++;
        return bmp;
    }

    // Mini portrait: $portrait:<name> -> img/faces/<name>_mini.png;
    // no tag -> img/faces/actor<id>_mini.png. Missing mini shows
    // nothing (frame still renders); no fallback to the full
    // portrait or to actor1.
    function resolveActorPortraitName(actor) {
        if (!actor) return null;
        var dataActor = actor.actor ? actor.actor() : null;
        var note = dataActor && dataActor.note ? String(dataActor.note) : '';
        var id = actor.actorId ? actor.actorId() : 1;
        var hit = _portraitNameCache[id];
        if (hit && hit.note === note) return hit.name;
        var match = note.match(/\$portrait\s*:\s*([^\s\r\n<>,]+)/i);
        var name = (match && match[1]) ?
            match[1].replace(/\.png$/i, '').trim() : 'actor' + id;
        _portraitNameCache[id] = { note: note, name: name };
        return name;
    }

    function loadPortraitBitmap(actor) {
        var name = resolveActorPortraitName(actor);
        if (!name) return null;
        return DC.skin.load(FACE_DIR, name + '_mini');
    }

    function getFallbackCellBitmap(kind) {
        if (_fallbackCellBmps[kind]) return _fallbackCellBmps[kind];
        var size = CELL_SPRITE_SIZE;
        var bmp = DC.cache.bitmap('relicCellFallback|' + kind, size, size,
            function(bmp, ctx) {
                ctx.save();
                // Shape-coded to match grid_0/1/2: state must survive
                // equip-mode desaturation without relying on hue.
                ctx.fillStyle = '#262b44';
                ctx.fillRect(0, 0, size, size);
                if (kind === 'unlocked' || kind === 'fixed_unlocked') {
                    ctx.fillStyle = '#333c57';
                    ctx.fillRect(2, 2, size - 4, size - 4);
                    ctx.strokeStyle = '#41a6f6';
                    ctx.lineWidth = 1;
                    ctx.strokeRect(0.5, 0.5, size - 1, size - 1);
                    ctx.strokeStyle = '#94b0c2';
                    ctx.beginPath();
                    ctx.moveTo(10, 6);
                    ctx.lineTo(14, 10);
                    ctx.lineTo(10, 14);
                    ctx.lineTo(6, 10);
                    ctx.closePath();
                    ctx.stroke();
                    ctx.fillStyle = '#41a6f6';
                    ctx.fillRect(9, 9, 2, 2);
                } else if (kind === 'possible') {
                    ctx.strokeStyle = '#ffcd75';
                    ctx.lineWidth = 1;
                    ctx.beginPath();
                    ctx.moveTo(6, 0.5); ctx.lineTo(0.5, 0.5); ctx.lineTo(0.5, 6);
                    ctx.moveTo(14, 0.5); ctx.lineTo(19.5, 0.5); ctx.lineTo(19.5, 6);
                    ctx.moveTo(6, 19.5); ctx.lineTo(0.5, 19.5); ctx.lineTo(0.5, 14);
                    ctx.moveTo(14, 19.5); ctx.lineTo(19.5, 19.5); ctx.lineTo(19.5, 14);
                    ctx.stroke();
                    ctx.strokeStyle = '#ef7d57';
                    ctx.beginPath();
                    ctx.moveTo(6, 2.5); ctx.lineTo(2.5, 2.5); ctx.lineTo(2.5, 6);
                    ctx.moveTo(14, 2.5); ctx.lineTo(17.5, 2.5); ctx.lineTo(17.5, 6);
                    ctx.moveTo(6, 17.5); ctx.lineTo(2.5, 17.5); ctx.lineTo(2.5, 14);
                    ctx.moveTo(14, 17.5); ctx.lineTo(17.5, 17.5); ctx.lineTo(17.5, 14);
                    ctx.stroke();
                    ctx.fillStyle = '#a7f070';
                    ctx.fillRect(9, 6, 2, 8);
                    ctx.fillRect(6, 9, 8, 2);
                    ctx.fillStyle = '#f4f4f4';
                    ctx.fillRect(9, 9, 2, 2);
                } else {
                    ctx.strokeStyle = '#566c86';
                    ctx.lineWidth = 1;
                    ctx.strokeRect(0.5, 0.5, size - 1, size - 1);
                    ctx.strokeStyle = '#333c57';
                    ctx.beginPath();
                    ctx.moveTo(4, 4); ctx.lineTo(16, 16);
                    ctx.moveTo(16, 4); ctx.lineTo(4, 16);
                    ctx.stroke();
                    ctx.fillStyle = '#333c57';
                    ctx.fillRect(8, 8, 4, 4);
                    ctx.strokeStyle = '#566c86';
                    ctx.strokeRect(8.5, 8.5, 3, 3);
                }
                ctx.restore();
            });
        _fallbackCellBmps[kind] = bmp;
        return bmp;
    }

    function getFallbackRotateBitmap() {
        if (_fallbackRotateBmp) return _fallbackRotateBmp;
        var size = ROTATE_BTN_SIZE;
        _fallbackRotateBmp = DC.cache.bitmap(
            'relicRotateFallback', size, size,
            function(bmp, ctx) {
                ctx.save();
                ctx.fillStyle = 'rgba(40,52,104,0.94)';
                ctx.fillRect(0, 0, size, size);
                ctx.strokeStyle = '#f7b643';
                ctx.lineWidth = 2;
                ctx.strokeRect(1, 1, size - 2, size - 2);
                ctx.beginPath();
                ctx.arc(size * 0.5, size * 0.5, size * 0.28,
                    -Math.PI * 0.75, Math.PI * 0.65);
                ctx.stroke();
                ctx.restore();
            });
        return _fallbackRotateBmp;
    }

    // Unlock-mode window tint: desaturation with green cast on the
    // inner piece only (border untinted); cells, pieces and text keep
    // their own colors. WebGL: green is composed into the
    // ColorMatrixFilter matrix (luminance scaled per channel
    // toward #a7f070), because blend color renders before the
    // filter and grayscale erases it. Canvas fallback: blend
    // color applies after saturation there, so it stays visible.
    function applyProgressiveUnlockTintToSprite(sprite, amt) {
        if (!sprite) return;
        var clamped = DC.motion.clamp01(amt || 0);
        if (clamped <= 0.0005) {
            DC.state.clearDesaturation(sprite);
            sprite.setBlendColor(BLEND_CLEAR);
            return;
        }
        var grayAmt = DC.motion.clamp01(UNLOCK_GRAYSCALE_INTENSITY) * clamped;
        var filter = DC.state.setDesaturation(sprite, grayAmt);
        if (filter) {
            sprite.setBlendColor(BLEND_CLEAR);
            var t = DC.motion.clamp01(UNLOCK_GREEN_TINT_INTENSITY);
            var vr = 1 + (UNLOCK_GREEN_TINT_RGB.r / 255 * 1.25 - 1) * t;
            var vg = 1 + (UNLOCK_GREEN_TINT_RGB.g / 255 * 1.25 - 1) * t;
            var vb = 1 + (UNLOCK_GREEN_TINT_RGB.b / 255 * 1.25 - 1) * t;
            var keep = 1 - clamped;
            var wr = 0.299 * clamped, wg = 0.587 * clamped, wb = 0.114 * clamped;
            filter.matrix = [
                keep + vr * wr, vr * wg, vr * wb, 0,
                vg * wr, keep + vg * wg, vg * wb, 0,
                vb * wr, vb * wg, keep + vb * wb, 0,
                0, 0, 0, 1
            ];
        } else {
            _blendScratch[0] = Math.round(UNLOCK_GREEN_TINT_RGB.r);
            _blendScratch[1] = Math.round(UNLOCK_GREEN_TINT_RGB.g);
            _blendScratch[2] = Math.round(UNLOCK_GREEN_TINT_RGB.b);
            _blendScratch[3] = Math.round(255 * 0.40 * clamped);
            sprite.setBlendColor(_blendScratch);
        }
    }

    // S22 width single-sourced in DoctrineCore.button.width.

    function createModeButton(label, keyName, explicitWidth) {
        // S22 canonical width formula, widened to the widest label
        // in the row so every button renders at one explicit width.
        var width = explicitWidth || DC.button.width(label);
        var btn = DC.button.create({
            label: label, sheet: 'button', dir: SHARED_DIR,
            width: width, height: BTN_RENDER_H, fontSize: BTN_FONT_SIZE,
            color: MODE_EDIT_COLOR,
            leftW: BTN_LEFT_W, midW: BTN_MID_W, rightW: BTN_RIGHT_W,
            srcH: BTN_SRC_H
        });
        btn._keyName = keyName;
        btn._anchorX = 0;
        btn._anchorY = 0;
        btn._btnW = width;
        btn._btnH = BTN_RENDER_H;
        btn._focused = false;
        btn._selectedMode = false;
        btn._vibrateFrames = 0;
        btn._consumerLabel = label;
        btn._consumerColor = MODE_EDIT_COLOR;
        btn._sheetSynced = false;
        return btn;
    }

    function gainRelicItemSilently(item, amount) {
        var gain = function() {
            $gameParty.gainItem(item, amount, false);
        };
        // Snapshot restoration is an internal relic transfer, not
        // a pickup: keep it out of LogWindow without consuming a
        // pending suppressNextPickup count.
        if (window.LogWindow &&
                typeof LogWindow.withItemGainsSuppressed ===
                    'function') {
            LogWindow.withItemGainsSuppressed(gain);
        } else {
            gain();
        }
    }

    function captureRelicSessionSnapshot(actor, gridState) {
        var partyCounts = {};
        if (window.$dataItems && window.$gameParty) {
            for (var id = 1; id < $dataItems.length; id++) {
                var item = $dataItems[id];
                if (!item) continue;
                var isRelic = window.RelicGridCore && typeof window.RelicGridCore.isRelicItem === 'function'
                    ? window.RelicGridCore.isRelicItem(item)
                    : false;
                if (isRelic) {
                    partyCounts[id] = $gameParty.numItems(item);
                }
            }
        }
        var clonedGrid = null;
        if (gridState) {
            try {
                clonedGrid = JSON.parse(JSON.stringify(gridState));
            } catch (e) {
                clonedGrid = null;
            }
        }
        return {
            actorId: actor && actor.actorId ? actor.actorId() : null,
            gridState: clonedGrid,
            partyCounts: partyCounts
        };
    }

    function restoreRelicSessionSnapshot(actor, gridState, snapshot, skipPartyCounts) {
        if (!snapshot) return;
        if (gridState && snapshot.gridState) {
            var src = snapshot.gridState;
            gridState.size = src.size;
            gridState.unlockPoints = src.unlockPoints;
            if (Array.isArray(src.cells)) {
                gridState.cells = JSON.parse(JSON.stringify(src.cells));
            }
            if (src.fixedDefinitions) {
                gridState.fixedDefinitions = JSON.parse(JSON.stringify(src.fixedDefinitions));
            }
            if (src.equipped) {
                gridState.equipped = JSON.parse(JSON.stringify(src.equipped));
            }
            if (Array.isArray(src.relics)) {
                gridState.relics = JSON.parse(JSON.stringify(src.relics));
            }
            if (typeof src._highestLevelRewarded === 'number') {
                gridState._highestLevelRewarded = src._highestLevelRewarded;
            }
            gridState._pendingInventoryReturns =
                Array.isArray(src._pendingInventoryReturns)
                    ? src._pendingInventoryReturns.slice() : [];
        }

        if (!skipPartyCounts && snapshot.partyCounts && window.$dataItems && window.$gameParty) {
            for (var idStr in snapshot.partyCounts) {
                if (!snapshot.partyCounts.hasOwnProperty(idStr)) continue;
                var itemId = Number(idStr);
                var item = $dataItems[itemId];
                if (!item) continue;
                var targetNum = snapshot.partyCounts[idStr];
                var currentNum = $gameParty.numItems(item);
                if (currentNum < targetNum) {
                    gainRelicItemSilently(item, targetNum - currentNum);
                } else if (currentNum > targetNum) {
                    $gameParty.loseItem(item, currentNum - targetNum, false);
                }
            }
        }

        if (window.RelicGridCore) {
            // MAJOR-09: restored refs/contents invalidate cached
            // validation, bonuses, skills and placement evaluations.
            if (typeof window.RelicGridCore.invalidateActorState === 'function' && actor) {
                window.RelicGridCore.invalidateActorState(actor);
            }
            if (typeof window.RelicGridCore.getRelics === 'function' && actor) {
                window.RelicGridCore.getRelics(actor);
            }
            if (typeof window.RelicGridCore.refreshActorGrants === 'function' && actor) {
                window.RelicGridCore.refreshActorGrants(actor);
            }
        }
    }

    // ================================================================
    // ES5-Safe 6x6 Relic Shape Helpers + Centermost Filled Pivot
    // ================================================================
    function makeZeroMatrix6x6() {
        var box = [];
        for (var r = 0; r < RELIC_MAX_BOX; r++) {
            var row = [];
            for (var c = 0; c < RELIC_MAX_BOX; c++) {
                row.push(0);
            }
            box.push(row);
        }
        return box;
    }

    function normalizeRelicMatrix6x6(relic) {
        var box = makeZeroMatrix6x6();

        if (relic && Array.isArray(relic.shape) && relic.shape.length > 0) {
            for (var sr = 0; sr < Math.min(RELIC_MAX_BOX, relic.shape.length); sr++) {
                var row = relic.shape[sr];
                if (!Array.isArray(row)) continue;
                for (var sc = 0; sc < Math.min(RELIC_MAX_BOX, row.length); sc++) {
                    if (row[sc]) box[sr][sc] = 1;
                }
            }
        } else if (relic && relic.itemId && window.RelicGridCore && typeof window.RelicGridCore.getShapeMatrix === 'function') {
            var mat = window.RelicGridCore.getShapeMatrix(relic.itemId, 0);
            for (var mr = 0; mr < Math.min(RELIC_MAX_BOX, mat.length); mr++) {
                for (var mc = 0; mc < Math.min(RELIC_MAX_BOX, mat[mr].length); mc++) {
                    if (mat[mr][mc]) box[mr][mc] = 1;
                }
            }
        } else {
            box[0][0] = 1;
        }

        var any = false;
        for (var ar = 0; ar < RELIC_MAX_BOX; ar++) {
            for (var ac = 0; ac < RELIC_MAX_BOX; ac++) {
                if (box[ar][ac]) any = true;
            }
        }
        if (!any) box[0][0] = 1;
        return box;
    }

    function rotateMatrix6x6CW(box) {
        var rotated = makeZeroMatrix6x6();
        for (var r = 0; r < RELIC_MAX_BOX; r++) {
            for (var c = 0; c < RELIC_MAX_BOX; c++) {
                rotated[r][c] = box[RELIC_MAX_BOX - 1 - c][r] ? 1 : 0;
            }
        }

        var minR = RELIC_MAX_BOX, minC = RELIC_MAX_BOX;
        for (var rr = 0; rr < RELIC_MAX_BOX; rr++) {
            for (var cc = 0; cc < RELIC_MAX_BOX; cc++) {
                if (rotated[rr][cc]) {
                    if (rr < minR) minR = rr;
                    if (cc < minC) minC = cc;
                }
            }
        }

        var compacted = makeZeroMatrix6x6();
        for (var nr = 0; nr < RELIC_MAX_BOX; nr++) {
            for (var nc = 0; nc < RELIC_MAX_BOX; nc++) {
                var sr = nr + minR;
                var sc = nc + minC;
                if (sr < RELIC_MAX_BOX && sc < RELIC_MAX_BOX && rotated[sr][sc]) {
                    compacted[nr][nc] = 1;
                }
            }
        }
        return compacted;
    }

    function findCentermostPivot(offsets) {
        if (!offsets || offsets.length === 0) return { dr: 0, dc: 0 };
        var sumR = 0;
        var sumC = 0;
        for (var i = 0; i < offsets.length; i++) {
            sumR += offsets[i].dr;
            sumC += offsets[i].dc;
        }
        var avgR = sumR / offsets.length;
        var avgC = sumC / offsets.length;
        var best = offsets[0];
        var bestDistSq = (best.dr - avgR) * (best.dr - avgR) + (best.dc - avgC) * (best.dc - avgC);
        for (var j = 1; j < offsets.length; j++) {
            var cand = offsets[j];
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

    function computeRotatedRelicOffsets(relic, rotationStep) {
        var box = normalizeRelicMatrix6x6(relic);
        var steps = (((rotationStep || 0) % 4) + 4) % 4;
        for (var i = 0; i < steps; i++) {
            box = rotateMatrix6x6CW(box);
        }
        var offsets = [];
        var maxR = 0, maxC = 0;
        for (var r = 0; r < RELIC_MAX_BOX; r++) {
            for (var c = 0; c < RELIC_MAX_BOX; c++) {
                if (box[r][c]) {
                    offsets.push({ dr: r, dc: c });
                    if (r > maxR) maxR = r;
                    if (c > maxC) maxC = c;
                }
            }
        }
        var pivot = findCentermostPivot(offsets);
        return {
            offsets: offsets,
            spanRows: maxR + 1,
            spanCols: maxC + 1,
            pivot: pivot
        };
    }

    // S24/C1: 6x6 normalize+rotate ran per configure/drag frame/
    // grouped entry. Cache per item+rotation, validated by shape
    // reference and core data epoch. Result is shared read-only.
    function getRotatedRelicOffsets(relic, rotationStep) {
        if (!relic || !relic.itemId) {
            return computeRotatedRelicOffsets(relic, rotationStep);
        }
        var steps = (((rotationStep || 0) % 4) + 4) % 4;
        var core = window.RelicGridCore;
        var dataEpoch = core && core.dataEpoch ? core.dataEpoch() : 0;
        var key = relic.itemId + '|' + steps + '|' + dataEpoch;
        var hit = _offsetsCache[key];
        if (hit && hit.shapeRef === (relic.shape || null)) {
            return hit.data;
        }
        var data = computeRotatedRelicOffsets(relic, steps);
        if (_offsetsCacheSize >= CACHE_CAP) {
            _offsetsCache = {};
            _offsetsCacheSize = 0;
        }
        if (!_offsetsCache[key]) _offsetsCacheSize++;
        _offsetsCache[key] = {
            shapeRef: relic.shape || null, data: data
        };
        return data;
    }

    // ================================================================
    // Sprite_GridCellTile – 20x20 px Cell with Lift, Flash & Drop
    // ================================================================
    function Sprite_GridCellTile() { this.initialize.apply(this, arguments); }
    Sprite_GridCellTile.prototype = Object.create(Sprite.prototype);
    Sprite_GridCellTile.prototype.constructor = Sprite_GridCellTile;

    Sprite_GridCellTile.prototype.initialize = function(row, col, baseX, baseY) {
        Sprite.prototype.initialize.call(this);
        this._row = row;
        this._col = col;
        this._baseX = baseX;
        this._baseY = baseY;
        this.anchor.x = 0.5;
        this.anchor.y = 0.5;
        this._centerX = baseX + CELL_SPRITE_SIZE * 0.5;
        this._centerY = baseY + CELL_SPRITE_SIZE * 0.5;
        this.x = this._centerX;
        this.y = this._centerY;

        this._bmpUnlocked = loadGridBitmap('grid_0');
        this._bmpPossible = loadGridBitmap('grid_1');
        this._bmpLocked   = loadGridBitmap('grid_2');

        this._stateKind = 'locked';
        this._selectedForUnlock = false;
        this._dimmedInEdit = false;
        this._possibleAsLocked = true;
        this._desatAmt = 0;

        this._liftAmt = 0;
        this._flashFrames = 0;
        this._modeSwapFrames = 0;
        this._modeSwapSwapped = true;
        this._dropVelY = 0;
        this._dropOffsetY = 0;
        this._pendingDrop = false;
        this._lastAppliedBmp = null;

        this.applyState('locked', false, false);
    };

    Sprite_GridCellTile.prototype._displayKind = function(kind) {
        // Logical possible cells deliberately read as locked in
        // Equip mode; only Unlock mode reveals grid_1.
        return (kind === 'possible' && this._possibleAsLocked) ?
            'locked' : kind;
    };

    Sprite_GridCellTile.prototype._resolveBitmapForKind = function(kind) {
        // MAJOR-14: fixed_unlocked draws the unlocked bitmap under its
        // piece (previously the locked bitmap); fixed_locked = locked.
        var displayKind = this._displayKind(kind);
        var primary = (displayKind === 'unlocked' ||
                displayKind === 'fixed_unlocked') ? this._bmpUnlocked
                    : displayKind === 'possible' ? this._bmpPossible
                    : this._bmpLocked;
        if (primary && primary.isReady() && primary.width > 0 && primary.height > 0) {
            return primary;
        }
        return getFallbackCellBitmap(displayKind);
    };

    Sprite_GridCellTile.prototype.applyState = function(kind, isSelected,
            isDimmedInEdit, possibleAsLocked) {
        var sel = (kind === 'possible') ? !!isSelected : false;
        var dim = !!isDimmedInEdit;
        var asLocked = (kind === 'possible') ? !!possibleAsLocked : true;
        // MAJOR-23: dirty check; refresh passes over 400 tiles only
        // touch tiles whose displayed state actually changed.
        if (this._stateKind === kind && this._selectedForUnlock === sel &&
                this._dimmedInEdit === dim &&
                this._possibleAsLocked === asLocked &&
                this._modeSwapFrames <= 0 && this._lastAppliedBmp) {
            return;
        }
        this._stateKind = kind;
        this._selectedForUnlock = sel;
        this._dimmedInEdit = dim;
        this._possibleAsLocked = asLocked;
        if (kind !== 'possible') {
            this._modeSwapFrames = 0;
            this._modeSwapSwapped = true;
        } else if (this._modeSwapFrames > 0) {
            // Settled target recorded; bitmap swaps at the closed
            // midpoint in update(), not during the refresh pass.
            return;
        }
        var bmp = this._resolveBitmapForKind(kind);
        this._bmpPending = (bmp ===
            getFallbackCellBitmap(this._displayKind(kind)));
        if (bmp !== this._lastAppliedBmp) {
            this.bitmap = bmp;
            if (bmp) {
                this.setFrame(0, 0, bmp.width, bmp.height);
            }
            this._lastAppliedBmp = bmp;
        }
        // Opacity and partial desaturation ease toward the dim
        // targets in update() (P1/S1).
    };

    Sprite_GridCellTile.prototype.triggerUnlockConfirmEffect = function() {
        this._selectedForUnlock = false;
        this._flashFrames = FLASH_WHITE_FRAMES;
        this._pendingDrop = true;
        this._dropOffsetY = -LIFT_OFFSET_Y;
        this._dropVelY = 1.4;
        _blendScratch[0] = 255; _blendScratch[1] = 255;
        _blendScratch[2] = 255; _blendScratch[3] = 235;
        this.setBlendColor(_blendScratch);
    };

    Sprite_GridCellTile.prototype.triggerPossibleModeSwap = function() {
        if (this._stateKind !== 'possible') return;
        this._selectedForUnlock = false;
        this._modeSwapFrames = MODE_SWAP_FRAMES;
        this._modeSwapSwapped = false;
    };

    Sprite_GridCellTile.prototype.resetVisuals = function() {
        this._selectedForUnlock = false;
        this._liftAmt = 0;
        this._flashFrames = 0;
        this._modeSwapFrames = 0;
        this._modeSwapSwapped = true;
        this._dropOffsetY = 0;
        this._dropVelY = 0;
        this._pendingDrop = false;
        this.x = this._centerX;
        this.y = this._centerY;
        this.scale.x = 1;
        this.scale.y = 1;
        this.opacity = 255;
        this._desatAmt = 0;
        this.setColorTone(BLEND_CLEAR);
        this.setBlendColor(BLEND_CLEAR);
    };

    Sprite_GridCellTile.prototype.update = function() {
        Sprite.prototype.update.call(this);
        // MAJOR-23: 400 tiles exist while the scene exists; inactive
        // (relic view closed) tiles do no work, and idle active tiles
        // skip transform writes entirely.
        if (!this._gridViewActive) return;
        var targetOpacity = 255;
        var targetDesat = this._dimmedInEdit ? EDIT_DIM_CELL_DESATURATION : 0;
        var animating = this._flashFrames > 0 || this._modeSwapFrames > 0 ||
            this._pendingDrop ||
            Math.abs(this._dropOffsetY) > 0.01 || Math.abs(this._dropVelY) > 0.01 ||
            this.opacity !== targetOpacity ||
            Math.abs(this._desatAmt - targetDesat) > 0.001 ||
            this._liftAmt !== ((this._stateKind === 'possible' && this._selectedForUnlock) ? 1 : 0);
        var bmpPending = !!this._bmpPending;
        if (!animating && !bmpPending) return;

        if (this._flashFrames <= 0 && this._modeSwapFrames <= 0 && bmpPending) {
            var desiredBmp = this._resolveBitmapForKind(this._stateKind);
            if (desiredBmp !== this._lastAppliedBmp) {
                this.bitmap = desiredBmp;
                if (desiredBmp) {
                    this.setFrame(0, 0, desiredBmp.width,
                        desiredBmp.height);
                }
                this._lastAppliedBmp = desiredBmp;
            }
            this._bmpPending = (desiredBmp ===
                getFallbackCellBitmap(this._displayKind(this._stateKind)));
        }

        var modeSwapScaleX = 1;
        var modeSwapScaleY = 1;
        if (this._modeSwapFrames > 0) {
            this._modeSwapFrames--;
            var swapProgress = 1 -
                this._modeSwapFrames / Math.max(1, MODE_SWAP_FRAMES);
            if (!this._modeSwapSwapped && swapProgress >= 0.5) {
                var swapBmp = this._resolveBitmapForKind(this._stateKind);
                this.bitmap = swapBmp;
                if (swapBmp) {
                    this.setFrame(0, 0, swapBmp.width, swapBmp.height);
                }
                this._lastAppliedBmp = swapBmp;
                this._bmpPending = (swapBmp ===
                    getFallbackCellBitmap(this._displayKind(this._stateKind)));
                this._modeSwapSwapped = true;
            }
            var closedAmt = swapProgress < 0.5 ?
                DC.motion.easeInCubic(swapProgress * 2) :
                1 - DC.motion.easeOutCubic((swapProgress - 0.5) * 2);
            modeSwapScaleX = 1 - (1 - MODE_SWAP_MIN_SCALE_X) * closedAmt;
            modeSwapScaleY = 1 - (1 - MODE_SWAP_MIN_SCALE_Y) * closedAmt;
            var swapAlpha = Math.round(235 *
                Math.sin(Math.PI * DC.motion.clamp01(swapProgress)));
            _blendScratch[0] = 255; _blendScratch[1] = 255;
            _blendScratch[2] = 255;
            _blendScratch[3] = Math.max(0, swapAlpha);
            this.setBlendColor(_blendScratch);
            if (this._modeSwapFrames === 0 && this._flashFrames <= 0) {
                this.setBlendColor(BLEND_CLEAR);
            }
        } else if (this._flashFrames > 0) {
            this._flashFrames--;
            var alpha = Math.round(235 * (this._flashFrames / Math.max(1, FLASH_WHITE_FRAMES)));
            _blendScratch[0] = 255; _blendScratch[1] = 255;
            _blendScratch[2] = 255;
            _blendScratch[3] = Math.max(0, alpha);
            this.setBlendColor(_blendScratch);
            if (this._flashFrames === 0) {
                this.setBlendColor(BLEND_CLEAR);
            }
        }

        var targetLift = (this._stateKind === 'possible' && this._selectedForUnlock) ? 1 : 0;
        this._liftAmt += (targetLift - this._liftAmt) * LIFT_EASE_SPEED;
        if (Math.abs(targetLift - this._liftAmt) < 0.005) {
            this._liftAmt = targetLift;
        }

        if (this._pendingDrop) {
            this._dropOffsetY += this._dropVelY;
            if (this._dropOffsetY >= 0) {
                this._dropOffsetY = 0;
                this._dropVelY = -DROP_BOUNCE_AMP;
                this._pendingDrop = false;
            } else {
                this._dropVelY += 0.55;
            }
        } else if (Math.abs(this._dropOffsetY) > 0.01 || Math.abs(this._dropVelY) > 0.01) {
            var springForce = -this._dropOffsetY * DROP_SETTLE_SPEED;
            this._dropVelY = (this._dropVelY + springForce) * 0.72;
            this._dropOffsetY += this._dropVelY;
        } else {
            this._dropOffsetY = 0;
            this._dropVelY = 0;
        }

        var liftY = -this._liftAmt * LIFT_OFFSET_Y;
        var scaleVal = 1 + this._liftAmt * LIFT_SCALE_BOOST + Math.max(0, -this._dropOffsetY) * 0.012;

        this.x = this._centerX;
        this.y = Math.round((this._centerY + liftY + this._dropOffsetY) * 100) / 100;
        this.scale.x = scaleVal * modeSwapScaleX;
        this.scale.y = scaleVal * modeSwapScaleY;

        // Equip mode: locked/possible cells ease into partial
        // desaturation at full opacity (color-tone gray, no per-cell
        // filter pass over 400 tiles); unlocked cells stay normal.
        // Unlock mode target is 0: cells full saturation.
        if (this.opacity !== targetOpacity) {
            var diff = targetOpacity - this.opacity;
            var step = diff > 0 ? Math.min(diff, EDIT_DIM_FADE_STEP)
                                : Math.max(diff, -EDIT_DIM_FADE_STEP);
            this.opacity += step;
        }
        if (Math.abs(this._desatAmt - targetDesat) > 0.001) {
            var dDiff = targetDesat - this._desatAmt;
            var dStep = EDIT_DIM_CELL_DESATURATION *
                EDIT_DIM_FADE_STEP / 75;
            this._desatAmt += dDiff > 0 ? Math.min(dDiff, dStep)
                                        : Math.max(dDiff, -dStep);
            _toneScratch[0] = 0; _toneScratch[1] = 0;
            _toneScratch[2] = 0;
            _toneScratch[3] = Math.round(255 * this._desatAmt);
            this.setColorTone(_toneScratch);
        }
    };

    // ================================================================
    // Sprite_RelicBlockPiece – Icon-or-Color, Fixed Grey State & Pivot
    // ================================================================
    function Sprite_RelicBlockPiece() { this.initialize.apply(this, arguments); }
    Sprite_RelicBlockPiece._singularWarned = {};
    Sprite_RelicBlockPiece.prototype = Object.create(Sprite.prototype);
    Sprite_RelicBlockPiece.prototype.constructor = Sprite_RelicBlockPiece;

    Sprite_RelicBlockPiece.prototype.initialize = function() {
        Sprite.prototype.initialize.call(this);
        this._baseX = 0;
        this._baseY = 0;
        this._wiggleFrames = 0;
        this._dropOffsetY = 0;
        this._dropVelY = 0;
        this._rotAnimFrames = 0;
        this._rotAnimDir = 1;
        this._sig = '';
        this._isGhost = false;
        this._showPivotDot = false;
        this._fixedLocked = false;
        this._dimInEdit = false;
        this._desatAmt = 0;
        this._targetOpacity = 255;
        this._targetDesatAmt = 0;
        this._blendCleared = false;
        this._assetPending = false;
        this._settledX = null;
        this._settledY = null;
    };

    Sprite_RelicBlockPiece.prototype.resetVisuals = function() {
        this._dimInEdit = false;
        this._desatAmt = 0;
        this._targetOpacity = 255;
        this._targetDesatAmt = 0;
        this.opacity = 255;
        DC.state.clearDesaturation(this);
        this.setColorTone(BLEND_CLEAR);
        this.setBlendColor(BLEND_CLEAR);
        this._blendCleared = true;
        this._settledX = null;
        this._settledY = null;
    };

    Sprite_RelicBlockPiece.prototype.triggerWiggle = function() {
        this._wiggleFrames = WIGGLE_DURATION;
    };

    Sprite_RelicBlockPiece.prototype.triggerDropAnim = function() {
        this._dropOffsetY = -12;
        this._dropVelY = 1.8;
    };

    Sprite_RelicBlockPiece.prototype.triggerRotateAnim = function(dir) {
        this._rotAnimFrames = 8;
        this._rotAnimDir = dir || 1;
    };

    Sprite_RelicBlockPiece.prototype.configure = function(relic, rotStep, screenX, screenY, isGhost, isValidPlacement, showPivotDot, isFixedLocked, dimInEdit) {
        this._baseX = screenX;
        this._baseY = screenY;
        this._isGhost = !!isGhost;
        this._fixedLocked = !!isFixedLocked;
        var drawDot = !!showPivotDot;

        var shapeData = getRotatedRelicOffsets(relic, rotStep);
        var pitch = CELL_SPRITE_SIZE + GRID_CELL_GAP;
        var boxW = Math.max(CELL_SPRITE_SIZE, shapeData.spanCols * pitch - GRID_CELL_GAP);
        var boxH = Math.max(CELL_SPRITE_SIZE, shapeData.spanRows * pitch - GRID_CELL_GAP);

        var iconName = relic && (relic.icon || relic.sprite);
        var iBmp = iconName ? loadGridBitmap(iconName) : null;
        var hasIcon = !!(iBmp && iBmp.isReady() && iBmp.width > 0 && iBmp.height > 0);
        var singularName = relic && relic.singularSprite;
        var sBmp = singularName ? loadGridBitmap(singularName) : null;
        var baseData = singularName ? getRotatedRelicOffsets(relic, 0) : null;
        // Authored singular sprites are exact cell multiples
        // (trimmed shape cols*20 by rows*20). The 1px grid gaps are
        // inserted by the renderer when it slices the sprite into
        // cells; they are not part of the authored image.
        var singularCols = 0;
        var singularRows = 0;
        if (baseData && baseData.offsets.length) {
            var minBaseR = baseData.offsets[0].dr;
            var maxBaseR = baseData.offsets[0].dr;
            var minBaseC = baseData.offsets[0].dc;
            var maxBaseC = baseData.offsets[0].dc;
            for (var bi = 1; bi < baseData.offsets.length; bi++) {
                minBaseR = Math.min(minBaseR, baseData.offsets[bi].dr);
                maxBaseR = Math.max(maxBaseR, baseData.offsets[bi].dr);
                minBaseC = Math.min(minBaseC, baseData.offsets[bi].dc);
                maxBaseC = Math.max(maxBaseC, baseData.offsets[bi].dc);
            }
            singularCols = maxBaseC - minBaseC + 1;
            singularRows = maxBaseR - minBaseR + 1;
        }
        var singularW = singularCols * CELL_SPRITE_SIZE;
        var singularH = singularRows * CELL_SPRITE_SIZE;
        var hasSingular = !!(sBmp && sBmp.isReady() &&
            sBmp.width === singularW && sBmp.height === singularH);
        if (singularName && sBmp && sBmp.isReady() && !hasSingular &&
                !Sprite_RelicBlockPiece._singularWarned[singularName]) {
            Sprite_RelicBlockPiece._singularWarned[singularName] = true;
            console.warn('[RelicGrid] RelicSprite "' + singularName + '" is ' +
                sBmp.width + 'x' + sBmp.height + ', expected ' +
                singularW + 'x' + singularH + '; using per-cell fallback.');
        }

        this._assetPending = !!((iBmp && !iBmp.isReady()) ||
            (sBmp && !sBmp.isReady()));
        var sig = (relic && (relic.id || relic.instanceId ||
                relic.itemId) ?
            (relic.id || relic.instanceId || relic.itemId) : 'rel') +
            '|' + (rotStep || 0) + '|' + boxW + '|' + boxH + '|' +
            (this._isGhost ? 1 : 0) + '|' +
            (isValidPlacement === false ? 0 : 1) + '|' +
            (drawDot ? 1 : 0) + '|' +
            (hasSingular ? ('singular:' + singularName) :
                hasIcon ? ('icon:' + iconName) :
                ('color:' + (relic && relic.color ?
                    relic.color : '#f7b643')));

        if (sig !== this._sig) {
            this._sig = sig;
            this._rebuildBitmap(relic, shapeData, boxW, boxH, this._isGhost, isValidPlacement, drawDot, hasIcon, iBmp, rotStep || 0, hasSingular ? sBmp : null);
        }

        // N13: fixed_locked piece uses the exact cell tone target:
        // equip desaturation matches fixed_locked cells at full
        // opacity; unlock restores full color. update() eases
        // values at the cell transition rate. No separate slate
        // blend or stronger fixed-piece desaturation remains.
        this._dimInEdit = !!dimInEdit;
        this._targetOpacity = this._isGhost ? 225 : 255;
        this._targetDesatAmt = (!this._isGhost && this._dimInEdit)
            ? EDIT_DIM_CELL_DESATURATION : 0;
        if (!this._blendCleared) {
            this.setBlendColor(BLEND_CLEAR);
            this._blendCleared = true;
        }
        if (this._isGhost) {
            this.opacity = this._targetOpacity;
            if (this._desatAmt !== 0) {
                this._desatAmt = 0;
                DC.state.clearDesaturation(this);
                this.setColorTone(BLEND_CLEAR);
            }
        }

        if (this._wiggleFrames <= 0) {
            this.x = Math.round(this._baseX);
            this.y = Math.round(this._baseY + this._dropOffsetY);
        }
    };

    Sprite_RelicBlockPiece.prototype._rebuildBitmap = function(relic, shapeData, boxW, boxH, isGhost, isValidPlacement, drawDot, hasIcon, iBmp, rotStep, singularBmp) {
        var bmp = new Bitmap(boxW, boxH);
        var ctx = bmp._context;
        var pitch = CELL_SPRITE_SIZE + GRID_CELL_GAP;
        var offsets = shapeData.offsets;

        if (singularBmp) {
            // One authored sprite over the whole shape, authored at
            // exact 20px cell multiples with no gap pixels. Rotate
            // in cell space first, then slice into 20x20 cells and
            // place each cell on the 21px grid pitch. This keeps
            // every authored pixel native, leaves the 1px gaps
            // transparent, and prevents overlap into neighbour
            // cells. Rotation swaps the cell counts on odd steps.
            var rot = (((Number(rotStep) || 0) % 4) + 4) % 4;
            var rotW = (rot % 2) ? singularBmp.height : singularBmp.width;
            var rotH = (rot % 2) ? singularBmp.width : singularBmp.height;
            var rotCanvas = document.createElement('canvas');
            rotCanvas.width = rotW;
            rotCanvas.height = rotH;
            var rotCtx = rotCanvas.getContext('2d');
            rotCtx.translate(rotW / 2, rotH / 2);
            rotCtx.rotate(rot * Math.PI / 2);
            rotCtx.drawImage(singularBmp._canvas || singularBmp._image,
                -singularBmp.width / 2, -singularBmp.height / 2);
            var minR = offsets.length ? offsets[0].dr : 0;
            var minC = offsets.length ? offsets[0].dc : 0;
            for (var oi = 1; oi < offsets.length; oi++) {
                minR = Math.min(minR, offsets[oi].dr);
                minC = Math.min(minC, offsets[oi].dc);
            }
            var tileCols = Math.floor(rotW / CELL_SPRITE_SIZE);
            var tileRows = Math.floor(rotH / CELL_SPRITE_SIZE);
            for (var tr = 0; tr < tileRows; tr++) {
                for (var tc = 0; tc < tileCols; tc++) {
                    ctx.drawImage(rotCanvas,
                        tc * CELL_SPRITE_SIZE, tr * CELL_SPRITE_SIZE,
                        CELL_SPRITE_SIZE, CELL_SPRITE_SIZE,
                        (minC + tc) * pitch, (minR + tr) * pitch,
                        CELL_SPRITE_SIZE, CELL_SPRITE_SIZE);
                }
            }
        } else if (hasIcon) {
            for (var j = 0; j < offsets.length; j++) {
                var ix = offsets[j].dc * pitch;
                var iy = offsets[j].dr * pitch;
                bmp.blt(iBmp, 0, 0, iBmp.width, iBmp.height, ix, iy, CELL_SPRITE_SIZE, CELL_SPRITE_SIZE);
            }
        } else {
            var fillCol = relic && relic.color ? relic.color : '#f7b643';
            if (isGhost && isValidPlacement === false) {
                fillCol = 'rgba(220,87,111,0.78)';
            }
            ctx.save();
            for (var i = 0; i < offsets.length; i++) {
                var cx = offsets[i].dc * pitch;
                var cy = offsets[i].dr * pitch;
                ctx.fillStyle = fillCol;
                ctx.fillRect(cx, cy, CELL_SPRITE_SIZE, CELL_SPRITE_SIZE);
                ctx.strokeStyle = isGhost && isValidPlacement === false ? '#f3a7b5' : '#f4f4f4';
                ctx.lineWidth = 1.5;
                ctx.strokeRect(cx + 0.75, cy + 0.75, CELL_SPRITE_SIZE - 1.5, CELL_SPRITE_SIZE - 1.5);
            }
            ctx.restore();
        }

        if (drawDot && shapeData.pivot) {
            var px = shapeData.pivot.dc * pitch + CELL_SPRITE_SIZE * 0.5;
            var py = shapeData.pivot.dr * pitch + CELL_SPRITE_SIZE * 0.5;
            ctx.save();
            ctx.beginPath();
            ctx.arc(px, py, 2.5, 0, Math.PI * 2);
            ctx.fillStyle = '#f4f4f4';
            ctx.fill();
            ctx.lineWidth = 1;
            ctx.strokeStyle = 'rgba(38,43,68,0.85)';
            ctx.stroke();
            ctx.restore();
        }

        bmp._setDirty();
        this.bitmap = bmp;
    };

    Sprite_RelicBlockPiece.prototype.update = function() {
        Sprite.prototype.update.call(this);
        // C3 settled exit: no transform/opacity writes while the
        // piece cannot change (placed pieces are mostly settled).
        if (this._wiggleFrames <= 0 && this._rotAnimFrames <= 0 &&
                this._dropOffsetY === 0 &&
                (this._isGhost ||
                    this.opacity === this._targetOpacity) &&
                (this._isGhost ||
                    Math.abs(this._desatAmt -
                        this._targetDesatAmt) <= 0.001) &&
                this._settledX === Math.round(this._baseX) &&
                this._settledY === Math.round(this._baseY) &&
                this.scale.x === 1 && this.scale.y === 1) {
            return;
        }

        // N13: identical opacity/desaturation cadence to grid cells.
        if (!this._isGhost && this.opacity !== this._targetOpacity) {
            var opacityDiff = this._targetOpacity - this.opacity;
            var opacityStep = opacityDiff > 0
                ? Math.min(opacityDiff, EDIT_DIM_FADE_STEP)
                : Math.max(opacityDiff, -EDIT_DIM_FADE_STEP);
            this.opacity += opacityStep;
        }
        if (!this._isGhost &&
                Math.abs(this._desatAmt - this._targetDesatAmt) > 0.001) {
            var desatDiff = this._targetDesatAmt - this._desatAmt;
            var desatStep = EDIT_DIM_CELL_DESATURATION *
                EDIT_DIM_FADE_STEP / 75;
            this._desatAmt += desatDiff > 0
                ? Math.min(desatDiff, desatStep)
                : Math.max(desatDiff, -desatStep);
            if (this._desatAmt <= 0.001) {
                this._desatAmt = 0;
                DC.state.clearDesaturation(this);
                this.setColorTone(BLEND_CLEAR);
            } else {
                DC.state.setDesaturation(this, this._desatAmt);
            }
        }

        if (this._dropOffsetY < 0) {
            this._dropVelY += 0.45;
            this._dropOffsetY += this._dropVelY;
            if (this._dropOffsetY >= 0) {
                this._dropOffsetY = 0;
                this._dropVelY = 0;
            }
        } else {
            this._dropOffsetY = 0;
            this._dropVelY = 0;
        }

        var scaleBoost = 1;
        if (this._rotAnimFrames > 0) {
            this._rotAnimFrames--;
            var t = this._rotAnimFrames / 8;
            scaleBoost = 1 + Math.sin((1 - t) * Math.PI) * 0.16;
        }
        this.scale.x = scaleBoost;
        this.scale.y = scaleBoost;

        if (this._wiggleFrames > 0) {
            this._wiggleFrames--;
            var decay = this._wiggleFrames / Math.max(1, WIGGLE_DURATION);
            var phase = (WIGGLE_DURATION - this._wiggleFrames) * WIGGLE_FREQ;
            var dx = Math.sin(phase) * WIGGLE_AMPLITUDE_X * decay;
            this.x = Math.round(this._baseX + dx);
            this.y = Math.round(this._baseY + this._dropOffsetY);
            if (this._wiggleFrames === 0) {
                this.x = Math.round(this._baseX);
                this.y = Math.round(this._baseY + this._dropOffsetY);
            }
            this._settledX = null;
            this._settledY = null;
        } else {
            this.x = Math.round(this._baseX);
            this.y = Math.round(this._baseY + this._dropOffsetY);
            if (this._dropOffsetY === 0 &&
                    this._rotAnimFrames <= 0) {
                this._settledX = this.x;
                this._settledY = this.y;
            } else {
                this._settledX = null;
                this._settledY = null;
            }
        }
    };

    // ================================================================
    // PartyMenu_RelicGridSubViewController
    // ================================================================
    function PartyMenu_RelicGridSubViewController(scene) {
        this._scene = scene;
        this._visible = false;
        this._openProgress = 0;
        this._mode = 'edit';
        this._focusTarget = 'btn_mode';
        this._gridRow = 0;
        this._gridCol = 0;
        this._selectedUnlockCell = null;

        this._relicRotation = 0;
        this._heldRelic = null;
        this._invIndex = 0;
        this._sessionSnapshot = null;
        this._sessionSnapshots = {};
        this._sessionCommitted = true;

        this._hoverKey = '';
        this._hoverRelic = null;
        this._wheelDeltaAccum = 0;
        this._infoPanelSnap = true;
        this._infoPanelAnim = null;
        this._rotateVibrateFrames = 0;
        this._rotateBaseX = 0;
        this._rotateBaseY = 0;

        this._onWheel = function(event) {
            if (!this._visible || !event) return;
            var deltaY = event.deltaY || 0;
            if (deltaY === 0) return;
            this._wheelDeltaAccum += deltaY;
            if (Math.abs(this._wheelDeltaAccum) >= 24) {
                var dir = this._wheelDeltaAccum > 0 ? 1 : -1;
                this._wheelDeltaAccum = 0;
                this._scrollInventoryBy(dir, false);
            }
        }.bind(this);

        if (typeof document !== 'undefined' && document.addEventListener) {
            document.addEventListener('wheel', this._onWheel, { passive: true });
        }

        this._unlockTintTarget = 0;
        this._unlockTintCurrent = 0;
        // S24 dirty-check state. _viewGen bumps on open/close so a
        // reopened view redraws once even if inputs match the
        // previous session (neon sprites hide on close).
        this._viewGen = 0;
        this._groupedCacheList = null;
        this._groupedCache = null;
        this._groupedUnequippedCount = 0;
        this._findMapList = null;
        this._findMap = null;
        this._metricsKey = '';
        this._metricsCache = null;
        this._fixedCacheDefs = null;
        this._fixedCacheSig = '';
        this._fixedCacheEntries = null;
        this._gridTilesSig = '';
        this._gridTilesCells = null;
        this._gridTilesDefs = null;
        this._infoPanelSig = '';
        this._infoPanelList = null;
        this._relicsGhostSig = '';
        this._relicsGhostDefs = null;
        this._topBarSig = '';
        this._snakeColor = '';
        this._transitionSettled = false;
        this._cursorX = 0;
        this._cursorY = 0;
        this._hitScratch = { target: null, row: 0, col: 0,
            invRow: 0, startRow: 0 };
        this._hoverScratch = { key: '', relic: null };
        this._hoverKeyId = null;
        this._hoverKeyText = '';
        this._tooltipTextKey = null;
        this._tooltipTextItem = null;
        this._tooltipText = '';
        this._focusBoundsScratch = { x: 0, y: 0, w: 0, h: 0 };
        this._dragSig = '';
        this._unlockedCells = [];
        for (var _uc = 0; _uc < GRID_DIM * GRID_DIM; _uc++) {
            this._unlockedCells.push(false);
        }
        this._snakeRect = { x: 0, y: 0, w: 64, h: 32, init: false };
        this._lastMouseX = -1;
        this._lastMouseY = -1;
        this._prevLeftHeld = false;
        this._prevRightHeld = false;
        this._prevRotateHeld = false;

        this._createLayers();
    }

    PartyMenu_RelicGridSubViewController.prototype._resetHoverTooltip = function() {
        this._tooltipTextKey = null;
        if (this._tooltipSpr) this._tooltipSpr.hide();
    };

    PartyMenu_RelicGridSubViewController.prototype._setUnlockTintTarget = function(isUnlockMode, instant) {
        this._unlockTintTarget = isUnlockMode ? 1 : 0;
        if (instant) {
            this._unlockTintCurrent = this._unlockTintTarget;
            this._applyUnlockTint();
        }
    };

    PartyMenu_RelicGridSubViewController.prototype._applyUnlockTint = function() {
        if (!this._bgWindow || !this._bgWindow._innerPart) return;
        applyProgressiveUnlockTintToSprite(
            this._bgWindow._innerPart, this._unlockTintCurrent);
    };

    PartyMenu_RelicGridSubViewController.prototype._updateUnlockTint = function() {
        if (Math.abs(this._unlockTintTarget - this._unlockTintCurrent) > 0.001) {
            this._unlockTintCurrent +=
                (this._unlockTintTarget - this._unlockTintCurrent) * UNLOCK_TINT_EASE_SPEED;
            if (Math.abs(this._unlockTintTarget - this._unlockTintCurrent) <= 0.001) {
                this._unlockTintCurrent = this._unlockTintTarget;
            }
            this._applyUnlockTint();
        }
    };

    PartyMenu_RelicGridSubViewController.prototype._syncButtonFeedback = function() {
        var btns = this._modeBtns;
        if (!btns) return;
        for (var i = 0; i < btns.length; i++) {
            var btn = btns[i];
            if (!btn) continue;
            if (!btn._sheetSynced && btn._sheet &&
                    btn._sheet.isReady && btn._sheet.isReady() &&
                    btn._sheet.width > 0) {
                btn._sheetSynced = true;
                btn._redraw();
            }
            var opacity = (btn._focused || btn._selectedMode) ?
                255 : 225;
            if (btn.opacity !== opacity) btn.opacity = opacity;
            if (btn._vibrateFrames > 0) {
                btn._vibrateFrames--;
                var decay = btn._vibrateFrames / Math.max(1, BTN_VIBRATE_FRAMES);
                btn.x = btn._anchorX;
                btn.y = Math.round(btn._anchorY +
                    Math.sin((1 - decay) * Math.PI) * 3);
                if (btn._vibrateFrames === 0) btn.y = btn._anchorY;
            } else if (btn.x !== btn._anchorX ||
                    btn.y !== btn._anchorY) {
                btn.x = btn._anchorX;
                btn.y = btn._anchorY;
            }
        }
    };

    PartyMenu_RelicGridSubViewController.prototype._createLayers = function() {
        this._rootLayer = new Sprite();
        this._rootLayer.visible = false;
        this._scene.addChild(this._rootLayer);

        this._pageRoot = new Sprite();
        this._rootLayer.addChild(this._pageRoot);

        var winW = SCREEN_W - PAGE_MARGIN * 2;
        var winH = SCREEN_H - PAGE_MARGIN * 2;
        var winX = Math.floor((SCREEN_W - winW) * 0.5);
        var winY = Math.floor((SCREEN_H - winH) * 0.5);
        this._winRect = { x: winX, y: winY, w: winW, h: winH };

        this._bgWindow = DC.skin.createNineSlice(IMG_DIR, 'grid_window', { fallbackKind: 'grid', corner: NINE_CORNER_SIZE, width: winW, height: winH, innerName: 'grid_window_in', innerInsetX: 12, innerInsetY: 18 });
        this._bgWindow.x = winX;
        this._bgWindow.y = winY;
        this._bgWindow.setSize(winW, winH);
        this._pageRoot.addChild(this._bgWindow);

        var innerX = winX + PAGE_PAD_X;
        var innerY = winY + PAGE_PAD_Y;
        var innerW = winW - PAGE_PAD_X * 2;
        var innerH = winH - PAGE_PAD_Y * 2;

        this._frameBmp = loadGridBitmap('empty_icon_frame_mini');
        this._frameSpr = new Sprite();
        this._frameSpr.x = innerX;
        this._frameSpr.y = innerY + 6;
        this._pageRoot.addChild(this._frameSpr);

        this._portraitSpr = new Sprite();
        this._portraitSpr.x = innerX;
        this._portraitSpr.y = innerY + 6;
        this._pageRoot.addChild(this._portraitSpr);

        var ptsX = innerX + PORTRAIT_BOX_SIZE + PORTRAIT_GAP_X;
        this._pointsBmp = new Bitmap(420, 32);
        this._pointsSpr = new Sprite(this._pointsBmp);
        this._pointsSpr.x = ptsX;
        this._pointsSpr.y = innerY + 6 + Math.round((PORTRAIT_BOX_SIZE - 32) * 0.5);
        this._pageRoot.addChild(this._pointsSpr);

        var modeW = 190;
        var modeH = 30;
        this._modeBadgeBmp = new Bitmap(modeW, modeH);
        this._modeBadgeSpr = new Sprite(this._modeBadgeBmp);
        this._modeBadgeSpr.x = innerX + innerW - modeW - 8;
        this._modeBadgeSpr.y = innerY + 6 + Math.round((PORTRAIT_BOX_SIZE - modeH) * 0.5);
        this._pageRoot.addChild(this._modeBadgeSpr);

        var bodyY = innerY + TOP_ROW_H + TOP_TO_BODY_GAP;

        var pitch = CELL_SPRITE_SIZE + GRID_CELL_GAP;
        var gridBoardW = GRID_DIM * CELL_SPRITE_SIZE + (GRID_DIM - 1) * GRID_CELL_GAP;
        var gridBoardH = GRID_DIM * CELL_SPRITE_SIZE + (GRID_DIM - 1) * GRID_CELL_GAP;
        var gridX = innerX;
        var gridY = bodyY;
        this._gridRect = { x: gridX, y: gridY, w: gridBoardW, h: gridBoardH };

        this._gridContainer = new Sprite();
        this._gridContainer.x = gridX;
        this._gridContainer.y = gridY;
        this._pageRoot.addChild(this._gridContainer);

        this._cellSprites = [];
        for (var r = 0; r < GRID_DIM; r++) {
            var rowArr = [];
            for (var c = 0; c < GRID_DIM; c++) {
                var tile = new Sprite_GridCellTile(r, c, c * pitch, r * pitch);
                this._gridContainer.addChild(tile);
                rowArr.push(tile);
            }
            this._cellSprites.push(rowArr);
        }

        this._relicLayer = new Sprite();
        this._relicLayer.x = gridX;
        this._relicLayer.y = gridY;
        this._pageRoot.addChild(this._relicLayer);
        this._placedRelicSprites = {};

        this._cellCursorSpr = new Sprite(this._makeCellCursorBitmap());
        this._cellCursorSpr.visible = false;
        this._pageRoot.addChild(this._cellCursorSpr);

        this._gridNeonSpr = DC.highlight.create({ color: 'navy' });
        this._pageRoot.addChild(this._gridNeonSpr);
        this._cellNeonSpr = DC.highlight.create({
            color: 'navy',
            thickness: CELL_NEON_THICKNESS
        });
        this._cellNeonSignature = null;
        this._cellNeonEntries = [];
        this._pageRoot.addChild(this._cellNeonSpr);

        var rightColX = gridX + gridBoardW + COL_GAP_X;
        var rightColW = Math.max(240, innerX + innerW - rightColX);

        // One mode button toggles Equip/Unlock; its label names the
        // target mode (equip mode shows "Unlock", unlock mode shows
        // "Equip"). All three buttons share the widest canonical
        // width across every label they can show (Equip included),
        // so the row geometry never shifts on a mode toggle;
        // _syncModeButtons sets the label, DC.button keeps the
        // explicit width across setLabel redraws.
        var modeLabels = ['Unlock', 'Equip', 'Cancel', 'Save'];
        var modeBtnW = 1;
        for (var li = 0; li < modeLabels.length; li++) {
            modeBtnW = Math.max(modeBtnW, DC.button.width(modeLabels[li]));
        }
        this._btnMode   = createModeButton('Unlock', 'btn_mode', modeBtnW);
        this._btnCancel = createModeButton('Cancel', 'btn_cancel', modeBtnW);
        this._btnSave   = createModeButton('Save',   'btn_save', modeBtnW);

        var modeBtns = [this._btnMode, this._btnCancel, this._btnSave];
        var btnWidths = [];
        var totalBtnW = 0;
        for (var bi = 0; bi < modeBtns.length; bi++) {
            btnWidths.push(modeBtns[bi]._btnW);
            totalBtnW += modeBtns[bi]._btnW;
        }

        this._rotateBmp = loadGridBitmap('rotate');
        this._rotateFallbackBmp = getFallbackRotateBitmap();
        this._rotateSpr = new Sprite();

        // Rotate is leftmost below the inventory window; the three
        // equal-width labeled buttons and three 2px gaps center as
        // one row under the inventory column.
        var totalControlsW = ROTATE_BTN_SIZE + totalBtnW + BTN_GAP_X * 3;
        var startX = rightColX + Math.max(0, Math.floor((rightColW - totalControlsW) * 0.5));
        var controlsY = gridY + gridBoardH - BTN_RENDER_H;

        this._rotateBaseX = startX;
        this._rotateBaseY = controlsY + Math.floor((BTN_RENDER_H - ROTATE_BTN_SIZE) * 0.5);
        this._rotateSpr.x = this._rotateBaseX;
        this._rotateSpr.y = this._rotateBaseY;

        var curX = startX + ROTATE_BTN_SIZE + BTN_GAP_X;
        for (var bj = 0; bj < modeBtns.length; bj++) {
            modeBtns[bj].setBasePos(curX, controlsY);
            modeBtns[bj]._anchorX = curX;
            modeBtns[bj]._anchorY = controlsY;
            curX += btnWidths[bj] + BTN_GAP_X;
        }

        this._modeBtns = modeBtns;
        this._unlockNeonTargets = [{
            x: this._gridRect.x - GRID_NEON_PAD,
            y: this._gridRect.y - GRID_NEON_PAD,
            w: this._gridRect.w + GRID_NEON_PAD * 2,
            h: this._gridRect.h + GRID_NEON_PAD * 2
        }];
        this._invNeonTargets = [{ x: 0, y: 0, w: 0, h: 0 }];
        this._invNeonSig = '';
        this._pageRoot.addChild(this._rotateSpr);
        this._pageRoot.addChild(this._btnMode);
        this._pageRoot.addChild(this._btnCancel);
        this._pageRoot.addChild(this._btnSave);

        var invTotalH = Math.max(96, controlsY - bodyY - 8);
        this._infoPanelRect = {
            x: rightColX, y: bodyY, w: rightColW, h: invTotalH
        };
        this._descH = INV_DESC_MIN_H;
        this._descTargetH = INV_DESC_MIN_H;
        var invH = Math.max(52,
            invTotalH - INV_DESC_GAP - this._descH);
        this._invRect = { x: rightColX, y: bodyY, w: rightColW, h: invH };
        this._descRect = {
            x: rightColX,
            y: bodyY + invH + INV_DESC_GAP,
            w: rightColW,
            h: this._descH
        };
        // Allocate once at each window's maximum height. Animation
        // redraws only the current-height region and crops the sprite
        // frame, avoiding bitmap/texture reallocation every frame.
        this._invBmp = new Bitmap(rightColW,
            Math.max(52, invTotalH - INV_DESC_GAP - INV_DESC_MIN_H));
        this._invSpr = new Sprite(this._invBmp);
        this._invSpr.x = rightColX;
        this._invSpr.y = bodyY;
        this._pageRoot.addChild(this._invSpr);

        this._descBmp = new Bitmap(rightColW, INV_DESC_MAX_H);
        this._descSpr = new Sprite(this._descBmp);
        this._descSpr.x = this._descRect.x;
        this._descSpr.y = this._descRect.y;
        this._pageRoot.addChild(this._descSpr);
        this._inventoryNeonSpr = DC.highlight.create({
            color: 'navy'
        });
        this._pageRoot.addChild(this._inventoryNeonSpr);
        this._applyInfoPanelGeometry();

        this._invBorderBmp = loadGridBitmap(INV_PANEL_BORDER);
        var borderSelf = this;
        if (this._invBorderBmp &&
                this._invBorderBmp.addLoadListener) {
            this._invBorderBmp.addLoadListener(function() {
                if (borderSelf._invBmp && borderSelf._descBmp) {
                    borderSelf._refreshInfoPanel();
                }
            });
        }

        this._dragRelicSpr = new Sprite_RelicBlockPiece();
        this._dragRelicSpr.visible = false;
        this._pageRoot.addChild(this._dragRelicSpr);

        this._snakeSpr = DC.snake.createRect({
            thickness: SNAKE_THICKNESS, length: SNAKE_LENGTH,
            speed: SNAKE_SPEED, pad: 0, glide: 0.36, autoUpdate: false
        });
        this._pageRoot.addChild(this._snakeSpr);

        this._tooltipSpr = DC.tooltip.create({
            fontSize: TOOLTIP_FONT_SIZE, border: '#f7b643',
            offsetX: 10, offsetY: -26
        });
        this._pageRoot.addChild(this._tooltipSpr);
    };

    PartyMenu_RelicGridSubViewController.prototype._makeCellCursorBitmap = function() {
        if (_cellCursorBmp) return _cellCursorBmp;
        var size = CELL_SPRITE_SIZE;
        _cellCursorBmp = DC.cache.bitmap(
            'relicCellCursor', size, size, function(bmp) {
            bmp.fillRect(0, 0, size, 2, '#f4f4f4');
            bmp.fillRect(0, size - 2, size, 2, '#f4f4f4');
            bmp.fillRect(0, 0, 2, size, '#f4f4f4');
            bmp.fillRect(size - 2, 0, 2, size, '#f4f4f4');
        });
        return _cellCursorBmp;
    };

    PartyMenu_RelicGridSubViewController.prototype.isVisible = function() {
        return !!this._visible;
    };

    PartyMenu_RelicGridSubViewController.prototype._currentActor = function() {
        return (this._scene && typeof this._scene.currentActor === 'function')
            ? this._scene.currentActor()
            : null;
    };

    PartyMenu_RelicGridSubViewController.prototype._getGridState = function(actor) {
        if (window.RelicGridCore && typeof window.RelicGridCore.getActorState === 'function' && actor) {
            return window.RelicGridCore.getActorState(actor);
        }
        return null;
    };

    PartyMenu_RelicGridSubViewController.prototype._getAllRelics = function(actor, state) {
        if (window.RelicGridCore && typeof window.RelicGridCore.getRelics === 'function' && actor) {
            // Frame memo: grouped/find/hover paths each ask for the
            // list; core inventory-signature scan runs once a frame.
            var frame = (typeof Graphics !== 'undefined' &&
                Graphics.frameCount) || 0;
            var epochs = coreEpochs(actor);
            var memoKey = actor.actorId() + '|' + epochs.state +
                '|' + epochs.data + '|' + frame;
            if (frame && this._allRelicsMemoKey === memoKey) {
                return this._allRelicsMemo;
            }
            var list = window.RelicGridCore.getRelics(actor) || [];
            this._allRelicsMemoKey = memoKey;
            this._allRelicsMemo = list;
            return list;
        }
        if (state && Array.isArray(state.relics)) return state.relics;
        return [];
    };

    PartyMenu_RelicGridSubViewController.prototype._getUnequippedRelics = function(actor, state) {
        if (window.RelicGridCore && typeof window.RelicGridCore.getUnequippedRelics === 'function' && actor) {
            return window.RelicGridCore.getUnequippedRelics(actor) || [];
        }
        var all = this._getAllRelics(actor, state);
        return all.filter(function(r) { return r && !r.equipped; });
    };

    PartyMenu_RelicGridSubViewController.prototype._getGroupedUnequippedRelics = function(actor, state) {
        // Cached by the core display-list identity: RelicGridCore
        // returns the same list until epoch/inventory changes, so
        // hover/hit/info paths stop regrouping every frame.
        var all = this._getAllRelics(actor, state);
        if (this._groupedCache && this._groupedCacheList === all) {
            return this._groupedCache;
        }
        var groups = [];
        var map = {};
        var unequippedCount = 0;
        for (var i = 0; i < all.length; i++) {
            var rel = all[i];
            if (!rel || rel.equipped) continue;
            unequippedCount++;
            var key = rel.itemId != null ? ('id_' + rel.itemId) : ('name_' + String(rel.name || (unequippedCount - 1)));
            if (!map[key]) {
                var shapeData = getRotatedRelicOffsets(rel, 0);
                var entry = {
                    key: key,
                    itemId: rel.itemId,
                    name: rel.name || ('Relic #' + rel.itemId),
                    relic: rel,
                    relics: [rel],
                    count: 1,
                    cellCount: Math.max(1, shapeData.offsets.length),
                    offsets: shapeData.offsets,
                    spanRows: Math.max(1, shapeData.spanRows),
                    spanCols: Math.max(1, shapeData.spanCols)
                };
                map[key] = entry;
                groups.push(entry);
            } else {
                map[key].count += 1;
                map[key].relics.push(rel);
            }
        }
        this._groupedCacheList = all;
        this._groupedCache = groups;
        this._groupedUnequippedCount = unequippedCount;
        return groups;
    };

    PartyMenu_RelicGridSubViewController.prototype._getInventoryMetrics = function(groupedLength) {
        var key = groupedLength + '|' + this._invIndex + '|' +
            this._invRect.h + '|' + this._descRect.h;
        if (this._metricsCache && this._metricsKey === key) {
            return this._metricsCache;
        }
        var bonusBoxH = this._descRect.h;
        var listTop = 34;
        var listH = Math.max(40, this._invRect.h - listTop - 12);
        var rowH = 24;
        var maxRows = Math.max(1, Math.floor((listH - 6) / rowH));
        var maxStartRow = Math.max(0, groupedLength - maxRows);
        var startRow = 0;
        if (this._invIndex >= maxRows) {
            startRow = Math.min(maxStartRow, this._invIndex - maxRows + 1);
        }
        this._metricsKey = key;
        this._metricsCache = {
            bonusBoxH: bonusBoxH,
            listTop: listTop,
            listH: listH,
            rowH: rowH,
            maxRows: maxRows,
            maxStartRow: maxStartRow,
            startRow: startRow
        };
        return this._metricsCache;
    };

    PartyMenu_RelicGridSubViewController.prototype._scrollInventoryBy = function(delta, playSe) {
        var actor = this._currentActor();
        var grouped = this._getGroupedUnequippedRelics(actor,
            this._getGridState(actor));
        if (grouped.length <= 0) return;
        var nextIdx = Math.max(0, Math.min(grouped.length - 1, this._invIndex + delta));
        if (nextIdx !== this._invIndex) {
            this._invIndex = nextIdx;
            if (playSe) DC.audio.hover();
            this._refreshInfoPanel();
            this._refreshRelicsAndGhost();
        }
    };

    PartyMenu_RelicGridSubViewController.prototype._findRelicById = function(state, relicId) {
        if (!relicId) return null;
        var all = this._getAllRelics(this._currentActor(), state);
        if (this._findMapList !== all) {
            var map = {};
            for (var i = 0; i < all.length; i++) {
                var r = all[i];
                if (!r) continue;
                if (r.id != null && !map[r.id]) map[r.id] = r;
                if (r.instanceId != null && !map[r.instanceId]) {
                    map[r.instanceId] = r;
                }
            }
            this._findMapList = all;
            this._findMap = map;
        }
        return this._findMap[relicId] || null;
    };

    PartyMenu_RelicGridSubViewController.prototype._buildFixedRelicEntries = function(state) {
        var entries = [];
        if (!state || !state.fixedDefinitions) return entries;
        // Cached by definitions identity + unlocked flags; entries
        // are read-only for configure().
        var fixedSig = '';
        for (var sk in state.fixedDefinitions) {
            if (!state.fixedDefinitions.hasOwnProperty(sk)) continue;
            var sDef = state.fixedDefinitions[sk];
            fixedSig += sk + ':' + (sDef && sDef.unlocked ? 1 : 0);
            if (sDef && Array.isArray(sDef.cells)) {
                for (var sci = 0; sci < sDef.cells.length; sci++) {
                    var scell = state.cells &&
                        state.cells[sDef.cells[sci].row] &&
                        state.cells[sDef.cells[sci].row][
                            sDef.cells[sci].col];
                    fixedSig += scell && scell.unlocked ? '1' : '0';
                }
            }
            fixedSig += ';';
        }
        if (this._fixedCacheEntries &&
                this._fixedCacheDefs === state.fixedDefinitions &&
                this._fixedCacheSig === fixedSig) {
            return this._fixedCacheEntries;
        }
        for (var fKey in state.fixedDefinitions) {
            if (!state.fixedDefinitions.hasOwnProperty(fKey)) continue;
            var fDef = state.fixedDefinitions[fKey];
            if (!fDef || !Array.isArray(fDef.cells) || fDef.cells.length === 0) continue;

            var minR = GRID_DIM, minC = GRID_DIM;
            var allUnlocked = true;
            for (var i = 0; i < fDef.cells.length; i++) {
                var fc = fDef.cells[i];
                if (fc.row < minR) minR = fc.row;
                if (fc.col < minC) minC = fc.col;
                var cell = state.cells && state.cells[fc.row] && state.cells[fc.row][fc.col];
                if (!cell || !cell.unlocked) {
                    allUnlocked = false;
                }
            }
            var isUnlocked = !!fDef.unlocked || allUnlocked;
            var item = window.$dataItems && $dataItems[fDef.itemId];
            var meta = window.RelicGridCore && typeof window.RelicGridCore.getRelicMeta === 'function'
                ? window.RelicGridCore.getRelicMeta(fDef.itemId)
                : { icon: '', color: '#f7b643' };
            var baseShape = window.RelicGridCore && typeof window.RelicGridCore.getShapeMatrix === 'function'
                ? window.RelicGridCore.getShapeMatrix(fDef.itemId, 0)
                : [[1]];

            entries.push({
                id: 'fixed_spr_' + fDef.fixedId,
                fixedId: fDef.fixedId,
                itemId: fDef.itemId,
                name: item ? item.name : ('Fixed Relic #' + fDef.itemId),
                shape: baseShape,
                rotation: fDef.rotStep || 0,
                icon: meta.icon || '',
                singularSprite: meta.singularSprite || '',
                color: meta.color || '#f7b643',
                minR: minR,
                minC: minC,
                isFixed: true,
                isUnlocked: isUnlocked
            });
        }
        this._fixedCacheDefs = state.fixedDefinitions;
        this._fixedCacheSig = fixedSig;
        this._fixedCacheEntries = entries;
        return entries;
    };

    PartyMenu_RelicGridSubViewController.prototype.open = function() {
        var actor = this._currentActor();
        var state = this._getGridState(actor);
        if (window.RelicGridCore && typeof window.RelicGridCore.getRelics === 'function' && actor) {
            window.RelicGridCore.getRelics(actor);
        }

        this._visible = true;
        this._viewGen++;
        this._transitionSettled = false;
        this._rootLayer.visible = true;
        this._openProgress = 0;
        this._mode = 'edit';
        this._focusTarget = 'btn_mode';
        this._selectedUnlockCell = null;
        this._heldRelic = null;
        this._dragRelicSpr.visible = false;
        this._relicRotation = 0;
        this._invIndex = 0;
        this._wheelDeltaAccum = 0;
        this._infoPanelSnap = true;
        this._infoPanelAnim = null;
        this._infoPanelSnap = true;
        this._infoPanelAnim = null;
        this._rotateVibrateFrames = 0;
        this._sessionSnapshots = {};
        // MAJOR-08: edits are provisional until Save/confirm; any other
        // exit (Cancel, forced scene termination) restores snapshots.
        this._sessionCommitted = false;
        this._sessionSnapshot = captureRelicSessionSnapshot(actor, state);
        if (actor) this._sessionSnapshots[actor.actorId()] = this._sessionSnapshot;
        this._snakeRect.init = false;
        this._hoverKey = '';
        this._hoverRelic = null;
        this._resetHoverTooltip();

        for (var r = 0; r < GRID_DIM; r++) {
            for (var c = 0; c < GRID_DIM; c++) {
                if (this._cellSprites[r] && this._cellSprites[r][c]) {
                    this._cellSprites[r][c]._gridViewActive = true;
                    this._cellSprites[r][c].resetVisuals();
                }
            }
        }
        var placedIds = Object.keys(this._placedRelicSprites);
        for (var p = 0; p < placedIds.length; p++) {
            this._placedRelicSprites[placedIds[p]].resetVisuals();
        }
        this._dragRelicSpr.resetVisuals();

        if (this._scene._contentRoot) this._scene._contentRoot.visible = false;
        if (this._scene._snakeSprite) this._scene._snakeSprite.visible = false;
        if (this._scene._subPanelBanner) this._scene._subPanelBanner.visible = false;

        this._setUnlockTintTarget(false, true);
        this._applyTransition(0);
        this._syncModeButtons();
        this._refreshAll();
        this._syncSnakeCursor(true);
    };

    PartyMenu_RelicGridSubViewController.prototype._restoreSessionSnapshots = function() {
        // M13: restore every actor edited this session, not only the
        // actor current at exit; party counts restore once from the
        // snapshot taken at open.
        var restoredParty = false;
        for (var actorId in this._sessionSnapshots) {
            if (!this._sessionSnapshots.hasOwnProperty(actorId)) continue;
            var snap = this._sessionSnapshots[actorId];
            var snapActor = (window.$gameActors) ? $gameActors.actor(Number(actorId)) : null;
            var snapState = snapActor ? this._getGridState(snapActor) : null;
            var isOpenSnapshot = (snap === this._sessionSnapshot);
            restoreRelicSessionSnapshot(snapActor, snapState, snap, !isOpenSnapshot);
            if (isOpenSnapshot) restoredParty = true;
        }
        if (!restoredParty && this._sessionSnapshot) {
            var actor = this._currentActor();
            restoreRelicSessionSnapshot(actor, this._getGridState(actor), this._sessionSnapshot);
        }
    };

    PartyMenu_RelicGridSubViewController.prototype.close = function() {
        // MAJOR-08: closing without Save/confirm (forced scene exit,
        // external close) discards provisional edits via the Cancel
        // snapshot instead of silently committing them.
        if (this._visible && !this._sessionCommitted && this._sessionSnapshot) {
            this._restoreSessionSnapshots();
        }
        this._sessionCommitted = true;
        this._viewGen++;
        for (var r = 0; r < GRID_DIM; r++) {
            for (var c = 0; c < GRID_DIM; c++) {
                if (this._cellSprites[r] && this._cellSprites[r][c]) {
                    this._cellSprites[r][c]._gridViewActive = false;
                }
            }
        }
        this._visible = false;
        if (this._gridNeonSpr) this._gridNeonSpr.hide();
        if (this._cellNeonSpr) this._cellNeonSpr.hide();
        if (this._inventoryNeonSpr) this._inventoryNeonSpr.hide();
        this._portraitPendingBmp = null;
        this._rootLayer.visible = false;
        this._openProgress = 0;
        this._selectedUnlockCell = null;
        this._heldRelic = null;
        this._dragRelicSpr.visible = false;
        this._sessionSnapshot = null;
        this._sessionSnapshots = {};
        this._resetHoverTooltip();

        if (this._scene._contentRoot) this._scene._contentRoot.visible = true;
        if (this._scene._snakeSprite) this._scene._snakeSprite.visible = true;
        if (this._scene._refreshAll) this._scene._refreshAll();
    };

    PartyMenu_RelicGridSubViewController.prototype._saveAndReturn = function() {
        var actor = this._currentActor();
        this._sessionCommitted = true;
        this._heldRelic = null;
        this._dragRelicSpr.visible = false;
        this._resetHoverTooltip();
        if (window.RelicGridCore && typeof window.RelicGridCore.refreshActorGrants === 'function' && actor) {
            window.RelicGridCore.refreshActorGrants(actor);
        }
        DC.audio.confirm();
        this.close();
        this._scene._activeSubPanel = null;
        this._scene._refreshSubPanelBanner();
        this._scene._setFocusKey('grid', true);
    };

    PartyMenu_RelicGridSubViewController.prototype._cancelAndDiscard = function() {
        this._heldRelic = null;
        this._dragRelicSpr.visible = false;
        this._resetHoverTooltip();
        this._restoreSessionSnapshots();
        this._sessionCommitted = true;
        DC.audio.cancel();
        this.close();
        this._scene._activeSubPanel = null;
        this._scene._refreshSubPanelBanner();
        this._scene._setFocusKey('grid', true);
    };

    PartyMenu_RelicGridSubViewController.prototype._applyTransition = function(progress) {
        var p = DC.motion.clamp01(progress);
        var eased = DC.motion.easeOutCubic(p);
        this._pageRoot.opacity = Math.round(255 * eased);
        this._pageRoot.x = Math.round((1 - eased) * PAGE_SLIDE_X);
        this._pageRoot.y = 0;
    };

    PartyMenu_RelicGridSubViewController.prototype._setMode = function(nextMode, silent) {
        if (nextMode !== 'unlock' && nextMode !== 'edit') return;
        this._heldRelic = null;
        this._dragRelicSpr.visible = false;
        this._resetHoverTooltip();
        var changed = (this._mode !== nextMode);
        if (changed && !silent) {
            for (var r = 0; r < GRID_DIM; r++) {
                for (var c = 0; c < GRID_DIM; c++) {
                    var tile = this._cellSprites[r] &&
                        this._cellSprites[r][c];
                    if (tile) tile.triggerPossibleModeSwap();
                }
            }
        }
        this._mode = nextMode;
        this._setUnlockTintTarget(nextMode === 'unlock', false);
        this._selectedUnlockCell = null;
        this._focusTarget = 'btn_mode';
        this._syncModeButtons();
        if (changed && !silent) {
            DC.audio.confirm();
        }
        this._refreshAll();
    };

    PartyMenu_RelicGridSubViewController.prototype._syncModeButtons = function() {
        var activeColor = getModeAccentColor(this._mode);
        this._syncOneModeButton(this._btnMode,
            this._mode === 'unlock' ? 'Equip' : 'Unlock',
            true, this._focusTarget === 'btn_mode', activeColor);
        this._syncOneModeButton(this._btnCancel, 'Cancel',
            false, this._focusTarget === 'btn_cancel', activeColor);
        this._syncOneModeButton(this._btnSave, 'Save',
            false, this._focusTarget === 'btn_save', activeColor);
    };

    PartyMenu_RelicGridSubViewController.prototype._syncOneModeButton = function(btn, label, selected, focused, activeColor) {
        var color = selected ? '#f4f4f4' : activeColor;
        btn._selectedMode = selected;
        btn._focused = focused;
        if (btn._consumerLabel !== label ||
                btn._consumerColor !== color) {
            btn._consumerLabel = label;
            btn._consumerColor = color;
            btn._opts.color = color;
            btn.setLabel(label);
        }
        var opacity = (focused || selected) ? 255 : 225;
        if (btn.opacity !== opacity) btn.opacity = opacity;
    };

    PartyMenu_RelicGridSubViewController.prototype._isSlotAdjacentToUnlocked = function(state, r, c) {
        if (!state || !state.cells) return false;
        if (window.RelicGridCore && typeof window.RelicGridCore.hasAdjacentUnlocked === 'function') {
            return window.RelicGridCore.hasAdjacentUnlocked(state, r, c);
        }
        var dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
        for (var i = 0; i < 4; i++) {
            var nr = r + dirs[i][0];
            var nc = c + dirs[i][1];
            if (nr >= 0 && nr < state.size && nc >= 0 && nc < state.size) {
                if (state.cells[nr][nc] && state.cells[nr][nc].unlocked) return true;
            }
        }
        return false;
    };

    PartyMenu_RelicGridSubViewController.prototype._getCellKind = function(state, r, c) {
        var cell = (state && state.cells && state.cells[r] && state.cells[r][c]) ? state.cells[r][c] : null;
        if (cell && cell.fixedRelicId) {
            var fDef = state.fixedDefinitions && state.fixedDefinitions[cell.fixedRelicId];
            var fUnlocked = !!(cell.unlocked || (fDef && fDef.unlocked));
            return fUnlocked ? 'fixed_unlocked' : 'fixed_locked';
        }
        if (cell && cell.unlocked) return 'unlocked';
        if (this._isSlotAdjacentToUnlocked(state, r, c)) return 'possible';
        return 'locked';
    };

    PartyMenu_RelicGridSubViewController.prototype._activeRelicForRotation = function() {
        if (this._heldRelic && this._heldRelic.relic) {
            return this._heldRelic.relic;
        }
        var actor = this._currentActor();
        var state = this._getGridState(actor);
        if (this._mode === 'edit' && this._focusTarget === 'grid' && state && state.cells) {
            var cell = state.cells[this._gridRow] && state.cells[this._gridRow][this._gridCol];
            if (cell && cell.occupantId) {
                return this._findRelicById(state, cell.occupantId);
            }
        }
        var grouped = this._getGroupedUnequippedRelics(actor, state);
        return (grouped[this._invIndex] && grouped[this._invIndex].relic) || null;
    };

    PartyMenu_RelicGridSubViewController.prototype._triggerRotate = function() {
        this._rotateVibrateFrames = BTN_VIBRATE_FRAMES;
        var active = this._activeRelicForRotation();
        if (!active) {
            DC.audio.buzzer();
            return;
        }
        if (active.itemId && window.RelicGridCore && typeof window.RelicGridCore.getRelicMeta === 'function') {
            var meta = window.RelicGridCore.getRelicMeta(active.itemId);
            if (meta && meta.rotatable === false) {
                DC.audio.buzzer();
                return;
            }
        }
        this._relicRotation = (this._relicRotation + 1) % 4;
        if (this._heldRelic) {
            this._heldRelic.rotation = this._relicRotation;
            this._dragRelicSpr.triggerRotateAnim(1);
        }
        DC.audio.hover();
        this._refreshRelicsAndGhost();
        this._refreshInfoPanel();
    };

    PartyMenu_RelicGridSubViewController.prototype._evaluatePlacement = function(actor, state, relic, anchorR, anchorC, rotStep, movingInstId) {
        if (!relic) return { ok: false, reason: 'invalid' };
        if (window.RelicGridCore && typeof window.RelicGridCore.evaluatePlacementOrSwap === 'function' && relic.itemId) {
            return window.RelicGridCore.evaluatePlacementOrSwap(
                actor,
                relic.itemId,
                anchorR,
                anchorC,
                rotStep,
                movingInstId || null
            );
        }
        return { ok: false, reason: 'no_core' };
    };

    PartyMenu_RelicGridSubViewController.prototype._wiggleHeldOrCell = function(relicId, r, c) {
        if (this._heldRelic && this._dragRelicSpr && this._dragRelicSpr.visible) {
            this._dragRelicSpr.triggerWiggle();
        }
        if (relicId && this._placedRelicSprites[relicId]) {
            this._placedRelicSprites[relicId].triggerWiggle();
        }
        var tile = this._cellSprites[r] && this._cellSprites[r][c];
        if (tile) {
            tile.triggerUnlockConfirmEffect();
        }
        DC.audio.buzzer();
    };

    PartyMenu_RelicGridSubViewController.prototype._interactWithCell = function(r, c) {
        var actor = this._currentActor();
        var state = this._getGridState(actor);
        if (!state || !state.cells || !state.cells[r] || !state.cells[r][c]) {
            DC.audio.buzzer();
            return;
        }

        if (this._mode === 'edit') {
            var cell = state.cells[r][c];
            if (this._heldRelic) {
                var held = this._heldRelic;

                if (held.fromGrid && held.instanceId && r === held.origRow && c === held.origCol) {
                    var unequipRes = RelicGridCore.removeEquippedRelic(actor, held.instanceId);
                    this._heldRelic = null;
                    this._dragRelicSpr.visible = false;
                    this._relicRotation = 0;
                    if (unequipRes && unequipRes.ok) {
                        DC.audio.confirm();
                    } else {
                        DC.audio.buzzer();
                    }
                    this._refreshAll();
                    return;
                }

                var outcome;
                if (held.fromGrid && held.instanceId) {
                    outcome = RelicGridCore.moveOrSwapEquipped(actor, held.instanceId, r, c, this._relicRotation);
                } else {
                    outcome = RelicGridCore.equipFromInventory(actor, held.relic.itemId, r, c, this._relicRotation);
                }

                if (outcome && outcome.ok) {
                    var placedId = outcome.instanceId;
                    this._heldRelic = null;
                    this._dragRelicSpr.visible = false;
                    this._relicRotation = 0;
                    DC.audio.confirm();
                    this._refreshAll();
                    if (placedId && this._placedRelicSprites[placedId]) {
                        this._placedRelicSprites[placedId].triggerDropAnim();
                    }
                } else {
                    this._wiggleHeldOrCell(cell ? cell.occupantId : null, r, c);
                }
                return;
            }

            if (cell.occupantId && !cell.fixedRelicId) {
                var inst = state.equipped && state.equipped[cell.occupantId];
                var picked = this._findRelicById(state, cell.occupantId);
                if (inst && picked) {
                    this._relicRotation = inst.rotStep || 0;
                    this._heldRelic = {
                        relic: picked,
                        fromGrid: true,
                        instanceId: inst.instanceId,
                        origRow: inst.row,
                        origCol: inst.col,
                        origRot: this._relicRotation
                    };
                    DC.audio.hover();
                    this._refreshAll();
                    return;
                }
            }

            this._wiggleHeldOrCell(null, r, c);
            return;
        }

        var kind = this._getCellKind(state, r, c);
        if (kind === 'unlocked' || kind === 'fixed_unlocked') {
            return;
        }

        if (kind !== 'possible' && kind !== 'fixed_locked') {
            this._selectedUnlockCell = null;
            DC.audio.buzzer();
            this._refreshGridTiles();
            return;
        }

        // MAJOR-14: selection pre-check is the core check, so points
        // compare against the true per-cell fixed-relic cost (not >0),
        // and a non-adjacent fixed_locked cell is simply not selectable
        // (silent, no buzzer trap).
        var preCheck = window.RelicGridCore && typeof window.RelicGridCore.canUnlockCell === 'function'
            ? window.RelicGridCore.canUnlockCell(actor, r, c)
            : { ok: true, cost: 1 };
        if (!preCheck.ok) {
            if (preCheck.reason === 'not_adjacent' && kind === 'fixed_locked') {
                this._selectedUnlockCell = null;
                this._refreshGridTiles();
                return;
            }
            DC.audio.buzzer();
            return;
        }

        var alreadySelected = this._selectedUnlockCell &&
            this._selectedUnlockCell.r === r &&
            this._selectedUnlockCell.c === c;

        if (!alreadySelected) {
            this._selectedUnlockCell = { r: r, c: c };
            DC.audio.hover();
            this._refreshGridTiles();
            this._refreshInfoPanel();
            return;
        }

        var unlockRes = window.RelicGridCore && typeof window.RelicGridCore.unlockCell === 'function'
            ? window.RelicGridCore.unlockCell(actor, r, c)
            : { ok: false };

        if (!unlockRes || !unlockRes.ok) {
            this._selectedUnlockCell = null;
            DC.audio.buzzer();
            this._refreshGridTiles();
            return;
        }

        this._selectedUnlockCell = null;
        this._refreshAll();
        var tile = this._cellSprites[r] && this._cellSprites[r][c];
        if (tile) {
            tile.triggerUnlockConfirmEffect();
        }
        DC.audio.confirm();
    };

    PartyMenu_RelicGridSubViewController.prototype._refreshTopBar = function() {
        var actor = this._currentActor();
        var state = this._getGridState(actor);
        var pts = state ? (state.unlockPoints || 0) : 0;
        var modeColor = getModeAccentColor(this._mode);

        var fBmp = (this._frameBmp && this._frameBmp.isReady() && this._frameBmp.width > 0)
            ? this._frameBmp
            : DC.skin.fallbackRect(PORTRAIT_BOX_SIZE, PORTRAIT_BOX_SIZE, 'rgba(40,50,96,0.95)', 'rgba(191,203,239,0.65)');

        var ptBmp = loadPortraitBitmap(actor);
        if (ptBmp && !ptBmp.isReady() && ptBmp.addLoadListener &&
                this._portraitPendingBmp !== ptBmp) {
            // Portrait requested at open may finish loading after the
            // refresh that hid it; retry once ready instead of waiting
            // for an unrelated refresh. Actor-switch and close safe.
            this._portraitPendingBmp = ptBmp;
            var self = this;
            var pendingName = resolveActorPortraitName(actor);
            ptBmp.addLoadListener(function() {
                if (self._portraitPendingBmp === ptBmp) {
                    self._portraitPendingBmp = null;
                }
                if (!self._visible) return;
                if (resolveActorPortraitName(self._currentActor()) !== pendingName) return;
                self._refreshTopBar();
            });
        }
        var portraitDeadEarly = !!(actor &&
            ((actor.isDead && actor.isDead()) || actor.hp <= 0));
        var topBarSig = this._viewGen + '|' +
            (actor ? actor.actorId() : 0) + '|' + pts + '|' +
            this._mode + '|' +
            (actor ? actor.name() : '') + '|' +
            (fBmp === this._frameBmp ? 1 : 0) + '|' +
            resolveActorPortraitName(actor) + '|' +
            (ptBmp && ptBmp.isReady() ? 1 : 0) + '|' +
            (portraitDeadEarly ? 1 : 0);
        if (topBarSig === this._topBarSig) return;
        this._topBarSig = topBarSig;
        this._frameSpr.bitmap = fBmp;
        this._frameSpr.setFrame(0, 0, fBmp.width, fBmp.height);
        this._frameSpr.scale.x = PORTRAIT_BOX_SIZE / fBmp.width;
        this._frameSpr.scale.y = PORTRAIT_BOX_SIZE / fBmp.height;
        if (ptBmp && ptBmp.isReady() && ptBmp.width > 0 && ptBmp.height > 0) {
            this._portraitSpr.bitmap = ptBmp;
            this._portraitSpr.setFrame(0, 0, ptBmp.width, ptBmp.height);
            var fit = Math.min(PORTRAIT_BOX_SIZE / ptBmp.width, PORTRAIT_BOX_SIZE / ptBmp.height);
            var dw = ptBmp.width * fit;
            var dh = ptBmp.height * fit;
            this._portraitSpr.scale.x = fit;
            this._portraitSpr.scale.y = fit;
            this._portraitSpr.x = this._frameSpr.x + Math.round((PORTRAIT_BOX_SIZE - dw) * 0.5);
            this._portraitSpr.y = this._frameSpr.y + Math.round((PORTRAIT_BOX_SIZE - dh) * 0.5);
            this._portraitSpr.visible = true;
        } else {
            this._portraitSpr.visible = false;
        }
        // Dead actor: portrait full grayscale, matching the status
        // and formation portraits. Dirty-checked (S24).
        var portraitDead = !!(actor &&
            ((actor.isDead && actor.isDead()) || actor.hp <= 0));
        if (this._portraitDead !== portraitDead) {
            this._portraitDead = portraitDead;
            DC.state.setDesaturation(this._portraitSpr,
                portraitDead ? 1 : 0);
        }

        var pBmp = this._pointsBmp;
        pBmp.clear();
        pBmp.fontSize = POINTS_FONT_SIZE;
        pBmp.textColor = modeColor;
        pBmp.outlineColor = 'rgba(38,43,68,0.88)';
        pBmp.outlineWidth = TEXT_OUTLINE_WIDTH;
        pBmp.drawText((actor ? actor.name() : '') + ' Points: ' + pts, 0, 0, pBmp.width, pBmp.height, 'left');
        pBmp._setDirty();

        var mBmp = this._modeBadgeBmp;
        mBmp.clear();
        mBmp.fontSize = MODE_BADGE_FONT_SIZE;
        mBmp.textColor = modeColor;
        mBmp.outlineColor = 'rgba(38,43,68,0.88)';
        mBmp.outlineWidth = TEXT_OUTLINE_WIDTH;
        mBmp.drawText(this._mode === 'unlock' ? 'UNLOCK MODE' : 'EQUIP MODE', 0, 0, mBmp.width, mBmp.height, 'right');
        mBmp._setDirty();
    };

    PartyMenu_RelicGridSubViewController.prototype._refreshGridTiles = function() {
        var actor = this._currentActor();
        var state = this._getGridState(actor);
        var isEdit = (this._mode === 'edit');
        // C2/C3: tile kinds depend on mode, selection, actor and
        // grid epoch only; focus movement alone must not rescan
        // 400 tiles or rebuild the neon signature.
        var epochs = coreEpochs(actor);
        var tilesSig = this._viewGen + '|' +
            (actor ? actor.actorId() : 0) + '|' + this._mode + '|' +
            (this._selectedUnlockCell ?
                this._selectedUnlockCell.r + ',' +
                    this._selectedUnlockCell.c : '-') + '|' +
            epochs.state + '|' + epochs.data;
        if (tilesSig === this._gridTilesSig &&
                this._gridTilesCells ===
                    (state ? state.cells : null) &&
                this._gridTilesDefs ===
                    (state ? state.fixedDefinitions : null)) {
            this._cellCursorSpr.visible = false;
            return;
        }
        this._gridTilesSig = tilesSig;
        this._gridTilesCells = state ? state.cells : null;
        this._gridTilesDefs = state ? state.fixedDefinitions : null;

        // MAJOR-23: kind computed inline from cell data (no per-cell
        // core adjacency call); applyState dirty-checks each tile.
        var cells = (state && state.cells) ? state.cells : null;
        var unlockedCells = this._unlockedCells;
        var neonSignature = this._mode + '|';
        for (var r = 0; r < GRID_DIM; r++) {
            for (var c = 0; c < GRID_DIM; c++) {
                var tile = this._cellSprites[r] && this._cellSprites[r][c];
                if (!tile) continue;
                var cd = (cells && cells[r]) ? cells[r][c] : null;
                var kind;
                if (cd && cd.fixedRelicId) {
                    var fDef = state.fixedDefinitions && state.fixedDefinitions[cd.fixedRelicId];
                    kind = (cd.unlocked || (fDef && fDef.unlocked)) ? 'fixed_unlocked' : 'fixed_locked';
                } else if (cd && cd.unlocked) {
                    kind = 'unlocked';
                } else if (cells && ((r > 0 && cells[r - 1][c] && cells[r - 1][c].unlocked) ||
                        (r < GRID_DIM - 1 && cells[r + 1][c] && cells[r + 1][c].unlocked) ||
                        (c > 0 && cells[r][c - 1] && cells[r][c - 1].unlocked) ||
                        (c < GRID_DIM - 1 && cells[r][c + 1] && cells[r][c + 1].unlocked))) {
                    kind = 'possible';
                } else {
                    kind = 'locked';
                }
                var isSel = !!(this._selectedUnlockCell && this._selectedUnlockCell.r === r && this._selectedUnlockCell.c === c);
                var cellData = (state && state.cells && state.cells[r] && state.cells[r][c]) ? state.cells[r][c] : null;
                var hasRelic = !!(cellData && (cellData.occupantId || cellData.fixedRelicId));
                // N13: fixed_locked always carries a relic; exempting it
                // via !hasRelic made that term unreachable.
                var dimInEdit = isEdit && (kind === 'fixed_locked' || (!hasRelic && (kind === 'locked' || kind === 'possible')));
                tile.applyState(kind, isSel, dimInEdit, isEdit);
                var neonCell = !isEdit ||
                    kind === 'unlocked' || kind === 'fixed_unlocked';
                neonSignature += neonCell ? '1' : '0';
                unlockedCells[r * GRID_DIM + c] = isEdit && neonCell;
            }
        }
        if (!isEdit) {
            // Unlock mode: one neon contour around the whole grid,
            // expanded by a tiny invisible pad so it does not sit
            // tight against the outer cells.
            this._cellNeonSpr.hide();
            this._gridNeonSpr.showTargets(this._unlockNeonTargets,
                'unlock-grid-pad' + GRID_NEON_PAD);
        } else {
            this._gridNeonSpr.hide();
            if (neonSignature !== this._cellNeonSignature) {
                this._cellNeonEntries = buildCellNeonEntries(
                    unlockedCells, this._gridRect.x, this._gridRect.y);
                this._cellNeonSignature = neonSignature;
            }
            this._cellNeonSpr.showTargets(this._cellNeonEntries,
                neonSignature);
        }

        this._cellCursorSpr.visible = false;
    };

    PartyMenu_RelicGridSubViewController.prototype._readCursor = function() {
        if (DC.pointer.inside()) {
            if (DC.pointer.x && DC.pointer.y) {
                this._cursorX = DC.pointer.x();
                this._cursorY = DC.pointer.y();
            } else {
                var pos = DC.pointer.pos();
                this._cursorX = pos.x;
                this._cursorY = pos.y;
            }
        } else if (typeof TouchInput !== 'undefined' && TouchInput) {
            this._cursorX = TouchInput.x || 0;
            this._cursorY = TouchInput.y || 0;
        } else {
            this._cursorX = 0;
            this._cursorY = 0;
        }
    };

    PartyMenu_RelicGridSubViewController.prototype._updateDraggedSpritePosition = function() {
        if (!this._heldRelic || !this._heldRelic.relic) {
            this._dragRelicSpr.visible = false;
            return;
        }
        var actor = this._currentActor();
        var state = this._getGridState(actor);
        var relic = this._heldRelic.relic;
        this._readCursor();
        var mx = this._cursorX;
        var my = this._cursorY;
        var pitch = CELL_SPRITE_SIZE + GRID_CELL_GAP;

        var shapeData = getRotatedRelicOffsets(relic, this._relicRotation);
        var pivot = shapeData.pivot || { dr: 0, dc: 0 };
        var pivotCenterOffsetX = pivot.dc * pitch + CELL_SPRITE_SIZE * 0.5;
        var pivotCenterOffsetY = pivot.dr * pitch + CELL_SPRITE_SIZE * 0.5;

        var onGrid = (mx >= this._gridRect.x && mx <= this._gridRect.x + this._gridRect.w &&
                      my >= this._gridRect.y && my <= this._gridRect.y + this._gridRect.h);
        var validPlacement = true;
        var topLeftX = mx - pivotCenterOffsetX;
        var topLeftY = my - pivotCenterOffsetY;

        if (onGrid && state) {
            var hc = Math.floor((mx - this._gridRect.x) / pitch);
            var hr = Math.floor((my - this._gridRect.y) / pitch);
            if (hr >= 0 && hr < GRID_DIM && hc >= 0 && hc < GRID_DIM) {
                var movingId = this._heldRelic.fromGrid ? this._heldRelic.instanceId : null;
                var check = this._evaluatePlacement(actor, state, relic, hr, hc, this._relicRotation, movingId);
                validPlacement = !!(check && check.ok);
                if (check && check.ok && typeof check.row === 'number' && typeof check.col === 'number') {
                    topLeftX = this._gridRect.x + check.col * pitch;
                    topLeftY = this._gridRect.y + check.row * pitch;
                }
            }
        }

        var localX = topLeftX - this._pageRoot.x;
        var localY = topLeftY - this._pageRoot.y;
        this._dragRelicSpr.visible = true;
        // Stationary snapped drag: configure() would recompute the
        // same signature; skip until position/rotation/validity or
        // a pending icon/singular bitmap settles.
        var dragSig = (relic.id || relic.instanceId ||
                relic.itemId || '') + '|' + this._relicRotation +
            '|' + localX + '|' + localY + '|' +
            (validPlacement ? 1 : 0) + '|' +
            (this._dragRelicSpr._assetPending ? 1 : 0);
        if (dragSig === this._dragSig &&
                !this._dragRelicSpr._assetPending) {
            return;
        }
        this._dragSig = dragSig;
        this._dragRelicSpr.configure(relic, this._relicRotation, localX, localY, true, validPlacement, true, false);
    };

    PartyMenu_RelicGridSubViewController.prototype._refreshRelicsAndGhost = function() {
        var actor = this._currentActor();
        var state = this._getGridState(actor);
        var pitch = CELL_SPRITE_SIZE + GRID_CELL_GAP;

        // C2/C3: placed pieces depend on actor/mode/held/epoch;
        // focus movement only needs the drag ghost repositioned.
        // Pending icon/singular bitmaps force a pass so loaded art
        // replaces the color fallback without waiting for an edit.
        var epochs = coreEpochs(actor);
        var ghostSig = this._viewGen + '|' +
            (actor ? actor.actorId() : 0) + '|' + this._mode + '|' +
            epochs.state + '|' + epochs.data + '|' +
            (this._heldRelic && this._heldRelic.fromGrid ?
                this._heldRelic.instanceId : '-');
        var assetPending = false;
        if (ghostSig === this._relicsGhostSig &&
                this._relicsGhostDefs ===
                    (state ? state.fixedDefinitions : null)) {
            for (var pk in this._placedRelicSprites) {
                if (this._placedRelicSprites[pk]._assetPending) {
                    assetPending = true;
                    break;
                }
            }
            if (!assetPending) {
                this._updateDraggedSpritePosition();
                return;
            }
        }
        this._relicsGhostSig = ghostSig;
        this._relicsGhostDefs = state ? state.fixedDefinitions : null;

        var renderEntries = [];
        var fixedList = this._buildFixedRelicEntries(state);
        for (var f = 0; f < fixedList.length; f++) {
            renderEntries.push(fixedList[f]);
        }

        // Anchor row/col is the footprint minimum (shapes are
        // trimmed), so equipped instances replace the 400-cell
        // occupancy scan.
        if (state && state.equipped) {
            for (var rid in state.equipped) {
                if (!state.equipped.hasOwnProperty(rid)) continue;
                var inst = state.equipped[rid];
                if (!inst) continue;
                var relObj = this._findRelicById(state, rid) ||
                    { id: rid, name: rid };
                renderEntries.push({
                    id: rid,
                    itemId: relObj.itemId,
                    name: relObj.name,
                    shape: relObj.shape,
                    rotation: inst.rotStep || 0,
                    icon: relObj.icon,
                    singularSprite: relObj.singularSprite,
                    color: relObj.color,
                    minR: inst.row,
                    minC: inst.col,
                    isFixed: false,
                    isUnlocked: true
                });
            }
        }

        // Preserve the legacy occupancy-scan creation order
        // (first occupied cell, row-major) for sprite layering.
        var fixedCount = fixedList.length;
        var equippedEntries = renderEntries.splice(fixedCount);
        for (var ei = 0; ei < equippedEntries.length; ei++) {
            var eData = getRotatedRelicOffsets(
                equippedEntries[ei], equippedEntries[ei].rotation);
            var firstOff = eData.offsets[0] || { dr: 0, dc: 0 };
            equippedEntries[ei]._sortR =
                equippedEntries[ei].minR + firstOff.dr;
            equippedEntries[ei]._sortC =
                equippedEntries[ei].minC + firstOff.dc;
        }
        equippedEntries.sort(function(a, b) {
            return a._sortR - b._sortR || a._sortC - b._sortC;
        });
        for (var ej = 0; ej < equippedEntries.length; ej++) {
            renderEntries.push(equippedEntries[ej]);
        }

        var activeMap = {};
        for (var k = 0; k < renderEntries.length; k++) {
            activeMap[renderEntries[k].id] = true;
        }

        var existingIds = Object.keys(this._placedRelicSprites);
        for (var i = 0; i < existingIds.length; i++) {
            var eid = existingIds[i];
            if (!activeMap[eid]) {
                this._relicLayer.removeChild(this._placedRelicSprites[eid]);
                delete this._placedRelicSprites[eid];
            }
        }

        for (var m = 0; m < renderEntries.length; m++) {
            var entry = renderEntries[m];
            var sp = this._placedRelicSprites[entry.id];
            if (!sp) {
                sp = new Sprite_RelicBlockPiece();
                this._placedRelicSprites[entry.id] = sp;
                this._relicLayer.addChild(sp);
            }
            var isPicked = !entry.isFixed && this._heldRelic && this._heldRelic.fromGrid && this._heldRelic.instanceId === entry.id;
            sp.visible = !isPicked;
            var fixedLocked = !!(entry.isFixed && !entry.isUnlocked);
            var dimPiece = fixedLocked && this._mode === 'edit';
            sp.configure(entry, entry.rotation || 0, entry.minC * pitch, entry.minR * pitch, false, true, false, fixedLocked, dimPiece);
        }

        this._updateDraggedSpritePosition();
    };

    function relicEffectParts(meta) {
        var parts = [];
        if (Array.isArray(meta.states)) {
            for (var i = 0; i < meta.states.length; i++) {
                var token = String(meta.states[i]);
                var name = token;
                if (/^\d+$/.test(token) && window.$dataStates &&
                        $dataStates[Number(token)]) {
                    name = $dataStates[Number(token)].name;
                } else if (window.$dataStates) {
                    for (var d = 2; d < $dataStates.length; d++) {
                        var st = $dataStates[d];
                        if (st && String(st.name || '').toLowerCase() ===
                                token) { name = st.name; break; }
                    }
                    if (name === token) {
                        name = token.charAt(0).toUpperCase() +
                            token.slice(1);
                    }
                }
                parts.push('Permanent ' + name);
            }
        }
        if (meta.hpDrainPercent > 0) {
            parts.push('HP Drain ' +
                formatRelicPercent(meta.hpDrainPercent).replace(/^\+/, '') +
                ' of damage');
        }
        return parts;
    }

    PartyMenu_RelicGridSubViewController.prototype._formatRelicBonusesText = function(relic) {
        if (!relic || !relic.itemId || !window.RelicGridCore || typeof window.RelicGridCore.getRelicMeta !== 'function') {
            return { lines: [{ text: 'Status: None', color: '#e3e9fc' }] };
        }
        var meta = window.RelicGridCore.getRelicMeta(relic.itemId);
        var cachedBonus = _bonusTextCache[relic.itemId];
        if (cachedBonus && cachedBonus.meta === meta) {
            return cachedBonus.result;
        }
        var labels = PARAM_LABELS;
        var statParts = [];
        var order = PARAM_ORDER;
        for (var i = 0; i < order.length; i++) {
            var k = order[i];
            var v = meta.params ? (meta.params[k] || 0) : 0;
            var pct = meta.paramPercents ? (meta.paramPercents[k] || 0) : 0;
            if (v !== 0) {
                statParts.push((v > 0 ? '+' : '') + v + ' ' + labels[k]);
            }
            if (pct !== 0) {
                statParts.push(formatRelicPercent(pct) + ' ' + labels[k]);
            }
        }

        var skillParts = [];
        if (Array.isArray(meta.skills) && window.$dataSkills) {
            for (var s = 0; s < meta.skills.length; s++) {
                var sid = meta.skills[s];
                var sk = $dataSkills[sid];
                if (sk && sk.name) {
                    skillParts.push(sk.name);
                }
            }
        }

        var lines = [{
            text: 'Status: ' +
                (statParts.length > 0 ? statParts.join(', ') : 'None'),
            color: '#e3e9fc'
        }];
        if (skillParts.length > 0) {
            lines.push({
                text: 'Skill: ' + skillParts.join(', '),
                color: '#a3eebd'
            });
        }
        var effectParts = relicEffectParts(meta);
        if (effectParts.length > 0) {
            lines.push({
                text: 'Effect: ' + effectParts.join(', '),
                color: '#ef7d57'
            });
        }
        var attackSkill = meta.attackSkillId && window.$dataSkills ?
            $dataSkills[meta.attackSkillId] : null;
        if (attackSkill && attackSkill.name) {
            lines.push({
                text: 'New default Attack: ' + attackSkill.name,
                color: '#f7b643'
            });
        }
        var result = { lines: lines };
        if (_bonusTextCacheSize >= CACHE_CAP) {
            _bonusTextCache = {};
            _bonusTextCacheSize = 0;
        }
        if (!_bonusTextCache[relic.itemId]) _bonusTextCacheSize++;
        _bonusTextCache[relic.itemId] = { meta: meta, result: result };
        return result;
    };

    PartyMenu_RelicGridSubViewController.prototype._formatCompactTooltipText = function(relic) {
        if (!relic || !relic.itemId || !window.RelicGridCore || typeof window.RelicGridCore.getRelicMeta !== 'function') {
            return 'None';
        }
        var meta = window.RelicGridCore.getRelicMeta(relic.itemId);
        var cachedCompact = _compactTextCache[relic.itemId];
        if (cachedCompact && cachedCompact.meta === meta) {
            return cachedCompact.result;
        }
        var shortLabels = PARAM_SHORT_LABELS;
        var parts = [];
        var order = PARAM_ORDER;
        for (var i = 0; i < order.length; i++) {
            var k = order[i];
            var v = meta.params ? (meta.params[k] || 0) : 0;
            var pct = meta.paramPercents ? (meta.paramPercents[k] || 0) : 0;
            if (v !== 0) {
                parts.push((v > 0 ? '+' : '') + v + ' ' + shortLabels[k]);
            }
            if (pct !== 0) {
                parts.push(formatRelicPercent(pct) + ' ' + shortLabels[k]);
            }
        }
        if (Array.isArray(meta.skills) && window.$dataSkills) {
            for (var s = 0; s < meta.skills.length; s++) {
                var sid = meta.skills[s];
                var sk = $dataSkills[sid];
                if (sk && sk.name) {
                    parts.push(sk.name);
                }
            }
        }
        var attackSkill = meta.attackSkillId && window.$dataSkills ?
            $dataSkills[meta.attackSkillId] : null;
        if (attackSkill && attackSkill.name) {
            parts.push('New basic attack: ' + attackSkill.name);
        }
        var compactEffects = relicEffectParts(meta);
        for (var ce = 0; ce < compactEffects.length; ce++) {
            parts.push(compactEffects[ce]);
        }
        var result = parts.length === 0 ? 'No Bonus' :
            parts.join(' · ');
        if (_compactTextCacheSize >= CACHE_CAP) {
            _compactTextCache = {};
            _compactTextCacheSize = 0;
        }
        if (!_compactTextCache[relic.itemId]) _compactTextCacheSize++;
        _compactTextCache[relic.itemId] = {
            meta: meta, result: result
        };
        return result;
    };

    PartyMenu_RelicGridSubViewController.prototype._getHoveredRelicAt = function(px, py) {
        var actor = this._currentActor();
        var state = this._getGridState(actor);
        var pitch = CELL_SPRITE_SIZE + GRID_CELL_GAP;
        var scratch = this._hoverScratch;

        if (state && px >= this._gridRect.x && px <= this._gridRect.x + this._gridRect.w &&
            py >= this._gridRect.y && py <= this._gridRect.y + this._gridRect.h) {
            var c = Math.floor((px - this._gridRect.x) / pitch);
            var r = Math.floor((py - this._gridRect.y) / pitch);
            if (r >= 0 && r < GRID_DIM && c >= 0 && c < GRID_DIM && state.cells && state.cells[r] && state.cells[r][c]) {
                var cell = state.cells[r][c];
                if (cell.occupantId) {
                    var eqRel = this._findRelicById(state, cell.occupantId);
                    if (eqRel) {
                        if (this._hoverKeyId !== cell.occupantId) {
                            this._hoverKeyId = cell.occupantId;
                            this._hoverKeyText =
                                'grid_eq_' + cell.occupantId;
                        }
                        scratch.key = this._hoverKeyText;
                        scratch.relic = eqRel;
                        return scratch;
                    }
                }
                if (cell.fixedRelicId && state.fixedDefinitions && state.fixedDefinitions[cell.fixedRelicId]) {
                    var fDef = state.fixedDefinitions[cell.fixedRelicId];
                    var fItem = window.$dataItems && $dataItems[fDef.itemId];
                    var fixedKeyId = 'fix:' + cell.fixedRelicId +
                        ':' + fDef.itemId;
                    if (this._hoverKeyId !== fixedKeyId) {
                        this._hoverKeyId = fixedKeyId;
                        this._hoverKeyText =
                            'grid_fix_' + cell.fixedRelicId;
                        this._hoverFixedRelic = {
                            id: cell.fixedRelicId,
                            itemId: fDef.itemId,
                            name: fItem ? fItem.name :
                                ('Fixed Relic #' + fDef.itemId)
                        };
                    }
                    scratch.key = this._hoverKeyText;
                    scratch.relic = this._hoverFixedRelic;
                    return scratch;
                }
            }
        }

        if (px >= this._invRect.x && px <= this._invRect.x + this._invRect.w &&
            py >= this._invRect.y && py <= this._invRect.y + this._invRect.h) {
            var grouped = this._getGroupedUnequippedRelics(actor, state);
            var metrics = this._getInventoryMetrics(grouped.length);
            var topY = this._invRect.y + metrics.listTop + 4;
            if (py >= topY && py <= topY + metrics.maxRows * metrics.rowH) {
                var rowIdx = Math.floor((py - topY) / metrics.rowH);
                var idx = metrics.startRow + rowIdx;
                if (idx >= 0 && idx < grouped.length && grouped[idx] && grouped[idx].relic) {
                    var invKeyId = 'inv:' + grouped[idx].key;
                    if (this._hoverKeyId !== invKeyId) {
                        this._hoverKeyId = invKeyId;
                        this._hoverKeyText = 'inv_' + grouped[idx].key;
                    }
                    scratch.key = this._hoverKeyText;
                    scratch.relic = grouped[idx].relic;
                    return scratch;
                }
            }
        }

        return null;
    };

    PartyMenu_RelicGridSubViewController.prototype._updateHoverTooltip = function() {
        this._readCursor();
        var hovered = this._getHoveredRelicAt(
            this._cursorX, this._cursorY);
        if (!hovered || !hovered.relic) {
            if (this._hoverKey) {
                this._hoverKey = '';
                this._hoverRelic = null;
                this._resetHoverTooltip();
            }
            return;
        }
        if (DC.pointer.consumeMoved()) {
            this._hoverKey = hovered.key;
            this._hoverRelic = hovered.relic;
            this._resetHoverTooltip();
            return;
        }
        this._hoverKey = hovered.key;
        this._hoverRelic = hovered.relic;
        if (this._tooltipTextKey !== hovered.key ||
                this._tooltipTextItem !== hovered.relic.itemId) {
            this._tooltipTextKey = hovered.key;
            this._tooltipTextItem = hovered.relic.itemId;
            this._tooltipText =
                this._formatCompactTooltipText(hovered.relic);
        }
        this._tooltipSpr.updateHover(hovered.key,
            this._tooltipText,
            this._cursorX - this._pageRoot.x,
            this._cursorY - this._pageRoot.y);
    };

    // Drawn dot-shape size under the existing fit caps (28px wide,
    // rowH - 6 tall). Single-sourced so the inventory column width
    // and each row's centering use identical geometry.
    PartyMenu_RelicGridSubViewController.prototype._shapeDotsSize = function(entry, rowH) {
        if (entry._dotsSize && entry._dotsRowH === rowH) {
            return entry._dotsSize;
        }
        var pitch = INV_DOT_SIZE + INV_DOT_GAP;
        var shapeW = Math.max(INV_DOT_SIZE, entry.spanCols * pitch - INV_DOT_GAP);
        var shapeH = Math.max(INV_DOT_SIZE, entry.spanRows * pitch - INV_DOT_GAP);
        var maxFitH = Math.max(INV_DOT_SIZE, rowH - 6);
        var maxFitW = Math.max(INV_DOT_SIZE, 28);
        var scale = Math.min(1, maxFitW / shapeW, maxFitH / shapeH);
        var size = {
            drawW: Math.max(INV_DOT_SIZE, Math.round(shapeW * scale)),
            drawH: Math.max(INV_DOT_SIZE, Math.round(shapeH * scale)),
            step: pitch * scale,
            dotPx: Math.max(2, Math.round(INV_DOT_SIZE * scale))
        };
        entry._dotsRowH = rowH;
        entry._dotsSize = size;
        return size;
    };

    // Dotted shapes own a fixed column (columnX/columnW, sized by
    // the biggest drawn shape in the full grouped inventory);
    // every shape is centered in it instead of right-aligned, so
    // the quantity column left of it never shifts with shape width.
    PartyMenu_RelicGridSubViewController.prototype._drawShapeDots = function(bmp, entry, columnX, columnW, rowTopY, rowH, dotColor) {
        var size = this._shapeDotsSize(entry, rowH);
        var startX = Math.round(columnX + (columnW - size.drawW) * 0.5);
        var startY = Math.round(rowTopY + (rowH - size.drawH) * 0.5);

        for (var i = 0; i < entry.offsets.length; i++) {
            var off = entry.offsets[i];
            var dx = Math.round(startX + off.dc * size.step);
            var dy = Math.round(startY + off.dr * size.step);
            bmp.fillRect(dx, dy, size.dotPx, size.dotPx, dotColor);
        }
        return size.drawW;
    };

    PartyMenu_RelicGridSubViewController.prototype._drawCellCountWithStar = function(bmp, cellCount, rightEdgeX, textY, rowH, textColor) {
        bmp.fontSize = INV_ROW_FONT_SIZE;
        bmp.outlineWidth = SMALL_OUTLINE_WIDTH;
        var starGlyph = '★';
        var numStr = String(cellCount);
        var starW = textWidthCached(starGlyph, INV_ROW_FONT_SIZE);
        var numW = textWidthCached(numStr, INV_ROW_FONT_SIZE);
        var gap = 2;
        var totalW = numW + gap + starW;
        var numX = Math.round(rightEdgeX - totalW);
        var starX = Math.round(numX + numW + gap);

        bmp.textColor = textColor;
        bmp.drawText(numStr, numX, textY, numW + 2, rowH, 'left');

        bmp.textColor = INV_STAR_COLOR;
        bmp.drawText(starGlyph, starX, textY, starW + 2, rowH, 'left');

        bmp.fontSize = INV_ROW_FONT_SIZE;
        return totalW;
    };


    PartyMenu_RelicGridSubViewController.prototype._applyInfoPanelGeometry = function() {
        if (!this._infoPanelRect) return;
        var total = this._infoPanelRect;
        var descH = Math.max(INV_DESC_MIN_H,
            Math.min(INV_DESC_MAX_H, Math.round(this._descH)));
        var invH = Math.max(52, total.h - INV_DESC_GAP - descH);
        this._descH = descH;
        this._invRect.x = total.x;
        this._invRect.y = total.y;
        this._invRect.w = total.w;
        this._invRect.h = invH;
        this._descRect.x = total.x;
        this._descRect.y = total.y + invH + INV_DESC_GAP;
        this._descRect.w = total.w;
        this._descRect.h = descH;
        if (this._invSpr) {
            this._invSpr.x = total.x;
            this._invSpr.y = total.y;
            if (this._invFrameW !== total.w ||
                    this._invFrameH !== invH) {
                this._invFrameW = total.w;
                this._invFrameH = invH;
                this._invSpr.setFrame(0, 0, total.w, invH);
            }
        }
        if (this._descSpr) {
            this._descSpr.x = total.x;
            this._descSpr.y = this._descRect.y;
            if (this._descFrameW !== total.w ||
                    this._descFrameH !== descH) {
                this._descFrameW = total.w;
                this._descFrameH = descH;
                this._descSpr.setFrame(0, 0, total.w, descH);
            }
        }
        if (this._syncInventoryNeon) this._syncInventoryNeon();
    };

    PartyMenu_RelicGridSubViewController.prototype._setDescriptionHeight = function(lineCount) {
        var target = INV_DESC_PAD_Y * 2 +
            Math.max(1, Math.min(3, lineCount)) * INV_DESC_LINE_H;
        this._descTargetH = target;
        if (this._infoPanelSnap) {
            this._infoPanelSnap = false;
            this._infoPanelAnim = null;
            this._descH = target;
            this._applyInfoPanelGeometry();
            return;
        }
        if (Math.round(this._descH) === target) {
            this._descH = target;
            this._infoPanelAnim = null;
            this._applyInfoPanelGeometry();
            return;
        }
        if (!this._infoPanelAnim ||
                this._infoPanelAnim.to !== target) {
            this._infoPanelAnim = {
                from: this._descH,
                to: target,
                frame: 0
            };
        }
    };

    PartyMenu_RelicGridSubViewController.prototype._updateInfoPanelAnimation = function() {
        var anim = this._infoPanelAnim;
        if (!anim) return;
        anim.frame++;
        var t = Math.min(1, anim.frame / INV_DESC_ANIM_FRAMES);
        // Smootherstep: quick, soft at both ends, no overshoot.
        var e = t * t * t * (t * (t * 6 - 15) + 10);
        this._descH = anim.from + (anim.to - anim.from) * e;
        if (t >= 1) {
            this._descH = anim.to;
            this._infoPanelAnim = null;
        }
        this._applyInfoPanelGeometry();
        this._refreshInfoPanel();
    };

    PartyMenu_RelicGridSubViewController.prototype._drawInfoWindow = function(bmp, height) {
        var drawH = Math.max(1, Math.min(bmp.height,
            Math.round(height || bmp.height)));
        bmp.fillRect(0, 0, bmp.width, drawH, INV_PANEL_BG);
        var src = this._invBorderBmp;
        if (!src || !src.isReady || !src.isReady() ||
                src.width < 32 || src.height < 32) {
            var ctx = bmp._context;
            if (ctx) {
                ctx.save();
                ctx.strokeStyle = INV_PANEL_FALLBACK_BORDER;
                ctx.lineWidth = 1;
                ctx.strokeRect(0.5, 0.5,
                    bmp.width - 1, drawH - 1);
                ctx.restore();
            }
            return;
        }
        var slice = Math.min(INV_PANEL_BORDER_SLICE,
            Math.floor(src.width / 2), Math.floor(src.height / 2),
            Math.floor(bmp.width / 2), Math.floor(drawH / 2));
        var srcMidW = src.width - slice * 2;
        var srcMidH = src.height - slice * 2;
        var dstMidW = bmp.width - slice * 2;
        var dstMidH = drawH - slice * 2;
        var row, col, sx, sy, sw, sh, dx, dy, dw, dh;
        for (row = 0; row < 3; row++) {
            sy = row === 0 ? 0 : (row === 1 ? slice :
                src.height - slice);
            sh = row === 1 ? srcMidH : slice;
            dy = row === 0 ? 0 : (row === 1 ? slice :
                drawH - slice);
            dh = row === 1 ? dstMidH : slice;
            for (col = 0; col < 3; col++) {
                sx = col === 0 ? 0 : (col === 1 ? slice :
                    src.width - slice);
                sw = col === 1 ? srcMidW : slice;
                dx = col === 0 ? 0 : (col === 1 ? slice :
                    bmp.width - slice);
                dw = col === 1 ? dstMidW : slice;
                bmp.blt(src, sx, sy, sw, sh, dx, dy, dw, dh);
            }
        }
    };

    PartyMenu_RelicGridSubViewController.prototype._refreshInfoPanel = function() {
        var bmp = this._invBmp;
        var descBmp = this._descBmp;

        var actor = this._currentActor();
        var state = this._getGridState(actor);
        var grouped = this._getGroupedUnequippedRelics(actor, state);
        var unequippedCount = this._groupedUnequippedCount;
        var modeColor = getModeAccentColor(this._mode);

        var inspectedRelic = null;
        if (this._heldRelic && this._heldRelic.relic) {
            inspectedRelic = this._heldRelic.relic;
        } else if (grouped.length > 0) {
            if (this._invIndex >= grouped.length) {
                this._invIndex = Math.max(0, grouped.length - 1);
            }
            inspectedRelic = grouped[this._invIndex].relic;
        }
        var bonusText = this._formatRelicBonusesText(inspectedRelic);
        this._setDescriptionHeight(bonusText.lines.length);

        // C2/C4: full bitmap redraw only when an input changes.
        // Grid focus movement and stationary hover are not inputs;
        // description-height animation changes invRect/descRect
        // heights and therefore still redraws every anim frame.
        var borderReady = !!(this._invBorderBmp &&
            this._invBorderBmp.isReady &&
            this._invBorderBmp.isReady());
        var epochs = coreEpochs(actor);
        var infoSig = this._viewGen + '|' +
            (actor ? actor.actorId() : 0) + '|' + this._mode +
            '|' + this._invIndex + '|' +
            (inspectedRelic ?
                (inspectedRelic.id || inspectedRelic.itemId) : '-') +
            '|' + Math.round(this._invRect.h) + '|' +
            Math.round(this._descRect.h) + '|' +
            (borderReady ? 1 : 0) + '|' + epochs.state + '|' +
            epochs.data;
        if (infoSig === this._infoPanelSig &&
                this._infoPanelList === this._groupedCacheList) {
            return;
        }
        this._infoPanelSig = infoSig;
        this._infoPanelList = this._groupedCacheList;

        bmp.clear();
        descBmp.clear();
        this._drawInfoWindow(bmp, this._invRect.h);
        this._drawInfoWindow(descBmp, this._descRect.h);

        bmp.fontSize = INV_HEADER_FONT_SIZE;
        bmp.textColor = modeColor;
        bmp.outlineColor = 'rgba(38,43,68,0.85)';
        bmp.outlineWidth = TEXT_OUTLINE_WIDTH;
        bmp.drawText(
            'Relics Inventory (' + unequippedCount + ')',
            Math.round(16 + INV_HEADER_OFFSET_X),
            Math.round(9 + INV_HEADER_OFFSET_Y),
            Math.max(20, bmp.width - 32),
            22,
            'center'
        );

        var metrics = this._getInventoryMetrics(grouped.length);
        var listTop = metrics.listTop;
        var listH = metrics.listH;

        if (grouped.length === 0) {
            bmp.fontSize = INV_EMPTY_FONT_SIZE;
            bmp.outlineWidth = SMALL_OUTLINE_WIDTH;
            bmp.textColor = '#8ea9bc';
            bmp.drawText(
                'No unequipped relics',
                Math.round(18 + INV_ROW_TEXT_OFFSET_X),
                Math.round(listTop + 8 + INV_ROW_TEXT_OFFSET_Y),
                Math.max(20, bmp.width - 36),
                20,
                'left'
            );
        } else {
            var rowH = metrics.rowH;
            var maxRows = metrics.maxRows;
            var startRow = metrics.startRow;
            var visibleCount = Math.min(grouped.length - startRow, maxRows);
            var rowDrawH = rowH - 2;

            // Fixed right-side columns, sized over the full grouped
            // inventory (not only visible rows) so neither column
            // shifts while scrolling: the dotted-shape column takes
            // the biggest drawn shape width and stays flush with
            // the previous right edge; the quantity column left of
            // it takes the widest '#x' text (plus the previous 4px
            // slack) and centers every quantity in it.
            var rightEdge = bmp.width - 18 + Math.round(INV_META_OFFSET_X);
            var shapeColW = INV_DOT_SIZE;
            var qtyColW = 0;
            for (var g = 0; g < grouped.length; g++) {
                shapeColW = Math.max(shapeColW,
                    this._shapeDotsSize(grouped[g], rowDrawH).drawW);
                qtyColW = Math.max(qtyColW,
                    textWidthCached(grouped[g].count + 'x',
                        INV_ROW_FONT_SIZE) + 4);
            }
            var shapeColX = rightEdge - shapeColW;
            var qtyColX = shapeColX - INV_QTY_SHAPE_GAP - qtyColW;

            for (var i = 0; i < visibleCount; i++) {
                var idx = startRow + i;
                var entry = grouped[idx];
                var ry = Math.round(listTop + 4 + i * rowH);
                var sel = (idx === this._invIndex);

                if (sel) {
                    bmp.fillRect(14, ry, bmp.width - 28, rowDrawH, 'rgba(247,182,67,0.18)');
                }

                var textY = Math.round(ry + INV_ROW_TEXT_OFFSET_Y);

                // Row order: star + cell count (leftmost), relic name,
                // quantity, shape dots (rightmost).
                bmp.fontSize = INV_ROW_FONT_SIZE;
                bmp.outlineWidth = SMALL_OUTLINE_WIDTH;
                var starX = Math.round(20 + INV_ROW_TEXT_OFFSET_X);
                bmp.textColor = INV_STAR_COLOR;
                bmp.drawText('★', starX, textY + Math.round(INV_META_OFFSET_Y),
                    INV_ROW_FONT_SIZE + 2, rowDrawH, 'left');
                var cellsStr = String(entry.cellCount);
                var cellsX = starX + INV_ROW_FONT_SIZE + 2;
                bmp.textColor = sel ? INV_CELLS_COLOR : '#f1cd8e';
                bmp.drawText(cellsStr, cellsX, textY + Math.round(INV_META_OFFSET_Y),
                    textWidthCached(cellsStr, INV_ROW_FONT_SIZE) + 2, rowDrawH, 'left');

                this._drawShapeDots(
                    bmp,
                    entry,
                    shapeColX,
                    shapeColW,
                    ry + Math.round(INV_META_OFFSET_Y),
                    rowDrawH,
                    sel ? '#f7b643' : '#b3bfe4'
                );

                bmp.fontSize = INV_ROW_FONT_SIZE;
                bmp.outlineWidth = SMALL_OUTLINE_WIDTH;
                var qtyStr = entry.count + 'x';
                bmp.textColor = sel ? '#a3d4fb' : INV_COUNT_COLOR;
                bmp.drawText(
                    qtyStr,
                    qtyColX,
                    textY + Math.round(INV_META_OFFSET_Y),
                    qtyColW,
                    rowDrawH,
                    'center'
                );

                var nameX = Math.round(cellsX + textWidthCached(cellsStr, INV_ROW_FONT_SIZE) + 8);
                var nameW = Math.max(24, qtyColX - nameX - INV_NAME_QTY_GAP);
                bmp.fontSize = INV_ROW_FONT_SIZE;
                bmp.outlineWidth = SMALL_OUTLINE_WIDTH;
                drawAttrText(bmp, entry.name, nameX, textY, INV_ROW_FONT_SIZE,
                    sel ? '#f4f4f4' : '#c3cce9', rowDrawH, nameW);
            }

            if (grouped.length > maxRows) {
                var trackX = bmp.width - 8;
                var trackY = listTop + 4;
                var trackH = Math.max(12, maxRows * rowH - 4);
                var thumbH = Math.max(12, Math.round(trackH * (maxRows / grouped.length)));
                var maxScrollOffset = Math.max(1, metrics.maxStartRow);
                var scrollRatio = DC.motion.clamp01(startRow / maxScrollOffset);
                var thumbY = trackY + Math.round((trackH - thumbH) * scrollRatio);
                bmp.fillRect(trackX, trackY, 3, trackH, 'rgba(244,244,244,0.14)');
                bmp.fillRect(trackX, thumbY, 3, thumbH, modeColor);
            }
        }

        descBmp.fontSize = INV_BONUS_FONT_SIZE;
        descBmp.outlineColor = 'rgba(38,43,68,0.85)';
        descBmp.outlineWidth = SMALL_OUTLINE_WIDTH;
        var descTextH = bonusText.lines.length * INV_DESC_LINE_H;
        var descTextY = Math.round((this._descRect.h - descTextH) * 0.5);
        for (var dl = 0; dl < bonusText.lines.length; dl++) {
            var descLine = bonusText.lines[dl];
            var descLineW = textWidthCached(descLine.text,
                INV_BONUS_FONT_SIZE);
            var descMaxW = Math.max(20, descBmp.width - 40);
            // Centered as a text block, with a small left indent;
            // long lines clamp to the same 20px inner margin.
            var descX = Math.round((descBmp.width - descLineW) * 0.5) +
                8 + Math.round(INV_BONUS_OFFSET_X);
            descX = Math.max(20, Math.min(descX,
                descBmp.width - 20 - Math.min(descLineW, descMaxW)));
            drawAttrText(descBmp, descLine.text, descX,
                descTextY + dl * INV_DESC_LINE_H +
                    Math.round(INV_BONUS_OFFSET_Y),
                INV_BONUS_FONT_SIZE, descLine.color,
                INV_DESC_LINE_H, descMaxW);
        }

        bmp._setDirty();
        descBmp._setDirty();
    };

    PartyMenu_RelicGridSubViewController.prototype._syncInventoryNeon = function() {
        if (!this._inventoryNeonSpr || !this._invRect) return;
        if (this._mode !== 'edit') {
            if (this._invNeonSig !== 'hidden') {
                this._invNeonSig = 'hidden';
                this._inventoryNeonSpr.hide();
            }
            return;
        }
        // Equip mode only; description window is deliberately absent.
        var sig = 'equip-inventory|' + this._invRect.x + '|' +
            this._invRect.y + '|' + this._invRect.w + '|' +
            Math.round(this._invRect.h);
        if (sig === this._invNeonSig &&
                this._inventoryNeonSpr.visible) {
            return;
        }
        this._invNeonSig = sig;
        var target = this._invNeonTargets[0];
        target.x = this._invRect.x;
        target.y = this._invRect.y;
        target.w = this._invRect.w;
        target.h = this._invRect.h;
        this._inventoryNeonSpr.showTargets(
            this._invNeonTargets, sig);
    };

    PartyMenu_RelicGridSubViewController.prototype._updateInventoryDimming = function() {
        if (!this._invSpr) return;
        var targetOp = (this._mode === 'unlock') ? UNLOCK_INV_DIM_OPACITY : 255;
        if (this._invSpr.opacity === targetOp &&
                (!this._descSpr ||
                    this._descSpr.opacity === targetOp)) {
            return;
        }
        var sprites = this._dimSprites ||
            (this._dimSprites = [this._invSpr, this._descSpr]);
        for (var i = 0; i < sprites.length; i++) {
            var spr = sprites[i];
            if (spr && spr.opacity !== targetOp) {
                spr.opacity += ((targetOp - spr.opacity) > 0 ? 1 :
                    ((targetOp - spr.opacity) < 0 ? -1 : 0)) *
                    Math.min(Math.abs(targetOp - spr.opacity), 18);
            }
        }
    };

    PartyMenu_RelicGridSubViewController.prototype._refreshRotateSprite = function() {
        var useCustom = this._rotateBmp && this._rotateBmp.isReady() &&
                        this._rotateBmp.width > 0 && this._rotateBmp.height > 0;
        var srcBmp = useCustom ? this._rotateBmp : this._rotateFallbackBmp;
        var opacity = this._focusTarget === 'btn_rotate' ? 255 : 225;
        // Per-frame call: writes only on bitmap/focus change or
        // while the vibrate animation runs (C3/C4).
        if (this._rotateAppliedBmp !== srcBmp) {
            this._rotateAppliedBmp = srcBmp;
            this._rotateSpr.bitmap = srcBmp;
            this._rotateSpr.setFrame(0, 0, srcBmp.width,
                srcBmp.height);
            this._rotateSpr.scale.x = ROTATE_BTN_SIZE /
                Math.max(1, srcBmp.width);
            this._rotateSpr.scale.y = ROTATE_BTN_SIZE /
                Math.max(1, srcBmp.height);
        }
        if (this._rotateSpr.opacity !== opacity) {
            this._rotateSpr.opacity = opacity;
        }
        if (this._rotateVibrateFrames > 0) {
            this._rotateVibrateFrames--;
            var decay = this._rotateVibrateFrames / Math.max(1, BTN_VIBRATE_FRAMES);
            this._rotateSpr.x = this._rotateBaseX;
            this._rotateSpr.y = Math.round(this._rotateBaseY + Math.sin((1 - decay) * Math.PI) * 3);
            if (this._rotateVibrateFrames === 0) {
                this._rotateSpr.y = this._rotateBaseY;
            }
        } else if (this._rotateSpr.x !== this._rotateBaseX ||
                this._rotateSpr.y !== this._rotateBaseY) {
            this._rotateSpr.x = this._rotateBaseX;
            this._rotateSpr.y = this._rotateBaseY;
        }
    };

    PartyMenu_RelicGridSubViewController.prototype._refreshAll = function() {
        this._refreshTopBar();
        this._refreshGridTiles();
        this._refreshRelicsAndGhost();
        this._refreshInfoPanel();
        this._refreshRotateSprite();
        this._syncInventoryNeon();
        this._updateInventoryDimming();
    };

    PartyMenu_RelicGridSubViewController.prototype._getFocusBounds = function() {
        var b = this._focusBoundsScratch;
        if (this._focusTarget === 'btn_rotate') {
            b.x = this._rotateBaseX; b.y = this._rotateBaseY;
            b.w = ROTATE_BTN_SIZE; b.h = ROTATE_BTN_SIZE;
            return b;
        }
        if (this._focusTarget === 'btn_mode' ||
                this._focusTarget === 'btn_cancel' ||
                this._focusTarget === 'btn_save') {
            var btn = this._focusTarget === 'btn_mode' ?
                this._btnMode : this._focusTarget === 'btn_cancel' ?
                this._btnCancel : this._btnSave;
            b.x = btn._anchorX; b.y = btn._anchorY;
            b.w = btn._btnW; b.h = btn._btnH;
            return b;
        }
        if (this._focusTarget === 'inv') {
            b.x = this._invRect.x; b.y = this._invRect.y;
            b.w = this._invRect.w; b.h = this._invRect.h;
            return b;
        }

        var pitch = CELL_SPRITE_SIZE + GRID_CELL_GAP;
        var baseX = this._gridRect.x + this._gridCol * pitch;
        var baseY = this._gridRect.y + this._gridRow * pitch;
        var tile = this._cellSprites && this._cellSprites[this._gridRow] && this._cellSprites[this._gridRow][this._gridCol];

        if (tile) {
            var sx = tile.scale ? tile.scale.x : 1;
            var sy = tile.scale ? tile.scale.y : 1;
            var w = CELL_SPRITE_SIZE * sx;
            var h = CELL_SPRITE_SIZE * sy;
            var cx = this._gridRect.x + tile.x;
            var cy = this._gridRect.y + tile.y;
            b.x = cx - w * 0.5;
            b.y = cy - h * 0.5;
            b.w = w;
            b.h = h;
            return b;
        }

        b.x = baseX; b.y = baseY;
        b.w = CELL_SPRITE_SIZE; b.h = CELL_SPRITE_SIZE;
        return b;
    };

    PartyMenu_RelicGridSubViewController.prototype._getFocusTarget = function() {
        if (this._focusTarget === 'btn_rotate') return this._rotateSpr;
        if (this._focusTarget === 'btn_mode') return this._btnMode;
        if (this._focusTarget === 'btn_cancel') return this._btnCancel;
        if (this._focusTarget === 'btn_save') return this._btnSave;
        if (this._focusTarget === 'inv') return this._invSpr;
        return this._cellSprites && this._cellSprites[this._gridRow] ?
            this._cellSprites[this._gridRow][this._gridCol] : null;
    };

    PartyMenu_RelicGridSubViewController.prototype._syncSnakeCursor = function(instant) {
        var b = this._getFocusBounds();
        var snap = instant || !this._snakeRect.init;
        this._snakeRect.init = true;
        // setColor busts DoctrineCore's resolved-color cache;
        // call only on mode change, not every frame.
        var snakeColor = this._mode === 'unlock' ?
            'modeUnlock' : 'modeEquip';
        if (this._snakeColor !== snakeColor) {
            this._snakeColor = snakeColor;
            this._snakeSpr.setColor(snakeColor);
        }
        this._snakeSpr.showRect(b.x, b.y, b.w, b.h, true,
            this._getFocusTarget());
    };

    PartyMenu_RelicGridSubViewController.prototype._swapActorInPlace = function(delta) {
        if (!this._scene || typeof this._scene.cyclePartyTab !== 'function') return;
        this._heldRelic = null;
        this._dragRelicSpr.visible = false;
        this._resetHoverTooltip();
        this._scene.cyclePartyTab(delta);
        this._selectedUnlockCell = null;
        var nextActor = this._currentActor();
        var nextState = this._getGridState(nextActor);
        if (window.RelicGridCore && typeof window.RelicGridCore.getRelics === 'function' && nextActor) {
            window.RelicGridCore.getRelics(nextActor);
        }
        if (nextActor && !this._sessionSnapshots[nextActor.actorId()]) {
            this._sessionSnapshots[nextActor.actorId()] =
                captureRelicSessionSnapshot(nextActor, nextState);
        }
        this._refreshAll();
    };

    PartyMenu_RelicGridSubViewController.prototype._pollActorSwapKeys = function() {
        if (Input.isTriggered('pageup')) {
            // Q also maps to pageup; mark held so the configured-key
            // edge below does not swap a second time next poll.
            this._prevLeftHeld = true;
            this._swapActorInPlace(-1);
            return;
        }
        if (Input.isTriggered('pagedown')) {
            this._prevRightHeld = true;
            this._swapActorInPlace(1);
            return;
        }
        var lHeld = configuredKeyHeld(KEY_LEFT_TAB, 'relicGridPrevActor');
        var rHeld = configuredKeyHeld(KEY_RIGHT_TAB, 'relicGridNextActor');
        if (lHeld && !this._prevLeftHeld) this._swapActorInPlace(-1);
        if (rHeld && !this._prevRightHeld) this._swapActorInPlace(1);
        this._prevLeftHeld = lHeld;
        this._prevRightHeld = rHeld;
    };

    PartyMenu_RelicGridSubViewController.prototype._moveDirectional = function(dir) {
        if (this._focusTarget === 'grid') {
            if (dir === 'up') {
                if (this._gridRow > 0) this._gridRow--;
            } else if (dir === 'down') {
                if (this._gridRow < GRID_DIM - 1) this._gridRow++;
                else this._focusTarget = 'btn_mode';
            } else if (dir === 'left') {
                if (this._gridCol > 0) this._gridCol--;
            } else if (dir === 'right') {
                if (this._gridCol < GRID_DIM - 1) this._gridCol++;
                else this._focusTarget = 'inv';
            }
            DC.audio.hover();
            this._syncModeButtons();
            this._refreshGridTiles();
            this._refreshRelicsAndGhost();
            this._refreshInfoPanel();
            return;
        }

        if (this._focusTarget === 'inv') {
            var invActor = this._currentActor();
            var grouped = this._getGroupedUnequippedRelics(
                invActor, this._getGridState(invActor));
            if (dir === 'left') {
                this._focusTarget = 'grid';
            } else if (dir === 'down') {
                if (grouped.length > 1 && this._invIndex < grouped.length - 1) this._invIndex++;
                else this._focusTarget = 'btn_mode';
            } else if (dir === 'up') {
                if (this._invIndex > 0) this._invIndex--;
            }
            DC.audio.hover();
            this._syncModeButtons();
            this._refreshGridTiles();
            this._refreshRelicsAndGhost();
            this._refreshInfoPanel();
            return;
        }

        if (dir === 'up') {
            this._focusTarget = 'inv';
            DC.audio.hover();
            this._syncModeButtons();
            this._refreshGridTiles();
            this._refreshRelicsAndGhost();
            return;
        }

        var order = FOCUS_ORDER;
        var idx = order.indexOf(this._focusTarget);
        if (idx < 0) idx = 1;
        if (dir === 'left' && idx > 0) {
            this._focusTarget = order[idx - 1];
            DC.audio.hover();
            this._syncModeButtons();
            this._refreshGridTiles();
            this._refreshRelicsAndGhost();
        } else if (dir === 'right' && idx < order.length - 1) {
            this._focusTarget = order[idx + 1];
            DC.audio.hover();
            this._syncModeButtons();
            this._refreshGridTiles();
            this._refreshRelicsAndGhost();
        }
    };

    PartyMenu_RelicGridSubViewController.prototype._activateFocus = function() {
        if (this._focusTarget === 'btn_rotate') {
            this._triggerRotate();
            return;
        }
        if (this._focusTarget === 'btn_mode') {
            this._btnMode._vibrateFrames = BTN_VIBRATE_FRAMES;
            this._setMode(this._mode === 'unlock' ? 'edit' : 'unlock', false);
            return;
        }
        if (this._focusTarget === 'btn_cancel') {
            this._btnCancel._vibrateFrames = BTN_VIBRATE_FRAMES;
            this._cancelAndDiscard();
            return;
        }
        if (this._focusTarget === 'btn_save') {
            this._btnSave._vibrateFrames = BTN_VIBRATE_FRAMES;
            this._saveAndReturn();
            return;
        }
        if (this._focusTarget === 'grid') {
            this._interactWithCell(this._gridRow, this._gridCol);
            return;
        }
        if (this._focusTarget === 'inv') {
            var actor = this._currentActor();
            var state = this._getGridState(actor);
            var grouped = this._getGroupedUnequippedRelics(actor, state);
            var groupEntry = grouped[this._invIndex];
            var chosen = groupEntry ? groupEntry.relic : null;
            if (this._mode === 'edit' && chosen) {
                this._heldRelic = {
                    relic: chosen,
                    fromGrid: false,
                    instanceId: null,
                    origRow: -1,
                    origCol: -1,
                    origRot: 0
                };
                this._relicRotation = 0;
                this._focusTarget = 'grid';
                DC.audio.confirm();
                this._syncModeButtons();
                this._refreshAll();
            } else {
                DC.audio.hover();
            }
        }
    };

    PartyMenu_RelicGridSubViewController.prototype._hitTestAt = function(px, py) {
        var hit = this._hitScratch;
        hit.row = 0;
        hit.col = 0;
        hit.invRow = 0;
        hit.startRow = 0;
        if (px >= this._rotateBaseX && px <= this._rotateBaseX + ROTATE_BTN_SIZE &&
            py >= this._rotateBaseY && py <= this._rotateBaseY + ROTATE_BTN_SIZE) {
            hit.target = 'btn_rotate';
            return hit;
        }
        if (px >= this._btnMode._anchorX && px <= this._btnMode._anchorX + this._btnMode._btnW &&
            py >= this._btnMode._anchorY && py <= this._btnMode._anchorY + this._btnMode._btnH) {
            hit.target = 'btn_mode';
            return hit;
        }
        if (px >= this._btnCancel._anchorX && px <= this._btnCancel._anchorX + this._btnCancel._btnW &&
            py >= this._btnCancel._anchorY && py <= this._btnCancel._anchorY + this._btnCancel._btnH) {
            hit.target = 'btn_cancel';
            return hit;
        }
        if (px >= this._btnSave._anchorX && px <= this._btnSave._anchorX + this._btnSave._btnW &&
            py >= this._btnSave._anchorY && py <= this._btnSave._anchorY + this._btnSave._btnH) {
            hit.target = 'btn_save';
            return hit;
        }
        if (px >= this._gridRect.x && px <= this._gridRect.x + this._gridRect.w &&
            py >= this._gridRect.y && py <= this._gridRect.y + this._gridRect.h) {
            var pitch = CELL_SPRITE_SIZE + GRID_CELL_GAP;
            var c = Math.floor((px - this._gridRect.x) / pitch);
            var r = Math.floor((py - this._gridRect.y) / pitch);
            if (r >= 0 && r < GRID_DIM && c >= 0 && c < GRID_DIM) {
                hit.target = 'grid';
                hit.row = r;
                hit.col = c;
                return hit;
            }
        }
        if (px >= this._invRect.x && px <= this._invRect.x + this._invRect.w &&
            py >= this._invRect.y && py <= this._invRect.y + this._invRect.h) {
            var actor = this._currentActor();
            var grouped = this._getGroupedUnequippedRelics(
                actor, this._getGridState(actor));
            var metrics = this._getInventoryMetrics(grouped.length);
            var listTop = this._invRect.y + metrics.listTop + 4;
            hit.target = 'inv';
            hit.invRow = Math.floor((py - listTop) / metrics.rowH);
            hit.startRow = metrics.startRow;
            return hit;
        }
        hit.target = null;
        return null;
    };

    PartyMenu_RelicGridSubViewController.prototype._updateInput = function() {
        if (!this._visible) return;

        // MAJOR-07: document wheel listener is the single wheel
        // authority; TouchInput.wheelY polling removed (double step).

        if (TouchInput.isCancelled()) {
            if (TouchInput && TouchInput._cancelled !== undefined) TouchInput._cancelled = false;
            if (this._heldRelic) {
                this._heldRelic = null;
                this._dragRelicSpr.visible = false;
                this._relicRotation = 0;
                DC.audio.cancel();
                this._refreshAll();
                return;
            }
        }

        if (Input.isTriggered('cancel')) {
            if (this._heldRelic) {
                this._heldRelic = null;
                this._dragRelicSpr.visible = false;
                this._relicRotation = 0;
                DC.audio.cancel();
                this._refreshAll();
                return;
            }
            this._cancelAndDiscard();
            return;
        }

        this._pollActorSwapKeys();

        var rotHeld = configuredKeyHeld(KEY_ROTATE, 'relicGridRotate');
        if (rotHeld && !this._prevRotateHeld) {
            this._triggerRotate();
        }
        this._prevRotateHeld = rotHeld;

        if (Input.isRepeated('up'))    { this._moveDirectional('up'); }
        else if (Input.isRepeated('down'))  { this._moveDirectional('down'); }
        else if (Input.isRepeated('left'))  { this._moveDirectional('left'); }
        else if (Input.isRepeated('right')) { this._moveDirectional('right'); }

        if (Input.isTriggered('ok')) {
            this._activateFocus();
        }

        if (typeof TouchInput !== 'undefined' && TouchInput) {
            this._readCursor();
            var mx = this._cursorX;
            var my = this._cursorY;
            var moved = (mx !== this._lastMouseX || my !== this._lastMouseY || (TouchInput.isMoved && TouchInput.isMoved()));
            this._lastMouseX = mx;
            this._lastMouseY = my;

            var hit = this._hitTestAt(mx, my);
            if (moved && hit) {
                var prevT = this._focusTarget;
                var prevR = this._gridRow;
                var prevC = this._gridCol;
                this._focusTarget = hit.target;
                if (hit.target === 'grid') {
                    this._gridRow = hit.row;
                    this._gridCol = hit.col;
                }
                if (prevT !== this._focusTarget || prevR !== this._gridRow || prevC !== this._gridCol) {
                    DC.audio.hover();
                    this._syncModeButtons();
                    this._refreshGridTiles();
                    this._refreshRelicsAndGhost();
                    this._refreshInfoPanel();
                }
            }

            // Drag positioning runs once in update() (MAJOR-22/23);
            // it previously also ran here, evaluating placement twice
            // per frame.
            if (TouchInput.isTriggered()) {
                this._resetHoverTooltip();
                if (TouchInput._triggered !== undefined) TouchInput._triggered = false;
                if (TouchInput._released !== undefined) TouchInput._released = false;
                if (hit) {
                    this._focusTarget = hit.target;
                    if (hit.target === 'grid') {
                        this._gridRow = hit.row;
                        this._gridCol = hit.col;
                    } else if (hit.target === 'inv' && typeof hit.invRow === 'number' && hit.invRow >= 0) {
                        var clickActor = this._currentActor();
                        var grouped = this._getGroupedUnequippedRelics(clickActor, this._getGridState(clickActor));
                        var startRow = typeof hit.startRow === 'number' ? hit.startRow : 0;
                        var actualIdx = startRow + hit.invRow;
                        if (actualIdx >= 0 && actualIdx < grouped.length) {
                            this._invIndex = actualIdx;
                        }
                    }
                    this._syncModeButtons();
                    this._activateFocus();
                }
            }
        }
    };

    PartyMenu_RelicGridSubViewController.prototype.update = function() {
        if (!this._visible) return;

        if (this._openProgress < 1) {
            this._openProgress = Math.min(1, this._openProgress + PAGE_TRANS_SPEED);
            this._applyTransition(this._openProgress);
            if (this._openProgress >= 1) {
                this._transitionSettled = true;
            }
        } else if (!this._transitionSettled) {
            this._transitionSettled = true;
            this._applyTransition(1);
        }
        this._updateInfoPanelAnimation();
        this._updateUnlockTint();
        this._syncButtonFeedback();
        this._updateInventoryDimming();
        this._refreshRotateSprite();
        this._syncSnakeCursor(false);
        this._updateInput();
        this._updateHoverTooltip();
        if (this._heldRelic) {
            this._updateDraggedSpritePosition();
        }
    };

    // ================================================================
    // Scene_PartyMenu Hook
    // ================================================================
    var _PMRG_Scene_PartyMenu_create = Scene_PartyMenu.prototype.create;
    function makePartyMenu_RelicGridSubViewController(scene) {
        scene._relicGridSubView = new PartyMenu_RelicGridSubViewController(scene);
    }
    Scene_PartyMenu.prototype.create = function() {
        _PMRG_Scene_PartyMenu_create.call(this);
        // PartyMenuPrewarm may defer this construction to an
        // idle Scene_Map slice (same order, same z-order).
        if (!(window.PartyMenuPrewarm &&
                window.PartyMenuPrewarm.defer(this, 'relic',
                    makePartyMenu_RelicGridSubViewController))) {
            makePartyMenu_RelicGridSubViewController(this);
        }
    };

    var _PMRG_Scene_PartyMenu_terminate = Scene_PartyMenu.prototype.terminate;
    Scene_PartyMenu.prototype.terminate = function() {
        // MAJOR-08: forced scene exit with unconfirmed relic edits
        // restores the Cancel snapshot before listeners detach.
        if (this._relicGridSubView && this._relicGridSubView.isVisible()) {
            this._relicGridSubView.close();
        }
        if (this._relicGridSubView) {
            if (typeof document !== 'undefined' && document.removeEventListener &&
                    this._relicGridSubView._onWheel) {
                document.removeEventListener('wheel', this._relicGridSubView._onWheel);
            }
        }
        _PMRG_Scene_PartyMenu_terminate.call(this);
    };

    var _PMRG_Scene_PartyMenu_activateTargetKey = Scene_PartyMenu.prototype._activateTargetKey;
    Scene_PartyMenu.prototype._activateTargetKey = function(key) {
        if (key === 'grid') {
            this._setFocusKey('grid', true);
            DC.audio.confirm();
            this._activeSubPanel = 'grid';
            if (this._relicGridSubView) this._relicGridSubView.open();
            return;
        }
        _PMRG_Scene_PartyMenu_activateTargetKey.call(this, key);
    };

    var _PMRG_Scene_PartyMenu_handleCancel = Scene_PartyMenu.prototype._handleCancel;
    Scene_PartyMenu.prototype._handleCancel = function() {
        if (this._activeSubPanel === 'grid' && this._relicGridSubView && this._relicGridSubView.isVisible()) {
            this._relicGridSubView._cancelAndDiscard();
            return;
        }
        _PMRG_Scene_PartyMenu_handleCancel.call(this);
    };

    var _PMRG_Scene_PartyMenu_update = Scene_PartyMenu.prototype.update;
    Scene_PartyMenu.prototype.update = function() {
        if (this._activeSubPanel === 'grid' && this._relicGridSubView && this._relicGridSubView.isVisible()) {
            Scene_Base.prototype.update.call(this);
            this._relicGridSubView.update();
            return;
        }
        _PMRG_Scene_PartyMenu_update.call(this);
    };
})();