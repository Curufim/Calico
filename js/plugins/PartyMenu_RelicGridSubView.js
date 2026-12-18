/*:
 * @plugindesc v1.10 Phase 4 Party Menu Relic Grid Sub-View: fixed relic states, icon-or-color mode, locked fixed relics, smooth tint/open transitions, wheel scroll, live snake cursor, and compact tooltip.
 * @author
 *
 * @param Image Directory
 * @desc Folder path for UI and portrait sprites (with trailing slash).
 * @default img/battle/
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
 * Load AFTER RelicGridCore.js and Scene_PartyMenu.js.
 */
(function() {
    'use strict';

    var PLUGIN_NAME    = 'PartyMenu_RelicGridSubView';
    var params         = PluginManager.parameters(PLUGIN_NAME);
    var IMG_DIR        = String(params['Image Directory'] || 'img/battle/');
    var KEY_LEFT_TAB   = Number(params['Left Arrow Key'] != null ? params['Left Arrow Key'] : 81);  // Q
    var KEY_RIGHT_TAB  = Number(params['Right Arrow Key'] != null ? params['Right Arrow Key'] : 69); // E
    var KEY_ROTATE     = Number(params['Rotate Key'] != null ? params['Rotate Key'] : 82);         // R

    var EDIT_GRAYSCALE_INTENSITY  = 1.00;
    var EDIT_GREEN_TINT_INTENSITY = 0.25;
    var EDIT_GREEN_TINT_RGB       = { r: 95, g: 235, b: 135 };
    var EDIT_TINT_EASE_SPEED      = 0.10;

    var UNLOCK_INV_DIM_OPACITY    = 180;
    var EDIT_DIM_CELL_OPACITY     = 180;

    var MODE_EDIT_COLOR           = '#ffd83b';
    var MODE_UNLOCK_COLOR         = '#9cf5b2';

    var SCREEN_W           = Graphics.width || 960;
    var SCREEN_H           = Graphics.height || 540;

    var NINE_SLICE_SIZE    = 96;
    var NINE_CORNER_SIZE   = 32;

    var BTN_SRC_W          = 42;
    var BTN_SRC_H          = 22;
    var BTN_LEFT_W         = 12;
    var BTN_MID_W          = 17;
    var BTN_RIGHT_W        = 12;
    var BTN_RENDER_H       = 36;
    var BTN_MIN_INNER      = 24;
    var BTN_PAD_X          = 2;
    var BTN_GAP_X          = 2;

    var BTN_VIBRATE_FRAMES = 6;
    var BTN_VIBRATE_AMP_X  = 2.2;
    var BTN_VIBRATE_AMP_Y  = 1.4;

    // Typography — Font Sizes & Text X/Y Offsets
    var BTN_FONT_SIZE          = 9;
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
    var INV_STAR_COLOR         = '#ffd83b';
    var INV_COUNT_COLOR        = '#9fd3ff';
    var INV_CELLS_COLOR        = '#ffe985';

    // Hover tooltip delay (1 second)
    var TOOLTIP_HOVER_MS       = 1000;
    var TOOLTIP_HOVER_FRAMES   = 60;

    var ROTATE_BTN_SIZE    = 28;
    var ROTATE_BTN_GAP_X   = 4;

    var PORTRAIT_BOX_SIZE  = 44;
    var PORTRAIT_GAP_X     = 12;

    var GRID_DIM           = (window.RelicGridCore && typeof window.RelicGridCore.gridSize === 'function')
        ? Math.max(4, Math.min(20, window.RelicGridCore.gridSize())) : 20;
    var CELL_SPRITE_SIZE   = 20;
    var GRID_CELL_GAP      = 1;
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
    var DROP_BOUNCE_AMP    = 2.6;
    var DROP_SETTLE_SPEED  = 0.26;

    var WIGGLE_DURATION    = 12;
    var WIGGLE_AMPLITUDE_X = 6;
    var WIGGLE_FREQ        = 1.25;

    var PAGE_TRANS_SPEED   = 0.0833;
    var PAGE_SLIDE_X       = 28;

    var SNAKE_THICKNESS    = 2;
    var SNAKE_LENGTH       = 48;
    var SNAKE_SPEED        = 1.4;
    var SNAKE_HEAD_RGB     = { r: 255, g: 216, b: 59 };

    var _bmpCache = {};
    var _fallbackCache = {};

    // Dogica is monospace: every glyph advances exactly 1em, so text
    // width is deterministic and must not depend on canvas font metrics
    // (font-load timing / fallback metrics mismatch variable containers).
    function dogicaTextWidth(text, fontSize) {
        var s = String(text == null ? '' : text);
        var icons = s.match(/\\I\[[^\]]*\]/gi);
        var iconCount = icons ? icons.length : 0;
        s = s.replace(/\\[A-Za-z](\[[^\]]*\])?/g, '');
        s = s.replace(/[\u0300-\u036f]/g, '');
        var count = 0;
        for (var i = 0; i < s.length; i++) {
            var code = s.charCodeAt(i);
            if (code >= 0xD800 && code <= 0xDBFF) i++;
            count++;
        }
        return count * fontSize + iconCount * 32;
    }

    var ATTR_COLORS = {
        ATK: 'rgba(255, 130, 130, 0.58)',
        AGI: 'rgba(130, 185, 255, 0.58)',
        DEF: 'rgba(130, 235, 155, 0.58)',
        LCK: 'rgba(255, 185, 115, 0.58)',
        LUK: 'rgba(255, 185, 115, 0.58)'
    };
    // Draws text segment by segment; ATK/AGI/DEF/LCK substrings always
    // take their attribute color, including inside relic names.
    function drawAttrText(bmp, text, x, y, fontSize, baseColor, lineH, maxW) {
        var s = String(text == null ? '' : text).replace(/LUK/g, 'LCK');
        var parts = s.split(/(ATK|AGI|DEF|LCK)/g);
        var cx = Math.round(x);
        var limit = (maxW != null) ? Math.round(x + maxW) : Infinity;
        bmp.fontSize = fontSize;
        for (var i = 0; i < parts.length; i++) {
            var part = parts[i];
            if (!part) continue;
            var w = dogicaTextWidth(part, fontSize);
            if (cx + w > limit) {
                var fit = Math.floor((limit - cx) / fontSize);
                if (fit <= 0) break;
                part = part.substring(0, fit);
                w = dogicaTextWidth(part, fontSize);
            }
            bmp.textColor = ATTR_COLORS[part] || baseColor;
            bmp.drawText(part, cx, Math.round(y), w + 4, lineH, 'left');
            cx += w;
            if (cx >= limit) break;
        }
        bmp.textColor = baseColor;
        return cx - Math.round(x);
    }

    function nowMs() {
        if (typeof performance !== 'undefined' && performance.now) {
            return performance.now();
        }
        return Date.now();
    }

    function getModeAccentColor(mode) {
        return mode === 'unlock' ? MODE_UNLOCK_COLOR : MODE_EDIT_COLOR;
    }

    function loadGridBitmap(name) {
        if (!name) return null;
        var clean = String(name).replace(/\.png$/i, '').trim();
        if (!clean) return null;
        if (_bmpCache[clean]) return _bmpCache[clean];
        var bmp = ImageManager.loadBitmap(IMG_DIR, clean, 0, true);
        _bmpCache[clean] = bmp;
        return bmp;
    }

    function resolveActorPortraitName(actor) {
        if (!actor) return 'actor1';
        var dataActor = actor.actor ? actor.actor() : null;
        var note = dataActor && dataActor.note ? String(dataActor.note) : '';
        var match = note.match(/\$portrait\s*:\s*([^\s\r\n<>]+)/i);
        if (match && match[1]) {
            return match[1].replace(/\.png$/i, '').trim();
        }
        var id = actor.actorId ? actor.actorId() : 1;
        return 'actor' + id;
    }

    function loadPortraitBitmap(actor) {
        var primary = resolveActorPortraitName(actor);
        var candidates = [primary];
        if (primary !== 'actor1') candidates.push('actor1');

        for (var i = 0; i < candidates.length; i++) {
            var name = candidates[i];
            var key = 'pt_' + name;
            if (!_bmpCache[key]) {
                _bmpCache[key] = ImageManager.loadBitmap(IMG_DIR, name, 0, true);
            }
            var bmp = _bmpCache[key];
            if (!bmp.isReady()) return bmp;
            if (bmp.width > 0 && bmp.height > 0) return bmp;
        }
        return null;
    }

    function getFallbackCellBitmap(kind) {
        var key = 'cell_' + kind;
        if (_fallbackCache[key]) return _fallbackCache[key];
        var s = CELL_SPRITE_SIZE;
        var bmp = new Bitmap(s, s);
        var ctx = bmp._context;
        ctx.save();
        if (kind === 'unlocked') {
            ctx.fillStyle = 'rgba(72, 136, 212, 0.85)';
            ctx.strokeStyle = 'rgba(175, 220, 255, 0.9)';
        } else if (kind === 'possible') {
            ctx.fillStyle = 'rgba(68, 152, 104, 0.62)';
            ctx.strokeStyle = 'rgba(155, 245, 185, 0.85)';
        } else {
            ctx.fillStyle = 'rgba(26, 33, 46, 0.88)';
            ctx.strokeStyle = 'rgba(78, 92, 118, 0.6)';
        }
        ctx.lineWidth = 1.5;
        ctx.fillRect(0, 0, s, s);
        ctx.strokeRect(1, 1, s - 2, s - 2);
        ctx.restore();
        bmp._setDirty();
        _fallbackCache[key] = bmp;
        return bmp;
    }

    function getFallbackGridWindow() {
        if (_fallbackCache.gridWin) return _fallbackCache.gridWin;
        var bmp = new Bitmap(NINE_SLICE_SIZE, NINE_SLICE_SIZE);
        var ctx = bmp._context;
        ctx.save();
        ctx.fillStyle = 'rgba(13, 21, 32, 0.98)';
        ctx.strokeStyle = 'rgba(110, 210, 165, 0.8)';
        ctx.lineWidth = 3;
        ctx.strokeRect(1.5, 1.5, NINE_SLICE_SIZE - 3, NINE_SLICE_SIZE - 3);
        ctx.restore();
        bmp._setDirty();
        _fallbackCache.gridWin = bmp;
        return bmp;
    }

    function getFallbackFrameBitmap() {
        if (_fallbackCache.frame) return _fallbackCache.frame;
        var bmp = new Bitmap(PORTRAIT_BOX_SIZE, PORTRAIT_BOX_SIZE);
        var ctx = bmp._context;
        ctx.save();
        ctx.fillStyle = 'rgba(20, 28, 42, 0.95)';
        ctx.strokeStyle = 'rgba(190, 210, 240, 0.65)';
        ctx.lineWidth = 2;
        ctx.fillRect(0, 0, PORTRAIT_BOX_SIZE, PORTRAIT_BOX_SIZE);
        ctx.strokeRect(1, 1, PORTRAIT_BOX_SIZE - 2, PORTRAIT_BOX_SIZE - 2);
        ctx.restore();
        bmp._setDirty();
        _fallbackCache.frame = bmp;
        return bmp;
    }

    function getFallbackButtonSheet() {
        if (_fallbackCache.btnSheet) return _fallbackCache.btnSheet;
        var bmp = new Bitmap(BTN_SRC_W, BTN_SRC_H);
        var ctx = bmp._context;
        ctx.save();
        ctx.fillStyle = 'rgba(26, 35, 52, 0.95)';
        ctx.fillRect(0, 0, BTN_SRC_W, BTN_SRC_H);
        ctx.strokeStyle = 'rgba(220, 232, 252, 0.85)';
        ctx.lineWidth = 2;
        ctx.strokeRect(1, 1, BTN_SRC_W - 2, BTN_SRC_H - 2);
        ctx.restore();
        bmp._setDirty();
        _fallbackCache.btnSheet = bmp;
        return bmp;
    }

    function getFallbackRotateBitmap() {
        if (_fallbackCache.rotate) return _fallbackCache.rotate;
        var s = ROTATE_BTN_SIZE;
        var bmp = new Bitmap(s, s);
        var ctx = bmp._context;
        ctx.save();
        ctx.fillStyle = 'rgba(24, 34, 48, 0.94)';
        ctx.fillRect(0, 0, s, s);
        ctx.strokeStyle = '#ffd83b';
        ctx.lineWidth = 2;
        ctx.strokeRect(1, 1, s - 2, s - 2);
        ctx.beginPath();
        ctx.arc(s * 0.5, s * 0.5, s * 0.28, -Math.PI * 0.75, Math.PI * 0.65);
        ctx.stroke();
        ctx.restore();
        bmp._setDirty();
        _fallbackCache.rotate = bmp;
        return bmp;
    }

    function desaturateRgb(rgb, amount, darkenFactor) {
        var sat = Math.max(0, Math.min(1, amount || 0));
        var shade = darkenFactor != null ? darkenFactor : 1;
        var lum = 0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b;
        return {
            r: Math.max(0, Math.min(255, (rgb.r * (1 - sat) + lum * sat) * shade)),
            g: Math.max(0, Math.min(255, (rgb.g * (1 - sat) + lum * sat) * shade)),
            b: Math.max(0, Math.min(255, (rgb.b * (1 - sat) + lum * sat) * shade))
        };
    }

    function applyProgressiveEditTintToSprite(sprite, amt) {
        if (!sprite) return;
        var clamped = Math.max(0, Math.min(1, amt || 0));
        if (clamped <= 0.0005) {
            sprite.setColorTone([0, 0, 0, 0]);
            sprite.setBlendColor([0, 0, 0, 0]);
            return;
        }
        var grayAmt = Math.max(0, Math.min(1, EDIT_GRAYSCALE_INTENSITY)) * clamped;
        var toneGray = Math.round(255 * grayAmt);
        sprite.setColorTone([0, 0, 0, toneGray]);

        var tintAmt = Math.max(0, Math.min(1, EDIT_GREEN_TINT_INTENSITY)) * clamped;
        var tintAlpha = Math.round(255 * tintAmt);
        var tr = Math.max(0, Math.min(255, Math.round(EDIT_GREEN_TINT_RGB.r)));
        var tg = Math.max(0, Math.min(255, Math.round(EDIT_GREEN_TINT_RGB.g)));
        var tb = Math.max(0, Math.min(255, Math.round(EDIT_GREEN_TINT_RGB.b)));
        sprite.setBlendColor([tr, tg, tb, tintAlpha]);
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
                    $gameParty.gainItem(item, targetNum - currentNum, false);
                } else if (currentNum > targetNum) {
                    $gameParty.loseItem(item, currentNum - targetNum, false);
                }
            }
        }

        if (window.RelicGridCore) {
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

    function getRotatedRelicOffsets(relic, rotationStep) {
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

    // ================================================================
    // Sprite_RelicGridNineSlice – grid_window.png (96x96, 32x32 corners)
    // ================================================================
    function Sprite_RelicGridNineSlice() { this.initialize.apply(this, arguments); }
    Sprite_RelicGridNineSlice.prototype = Object.create(Sprite.prototype);
    Sprite_RelicGridNineSlice.prototype.constructor = Sprite_RelicGridNineSlice;

    Sprite_RelicGridNineSlice.prototype.initialize = function(sheetName) {
        Sprite.prototype.initialize.call(this);
        this._srcBmp = loadGridBitmap(sheetName || 'grid_window');
        this._winW = SCREEN_W - PAGE_MARGIN * 2;
        this._winH = SCREEN_H - PAGE_MARGIN * 2;
        this._targetEditTint = 0;
        this._currentEditTint = 0;
        this._parts = [];
        for (var i = 0; i < 9; i++) {
            var sp = new Sprite();
            this._parts.push(sp);
            this.addChild(sp);
        }
        this._dirty = true;
    };

    Sprite_RelicGridNineSlice.prototype.setSize = function(w, h) {
        var nw = Math.max(NINE_CORNER_SIZE * 2, Math.round(w));
        var nh = Math.max(NINE_CORNER_SIZE * 2, Math.round(h));
        if (nw !== this._winW || nh !== this._winH) {
            this._winW = nw;
            this._winH = nh;
            this._dirty = true;
        }
    };

    Sprite_RelicGridNineSlice.prototype.setEditModeTarget = function(isEditMode, instant) {
        this._targetEditTint = isEditMode ? 1 : 0;
        if (instant) {
            this._currentEditTint = this._targetEditTint;
            this._applyTintToAllParts();
        }
    };

    Sprite_RelicGridNineSlice.prototype._applyTintToAllParts = function() {
        for (var i = 0; i < this._parts.length; i++) {
            applyProgressiveEditTintToSprite(this._parts[i], this._currentEditTint);
        }
    };

    Sprite_RelicGridNineSlice.prototype._activeBitmap = function() {
        if (this._srcBmp && this._srcBmp.isReady() &&
            this._srcBmp.width >= NINE_SLICE_SIZE && this._srcBmp.height >= NINE_SLICE_SIZE) {
            return this._srcBmp;
        }
        return getFallbackGridWindow();
    };

    Sprite_RelicGridNineSlice.prototype._syncSlices = function() {
        var bmp = this._activeBitmap();
        if (!bmp || !bmp.isReady()) return;

        var c = NINE_CORNER_SIZE;
        var midSrc = NINE_SLICE_SIZE - c * 2;
        var innerW = Math.max(0, this._winW - c * 2);
        var innerH = Math.max(0, this._winH - c * 2);
        var sxScale = innerW / midSrc;
        var syScale = innerH / midSrc;

        var defs = [
            { sx: 0,     sy: 0,     x: 0,          y: 0,          scX: 1,       scY: 1 },
            { sx: c,     sy: 0,     x: c,          y: 0,          scX: sxScale, scY: 1 },
            { sx: c * 2, sy: 0,     x: c + innerW, y: 0,          scX: 1,       scY: 1 },
            { sx: 0,     sy: c,     x: 0,          y: c,          scX: 1,       scY: syScale },
            { sx: c,     sy: c,     x: c,          y: c,          scX: sxScale, scY: syScale },
            { sx: c * 2, sy: c,     x: c + innerW, y: c,          scX: 1,       scY: syScale },
            { sx: 0,     sy: c * 2, x: 0,          y: c + innerH, scX: 1,       scY: 1 },
            { sx: c,     sy: c * 2, x: c,          y: c + innerH, scX: sxScale, scY: 1 },
            { sx: c * 2, sy: c * 2, x: c + innerW, y: c + innerH, scX: 1,       scY: 1 }
        ];

        for (var i = 0; i < 9; i++) {
            var sp = this._parts[i];
            var d = defs[i];
            sp.bitmap = bmp;
            sp.setFrame(d.sx, d.sy, c, c);
            sp.x = d.x;
            sp.y = d.y;
            sp.scale.x = d.scX;
            sp.scale.y = d.scY;
            sp.visible = (d.scX > 0 && d.scY > 0);
        }
        this._applyTintToAllParts();
        this._dirty = false;
    };

    Sprite_RelicGridNineSlice.prototype.update = function() {
        Sprite.prototype.update.call(this);
        var bmp = this._activeBitmap();
        if (bmp !== this._lastBmp) {
            this._lastBmp = bmp;
            this._dirty = true;
        }
        if (this._dirty) {
            this._syncSlices();
        }

        if (Math.abs(this._targetEditTint - this._currentEditTint) > 0.001) {
            this._currentEditTint += (this._targetEditTint - this._currentEditTint) * EDIT_TINT_EASE_SPEED;
            if (Math.abs(this._targetEditTint - this._currentEditTint) <= 0.001) {
                this._currentEditTint = this._targetEditTint;
            }
            this._applyTintToAllParts();
        }
    };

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

        this._liftAmt = 0;
        this._flashFrames = 0;
        this._dropVelY = 0;
        this._dropOffsetY = 0;
        this._pendingDrop = false;
        this._lastAppliedBmp = null;

        this.applyState('locked', false, false);
    };

    Sprite_GridCellTile.prototype._resolveBitmapForKind = function(kind) {
        var primary = kind === 'unlocked' ? this._bmpUnlocked
                    : kind === 'possible' ? this._bmpPossible
                    : this._bmpLocked;
        if (primary && primary.isReady() && primary.width > 0 && primary.height > 0) {
            return primary;
        }
        return getFallbackCellBitmap(kind);
    };

    Sprite_GridCellTile.prototype.applyState = function(kind, isSelected, isDimmedInEdit) {
        this._stateKind = kind;
        this._selectedForUnlock = (kind === 'possible') ? !!isSelected : false;
        this._dimmedInEdit = !!isDimmedInEdit;
        var bmp = this._resolveBitmapForKind(kind);
        this.bitmap = bmp;
        if (bmp) {
            this.setFrame(0, 0, bmp.width, bmp.height);
        }
        this._lastAppliedBmp = bmp;
    };

    Sprite_GridCellTile.prototype.triggerUnlockConfirmEffect = function() {
        this._selectedForUnlock = false;
        this._flashFrames = FLASH_WHITE_FRAMES;
        this._pendingDrop = true;
        this._dropOffsetY = -LIFT_OFFSET_Y;
        this._dropVelY = 1.4;
        this.setBlendColor([255, 255, 255, 235]);
    };

    Sprite_GridCellTile.prototype.resetVisuals = function() {
        this._selectedForUnlock = false;
        this._liftAmt = 0;
        this._flashFrames = 0;
        this._dropOffsetY = 0;
        this._dropVelY = 0;
        this._pendingDrop = false;
        this.x = this._centerX;
        this.y = this._centerY;
        this.scale.x = 1;
        this.scale.y = 1;
        this.opacity = 255;
        this.setBlendColor([0, 0, 0, 0]);
    };

    Sprite_GridCellTile.prototype.update = function() {
        Sprite.prototype.update.call(this);

        if (this._flashFrames <= 0) {
            var desiredBmp = this._resolveBitmapForKind(this._stateKind);
            if (desiredBmp !== this._lastAppliedBmp) {
                this.bitmap = desiredBmp;
                if (desiredBmp) {
                    this.setFrame(0, 0, desiredBmp.width, desiredBmp.height);
                }
                this._lastAppliedBmp = desiredBmp;
            }
        }

        if (this._flashFrames > 0) {
            this._flashFrames--;
            var alpha = Math.round(235 * (this._flashFrames / Math.max(1, FLASH_WHITE_FRAMES)));
            this.setBlendColor([255, 255, 255, Math.max(0, alpha)]);
            if (this._flashFrames === 0) {
                this.setBlendColor([0, 0, 0, 0]);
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
        this.scale.x = scaleVal;
        this.scale.y = scaleVal;

        var targetOp = this._dimmedInEdit ? EDIT_DIM_CELL_OPACITY : 255;
        if (this.opacity !== targetOp) {
            this.opacity += Math.sign(targetOp - this.opacity) * Math.min(Math.abs(targetOp - this.opacity), 24);
        }
    };

    // ================================================================
    // Sprite_RelicBlockPiece – Icon-or-Color, Fixed Grey State & Pivot
    // ================================================================
    function Sprite_RelicBlockPiece() { this.initialize.apply(this, arguments); }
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

    Sprite_RelicBlockPiece.prototype.configure = function(relic, rotStep, screenX, screenY, isGhost, isValidPlacement, showPivotDot, isFixedLocked) {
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

        var sig = [
            relic && (relic.id || relic.instanceId || relic.itemId) ? (relic.id || relic.instanceId || relic.itemId) : 'rel',
            rotStep || 0,
            boxW,
            boxH,
            this._isGhost ? 1 : 0,
            isValidPlacement === false ? 0 : 1,
            drawDot ? 1 : 0,
            this._fixedLocked ? 1 : 0,
            hasIcon ? ('icon:' + String(iconName)) : ('color:' + String(relic && relic.color ? relic.color : '#ffd83b'))
        ].join('|');

        if (sig !== this._sig) {
            this._sig = sig;
            this._rebuildBitmap(relic, shapeData, boxW, boxH, this._isGhost, isValidPlacement, drawDot, hasIcon, iBmp);
        }

        if (this._fixedLocked) {
            this.setColorTone([-65, -65, -65, 225]);
            this.setBlendColor([135, 142, 152, 95]);
        } else {
            this.setColorTone([0, 0, 0, 0]);
            this.setBlendColor([0, 0, 0, 0]);
        }

        if (this._wiggleFrames <= 0) {
            this.x = Math.round(this._baseX);
            this.y = Math.round(this._baseY + this._dropOffsetY);
        }
        this.opacity = this._isGhost ? 225 : (this._fixedLocked ? 195 : 255);
    };

    Sprite_RelicBlockPiece.prototype._rebuildBitmap = function(relic, shapeData, boxW, boxH, isGhost, isValidPlacement, drawDot, hasIcon, iBmp) {
        var bmp = new Bitmap(boxW, boxH);
        var ctx = bmp._context;
        var pitch = CELL_SPRITE_SIZE + GRID_CELL_GAP;
        var offsets = shapeData.offsets;

        if (hasIcon) {
            for (var j = 0; j < offsets.length; j++) {
                var ix = offsets[j].dc * pitch;
                var iy = offsets[j].dr * pitch;
                bmp.blt(iBmp, 0, 0, iBmp.width, iBmp.height, ix, iy, CELL_SPRITE_SIZE, CELL_SPRITE_SIZE);
            }
        } else {
            var fillCol = relic && relic.color ? relic.color : '#ffd83b';
            if (isGhost && isValidPlacement === false) {
                fillCol = 'rgba(235, 72, 72, 0.78)';
            }
            ctx.save();
            for (var i = 0; i < offsets.length; i++) {
                var cx = offsets[i].dc * pitch;
                var cy = offsets[i].dr * pitch;
                ctx.fillStyle = fillCol;
                ctx.fillRect(cx, cy, CELL_SPRITE_SIZE, CELL_SPRITE_SIZE);
                ctx.strokeStyle = isGhost && isValidPlacement === false ? '#ff9b9b' : '#ffffff';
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
            ctx.fillStyle = '#ffffff';
            ctx.fill();
            ctx.lineWidth = 1;
            ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)';
            ctx.stroke();
            ctx.restore();
        }

        bmp._setDirty();
        this.bitmap = bmp;
    };

    Sprite_RelicBlockPiece.prototype.update = function() {
        Sprite.prototype.update.call(this);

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
        } else {
            this.x = Math.round(this._baseX);
            this.y = Math.round(this._baseY + this._dropOffsetY);
        }
    };

    // ================================================================
    // Sprite_GridModeButton – 42x22 3-slice button with Press Vibration
    // ================================================================
    function Sprite_GridModeButton() { this.initialize.apply(this, arguments); }
    Sprite_GridModeButton.prototype = Object.create(Sprite.prototype);
    Sprite_GridModeButton.prototype.constructor = Sprite_GridModeButton;

    Sprite_GridModeButton.prototype.initialize = function(label, keyName) {
        Sprite.prototype.initialize.call(this);
        this._label = String(label || '');
        this._keyName = keyName || '';
        this._sheetBmp = loadGridBitmap('button');
        this._btnW = BTN_SRC_W;
        this._btnH = BTN_RENDER_H;
        this._repeats = Math.max(1, Math.round(BTN_MIN_INNER / BTN_MID_W));
        this._focused = false;
        this._selectedMode = false;
        this._modeColor = MODE_EDIT_COLOR;
        this._anchorX = 0;
        this._anchorY = 0;
        this._vibrateFrames = 0;

        this._leftSpr = new Sprite();
        this._midContainer = new Sprite();
        this._midSprites = [];
        this._rightSpr = new Sprite();
        this.addChild(this._leftSpr);
        this.addChild(this._midContainer);
        this.addChild(this._rightSpr);

        this._labelBmp = new Bitmap(200, BTN_RENDER_H);
        this._labelSpr = new Sprite(this._labelBmp);
        this._labelSpr.x = 0;
        this._labelSpr.y = 0;
        this.addChild(this._labelSpr);

        this._dirty = true;
        this._redrawLabel();
    };

    Sprite_GridModeButton.prototype.setBasePos = function(x, y) {
        this._anchorX = Math.round(x);
        this._anchorY = Math.round(y);
        if (this._vibrateFrames <= 0) {
            this.x = this._anchorX;
            this.y = this._anchorY;
        }
    };

    Sprite_GridModeButton.prototype.triggerPressVibration = function() {
        this._vibrateFrames = BTN_VIBRATE_FRAMES;
    };

    Sprite_GridModeButton.prototype.computeRequiredRepeats = function() {
        var textW = dogicaTextWidth(this._label, BTN_FONT_SIZE);
        var scaleY = this._btnH / BTN_SRC_H;
        var midUnitW = BTN_MID_W * scaleY;
        var neededInnerW = Math.max(BTN_MIN_INNER,
            textW + Math.max(BTN_PAD_X, TEXT_OUTLINE_WIDTH) * 2);
        return Math.max(1, Math.ceil(neededInnerW / midUnitW));
    };

    Sprite_GridModeButton.prototype.widthForRepeats = function(repeats) {
        var rep = Math.max(1, repeats || 1);
        var scaleY = this._btnH / BTN_SRC_H;
        var leftDrawW = Math.round(BTN_LEFT_W * scaleY);
        var rightDrawW = Math.round(BTN_RIGHT_W * scaleY);
        var midUnitW = Math.round(BTN_MID_W * scaleY);
        return leftDrawW + rep * midUnitW + rightDrawW;
    };

    Sprite_GridModeButton.prototype.applyRepeats = function(repeats) {
        var rep = Math.max(1, repeats || 1);
        var nw = this.widthForRepeats(rep);
        if (rep !== this._repeats || nw !== this._btnW) {
            this._repeats = rep;
            this._btnW = nw;
            this._dirty = true;
            this._redrawLabel();
        }
    };

    Sprite_GridModeButton.prototype.setFocused = function(flag) {
        this._focused = !!flag;
    };

    Sprite_GridModeButton.prototype.setModeVisuals = function(selectedMode, modeColor) {
        var nextSel = !!selectedMode;
        var nextCol = modeColor || MODE_EDIT_COLOR;
        if (this._selectedMode !== nextSel || this._modeColor !== nextCol) {
            this._selectedMode = nextSel;
            this._modeColor = nextCol;
            this._redrawLabel();
        }
    };

    Sprite_GridModeButton.prototype._activeSheet = function() {
        if (this._sheetBmp && this._sheetBmp.isReady() &&
            this._sheetBmp.width >= BTN_SRC_W && this._sheetBmp.height >= BTN_SRC_H) {
            return this._sheetBmp;
        }
        return getFallbackButtonSheet();
    };

    Sprite_GridModeButton.prototype._redrawLabel = function() {
        var bmp = new Bitmap(this._btnW, this._btnH);
        this._labelBmp = bmp;
        this._labelSpr.bitmap = bmp;
        bmp.fontSize = BTN_FONT_SIZE;
        bmp.textColor = this._selectedMode ? '#ffffff' : this._modeColor;
        bmp.outlineColor = 'rgba(0, 0, 0, 0.92)';
        bmp.outlineWidth = TEXT_OUTLINE_WIDTH;
        bmp.drawText(this._label, 0, 0, this._btnW, this._btnH, 'center');
        bmp._setDirty();
    };

    Sprite_GridModeButton.prototype._clearMidSprites = function() {
        for (var i = 0; i < this._midSprites.length; i++) {
            this._midContainer.removeChild(this._midSprites[i]);
        }
        this._midSprites = [];
    };

    Sprite_GridModeButton.prototype._syncSlices = function() {
        var sheet = this._activeSheet();
        if (!sheet || !sheet.isReady()) return;

        var scaleY = this._btnH / BTN_SRC_H;
        var leftDrawW = Math.round(BTN_LEFT_W * scaleY);
        var midUnitW = Math.round(BTN_MID_W * scaleY);
        var midScaleX = midUnitW / BTN_MID_W;

        this._leftSpr.bitmap = sheet;
        this._leftSpr.setFrame(0, 0, BTN_LEFT_W, BTN_SRC_H);
        this._leftSpr.x = 0;
        this._leftSpr.y = 0;
        this._leftSpr.scale.x = scaleY;
        this._leftSpr.scale.y = scaleY;

        this._clearMidSprites();
        var cursorX = leftDrawW;
        for (var r = 0; r < this._repeats; r++) {
            var mSpr = new Sprite(sheet);
            mSpr.setFrame(BTN_LEFT_W, 0, BTN_MID_W, BTN_SRC_H);
            mSpr.x = cursorX;
            mSpr.y = 0;
            mSpr.scale.x = midScaleX;
            mSpr.scale.y = scaleY;
            this._midContainer.addChild(mSpr);
            this._midSprites.push(mSpr);
            cursorX += midUnitW;
        }

        this._rightSpr.bitmap = sheet;
        this._rightSpr.setFrame(BTN_LEFT_W + BTN_MID_W, 0, BTN_RIGHT_W, BTN_SRC_H);
        this._rightSpr.x = cursorX;
        this._rightSpr.y = 0;
        this._rightSpr.scale.x = scaleY;
        this._rightSpr.scale.y = scaleY;

        this._dirty = false;
    };

    Sprite_GridModeButton.prototype.update = function() {
        Sprite.prototype.update.call(this);
        var sheet = this._activeSheet();
        if (sheet !== this._lastSheet) {
            this._lastSheet = sheet;
            this._dirty = true;
            this._redrawLabel();
        }
        if (this._dirty) {
            this._syncSlices();
        }
        this.opacity = (this._focused || this._selectedMode) ? 255 : 225;

        if (this._vibrateFrames > 0) {
            this._vibrateFrames--;
            var decay = this._vibrateFrames / Math.max(1, BTN_VIBRATE_FRAMES);
            var step = BTN_VIBRATE_FRAMES - this._vibrateFrames;
            var dir = (step % 2 === 0) ? 1 : -1;
            var jx = 0;
            var jy = Math.sin((1 - decay) * Math.PI) * 3;
            this.x = Math.round(this._anchorX + jx);
            this.y = Math.round(this._anchorY + jy);
            if (this._vibrateFrames === 0) {
                this.x = this._anchorX;
                this.y = this._anchorY;
            }
        } else {
            this.x = this._anchorX;
            this.y = this._anchorY;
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
        this._focusTarget = 'btn_edit';
        this._gridRow = 0;
        this._gridCol = 0;
        this._selectedUnlockCell = null;

        this._relicRotation = 0;
        this._heldRelic = null;
        this._invIndex = 0;
        this._sessionSnapshot = null;
        this._sessionSnapshots = {};

        this._hoverX = null;
        this._hoverY = null;
        this._hoverKey = '';
        this._hoverRelic = null;
        this._hoverStartMs = 0;
        this._hoverFrames = 0;
        this._tooltipVisible = false;
        this._tooltipText = '';
        this._wheelDeltaAccum = 0;
        this._rotateVibrateFrames = 0;
        this._rotateBaseX = 0;
        this._rotateBaseY = 0;

        this._onHoverMove = function(event) {
            if (!event || !window.Graphics) return;
            this._hoverX = Graphics.pageToCanvasX(event.pageX);
            this._hoverY = Graphics.pageToCanvasY(event.pageY);
            this._resetHoverTooltip();
        }.bind(this);
        this._onMouseDown = function() {
            this._resetHoverTooltip();
        }.bind(this);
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
            document.addEventListener('mousemove', this._onHoverMove);
            document.addEventListener('mousedown', this._onMouseDown);
            document.addEventListener('wheel', this._onWheel, { passive: true });
        }

        this._snakeHeadDist = 0;
        this._snakeRect = { x: 0, y: 0, w: 64, h: 32, init: false };
        this._lastMouseX = -1;
        this._lastMouseY = -1;
        this._prevLeftHeld = false;
        this._prevRightHeld = false;
        this._prevRotateHeld = false;

        this._createLayers();
    }

    PartyMenu_RelicGridSubViewController.prototype._resetHoverTooltip = function() {
        this._hoverStartMs = nowMs();
        this._hoverFrames = 0;
        if (this._tooltipVisible) {
            this._tooltipVisible = false;
            if (this._tooltipSpr) this._tooltipSpr.visible = false;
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

        this._bgWindow = new Sprite_RelicGridNineSlice('grid_window');
        this._bgWindow.x = winX;
        this._bgWindow.y = winY;
        this._bgWindow.setSize(winW, winH);
        this._pageRoot.addChild(this._bgWindow);

        var innerX = winX + PAGE_PAD_X;
        var innerY = winY + PAGE_PAD_Y;
        var innerW = winW - PAGE_PAD_X * 2;
        var innerH = winH - PAGE_PAD_Y * 2;

        this._frameBmp = loadGridBitmap('empty_icon_frame');
        this._frameSpr = new Sprite();
        this._frameSpr.x = innerX;
        this._frameSpr.y = innerY;
        this._pageRoot.addChild(this._frameSpr);

        this._portraitSpr = new Sprite();
        this._portraitSpr.x = innerX;
        this._portraitSpr.y = innerY;
        this._pageRoot.addChild(this._portraitSpr);

        var ptsX = innerX + PORTRAIT_BOX_SIZE + PORTRAIT_GAP_X;
        this._pointsBmp = new Bitmap(420, 32);
        this._pointsSpr = new Sprite(this._pointsBmp);
        this._pointsSpr.x = ptsX;
        this._pointsSpr.y = innerY + Math.round((PORTRAIT_BOX_SIZE - 32) * 0.5);
        this._pageRoot.addChild(this._pointsSpr);

        var modeW = 190;
        var modeH = 30;
        this._modeBadgeBmp = new Bitmap(modeW, modeH);
        this._modeBadgeSpr = new Sprite(this._modeBadgeBmp);
        this._modeBadgeSpr.x = innerX + innerW - modeW;
        this._modeBadgeSpr.y = innerY + Math.round((PORTRAIT_BOX_SIZE - modeH) * 0.5);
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

        var rightColX = gridX + gridBoardW + COL_GAP_X;
        var rightColW = Math.max(240, innerX + innerW - rightColX);

        this._btnUnlock = new Sprite_GridModeButton('Unlock', 'btn_unlock');
        this._btnEdit   = new Sprite_GridModeButton('Equip',   'btn_edit');
        this._btnCancel = new Sprite_GridModeButton('Cancel', 'btn_cancel');
        this._btnSave   = new Sprite_GridModeButton('Save',   'btn_save');

        var modeBtns = [this._btnUnlock, this._btnEdit, this._btnCancel, this._btnSave];
        // Equal width for all four buttons, based on the widest label:
        // every button takes the maximum required repeats. At font 9 the
        // widest labels (Unlock/Cancel, 54px) fit 2 repeats (96px), so
        // the row totals 4*96 + gaps = 390px inside the right column.
        var equalRepeats = 1;
        for (var bi = 0; bi < modeBtns.length; bi++) {
            equalRepeats = Math.max(equalRepeats, modeBtns[bi].computeRequiredRepeats());
        }
        var btnWidths = [];
        var totalBtnW = 0;
        for (var bj2 = 0; bj2 < modeBtns.length; bj2++) {
            modeBtns[bj2].applyRepeats(equalRepeats);
            btnWidths.push(modeBtns[bj2]._btnW);
            totalBtnW += modeBtns[bj2]._btnW;
        }

        this._rotateBmp = loadGridBitmap('rotate');
        this._rotateFallbackBmp = getFallbackRotateBitmap();
        this._rotateSpr = new Sprite();

        var totalControlsW = totalBtnW + BTN_GAP_X * 3;
        var startX = rightColX + Math.max(0, Math.floor((rightColW - totalControlsW) * 0.5));
        var controlsY = gridY + gridBoardH - BTN_RENDER_H;

        var curX = startX;
        // Rotate sits top middle, centered above the rightmost grid cell.
        this._rotateBaseX = Math.round(gridX + (GRID_DIM - 1) * pitch + CELL_SPRITE_SIZE * 0.5 - ROTATE_BTN_SIZE * 0.5);
        this._rotateBaseY = gridY - ROTATE_BTN_SIZE - 4;
        this._rotateSpr.x = this._rotateBaseX;
        this._rotateSpr.y = this._rotateBaseY;

        for (var bj = 0; bj < modeBtns.length; bj++) {
            modeBtns[bj].setBasePos(curX, controlsY);
            curX += btnWidths[bj] + BTN_GAP_X;
        }

        this._pageRoot.addChild(this._rotateSpr);
        this._pageRoot.addChild(this._btnUnlock);
        this._pageRoot.addChild(this._btnEdit);
        this._pageRoot.addChild(this._btnCancel);
        this._pageRoot.addChild(this._btnSave);

        var invH = Math.max(96, controlsY - bodyY - 8);
        this._invRect = { x: rightColX, y: bodyY, w: rightColW, h: invH };
        this._invBmp = new Bitmap(rightColW, invH);
        this._invSpr = new Sprite(this._invBmp);
        this._invSpr.x = rightColX;
        this._invSpr.y = bodyY;
        this._pageRoot.addChild(this._invSpr);

        this._dragRelicSpr = new Sprite_RelicBlockPiece();
        this._dragRelicSpr.visible = false;
        this._pageRoot.addChild(this._dragRelicSpr);

        this._snakeSpr = new Sprite(new Bitmap(64, 32));
        this._pageRoot.addChild(this._snakeSpr);

        this._tooltipBmp = new Bitmap(220, 22);
        this._tooltipSpr = new Sprite(this._tooltipBmp);
        this._tooltipSpr.visible = false;
        this._pageRoot.addChild(this._tooltipSpr);
    };

    PartyMenu_RelicGridSubViewController.prototype._makeCellCursorBitmap = function() {
        var s = CELL_SPRITE_SIZE;
        var bmp = new Bitmap(s, s);
        bmp.fillRect(0, 0, s, 2, '#ffffff');
        bmp.fillRect(0, s - 2, s, 2, '#ffffff');
        bmp.fillRect(0, 0, 2, s, '#ffffff');
        bmp.fillRect(s - 2, 0, 2, s, '#ffffff');
        bmp._setDirty();
        return bmp;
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
            return window.RelicGridCore.getRelics(actor) || [];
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
        var unequipped = this._getUnequippedRelics(actor, state);
        var groups = [];
        var map = {};

        for (var i = 0; i < unequipped.length; i++) {
            var rel = unequipped[i];
            if (!rel) continue;
            var key = rel.itemId != null ? ('id_' + rel.itemId) : ('name_' + String(rel.name || i));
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
        return groups;
    };

    PartyMenu_RelicGridSubViewController.prototype._getInventoryMetrics = function(groupedLength) {
        var bonusBoxH = 44;
        var listTop = 34;
        var listH = Math.max(40, this._invRect.h - listTop - bonusBoxH - 12);
        var rowH = 24;
        var maxRows = Math.max(1, Math.floor((listH - 6) / rowH));
        var maxStartRow = Math.max(0, groupedLength - maxRows);
        var startRow = 0;
        if (this._invIndex >= maxRows) {
            startRow = Math.min(maxStartRow, this._invIndex - maxRows + 1);
        }
        return {
            bonusBoxH: bonusBoxH,
            listTop: listTop,
            listH: listH,
            rowH: rowH,
            maxRows: maxRows,
            maxStartRow: maxStartRow,
            startRow: startRow
        };
    };

    PartyMenu_RelicGridSubViewController.prototype._scrollInventoryBy = function(delta, playSe) {
        var grouped = this._getGroupedUnequippedRelics(this._currentActor(), this._getGridState(this._currentActor()));
        if (grouped.length <= 0) return;
        var nextIdx = Math.max(0, Math.min(grouped.length - 1, this._invIndex + delta));
        if (nextIdx !== this._invIndex) {
            this._invIndex = nextIdx;
            if (playSe) SoundManager.playCursor();
            this._refreshInfoPanel();
            this._refreshRelicsAndGhost();
        }
    };

    PartyMenu_RelicGridSubViewController.prototype._findRelicById = function(state, relicId) {
        if (!relicId) return null;
        var all = this._getAllRelics(this._currentActor(), state);
        for (var i = 0; i < all.length; i++) {
            var r = all[i];
            if (r && (r.id === relicId || r.instanceId === relicId)) return r;
        }
        return null;
    };

    PartyMenu_RelicGridSubViewController.prototype._buildFixedRelicEntries = function(state) {
        var entries = [];
        if (!state || !state.fixedDefinitions) return entries;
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
                : { icon: '', color: '#ffd83b' };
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
                color: meta.color || '#ffd83b',
                minR: minR,
                minC: minC,
                isFixed: true,
                isUnlocked: isUnlocked
            });
        }
        return entries;
    };

    PartyMenu_RelicGridSubViewController.prototype.open = function() {
        var actor = this._currentActor();
        var state = this._getGridState(actor);
        if (window.RelicGridCore && typeof window.RelicGridCore.getRelics === 'function' && actor) {
            window.RelicGridCore.getRelics(actor);
        }

        this._visible = true;
        this._rootLayer.visible = true;
        this._openProgress = 0;
        this._mode = 'edit';
        this._focusTarget = 'btn_edit';
        this._selectedUnlockCell = null;
        this._heldRelic = null;
        this._dragRelicSpr.visible = false;
        this._relicRotation = 0;
        this._invIndex = 0;
        this._wheelDeltaAccum = 0;
        this._rotateVibrateFrames = 0;
        this._sessionSnapshots = {};
        this._sessionSnapshot = captureRelicSessionSnapshot(actor, state);
        if (actor) this._sessionSnapshots[actor.actorId()] = this._sessionSnapshot;
        this._snakeRect.init = false;
        this._snakeHeadDist = 0;
        this._hoverKey = '';
        this._hoverRelic = null;
        this._resetHoverTooltip();

        this._bgWindow.setEditModeTarget(true, true);

        for (var r = 0; r < GRID_DIM; r++) {
            for (var c = 0; c < GRID_DIM; c++) {
                if (this._cellSprites[r] && this._cellSprites[r][c]) {
                    this._cellSprites[r][c].resetVisuals();
                }
            }
        }

        if (this._scene._contentRoot) this._scene._contentRoot.visible = false;
        if (this._scene._snakeSprite) this._scene._snakeSprite.visible = false;
        if (this._scene._subPanelBanner) this._scene._subPanelBanner.visible = false;

        this._applyTransition(0);
        this._syncModeButtons();
        this._refreshAll();
        this._syncSnakeCursor(true);
    };

    PartyMenu_RelicGridSubViewController.prototype.close = function() {
        this._visible = false;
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
        this._heldRelic = null;
        this._dragRelicSpr.visible = false;
        this._resetHoverTooltip();
        if (window.RelicGridCore && typeof window.RelicGridCore.refreshActorGrants === 'function' && actor) {
            window.RelicGridCore.refreshActorGrants(actor);
        }
        SoundManager.playOk();
        this.close();
        this._scene._activeSubPanel = null;
        this._scene._refreshSubPanelBanner();
        this._scene._setFocusKey('grid', true);
    };

    PartyMenu_RelicGridSubViewController.prototype._cancelAndDiscard = function() {
        var actor = this._currentActor();
        var state = this._getGridState(actor);
        this._heldRelic = null;
        this._dragRelicSpr.visible = false;
        this._resetHoverTooltip();
        // M13: restore every actor edited this session, not only the
        // actor current at Cancel; party counts restore once from the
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
            restoreRelicSessionSnapshot(actor, state, this._sessionSnapshot);
        }
        SoundManager.playCancel();
        this.close();
        this._scene._activeSubPanel = null;
        this._scene._refreshSubPanelBanner();
        this._scene._setFocusKey('grid', true);
    };

    PartyMenu_RelicGridSubViewController.prototype._applyTransition = function(progress) {
        var p = Math.max(0, Math.min(1, progress));
        var eased = 1 - Math.pow(1 - p, 3);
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
        this._mode = nextMode;
        this._selectedUnlockCell = null;
        this._focusTarget = nextMode === 'unlock' ? 'btn_unlock' : 'btn_edit';
        this._bgWindow.setEditModeTarget(this._mode === 'edit', false);
        this._syncModeButtons();
        if (changed && !silent) {
            SoundManager.playOk();
        }
        this._refreshAll();
    };

    PartyMenu_RelicGridSubViewController.prototype._syncModeButtons = function() {
        var activeColor = getModeAccentColor(this._mode);
        this._btnUnlock.setModeVisuals(this._mode === 'unlock', activeColor);
        this._btnEdit.setModeVisuals(this._mode === 'edit', activeColor);
        this._btnCancel.setModeVisuals(false, activeColor);
        this._btnSave.setModeVisuals(false, activeColor);

        this._btnUnlock.setFocused(this._focusTarget === 'btn_unlock');
        this._btnEdit.setFocused(this._focusTarget === 'btn_edit');
        this._btnCancel.setFocused(this._focusTarget === 'btn_cancel');
        this._btnSave.setFocused(this._focusTarget === 'btn_save');
    };

    PartyMenu_RelicGridSubViewController.prototype._isSlotAdjacentToUnlocked = function(state, r, c) {
        if (!state || !state.cells) return false;
        if (window.RelicGridCore && typeof window.RelicGridCore.hasAdjacentUnlocked === 'function') {
            return window.RelicGridCore.hasAdjacentUnlocked(state, r, c);
        }
        var dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
        for (var i = 0; i < dirs.length; i++) {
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
            SoundManager.playBuzzer();
            return;
        }
        if (active.itemId && window.RelicGridCore && typeof window.RelicGridCore.getRelicMeta === 'function') {
            var meta = window.RelicGridCore.getRelicMeta(active.itemId);
            if (meta && meta.rotatable === false) {
                SoundManager.playBuzzer();
                return;
            }
        }
        this._relicRotation = (this._relicRotation + 1) % 4;
        if (this._heldRelic) {
            this._heldRelic.rotation = this._relicRotation;
            this._dragRelicSpr.triggerRotateAnim(1);
        }
        SoundManager.playCursor();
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
        SoundManager.playBuzzer();
    };

    PartyMenu_RelicGridSubViewController.prototype._interactWithCell = function(r, c) {
        var actor = this._currentActor();
        var state = this._getGridState(actor);
        if (!state || !state.cells || !state.cells[r] || !state.cells[r][c]) {
            SoundManager.playBuzzer();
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
                        SoundManager.playOk();
                    } else {
                        SoundManager.playBuzzer();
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
                    SoundManager.playOk();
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
                    SoundManager.playCursor();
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
            SoundManager.playBuzzer();
            this._refreshGridTiles();
            return;
        }

        var alreadySelected = this._selectedUnlockCell &&
            this._selectedUnlockCell.r === r &&
            this._selectedUnlockCell.c === c;

        if (!alreadySelected) {
            if ((state.unlockPoints || 0) <= 0) {
                SoundManager.playBuzzer();
                return;
            }
            this._selectedUnlockCell = { r: r, c: c };
            SoundManager.playCursor();
            this._refreshGridTiles();
            this._refreshInfoPanel();
            return;
        }

        var unlockRes = window.RelicGridCore && typeof window.RelicGridCore.unlockCell === 'function'
            ? window.RelicGridCore.unlockCell(actor, r, c)
            : { ok: false };

        if (!unlockRes || !unlockRes.ok) {
            this._selectedUnlockCell = null;
            SoundManager.playBuzzer();
            this._refreshGridTiles();
            return;
        }

        this._selectedUnlockCell = null;
        this._refreshAll();
        var tile = this._cellSprites[r] && this._cellSprites[r][c];
        if (tile) {
            tile.triggerUnlockConfirmEffect();
        }
        SoundManager.playOk();
    };

    PartyMenu_RelicGridSubViewController.prototype._refreshTopBar = function() {
        var actor = this._currentActor();
        var state = this._getGridState(actor);
        var pts = state ? (state.unlockPoints || 0) : 0;
        var modeColor = getModeAccentColor(this._mode);

        this._bgWindow.setEditModeTarget(this._mode === 'edit', false);

        var fBmp = (this._frameBmp && this._frameBmp.isReady() && this._frameBmp.width > 0)
            ? this._frameBmp
            : getFallbackFrameBitmap();
        this._frameSpr.bitmap = fBmp;
        this._frameSpr.setFrame(0, 0, fBmp.width, fBmp.height);
        this._frameSpr.scale.x = PORTRAIT_BOX_SIZE / fBmp.width;
        this._frameSpr.scale.y = PORTRAIT_BOX_SIZE / fBmp.height;

        var ptBmp = loadPortraitBitmap(actor);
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

        var pBmp = this._pointsBmp;
        pBmp.clear();
        pBmp.fontSize = POINTS_FONT_SIZE;
        pBmp.textColor = modeColor;
        pBmp.outlineColor = 'rgba(0, 0, 0, 0.88)';
        pBmp.outlineWidth = TEXT_OUTLINE_WIDTH;
        pBmp.drawText((actor ? actor.name() : '') + ' Points: ' + pts, 0, 0, pBmp.width, pBmp.height, 'left');
        pBmp._setDirty();

        var mBmp = this._modeBadgeBmp;
        mBmp.clear();
        mBmp.fontSize = MODE_BADGE_FONT_SIZE;
        mBmp.textColor = modeColor;
        mBmp.outlineColor = 'rgba(0, 0, 0, 0.88)';
        mBmp.outlineWidth = TEXT_OUTLINE_WIDTH;
        mBmp.drawText(this._mode === 'unlock' ? 'UNLOCK MODE' : 'EDIT MODE', 0, 0, mBmp.width, mBmp.height, 'right');
        mBmp._setDirty();
    };

    PartyMenu_RelicGridSubViewController.prototype._refreshGridTiles = function() {
        var actor = this._currentActor();
        var state = this._getGridState(actor);
        var isEdit = (this._mode === 'edit');

        for (var r = 0; r < GRID_DIM; r++) {
            for (var c = 0; c < GRID_DIM; c++) {
                var tile = this._cellSprites[r] && this._cellSprites[r][c];
                if (!tile) continue;
                var kind = this._getCellKind(state, r, c);
                var isSel = !!(this._selectedUnlockCell && this._selectedUnlockCell.r === r && this._selectedUnlockCell.c === c);
                var cellData = (state && state.cells && state.cells[r] && state.cells[r][c]) ? state.cells[r][c] : null;
                var hasRelic = !!(cellData && (cellData.occupantId || cellData.fixedRelicId));
                var dimInEdit = isEdit && !hasRelic && (kind === 'locked' || kind === 'possible' || kind === 'fixed_locked');
                tile.applyState(kind, isSel, dimInEdit);
            }
        }

        this._cellCursorSpr.visible = false;
    };

    PartyMenu_RelicGridSubViewController.prototype._getCursorXY = function() {
        if (this._hoverX != null && this._hoverY != null) {
            return { x: this._hoverX, y: this._hoverY };
        }
        if (typeof TouchInput !== 'undefined' && TouchInput) {
            return { x: TouchInput.x || 0, y: TouchInput.y || 0 };
        }
        return { x: 0, y: 0 };
    };

    PartyMenu_RelicGridSubViewController.prototype._updateDraggedSpritePosition = function() {
        if (!this._heldRelic || !this._heldRelic.relic) {
            this._dragRelicSpr.visible = false;
            return;
        }
        var actor = this._currentActor();
        var state = this._getGridState(actor);
        var relic = this._heldRelic.relic;
        var pos = this._getCursorXY();
        var mx = pos.x;
        var my = pos.y;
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
        this._dragRelicSpr.configure(relic, this._relicRotation, localX, localY, true, validPlacement, true, false);
    };

    PartyMenu_RelicGridSubViewController.prototype._refreshRelicsAndGhost = function() {
        var actor = this._currentActor();
        var state = this._getGridState(actor);
        var pitch = CELL_SPRITE_SIZE + GRID_CELL_GAP;

        var renderEntries = [];
        var fixedList = this._buildFixedRelicEntries(state);
        for (var f = 0; f < fixedList.length; f++) {
            renderEntries.push(fixedList[f]);
        }

        var occBounds = {};
        if (state && Array.isArray(state.cells)) {
            for (var r = 0; r < state.size; r++) {
                for (var c = 0; c < state.size; c++) {
                    var cell = state.cells[r][c];
                    if (!cell || !cell.occupantId) continue;
                    var id = cell.occupantId;
                    if (!occBounds[id]) {
                        occBounds[id] = { minR: r, minC: c, id: id };
                    } else {
                        if (r < occBounds[id].minR) occBounds[id].minR = r;
                        if (c < occBounds[id].minC) occBounds[id].minC = c;
                    }
                }
            }
        }

        var activeIds = Object.keys(occBounds);
        for (var j = 0; j < activeIds.length; j++) {
            var rid = activeIds[j];
            var b = occBounds[rid];
            var relObj = this._findRelicById(state, rid) || { id: rid, name: rid };
            renderEntries.push({
                id: rid,
                itemId: relObj.itemId,
                name: relObj.name,
                shape: relObj.shape,
                rotation: relObj.rotation || 0,
                icon: relObj.icon,
                color: relObj.color,
                minR: b.minR,
                minC: b.minC,
                isFixed: false,
                isUnlocked: true
            });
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
            sp.configure(entry, entry.rotation || 0, entry.minC * pitch, entry.minR * pitch, false, true, false, fixedLocked);
        }

        this._updateDraggedSpritePosition();
    };

    PartyMenu_RelicGridSubViewController.prototype._formatRelicBonusesText = function(relic) {
        if (!relic || !relic.itemId || !window.RelicGridCore || typeof window.RelicGridCore.getRelicMeta !== 'function') {
            return { statsLine: 'Stats: None', skillsLine: 'Abilities: None' };
        }
        var meta = window.RelicGridCore.getRelicMeta(relic.itemId);
        var labels = {
            mhp: 'Max HP',
            mmp: 'Max MP',
            atk: 'ATK',
            def: 'DEF',
            mat: 'MAT',
            mdf: 'MDF',
            agi: 'AGI',
            luk: 'LUK'
        };
        var statParts = [];
        var order = ['mhp', 'mmp', 'atk', 'def', 'mat', 'mdf', 'agi', 'luk'];
        for (var i = 0; i < order.length; i++) {
            var k = order[i];
            var v = meta.params ? (meta.params[k] || 0) : 0;
            if (v !== 0) {
                statParts.push((v > 0 ? '+' : '') + v + ' ' + labels[k]);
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

        return {
            statsLine: 'Stats: ' + (statParts.length > 0 ? statParts.join(', ') : 'None'),
            skillsLine: 'Abilities: ' + (skillParts.length > 0 ? skillParts.join(', ') : 'None')
        };
    };

    PartyMenu_RelicGridSubViewController.prototype._formatCompactTooltipText = function(relic) {
        if (!relic || !relic.itemId || !window.RelicGridCore || typeof window.RelicGridCore.getRelicMeta !== 'function') {
            return 'None';
        }
        var meta = window.RelicGridCore.getRelicMeta(relic.itemId);
        var shortLabels = {
            mhp: 'HP',
            mmp: 'MP',
            atk: 'ATK',
            def: 'DEF',
            mat: 'MAT',
            mdf: 'MDF',
            agi: 'AGI',
            luk: 'LUK'
        };
        var parts = [];
        var order = ['mhp', 'mmp', 'atk', 'def', 'mat', 'mdf', 'agi', 'luk'];
        for (var i = 0; i < order.length; i++) {
            var k = order[i];
            var v = meta.params ? (meta.params[k] || 0) : 0;
            if (v !== 0) {
                parts.push((v > 0 ? '+' : '') + v + ' ' + shortLabels[k]);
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
        if (parts.length === 0) {
            return 'No Bonus';
        }
        return parts.join(' · ');
    };

    PartyMenu_RelicGridSubViewController.prototype._getHoveredRelicAt = function(px, py) {
        var actor = this._currentActor();
        var state = this._getGridState(actor);
        var pitch = CELL_SPRITE_SIZE + GRID_CELL_GAP;

        if (state && px >= this._gridRect.x && px <= this._gridRect.x + this._gridRect.w &&
            py >= this._gridRect.y && py <= this._gridRect.y + this._gridRect.h) {
            var c = Math.floor((px - this._gridRect.x) / pitch);
            var r = Math.floor((py - this._gridRect.y) / pitch);
            if (r >= 0 && r < GRID_DIM && c >= 0 && c < GRID_DIM && state.cells && state.cells[r] && state.cells[r][c]) {
                var cell = state.cells[r][c];
                if (cell.occupantId) {
                    var eqRel = this._findRelicById(state, cell.occupantId);
                    if (eqRel) {
                        return { key: 'grid_eq_' + cell.occupantId, relic: eqRel };
                    }
                }
                if (cell.fixedRelicId && state.fixedDefinitions && state.fixedDefinitions[cell.fixedRelicId]) {
                    var fDef = state.fixedDefinitions[cell.fixedRelicId];
                    var fItem = window.$dataItems && $dataItems[fDef.itemId];
                    return {
                        key: 'grid_fix_' + cell.fixedRelicId,
                        relic: {
                            id: cell.fixedRelicId,
                            itemId: fDef.itemId,
                            name: fItem ? fItem.name : ('Fixed Relic #' + fDef.itemId)
                        }
                    };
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
                    return { key: 'inv_' + grouped[idx].key, relic: grouped[idx].relic };
                }
            }
        }

        return null;
    };

    PartyMenu_RelicGridSubViewController.prototype._renderTooltip = function(text, px, py) {
        var bmp = this._tooltipBmp;
        var textW = dogicaTextWidth(text, TOOLTIP_FONT_SIZE);
        var boxW = Math.max(36, textW + 14);
        var boxH = Math.max(20, TOOLTIP_FONT_SIZE + 6);

        if (bmp.width !== boxW || bmp.height !== boxH) {
            bmp = new Bitmap(boxW, boxH);
            this._tooltipBmp = bmp;
            this._tooltipSpr.bitmap = bmp;
        }
        bmp.clear();
        bmp.fillRect(0, 0, boxW, boxH, 'rgba(10, 15, 24, 0.95)');
        bmp.fillRect(0, 0, boxW, 1, '#ffd83b');
        bmp.fillRect(0, boxH - 1, boxW, 1, '#ffd83b');
        bmp.fillRect(0, 0, 1, boxH, '#ffd83b');
        bmp.fillRect(boxW - 1, 0, 1, boxH, '#ffd83b');

        bmp.outlineColor = 'rgba(0, 0, 0, 0.9)';
        bmp.outlineWidth = SMALL_OUTLINE_WIDTH;
        drawAttrText(bmp, text, Math.round((boxW - textW) * 0.5), 2,
            TOOLTIP_FONT_SIZE, '#ffffff', boxH - 3, boxW - 14);
        bmp._setDirty();

        var tx = Math.max(PAGE_MARGIN + 4, Math.min(this._winRect.x + this._winRect.w - boxW - 6, Math.round(px + 10)));
        var ty = Math.max(PAGE_MARGIN + 4, Math.min(this._winRect.y + this._winRect.h - boxH - 6, Math.round(py - boxH - 6)));
        this._tooltipSpr.x = tx - this._pageRoot.x;
        this._tooltipSpr.y = ty - this._pageRoot.y;
        this._tooltipSpr.visible = true;
    };

    PartyMenu_RelicGridSubViewController.prototype._updateHoverTooltip = function() {
        var pos = this._getCursorXY();
        var hovered = this._getHoveredRelicAt(pos.x, pos.y);
        if (!hovered || !hovered.relic) {
            this._hoverKey = '';
            this._hoverRelic = null;
            this._resetHoverTooltip();
            return;
        }

        if (hovered.key !== this._hoverKey) {
            this._hoverKey = hovered.key;
            this._hoverRelic = hovered.relic;
            this._resetHoverTooltip();
            return;
        }

        this._hoverFrames += 1;
        var elapsedMs = nowMs() - this._hoverStartMs;
        if (!this._tooltipVisible && (elapsedMs >= TOOLTIP_HOVER_MS || this._hoverFrames >= TOOLTIP_HOVER_FRAMES)) {
            this._tooltipText = this._formatCompactTooltipText(this._hoverRelic);
            this._tooltipVisible = true;
        }

        if (this._tooltipVisible) {
            this._renderTooltip(this._tooltipText, pos.x, pos.y);
        }
    };

    PartyMenu_RelicGridSubViewController.prototype._drawShapeDots = function(bmp, entry, rightEdgeX, rowTopY, rowH, dotColor) {
        var pitch = INV_DOT_SIZE + INV_DOT_GAP;
        var shapeW = Math.max(INV_DOT_SIZE, entry.spanCols * pitch - INV_DOT_GAP);
        var shapeH = Math.max(INV_DOT_SIZE, entry.spanRows * pitch - INV_DOT_GAP);
        var maxFitH = Math.max(INV_DOT_SIZE, rowH - 6);
        var maxFitW = Math.max(INV_DOT_SIZE, 28);
        var scale = Math.min(1, maxFitW / shapeW, maxFitH / shapeH);

        var drawW = Math.max(INV_DOT_SIZE, Math.round(shapeW * scale));
        var drawH = Math.max(INV_DOT_SIZE, Math.round(shapeH * scale));
        var startX = Math.round(rightEdgeX - drawW);
        var startY = Math.round(rowTopY + (rowH - drawH) * 0.5);
        var step = pitch * scale;
        var dotPx = Math.max(2, Math.round(INV_DOT_SIZE * scale));

        for (var i = 0; i < entry.offsets.length; i++) {
            var off = entry.offsets[i];
            var dx = Math.round(startX + off.dc * step);
            var dy = Math.round(startY + off.dr * step);
            bmp.fillRect(dx, dy, dotPx, dotPx, dotColor);
        }
        return drawW;
    };

    PartyMenu_RelicGridSubViewController.prototype._drawCellCountWithStar = function(bmp, cellCount, rightEdgeX, textY, rowH, textColor) {
        bmp.fontSize = INV_ROW_FONT_SIZE;
        bmp.outlineWidth = SMALL_OUTLINE_WIDTH;
        var starGlyph = '★';
        var numStr = String(cellCount);
        var starW = dogicaTextWidth(starGlyph, INV_ROW_FONT_SIZE);
        var numW = dogicaTextWidth(numStr, INV_ROW_FONT_SIZE);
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

    PartyMenu_RelicGridSubViewController.prototype._refreshInfoPanel = function() {
        var bmp = this._invBmp;
        bmp.clear();

        var actor = this._currentActor();
        var state = this._getGridState(actor);
        var unequipped = this._getUnequippedRelics(actor, state);
        var grouped = this._getGroupedUnequippedRelics(actor, state);
        var modeColor = getModeAccentColor(this._mode);

        bmp.fillRect(0, 0, bmp.width, bmp.height, 'rgba(10, 16, 26, 0.72)');

        bmp.fontSize = INV_HEADER_FONT_SIZE;
        bmp.textColor = modeColor;
        bmp.outlineColor = 'rgba(0, 0, 0, 0.85)';
        bmp.outlineWidth = TEXT_OUTLINE_WIDTH;
        bmp.drawText(
            'Relics Inventory (' + unequipped.length + ')',
            Math.round(12 + INV_HEADER_OFFSET_X),
            Math.round(8 + INV_HEADER_OFFSET_Y),
            Math.max(20, bmp.width - 24),
            22,
            'left'
        );

        var metrics = this._getInventoryMetrics(grouped.length);
        var bonusBoxH = metrics.bonusBoxH;
        var listTop = metrics.listTop;
        var listH = metrics.listH;
        bmp.fillRect(10, listTop, bmp.width - 20, listH, 'rgba(6, 10, 18, 0.65)');

        var inspectedRelic = null;
        if (this._heldRelic && this._heldRelic.relic) {
            inspectedRelic = this._heldRelic.relic;
        } else if (grouped.length > 0) {
            if (this._invIndex >= grouped.length) this._invIndex = Math.max(0, grouped.length - 1);
            inspectedRelic = grouped[this._invIndex].relic;
        }

        if (grouped.length === 0) {
            bmp.fontSize = INV_EMPTY_FONT_SIZE;
            bmp.outlineWidth = SMALL_OUTLINE_WIDTH;
            bmp.textColor = '#9aa8be';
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

            for (var i = 0; i < visibleCount; i++) {
                var idx = startRow + i;
                var entry = grouped[idx];
                var ry = Math.round(listTop + 4 + i * rowH);
                var rowDrawH = rowH - 2;
                var sel = (idx === this._invIndex);

                if (sel) {
                    bmp.fillRect(14, ry, bmp.width - 28, rowDrawH, 'rgba(255, 216, 59, 0.18)');
                }

                var rightEdge = bmp.width - 18 + Math.round(INV_META_OFFSET_X);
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
                bmp.textColor = sel ? INV_CELLS_COLOR : '#e6d899';
                bmp.drawText(cellsStr, cellsX, textY + Math.round(INV_META_OFFSET_Y),
                    dogicaTextWidth(cellsStr, INV_ROW_FONT_SIZE) + 2, rowDrawH, 'left');

                var shapeW = this._drawShapeDots(
                    bmp,
                    entry,
                    rightEdge,
                    ry + Math.round(INV_META_OFFSET_Y),
                    rowDrawH,
                    sel ? '#ffd83b' : '#b7c7e0'
                );

                bmp.fontSize = INV_ROW_FONT_SIZE;
                bmp.outlineWidth = SMALL_OUTLINE_WIDTH;
                var qtyStr = entry.count + 'x';
                var qtyW = dogicaTextWidth(qtyStr, INV_ROW_FONT_SIZE) + 4;
                var qtyX = Math.round(rightEdge - shapeW - 8 - qtyW);
                bmp.textColor = sel ? '#9fd3ff' : INV_COUNT_COLOR;
                bmp.drawText(
                    qtyStr,
                    qtyX,
                    textY + Math.round(INV_META_OFFSET_Y),
                    qtyW,
                    rowDrawH,
                    'right'
                );

                var nameX = Math.round(cellsX + dogicaTextWidth(cellsStr, INV_ROW_FONT_SIZE) + 8);
                var nameW = Math.max(24, qtyX - nameX - 6);
                bmp.fontSize = INV_ROW_FONT_SIZE;
                bmp.outlineWidth = SMALL_OUTLINE_WIDTH;
                drawAttrText(bmp, entry.name, nameX, textY, INV_ROW_FONT_SIZE,
                    sel ? '#ffffff' : '#c6d2e6', rowDrawH, nameW);
            }

            if (grouped.length > maxRows) {
                var trackX = bmp.width - 8;
                var trackY = listTop + 4;
                var trackH = Math.max(12, maxRows * rowH - 4);
                var thumbH = Math.max(12, Math.round(trackH * (maxRows / grouped.length)));
                var maxScrollOffset = Math.max(1, metrics.maxStartRow);
                var scrollRatio = Math.max(0, Math.min(1, startRow / maxScrollOffset));
                var thumbY = trackY + Math.round((trackH - thumbH) * scrollRatio);
                bmp.fillRect(trackX, trackY, 3, trackH, 'rgba(255, 255, 255, 0.14)');
                bmp.fillRect(trackX, thumbY, 3, thumbH, modeColor);
            }
        }

        var bonusY = bmp.height - bonusBoxH - 4;
        bmp.fillRect(10, bonusY, bmp.width - 20, bonusBoxH, 'rgba(8, 13, 22, 0.82)');
        var bonusText = this._formatRelicBonusesText(inspectedRelic);
        bmp.fontSize = INV_BONUS_FONT_SIZE;
        bmp.outlineWidth = SMALL_OUTLINE_WIDTH;
        drawAttrText(bmp, bonusText.statsLine,
            Math.round(16 + INV_BONUS_OFFSET_X),
            Math.round(bonusY + 5 + INV_BONUS_OFFSET_Y),
            INV_BONUS_FONT_SIZE, '#e6f0ff', 17, Math.max(20, bmp.width - 32));
        drawAttrText(bmp, bonusText.skillsLine,
            Math.round(16 + INV_BONUS_OFFSET_X),
            Math.round(bonusY + 23 + INV_BONUS_OFFSET_Y),
            INV_BONUS_FONT_SIZE, '#9cf5b2', 17, Math.max(20, bmp.width - 32));

        bmp._setDirty();
    };

    PartyMenu_RelicGridSubViewController.prototype._updateInventoryDimming = function() {
        if (!this._invSpr) return;
        var targetOp = (this._mode === 'unlock') ? UNLOCK_INV_DIM_OPACITY : 255;
        if (this._invSpr.opacity !== targetOp) {
            this._invSpr.opacity += Math.sign(targetOp - this._invSpr.opacity) * Math.min(Math.abs(targetOp - this._invSpr.opacity), 18);
        }
    };

    PartyMenu_RelicGridSubViewController.prototype._refreshRotateSprite = function() {
        var useCustom = this._rotateBmp && this._rotateBmp.isReady() &&
                        this._rotateBmp.width > 0 && this._rotateBmp.height > 0;
        var srcBmp = useCustom ? this._rotateBmp : this._rotateFallbackBmp;
        this._rotateSpr.bitmap = srcBmp;
        this._rotateSpr.setFrame(0, 0, srcBmp.width, srcBmp.height);
        this._rotateSpr.scale.x = ROTATE_BTN_SIZE / Math.max(1, srcBmp.width);
        this._rotateSpr.scale.y = ROTATE_BTN_SIZE / Math.max(1, srcBmp.height);
        this._rotateSpr.opacity = this._focusTarget === 'btn_rotate' ? 255 : 225;

        if (this._rotateVibrateFrames > 0) {
            this._rotateVibrateFrames--;
            var decay = this._rotateVibrateFrames / Math.max(1, BTN_VIBRATE_FRAMES);
            this._rotateSpr.x = this._rotateBaseX;
            this._rotateSpr.y = Math.round(this._rotateBaseY + Math.sin((1 - decay) * Math.PI) * 3);
        } else {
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
        this._updateInventoryDimming();
    };

    PartyMenu_RelicGridSubViewController.prototype._getFocusBounds = function() {
        if (this._focusTarget === 'btn_rotate') {
            return { x: this._rotateBaseX, y: this._rotateBaseY, w: ROTATE_BTN_SIZE, h: ROTATE_BTN_SIZE };
        }
        if (this._focusTarget === 'btn_unlock') {
            return { x: this._btnUnlock._anchorX, y: this._btnUnlock._anchorY, w: this._btnUnlock._btnW, h: this._btnUnlock._btnH };
        }
        if (this._focusTarget === 'btn_edit') {
            return { x: this._btnEdit._anchorX, y: this._btnEdit._anchorY, w: this._btnEdit._btnW, h: this._btnEdit._btnH };
        }
        if (this._focusTarget === 'btn_cancel') {
            return { x: this._btnCancel._anchorX, y: this._btnCancel._anchorY, w: this._btnCancel._btnW, h: this._btnCancel._btnH };
        }
        if (this._focusTarget === 'btn_save') {
            return { x: this._btnSave._anchorX, y: this._btnSave._anchorY, w: this._btnSave._btnW, h: this._btnSave._btnH };
        }
        if (this._focusTarget === 'inv') {
            return { x: this._invRect.x, y: this._invRect.y, w: this._invRect.w, h: this._invRect.h };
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
            return {
                x: cx - w * 0.5,
                y: cy - h * 0.5,
                w: w,
                h: h
            };
        }

        return { x: baseX, y: baseY, w: CELL_SPRITE_SIZE, h: CELL_SPRITE_SIZE };
    };

    PartyMenu_RelicGridSubViewController.prototype._snakePointAtDistance = function(dist, w, h, thick) {
        var perim = Math.max(4, 2 * (w + h));
        var d = ((dist % perim) + perim) % perim;
        var spanX = Math.max(1, w - thick);
        var spanY = Math.max(1, h - thick);

        if (d < w) return { x: Math.min(spanX, Math.floor(d)), y: 0 };
        d -= w;
        if (d < h) return { x: spanX, y: Math.min(spanY, Math.floor(d)) };
        d -= h;
        if (d < w) return { x: Math.max(0, Math.min(spanX, w - 1 - Math.floor(d))), y: spanY };
        d -= w;
        return { x: 0, y: Math.max(0, Math.min(spanY, h - 1 - Math.floor(d))) };
    };

    PartyMenu_RelicGridSubViewController.prototype._drawSingleSnake = function(ctx, startDist, w, h, thick, headRgb, tailRgb) {
        var perim = Math.max(4, 2 * (w + h));
        var len = Math.max(1, Math.min(SNAKE_LENGTH, Math.floor(perim * 0.45)));
        for (var s = 0; s < len; s++) {
            var frac = len > 1 ? (s / (len - 1)) : 0;
            var alpha = 1.0 + (0.14 - 1.0) * frac;
            var r = Math.round(headRgb.r + (tailRgb.r - headRgb.r) * frac);
            var g = Math.round(headRgb.g + (tailRgb.g - headRgb.g) * frac);
            var b = Math.round(headRgb.b + (tailRgb.b - headRgb.b) * frac);
            var pt = this._snakePointAtDistance(startDist - s, w, h, thick);
            ctx.fillStyle = 'rgba(' + r + ',' + g + ',' + b + ',' + alpha.toFixed(3) + ')';
            ctx.fillRect(pt.x, pt.y, thick, thick);
        }
    };

    PartyMenu_RelicGridSubViewController.prototype._syncSnakeCursor = function(instant) {
        var b = this._getFocusBounds();
        if (instant || !this._snakeRect.init) {
            this._snakeRect.x = b.x;
            this._snakeRect.y = b.y;
            this._snakeRect.w = b.w;
            this._snakeRect.h = b.h;
            this._snakeRect.init = true;
        } else {
            this._snakeRect.x += (b.x - this._snakeRect.x) * 0.36;
            this._snakeRect.y += (b.y - this._snakeRect.y) * 0.36;
            this._snakeRect.w += (b.w - this._snakeRect.w) * 0.36;
            this._snakeRect.h += (b.h - this._snakeRect.h) * 0.36;
        }

        var thick = Math.max(1, Math.round(SNAKE_THICKNESS));
        var bw = Math.max(8, Math.round(this._snakeRect.w));
        var bh = Math.max(8, Math.round(this._snakeRect.h));

        var bmp = this._snakeSpr.bitmap;
        if (!bmp || bmp.width !== bw || bmp.height !== bh) {
            this._snakeSpr.bitmap = new Bitmap(bw, bh);
            bmp = this._snakeSpr.bitmap;
        }
        bmp.clear();

        var perim = Math.max(4, 2 * (bw + bh));
        this._snakeHeadDist = (this._snakeHeadDist + SNAKE_SPEED) % perim;
        var tailRgb = desaturateRgb(SNAKE_HEAD_RGB, 0.55, 0.78);

        var ctx = bmp._context;
        ctx.save();
        this._drawSingleSnake(ctx, this._snakeHeadDist, bw, bh, thick, SNAKE_HEAD_RGB, tailRgb);
        this._drawSingleSnake(ctx, this._snakeHeadDist + perim * 0.5, bw, bh, thick, SNAKE_HEAD_RGB, tailRgb);
        ctx.restore();
        bmp._setDirty();

        this._snakeSpr.x = Math.round(this._snakeRect.x);
        this._snakeSpr.y = Math.round(this._snakeRect.y);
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
            this._swapActorInPlace(-1);
            return;
        }
        if (Input.isTriggered('pagedown')) {
            this._swapActorInPlace(1);
            return;
        }
        if (Input._currentState) {
            var lHeld = !!Input._currentState[KEY_LEFT_TAB];
            var rHeld = !!Input._currentState[KEY_RIGHT_TAB];
            if (lHeld && !this._prevLeftHeld) this._swapActorInPlace(-1);
            if (rHeld && !this._prevRightHeld) this._swapActorInPlace(1);
            this._prevLeftHeld = lHeld;
            this._prevRightHeld = rHeld;
        }
    };

    PartyMenu_RelicGridSubViewController.prototype._moveDirectional = function(dir) {
        if (this._focusTarget === 'grid') {
            if (dir === 'up') {
                if (this._gridRow > 0) this._gridRow--;
            } else if (dir === 'down') {
                if (this._gridRow < GRID_DIM - 1) this._gridRow++;
                else this._focusTarget = this._mode === 'unlock' ? 'btn_unlock' : 'btn_edit';
            } else if (dir === 'left') {
                if (this._gridCol > 0) this._gridCol--;
            } else if (dir === 'right') {
                if (this._gridCol < GRID_DIM - 1) this._gridCol++;
                else this._focusTarget = 'inv';
            }
            SoundManager.playCursor();
            this._syncModeButtons();
            this._refreshGridTiles();
            this._refreshRelicsAndGhost();
            this._refreshInfoPanel();
            return;
        }

        if (this._focusTarget === 'inv') {
            var grouped = this._getGroupedUnequippedRelics(this._currentActor(), this._getGridState(this._currentActor()));
            if (dir === 'left') {
                this._focusTarget = 'grid';
            } else if (dir === 'down') {
                if (grouped.length > 1 && this._invIndex < grouped.length - 1) this._invIndex++;
                else this._focusTarget = this._mode === 'unlock' ? 'btn_unlock' : 'btn_edit';
            } else if (dir === 'up') {
                if (this._invIndex > 0) this._invIndex--;
            }
            SoundManager.playCursor();
            this._syncModeButtons();
            this._refreshGridTiles();
            this._refreshRelicsAndGhost();
            this._refreshInfoPanel();
            return;
        }

        if (dir === 'up') {
            this._focusTarget = 'inv';
            SoundManager.playCursor();
            this._syncModeButtons();
            this._refreshGridTiles();
            this._refreshRelicsAndGhost();
            return;
        }

        var order = ['btn_rotate', 'btn_unlock', 'btn_edit', 'btn_cancel', 'btn_save'];
        var idx = order.indexOf(this._focusTarget);
        if (idx < 0) idx = 1;
        if (dir === 'left' && idx > 0) {
            this._focusTarget = order[idx - 1];
            SoundManager.playCursor();
            this._syncModeButtons();
            this._refreshGridTiles();
            this._refreshRelicsAndGhost();
        } else if (dir === 'right' && idx < order.length - 1) {
            this._focusTarget = order[idx + 1];
            SoundManager.playCursor();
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
        if (this._focusTarget === 'btn_unlock') {
            this._btnUnlock.triggerPressVibration();
            this._setMode('unlock', false);
            return;
        }
        if (this._focusTarget === 'btn_edit') {
            this._btnEdit.triggerPressVibration();
            this._setMode('edit', false);
            return;
        }
        if (this._focusTarget === 'btn_cancel') {
            this._btnCancel.triggerPressVibration();
            this._cancelAndDiscard();
            return;
        }
        if (this._focusTarget === 'btn_save') {
            this._btnSave.triggerPressVibration();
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
                SoundManager.playOk();
                this._syncModeButtons();
                this._refreshAll();
            } else {
                SoundManager.playCursor();
            }
        }
    };

    PartyMenu_RelicGridSubViewController.prototype._hitTestAt = function(px, py) {
        if (px >= this._rotateBaseX && px <= this._rotateBaseX + ROTATE_BTN_SIZE &&
            py >= this._rotateBaseY && py <= this._rotateBaseY + ROTATE_BTN_SIZE) {
            return { target: 'btn_rotate' };
        }
        if (px >= this._btnUnlock._anchorX && px <= this._btnUnlock._anchorX + this._btnUnlock._btnW &&
            py >= this._btnUnlock._anchorY && py <= this._btnUnlock._anchorY + this._btnUnlock._btnH) {
            return { target: 'btn_unlock' };
        }
        if (px >= this._btnEdit._anchorX && px <= this._btnEdit._anchorX + this._btnEdit._btnW &&
            py >= this._btnEdit._anchorY && py <= this._btnEdit._anchorY + this._btnEdit._btnH) {
            return { target: 'btn_edit' };
        }
        if (px >= this._btnCancel._anchorX && px <= this._btnCancel._anchorX + this._btnCancel._btnW &&
            py >= this._btnCancel._anchorY && py <= this._btnCancel._anchorY + this._btnCancel._btnH) {
            return { target: 'btn_cancel' };
        }
        if (px >= this._btnSave._anchorX && px <= this._btnSave._anchorX + this._btnSave._btnW &&
            py >= this._btnSave._anchorY && py <= this._btnSave._anchorY + this._btnSave._btnH) {
            return { target: 'btn_save' };
        }
        if (px >= this._gridRect.x && px <= this._gridRect.x + this._gridRect.w &&
            py >= this._gridRect.y && py <= this._gridRect.y + this._gridRect.h) {
            var pitch = CELL_SPRITE_SIZE + GRID_CELL_GAP;
            var c = Math.floor((px - this._gridRect.x) / pitch);
            var r = Math.floor((py - this._gridRect.y) / pitch);
            if (r >= 0 && r < GRID_DIM && c >= 0 && c < GRID_DIM) {
                return { target: 'grid', row: r, col: c };
            }
        }
        if (px >= this._invRect.x && px <= this._invRect.x + this._invRect.w &&
            py >= this._invRect.y && py <= this._invRect.y + this._invRect.h) {
            var grouped = this._getGroupedUnequippedRelics(this._currentActor(), this._getGridState(this._currentActor()));
            var metrics = this._getInventoryMetrics(grouped.length);
            var listTop = this._invRect.y + metrics.listTop + 4;
            var clickedRow = Math.floor((py - listTop) / metrics.rowH);
            return { target: 'inv', invRow: clickedRow, startRow: metrics.startRow };
        }
        return null;
    };

    PartyMenu_RelicGridSubViewController.prototype._updateInput = function() {
        if (!this._visible) return;

        if (typeof TouchInput !== 'undefined' && TouchInput && TouchInput.wheelY) {
            this._scrollInventoryBy(TouchInput.wheelY > 0 ? 1 : -1, false);
        }

        if (TouchInput.isCancelled()) {
            if (TouchInput && TouchInput._cancelled !== undefined) TouchInput._cancelled = false;
            if (this._heldRelic) {
                this._heldRelic = null;
                this._dragRelicSpr.visible = false;
                this._relicRotation = 0;
                SoundManager.playCancel();
                this._refreshAll();
                return;
            }
        }

        if (Input.isTriggered('cancel')) {
            if (this._heldRelic) {
                this._heldRelic = null;
                this._dragRelicSpr.visible = false;
                this._relicRotation = 0;
                SoundManager.playCancel();
                this._refreshAll();
                return;
            }
            this._cancelAndDiscard();
            return;
        }

        this._pollActorSwapKeys();

        if (Input._currentState) {
            var rotHeld = !!Input._currentState[KEY_ROTATE];
            if (rotHeld && !this._prevRotateHeld) {
                this._triggerRotate();
            }
            this._prevRotateHeld = rotHeld;
        }

        if (Input.isRepeated('up'))    { this._moveDirectional('up'); }
        else if (Input.isRepeated('down'))  { this._moveDirectional('down'); }
        else if (Input.isRepeated('left'))  { this._moveDirectional('left'); }
        else if (Input.isRepeated('right')) { this._moveDirectional('right'); }

        if (Input.isTriggered('ok')) {
            this._activateFocus();
        }

        if (typeof TouchInput !== 'undefined' && TouchInput) {
            var cursor = this._getCursorXY();
            var mx = cursor.x;
            var my = cursor.y;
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
                    SoundManager.playCursor();
                    this._syncModeButtons();
                    this._refreshGridTiles();
                    this._refreshRelicsAndGhost();
                    this._refreshInfoPanel();
                }
            }

            if (this._heldRelic) {
                this._updateDraggedSpritePosition();
            }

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
                        var grouped = this._getGroupedUnequippedRelics(this._currentActor(), this._getGridState(this._currentActor()));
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
        }
        this._applyTransition(this._openProgress);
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
    Scene_PartyMenu.prototype.create = function() {
        _PMRG_Scene_PartyMenu_create.call(this);
        this._relicGridSubView = new PartyMenu_RelicGridSubViewController(this);
    };

    var _PMRG_Scene_PartyMenu_terminate = Scene_PartyMenu.prototype.terminate;
    Scene_PartyMenu.prototype.terminate = function() {
        if (this._relicGridSubView) {
            if (typeof document !== 'undefined' && document.removeEventListener) {
                if (this._relicGridSubView._onHoverMove) {
                    document.removeEventListener('mousemove', this._relicGridSubView._onHoverMove);
                }
                if (this._relicGridSubView._onMouseDown) {
                    document.removeEventListener('mousedown', this._relicGridSubView._onMouseDown);
                }
                if (this._relicGridSubView._onWheel) {
                    document.removeEventListener('wheel', this._relicGridSubView._onWheel);
                }
            }
        }
        _PMRG_Scene_PartyMenu_terminate.call(this);
    };

    var _PMRG_Scene_PartyMenu_activateTargetKey = Scene_PartyMenu.prototype._activateTargetKey;
    Scene_PartyMenu.prototype._activateTargetKey = function(key) {
        if (key === 'grid') {
            this._setFocusKey('grid', true);
            SoundManager.playOk();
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