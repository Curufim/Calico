/*:
 * @plugindesc v1.0.2 DoctrineCore: single-source visual primitives (snake, tooltip, gauge, skin, text, motion, pointer, cache, diamond, state, button, icon cell, dim, sparkle, audio pairing). HARD REQUIREMENT for visual consumers; load first.
 * @author Calico
 *
 * @param Timing Fast Frames
 * @type number
 * @min 1
 * @desc S19 fast timing (100ms at 60fps).
 * @default 6
 *
 * @param Timing Standard Frames
 * @type number
 * @min 1
 * @desc S19 standard timing (200ms at 60fps).
 * @default 12
 *
 * @param Timing Emphasis Frames
 * @type number
 * @min 1
 * @desc S19 emphasis timing (400ms at 60fps).
 * @default 24
 *
 * @param Stagger Frames
 * @type number
 * @min 0
 * @desc S2 grouped-entry stagger (50ms at 60fps).
 * @default 3
 *
 * @param Snake Thickness
 * @type number
 * @min 1
 * @desc Default snake thickness in px. Per-call override wins.
 * @default 2
 *
 * @param Rect Snake Length
 * @type number
 * @min 1
 * @desc Default rectangle snake length in px.
 * @default 100
 *
 * @param Contour Snake Length
 * @type number
 * @min 1
 * @desc Default contour (battler edge) snake length in px.
 * @default 24
 *
 * @param Snake Speed
 * @type number
 * @decimals 2
 * @min 0
 * @desc Normalized snake travel speed, px per frame.
 * @default 2.2
 *
 * @param Tooltip Delay Frames
 * @type number
 * @min 0
 * @desc Hover dwell before tooltip shows.
 * @default 60
 *
 * @param Tooltip Font Size
 * @type number
 * @min 8
 * @desc Tooltip font size.
 * @default 14
 *
 * @param Hover Lift
 * @type number
 * @min 0
 * @desc S7 hover lift in px.
 * @default 2
 *
 * @param Press Depth
 * @type number
 * @min 0
 * @desc S6 press depth in px.
 * @default 3
 *
 * @param Cache Max Entries
 * @type number
 * @min 8
 * @desc S15 bounded bitmap cache size per cache instance.
 * @default 64
 *
 * @param Hover SE
 * @desc S9 hover/cursor SE filename. Empty = system cursor SE.
 * @default
 *
 * @param Press SE
 * @desc S9 press SE filename. Empty = system ok SE.
 * @default
 *
 * @param Confirm SE
 * @desc S9 confirm SE filename. Empty = system ok SE.
 * @default
 *
 * @param Cancel SE
 * @desc S9 cancel SE filename. Empty = system cancel SE.
 * @default
 *
 * @param SE Volume
 * @type number
 * @min 0
 * @max 100
 * @desc Volume for named DoctrineCore SEs.
 * @default 90
 *
 * @param SE Pitch
 * @type number
 * @min 50
 * @max 150
 * @desc Pitch for named DoctrineCore SEs.
 * @default 100
 *
 * @help
 * DoctrineCore is a hard requirement: visual consumers throw a clear
 * error at load when window.DoctrineCore is absent. No fallbacks.
 * API: window.DoctrineCore.{snake,highlight,tooltip,gauge,skin,text,motion,
 * anchor,pointer,cache,diamond,state,button,iconCell,inventory,coin,dim,
 * sparkle,audio}.
 * Frame pacing lives in FramePacing.js, not DoctrineCore.
 * Snake exemplar: DoctrineCore.snake.createRect({color:'green',
 * thickness:3,length:140,speed:3}) or {color:'red'} etc. Default
 * color is yellow. Menu contour: snake.showRect(x,y,w,h,true,target)
 * follows target's largest visible alpha body, rectangle fallback.
 * Battle contour: DoctrineCore.snake.createContour(opts).
 * Neon highlight: DoctrineCore.highlight.create({color:'yellow',
 * thickness:4}) then showRect(x,y,w,h,target) or
 * showTargets(entries,signature). Entries are {x,y,w,h,target} or
 * {x,y,w,h,points:[{x,y},...]} for an explicit polygon contour;
 * target alpha contour is followed when supplied, rectangle
 * otherwise. White core, colored border, soft glow and slight
 * neon flicker. Default color is yellow, default thickness is 4.
 */
(function() {
    'use strict';
    var params = PluginManager.parameters('DoctrineCore');
    function num(name, def) {
        var v = Number(params[name]);
        return isFinite(v) ? v : def;
    }
    var CFG = {
        fast: Math.max(1, Math.round(num('Timing Fast Frames', 6))),
        standard: Math.max(1, Math.round(num('Timing Standard Frames', 12))),
        emphasis: Math.max(1, Math.round(num('Timing Emphasis Frames', 24))),
        stagger: Math.max(0, Math.round(num('Stagger Frames', 3))),
        snakeThickness: Math.max(1, Math.round(num('Snake Thickness', 2))),
        rectSnakeLength: Math.max(1, num('Rect Snake Length', 100)),
        contourSnakeLength: Math.max(1, num('Contour Snake Length', 24)),
        snakeSpeed: Math.max(0, num('Snake Speed', 2.2)),
        tooltipDelay: Math.max(0, Math.round(num('Tooltip Delay Frames', 60))),
        tooltipFontSize: Math.max(8, Math.round(num('Tooltip Font Size', 14))),
        hoverLift: Math.max(0, num('Hover Lift', 2)),
        pressDepth: Math.max(0, num('Press Depth', 3)),
        cacheMax: Math.max(8, Math.round(num('Cache Max Entries', 64))),
        seVolume: Math.max(0, Math.min(100, num('SE Volume', 90))),
        sePitch: Math.max(50, Math.min(150, num('SE Pitch', 100))),
        se: {
            hover: String(params['Hover SE'] || ''),
            press: String(params['Press SE'] || ''),
            confirm: String(params['Confirm SE'] || ''),
            cancel: String(params['Cancel SE'] || '')
        }
    };

    function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
    // C1/C3: core Sprite.update forEach-recurse every descendant
    // (closure allocation per sprite per frame). Doctrine sprites'
    // owned parts are plain sprites with no update logic; skip
    // them, still update any consumer-added foreign child.
    function updateForeignChildren(sprite) {
        var kids = sprite.children;
        if (!kids) return;
        for (var i = 0; i < kids.length; i++) {
            if (!kids[i]._doctrineOwned && kids[i].update) {
                kids[i].update();
            }
        }
    }
    function clamp01(v) { return clamp(v, 0, 1); }
    function nowMs() {
        return (typeof performance !== 'undefined' && performance.now) ?
            performance.now() : Date.now();
    }
    function rgbObj(c) {
        if (!c) return { r: 248, g: 194, b: 99 };
        if (Array.isArray(c)) return { r: c[0], g: c[1], b: c[2] };
        return { r: c.r, g: c.g, b: c.b };
    }
    function rgbArr(c) { var o = rgbObj(c); return [o.r, o.g, o.b]; }
    function rgba(c, a) {
        var o = rgbObj(c);
        return 'rgba(' + Math.round(o.r) + ',' + Math.round(o.g) + ',' +
            Math.round(o.b) + ',' + a + ')';
    }
    function desaturateRgb(c, amount, darken) {
        var o = rgbObj(c);
        var sat = clamp01(amount || 0);
        var shade = darken != null ? darken : 1;
        var lum = 0.299 * o.r + 0.587 * o.g + 0.114 * o.b;
        return {
            r: clamp((o.r * (1 - sat) + lum * sat) * shade, 0, 255),
            g: clamp((o.g * (1 - sat) + lum * sat) * shade, 0, 255),
            b: clamp((o.b * (1 - sat) + lum * sat) * shade, 0, 255)
        };
    }
    function mixRgb(a, b, t) {
        var x = rgbObj(a), y = rgbObj(b);
        return { r: x.r + (y.r - x.r) * t, g: x.g + (y.g - x.g) * t,
                 b: x.b + (y.b - x.b) * t };
    }

    // Guiding palette (P5, OP order 2026-12-22): sixteen colors.
    // All code colors are palette colors or palette-derived
    // tints/shades/alpha. Never black; ink is the substitute.
    var PALETTE = {
        plum: '#5d275d', red: '#b13e53', orange: '#ef7d57',
        yellow: '#ffcd75', lightGreen: '#a7f070', green: '#38b764',
        teal: '#257179', navy: '#29366f', blue: '#3b5dc9',
        sky: '#41a6f6', cyan: '#73eff7', white: '#f4f4f4',
        grayBlue: '#94b0c2', slate: '#566c86', darkSlate: '#333c57',
        ink: '#262b44'
    };
    function hexToRgbArr(hex) {
        var n = parseInt(String(hex).slice(1), 16);
        return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }
    function rgbToHex(r, g, b) {
        var rr = Math.round(clamp(r, 0, 255)).toString(16);
        var gg = Math.round(clamp(g, 0, 255)).toString(16);
        var bb = Math.round(clamp(b, 0, 255)).toString(16);
        return '#' + (rr.length < 2 ? '0' : '') + rr +
            (gg.length < 2 ? '0' : '') + gg +
            (bb.length < 2 ? '0' : '') + bb;
    }
    var _whiteRgb = hexToRgbArr(PALETTE.white);
    var _inkRgb = hexToRgbArr(PALETTE.ink);
    function mixRgbArr(a, b, t) {
        return [
            Math.round(a[0] + (b[0] - a[0]) * t),
            Math.round(a[1] + (b[1] - a[1]) * t),
            Math.round(a[2] + (b[2] - a[2]) * t)
        ];
    }
    function tintHex(hex, amount) {
        var m = mixRgbArr(hexToRgbArr(hex), _whiteRgb, amount);
        return rgbToHex(m[0], m[1], m[2]);
    }
    function shadeHex(hex, amount) {
        var m = mixRgbArr(hexToRgbArr(hex), _inkRgb, amount);
        return rgbToHex(m[0], m[1], m[2]);
    }
    // Palette cycle for rainbow effects (EXP gauge): hue input
    // selects the nearest palette step instead of raw HSL.
    var PALETTE_CYCLE = [PALETTE.red, PALETTE.orange, PALETTE.yellow,
        PALETTE.lightGreen, PALETTE.green, PALETTE.teal, PALETTE.cyan,
        PALETTE.sky, PALETTE.blue, PALETTE.plum];
    var RAINBOW_RGB = [];
    for (var _ri = 0; _ri < PALETTE_CYCLE.length; _ri++) {
        RAINBOW_RGB.push(hexToRgbArr(PALETTE_CYCLE[_ri]));
    }
    // Semantic palette (P5/S14). All entries are exact PALETTE
    // colors or palette-derived tints/shades. Yellow is default.
    var _palRed = hexToRgbArr(PALETTE.red);
    var _palOrange = hexToRgbArr(PALETTE.orange);
    var _palYellow = hexToRgbArr(PALETTE.yellow);
    var _palLightGreen = hexToRgbArr(PALETTE.lightGreen);
    var _palGreen = hexToRgbArr(PALETTE.green);
    var _palSky = hexToRgbArr(PALETTE.sky);
    var _palBlue = hexToRgbArr(PALETTE.blue);
    var COLORS = {
        yellow: { head: _palYellow, tail: mixRgbArr(_palYellow, _palOrange, 0.45) },
        gold:   { head: _palYellow, tail: mixRgbArr(_palYellow, _palOrange, 0.45) },
        red:    { head: mixRgbArr(_palRed, _whiteRgb, 0.28), tail: _palRed },
        green:  { head: _palLightGreen, tail: _palGreen },
        blue:   { head: mixRgbArr(_palSky, _whiteRgb, 0.28), tail: _palBlue },
        modeEquip:   { head: _palLightGreen, tail: _palGreen },
        modeUnlock:  { head: _palYellow, tail: mixRgbArr(_palYellow, _palOrange, 0.45) }
    };
    // Empty item-cell grid line (S10/S14): muted lavender lightened from
    // the shared window-skin accents (142,78,99)/(77,71,131) over the
    // item_window purple (66,31,89) and window_main navy (17,19,67).
    // Visible against both skins, subordinate to snake/hover accents.
    var GRID_LINE_COLOR = 'rgba(162,159,213,0.40)';
    var GRID_FILL_COLOR = 'rgba(38,43,68,0.18)';
    function resolveSnakeColors(opts) {
        opts = opts || {};
        var base = COLORS[opts.color] || COLORS.yellow;
        return {
            head: opts.headRgb || opts.head || base.head,
            tail: opts.tailRgb || opts.tail || base.tail
        };
    }
    function snakeBandColor(opts, snakeIndex, frac, headDist) {
        if (opts && opts.rainbow) {
            var phase = ((headDist || 0) * 0.012 + snakeIndex * 0.5 +
                frac * 0.85) % 1;
            if (phase < 0) phase += 1;
            var pos = phase * RAINBOW_RGB.length;
            var idx = Math.floor(pos) % RAINBOW_RGB.length;
            var next = RAINBOW_RGB[(idx + 1) % RAINBOW_RGB.length];
            return mixRgb(RAINBOW_RGB[idx], next, pos - Math.floor(pos));
        }
        var pair = opts && opts.snakeColors &&
            opts.snakeColors[snakeIndex % opts.snakeColors.length];
        if (pair) return mixRgb(pair.head, pair.tail, frac);
        var colors = resolveSnakeColors(opts);
        return mixRgb(colors.head, colors.tail, frac);
    }

    // C1: scalar equivalent of rgba(snakeBandColor(...), alpha)
    // with no intermediate objects; identical rounding (rgba
    // rounds each channel, mixRgb is linear interpolation).
    function snakeBandStyle(opts, snakeIndex, frac, headDist, alpha) {
        var r, g, b;
        if (opts && opts.rainbow) {
            var phase = ((headDist || 0) * 0.012 + snakeIndex * 0.5 +
                frac * 0.85) % 1;
            if (phase < 0) phase += 1;
            var pos = phase * RAINBOW_RGB.length;
            var idx = Math.floor(pos) % RAINBOW_RGB.length;
            var next = RAINBOW_RGB[(idx + 1) % RAINBOW_RGB.length];
            var cur = RAINBOW_RGB[idx];
            var t = pos - Math.floor(pos);
            r = cur[0] + (next[0] - cur[0]) * t;
            g = cur[1] + (next[1] - cur[1]) * t;
            b = cur[2] + (next[2] - cur[2]) * t;
        } else {
            var pair = opts && opts.snakeColors &&
                opts.snakeColors[snakeIndex % opts.snakeColors.length];
            var head, tail;
            if (pair) {
                head = pair.head; tail = pair.tail;
            } else {
                var base = (opts && COLORS[opts.color]) || COLORS.yellow;
                head = (opts && (opts.headRgb || opts.head)) || base.head;
                tail = (opts && (opts.tailRgb || opts.tail)) || base.tail;
            }
            // head/tail may be {r,g,b} objects (rgbObj inputs).
            var hr = Array.isArray(head) ? head[0] : head.r;
            var hg = Array.isArray(head) ? head[1] : head.g;
            var hb = Array.isArray(head) ? head[2] : head.b;
            var tr = Array.isArray(tail) ? tail[0] : tail.r;
            var tg = Array.isArray(tail) ? tail[1] : tail.g;
            var tb = Array.isArray(tail) ? tail[2] : tail.b;
            r = hr + (tr - hr) * frac;
            g = hg + (tg - hg) * frac;
            b = hb + (tb - hb) * frac;
        }
        return 'rgba(' + Math.round(r) + ',' + Math.round(g) + ',' +
            Math.round(b) + ',' + alpha + ')';
    }

    // ---- cache (S15 bounded) ----
    // C5: bounded LRU. Hits (get/peek) refresh recency so the
    // hot set survives; eviction runs the optional onEvict
    // disposal hook. Shared/skin bitmap caches pass no hook:
    // their bitmaps are handed to live sprites, so eviction
    // drops only the cache reference (disposing would blank
    // sprites still displaying the bitmap).
    function makeCache(maxEntries, onEvict) {
        var store = {}, order = [];
        var max = Math.max(8, maxEntries || CFG.cacheMax);
        function touch(key) {
            var idx = order.indexOf(key);
            if (idx >= 0 && idx !== order.length - 1) {
                order.splice(idx, 1);
                order.push(key);
            }
        }
        function evictOverflow() {
            while (order.length > max) {
                var old = order.shift();
                var value = store[old];
                delete store[old];
                if (onEvict && value !== undefined) {
                    onEvict(old, value);
                }
            }
        }
        return {
            get: function(key, factory) {
                if (Object.prototype.hasOwnProperty.call(store, key)) {
                    touch(key);
                    return store[key];
                }
                var value = factory();
                store[key] = value;
                order.push(key);
                evictOverflow();
                return value;
            },
            has: function(key) {
                return Object.prototype.hasOwnProperty.call(store, key);
            },
            peek: function(key) {
                var value = store[key];
                if (Object.prototype.hasOwnProperty.call(store, key)) {
                    touch(key);
                }
                return value;
            },
            clear: function() {
                if (onEvict) {
                    for (var i = 0; i < order.length; i++) {
                        if (store[order[i]] !== undefined) {
                            onEvict(order[i], store[order[i]]);
                        }
                    }
                }
                store = {}; order = [];
            },
            size: function() { return order.length; },
            max: function() { return max; }
        };
    }
    // Dispose a bitmap solely owned by the caller (pool/cache
    // eviction, sprite bitmap replacement). MV Bitmap has no
    // dispose(); destroying the PIXI base texture releases the
    // GPU upload. Never call on shared/handed-out bitmaps.
    function disposeOwnedBitmap(bmp) {
        if (bmp && bmp._baseTexture &&
                typeof bmp._baseTexture.destroy === 'function') {
            bmp._baseTexture.destroy();
        }
    }
    var sharedCache = makeCache(CFG.cacheMax);
    function cachedBitmap(key, w, h, draw) {
        var fullKey = 'bmp|' + key + '|' + w + 'x' + h;
        // C1: hit path allocates no factory closure.
        var hit = sharedCache.peek(fullKey);
        if (hit) return hit;
        return sharedCache.get(fullKey, function() {
            var bmp = new Bitmap(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
            if (draw) { draw(bmp, bmp._context); bmp._setDirty(); }
            return bmp;
        });
    }

    // ---- motion (S1/S2/S19/S20) ----
    var motion = {
        FAST: CFG.fast, STANDARD: CFG.standard, EMPHASIS: CFG.emphasis,
        STAGGER: CFG.stagger,
        clamp: clamp, clamp01: clamp01,
        lerp: function(a, b, t) { return a + (b - a) * t; },
        easeOutCubic: function(t) { t = clamp01(t); return 1 - Math.pow(1 - t, 3); },
        easeInCubic: function(t) { t = clamp01(t); return t * t * t; },
        easeOutQuad: function(t) { t = clamp01(t); return 1 - (1 - t) * (1 - t); },
        easeInQuad: function(t) { t = clamp01(t); return t * t; },
        easeOutBack: function(t) {
            t = clamp01(t);
            var c = 1.70158, u = t - 1;
            return 1 + (c + 1) * u * u * u + c * u * u;
        },
        easeInOutCubic: function(t) {
            t = clamp01(t);
            return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        },
        // Progress 0..1 for an element entering with S2 stagger.
        staggerT: function(frame, index, duration) {
            var start = (index || 0) * CFG.stagger;
            var dur = duration || CFG.standard;
            return clamp01((frame - start) / dur);
        },
        staggerTotal: function(count, duration) {
            return (duration || CFG.standard) +
                Math.max(0, (count || 1) - 1) * CFG.stagger;
        }
    };

    // ---- text (S11-S13) ----
    function dogicaTextWidth(text, fontSize) {
        var s = String(text == null ? '' : text);
        // C1 fast path: no escape codes and no combining marks
        // (U+0300-U+036F) means width is codepoints * fontSize;
        // skip the three regex passes. Any such char falls back
        // to the exact original computation.
        var count = 0;
        for (var i = 0; i < s.length; i++) {
            var code = s.charCodeAt(i);
            if (code === 92 || (code >= 0x300 && code <= 0x36F)) {
                var icons = s.match(/\\I\[[^\]]*\]/gi);
                var iconCount = icons ? icons.length : 0;
                var stripped = s.replace(/\\[A-Za-z](\[[^\]]*\])?/g, '');
                stripped = stripped.replace(/[̀-ͯ]/g, '');
                var n = 0;
                for (var j = 0; j < stripped.length; j++) {
                    var c2 = stripped.charCodeAt(j);
                    if (c2 >= 0xD800 && c2 <= 0xDBFF) j++;
                    n++;
                }
                return n * (fontSize || 14) + iconCount * 32;
            }
            if (code >= 0xD800 && code <= 0xDBFF) i++;
            count++;
        }
        return count * (fontSize || 14);
    }
    var text = {
        width: dogicaTextWidth,
        truncate: function(str, fontSize, maxW) {
            var s = String(str == null ? '' : str);
            if (dogicaTextWidth(s, fontSize) <= maxW) return s;
            // C1: plain text (no escapes/combining) truncates by
            // codepoint count directly instead of re-measuring
            // the whole string per dropped char. Surrogate pairs
            // count once; slicing by UTF-16 units below matches
            // the original loop's end state for BMP text, and
            // for astral text keeps pairs whole (original could
            // split a pair; width result is identical).
            var hasCombining = false;
            for (var q = 0; q < s.length; q++) {
                var qc = s.charCodeAt(q);
                if (qc >= 0x300 && qc <= 0x36F) {
                    hasCombining = true; break;
                }
            }
            if (!hasCombining && s.indexOf('\\') < 0) {
                var fs = fontSize || 14;
                var maxCount = Math.floor(maxW / fs) - 1;
                var count = 0, cut = maxCount < 0 ? 0 : s.length;
                for (var i = 0; i < s.length; i++) {
                    var code = s.charCodeAt(i);
                    if (count === maxCount) { cut = i; break; }
                    if (code >= 0xD800 && code <= 0xDBFF) i++;
                    count++;
                }
                // Original loop also stops at length 3.
                var out = s.slice(0, Math.max(3, cut));
                return out + '…';
            }
            while (s.length > 3 && dogicaTextWidth(s + '…', fontSize) > maxW) {
                s = s.slice(0, -1);
            }
            return s + '…';
        },
        bitmap: function(w, h, str, fontSize, color, align, outlineWidth) {
            var bmp = new Bitmap(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
            bmp.fontSize = fontSize || 14;
            bmp.textColor = color || '#f4f4f4';
            bmp.outlineColor = 'rgba(38,43,68,0.92)';
            bmp.outlineWidth = outlineWidth != null ? outlineWidth : 3;
            bmp.drawText(String(str || ''), 0, 0, bmp.width, bmp.height, align || 'left');
            bmp._setDirty();
            return bmp;
        },
        draw: function(bmp, str, x, y, w, h, fontSize, color, align) {
            bmp.fontSize = fontSize || 14;
            bmp.textColor = color || '#f4f4f4';
            bmp.outlineColor = 'rgba(38,43,68,0.92)';
            bmp.outlineWidth = 3;
            bmp.drawText(String(str || ''), x, y, w, h, align || 'left');
        }
    };

    // ---- pointer (S16) ----
    var pointerState = { x: -9999, y: -9999, inside: false, moved: false };
    var pointerInstalled = false;
    function installPointer() {
        if (pointerInstalled || typeof document === 'undefined') return;
        pointerInstalled = true;
        document.addEventListener('mousemove', function(e) {
            pointerState.x = Graphics.pageToCanvasX(e.pageX);
            pointerState.y = Graphics.pageToCanvasY(e.pageY);
            pointerState.inside = true;
            pointerState.moved = true;
        });
        document.addEventListener('mouseleave', function() {
            pointerState.inside = false;
        });
    }
    installPointer();
    var pointer = {
        x: function() { return pointerState.x; },
        y: function() { return pointerState.y; },
        pos: function(out) {
            if (out) { out.x = pointerState.x; out.y = pointerState.y; return out; }
            return { x: pointerState.x, y: pointerState.y };
        },
        inside: function() { return pointerState.inside; },
        // True once after each real mousemove; consumers poll per frame.
        consumeMoved: function() {
            var m = pointerState.moved;
            pointerState.moved = false;
            return m;
        },
        inRect: function(x, y, w, h) {
            return pointerState.x >= x && pointerState.x < x + w &&
                   pointerState.y >= y && pointerState.y < y + h;
        }
    };

    // ---- audio pairing (S9) ----
    function playNamed(name, fallbackMethod) {
        if (name) {
            AudioManager.playSe({ name: name, volume: CFG.seVolume,
                                  pitch: CFG.sePitch, pan: 0 });
        } else if (fallbackMethod && SoundManager[fallbackMethod]) {
            SoundManager[fallbackMethod]();
        }
    }
    var audio = {
        hover: function() { playNamed(CFG.se.hover, 'playCursor'); },
        cursor: function() { playNamed(CFG.se.hover, 'playCursor'); },
        press: function() { playNamed(CFG.se.press, 'playOk'); },
        confirm: function() { playNamed(CFG.se.confirm, 'playOk'); },
        ok: function() { playNamed(CFG.se.confirm, 'playOk'); },
        cancel: function() { playNamed(CFG.se.cancel, 'playCancel'); },
        buzzer: function() { SoundManager.playBuzzer(); }
    };

    // ---- state / grayscale (S10) ----
    function desaturationMatrix(amount) {
        var a = clamp01(amount || 0);
        var keep = 1 - a;
        var wr = 0.299 * a, wg = 0.587 * a, wb = 0.114 * a;
        return [keep + wr, wg, wb, 0, wr, keep + wg, wb, 0,
                wr, wg, keep + wb, 0, 0, 0, 0, 1];
    }
    // Canvas fallback: PIXI containers/windows have no setColorTone
    // (MV Sprite only), so gray tone is applied recursively to every
    // descendant MV sprite. Per-sprite owner stack composes nested
    // roots (scene child + tile) and restores the original tone.
    function recomputeTone(sprite) {
        var owners = sprite._doctrineDesatOwners || [];
        var bright = sprite._doctrineBrightTone || 0;
        if (!owners.length && !bright) {
            if (sprite._doctrineDesatTone) {
                sprite.setColorTone(sprite._doctrineDesatTone.slice());
                sprite._doctrineDesatTone = null;
            }
            sprite._doctrineDesatOwners = null;
            return;
        }
        var keep = 1;
        for (var i = 0; i < owners.length; i++) keep *= 1 - owners[i].amount;
        var orig = sprite._doctrineDesatTone || [0, 0, 0, 0];
        var gray = Math.round(orig[3] + (255 - orig[3]) * (1 - keep));
        sprite.setColorTone([orig[0] + bright, orig[1] + bright,
            orig[2] + bright, gray]);
    }
    // Hover/press brightness (S7) composed with desaturation owners:
    // direct setColorTone writes bypassed the owner stack, so canvas
    // grayscale captured the hover tone as "original" and restored
    // it stuck after subview close. Route brightness through here.
    function setBrightTone(sprite, value) {
        if (!sprite || typeof sprite.setColorTone !== 'function') return;
        if (!sprite._doctrineDesatOwners) {
            sprite._doctrineDesatOwners = [];
            sprite._doctrineDesatTone = sprite.getColorTone ?
                sprite.getColorTone() : [0, 0, 0, 0];
        }
        var bright = value || 0;
        // C3: settled brightness recomputes nothing.
        if (sprite._doctrineBrightTone === bright &&
                sprite._doctrineToneInit) return;
        sprite._doctrineBrightTone = bright;
        sprite._doctrineToneInit = true;
        recomputeTone(sprite);
    }
    function setToneOwner(root, sprite, amount) {
        if (!sprite._doctrineDesatOwners) {
            sprite._doctrineDesatOwners = [];
            sprite._doctrineDesatTone = sprite.getColorTone ?
                sprite.getColorTone() : [0, 0, 0, 0];
        }
        var owners = sprite._doctrineDesatOwners, found = null;
        for (var i = 0; i < owners.length; i++) {
            if (owners[i].root === root) found = owners[i];
        }
        if (amount > 0.001) {
            if (found) {
                if (found.amount === amount) return;
                found.amount = amount;
            } else owners.push({ root: root, amount: amount });
        } else if (found) {
            owners.splice(owners.indexOf(found), 1);
        } else if (!owners.length &&
                !(sprite._doctrineBrightTone || 0)) {
            return; // nothing composed, nothing to restore
        }
        recomputeTone(sprite);
    }
    function collectToneTargets(node, out) {
        if (!node) return;
        if (typeof node.setColorTone === 'function') out.push(node);
        var kids = node.children;
        if (kids) {
            for (var i = 0; i < kids.length; i++) collectToneTargets(kids[i], out);
        }
    }
    function applyCanvasDesaturation(root, amount) {
        var prev = root._doctrineDesatTargets || [];
        if (amount <= 0.001) {
            if (!prev.length && !(root._doctrineDesatAmount > 0.001)) {
                root._doctrineDesatTargets = null;
                root._doctrineDesatAmount = 0;
                return;
            }
            // Rebuilt descendants may not be in prev; clear the union
            // so no stale owner survives a structural replacement.
            var clearTargets = prev.slice();
            collectToneTargets(root, clearTargets);
            for (var i = 0; i < clearTargets.length; i++) {
                if (clearTargets.indexOf(clearTargets[i]) === i) {
                    setToneOwner(root, clearTargets[i], 0);
                }
            }
            root._doctrineDesatTargets = null;
            root._doctrineDesatAmount = 0;
            return;
        }
        var targets = [];
        collectToneTargets(root, targets);
        var sameAmount = root._doctrineDesatAmount === amount;
        var sameTargets = prev.length === targets.length;
        if (sameTargets) {
            for (var s = 0; s < targets.length; s++) {
                if (prev[s] !== targets[s]) { sameTargets = false; break; }
            }
        }
        if (sameAmount && sameTargets) return;
        for (var j = 0; j < prev.length; j++) {
            if (targets.indexOf(prev[j]) < 0) setToneOwner(root, prev[j], 0);
        }
        for (var k = 0; k < targets.length; k++) {
            // Amount alone is not a sufficient cache key: rebuilt
            // descendants are new sprites with no tone owner yet.
            if (!sameAmount || prev.indexOf(targets[k]) < 0) {
                setToneOwner(root, targets[k], amount);
            }
        }
        root._doctrineDesatTargets = targets;
        root._doctrineDesatAmount = amount;
    }
    var state = {
        desaturateRgb: desaturateRgb,
        desaturationMatrix: desaturationMatrix,
        // Attach/detach a ColorMatrixFilter on sprite; returns filter.
        // amount 0 detaches (S15: no identity filter pass). Canvas
        // renderer: recursive gray tone (see above), returns null.
        setDesaturation: function(sprite, amount, existingFilter) {
            if (!sprite) return existingFilter || null;
            var a = clamp01(amount || 0);
            var filter = existingFilter || sprite._doctrineDesatFilter || null;
            if (a > 0.001 && !filter && window.PIXI && PIXI.ColorMatrixFilter &&
                    Graphics.isWebGL && Graphics.isWebGL()) {
                filter = new PIXI.ColorMatrixFilter();
            }
            // S24: settled amount with the filter already in the
            // requested attach state is a no-op; skip matrix and
            // filters-array allocation. Canvas fallback (no filter)
            // still walks descendants so rebuilt sprites get toned.
            if (filter && filter === sprite._doctrineDesatFilter &&
                    sprite._doctrineDesatAppliedAmount === a) {
                var attached = Array.isArray(sprite.filters) &&
                    sprite.filters.indexOf(filter) >= 0;
                if ((a > 0.001 && attached) || (a <= 0.001 && !attached)) {
                    return filter;
                }
            }
            if (filter) {
                applyCanvasDesaturation(sprite, 0);
                filter.matrix = desaturationMatrix(a);
                var filters = Array.isArray(sprite.filters) ? sprite.filters.slice() : [];
                var idx = filters.indexOf(filter);
                if (a > 0.001 && idx < 0) { filters.push(filter); sprite.filters = filters; }
                if (a <= 0.001 && idx >= 0) {
                    filters.splice(idx, 1);
                    sprite.filters = filters.length ? filters : null;
                }
                sprite._doctrineDesatFilter = filter;
            } else {
                applyCanvasDesaturation(sprite, a);
            }
            sprite._doctrineDesatAppliedAmount = a;
            return filter;
        },
        clearDesaturation: function(sprite) {
            if (!sprite) return;
            this.setDesaturation(sprite, 0);
        },
        // Brightness tone composed with canvas desaturation owners;
        // exact original tone restored when both reach zero.
        setTone: setBrightTone,
        // Named visual states; returns applied opacity/tone summary.
        apply: function(sprite, name) {
            if (!sprite) return;
            if (name === 'disabled') {
                sprite.opacity = 112;
                this.setDesaturation(sprite, 0.9);
            } else if (name === 'unselected') {
                sprite.opacity = 185;
                this.setDesaturation(sprite, 0.35);
            } else if (name === 'dimmed') {
                sprite.opacity = 148;
                this.setDesaturation(sprite, 0.35);
            } else if (name === 'grayscale') {
                sprite.opacity = 255;
                this.setDesaturation(sprite, 1);
            } else { // selected / normal
                sprite.opacity = 255;
                this.clearDesaturation(sprite);
            }
        }
    };

    // ---- diamond ----
    function diamondPath(ctx, cx, cy, rx, ry) {
        ctx.beginPath();
        ctx.moveTo(cx, cy - ry);
        ctx.lineTo(cx + rx, cy);
        ctx.lineTo(cx, cy + ry);
        ctx.lineTo(cx - rx, cy);
        ctx.closePath();
    }
    var diamond = {
        path: diamondPath,
        draw: function(ctx, cx, cy, rx, ry, fill, stroke, lineWidth) {
            diamondPath(ctx, cx, cy, rx, ry);
            if (fill) { ctx.fillStyle = fill; ctx.fill(); }
            if (stroke) {
                ctx.strokeStyle = stroke;
                ctx.lineWidth = lineWidth || 2;
                ctx.stroke();
            }
        },
        bitmap: function(size, color, filled, stroke) {
            return cachedBitmap('diamond|' + size + '|' + color + '|' +
                filled + '|' + (stroke || ''), size, size, function(bmp, ctx) {
                diamondPath(ctx, size / 2, size / 2, size / 2 - 0.5, size / 2 - 0.5);
                if (filled !== false) { ctx.fillStyle = color; ctx.fill(); }
                ctx.strokeStyle = stroke || '#262b44';
                ctx.lineWidth = 2;
                ctx.stroke();
            });
        },
        // Queue diamond with optional roman numeral, tight II/III.
        queueBitmap: function(size, numeral) {
            return cachedBitmap('queue|' + size + '|' + (numeral || ''),
                size, size, function(bmp, ctx) {
                    diamondPath(ctx, size / 2, size / 2, size / 2 - 0.5, size / 2 - 0.5);
                    ctx.fillStyle = PALETTE.yellow;
                    ctx.fill();
                    ctx.strokeStyle = '#262b44';
                    ctx.lineWidth = 2;
                    ctx.stroke();
                    if (numeral) {
                        bmp.fontSize = 9;
                        bmp.textColor = '#262b44';
                        bmp.outlineWidth = 0;
                        var w = numeral.length <= 1 ? 9 : numeral.length * 4 + 5;
                        bmp.drawText(numeral, (size - w) / 2, size / 2 - 6, w, 12, 'center');
                    }
                });
        }
    };

    // ---- gauge (P5 palette-derived) ----
    var GAUGE_PALETTES = {
        hp:     [tintHex(PALETTE.red, 0.35),    PALETTE.red,      shadeHex(PALETTE.red, 0.50)],
        mp:     [tintHex(PALETTE.cyan, 0.35),   PALETTE.cyan,     PALETTE.teal],
        action: [tintHex(PALETTE.yellow, 0.40), PALETTE.yellow,   shadeHex(PALETTE.orange, 0.45)],
        haste:  [tintHex(PALETTE.orange, 0.35), PALETTE.orange,   shadeHex(PALETTE.red, 0.50)],
        slow:   [tintHex(PALETTE.blue, 0.45),   PALETTE.blue,     PALETTE.navy],
        exp:    [PALETTE.white,                 PALETTE.grayBlue, PALETTE.slate],
        tp:     [tintHex(PALETTE.yellow, 0.45), PALETTE.orange,   shadeHex(PALETTE.red, 0.45)],
        boss:   [tintHex(PALETTE.red, 0.35),    PALETTE.red,      shadeHex(PALETTE.red, 0.50)]
    };
    function gaugePolygon(ctx, x, y, w, h, skew) {
        ctx.beginPath();
        ctx.moveTo(x + skew, y);
        ctx.lineTo(x + w - 1, y);
        ctx.lineTo(x + w - 1 - skew, y + h - 1);
        ctx.lineTo(x, y + h - 1);
        ctx.closePath();
    }
    function drawGaugeInto(bmp, opts) {
        opts = opts || {};
        var w = bmp.width, h = bmp.height;
        var ratio = clamp01(opts.ratio != null ? opts.ratio : 1);
        var palette = opts.palette || GAUGE_PALETTES[opts.kind] || GAUGE_PALETTES.hp;
        var skew = opts.skew != null ? opts.skew : 4;
        var ctx = bmp._context;
        bmp.clear();
        ctx.save();
        gaugePolygon(ctx, 0, 0, w, h, skew);
        ctx.fillStyle = opts.track || '#262b44';
        ctx.fill();
        ctx.clip();
        var fillW = Math.round(w * ratio);
        if (fillW > 0) {
            ctx.fillStyle = palette[1];
            ctx.fillRect(0, 0, fillW, h);
            ctx.fillStyle = palette[0];
            ctx.fillRect(0, 0, fillW, Math.max(2, Math.floor(h * 0.34)));
            ctx.fillStyle = palette[2];
            ctx.fillRect(0, h - Math.max(2, Math.floor(h * 0.28)), fillW, h);
            if (opts.shineX != null && opts.shineX >= 0) {
                ctx.fillStyle = 'rgba(244,244,244,0.55)';
                ctx.fillRect(Math.round(opts.shineX), 0, 3, h);
            }
            if (opts.rainbow) {
                var hue = opts.hue || 0;
                var step = Math.floor((((hue % 360) + 360) % 360) / 36);
                ctx.strokeStyle = PALETTE_CYCLE[step % PALETTE_CYCLE.length];
                ctx.lineWidth = 2;
                gaugePolygon(ctx, 1, 1, w - 2, h - 2, skew);
                ctx.stroke();
            }
        }
        if (opts.ticks) {
            ctx.fillStyle = 'rgba(38,43,68,0.72)';
            for (var ti = 0; ti < opts.ticks.length; ti++) {
                ctx.fillRect(Math.round(w * opts.ticks[ti]), 1, 1, h - 2);
            }
        }
        ctx.restore();
        // Borderless plates (opts.borderless): fill + track only, no
        // outline/track border strokes. Default keeps the outline.
        if (!opts.borderless) {
            ctx.save();
            gaugePolygon(ctx, 0.5, 0.5, w - 1, h - 1, skew);
            ctx.strokeStyle = opts.outline || PALETTE.darkSlate;
            ctx.lineWidth = 2;
            ctx.stroke();
            gaugePolygon(ctx, 1.5, 1.5, w - 3, h - 3, Math.max(0, skew - 1));
            ctx.strokeStyle = 'rgba(38,43,68,0.9)';
            ctx.lineWidth = 1;
            ctx.stroke();
            ctx.restore();
        }
        bmp._setDirty();
        return bmp;
    }

    // ---- mini HP gauge + mana stars (90x10 / 8x8 cells) ----
    var MINI_GAUGE_W = 90, MINI_GAUGE_H = 10, MINI_STAR = 8;
    var MINI_STAR_GAP = 2; // 1px wider than original 1px gap (OP)
    var miniBitmapReady = {};
    var miniBitmapDesat = {};
    function miniBitmap(name) {
        // C2: once a mini asset is ready or errored it never
        // changes; cache the bitmap (or false on error) instead
        // of repeating skin-cache lookup or retrying forever.
        var cached = miniBitmapReady[name];
        if (cached !== undefined) return cached || null;
        var bmp = loadSkin('img/shared/', name);
        if (!bmp) { miniBitmapReady[name] = false; return null; }
        if (bmp.isError && bmp.isError()) {
            miniBitmapReady[name] = false;
            return null;
        }
        if (bmp.isReady && bmp.isReady() && bmp.width > 0) {
            miniBitmapReady[name] = bmp;
            return bmp;
        }
        return null;
    }
    function miniDesatCanvas(name, sheet) {
        if (!sheet) return null;
        var cached = miniBitmapDesat[name];
        if (cached) return cached;
        if (typeof document === 'undefined') return null;
        var w = sheet.width, h = sheet.height;
        if (!(w > 0) || !(h > 0)) return null;
        var canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        var ctx = canvas.getContext('2d');
        if (!ctx) return null;
        ctx.drawImage(sheet._canvas || sheet._image, 0, 0);
        try {
            var img = ctx.getImageData(0, 0, w, h);
            var d = img.data;
            for (var i = 0; i < d.length; i += 4) {
                var lum = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
                d[i] = lum; d[i + 1] = lum; d[i + 2] = lum;
            }
            ctx.putImageData(img, 0, 0);
        } catch (e) {
            return null;
        }
        miniBitmapDesat[name] = canvas;
        return canvas;
    }
    function drawMiniStar(ctx, x, y, state, desaturated, alpha, sheet) {
        if (sheet === undefined) sheet = miniBitmap('mana_star_mini');
        var a = alpha != null ? alpha : 1;
        var prevAlpha = ctx.globalAlpha;
        var restoreAlpha = a !== 1;
        if (restoreAlpha) ctx.globalAlpha = a;
        if (sheet) {
            var src = desaturated ? (miniDesatCanvas('mana_star_mini', sheet) ||
                sheet._canvas || sheet._image) : (sheet._canvas || sheet._image);
            ctx.drawImage(src, state * MINI_STAR, 0,
                MINI_STAR, MINI_STAR, Math.round(x), Math.round(y), MINI_STAR, MINI_STAR);
        } else {
            diamondPath(ctx, x + 4, y + 4, 3.5, 3.5);
            ctx.fillStyle = desaturated ? PALETTE.slate :
                (state === 2 ? PALETTE.sky : (state === 1 ? PALETTE.blue : PALETTE.navy));
            ctx.fill();
        }
        if (restoreAlpha) ctx.globalAlpha = prevAlpha;
    }
    function drawMiniGauge(bmp, x, y, actor, opts) {
        opts = opts || {};
        if (!bmp || !actor) return;
        var ctx = bmp._context;
        var hp = opts.hp != null ? opts.hp : actor.hp;
        var mhp = Math.max(1, opts.mhp != null ? opts.mhp : actor.mhp);
        var mp = opts.mp != null ? opts.mp : actor.mp;
        var mmp = Math.max(0, opts.mmp != null ? opts.mmp : actor.mmp);
        var previewHp = Math.max(0, opts.previewHp || 0);
        var previewMp = Math.max(0, opts.previewMp || 0);
        var pulse = opts.pulseAlpha != null ? opts.pulseAlpha / 255 : 0.75;
        // Mana stars above HP, right-indented to gauge right edge.
        var slots = Math.max(0, Math.ceil(mmp / 2));
        var starSheet = slots > 0 ? miniBitmap('mana_star_mini') : null;
        if (slots > 0) {
            var pitch = slots <= 11 ? MINI_STAR :
                Math.max(4, Math.floor((MINI_GAUGE_W - MINI_STAR) / (slots - 1)));
            var startX = x + MINI_GAUGE_W - MINI_STAR - (slots - 1) * pitch;
            for (var i = 0; i < slots; i++) {
                var have = mp - i * 2;
                var state = have >= 2 ? 2 : (have >= 1 ? 1 : 0);
                drawMiniStar(ctx, startX + i * pitch, y, state, false, 1, starSheet);
                var projHave = Math.min(mmp, mp + previewMp) - i * 2;
                var projState = projHave >= 2 ? 2 : (projHave >= 1 ? 1 : 0);
                if (previewMp > 0 && projState > state) {
                    drawMiniStar(ctx, startX + i * pitch, y, projState, false, pulse, starSheet);
                }
            }
        }
        var gy = y + MINI_STAR + MINI_STAR_GAP;
        var empty = miniBitmap('gauge_mini_empty');
        var full = miniBitmap('hp_mini_full');
        ctx.save();
        if (empty) {
            ctx.drawImage(empty._canvas || empty._image, Math.round(x), Math.round(gy));
        } else {
            ctx.fillStyle = '#29366f'; ctx.fillRect(x, gy, MINI_GAUGE_W, MINI_GAUGE_H);
        }
        var fillW = Math.round(MINI_GAUGE_W * clamp01(hp / mhp));
        var projW = Math.round(MINI_GAUGE_W * clamp01(Math.min(mhp, hp + previewHp) / mhp));
        if (full && fillW > 0) {
            ctx.drawImage(full._canvas || full._image, 0, 0, fillW, MINI_GAUGE_H,
                Math.round(x), Math.round(gy), fillW, MINI_GAUGE_H);
        } else if (fillW > 0) {
            ctx.fillStyle = '#38b764'; ctx.fillRect(x, gy, fillW, MINI_GAUGE_H);
        }
        if (previewHp > 0 && projW > fillW) {
            ctx.globalAlpha = pulse;
            if (full) {
                ctx.drawImage(full._canvas || full._image, fillW, 0, projW - fillW,
                    MINI_GAUGE_H, Math.round(x + fillW), Math.round(gy),
                    projW - fillW, MINI_GAUGE_H);
            } else {
                ctx.fillStyle = '#a7f070';
                ctx.fillRect(x + fillW, gy, projW - fillW, MINI_GAUGE_H);
            }
            ctx.globalAlpha = 1;
        }
        ctx.restore();
        if (opts.showHpText !== false) {
            var label = Math.max(0, Math.floor(hp)) + '/' + Math.floor(mhp);
            bmp.fontSize = 11;
            bmp.textColor = '#f4f4f4';
            bmp.outlineColor = 'rgba(38,43,68,0.92)';
            bmp.outlineWidth = 2;
            bmp.drawText(label, x + 3, gy - 1, MINI_GAUGE_W - 6, 12, 'right');
        }
        bmp._setDirty();
    }
    function drawManaCost(bmp, rightX, y, cost, enabled) {
        cost = Math.max(0, Math.floor(Number(cost) || 0));
        if (!bmp || cost <= 0) return 0;
        var stars = Math.ceil(cost / 2);
        var label = String(cost);
        var labelW = dogicaTextWidth(label, 14);
        var groupW = labelW + 3 + stars * MINI_STAR;
        var x = Math.round(rightX - groupW);
        bmp.fontSize = 14;
        bmp.textColor = '#41a6f6'; // blue always, regardless of element
        bmp.outlineColor = 'rgba(38,43,68,0.92)';
        bmp.outlineWidth = 2;
        bmp.drawText(label, x, y, labelW + 2, 18, 'left');
        var ctx = bmp._context;
        var starSheet = miniBitmap('mana_star_mini');
        for (var i = 0; i < stars; i++) {
            var state = (cost - i * 2 >= 2) ? 2 : 1;
            drawMiniStar(ctx, x + labelW + 3 + i * MINI_STAR, y + 5,
                state, !enabled, enabled ? 1 : 0.72, starSheet);
        }
        bmp._setDirty();
        return groupW;
    }
    function createMiniGaugeSprite(actor) {
        var spr = new Sprite(new Bitmap(MINI_GAUGE_W, MINI_STAR + MINI_STAR_GAP + MINI_GAUGE_H));
        spr._miniActor = actor;
        spr.refreshMini = function(opts) {
            opts = opts || {};
            var a = this._miniActor;
            // C3/C4: settled mini gauge (same actor values,
            // preview, pulse, asset readiness) skips clear +
            // redraw + texture upload. Pulse/preview changes
            // still redraw every frame they move.
            var hp = opts.hp != null ? opts.hp : (a && a.hp);
            var mhp = opts.mhp != null ? opts.mhp : (a && a.mhp);
            var mp = opts.mp != null ? opts.mp : (a && a.mp);
            var mmp = opts.mmp != null ? opts.mmp : (a && a.mmp);
            var assets = (miniBitmap('gauge_mini_empty') ? 1 : 0) |
                (miniBitmap('hp_mini_full') ? 2 : 0) |
                (miniBitmap('mana_star_mini') ? 4 : 0);
            if (this._miniSigBitmap === this.bitmap &&
                    this._miniSigActor === a &&
                    this._miniSigHp === hp &&
                    this._miniSigMhp === mhp &&
                    this._miniSigMp === mp &&
                    this._miniSigMmp === mmp &&
                    this._miniSigPreviewHp === (opts.previewHp || 0) &&
                    this._miniSigPreviewMp === (opts.previewMp || 0) &&
                    this._miniSigPulse === opts.pulseAlpha &&
                    this._miniSigShowHp === opts.showHpText &&
                    this._miniSigAssets === assets) {
                return;
            }
            this._miniSigBitmap = this.bitmap;
            this._miniSigActor = a;
            this._miniSigHp = hp;
            this._miniSigMhp = mhp;
            this._miniSigMp = mp;
            this._miniSigMmp = mmp;
            this._miniSigPreviewHp = opts.previewHp || 0;
            this._miniSigPreviewMp = opts.previewMp || 0;
            this._miniSigPulse = opts.pulseAlpha;
            this._miniSigShowHp = opts.showHpText;
            this._miniSigAssets = assets;
            this.bitmap.clear();
            drawMiniGauge(this.bitmap, 0, 0, a, opts);
        };
        spr.refreshMini();
        return spr;
    }
    var gauge = {
        miniW: MINI_GAUGE_W, miniH: MINI_STAR + MINI_STAR_GAP + MINI_GAUGE_H,
        drawMini: drawMiniGauge,
        miniAssetsReady: function() {
            return !!(miniBitmap('gauge_mini_empty') &&
                miniBitmap('hp_mini_full') &&
                miniBitmap('mana_star_mini'));
        },
        drawManaCost: drawManaCost,
        createMini: createMiniGaugeSprite,
        palettes: GAUGE_PALETTES,
        polygon: gaugePolygon,
        draw: drawGaugeInto,
        bitmap: function(w, h, opts) {
            return drawGaugeInto(new Bitmap(Math.max(1, w), Math.max(1, h)), opts);
        },
        // Cached full/empty plate in BattleUI language.
        plate: function(kind, w, h, filled, palette, borderless) {
            var pal = palette || GAUGE_PALETTES[kind] || GAUGE_PALETTES.hp;
            return cachedBitmap('gaugePlate|' + kind + '|' + w + 'x' + h + '|' +
                filled + '|' + pal.join(',') + '|' + (borderless ? 1 : 0),
                w, h, function(bmp) {
                    drawGaugeInto(bmp, { kind: kind, palette: pal,
                                         ratio: filled ? 1 : 0,
                                         borderless: !!borderless });
                });
        },
        cap: function(h) {
            return cachedBitmap('gaugeCap|' + h, 9, h, function(bmp, ctx) {
                ctx.beginPath();
                ctx.moveTo(4, 0); ctx.lineTo(8, 0);
                ctx.lineTo(4, h - 1); ctx.lineTo(0, h - 1);
                ctx.closePath();
                ctx.fillStyle = PALETTE.ink; ctx.fill();
                ctx.strokeStyle = PALETTE.darkSlate; ctx.lineWidth = 2; ctx.stroke();
            });
        },
        ticks: function(w, h, ratios) {
            return cachedBitmap('gaugeTicks|' + w + 'x' + h + '|' +
                (ratios || []).join(','), w, h, function(bmp, ctx) {
                    (ratios || []).forEach(function(r) {
                        var x = Math.round(w * r);
                        ctx.fillStyle = 'rgba(38,43,68,0.72)';
                        ctx.fillRect(x, 1, 1, h - 2);
                        ctx.fillStyle = 'rgba(244,244,244,0.35)';
                        ctx.fillRect(x + 1, 1, 1, h - 2);
                    });
                });
        },
        solid: function(color) {
            return cachedBitmap('solid|' + color, 1, 1, function(bmp) {
                bmp.fillRect(0, 0, 1, 1, color);
            });
        },
        // Action fill + arrowhead as one path; returns tip x or -1.
        actionFill: function(bmp, fillW, palette, isFull, borderless) {
            var w = bmp.width, h = bmp.height, ctx = bmp._context;
            bmp.clear();
            if (fillW <= 0) { bmp._setDirty(); return -1; }
            var pal = palette || GAUGE_PALETTES.action;
            var tipX = -1;
            ctx.save();
            ctx.beginPath();
            ctx.moveTo(4, 0.5);
            if (isFull) {
                ctx.lineTo(Math.min(w - 1.5, fillW + 3.5), 0.5);
                ctx.lineTo(Math.max(0.5, fillW - 0.5), h - 0.5);
            } else {
                tipX = Math.min(w - 1.5, fillW + 6);
                var baseX = tipX - 6;
                ctx.lineTo(baseX, 0.5);
                ctx.lineTo(tipX, h / 2);
                ctx.lineTo(baseX, h - 0.5);
            }
            ctx.lineTo(0.5, h - 0.5);
            ctx.closePath();
            ctx.save();
            ctx.clip();
            ctx.fillStyle = pal[1]; ctx.fillRect(0, 0, w, h);
            ctx.fillStyle = pal[0];
            ctx.fillRect(0, 0, w, Math.max(2, Math.floor(h * 0.34)));
            ctx.fillStyle = pal[2];
            ctx.fillRect(0, h - Math.max(2, Math.floor(h * 0.28)), w, h);
            ctx.restore();
            if (!borderless) {
                ctx.strokeStyle = PALETTE.darkSlate; ctx.lineWidth = 2; ctx.stroke();
                ctx.strokeStyle = 'rgba(38,43,68,0.9)'; ctx.lineWidth = 1; ctx.stroke();
            }
            ctx.restore();
            bmp._setDirty();
            return tipX;
        }
    };

    // ---- skin (nine/three slice) ----
    var skinCache = makeCache(CFG.cacheMax);
    function loadSkin(dir, name) {
        if (!name) return null;
        var key = 'skin|' + dir + '|' + name;
        var hit = skinCache.peek(key);
        if (hit) return hit;
        return skinCache.get(key, function() {
            return ImageManager.loadBitmap(dir, name, 0, true);
        });
    }
    function fallbackSkin(kind, size) {
        size = size || 96;
        return cachedBitmap('skinFallback|' + kind + '|' + size, size, size,
            function(bmp, ctx) {
                var fills = {
                    status: ['rgba(41,54,111,0.92)', 'rgba(65,166,246,0.75)'],
                    grid: ['rgba(38,43,68,0.92)', 'rgba(56,183,100,0.75)'],
                    item: ['rgba(51,60,87,0.92)', 'rgba(148,176,194,0.65)']
                };
                var f = fills[kind] || fills.item;
                ctx.fillStyle = f[0];
                ctx.fillRect(0, 0, size, size);
                ctx.strokeStyle = f[1];
                ctx.lineWidth = 3;
                ctx.strokeRect(1.5, 1.5, size - 3, size - 3);
            });
    }
    function Sprite_DoctrineNineSlice() { this.initialize.apply(this, arguments); }
    Sprite_DoctrineNineSlice.prototype = Object.create(Sprite.prototype);
    Sprite_DoctrineNineSlice.prototype.constructor = Sprite_DoctrineNineSlice;
    Sprite_DoctrineNineSlice.prototype.initialize = function(dir, sheetName, opts) {
        Sprite.prototype.initialize.call(this);
        opts = opts || {};
        this._dir = dir || 'img/menu/';
        this._sheetName = sheetName;
        this._fallbackKind = opts.fallbackKind || 'item';
        this._corner = opts.corner || 32;
        this._srcBmp = loadSkin(this._dir, sheetName);
        // Optional split window: solid inner piece stretched over the
        // interior, border sheet nine-sliced above it. Insets are the
        // source composition offsets (grid_window 144x144 border,
        // grid_window_in 121x109 centered: x 11.5, y 17.5).
        this._innerName = opts.innerName || null;
        this._innerBmp = this._innerName ?
            loadSkin(this._dir, this._innerName) : null;
        this._innerInsetX = opts.innerInsetX != null ? opts.innerInsetX : 12;
        this._innerInsetY = opts.innerInsetY != null ? opts.innerInsetY : 18;
        this._winW = opts.width || 128;
        this._winH = opts.height || 96;
        this._innerPart = null;
        if (this._innerName) {
            this._innerPart = new Sprite();
            this._innerPart._doctrineOwned = true;
            this.addChild(this._innerPart);
        }
        this._parts = [];
        for (var i = 0; i < 9; i++) {
            var sp = new Sprite();
            sp._doctrineOwned = true;
            this._parts.push(sp);
            this.addChild(sp);
        }
        this._allParts = this._innerPart ?
            [this._innerPart].concat(this._parts) : this._parts;
        this._dirty = true;
        this._layout();
    };
    Sprite_DoctrineNineSlice.prototype.setSize = function(w, h) {
        if (this._winW !== w || this._winH !== h) {
            this._winW = w; this._winH = h; this._dirty = true;
        }
    };
    Sprite_DoctrineNineSlice.prototype._source = function() {
        var bmp = this._srcBmp;
        if (bmp && bmp.isReady && bmp.isReady() && bmp.width > 0) return bmp;
        return fallbackSkin(this._fallbackKind, this._corner * 3);
    };
    Sprite_DoctrineNineSlice.prototype.innerRect = function() {
        return {
            x: this._innerInsetX, y: this._innerInsetY,
            w: Math.max(1, this._winW - this._innerInsetX * 2),
            h: Math.max(1, this._winH - this._innerInsetY * 2)
        };
    };
    Sprite_DoctrineNineSlice.prototype._layout = function() {
        if (this._innerPart) {
            var rect = this.innerRect();
            var inner = (this._innerBmp && this._innerBmp.isReady &&
                    this._innerBmp.isReady() && this._innerBmp.width > 0) ?
                this._innerBmp :
                cachedBitmap('skinInnerFallback', 121, 109, function(bmp) {
                    bmp.fillRect(0, 0, 121, 109, '#ffcd75');
                });
            this._innerPart.bitmap = inner;
            this._innerPart.setFrame(0, 0, inner.width, inner.height);
            this._innerPart.x = rect.x;
            this._innerPart.y = rect.y;
            this._innerPart.scale.x = rect.w / inner.width;
            this._innerPart.scale.y = rect.h / inner.height;
        }
        var src = this._source();
        var c = this._corner;
        var sw = src.width, sh = src.height;
        var midW = Math.max(1, sw - c * 2), midH = Math.max(1, sh - c * 2);
        var w = this._winW, h = this._winH;
        var dw = Math.max(1, w - c * 2), dh = Math.max(1, h - c * 2);
        var sx = [0, c, sw - c], sy = [0, c, sh - c];
        var sws = [c, midW, c], shs = [c, midH, c];
        var dx = [0, c, w - c], dy = [0, c, h - c];
        var dws = [c, dw, c], dhs = [c, dh, c];
        for (var row = 0; row < 3; row++) {
            for (var col = 0; col < 3; col++) {
                var sp = this._parts[row * 3 + col];
                sp.bitmap = src;
                sp.setFrame(sx[col], sy[row], sws[col], shs[row]);
                sp.x = dx[col]; sp.y = dy[row];
                sp.scale.x = dws[col] / sws[col];
                sp.scale.y = dhs[row] / shs[row];
            }
        }
        this._dirty = false;
    };
    Sprite_DoctrineNineSlice.prototype.update = function() {
        updateForeignChildren(this);
        // C2/C3: settled + both sources ready/errored = nothing
        // can change until setSize marks dirty.
        if (!this._dirty && this._srcReady && this._innerReady) return;
        var srcErr = !this._srcBmp || (this._srcBmp.isError &&
            this._srcBmp.isError());
        var srcReady = !!(this._srcBmp && this._srcBmp.isReady &&
            this._srcBmp.isReady());
        var innerErr = !this._innerBmp || (this._innerBmp.isError &&
            this._innerBmp.isError());
        var innerReady = !this._innerBmp || !!(this._innerBmp.isReady &&
            this._innerBmp.isReady());
        if (this._dirty || (srcReady && !this._srcReady) ||
                (innerReady && !this._innerReady)) {
            if (srcReady || srcErr) this._srcReady = true;
            if (innerReady || innerErr) this._innerReady = true;
            this._layout();
        } else {
            if (srcErr) this._srcReady = true;
            if (innerErr) this._innerReady = true;
        }
    };
    // Draw nine-slice into a bitmap (static panels / end screen).
    function drawNineSlice(bmp, src, x, y, w, h, corner) {
        if (!src) return;
        var c = corner || 32;
        var sw = src.width, sh = src.height;
        var midW = Math.max(1, sw - c * 2), midH = Math.max(1, sh - c * 2);
        var dw = Math.max(1, w - c * 2), dh = Math.max(1, h - c * 2);
        var sx = [0, c, sw - c], sy = [0, c, sh - c];
        var sws = [c, midW, c], shs = [c, midH, c];
        var dx = [x, x + c, x + w - c], dy = [y, y + c, y + h - c];
        var dws = [c, dw, c], dhs = [c, dh, c];
        for (var row = 0; row < 3; row++) {
            for (var col = 0; col < 3; col++) {
                bmp.blt(src, sx[col], sy[row], sws[col], shs[row],
                        dx[col], dy[row], dws[col], dhs[row]);
            }
        }
    }
    function drawThreeSlice(bmp, src, x, y, w, h, leftW, midW, rightW, srcH) {
        if (!src) return;
        var sh = srcH || src.height;
        bmp.blt(src, 0, 0, leftW, sh, x, y, leftW, h);
        // S23: repeat middle at native midW; clip the final tile
        // if midDstW is not an exact multiple (zero stretching).
        var midDstW = Math.max(0, w - leftW - rightW);
        var drawn = 0;
        while (drawn < midDstW) {
            var chunk = Math.min(midW, midDstW - drawn);
            bmp.blt(src, leftW, 0, chunk, sh, x + leftW + drawn, y, chunk, h);
            drawn += chunk;
        }
        bmp.blt(src, leftW + midW, 0, rightW, sh, x + w - rightW, y, rightW, h);
    }
    var skin = {
        load: loadSkin,
        fallback: fallbackSkin,
        createNineSlice: function(dir, name, opts) {
            return new Sprite_DoctrineNineSlice(dir, name, opts);
        },
        NineSlice: Sprite_DoctrineNineSlice,
        drawNineSlice: drawNineSlice,
        drawThreeSlice: drawThreeSlice,
        fallbackRect: function(w, h, fill, stroke) {
            return cachedBitmap('rect|' + w + 'x' + h + '|' + fill + '|' +
                (stroke || ''), w, h, function(bmp, ctx) {
                    ctx.fillStyle = fill;
                    ctx.fillRect(0, 0, w, h);
                    if (stroke) {
                        ctx.strokeStyle = stroke;
                        ctx.lineWidth = 2;
                        ctx.strokeRect(1, 1, w - 2, h - 2);
                    }
                });
        }
    };

    // ---- snake: rectangle ----
    function snakePointAtDistance(dist, w, h, thick) {
        var perim = 2 * (w + h) - 4 * thick;
        var d = ((dist % perim) + perim) % perim;
        var x, y;
        if (d < w - thick) { x = d; y = 0; }
        else if (d < w - thick + h - thick) { x = w - thick; y = d - (w - thick); }
        else if (d < 2 * (w - thick) + h - thick) {
            x = w - thick - (d - (w - thick) - (h - thick)); y = h - thick;
        } else { x = 0; y = h - thick - (d - 2 * (w - thick) - (h - thick)); }
        return { x: x, y: y };
    }
    // C1/S24: shared per-instance style cache for non-rainbow
    // snakes; eliminates rgba(...) string allocation per pixel
    // (drawRectSnake) and per band (drawContourSnake) each frame.
    function getSnakeStyles(cache, opts, snakeIndex, len, centerOffset) {
        if (!cache || (opts && opts.rainbow)) return null;
        var pair = opts && opts.snakeColors &&
            opts.snakeColors[snakeIndex % opts.snakeColors.length];
        var head, tail;
        if (pair) {
            head = pair.head; tail = pair.tail;
        } else {
            var base = (opts && COLORS[opts.color]) || COLORS.yellow;
            head = (opts && (opts.headRgb || opts.head)) || base.head;
            tail = (opts && (opts.tailRgb || opts.tail)) || base.tail;
        }
        var hr = Array.isArray(head) ? head[0] : head.r;
        var hg = Array.isArray(head) ? head[1] : head.g;
        var hb = Array.isArray(head) ? head[2] : head.b;
        var tr = Array.isArray(tail) ? tail[0] : tail.r;
        var tg = Array.isArray(tail) ? tail[1] : tail.g;
        var tb = Array.isArray(tail) ? tail[2] : tail.b;
        var slot = cache[snakeIndex];
        if (slot && slot.len === len && slot.center === centerOffset &&
                slot.hr === hr && slot.hg === hg && slot.hb === hb &&
                slot.tr === tr && slot.tg === tg && slot.tb === tb) {
            return slot.styles;
        }
        var styles = new Array(len);
        for (var i = 0; i < len; i++) {
            var frac = centerOffset ? ((i + 0.5) / len) : (i / len);
            var r = Math.round(hr + (tr - hr) * frac);
            var g = Math.round(hg + (tg - hg) * frac);
            var b = Math.round(hb + (tb - hb) * frac);
            styles[i] = 'rgba(' + r + ',' + g + ',' + b + ',' +
                (1 - frac * 0.86) + ')';
        }
        cache[snakeIndex] = {
            len: len, center: centerOffset,
            hr: hr, hg: hg, hb: hb, tr: tr, tg: tg, tb: tb,
            styles: styles
        };
        return styles;
    }
    function drawRectSnake(ctx, w, h, headDist, opts, styleCache) {
        opts = opts || {};
        var thick = Math.max(1, Math.round(opts.thickness || CFG.snakeThickness));
        var length = opts.length || CFG.rectSnakeLength;
        var perim = 2 * (w + h) - 4 * thick;
        var len = Math.max(1, Math.min(length, Math.floor(perim * 0.45)));
        var count = opts.count || 2;
        var sideW = w - thick, sideH = h - thick;
        for (var s = 0; s < count; s++) {
            var start = headDist + perim * s / count;
            var styles = getSnakeStyles(styleCache, opts, s, len, false);
            for (var i = 0; i < len; i++) {
                // Inline snakePointAtDistance (no {x,y} alloc
                // per pixel per frame, C1); identical geometry.
                var d = (((start - i) % perim) + perim) % perim;
                var px, py;
                if (d < sideW) { px = d; py = 0; }
                else if (d < sideW + sideH) {
                    px = sideW; py = d - sideW;
                } else if (d < 2 * sideW + sideH) {
                    px = sideW - (d - sideW - sideH); py = sideH;
                } else {
                    px = 0; py = sideH - (d - 2 * sideW - sideH);
                }
                ctx.fillStyle = styles ? styles[i] :
                    snakeBandStyle(opts, s, i / len, headDist,
                        1 - (i / len) * 0.86);
                ctx.fillRect(Math.round(px), Math.round(py), thick, thick);
            }
        }
    }
    // Rect-snake bitmaps are redrawn every frame, so a bitmap may
    // be pooled for reuse but never leased to two snakes at once:
    // same-size visible snakes would otherwise clear and redraw
    // each other's phase. Hidden snakes release their lease.
    var rectSnakeBitmapPool = [];
    function trimRectSnakeBitmapPool() {
        var max = Math.max(8, Math.min(16, CFG.cacheMax || 64));
        while (rectSnakeBitmapPool.length > max) {
            var evicted = false;
            for (var i = 0; i < rectSnakeBitmapPool.length; i++) {
                if (!rectSnakeBitmapPool[i].owner) {
                    // Unowned pool bitmap: solely pool-owned, safe
                    // to release its GPU texture (C5 disposal).
                    disposeOwnedBitmap(rectSnakeBitmapPool[i].bitmap);
                    rectSnakeBitmapPool.splice(i, 1);
                    evicted = true;
                    break;
                }
            }
            if (!evicted) return;
        }
    }
    function releaseRectSnakeBitmap(owner) {
        var entry = owner && owner._snakeBitmapEntry;
        if (entry && entry.owner === owner) entry.owner = null;
        if (owner) owner._snakeBitmapEntry = null;
        trimRectSnakeBitmapPool();
    }
    function acquireRectSnakeBitmap(owner, bw, bh) {
        var key = bw + 'x' + bh;
        var current = owner._snakeBitmapEntry;
        if (current && current.owner === owner && current.key === key) {
            return current.bitmap;
        }
        releaseRectSnakeBitmap(owner);
        for (var i = 0; i < rectSnakeBitmapPool.length; i++) {
            var entry = rectSnakeBitmapPool[i];
            if (!entry.owner && entry.key === key) {
                entry.owner = owner;
                owner._snakeBitmapEntry = entry;
                rectSnakeBitmapPool.splice(i, 1);
                rectSnakeBitmapPool.push(entry);
                return entry.bitmap;
            }
        }
        trimRectSnakeBitmapPool();
        var created = { key: key, bitmap: new Bitmap(bw, bh), owner: owner };
        rectSnakeBitmapPool.push(created);
        owner._snakeBitmapEntry = created;
        return created.bitmap;
    }
    // ---- snake: menu visible-area contour ----
    // Rect snakes may receive the focused display object. Its visible
    // alpha is composited once, the largest connected body is traced,
    // simplified adaptively, cached, and resampled to at most 768
    // points (spacing about 1.5px on menu panels). Per-frame work is only a bounded signature walk plus the
    // existing two-snake pixel draw; extraction never repeats for a
    // settled target. Missing/unreadable alpha falls back to rectangle.
    var menuContourCache = [];
    var menuContourStats = {
        extractions: 0, cacheHits: 0, fallbacks: 0,
        lastMs: 0, maxMs: 0, lastPoints: 0, lastRawPoints: 0
    };
    var menuContourScratch = null;
    var menuContourLabels = null;
    var menuContourStack = null;
    var menuContourMask = null;
    var menuContourBitmapId = 0;
    var menuContourSourceFields = [
        '_sheet', '_srcBmp', '_innerBmp', '_frameBmp', '_rotateBmp',
        '_coinBmp', '_arrowSheetBmp', '_elementFrameBmp'
    ];
    function contourHashMix(hash, value) {
        value = Math.round(Number(value) || 0);
        hash ^= value & 0xffff;
        hash = ((hash << 5) - hash + (value >> 16)) | 0;
        hash ^= (hash >> 13);
        return hash | 0;
    }
    function contourBitmapId(bmp) {
        if (!bmp) return 0;
        if (!bmp._doctrineContourId) {
            bmp._doctrineContourId = ++menuContourBitmapId;
        }
        return bmp._doctrineContourId;
    }
    function contourHashBitmap(hash, bmp, state) {
        if (!bmp) return contourHashMix(hash, 0);
        var ready = bmp.isReady && bmp.isReady() ? 1 : 0;
        var error = bmp.isError && bmp.isError() ? 1 : 0;
        if (state && bmp.isReady && !ready && !error) {
            state.notReady = true;
        }
        hash = contourHashMix(hash, contourBitmapId(bmp));
        hash = contourHashMix(hash, ready);
        hash = contourHashMix(hash, error);
        hash = contourHashMix(hash, bmp.width || 0);
        hash = contourHashMix(hash, bmp.height || 0);
        return hash;
    }
    function contourHashNode(node, owner, isRoot, hash, state) {
        if (!node || node === owner) return contourHashMix(hash, 17);
        state.count++;
        if (state.count > 512) return hash;
        hash = contourHashMix(hash, node.visible === false ? 0 : 1);
        if (node.visible === false || node.opacity <= 0) return hash;
        var anchor = node.anchor;
        hash = contourHashMix(hash, ((anchor && anchor.x) || 0) * 100);
        hash = contourHashMix(hash, ((anchor && anchor.y) || 0) * 100);
        var scale = node.scale;
        // Translation, hover/breathe magnitude, interior slide/lift,
        // gauge fill, coin frames, and rotation are animated state.
        // They must not invalidate the cached outer contour every frame.
        // Bitmap identity/readiness, structure, visibility, mirroring,
        // frame size, and focus-size bucket below are the invalidation
        // boundary; supplied bounds track the animated root position.
        hash = contourHashMix(hash, scale && scale.x < 0 ? -1 : 1);
        hash = contourHashMix(hash, scale && scale.y < 0 ? -1 : 1);
        hash = contourHashBitmap(hash, node.bitmap, state);
        for (var s = 0; s < menuContourSourceFields.length; s++) {
            var src = node[menuContourSourceFields[s]];
            if (src && src !== node.bitmap) {
                hash = contourHashBitmap(hash, src, state);
            }
        }
        var frame = node._frame;
        if (frame) {
            hash = contourHashMix(hash, frame.width || 0);
            hash = contourHashMix(hash, frame.height || 0);
        }
        if (node.tilePosition) {
            hash = contourHashMix(hash, node.width || 0);
            hash = contourHashMix(hash, node.height || 0);
        }
        var children = node.children;
        hash = contourHashMix(hash, children ? children.length : 0);
        if (children) {
            for (var i = 0; i < children.length; i++) {
                hash = contourHashNode(children[i], owner, false, hash, state);
                if (state.count > 512) break;
            }
        }
        return hash;
    }
    function contourMatrixMultiply(m, n) {
        return [
            m[0] * n[0] + m[2] * n[1],
            m[1] * n[0] + m[3] * n[1],
            m[0] * n[2] + m[2] * n[3],
            m[1] * n[2] + m[3] * n[3],
            m[0] * n[4] + m[2] * n[5] + m[4],
            m[1] * n[4] + m[3] * n[5] + m[5]
        ];
    }
    function contourLocalMatrix(node) {
        var scale = node.scale || { x: 1, y: 1 };
        var rotation = node.rotation || 0;
        var cos = Math.cos(rotation), sin = Math.sin(rotation);
        return [
            cos * (scale.x || 0), sin * (scale.x || 0),
            -sin * (scale.y || 0), cos * (scale.y || 0),
            node.x || 0, node.y || 0
        ];
    }
    function contourMatrixToAncestor(node, ancestor) {
        var chain = [];
        var cur = node;
        while (cur && cur !== ancestor) {
            chain.push(cur);
            cur = cur.parent;
        }
        if (ancestor && cur !== ancestor) return null;
        var matrix = [1, 0, 0, 1, 0, 0];
        for (var i = chain.length - 1; i >= 0; i--) {
            matrix = contourMatrixMultiply(matrix,
                contourLocalMatrix(chain[i]));
        }
        return matrix;
    }
    function contourMatrixInverse(m) {
        var det = m[0] * m[3] - m[1] * m[2];
        if (!isFinite(det) || Math.abs(det) < 0.000001) return null;
        var inv = [
            m[3] / det, -m[1] / det,
            -m[2] / det, m[0] / det, 0, 0
        ];
        inv[4] = -(inv[0] * m[4] + inv[2] * m[5]);
        inv[5] = -(inv[1] * m[4] + inv[3] * m[5]);
        return inv;
    }
    function contourRelativeMatrix(owner, target) {
        var parent = owner.parent;
        var direct = contourMatrixToAncestor(target, parent);
        if (direct) return direct;
        var targetRoot = contourMatrixToAncestor(target, null);
        var parentRoot = parent ?
            contourMatrixToAncestor(parent, null) : [1, 0, 0, 1, 0, 0];
        var inverse = contourMatrixInverse(parentRoot);
        if (!targetRoot || !inverse) return null;
        return contourMatrixMultiply(inverse, targetRoot);
    }
    function contourDrawNode(ctx, node, owner, matrix, base, state) {
        if (!node || node === owner || node.visible === false ||
                node.opacity <= 0 || state.count > 512) return;
        state.count++;
        var bmp = node.bitmap;
        if (bmp && bmp.isReady && bmp.isReady() && bmp.width > 0 &&
                bmp.height > 0) {
            var source = bmp._canvas || bmp.canvas || bmp._image;
            var frame = node._frame || {
                x: 0, y: 0, width: bmp.width, height: bmp.height
            };
            var fw = Math.max(0, Math.min(frame.width || 0,
                bmp.width - Math.max(0, frame.x || 0)));
            var fh = Math.max(0, Math.min(frame.height || 0,
                bmp.height - Math.max(0, frame.y || 0)));
            if (source && fw > 0 && fh > 0) {
                ctx.save();
                ctx.setTransform(base[0], base[1], base[2], base[3],
                    base[4], base[5]);
                ctx.transform(matrix[0], matrix[1], matrix[2], matrix[3],
                    matrix[4], matrix[5]);
                ctx.globalAlpha = 1;
                var anchor = node.anchor || { x: 0, y: 0 };
                if (node.tilePosition && node.width > 0 && node.height > 0) {
                    var tw = node.width, th = node.height;
                    var tx = -(anchor.x || 0) * tw;
                    var ty = -(anchor.y || 0) * th;
                    var tileScale = node.tileScale || { x: 1, y: 1 };
                    var stepX = Math.max(1, fw * Math.abs(tileScale.x || 1));
                    var stepY = Math.max(1, fh * Math.abs(tileScale.y || 1));
                    var offX = (node.tilePosition.x || 0) % stepX;
                    var offY = (node.tilePosition.y || 0) % stepY;
                    ctx.beginPath();
                    ctx.rect(tx, ty, tw, th);
                    ctx.clip();
                    var repeats = 0;
                    for (var yy = ty + offY - stepY;
                            yy < ty + th && repeats < 256; yy += stepY) {
                        for (var xx = tx + offX - stepX;
                                xx < tx + tw && repeats < 256; xx += stepX) {
                            ctx.drawImage(source, frame.x || 0, frame.y || 0,
                                fw, fh, xx, yy, stepX, stepY);
                            repeats++;
                        }
                    }
                } else {
                    ctx.drawImage(source, frame.x || 0, frame.y || 0, fw, fh,
                        -(anchor.x || 0) * fw, -(anchor.y || 0) * fh,
                        fw, fh);
                }
                ctx.restore();
            }
        }
        var children = node.children || [];
        for (var i = 0; i < children.length; i++) {
            contourDrawNode(ctx, children[i], owner,
                contourMatrixMultiply(matrix,
                    contourLocalMatrix(children[i])), base, state);
            if (state.count > 512) break;
        }
    }
    function contourMainMask(data, width, height) {
        var total = width * height;
        if (!menuContourLabels || menuContourLabels.length < total) {
            menuContourLabels = new Int32Array(total);
            menuContourStack = new Int32Array(total);
            menuContourMask = new Uint8Array(total);
        }
        var labels = menuContourLabels;
        var stack = menuContourStack;
        for (var clear = 0; clear < total; clear++) labels[clear] = 0;
        var bestLabel = 0, bestSize = 0, label = 0;
        for (var start = 0; start < total; start++) {
            if (labels[start] || data[start * 4 + 3] <= 8) continue;
            label++;
            var size = 0, top = 0;
            stack[top++] = start;
            labels[start] = label;
            while (top > 0) {
                var index = stack[--top];
                size++;
                var x = index % width;
                var y = Math.floor(index / width);
                for (var dy = -1; dy <= 1; dy++) {
                    var ny = y + dy;
                    if (ny < 0 || ny >= height) continue;
                    for (var dx = -1; dx <= 1; dx++) {
                        if (!dx && !dy) continue;
                        var nx = x + dx;
                        if (nx < 0 || nx >= width) continue;
                        var next = ny * width + nx;
                        if (!labels[next] && data[next * 4 + 3] > 8) {
                            labels[next] = label;
                            stack[top++] = next;
                        }
                    }
                }
            }
            if (size > bestSize) {
                bestSize = size;
                bestLabel = label;
            }
        }
        if (!bestLabel || bestSize < 12) return null;
        var mask = menuContourMask;
        for (var i = 0; i < total; i++) {
            mask[i] = labels[i] === bestLabel ? 1 : 0;
        }
        return { mask: mask, pixels: bestSize };
    }
    function contourTraceMask(mask, width, height) {
        // Directed crack following: interior stays on the right of
        // travel (clockwise in y-down coordinates). Starting on the
        // top edge of the main body's topmost-leftmost pixel traces
        // only its outer boundary; holes and disconnected regions are
        // ignored without segment hashing or allocation-heavy joins.
        var startX = -1, startY = -1;
        for (var y = 0; y < height && startX < 0; y++) {
            for (var x = 0; x < width; x++) {
                if (mask[y * width + x]) {
                    startX = x;
                    startY = y;
                    break;
                }
            }
        }
        if (startX < 0) return null;
        function filled(cx, cy) {
            return cx >= 0 && cy >= 0 && cx < width && cy < height &&
                !!mask[cy * width + cx];
        }
        function validEdge(vx, vy, dir) {
            var rightX, rightY, leftX, leftY;
            if (dir === 0) {        // east
                rightX = vx; rightY = vy; leftX = vx; leftY = vy - 1;
            } else if (dir === 1) { // south
                rightX = vx - 1; rightY = vy; leftX = vx; leftY = vy;
            } else if (dir === 2) { // west
                rightX = vx - 1; rightY = vy - 1;
                leftX = vx - 1; leftY = vy;
            } else {                // north
                rightX = vx; rightY = vy - 1;
                leftX = vx - 1; leftY = vy - 1;
            }
            return filled(rightX, rightY) && !filled(leftX, leftY);
        }
        var dirs = [[1, 0], [0, 1], [-1, 0], [0, -1]];
        var turns = [1, 0, 3, 2]; // right, straight, left, back
        var vx = startX, vy = startY, dir = 0;
        var points = [];
        var guard = width * height * 4 + 16;
        do {
            points.push([vx, vy]);
            vx += dirs[dir][0];
            vy += dirs[dir][1];
            var nextDir = -1;
            for (var i = 0; i < turns.length; i++) {
                var candidate = (dir + turns[i]) % 4;
                if (validEdge(vx, vy, candidate)) {
                    nextDir = candidate;
                    break;
                }
            }
            if (nextDir < 0) return null;
            dir = nextDir;
            if (--guard < 0) return null;
        } while (vx !== startX || vy !== startY || dir !== 0);
        return points.length >= 4 ? points : null;
    }
    function contourPointDistanceSq(point, a, b) {
        var dx = b[0] - a[0], dy = b[1] - a[1];
        var lengthSq = dx * dx + dy * dy;
        if (lengthSq <= 0.000001) {
            dx = point[0] - a[0]; dy = point[1] - a[1];
            return dx * dx + dy * dy;
        }
        var t = ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) /
            lengthSq;
        t = clamp01(t);
        dx = point[0] - (a[0] + dx * t);
        dy = point[1] - (a[1] + dy * t);
        return dx * dx + dy * dy;
    }
    function contourSimplifyChain(points, tolerance, keep) {
        var stack = [[0, points.length - 1]];
        keep[0] = 1;
        keep[points.length - 1] = 1;
        var toleranceSq = tolerance * tolerance;
        while (stack.length) {
            var range = stack.pop();
            var first = range[0], last = range[1];
            var farthest = -1, farthestSq = toleranceSq;
            for (var i = first + 1; i < last; i++) {
                var distSq = contourPointDistanceSq(points[i],
                    points[first], points[last]);
                if (distSq > farthestSq) {
                    farthestSq = distSq;
                    farthest = i;
                }
            }
            if (farthest >= 0) {
                keep[farthest] = 1;
                stack.push([first, farthest]);
                stack.push([farthest, last]);
            }
        }
    }
    function contourSimplifyClosed(points, tolerance, cap) {
        var currentTolerance = tolerance;
        var simplified = points;
        for (var attempt = 0; attempt < 8; attempt++) {
            var farthest = 0, farthestSq = -1;
            for (var i = 1; i < points.length; i++) {
                var dx = points[i][0] - points[0][0];
                var dy = points[i][1] - points[0][1];
                var distSq = dx * dx + dy * dy;
                if (distSq > farthestSq) {
                    farthestSq = distSq;
                    farthest = i;
                }
            }
            if (farthest <= 0) return null;
            var firstChain = points.slice(0, farthest + 1);
            var secondChain = points.slice(farthest).concat([points[0]]);
            var firstKeep = new Uint8Array(firstChain.length);
            var secondKeep = new Uint8Array(secondChain.length);
            contourSimplifyChain(firstChain, currentTolerance, firstKeep);
            contourSimplifyChain(secondChain, currentTolerance, secondKeep);
            simplified = [];
            for (i = 0; i < firstChain.length - 1; i++) {
                if (firstKeep[i]) simplified.push(firstChain[i]);
            }
            for (i = 0; i < secondChain.length - 1; i++) {
                if (secondKeep[i]) simplified.push(secondChain[i]);
            }
            if (simplified.length <= cap || currentTolerance >= 32) break;
            currentTolerance *= 1.5;
        }
        return simplified.length >= 4 ? simplified : null;
    }
    function contourBuildPath(loop, extractScale, pad, width, height) {
        var maxDim = Math.max(width, height);
        // Large menu panels (400-684px) previously simplified at
        // 2-3px tolerance with a 224-256 point cap and resampled
        // every 5-6.5px, so their snake cut corners and wobbled
        // beside subview cells traced at 0.5px/native scale.
        // Tolerance stays sub-pixel to 640px and the cap/resample
        // scale with size; extraction is cached per target, and
        // per-frame draw cost is bounded by snake length, not by
        // path point count (S24).
        var tolerance = maxDim <= 320 ? 0.5 :
            maxDim <= 640 ? 0.75 : 1;
        var cap = maxDim <= 96 ? 160 :
            maxDim <= 320 ? 256 : maxDim <= 640 ? 320 : 384;
        var simplified = contourSimplifyClosed(loop,
            tolerance * extractScale, cap);
        if (!simplified) return null;
        var area = 0;
        for (var i = 0; i < simplified.length; i++) {
            var next = simplified[(i + 1) % simplified.length];
            area += simplified[i][0] * next[1] -
                next[0] * simplified[i][1];
        }
        if (area < 0) simplified.reverse();
        var lengths = [];
        var perimeter = 0;
        for (i = 0; i < simplified.length; i++) {
            next = simplified[(i + 1) % simplified.length];
            var dx = (next[0] - simplified[i][0]) / extractScale;
            var dy = (next[1] - simplified[i][1]) / extractScale;
            var length = Math.sqrt(dx * dx + dy * dy);
            lengths.push(length);
            perimeter += length;
        }
        if (perimeter < 12) return null;
        var count = Math.max(8, Math.min(768,
            Math.ceil(perimeter / 1.5)));
        var spacing = perimeter / count;
        var xs = new Float32Array(count);
        var ys = new Float32Array(count);
        var nxs = new Float32Array(count);
        var nys = new Float32Array(count);
        var segment = 0, segmentStart = 0;
        for (var sample = 0; sample < count; sample++) {
            var distance = sample * spacing;
            while (segment < simplified.length - 1 &&
                    segmentStart + lengths[segment] < distance) {
                segmentStart += lengths[segment];
                segment++;
            }
            var a = simplified[segment];
            var b = simplified[(segment + 1) % simplified.length];
            var segDx = (b[0] - a[0]) / extractScale;
            var segDy = (b[1] - a[1]) / extractScale;
            var segLength = Math.max(0.0001, lengths[segment]);
            var t = clamp01((distance - segmentStart) / segLength);
            var px = (a[0] + (b[0] - a[0]) * t) / extractScale - pad;
            var py = (a[1] + (b[1] - a[1]) * t) / extractScale - pad;
            xs[sample] = px / width;
            ys[sample] = py / height;
            nxs[sample] = segDy / segLength;
            nys[sample] = -segDx / segLength;
        }
        return {
            x: xs, y: ys, nx: nxs, ny: nys, count: count,
            perimeter: perimeter, spacing: spacing,
            baseW: width, baseH: height,
            rawPoints: loop.length,
            simplifiedPoints: simplified.length
        };
    }
    function contourExtract(owner, target, width, height) {
        var started = nowMs();
        var matrix = contourRelativeMatrix(owner, target);
        if (!matrix || typeof document === 'undefined') return null;
        var pad = 4;
        // Native scale up to 512px (status panel is 400 wide);
        // the 684px item panel extracts at 0.75 instead of 0.47.
        // One-time per cached target, never per frame.
        var extractScale = Math.min(1, 512 / Math.max(width, height));
        var extractW = Math.max(4, Math.ceil((width + pad * 2) *
            extractScale));
        var extractH = Math.max(4, Math.ceil((height + pad * 2) *
            extractScale));
        if (!menuContourScratch) {
            menuContourScratch = document.createElement('canvas');
        }
        var canvas = menuContourScratch;
        if (canvas.width !== extractW) canvas.width = extractW;
        if (canvas.height !== extractH) canvas.height = extractH;
        var ctx = canvas.getContext('2d');
        if (!ctx) return null;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = 1;
        ctx.imageSmoothingEnabled = false;
        ctx.clearRect(0, 0, extractW, extractH);
        var anchor = target.anchor || { x: 0, y: 0 };
        var expectedX = matrix[4] - (anchor.x || 0) * width;
        var expectedY = matrix[5] - (anchor.y || 0) * height;
        var base = [
            extractScale, 0, 0, extractScale,
            (-expectedX + pad) * extractScale,
            (-expectedY + pad) * extractScale
        ];
        contourDrawNode(ctx, target, owner, matrix, base, { count: 0 });
        var data;
        try {
            data = ctx.getImageData(0, 0, extractW, extractH).data;
        } catch (e) {
            return null;
        }
        var main = contourMainMask(data, extractW, extractH);
        if (!main) return null;
        var loop = contourTraceMask(main.mask, extractW, extractH);
        if (!loop) return null;
        var path = contourBuildPath(loop, extractScale, pad, width, height);
        if (!path) return null;
        path.componentPixels = main.pixels;
        path.extractW = extractW;
        path.extractH = extractH;
        var elapsed = nowMs() - started;
        menuContourStats.lastMs = elapsed;
        menuContourStats.maxMs = Math.max(menuContourStats.maxMs, elapsed);
        menuContourStats.lastPoints = path.count;
        menuContourStats.lastRawPoints = path.rawPoints;
        return path;
    }
    var menuContourHashState = { count: 0, notReady: false };
    function getMenuContour(owner, target, width, height) {
        if (!target) return null;
        // Scratch reuse: hash walk is synchronous, no reentry.
        var state = menuContourHashState;
        state.count = 0;
        state.notReady = false;
        var hash = contourHashNode(target, owner, true, 2166136261, state);
        if (state.notReady) {
            // Rectangle fallback until every visible bitmap settles;
            // extracting a partial skin would cache the wrong body
            // and force a second extraction when loading completes.
            owner._contourKey = null;
            owner._contourHash = null;
            owner._contourPath = null;
            return null;
        }
        // 8px size buckets preserve nine-slice corner proportions
        // without re-extracting for hover/breathe size oscillation.
        // C1: scalar signature compare first; the string cache key
        // is built only when the signature actually changed.
        var bucketW = Math.round(width / 8);
        var bucketH = Math.round(height / 8);
        if (owner._contourKey != null &&
                owner._contourHash === hash &&
                owner._contourCount === state.count &&
                owner._contourBucketW === bucketW &&
                owner._contourBucketH === bucketH) {
            menuContourStats.cacheHits++;
            return owner._contourPath;
        }
        var key = hash + '|' + state.count + '|' +
            bucketW + 'x' + bucketH;
        owner._contourHash = hash;
        owner._contourCount = state.count;
        owner._contourBucketW = bucketW;
        owner._contourBucketH = bucketH;
        for (var i = 0; i < menuContourCache.length; i++) {
            if (menuContourCache[i].key === key) {
                var cached = menuContourCache.splice(i, 1)[0];
                menuContourCache.push(cached);
                owner._contourKey = key;
                owner._contourPath = cached.path;
                menuContourStats.cacheHits++;
                return cached.path;
            }
        }
        menuContourStats.extractions++;
        var path = contourExtract(owner, target, width, height);
        if (!path) menuContourStats.fallbacks++;
        menuContourCache.push({ key: key, path: path });
        while (menuContourCache.length > 64) menuContourCache.shift();
        owner._contourKey = key;
        owner._contourPath = path;
        return path;
    }
    var _contourPointScratch = { x: 0, y: 0 };
    function contourPointAt(path, focusW, focusH, offsetX, offsetY, distance, out) {
        var perim = path.perimeter;
        distance = ((distance % perim) + perim) % perim;
        var sample = distance / path.spacing;
        var index = Math.floor(sample) % path.count;
        var nextIndex = (index + 1) % path.count;
        var t = sample - Math.floor(sample);
        var px = offsetX +
            (path.x[index] + (path.x[nextIndex] - path.x[index]) * t) *
            focusW;
        var py = offsetY +
            (path.y[index] + (path.y[nextIndex] - path.y[index]) * t) *
            focusH;
        var nx = path.nx[index] +
            (path.nx[nextIndex] - path.nx[index]) * t;
        var ny = path.ny[index] +
            (path.ny[nextIndex] - path.ny[index]) * t;
        var normalLength = Math.sqrt(nx * nx + ny * ny);
        if (normalLength > 0.0001) {
            nx /= normalLength;
            ny /= normalLength;
        }
        // Center the stroke 0.5px outside the alpha boundary.
        // A 2px stroke therefore overlaps the sprite by 0.5px
        // and extends 1.5px outward, closing diagonal notches
        // left by axis-aligned square stamps.
        out.x = px + nx * 0.5;
        out.y = py + ny * 0.5;
    }
    function drawContourSnake(ctx, path, focusW, focusH, offsetX, offsetY,
            headDist, opts, styleCache) {
        var thick = Math.max(1, Math.round(opts.thickness ||
            CFG.snakeThickness));
        var length = opts.length || CFG.rectSnakeLength;
        var perim = path.perimeter;
        var len = Math.max(1, Math.min(length,
            Math.floor(perim * 0.45)));
        var count = opts.count || 2;
        var point = _contourPointScratch;
        ctx.lineWidth = thick;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        // 1px vertices: 2px chords visibly cut tight corners.
        // Segment count is bounded by snake length (<=168 in
        // Scene_PartyMenu, <=64 in subviews), two snakes.
        var step = Math.min(1, len);
        var segments = Math.max(1, Math.ceil(len / step));
        var bands = 20;
        for (var s = 0; s < count; s++) {
            var start = headDist + perim * s / count;
            var styles = getSnakeStyles(styleCache, opts, s, bands, true);
            contourPointAt(path, focusW, focusH, offsetX, offsetY, start, point);
            var prevX = point.x, prevY = point.y;
            var activeBand = -1;
            for (var i = 0; i < segments; i++) {
                var tailDist = Math.min(len, (i + 1) * step);
                var frac = Math.min(1,
                    (i * step + tailDist) * 0.5 / len);
                var band = Math.min(bands - 1,
                    Math.floor(frac * bands));
                contourPointAt(path, focusW, focusH, offsetX, offsetY,
                    start - tailDist, point);
                if (band !== activeBand) {
                    if (activeBand >= 0) ctx.stroke();
                    var bandFrac = (band + 0.5) / bands;
                    ctx.strokeStyle = styles ? styles[band] :
                        snakeBandStyle(opts, s, bandFrac, headDist,
                            1 - bandFrac * 0.86);
                    ctx.beginPath();
                    ctx.moveTo(prevX, prevY);
                    activeBand = band;
                }
                ctx.lineTo(point.x, point.y);
                prevX = point.x;
                prevY = point.y;
            }
            if (activeBand >= 0) ctx.stroke();
        }
    }

    function Sprite_DoctrineRectSnake() { this.initialize.apply(this, arguments); }
    Sprite_DoctrineRectSnake.prototype = Object.create(Sprite.prototype);
    Sprite_DoctrineRectSnake.prototype.constructor = Sprite_DoctrineRectSnake;
    Sprite_DoctrineRectSnake.prototype.initialize = function(opts) {
        Sprite.prototype.initialize.call(this);
        this._opts = opts || {};
        this._headDist = 0;
        this._rectW = 64; this._rectH = 32;
        this._targetX = 0; this._targetY = 0;
        this._glide = this._opts.glide != null ? this._opts.glide : 0.36;
        this._snakeBitmapEntry = null;
        this._focusW = 64; this._focusH = 32;
        this._contourTarget = null;
        this._contourKey = null;
        this._contourPath = null;
        this._contourPad = 0;
        this._snakeStyleCache = [];
        this._optsDirty = true;
        this._lastRedrawHead = -1;
        this._glideX = 0;
        this._glideY = 0;
        this.visible = false;
    };
    Sprite_DoctrineRectSnake.prototype.setOptions = function(opts) {
        var o = this._opts;
        for (var k in opts) o[k] = opts[k];
        this._optsDirty = true;
    };
    Sprite_DoctrineRectSnake.prototype.setColors = function(head, tail) {
        // C4: settled same-value writes skip opts churn.
        if (this._opts.headRgb === head &&
                this._opts.tailRgb === tail &&
                !this._opts.snakeColors && !this._opts.rainbow) return;
        this._opts.headRgb = head; this._opts.tailRgb = tail;
        delete this._opts.snakeColors;
        delete this._opts.rainbow;
        this._optsDirty = true;
    };
    Sprite_DoctrineRectSnake.prototype.setSnakeColors = function(colors) {
        if (this._opts.snakeColors === colors &&
                !this._opts.rainbow) return;
        this._opts.snakeColors = colors;
        delete this._opts.rainbow;
        this._optsDirty = true;
    };
    Sprite_DoctrineRectSnake.prototype.setRainbow = function(enabled) {
        var next = !!enabled;
        if (this._opts.rainbow === next &&
                (!next || !this._opts.snakeColors)) return;
        this._opts.rainbow = next;
        if (enabled) delete this._opts.snakeColors;
        this._optsDirty = true;
    };
    Sprite_DoctrineRectSnake.prototype.setColor = function(name) {
        if (this._opts.color === name && !this._opts.headRgb &&
                !this._opts.tailRgb && !this._opts.snakeColors &&
                !this._opts.rainbow) return;
        this._opts.color = name;
        delete this._opts.headRgb; delete this._opts.tailRgb;
        delete this._opts.snakeColors; delete this._opts.rainbow;
        this._optsDirty = true;
    };
    Sprite_DoctrineRectSnake.prototype.setSize = function(thickness, length) {
        if (thickness && this._opts.thickness !== thickness) {
            this._opts.thickness = thickness;
            this._optsDirty = true;
        }
        if (length && this._opts.length !== length) {
            this._opts.length = length;
            this._optsDirty = true;
        }
    };
    Sprite_DoctrineRectSnake.prototype.resetTrail = function() {
        this._headDist = 0;
        this._lastRedrawHead = -1;
    };
    // Place over rect (x,y,w,h) in parent space; pad expands outward.
    // Optional target is the focused display object: its largest
    // visible alpha body becomes the snake path and focus changes snap.
    // Without a target, legacy rectangle glide remains available.
    Sprite_DoctrineRectSnake.prototype.showRect = function(x, y, w, h, snap, target) {
        var pad = this._opts.pad || 0;
        var tx = x - pad, ty = y - pad;
        var focusW = Math.max(12, Math.round(w));
        var focusH = Math.max(12, Math.round(h));
        var tw = Math.max(12, Math.round(focusW + pad * 2));
        var th = Math.max(12, Math.round(focusH + pad * 2));
        if (this._focusW !== focusW) this._focusW = focusW;
        if (this._focusH !== focusH) this._focusH = focusH;
        var nextTarget = target || null;
        if (this._contourTarget !== nextTarget) {
            this._contourTarget = nextTarget;
        }
        this._contourPath = target ?
            getMenuContour(this, target, focusW, focusH) : null;
        if (!target) {
            this._contourKey = null;
            this._contourHash = null;
        }
        var thick = Math.max(1, Math.round(this._opts.thickness ||
            CFG.snakeThickness));
        var contourPad = this._contourPath ? thick + 2 : 0;
        if (this._contourPad !== contourPad) {
            this._contourPad = contourPad;
        }
        if (snap || target || !this.visible) {
            var snapX = Math.round(tx - contourPad);
            var snapY = Math.round(ty - contourPad);
            this._glideX = snapX; this._glideY = snapY;
            if (this.x !== snapX) this.x = snapX;
            if (this.y !== snapY) this.y = snapY;
            if (this._rectW !== tw) this._rectW = tw;
            if (this._rectH !== th) this._rectH = th;
        } else {
            this._glideX += (tx - contourPad - this._glideX) * this._glide;
            this._glideY += (ty - contourPad - this._glideY) * this._glide;
            var gx = Math.round(this._glideX);
            var gy = Math.round(this._glideY);
            if (this.x !== gx) this.x = gx;
            if (this.y !== gy) this.y = gy;
            this._rectW += (tw - this._rectW) * this._glide;
            this._rectH += (th - this._rectH) * this._glide;
        }
        if (this._targetX !== tx) this._targetX = tx;
        if (this._targetY !== ty) this._targetY = ty;
        if (!this.visible) this.visible = true;
        this._redraw();
    };
    Sprite_DoctrineRectSnake.prototype.hide = function() {
        if (!this.visible && !this._contourTarget &&
                !this._snakeBitmapEntry) return;
        this.visible = false;
        this._contourTarget = null;
        this._contourKey = null;
        this._contourHash = null;
        this._contourPath = null;
        this._contourPad = 0;
        this._lastRedrawHead = -1;
        releaseRectSnakeBitmap(this);
    };
    Sprite_DoctrineRectSnake.prototype.destroy = function(options) {
        releaseRectSnakeBitmap(this);
        if (Sprite.prototype.destroy) {
            return Sprite.prototype.destroy.call(this, options);
        }
    };
    Sprite_DoctrineRectSnake.prototype._redraw = function() {
        var contourPad = this._contourPath ? (this._contourPad || 0) : 0;
        var bw = Math.max(12, Math.round(this._rectW + contourPad * 2));
        var bh = Math.max(12, Math.round(this._rectH + contourPad * 2));
        var bmp = acquireRectSnakeBitmap(this, bw, bh);
        if (this.bitmap !== bmp) this.bitmap = bmp;
        var speed = this._opts.speed != null ? this._opts.speed : CFG.snakeSpeed;
        var thick = Math.max(1, Math.round(this._opts.thickness || CFG.snakeThickness));
        var perim = this._contourPath ? this._contourPath.perimeter :
            2 * (bw + bh) - 4 * thick;
        this._headDist = (this._headDist + speed) % Math.max(1, perim);
        // C3/C4: skip clear/redraw/upload when the stamped integer
        // head position and all visual inputs are unchanged.
        var drawHead = Math.floor(this._headDist);
        if (!this._optsDirty &&
                this._lastRedrawHead === drawHead &&
                this._lastRedrawBmp === bmp &&
                this._lastRedrawPath === this._contourPath &&
                this._lastRedrawThick === thick &&
                this._lastRedrawFocusW === this._focusW &&
                this._lastRedrawFocusH === this._focusH) {
            return;
        }
        bmp.clear();
        if (this._contourPath) {
            drawContourSnake(bmp._context, this._contourPath,
                this._focusW, this._focusH,
                contourPad + (this._opts.pad || 0),
                contourPad + (this._opts.pad || 0),
                this._headDist, this._opts, this._snakeStyleCache);
        } else {
            drawRectSnake(bmp._context, bw, bh, this._headDist,
                this._opts, this._snakeStyleCache);
        }
        bmp._setDirty();
        this._optsDirty = false;
        this._lastRedrawHead = drawHead;
        this._lastRedrawBmp = bmp;
        this._lastRedrawPath = this._contourPath;
        this._lastRedrawThick = thick;
        this._lastRedrawFocusW = this._focusW;
        this._lastRedrawFocusH = this._focusH;
    };
    Sprite_DoctrineRectSnake.prototype.update = function() {
        updateForeignChildren(this);
        if (this.visible && this._opts.autoUpdate !== false) this._redraw();
    };

    function Sprite_BattlerEdgeSnake() { this.initialize.apply(this, arguments); }
    Sprite_BattlerEdgeSnake.prototype = Object.create(Sprite.prototype);
    Sprite_BattlerEdgeSnake.prototype.constructor = Sprite_BattlerEdgeSnake;

    Sprite_BattlerEdgeSnake.prototype.initialize = function() {
        Sprite.prototype.initialize.call(this);
        this._headFrac = 0;
        this._boxW = 0;
        this._boxH = 0;
        this._contourCache = {};
        this._contourCacheOrder = [];
        this._bitmapCacheOrder = [];
        this.visible = false;
        this.opacity = 255;
    };

    Sprite_BattlerEdgeSnake.prototype.resetTrail = function() {
        this._headFrac = 0;
    };

    Sprite_BattlerEdgeSnake.prototype.setSnakeColors = function(headRgb, tailRgb) {
        if (this._headRgb === headRgb && this._tailRgb === tailRgb) return;
        this._headRgb = headRgb;
        this._tailRgb = tailRgb;
        this._snakeDrawnHead = -1;
    };

    Sprite_BattlerEdgeSnake.prototype.setSnakeSize = function(thickness, length, speed) {
        var nextThick = thickness || CFG.snakeThickness;
        var nextLen = length || CFG.contourSnakeLength;
        if (speed != null && this._snakeSpeed !== speed) {
            this._snakeSpeed = speed;
        }
        if (this._snakeThickness !== nextThick ||
                this._snakeLength !== nextLen) {
            this._snakeThickness = nextThick;
            this._snakeLength = nextLen;
            this._snakeDrawnHead = -1;
        }
    };

    Sprite_BattlerEdgeSnake.prototype.destroy = function(options) {
        if (this._bitmapCache) {
            for (var k in this._bitmapCache) {
                if (Object.prototype.hasOwnProperty.call(this._bitmapCache, k)) {
                    disposeOwnedBitmap(this._bitmapCache[k]);
                }
            }
            this._bitmapCache = null;
        }
        this._bitmapCacheOrder = [];
        this.bitmap = null;
        if (Sprite.prototype.destroy) {
            return Sprite.prototype.destroy.call(this, options);
        }
    };

    Sprite_BattlerEdgeSnake.prototype._isSubmenuOpen = function() {
        var scene = SceneManager && SceneManager._scene;
        var sub = scene && scene._subMenuWindow;
        return !!(sub && sub.visible && (!sub.isOpen || sub.isOpen()));
    };

    Sprite_BattlerEdgeSnake.prototype._ensureBoxSize =
            function(frameW, frameH) {
        var thick = Math.max(1, Math.round(this._snakeThickness || CFG.snakeThickness));
        var pad = thick + 1;
        var w = Math.ceil(frameW) + pad * 2;
        var h = Math.ceil(frameH) + pad * 2;
        var nextX = -Math.ceil(frameW * 0.5) - pad;
        var nextY = -Math.ceil(frameH) - pad;
        if (this.x !== nextX) this.x = nextX;
        if (this.y !== nextY) this.y = nextY;
        this._pad = pad;
        if (!this.bitmap || this._boxW !== w || this._boxH !== h) {
            this._boxW = w;
            this._boxH = h;
            // Reuse bitmaps per size: pooled target snakes alternate
            // thickness 2/3 and battler frame sizes (MAJOR-23).
            // C5: bounded LRU (16 sizes) with hit refresh; evicted
            // bitmaps are disposed unless currently displayed.
            if (!this._bitmapCache) {
                this._bitmapCache = {};
                this._bitmapCacheOrder = [];
            }
            var cacheKey = w + 'x' + h;
            if (!this._bitmapCache[cacheKey]) {
                this._bitmapCache[cacheKey] = new Bitmap(w, h);
                this._bitmapCacheOrder.push(cacheKey);
                while (this._bitmapCacheOrder.length > 16) {
                    var evictKey = this._bitmapCacheOrder.shift();
                    var evictedBmp = this._bitmapCache[evictKey];
                    delete this._bitmapCache[evictKey];
                    if (evictedBmp && evictedBmp !== this.bitmap) {
                        disposeOwnedBitmap(evictedBmp);
                    }
                }
            } else {
                var hitIdx = this._bitmapCacheOrder.indexOf(cacheKey);
                if (hitIdx >= 0 &&
                        hitIdx !== this._bitmapCacheOrder.length - 1) {
                    this._bitmapCacheOrder.splice(hitIdx, 1);
                    this._bitmapCacheOrder.push(cacheKey);
                }
            }
            if (this.bitmap !== this._bitmapCache[cacheKey]) {
                this.bitmap = this._bitmapCache[cacheKey];
            }
        }
    };

    // Marching squares over frame alpha. Returns resampled 1px-spaced
    // points {x, y, nx, ny} on the outer boundary, normal pointing
    // outward, coordinates in frame space. Null on failure.
    Sprite_BattlerEdgeSnake.prototype._traceContour =
            function(battlerSprite, frameX, frameY, frameW, frameH) {
        var bmp = battlerSprite && battlerSprite.bitmap;
        if (!bmp || !bmp.isReady() || !bmp._context) return null;
        var fw = Math.floor(frameW), fh = Math.floor(frameH);
        if (fw < 2 || fh < 2) return null;
        var data;
        try {
            data = bmp._context.getImageData(Math.floor(frameX), Math.floor(frameY), fw, fh).data;
        } catch (e) { return null; }
        var W = fw + 2, H = fh + 2; // transparent padding border
        var total = W * H;
        if (!this._traceMaskScratch || this._traceMaskScratch.length < total) {
            this._traceMaskScratch = new Uint8Array(total);
        }
        var mask = this._traceMaskScratch;
        var i, x, y;
        for (i = 0; i < total; i++) mask[i] = 0;
        for (y = 0; y < fh; y++) {
            for (x = 0; x < fw; x++) {
                if (data[(y * fw + x) * 4 + 3] > 16) mask[(y + 1) * W + (x + 1)] = 1;
            }
        }
        // Segment table: cell corners TL=1 TR=2 BR=4 BL=8.
        // Edges: 0 top, 1 right, 2 bottom, 3 left. Pairs per case.
        var table = {
            1: [[3,0]], 2: [[0,1]], 3: [[3,1]], 4: [[1,2]],
            5: [[3,0],[1,2]], 6: [[0,2]], 7: [[3,2]], 8: [[2,3]],
            9: [[0,2]], 10: [[0,1],[2,3]], 11: [[1,2]], 12: [[1,3]],
            13: [[0,1]], 14: [[3,0]]
        };
        function edgePoint(cx, cy, edge) {
            // Cell spans pixel centers (cx,cy)..(cx+1,cy+1) in padded
            // coords; convert to frame coords (subtract padding 1,
            // pixel center offset 0.5).
            if (edge === 0) return [cx + 0.5 - 0.5, cy - 0.5];
            if (edge === 1) return [cx + 1 - 0.5, cy + 0.5 - 0.5];
            if (edge === 2) return [cx + 0.5 - 0.5, cy + 1 - 0.5];
            return [cx - 0.5, cy + 0.5 - 0.5];
        }
        var segs = [];
        for (y = 0; y < H - 1; y++) {
            for (x = 0; x < W - 1; x++) {
                var idx = mask[y * W + x] | (mask[y * W + x + 1] << 1) |
                          (mask[(y + 1) * W + x + 1] << 2) | (mask[(y + 1) * W + x] << 3);
                var pairs = table[idx];
                if (!pairs) continue;
                for (i = 0; i < pairs.length; i++) {
                    segs.push([edgePoint(x, y, pairs[i][0]), edgePoint(x, y, pairs[i][1])]);
                }
            }
        }
        if (segs.length < 8) return null;
        // Chain segments by shared endpoints; keep longest loop (outer).
        function key(pt) { return Math.round(pt[0] * 2) + ',' + Math.round(pt[1] * 2); }
        var byEnd = {};
        for (i = 0; i < segs.length; i++) {
            var k0 = key(segs[i][0]), k1 = key(segs[i][1]);
            (byEnd[k0] = byEnd[k0] || []).push(i);
            (byEnd[k1] = byEnd[k1] || []).push(i);
        }
        var used = new Array(segs.length);
        var bestLoop = null;
        for (i = 0; i < segs.length; i++) {
            if (used[i]) continue;
            var loop = [segs[i][0], segs[i][1]];
            used[i] = 1;
            var guard = segs.length + 2;
            while (guard-- > 0) {
                var tail = loop[loop.length - 1];
                var cands = byEnd[key(tail)] || [];
                var next = -1;
                for (var c = 0; c < cands.length; c++) {
                    if (!used[cands[c]]) { next = cands[c]; break; }
                }
                if (next < 0) break;
                used[next] = 1;
                var s = segs[next];
                loop.push(key(s[0]) === key(tail) ? s[1] : s[0]);
            }
            if (!bestLoop || loop.length > bestLoop.length) bestLoop = loop;
        }
        if (!bestLoop || bestLoop.length < 8) return null;
        // Signed area decides winding; want interior on right of travel
        // (y-down), outward normal = left of direction... verified:
        // clockwise in y-down has positive shoelace sum; outward is
        // (dy, -dx) normalized for clockwise travel.
        var area = 0;
        for (i = 0; i < bestLoop.length - 1; i++) {
            area += bestLoop[i][0] * bestLoop[i + 1][1] - bestLoop[i + 1][0] * bestLoop[i][1];
        }
        if (area < 0) bestLoop.reverse();
        // Resample at 1px spacing with outward normals.
        var pts = [];
        var carry = 0;
        for (i = 0; i < bestLoop.length - 1; i++) {
            var ax = bestLoop[i][0], ay = bestLoop[i][1];
            var bx = bestLoop[i + 1][0], by = bestLoop[i + 1][1];
            var dx = bx - ax, dy = by - ay;
            var segLen = Math.sqrt(dx * dx + dy * dy);
            if (segLen < 0.001) continue;
            var nx = dy / segLen, ny = -dx / segLen;
            var d = carry;
            while (d < segLen) {
                var t = d / segLen;
                pts.push({ x: ax + dx * t, y: ay + dy * t, nx: nx, ny: ny });
                d += 1;
            }
            carry = d - segLen;
        }
        return pts.length >= 8 ? pts : null;
    };

    Sprite_BattlerEdgeSnake.prototype._getContour =
            function(battlerSprite, frameX, frameY, frameW, frameH) {
        var bmp = battlerSprite && battlerSprite.bitmap;
        // C1/C2: last-hit identity check avoids building the
        // string cache key on settled frames (same battler,
        // same animation frame). Bitmap identity is stricter
        // than the URL key below, so a miss just falls through.
        if (bmp && bmp === this._lastContourBmp &&
                frameX === this._lastContourX &&
                frameY === this._lastContourY &&
                frameW === this._lastContourW &&
                frameH === this._lastContourH) {
            return this._lastContourPts;
        }
        var url = bmp ? (bmp._url || bmp.url || '') : '';
        var cacheKey = url + '|' + frameX + ',' + frameY + ',' + frameW + ',' + frameH;
        var pts;
        if (this._contourCache.hasOwnProperty(cacheKey)) {
            pts = this._contourCache[cacheKey];
            // C5 LRU hit refresh (bounded at 64 below).
            if (this._contourCacheOrder) {
                var hitIdx = this._contourCacheOrder.indexOf(cacheKey);
                if (hitIdx >= 0 &&
                        hitIdx !== this._contourCacheOrder.length - 1) {
                    this._contourCacheOrder.splice(hitIdx, 1);
                    this._contourCacheOrder.push(cacheKey);
                }
            }
        } else {
            pts = this._traceContour(battlerSprite,
                frameX, frameY, frameW, frameH);
            if (!pts) {
                // Fallback: rectangle path around frame.
                pts = [];
                var fw = frameW, fh = frameH, x, y;
                for (x = 0; x < fw; x++) pts.push({ x: x, y: 0, nx: 0, ny: -1 });
                for (y = 0; y < fh; y++) pts.push({ x: fw, y: y, nx: 1, ny: 0 });
                for (x = fw; x > 0; x--) pts.push({ x: x, y: fh, nx: 0, ny: 1 });
                for (y = fh; y > 0; y--) pts.push({ x: 0, y: y, nx: -1, ny: 0 });
            }
            this._contourCache[cacheKey] = pts;
            // C5: bounded LRU; pooled snakes reused across many
            // battlers/sheets cannot grow this without limit.
            if (!this._contourCacheOrder) this._contourCacheOrder = [];
            this._contourCacheOrder.push(cacheKey);
            while (this._contourCacheOrder.length > 64) {
                delete this._contourCache[
                    this._contourCacheOrder.shift()];
            }
        }
        this._lastContourBmp = bmp;
        this._lastContourX = frameX;
        this._lastContourY = frameY;
        this._lastContourW = frameW;
        this._lastContourH = frameH;
        this._lastContourPts = pts;
        return pts;
    };

    Sprite_BattlerEdgeSnake.prototype._drawSingleSnake = function(ctx, pts, headIndex, thick) {
        var perim = pts.length;
        var len = Math.max(1, Math.min(this._snakeLength || CFG.contourSnakeLength, Math.floor(perim * 0.45)));
        var pad = this._pad || 0;
        var headRgb = this._headRgb || COLORS.yellow.head;
        var tailRgb = this._tailRgb || COLORS.yellow.tail;
        // C2: gradient styles depend only on head/tail/len;
        // cache the strings instead of toFixed+concat per pixel
        // per frame (two snakes share the cache). Snapshot
        // compares values, so in-place rgb mutation invalidates.
        var styles = this._snakeStyles;
        if (!styles || this._snakeStylesLen !== len ||
                this._snakeStylesHead[0] !== headRgb[0] ||
                this._snakeStylesHead[1] !== headRgb[1] ||
                this._snakeStylesHead[2] !== headRgb[2] ||
                this._snakeStylesTail[0] !== tailRgb[0] ||
                this._snakeStylesTail[1] !== tailRgb[1] ||
                this._snakeStylesTail[2] !== tailRgb[2]) {
            styles = [];
            for (var k = 0; k < len; k++) {
                var f0 = len > 1 ? (k / (len - 1)) : 0;
                var a0 = 1.0 + (0.12 - 1.0) * f0;
                styles.push('rgba(' +
                    Math.round(headRgb[0] + (tailRgb[0] - headRgb[0]) * f0) + ',' +
                    Math.round(headRgb[1] + (tailRgb[1] - headRgb[1]) * f0) + ',' +
                    Math.round(headRgb[2] + (tailRgb[2] - headRgb[2]) * f0) + ',' +
                    a0.toFixed(3) + ')');
            }
            this._snakeStyles = styles;
            this._snakeStylesLen = len;
            this._snakeStylesHead = [headRgb[0], headRgb[1], headRgb[2]];
            this._snakeStylesTail = [tailRgb[0], tailRgb[1], tailRgb[2]];
        }
        for (var s = 0; s < len; s++) {
            var idx = ((headIndex - s) % perim + perim) % perim;
            var pt = pts[idx];
            // Band flush outward from boundary: center offset by
            // normal * thick/2, rect spans [0, thick] outward.
            var cx = pt.x + pad + pt.nx * thick * 0.5;
            var cy = pt.y + pad + pt.ny * thick * 0.5;
            ctx.fillStyle = styles[s];
            ctx.fillRect(Math.round(cx - thick * 0.5), Math.round(cy - thick * 0.5), thick, thick);
        }
    };

    Sprite_BattlerEdgeSnake.prototype.updateSnake = function(battlerSprite, active, showDuringSubmenu) {
        if ((!showDuringSubmenu && this._isSubmenuOpen()) || !active || !battlerSprite || !battlerSprite.visible || battlerSprite.opacity <= 0) {
            if (this.visible) this.visible = false;
            this._snakeDrawnHead = -1;
            return;
        }
        // Scalar frame read (no object alloc per frame, C1).
        var frameX = 0, frameY = 0, frameW = 48, frameH = 48;
        var bf = battlerSprite._frame;
        if (bf && bf.width > 0 && bf.height > 0) {
            frameX = bf.x; frameY = bf.y;
            frameW = bf.width; frameH = bf.height;
        } else if (battlerSprite.bitmap &&
                battlerSprite.bitmap.isReady() &&
                battlerSprite.bitmap.width > 0 &&
                battlerSprite.bitmap.height > 0) {
            frameW = battlerSprite.bitmap.width;
            frameH = battlerSprite.bitmap.height;
        }
        this._ensureBoxSize(frameW, frameH);
        if (!this.bitmap) {
            this.visible = false;
            return;
        }
        var pts = this._getContour(battlerSprite,
            frameX, frameY, frameW, frameH);
        var perim = pts.length;
        var thick = Math.max(1, Math.round(this._snakeThickness || CFG.snakeThickness));
        this._headFrac = (this._headFrac + (this._snakeSpeed != null ? this._snakeSpeed : CFG.snakeSpeed) / perim) % 1;
        var headIndex = Math.floor(this._headFrac * perim);
        // C3/C4: snake is animated, but redraw + full-canvas dirty
        // only when the stamped image can differ: head index,
        // contour identity, thickness, or box/bitmap changed.
        if (this.visible && this._snakeDrawnHead === headIndex &&
                this._snakeDrawnPts === pts &&
                this._snakeDrawnThick === thick &&
                this._snakeDrawnBitmap === this.bitmap) {
            if (this.opacity !== 255) this.opacity = 255;
            return;
        }
        var bmp = this.bitmap;
        var ctx = bmp._context;
        bmp.clear();
        ctx.save();
        this._drawSingleSnake(ctx, pts, headIndex, thick);
        this._drawSingleSnake(ctx, pts, headIndex + Math.floor(perim * 0.5), thick);
        ctx.restore();
        bmp._setDirty();
        this._snakeDrawnHead = headIndex;
        this._snakeDrawnPts = pts;
        this._snakeDrawnThick = thick;
        this._snakeDrawnBitmap = bmp;
        if (!this.visible) this.visible = true;
        if (this.opacity !== 255) this.opacity = 255;
    };

    // ================================================================

    var snake = {
        colors: COLORS,
        palette: PALETTE,
        paletteCycle: PALETTE_CYCLE,
        resolveColors: resolveSnakeColors,
        pointAtDistance: snakePointAtDistance,
        drawRect: drawRectSnake,
        createRect: function(opts) { return new Sprite_DoctrineRectSnake(opts); },
        RectSnake: Sprite_DoctrineRectSnake,
        contourStats: function() {
            return {
                extractions: menuContourStats.extractions,
                cacheHits: menuContourStats.cacheHits,
                fallbacks: menuContourStats.fallbacks,
                cacheSize: menuContourCache.length,
                lastMs: menuContourStats.lastMs,
                maxMs: menuContourStats.maxMs,
                lastPoints: menuContourStats.lastPoints,
                lastRawPoints: menuContourStats.lastRawPoints
            };
        },
        clearMenuContourCache: function() {
            menuContourCache.length = 0;
        },
        createContour: function(opts) {
            var spr = new Sprite_BattlerEdgeSnake();
            if (opts) {
                var colors = resolveSnakeColors(opts);
                spr.setSnakeColors(rgbArr(colors.head), rgbArr(colors.tail));
                spr.setSnakeSize(opts.thickness, opts.length);
                if (opts.speed != null) spr._snakeSpeed = opts.speed;
            }
            return spr;
        },
        ContourSnake: Sprite_BattlerEdgeSnake
    };


    // ---- neon highlight ----
    // Static geometry is rendered once into one bitmap; flicker is
    // sprite opacity only. showTargets batches many contours (for
    // example every unlocked relic cell) without per-target sprites
    // or per-frame bitmap redraw/upload.
    function resolveNeonColor(value, fallback) {
        if (value == null) return fallback;
        if (typeof value === 'string') {
            var named = PALETTE[value] || value;
            var match = /^#?([0-9a-f]{6})$/i.exec(named);
            if (match) {
                var n = parseInt(match[1], 16);
                return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
            }
            var semantic = COLORS[value];
            if (semantic) return semantic.head.slice();
            return fallback;
        }
        if (Array.isArray(value)) return value.slice(0, 3);
        if (typeof value === 'object') return rgbArr(value);
        return fallback;
    }
    function Sprite_DoctrineNeonHighlight() {
        this.initialize.apply(this, arguments);
    }
    Sprite_DoctrineNeonHighlight.prototype =
        Object.create(Sprite.prototype);
    Sprite_DoctrineNeonHighlight.prototype.constructor =
        Sprite_DoctrineNeonHighlight;
    Sprite_DoctrineNeonHighlight.prototype.initialize = function(opts) {
        Sprite.prototype.initialize.call(this);
        this._opts = opts || {};
        this._signature = null;
        this._flickerFrame = 0;
        this._contourKey = null;
        this._contourPath = null;
        this._singleEntry = { x: 0, y: 0, w: 0, h: 0, target: null };
        this._singleEntryArr = [this._singleEntry];
        this._preparedScratch = [];
        this.visible = false;
    };
    Sprite_DoctrineNeonHighlight.prototype.setColor = function(color) {
        if (this._opts.color === color) return;
        this._opts.color = color;
        this._signature = null;
        this._lastSinglePath = undefined;
    };
    Sprite_DoctrineNeonHighlight.prototype.hide = function() {
        if (this.visible) this.visible = false;
        this._signature = null;
        this._rectCacheW = null;
        this._lastSinglePath = undefined;
    };
    Sprite_DoctrineNeonHighlight.prototype.destroy = function(options) {
        disposeOwnedBitmap(this.bitmap);
        this.bitmap = null;
        if (Sprite.prototype.destroy) {
            return Sprite.prototype.destroy.call(this, options);
        }
    };
    Sprite_DoctrineNeonHighlight.prototype.showRect =
            function(x, y, w, h, target) {
        // C3: targetless rect with unchanged geometry/colors is
        // already rendered; skip entry alloc + bitmap redraw.
        // Target contours reuse a scratch entry and early-exit
        // when the cached contour path and geometry match.
        if (!target && this.visible && this.bitmap &&
                this._rectCacheX === x && this._rectCacheY === y &&
                this._rectCacheW === w && this._rectCacheH === h &&
                this._rectCacheColor === this._opts.color &&
                this._rectCacheCore === this._opts.coreColor &&
                this._rectCacheThick === this._opts.thickness) {
            return;
        }
        this._rectCacheX = x; this._rectCacheY = y;
        this._rectCacheW = w; this._rectCacheH = h;
        this._rectCacheColor = this._opts.color;
        this._rectCacheCore = this._opts.coreColor;
        this._rectCacheThick = this._opts.thickness;
        var se = this._singleEntry;
        se.x = x; se.y = y; se.w = w; se.h = h; se.target = target || null;
        this.showTargets(this._singleEntryArr, null);
    };
    Sprite_DoctrineNeonHighlight.prototype._traceEntry =
            function(ctx, entry, originX, originY) {
        var x = entry.x - originX;
        var y = entry.y - originY;
        var w = Math.max(1, entry.w);
        var h = Math.max(1, entry.h);
        ctx.beginPath();
        if (entry.points && entry.points.length > 2) {
            for (var pi = 0; pi < entry.points.length; pi++) {
                var point = entry.points[pi];
                var px2 = point.x - originX;
                var py2 = point.y - originY;
                if (pi === 0) ctx.moveTo(px2, py2);
                else ctx.lineTo(px2, py2);
            }
            ctx.closePath();
        } else if (entry.path && entry.path.count > 2) {
            var path = entry.path;
            var step = Math.max(1, Math.ceil(path.count /
                Math.max(8, path.perimeter / 4)));
            for (var i = 0; i < path.count; i += step) {
                var nx = path.nx[i], ny = path.ny[i];
                var nl = Math.sqrt(nx * nx + ny * ny);
                if (nl > 0.0001) { nx /= nl; ny /= nl; }
                var px = x + path.x[i] * w + nx * 0.5;
                var py = y + path.y[i] * h + ny * 0.5;
                if (i === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
            }
            ctx.closePath();
        } else {
            // Center the stroke on the visible rectangular border.
            ctx.rect(x + 0.5, y + 0.5, Math.max(1, w - 1),
                Math.max(1, h - 1));
        }
    };
    Sprite_DoctrineNeonHighlight.prototype.showTargets =
            function(entries, signature) {
        entries = entries || [];
        if (!entries.length) {
            this.hide();
            return;
        }
        if (signature != null && signature === this._signature &&
                this.visible && this.bitmap) {
            return;
        }
        var pad = 5;
        var minX = Infinity, minY = Infinity;
        var maxX = -Infinity, maxY = -Infinity;
        var prepared = this._preparedScratch;
        prepared.length = 0;
        for (var i = 0; i < entries.length; i++) {
            var e = entries[i];
            if (!e || !(e.w > 0) || !(e.h > 0)) continue;
            var path = e.target ? getMenuContour(this, e.target,
                Math.max(12, Math.round(e.w)),
                Math.max(12, Math.round(e.h))) : null;
            var item = prepared[prepared.length];
            if (!item) {
                item = { x: e.x, y: e.y, w: e.w, h: e.h,
                    points: e.points || null, path: path };
            } else {
                item.x = e.x; item.y = e.y; item.w = e.w; item.h = e.h;
                item.points = e.points || null; item.path = path;
            }
            prepared.push(item);
            minX = Math.min(minX, e.x);
            minY = Math.min(minY, e.y);
            maxX = Math.max(maxX, e.x + e.w);
            maxY = Math.max(maxY, e.y + e.h);
        }
        if (!prepared.length) {
            this.hide();
            return;
        }
        // C3: single-target contour fast-exit when cached path,
        // geometry, and style are unchanged (signature == null).
        if (prepared.length === 1 && !prepared[0].points) {
            var s0 = prepared[0];
            if (this.visible && this.bitmap &&
                    this._lastSinglePath === s0.path &&
                    this._lastSingleX === s0.x &&
                    this._lastSingleY === s0.y &&
                    this._lastSingleW === s0.w &&
                    this._lastSingleH === s0.h &&
                    this._lastSingleColor === this._opts.color &&
                    this._lastSingleCore === this._opts.coreColor &&
                    this._lastSingleThick === this._opts.thickness) {
                return;
            }
            this._lastSinglePath = s0.path;
            this._lastSingleX = s0.x; this._lastSingleY = s0.y;
            this._lastSingleW = s0.w; this._lastSingleH = s0.h;
            this._lastSingleColor = this._opts.color;
            this._lastSingleCore = this._opts.coreColor;
            this._lastSingleThick = this._opts.thickness;
        } else {
            this._lastSinglePath = undefined;
        }
        var bw = Math.max(1, Math.ceil(maxX - minX) + pad * 2);
        var bh = Math.max(1, Math.ceil(maxY - minY) + pad * 2);
        if (!this.bitmap || this.bitmap.width !== bw ||
                this.bitmap.height !== bh) {
            var oldNeonBmp = this.bitmap;
            this.bitmap = new Bitmap(bw, bh);
            disposeOwnedBitmap(oldNeonBmp);
        }
        var bmp = this.bitmap;
        bmp.clear();
        var ctx = bmp._context;
        var border = resolveNeonColor(this._opts.color,
            [255, 205, 117]);
        var core = resolveNeonColor(this._opts.coreColor,
            [244, 244, 244]);
        var thickness = Math.max(2, this._opts.thickness || 4);
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        var passes = [
            { width: thickness + 5, color: border, alpha: 0.20 },
            { width: thickness + 2, color: border, alpha: 0.38 },
            { width: thickness, color: border, alpha: 0.96 },
            { width: Math.max(1, thickness - 2), color: core,
                alpha: 1 }
        ];
        for (var p = 0; p < passes.length; p++) {
            ctx.lineWidth = passes[p].width;
            ctx.strokeStyle = rgba(passes[p].color, passes[p].alpha);
            for (var j = 0; j < prepared.length; j++) {
                this._traceEntry(ctx, prepared[j],
                    minX - pad, minY - pad);
                ctx.stroke();
            }
        }
        ctx.restore();
        bmp._setDirty();
        this.setFrame(0, 0, bw, bh);
        this.x = Math.round(minX - pad);
        this.y = Math.round(minY - pad);
        this.visible = true;
        this._signature = signature;
    };
    Sprite_DoctrineNeonHighlight.prototype.update = function() {
        updateForeignChildren(this);
        if (!this.visible) return;
        this._flickerFrame++;
        if (this._opts.flicker === false) {
            if (this.opacity !== 255) this.opacity = 255;
            return;
        }
        // Slight irregular neon breathing/flicker; scalar only.
        var f = this._flickerFrame;
        var level = 0.94 + Math.sin(f * 0.31) * 0.025 +
            Math.sin(f * 1.73 + 1.7) * 0.018 +
            ((f % 47) === 0 ? -0.055 : 0);
        var nextOpacity = Math.round(255 * clamp(level, 0.86, 1));
        if (this.opacity !== nextOpacity) this.opacity = nextOpacity;
    };
    var highlight = {
        create: function(opts) {
            return new Sprite_DoctrineNeonHighlight(opts);
        },
        NeonHighlight: Sprite_DoctrineNeonHighlight
    };

    // ---- tooltip ----
    function Sprite_DoctrineTooltip() { this.initialize.apply(this, arguments); }
    Sprite_DoctrineTooltip.prototype = Object.create(Sprite.prototype);
    Sprite_DoctrineTooltip.prototype.constructor = Sprite_DoctrineTooltip;
    Sprite_DoctrineTooltip.prototype.initialize = function(opts) {
        Sprite.prototype.initialize.call(this);
        this._opts = opts || {};
        this._text = '';
        this._hoverKey = null;
        this._hoverFrames = 0;
        this._hoverStartMs = 0;
        this.visible = false;
    };
    Sprite_DoctrineTooltip.prototype.hide = function() {
        if (!this.visible && this._hoverKey === null &&
                this._hoverFrames === 0) return;
        this.visible = false;
        this._hoverKey = null;
        this._hoverFrames = 0;
    };
    Sprite_DoctrineTooltip.prototype.reset = Sprite_DoctrineTooltip.prototype.hide;
    Sprite_DoctrineTooltip.prototype.destroy = function(options) {
        disposeOwnedBitmap(this.bitmap);
        this.bitmap = null;
        if (Sprite.prototype.destroy) {
            return Sprite.prototype.destroy.call(this, options);
        }
    };
    // Call each frame with hovered key+text (null key hides). Returns visible.
    Sprite_DoctrineTooltip.prototype.updateHover = function(key, str, px, py) {
        if (key == null || !str) { this.hide(); return false; }
        if (key !== this._hoverKey) {
            this._hoverKey = key;
            this._hoverFrames = 0;
            this._hoverStartMs = nowMs();
            this.visible = false;
        } else {
            this._hoverFrames++;
        }
        var delay = this._opts.delay != null ? this._opts.delay : CFG.tooltipDelay;
        if (this._hoverFrames >= delay ||
                (this._hoverFrames > 0 &&
                 nowMs() - this._hoverStartMs >= delay * 1000 / 60)) {
            this.show(str, px, py);
            return true;
        }
        return false;
    };
    Sprite_DoctrineTooltip.prototype.show = function(str, px, py) {
        var fontSize = this._opts.fontSize || CFG.tooltipFontSize;
        var padX = 8;
        // C2/C3: updateHover calls show every frame with the
        // same text; reuse split/width/box when text and the
        // style opts that affect them are unchanged. Position
        // still tracks the pointer every call.
        var text = String(str);
        if (this.bitmap && this._shownText === text &&
                this._shownFontSize === fontSize &&
                this._shownBorder === this._opts.border &&
                this._shownColor === this._opts.color) {
            var cachedOx = this._opts.offsetX != null ? this._opts.offsetX : 12;
            var cachedOy = this._opts.offsetY != null ?
                this._opts.offsetY - (this._boxH - (fontSize + 8)) :
                -this._boxH - 8;
            var nx = clamp(Math.round(px + cachedOx), 8,
                Graphics.width - this._boxW - 8);
            var ny = clamp(Math.round(py + cachedOy), 8,
                Graphics.height - this._boxH - 8);
            if (this.x !== nx) this.x = nx;
            if (this.y !== ny) this.y = ny;
            if (!this.visible) this.visible = true;
            return;
        }
        // Multiline: '\n' splits lines; box grows upward from
        // the single-line anchor so the bottom edge (and cursor
        // clearance) is unchanged. Single-line geometry is
        // byte-identical to the previous box.
        var lines = String(str).split('\n');
        var lineH = fontSize + 4;
        var boxH = fontSize + 8 + (lines.length - 1) * lineH;
        var textW = 0;
        for (var li = 0; li < lines.length; li++) {
            textW = Math.max(textW,
                dogicaTextWidth(lines[li], fontSize));
        }
        var boxW = Math.round(textW + padX * 2);
        if (!this.bitmap || this.bitmap.width !== boxW || this.bitmap.height !== boxH) {
            var oldTipBmp = this.bitmap;
            this.bitmap = new Bitmap(boxW, boxH);
            disposeOwnedBitmap(oldTipBmp);
            this._shownText = null;
        }
        // updateHover calls show every frame; redraw only when
        // the text changes, repositioning is free (S24).
        this._boxW = boxW;
        this._boxH = boxH;
        var styleChanged = this._shownFontSize !== fontSize ||
            this._shownBorder !== this._opts.border ||
            this._shownColor !== this._opts.color;
        this._shownFontSize = fontSize;
        this._shownBorder = this._opts.border;
        this._shownColor = this._opts.color;
        if (this._shownText !== text || styleChanged) {
            this._shownText = text;
            var bmp = this.bitmap, ctx = bmp._context;
            bmp.clear();
            ctx.save();
            ctx.fillStyle = 'rgba(38,43,68,0.94)';
            ctx.fillRect(0, 0, boxW, boxH);
            ctx.strokeStyle = this._opts.border || PALETTE.yellow;
            ctx.lineWidth = 1;
            ctx.strokeRect(0.5, 0.5, boxW - 1, boxH - 1);
            ctx.restore();
            bmp.fontSize = fontSize;
            bmp.textColor = this._opts.color || PALETTE.white;
            bmp.outlineColor = 'rgba(38,43,68,0.92)';
            bmp.outlineWidth = 2;
            for (var di = 0; di < lines.length; di++) {
                bmp.drawText(lines[di], padX, 2 + di * lineH,
                    textW + 2, fontSize + 8, 'left');
            }
            bmp._setDirty();
        }
        var ox = this._opts.offsetX != null ? this._opts.offsetX : 12;
        var oy = this._opts.offsetY != null ?
            this._opts.offsetY - (boxH - (fontSize + 8)) : -boxH - 8;
        this.x = clamp(Math.round(px + ox), 8, Graphics.width - boxW - 8);
        this.y = clamp(Math.round(py + oy), 8, Graphics.height - boxH - 8);
        this.visible = true;
    };
    var tooltip = {
        create: function(opts) { return new Sprite_DoctrineTooltip(opts); },
        Tooltip: Sprite_DoctrineTooltip
    };

    // ---- dim / overlay ----
    function Sprite_DoctrineDim() { this.initialize.apply(this, arguments); }
    Sprite_DoctrineDim.prototype = Object.create(Sprite.prototype);
    Sprite_DoctrineDim.prototype.constructor = Sprite_DoctrineDim;
    Sprite_DoctrineDim.prototype.initialize = function(opts) {
        Sprite.prototype.initialize.call(this);
        opts = opts || {};
        this.bitmap = gauge.solid(opts.color || PALETTE.ink);
        this.scale.x = Graphics.width;
        this.scale.y = Graphics.height;
        this.opacity = opts.opacity != null ? opts.opacity : 0;
        this._startOpacity = this.opacity;
        this._targetOpacity = this.opacity;
        this._fadeDuration = opts.duration != null ?
            Math.max(1, Math.round(opts.duration)) : CFG.standard;
        this._fadeFrame = this._fadeDuration;
    };
    Sprite_DoctrineDim.prototype.setTarget = function(opacity, instant) {
        var next = clamp(Math.round(opacity), 0, 255);
        if (instant) {
            this._startOpacity = next;
            this._targetOpacity = next;
            this._fadeFrame = this._fadeDuration;
            if (this.opacity !== next) this.opacity = next;
            var ivis = next > 0;
            if (this.visible !== ivis) this.visible = ivis;
            return;
        }
        if (this._targetOpacity !== next) {
            this._startOpacity = this.opacity;
            this._targetOpacity = next;
            this._fadeFrame = 0;
        }
    };
    Sprite_DoctrineDim.prototype.update = function() {
        updateForeignChildren(this);
        if (this.opacity !== this._targetOpacity) {
            this._fadeFrame++;
            var t = clamp01(this._fadeFrame / this._fadeDuration);
            // S1/S20: ease-out on fade in, ease-in on fade out.
            var eased = this._targetOpacity > this._startOpacity ?
                motion.easeOutCubic(t) : motion.easeInCubic(t);
            var next = t >= 1 ? this._targetOpacity :
                Math.round(this._startOpacity +
                    (this._targetOpacity - this._startOpacity) * eased);
            if (this.opacity !== next) this.opacity = next;
        }
        var vis = this.opacity > 0;
        if (this.visible !== vis) this.visible = vis;
    };
    var dim = {
        create: function(opts) { return new Sprite_DoctrineDim(opts); },
        Dim: Sprite_DoctrineDim
    };

    // ---- sparkle factory ----
    var sparkle = {
        bitmap: function(size, color) {
            return diamond.bitmap(size || 12, color || PALETTE.yellow, true, 'rgba(38,43,68,0)');
        },
        create: function(opts) {
            opts = opts || {};
            var spr = new Sprite(sparkle.bitmap(opts.size || 12, opts.color));
            spr.anchor.x = 0.5; spr.anchor.y = 0.5;
            spr._sparklePhase = Math.random() * Math.PI * 2;
            spr._sparkleSpeed = opts.speed || 0.08;
            spr.update = function() {
                updateForeignChildren(this);
                this._sparklePhase += this._sparkleSpeed;
                var wave = Math.sin(this._sparklePhase);
                var s = 0.7 + 0.3 * wave;
                if (this.scale.x !== s) this.scale.x = s;
                if (this.scale.y !== s) this.scale.y = s;
                var op = Math.round(150 + 105 * wave);
                if (this.opacity !== op) this.opacity = op;
            };
            return spr;
        }
    };

    // ---- button (S6/S7/S9/S22 canonical) ----
    var BTN_SHEET = 'button', BTN_DIR = 'img/shared/';
    var BTN_LEFT_W = 12, BTN_MID_W = 17, BTN_RIGHT_W = 12;
    var BTN_SRC_H = 36, BTN_RENDER_H = 36, BTN_FONT_SIZE = 15;
    var BTN_MIN_INNER = 24, BTN_PAD_X = 2;
    // S22 canonical width: repeated-middle three-slice at uniform
    // scaleY. Single source; consumers must not copy this formula.
    function buttonWidth(label, fontSize) {
        var textW = dogicaTextWidth(label || '', fontSize || BTN_FONT_SIZE);
        var scaleY = BTN_RENDER_H / BTN_SRC_H;
        var inner = Math.max(BTN_MIN_INNER, textW + BTN_PAD_X * 2);
        var repeats = Math.max(1, Math.ceil(inner / (BTN_MID_W * scaleY)));
        return Math.round(BTN_LEFT_W * scaleY) +
            repeats * Math.round(BTN_MID_W * scaleY) +
            Math.round(BTN_RIGHT_W * scaleY);
    }
    function Sprite_DoctrineButton() { this.initialize.apply(this, arguments); }
    Sprite_DoctrineButton.prototype = Object.create(Sprite.prototype);
    Sprite_DoctrineButton.prototype.constructor = Sprite_DoctrineButton;
    Sprite_DoctrineButton.prototype.initialize = function(opts) {
        Sprite.prototype.initialize.call(this);
        opts = opts || {};
        this._opts = opts;
        this._label = opts.label || '';
        this._baseX = 0; this._baseY = 0; this._posY = 0;
        this._hovered = false; this._pressed = false; this._enabled = true;
        this._pressFrames = 0;
        this._destroyed = false;
        // S22: canonical sheet by default; opts.sheet === null opts out.
        this._sheet = opts.sheet === null ? null :
            loadSkin(opts.dir || BTN_DIR, opts.sheet || BTN_SHEET);
        if (this._sheet && this._sheet.addLoadListener) {
            var self = this;
            this._sheet.addLoadListener(function() {
                if (!self._destroyed) self._redraw();
            });
        }
        this._redraw();
    };
    Sprite_DoctrineButton.prototype.destroy = function(options) {
        this._destroyed = true;
        disposeOwnedBitmap(this.bitmap);
        this.bitmap = null;
        if (Sprite.prototype.destroy) {
            return Sprite.prototype.destroy.call(this, options);
        }
    };
    Sprite_DoctrineButton.prototype.setBasePos = function(x, y) {
        this._baseX = x; this._baseY = y; this._posY = y;
        if (this.x !== x) this.x = x;
        if (this.y !== y) this.y = y;
    };
    Sprite_DoctrineButton.prototype.setLabel = function(label) {
        if (this._label === label && this.bitmap) return;
        this._label = label; this._redraw();
    };
    Sprite_DoctrineButton.prototype.setEnabled = function(enabled) {
        var next = !!enabled;
        if (this._enabled === next && this._enabledApplied) return;
        this._enabled = next;
        this._enabledApplied = true;
        state.apply(this, next ? 'normal' : 'disabled');
        state.setTone(this, (this._hovered && next) ? 13 : 0);
    };
    Sprite_DoctrineButton.prototype._redraw = function() {
        var o = this._opts;
        var fontSize = o.fontSize || BTN_FONT_SIZE;
        var w = o.width || buttonWidth(this._label, fontSize);
        var h = o.height || BTN_RENDER_H; // S22 canonical
        this._btnW = w; this._btnH = h;
        if (!this.bitmap || this.bitmap.width !== w || this.bitmap.height !== h) {
            var oldBtnBmp = this.bitmap;
            this.bitmap = new Bitmap(w, h);
            disposeOwnedBitmap(oldBtnBmp);
        }
        var bmp = this.bitmap;
        bmp.clear();
        if (this._sheet && this._sheet.isReady && this._sheet.isReady() &&
                this._sheet.width > 0) {
            drawThreeSlice(bmp, this._sheet, 0, 0, w, h,
                o.leftW || BTN_LEFT_W, o.midW || BTN_MID_W,
                o.rightW || BTN_RIGHT_W, o.srcH || BTN_SRC_H);
        } else {
            var ctx = bmp._context;
            ctx.save();
            ctx.fillStyle = 'rgba(41,54,111,0.95)';
            ctx.fillRect(0, 0, w, h);
            ctx.strokeStyle = 'rgba(244,244,244,0.8)';
            ctx.lineWidth = 2;
            ctx.strokeRect(1, 1, w - 2, h - 2);
            ctx.restore();
        }
        bmp.fontSize = fontSize;
        bmp.textColor = o.color || '#f4f4f4';
        bmp.outlineColor = 'rgba(38,43,68,0.92)';
        bmp.outlineWidth = 3;
        // MV drawText centers glyphs inside the lineHeight box
        // (baseline = y + lineHeight - (lineHeight - fontSize*0.7)/2),
        // so the box must be the full button height at y=0; any extra
        // y offset pushes the label below center.
        bmp.drawText(this._label, 0, 0, w, h, 'center');
        var labelW = dogicaTextWidth(this._label, fontSize);
        var capH = fontSize * 0.7;
        this._labelBounds = {
            x: (w - labelW) / 2, y: (h - capH) / 2,
            width: labelW, height: capH
        };
        bmp._setDirty();
    };
    Sprite_DoctrineButton.prototype.setHovered = function(hovered) {
        var next = !!hovered;
        if (next && !this._hovered && this._enabled) audio.hover();
        if (this._hovered !== next) {
            this._hovered = next;
            state.setTone(this, (next && this._enabled) ? 13 : 0);
        }
    };
    Sprite_DoctrineButton.prototype.press = function() {
        if (!this._enabled) { audio.buzzer(); return; }
        this._pressed = true;
        this._pressFrames = CFG.fast;
        audio.press();
    };
    Sprite_DoctrineButton.prototype.release = function() { this._pressed = false; };
    Sprite_DoctrineButton.prototype.update = function() {
        updateForeignChildren(this);
        var targetY = this._baseY;
        if (this._pressed || this._pressFrames > 0) {
            targetY += CFG.pressDepth;
            if (this._pressFrames > 0) this._pressFrames--;
        } else if (this._hovered && this._enabled) {
            targetY -= CFG.hoverLift;
        }
        if (this._posY !== targetY) {
            this._posY += (targetY - this._posY) * 0.5;
            if (Math.abs(targetY - this._posY) < 0.5) this._posY = targetY;
        }
        // S13: snap rendered y to whole pixels while keeping smooth lerp state.
        var ry = Math.round(this._posY);
        if (this.y !== ry) this.y = ry;
        if (this.x !== this._baseX) this.x = this._baseX;
    };
    var button = {
        create: function(opts) { return new Sprite_DoctrineButton(opts); },
        width: buttonWidth,
        widthForLabel: buttonWidth,
        Button: Sprite_DoctrineButton
    };

    // ---- icon cell ----
    function Sprite_DoctrineIconCell() { this.initialize.apply(this, arguments); }
    Sprite_DoctrineIconCell.prototype = Object.create(Sprite.prototype);
    Sprite_DoctrineIconCell.prototype.constructor = Sprite_DoctrineIconCell;
    Sprite_DoctrineIconCell.prototype.initialize = function(opts) {
        Sprite.prototype.initialize.call(this);
        opts = opts || {};
        this._opts = opts;
        this._size = opts.size || 48;
        this._baseY = 0;
        this._hoverT = 0;
        // Cell origin is its center (anchor 0.5): plate/icon/qty are
        // centered on it so filled cells align with grid slots and
        // hover scale/lift pivot on the cell center.
        this._plate = new Sprite(skin.fallbackRect(this._size, this._size,
            opts.plateFill || 'rgba(41,54,111,0.95)',
            opts.plateStroke || 'rgba(148,176,194,0.65)'));
        this._plate.x = -this._size / 2;
        this._plate.y = -this._size / 2;
        this._plate._doctrineOwned = true;
        this.addChild(this._plate);
        this._icon = new Sprite();
        this._icon.anchor.x = 0.5; this._icon.anchor.y = 0.5;
        this._icon.x = 0; this._icon.y = 0;
        this._icon._doctrineOwned = true;
        this.addChild(this._icon);
        // Quantity badge: top-left corner, normalized with the
        // Scene_PartyMenu item preview (inset x+2, top edge, 13px
        // text box). Shared by ItemSubView and BattleEndScreen loot.
        this._qty = new Sprite(new Bitmap(this._size, 13));
        this._qty.x = -this._size / 2;
        this._qty.y = -this._size / 2;
        this._qty._doctrineOwned = true;
        this.addChild(this._qty);
        this.anchor.x = 0.5; this.anchor.y = 0.5;
    };
    Sprite_DoctrineIconCell.prototype.setIcon = function(bitmap, frame) {
        if (this._icon.bitmap !== bitmap) this._icon.bitmap = bitmap;
        if (frame) {
            var cur = this._icon._frame;
            if (!cur || cur.x !== frame.x || cur.y !== frame.y ||
                    cur.width !== frame.width ||
                    cur.height !== frame.height) {
                this._icon.setFrame(frame.x, frame.y,
                    frame.width, frame.height);
            }
        }
    };
    Sprite_DoctrineIconCell.prototype.setQuantity = function(qty) {
        // C4: same quantity = same badge; no clear/redraw/upload.
        var qtyKey = qty == null ? '' : String(qty);
        if (this._qtyKey === qtyKey) return;
        this._qtyKey = qtyKey;
        var bmp = this._qty.bitmap;
        bmp.clear();
        if (qty != null && qty !== '') {
            bmp.fontSize = 11;
            bmp.textColor = PALETTE.yellow;
            bmp.outlineColor = 'rgba(38,43,68,0.92)';
            bmp.outlineWidth = 3;
            bmp.drawText(String(qty), 2, 0, this._size - 4, 13, 'left');
        }
        bmp._setDirty();
    };
    Sprite_DoctrineIconCell.prototype.setHovered = function(hovered) {
        var next = !!hovered;
        // S9: pair hover visual feedback with audio (opt out via silent:true).
        if (next && !this._hovered && !this._opts.silent) audio.hover();
        if (this._hovered !== next) {
            this._hovered = next;
            // S7: +5% brightness tone alongside hover lift.
            var tone = next ? 13 : 0;
            state.setTone(this._plate, tone);
            state.setTone(this._icon, tone);
        }
    };
    Sprite_DoctrineIconCell.prototype.update = function() {
        updateForeignChildren(this);
        var target = this._hovered ? 1 : 0;
        var targetY = this._baseY - target * CFG.hoverLift;
        // C3: settled hover state writes nothing (many cells).
        // S13/S23: native integer scale (no settled 1.14 fractional zoom).
        if (this._hoverT === target && this.y === Math.round(targetY)) {
            return;
        }
        this._hoverT += (target - this._hoverT) * 0.35;
        if (Math.abs(target - this._hoverT) < 0.01) {
            this._hoverT = target;
        }
        var ry = Math.round(this._baseY - this._hoverT * CFG.hoverLift);
        if (this.y !== ry) this.y = ry;
    };
    // Empty-slot grid: 1px cell outlines (+ faint recessed fill) for a
    // cols x rows block, drawn under filled cells so every slot reads
    // as a cell even when empty (S10). Bitmap cached by geometry/color
    // in the bounded shared cache (S15); sprite anchor is top-left of
    // the first cell. Consumers pass their own cell geometry/pitch.
    function createCellGrid(opts) {
        opts = opts || {};
        var cols = Math.max(1, Math.round(opts.cols || 1));
        var rows = Math.max(1, Math.round(opts.rows || 1));
        var cellW = Math.max(2, Math.round(opts.cellW || opts.size || 32));
        var cellH = Math.max(2, Math.round(opts.cellH || opts.size || 32));
        var pitchX = Math.max(cellW, Math.round(opts.pitchX || cellW));
        var pitchY = Math.max(cellH, Math.round(opts.pitchY || cellH));
        var color = opts.color || GRID_LINE_COLOR;
        var fill = opts.fill !== undefined ? opts.fill : GRID_FILL_COLOR;
        var w = (cols - 1) * pitchX + cellW;
        var h = (rows - 1) * pitchY + cellH;
        var key = 'cellGrid|' + cols + 'x' + rows + '|' + cellW + 'x' +
            cellH + '|' + pitchX + 'x' + pitchY + '|' + color + '|' +
            (fill || '');
        var bmp = cachedBitmap(key, w, h, function(b, ctx) {
            for (var r = 0; r < rows; r++) {
                for (var c = 0; c < cols; c++) {
                    var x = c * pitchX, y = r * pitchY;
                    if (fill) {
                        ctx.fillStyle = fill;
                        ctx.fillRect(x, y, cellW, cellH);
                    }
                    ctx.strokeStyle = color;
                    ctx.lineWidth = 1;
                    // Half-pixel inset keeps the 1px line crisp (S13).
                    ctx.strokeRect(x + 0.5, y + 0.5, cellW - 1, cellH - 1);
                }
            }
        });
        var spr = new Sprite(bmp);
        spr._gridCols = cols;
        spr._gridRows = rows;
        return spr;
    }
    var iconCell = {
        create: function(opts) { return new Sprite_DoctrineIconCell(opts); },
        IconCell: Sprite_DoctrineIconCell,
        grid: createCellGrid,
        gridColor: GRID_LINE_COLOR,
        gridFill: GRID_FILL_COLOR
    };

    // ---- inventory cells (99 cap) ----
    // One entry per rendered cell. Party inventory only: MV
    // allItems()/numItems() count carried stock, equipped weapons
    // and armor are not in those counts. Item stacks come first in
    // allItems() order, then gold stacks after the last item cell.
    // Gold is presentation-only (selectable:false). Zero gold still
    // yields one 0 cell so the amount reads as zero, not missing.
    var INVENTORY_CELL_MAX = 99;
    function splitStackCount(count, includeZero) {
        var total = Math.max(0, Math.floor(Number(count) || 0));
        if (total <= 0) return includeZero ? [0] : [];
        var stacks = [];
        while (total > INVENTORY_CELL_MAX) {
            stacks.push(INVENTORY_CELL_MAX);
            total -= INVENTORY_CELL_MAX;
        }
        stacks.push(total);
        return stacks;
    }
    function inventoryEntries(opts) {
        opts = opts || {};
        var limit = (opts.limit != null) ?
            Math.max(0, Math.floor(Number(opts.limit) || 0)) : Infinity;
        var entries = [];
        var party = (typeof $gameParty !== 'undefined') ? $gameParty : null;
        var items = (party && party.allItems) ? party.allItems() : [];
        for (var i = 0; i < items.length && entries.length < limit; i++) {
            var item = items[i];
            if (!item || !item.name || !party.numItems) continue;
            var total = Math.max(0, Math.floor(Number(
                party.numItems(item)) || 0));
            if (total <= 0) continue;
            var stacks = splitStackCount(total, false);
            for (var s = 0; s < stacks.length &&
                    entries.length < limit; s++) {
                entries.push({
                    item: item, count: stacks[s], total: total,
                    stackIndex: s, stackCount: stacks.length,
                    gold: false, selectable: true
                });
            }
        }
        if (opts.includeGold !== false) {
            var goldTotal = (party && typeof party.gold === 'function') ?
                Math.max(0, Math.floor(Number(party.gold()) || 0)) : 0;
            var goldStacks = splitStackCount(goldTotal,
                opts.includeZeroGold !== false);
            for (var g = 0; g < goldStacks.length &&
                    entries.length < limit; g++) {
                entries.push({
                    item: { name: 'Gold', iconIndex: -1 },
                    count: goldStacks[g], total: goldTotal,
                    stackIndex: g, stackCount: goldStacks.length,
                    gold: true, selectable: false
                });
            }
        }
        return entries;
    }
    var inventory = {
        cellMax: INVENTORY_CELL_MAX,
        splitCount: splitStackCount,
        entries: inventoryEntries
    };

    // ---- coin sheet animation ----
    // coin.png: seven 32x32 frames. Settled state is frame 0. Each
    // surface owns an independent animator: frame 1 first appears
    // after 540 updates (9s at 60fps), frames advance every 8f
    // through frame 6, then frame 0 returns. The 56f play window
    // includes the frame-0 segment immediately before frame 1, so
    // the cycle is 532f frozen lead-in + 56f loop = 588f and the
    // frame-1 beat repeats every 540f.
    var COIN_FRAME_W = 32;
    var COIN_FRAME_H = 32;
    var COIN_FRAME_COUNT = 7;
    var COIN_FRAME_DUR = 8;
    var COIN_WAIT_FRAMES = 540;
    var COIN_PLAY_FRAMES = COIN_FRAME_COUNT * COIN_FRAME_DUR;
    var COIN_CYCLE_FRAMES = COIN_WAIT_FRAMES - COIN_FRAME_DUR +
        COIN_PLAY_FRAMES;
    function coinFrameAtTick(tick) {
        var t = Math.floor(Number(tick) || 0) % COIN_CYCLE_FRAMES;
        if (t < 0) t += COIN_CYCLE_FRAMES;
        var playStart = COIN_WAIT_FRAMES - COIN_FRAME_DUR;
        if (t < playStart) return 0;
        return Math.min(COIN_FRAME_COUNT - 1,
            Math.floor((t - playStart) / COIN_FRAME_DUR));
    }
    var coin = {
        frameW: COIN_FRAME_W,
        frameH: COIN_FRAME_H,
        frameCount: COIN_FRAME_COUNT,
        frameDur: COIN_FRAME_DUR,
        waitFrames: COIN_WAIT_FRAMES,
        playFrames: COIN_PLAY_FRAMES,
        cycleFrames: COIN_CYCLE_FRAMES,
        frameAtTick: coinFrameAtTick,
        createAnimator: function() { return { tick: 0, frame: 0 }; },
        resetAnimator: function(animator) {
            if (animator) { animator.tick = 0; animator.frame = 0; }
            return 0;
        },
        updateAnimator: function(animator) {
            if (!animator) return 0;
            animator.tick = ((Math.floor(Number(animator.tick) || 0) + 1) %
                COIN_CYCLE_FRAMES);
            animator.frame = coinFrameAtTick(animator.tick);
            return animator.frame;
        },
        setFrame: function(sprite, frame, displaySize) {
            if (!sprite || !sprite.bitmap || !sprite.bitmap.isReady() ||
                    sprite.bitmap.width <= 0) return false;
            var f = Math.max(0, Math.min(COIN_FRAME_COUNT - 1,
                Math.floor(Number(frame) || 0)));
            var curFrame = sprite._frame;
            if (!curFrame || curFrame.x !== f * COIN_FRAME_W ||
                    curFrame.y !== 0 ||
                    curFrame.width !== COIN_FRAME_W ||
                    curFrame.height !== COIN_FRAME_H) {
                sprite.setFrame(f * COIN_FRAME_W, 0,
                    COIN_FRAME_W, COIN_FRAME_H);
            }
            if (displaySize) {
                var sc = displaySize / COIN_FRAME_W;
                if (sprite.scale.x !== sc) sprite.scale.x = sc;
                if (sprite.scale.y !== sc) sprite.scale.y = sc;
            }
            return true;
        }
    };

    // ---- battler content anchors ----
    // Battle frames are commonly 128x128 while visible body content
    // occupies only part of that frame. Particle anchors therefore
    // resolve from cached alpha bounds, never frame size alone.
    // A 0.2% alpha-mass trim on each side rejects isolated weapon
    // tips/stray pixels without materially moving feet or head.
    var _battlerBoundsCache = {};
    var _battlerBoundsOrder = [];
    // C1: last-hit scalars (no signature object per lookup).
    var _boundsLastBmp = null;
    var _boundsLastX = 0, _boundsLastY = 0;
    var _boundsLastW = 0, _boundsLastH = 0;
    var _boundsLastOut = null;
    function battlerContentLocal(sprite, frameX, frameY, frameW, frameH) {
        var bmp = sprite && sprite.bitmap;
        if (!bmp || !bmp.isReady || !bmp.isReady() || !bmp._context) {
            return null;
        }
        var fw = Math.floor(frameW), fh = Math.floor(frameH);
        if (fw < 2 || fh < 2) return null;
        // C1/C2: last-hit identity check avoids the string key
        // for repeated anchors on the same battler frame.
        if (_boundsLastOut && _boundsLastBmp === bmp &&
                _boundsLastX === frameX && _boundsLastY === frameY &&
                _boundsLastW === fw && _boundsLastH === fh) {
            return _boundsLastOut;
        }
        var url = bmp._url || bmp.url || '';
        var key = url + '|' + frameX + ',' + frameY + ',' + fw + ',' + fh;
        if (_battlerBoundsCache.hasOwnProperty(key)) {
            var cachedOut = _battlerBoundsCache[key];
            // C5 LRU hit refresh (bounded at 128 below).
            var hitIdx = _battlerBoundsOrder.indexOf(key);
            if (hitIdx >= 0 &&
                    hitIdx !== _battlerBoundsOrder.length - 1) {
                _battlerBoundsOrder.splice(hitIdx, 1);
                _battlerBoundsOrder.push(key);
            }
            _boundsLastBmp = bmp;
            _boundsLastX = frameX; _boundsLastY = frameY;
            _boundsLastW = fw; _boundsLastH = fh;
            _boundsLastOut = cachedOut;
            return cachedOut;
        }
        var data;
        try {
            data = bmp._context.getImageData(Math.floor(frameX),
                Math.floor(frameY), fw, fh).data;
        } catch (e) { return null; }
        var cols = new Int32Array(fw), rows = new Int32Array(fh);
        var x, y, i;
        var total = 0;
        for (y = 0; y < fh; y++) {
            for (x = 0; x < fw; x++) {
                if (data[(y * fw + x) * 4 + 3] > 16) {
                    cols[x]++; rows[y]++; total++;
                }
            }
        }
        if (!total) return null;
        var trim = total * 0.002;
        function edge(counts, reverse) {
            var acc = 0;
            for (var n = 0; n < counts.length; n++) {
                i = reverse ? counts.length - 1 - n : n;
                acc += counts[i];
                if (acc > trim) return i;
            }
            return reverse ? 0 : counts.length - 1;
        }
        var left = edge(cols, false), right = edge(cols, true);
        var top = edge(rows, false), bottom = edge(rows, true);
        var out = {left:left, right:right + 1, top:top,
            bottom:bottom + 1, width:right - left + 1,
            height:bottom - top + 1, alphaPixels:total,
            occupancy:total / (fw * fh)};
        _battlerBoundsCache[key] = out;
        // C5: bounded LRU (128 frames).
        _battlerBoundsOrder.push(key);
        while (_battlerBoundsOrder.length > 128) {
            delete _battlerBoundsCache[_battlerBoundsOrder.shift()];
        }
        _boundsLastBmp = bmp;
        _boundsLastX = frameX; _boundsLastY = frameY;
        _boundsLastW = fw; _boundsLastH = fh;
        _boundsLastOut = out;
        return out;
    }
    // Optional out object: hot callers pass a scratch object and
    // read fields immediately, avoiding a result allocation per
    // anchor resolution. Without out, a fresh object is returned
    // (existing caller contract unchanged).
    function battlerBounds(sprite, out) {
        if (!sprite) return null;
        var frameX = 0, frameY = 0;
        var frameW = sprite.width || 128;
        var frameH = sprite.height || 128;
        var frame = sprite._frame;
        if (frame && frame.width > 0 && frame.height > 0) {
            frameX = frame.x; frameY = frame.y;
            frameW = frame.width; frameH = frame.height;
        }
        var local = battlerContentLocal(sprite,
            frameX, frameY, frameW, frameH);
        var localLeft = local ? local.left : 0;
        var localRight = local ? local.right : frameW;
        var localTop = local ? local.top : 0;
        var localBottom = local ? local.bottom : frameH;
        var occupancy = local ? local.occupancy : 1;
        var sx = (sprite.scale && isFinite(sprite.scale.x)) ?
            sprite.scale.x : 1;
        var sy = (sprite.scale && isFinite(sprite.scale.y)) ?
            sprite.scale.y : 1;
        var ax = (sprite.anchor && isFinite(sprite.anchor.x)) ?
            sprite.anchor.x : 0.5;
        var ay = (sprite.anchor && isFinite(sprite.anchor.y)) ?
            sprite.anchor.y : 1;
        var x1 = sprite.x + (localLeft - ax * frameW) * sx;
        var x2 = sprite.x + (localRight - ax * frameW) * sx;
        var y1 = sprite.y + (localTop - ay * frameH) * sy;
        var y2 = sprite.y + (localBottom - ay * frameH) * sy;
        var left = Math.min(x1, x2), right = Math.max(x1, x2);
        var top = Math.min(y1, y2), bottom = Math.max(y1, y2);
        var width = Math.max(1, right - left);
        var height = Math.max(1, bottom - top);
        var result = out || {};
        result.left = left;
        result.right = right;
        result.top = top;
        result.bottom = bottom;
        result.width = width;
        result.height = height;
        result.centerX = (left + right) * 0.5;
        result.centerY = (top + bottom) * 0.5;
        result.headY = top + height * 0.14;
        result.chestY = top + height * 0.42;
        result.waistY = top + height * 0.68;
        result.feetY = bottom;
        result.frameWidth = frameW;
        result.frameHeight = frameH;
        result.frameDisplayWidth = Math.abs(frameW * sx);
        result.frameDisplayHeight = Math.abs(frameH * sy);
        result.occupancy = occupancy;
        result.contentScale = Math.max(0.5, Math.min(1.35,
            Math.sqrt(width * height) / 96));
        return result;
    }
    var anchor = { battlerBounds:battlerBounds };


    window.DoctrineCore = {
        version: '1.0.2',
        config: CFG,
        colors: COLORS,
        palette: PALETTE,
        paletteCycle: PALETTE_CYCLE,
        clamp: clamp, clamp01: clamp01, nowMs: nowMs,
        rgbObj: rgbObj, rgbArr: rgbArr, rgba: rgba, mixRgb: mixRgb,
        snake: snake, highlight: highlight, tooltip: tooltip,
        gauge: gauge, skin: skin,
        text: text, motion: motion, pointer: pointer,
        cache: { make: makeCache, shared: sharedCache, bitmap: cachedBitmap },
        diamond: diamond, state: state, button: button,
        iconCell: iconCell, inventory: inventory, coin: coin, anchor: anchor,
        dim: dim, sparkle: sparkle, audio: audio
    };
    // Compatibility export for contour consumers during migration.
    window.Sprite_BattlerEdgeSnake = Sprite_BattlerEdgeSnake;
})();
