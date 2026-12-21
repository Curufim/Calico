/*:
 * @plugindesc v1.0 DoctrineCore: single-source visual primitives (snake, tooltip, gauge, skin, text, motion, pointer, cache, diamond, state, button, icon cell, dim, sparkle, audio pairing). HARD REQUIREMENT for visual consumers; load first.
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
 * @param Frame Cap
 * @type number
 * @min 0
 * @desc S15 logic/render updates per second ceiling. 0 disables.
 * @default 60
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
 * API: window.DoctrineCore.{snake,tooltip,gauge,skin,text,motion,
 * pointer,cache,diamond,state,button,iconCell,dim,sparkle,audio,
 * frameCap}. Frame Cap (default 60, 0 disables) gates logic/render
 * on >60Hz displays; input still polls every display tick.
 * Snake exemplar: DoctrineCore.snake.createRect({color:'green',
 * thickness:3,length:140,speed:3}) or {color:'red'} etc. Default
 * color is yellow. Contour: DoctrineCore.snake.createContour(opts).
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
        frameCap: Math.max(0, Math.round(num('Frame Cap', 60))),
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
    function clamp01(v) { return clamp(v, 0, 1); }
    function nowMs() {
        return (typeof performance !== 'undefined' && performance.now) ?
            performance.now() : Date.now();
    }
    function rgbObj(c) {
        if (!c) return { r: 255, g: 242, b: 92 };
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

    // Semantic palette (S14). Yellow is the default snake color.
    var COLORS = {
        yellow: { head: [255, 242, 92], tail: [255, 190, 0] },
        gold:   { head: [255, 242, 92], tail: [255, 190, 0] },
        red:    { head: [255, 96, 96],  tail: [232, 24, 24] },
        green:  { head: [96, 255, 128], tail: [0, 204, 72] },
        blue:   { head: [140, 220, 255], tail: [64, 140, 255] },
        modeEquip:   { head: [156, 245, 178], tail: [64, 190, 110] },
        modeUnlock:  { head: [255, 242, 92], tail: [255, 190, 0] }
    };
    // Empty item-cell grid line (S10/S14): muted lavender lightened from
    // the shared window-skin accents (142,78,99)/(77,71,131) over the
    // item_window purple (66,31,89) and window_main navy (17,19,67).
    // Visible against both skins, subordinate to snake/hover accents.
    var GRID_LINE_COLOR = 'rgba(186,158,214,0.40)';
    var GRID_FILL_COLOR = 'rgba(8,10,18,0.18)';
    function resolveSnakeColors(opts) {
        opts = opts || {};
        var base = COLORS[opts.color] || COLORS.yellow;
        return {
            head: opts.headRgb || opts.head || base.head,
            tail: opts.tailRgb || opts.tail || base.tail
        };
    }

    // ---- cache (S15 bounded) ----
    function makeCache(maxEntries) {
        var store = {}, order = [];
        var max = Math.max(8, maxEntries || CFG.cacheMax);
        return {
            get: function(key, factory) {
                if (store[key]) return store[key];
                var value = factory();
                store[key] = value;
                order.push(key);
                while (order.length > max) {
                    var old = order.shift();
                    delete store[old];
                }
                return value;
            },
            has: function(key) { return !!store[key]; },
            clear: function() { store = {}; order = []; },
            size: function() { return order.length; },
            max: function() { return max; }
        };
    }
    var sharedCache = makeCache(CFG.cacheMax);
    function cachedBitmap(key, w, h, draw) {
        return sharedCache.get('bmp|' + key + '|' + w + 'x' + h, function() {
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
        var icons = s.match(/\\I\[[^\]]*\]/gi);
        var iconCount = icons ? icons.length : 0;
        s = s.replace(/\\[A-Za-z](\[[^\]]*\])?/g, '');
        s = s.replace(/[̀-ͯ]/g, '');
        var count = 0;
        for (var i = 0; i < s.length; i++) {
            var code = s.charCodeAt(i);
            if (code >= 0xD800 && code <= 0xDBFF) i++;
            count++;
        }
        return count * (fontSize || 14) + iconCount * 32;
    }
    var text = {
        width: dogicaTextWidth,
        truncate: function(str, fontSize, maxW) {
            var s = String(str == null ? '' : str);
            if (dogicaTextWidth(s, fontSize) <= maxW) return s;
            while (s.length > 3 && dogicaTextWidth(s + '…', fontSize) > maxW) {
                s = s.slice(0, -1);
            }
            return s + '…';
        },
        bitmap: function(w, h, str, fontSize, color, align, outlineWidth) {
            var bmp = new Bitmap(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
            bmp.fontSize = fontSize || 14;
            bmp.textColor = color || '#ffffff';
            bmp.outlineColor = 'rgba(0,0,0,0.92)';
            bmp.outlineWidth = outlineWidth != null ? outlineWidth : 3;
            bmp.drawText(String(str || ''), 0, 0, bmp.width, bmp.height, align || 'left');
            bmp._setDirty();
            return bmp;
        },
        draw: function(bmp, str, x, y, w, h, fontSize, color, align) {
            bmp.fontSize = fontSize || 14;
            bmp.textColor = color || '#ffffff';
            bmp.outlineColor = 'rgba(0,0,0,0.92)';
            bmp.outlineWidth = 3;
            bmp.drawText(String(str || ''), x, y, w, h, align || 'left');
        }
    };

    // ---- pointer (S16) ----
    var pointerState = { x: -9999, y: -9999, inside: false, moved: false, listeners: 0 };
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
        pos: function() { return { x: pointerState.x, y: pointerState.y }; },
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
        sprite._doctrineBrightTone = value || 0;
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
            if (found) found.amount = amount;
            else owners.push({ root: root, amount: amount });
        } else if (found) {
            owners.splice(owners.indexOf(found), 1);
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
            for (var i = 0; i < prev.length; i++) setToneOwner(root, prev[i], 0);
            root._doctrineDesatTargets = null;
            root._doctrineDesatAmount = 0;
            return;
        }
        if (root._doctrineDesatAmount === amount && prev.length) return;
        var targets = [];
        collectToneTargets(root, targets);
        for (var j = 0; j < prev.length; j++) {
            if (targets.indexOf(prev[j]) < 0) setToneOwner(root, prev[j], 0);
        }
        for (var k = 0; k < targets.length; k++) {
            setToneOwner(root, targets[k], amount);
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
                ctx.strokeStyle = stroke || '#100e0e';
                ctx.lineWidth = 2;
                ctx.stroke();
            });
        },
        // Queue diamond with optional roman numeral, tight II/III.
        queueBitmap: function(size, numeral) {
            return cachedBitmap('queue|' + size + '|' + (numeral || ''),
                size, size, function(bmp, ctx) {
                    diamondPath(ctx, size / 2, size / 2, size / 2 - 0.5, size / 2 - 0.5);
                    ctx.fillStyle = '#eed84c';
                    ctx.fill();
                    ctx.strokeStyle = '#100e0e';
                    ctx.lineWidth = 2;
                    ctx.stroke();
                    if (numeral) {
                        bmp.fontSize = 9;
                        bmp.textColor = '#100e0e';
                        bmp.outlineWidth = 0;
                        var w = numeral.length <= 1 ? 9 : numeral.length * 4 + 5;
                        bmp.drawText(numeral, (size - w) / 2, size / 2 - 6, w, 12, 'center');
                    }
                });
        }
    };

    // ---- gauge ----
    var GAUGE_PALETTES = {
        hp: ['#ff6b72', '#f23a42', '#621618'],
        mp: ['#8cecff', '#37cbe7', '#18515c'],
        action: ['#fff3a1', '#eed84c', '#8a7414'],
        haste: ['#ffd09a', '#ff8a2a', '#8a3d08'],
        slow: ['#e2c6ff', '#a45cff', '#4b2382'],
        exp: ['#ffffff', '#f2f2f2', '#8a8a8a'],
        tp: ['#fff6b8', '#f2b01e', '#7a4806'],
        boss: ['#ff9a8a', '#e83a2a', '#5c1410']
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
        ctx.fillStyle = opts.track || '#100e0e';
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
                ctx.fillStyle = 'rgba(255,255,255,0.55)';
                ctx.fillRect(Math.round(opts.shineX), 0, 3, h);
            }
            if (opts.rainbow) {
                var hue = opts.hue || 0;
                ctx.strokeStyle = 'hsl(' + (hue % 360) + ',90%,65%)';
                ctx.lineWidth = 2;
                gaugePolygon(ctx, 1, 1, w - 2, h - 2, skew);
                ctx.stroke();
            }
        }
        if (opts.ticks) {
            ctx.fillStyle = 'rgba(0,0,0,0.72)';
            opts.ticks.forEach(function(r) {
                ctx.fillRect(Math.round(w * r), 1, 1, h - 2);
            });
        }
        ctx.restore();
        ctx.save();
        gaugePolygon(ctx, 0.5, 0.5, w - 1, h - 1, skew);
        ctx.strokeStyle = opts.outline || '#493d34';
        ctx.lineWidth = 2;
        ctx.stroke();
        gaugePolygon(ctx, 1.5, 1.5, w - 3, h - 3, Math.max(0, skew - 1));
        ctx.strokeStyle = 'rgba(0,0,0,0.9)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
        bmp._setDirty();
        return bmp;
    }
    var gauge = {
        palettes: GAUGE_PALETTES,
        polygon: gaugePolygon,
        draw: drawGaugeInto,
        bitmap: function(w, h, opts) {
            return drawGaugeInto(new Bitmap(Math.max(1, w), Math.max(1, h)), opts);
        },
        // Cached full/empty plate in BattleUI language.
        plate: function(kind, w, h, filled, palette) {
            var pal = palette || GAUGE_PALETTES[kind] || GAUGE_PALETTES.hp;
            return cachedBitmap('gaugePlate|' + kind + '|' + w + 'x' + h + '|' +
                filled + '|' + pal.join(','), w, h, function(bmp) {
                    drawGaugeInto(bmp, { kind: kind, palette: pal,
                                         ratio: filled ? 1 : 0 });
                });
        },
        cap: function(h) {
            return cachedBitmap('gaugeCap|' + h, 9, h, function(bmp, ctx) {
                ctx.beginPath();
                ctx.moveTo(4, 0); ctx.lineTo(8, 0);
                ctx.lineTo(4, h - 1); ctx.lineTo(0, h - 1);
                ctx.closePath();
                ctx.fillStyle = '#100e0e'; ctx.fill();
                ctx.strokeStyle = '#6b5847'; ctx.lineWidth = 2; ctx.stroke();
            });
        },
        ticks: function(w, h, ratios) {
            return cachedBitmap('gaugeTicks|' + w + 'x' + h + '|' +
                (ratios || []).join(','), w, h, function(bmp, ctx) {
                    (ratios || []).forEach(function(r) {
                        var x = Math.round(w * r);
                        ctx.fillStyle = 'rgba(0,0,0,0.72)';
                        ctx.fillRect(x, 1, 1, h - 2);
                        ctx.fillStyle = 'rgba(255,255,255,0.35)';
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
        actionFill: function(bmp, fillW, palette, isFull) {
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
            ctx.strokeStyle = '#493d34'; ctx.lineWidth = 2; ctx.stroke();
            ctx.strokeStyle = 'rgba(0,0,0,0.9)'; ctx.lineWidth = 1; ctx.stroke();
            ctx.restore();
            bmp._setDirty();
            return tipX;
        }
    };

    // ---- skin (nine/three slice) ----
    var skinCache = makeCache(CFG.cacheMax);
    function loadSkin(dir, name) {
        if (!name) return null;
        return skinCache.get('skin|' + dir + '|' + name, function() {
            return ImageManager.loadBitmap(dir, name, 0, true);
        });
    }
    function fallbackSkin(kind, size) {
        size = size || 96;
        return cachedBitmap('skinFallback|' + kind + '|' + size, size, size,
            function(bmp, ctx) {
                var fills = {
                    status: ['rgba(18,24,38,0.92)', 'rgba(120,165,235,0.75)'],
                    grid: ['rgba(14,24,34,0.92)', 'rgba(92,214,152,0.75)'],
                    item: ['rgba(15,19,30,0.92)', 'rgba(180,195,220,0.65)']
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
        this._dir = dir || 'img/battle/';
        this._sheetName = sheetName;
        this._fallbackKind = opts.fallbackKind || 'item';
        this._corner = opts.corner || 32;
        this._srcBmp = loadSkin(this._dir, sheetName);
        this._winW = opts.width || 128;
        this._winH = opts.height || 96;
        this._parts = [];
        for (var i = 0; i < 9; i++) {
            var sp = new Sprite();
            this._parts.push(sp);
            this.addChild(sp);
        }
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
    Sprite_DoctrineNineSlice.prototype._layout = function() {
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
        Sprite.prototype.update.call(this);
        if (this._dirty || (this._srcBmp && this._srcBmp.isReady &&
                this._srcBmp.isReady() && !this._srcReady)) {
            this._srcReady = true;
            this._layout();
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
        var midDstW = Math.max(1, w - leftW - rightW);
        var repeats = Math.max(1, Math.round(midDstW / midW));
        var tileW = midDstW / repeats;
        for (var i = 0; i < repeats; i++) {
            bmp.blt(src, leftW, 0, midW, sh, x + leftW + i * tileW, y, tileW, h);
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
    function drawRectSnake(ctx, w, h, headDist, opts) {
        opts = opts || {};
        var thick = Math.max(1, Math.round(opts.thickness || CFG.snakeThickness));
        var length = opts.length || CFG.rectSnakeLength;
        var colors = resolveSnakeColors(opts);
        var perim = 2 * (w + h) - 4 * thick;
        var len = Math.max(1, Math.min(length, Math.floor(perim * 0.45)));
        var count = opts.count || 2;
        for (var s = 0; s < count; s++) {
            var start = headDist + perim * s / count;
            for (var i = 0; i < len; i++) {
                var frac = i / len;
                var pt = snakePointAtDistance(start - i, w, h, thick);
                var col = mixRgb(colors.head, colors.tail, frac);
                ctx.fillStyle = rgba(col, 1 - frac * 0.86);
                ctx.fillRect(Math.round(pt.x), Math.round(pt.y), thick, thick);
            }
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
        this.visible = false;
    };
    Sprite_DoctrineRectSnake.prototype.setOptions = function(opts) {
        var o = this._opts;
        for (var k in opts) o[k] = opts[k];
    };
    Sprite_DoctrineRectSnake.prototype.setColors = function(head, tail) {
        this._opts.headRgb = head; this._opts.tailRgb = tail;
    };
    Sprite_DoctrineRectSnake.prototype.setColor = function(name) {
        this._opts.color = name;
        delete this._opts.headRgb; delete this._opts.tailRgb;
    };
    Sprite_DoctrineRectSnake.prototype.setSize = function(thickness, length) {
        if (thickness) this._opts.thickness = thickness;
        if (length) this._opts.length = length;
    };
    Sprite_DoctrineRectSnake.prototype.resetTrail = function() { this._headDist = 0; };
    // Place over rect (x,y,w,h) in parent space; pad expands outward.
    Sprite_DoctrineRectSnake.prototype.showRect = function(x, y, w, h, snap) {
        var pad = this._opts.pad || 0;
        var tx = x - pad, ty = y - pad;
        var tw = Math.max(12, Math.round(w + pad * 2));
        var th = Math.max(12, Math.round(h + pad * 2));
        if (snap || !this.visible) {
            this.x = tx; this.y = ty; this._rectW = tw; this._rectH = th;
        } else {
            this.x += (tx - this.x) * this._glide;
            this.y += (ty - this.y) * this._glide;
            this._rectW += (tw - this._rectW) * this._glide;
            this._rectH += (th - this._rectH) * this._glide;
        }
        this._targetX = tx; this._targetY = ty;
        this.visible = true;
        this._redraw();
    };
    Sprite_DoctrineRectSnake.prototype.hide = function() { this.visible = false; };
    Sprite_DoctrineRectSnake.prototype._redraw = function() {
        var bw = Math.max(12, Math.round(this._rectW));
        var bh = Math.max(12, Math.round(this._rectH));
        if (!this.bitmap || this.bitmap.width !== bw || this.bitmap.height !== bh) {
            this.bitmap = sharedCache.get('snakeBmp|' + bw + 'x' + bh, function() {
                return new Bitmap(bw, bh);
            });
        }
        var bmp = this.bitmap;
        bmp.clear();
        var speed = this._opts.speed != null ? this._opts.speed : CFG.snakeSpeed;
        var thick = Math.max(1, Math.round(this._opts.thickness || CFG.snakeThickness));
        var perim = 2 * (bw + bh) - 4 * thick;
        this._headDist = (this._headDist + speed) % Math.max(1, perim);
        drawRectSnake(bmp._context, bw, bh, this._headDist, this._opts);
        bmp._setDirty();
    };
    Sprite_DoctrineRectSnake.prototype.update = function() {
        Sprite.prototype.update.call(this);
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
        this.visible = false;
        this.opacity = 255;
    };

    Sprite_BattlerEdgeSnake.prototype.resetTrail = function() {
        this._headFrac = 0;
    };

    Sprite_BattlerEdgeSnake.prototype.setSnakeColors = function(headRgb, tailRgb) {
        this._headRgb = headRgb;
        this._tailRgb = tailRgb;
    };

    Sprite_BattlerEdgeSnake.prototype.setSnakeSize = function(thickness, length, speed) {
        if (speed != null) this._snakeSpeed = speed;
        this._snakeThickness = thickness || CFG.snakeThickness;
        this._snakeLength = length || CFG.contourSnakeLength;
    };

    Sprite_BattlerEdgeSnake.prototype._isSubmenuOpen = function() {
        var scene = SceneManager && SceneManager._scene;
        var sub = scene && scene._subMenuWindow;
        return !!(sub && sub.visible && (!sub.isOpen || sub.isOpen()));
    };

    Sprite_BattlerEdgeSnake.prototype._frameRect = function(battlerSprite) {
        if (battlerSprite && battlerSprite._frame &&
            battlerSprite._frame.width > 0 && battlerSprite._frame.height > 0) {
            var f = battlerSprite._frame;
            return { x: f.x, y: f.y, width: f.width, height: f.height };
        }
        if (battlerSprite && battlerSprite.bitmap && battlerSprite.bitmap.isReady() &&
            battlerSprite.bitmap.width > 0 && battlerSprite.bitmap.height > 0) {
            return { x: 0, y: 0, width: battlerSprite.bitmap.width, height: battlerSprite.bitmap.height };
        }
        return { x: 0, y: 0, width: 48, height: 48 };
    };

    Sprite_BattlerEdgeSnake.prototype._ensureBoxSize = function(frame) {
        var thick = Math.max(1, Math.round(this._snakeThickness || CFG.snakeThickness));
        var pad = thick + 1;
        var w = Math.ceil(frame.width) + pad * 2;
        var h = Math.ceil(frame.height) + pad * 2;
        this.x = -Math.ceil(frame.width * 0.5) - pad;
        this.y = -Math.ceil(frame.height) - pad;
        this._pad = pad;
        if (!this.bitmap || this._boxW !== w || this._boxH !== h) {
            this._boxW = w;
            this._boxH = h;
            // Reuse bitmaps per size: pooled target snakes alternate
            // thickness 2/3 and battler frame sizes (MAJOR-23).
            if (!this._bitmapCache) this._bitmapCache = {};
            var cacheKey = w + 'x' + h;
            if (!this._bitmapCache[cacheKey]) {
                this._bitmapCache[cacheKey] = new Bitmap(w, h);
            }
            this.bitmap = this._bitmapCache[cacheKey];
        }
    };

    // Marching squares over frame alpha. Returns resampled 1px-spaced
    // points {x, y, nx, ny} on the outer boundary, normal pointing
    // outward, coordinates in frame space. Null on failure.
    Sprite_BattlerEdgeSnake.prototype._traceContour = function(battlerSprite, frame) {
        var bmp = battlerSprite && battlerSprite.bitmap;
        if (!bmp || !bmp.isReady() || !bmp._context) return null;
        var fw = Math.floor(frame.width), fh = Math.floor(frame.height);
        if (fw < 2 || fh < 2) return null;
        var data;
        try {
            data = bmp._context.getImageData(Math.floor(frame.x), Math.floor(frame.y), fw, fh).data;
        } catch (e) { return null; }
        var W = fw + 2, H = fh + 2; // transparent padding border
        var mask = new Array(W * H);
        var i, x, y;
        for (i = 0; i < W * H; i++) mask[i] = 0;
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

    Sprite_BattlerEdgeSnake.prototype._getContour = function(battlerSprite, frame) {
        var bmp = battlerSprite && battlerSprite.bitmap;
        var url = bmp ? (bmp._url || bmp.url || '') : '';
        var cacheKey = url + '|' + frame.x + ',' + frame.y + ',' + frame.width + ',' + frame.height;
        if (this._contourCache.hasOwnProperty(cacheKey)) return this._contourCache[cacheKey];
        var pts = this._traceContour(battlerSprite, frame);
        if (!pts) {
            // Fallback: rectangle path around frame.
            pts = [];
            var fw = frame.width, fh = frame.height, x, y;
            for (x = 0; x < fw; x++) pts.push({ x: x, y: 0, nx: 0, ny: -1 });
            for (y = 0; y < fh; y++) pts.push({ x: fw, y: y, nx: 1, ny: 0 });
            for (x = fw; x > 0; x--) pts.push({ x: x, y: fh, nx: 0, ny: 1 });
            for (y = fh; y > 0; y--) pts.push({ x: 0, y: y, nx: -1, ny: 0 });
        }
        this._contourCache[cacheKey] = pts;
        return pts;
    };

    Sprite_BattlerEdgeSnake.prototype._drawSingleSnake = function(ctx, pts, headIndex, thick) {
        var perim = pts.length;
        var len = Math.max(1, Math.min(this._snakeLength || CFG.contourSnakeLength, Math.floor(perim * 0.45)));
        var pad = this._pad || 0;
        for (var s = 0; s < len; s++) {
            var frac = len > 1 ? (s / (len - 1)) : 0;
            var alpha = 1.0 + (0.12 - 1.0) * frac;
            var headRgb = this._headRgb || COLORS.yellow.head;
            var tailRgb = this._tailRgb || COLORS.yellow.tail;
            var r = Math.round(headRgb[0] + (tailRgb[0] - headRgb[0]) * frac);
            var g = Math.round(headRgb[1] + (tailRgb[1] - headRgb[1]) * frac);
            var b = Math.round(headRgb[2] + (tailRgb[2] - headRgb[2]) * frac);
            var idx = ((headIndex - s) % perim + perim) % perim;
            var pt = pts[idx];
            // Band flush outward from boundary: center offset by
            // normal * thick/2, rect spans [0, thick] outward.
            var cx = pt.x + pad + pt.nx * thick * 0.5;
            var cy = pt.y + pad + pt.ny * thick * 0.5;
            ctx.fillStyle = 'rgba(' + r + ',' + g + ',' + b + ',' + alpha.toFixed(3) + ')';
            ctx.fillRect(Math.round(cx - thick * 0.5), Math.round(cy - thick * 0.5), thick, thick);
        }
    };

    Sprite_BattlerEdgeSnake.prototype.updateSnake = function(battlerSprite, active, showDuringSubmenu) {
        if ((!showDuringSubmenu && this._isSubmenuOpen()) || !active || !battlerSprite || !battlerSprite.visible || battlerSprite.opacity <= 0) {
            this.visible = false;
            return;
        }
        var frame = this._frameRect(battlerSprite);
        this._ensureBoxSize(frame);
        if (!this.bitmap) {
            this.visible = false;
            return;
        }
        var pts = this._getContour(battlerSprite, frame);
        var perim = pts.length;
        var thick = Math.max(1, Math.round(this._snakeThickness || CFG.snakeThickness));
        this._headFrac = (this._headFrac + (this._snakeSpeed != null ? this._snakeSpeed : CFG.snakeSpeed) / perim) % 1;
        var headIndex = Math.floor(this._headFrac * perim);
        var bmp = this.bitmap;
        var ctx = bmp._context;
        bmp.clear();
        ctx.save();
        this._drawSingleSnake(ctx, pts, headIndex, thick);
        this._drawSingleSnake(ctx, pts, headIndex + Math.floor(perim * 0.5), thick);
        ctx.restore();
        bmp._setDirty();
        this.visible = true;
        this.opacity = 255;
    };

    // ================================================================

    var snake = {
        colors: COLORS,
        resolveColors: resolveSnakeColors,
        pointAtDistance: snakePointAtDistance,
        drawRect: drawRectSnake,
        createRect: function(opts) { return new Sprite_DoctrineRectSnake(opts); },
        RectSnake: Sprite_DoctrineRectSnake,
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
        this.visible = false;
        this._hoverKey = null;
        this._hoverFrames = 0;
    };
    Sprite_DoctrineTooltip.prototype.reset = Sprite_DoctrineTooltip.prototype.hide;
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
                nowMs() - this._hoverStartMs >= delay * 1000 / 60) {
            this.show(str, px, py);
            return true;
        }
        return false;
    };
    Sprite_DoctrineTooltip.prototype.show = function(str, px, py) {
        var fontSize = this._opts.fontSize || CFG.tooltipFontSize;
        var padX = 8, boxH = fontSize + 8;
        var textW = dogicaTextWidth(str, fontSize);
        var boxW = Math.round(textW + padX * 2);
        if (!this.bitmap || this.bitmap.width !== boxW || this.bitmap.height !== boxH) {
            this.bitmap = new Bitmap(boxW, boxH);
        }
        var bmp = this.bitmap, ctx = bmp._context;
        bmp.clear();
        ctx.save();
        ctx.fillStyle = 'rgba(10,12,18,0.94)';
        ctx.fillRect(0, 0, boxW, boxH);
        ctx.strokeStyle = this._opts.border || '#ffd83b';
        ctx.lineWidth = 1;
        ctx.strokeRect(0.5, 0.5, boxW - 1, boxH - 1);
        ctx.restore();
        bmp.fontSize = fontSize;
        bmp.textColor = this._opts.color || '#ffffff';
        bmp.outlineColor = 'rgba(0,0,0,0.92)';
        bmp.outlineWidth = 2;
        bmp.drawText(String(str), padX, 2, textW + 2, boxH, 'left');
        bmp._setDirty();
        var ox = this._opts.offsetX != null ? this._opts.offsetX : 12;
        var oy = this._opts.offsetY != null ? this._opts.offsetY : -boxH - 8;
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
        this.bitmap = gauge.solid(opts.color || '#000000');
        this.scale.x = Graphics.width;
        this.scale.y = Graphics.height;
        this.opacity = opts.opacity != null ? opts.opacity : 0;
        this._targetOpacity = this.opacity;
        this._fadeSpeed = opts.fadeSpeed || 14;
    };
    Sprite_DoctrineDim.prototype.setTarget = function(opacity, instant) {
        this._targetOpacity = clamp(Math.round(opacity), 0, 255);
        if (instant) this.opacity = this._targetOpacity;
    };
    Sprite_DoctrineDim.prototype.update = function() {
        Sprite.prototype.update.call(this);
        if (this.opacity !== this._targetOpacity) {
            var d = this._targetOpacity - this.opacity;
            var step = clamp(d, -this._fadeSpeed, this._fadeSpeed);
            this.opacity += step;
        }
        this.visible = this.opacity > 0;
    };
    var dim = {
        create: function(opts) { return new Sprite_DoctrineDim(opts); },
        Dim: Sprite_DoctrineDim
    };

    // ---- sparkle factory ----
    var sparkle = {
        bitmap: function(size, color) {
            return diamond.bitmap(size || 12, color || '#fff3a1', true, 'rgba(0,0,0,0)');
        },
        create: function(opts) {
            opts = opts || {};
            var spr = new Sprite(sparkle.bitmap(opts.size || 12, opts.color));
            spr.anchor.x = 0.5; spr.anchor.y = 0.5;
            spr._sparklePhase = Math.random() * Math.PI * 2;
            spr._sparkleSpeed = opts.speed || 0.08;
            spr.update = function() {
                Sprite.prototype.update.call(this);
                this._sparklePhase += this._sparkleSpeed;
                var s = 0.7 + 0.3 * Math.sin(this._sparklePhase);
                this.scale.x = s; this.scale.y = s;
                this.opacity = Math.round(150 + 105 * Math.sin(this._sparklePhase));
            };
            return spr;
        }
    };

    // ---- button (S6/S7/S9) ----
    function Sprite_DoctrineButton() { this.initialize.apply(this, arguments); }
    Sprite_DoctrineButton.prototype = Object.create(Sprite.prototype);
    Sprite_DoctrineButton.prototype.constructor = Sprite_DoctrineButton;
    Sprite_DoctrineButton.prototype.initialize = function(opts) {
        Sprite.prototype.initialize.call(this);
        opts = opts || {};
        this._opts = opts;
        this._label = opts.label || '';
        this._baseX = 0; this._baseY = 0;
        this._hovered = false; this._pressed = false; this._enabled = true;
        this._pressFrames = 0;
        this._sheet = opts.sheet ? loadSkin(opts.dir || 'img/battle/', opts.sheet) : null;
        this._redraw();
    };
    Sprite_DoctrineButton.prototype.setBasePos = function(x, y) {
        this._baseX = x; this._baseY = y;
        this.x = x; this.y = y;
    };
    Sprite_DoctrineButton.prototype.setLabel = function(label) {
        this._label = label; this._redraw();
    };
    Sprite_DoctrineButton.prototype.setEnabled = function(enabled) {
        this._enabled = !!enabled;
        state.apply(this, enabled ? 'normal' : 'disabled');
    };
    Sprite_DoctrineButton.prototype._redraw = function() {
        var o = this._opts;
        var fontSize = o.fontSize || 15;
        var w = o.width || Math.max(64, dogicaTextWidth(this._label, fontSize) + 36);
        var h = o.height || 32;
        this._btnW = w; this._btnH = h;
        if (!this.bitmap || this.bitmap.width !== w || this.bitmap.height !== h) {
            this.bitmap = new Bitmap(w, h);
        }
        var bmp = this.bitmap;
        bmp.clear();
        if (this._sheet && this._sheet.isReady && this._sheet.isReady() &&
                this._sheet.width > 0) {
            drawThreeSlice(bmp, this._sheet, 0, 0, w, h,
                o.leftW || 12, o.midW || 17, o.rightW || 12, o.srcH);
        } else {
            var ctx = bmp._context;
            ctx.save();
            ctx.fillStyle = 'rgba(28,36,54,0.95)';
            ctx.fillRect(0, 0, w, h);
            ctx.strokeStyle = 'rgba(220,230,250,0.8)';
            ctx.lineWidth = 2;
            ctx.strokeRect(1, 1, w - 2, h - 2);
            ctx.restore();
        }
        bmp.fontSize = fontSize;
        bmp.textColor = o.color || '#ffffff';
        bmp.outlineColor = 'rgba(0,0,0,0.92)';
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
        if (hovered && !this._hovered && this._enabled) audio.hover();
        this._hovered = !!hovered;
    };
    Sprite_DoctrineButton.prototype.press = function() {
        if (!this._enabled) { audio.buzzer(); return; }
        this._pressed = true;
        this._pressFrames = CFG.fast;
        audio.press();
    };
    Sprite_DoctrineButton.prototype.release = function() { this._pressed = false; };
    Sprite_DoctrineButton.prototype.update = function() {
        Sprite.prototype.update.call(this);
        var targetY = this._baseY;
        if (this._pressed || this._pressFrames > 0) {
            targetY += CFG.pressDepth;
            if (this._pressFrames > 0) this._pressFrames--;
        } else if (this._hovered && this._enabled) {
            targetY -= CFG.hoverLift;
        }
        this.y += (targetY - this.y) * 0.5;
        if (Math.abs(targetY - this.y) < 0.5) this.y = targetY;
        this.x = this._baseX;
    };
    var button = {
        create: function(opts) { return new Sprite_DoctrineButton(opts); },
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
            opts.plateFill || 'rgba(20,28,42,0.95)',
            opts.plateStroke || 'rgba(190,210,240,0.65)'));
        this._plate.x = -this._size / 2;
        this._plate.y = -this._size / 2;
        this.addChild(this._plate);
        this._icon = new Sprite();
        this._icon.anchor.x = 0.5; this._icon.anchor.y = 0.5;
        this._icon.x = 0; this._icon.y = 0;
        this.addChild(this._icon);
        // Quantity badge: top-left corner, normalized with the
        // Scene_PartyMenu item preview (inset x+2, top edge, 13px
        // text box). Shared by ItemSubView and BattleEndScreen loot.
        this._qty = new Sprite(new Bitmap(this._size, 13));
        this._qty.x = -this._size / 2;
        this._qty.y = -this._size / 2;
        this.addChild(this._qty);
        this.anchor.x = 0.5; this.anchor.y = 0.5;
    };
    Sprite_DoctrineIconCell.prototype.setIcon = function(bitmap, frame) {
        this._icon.bitmap = bitmap;
        if (frame) this._icon.setFrame(frame.x, frame.y, frame.width, frame.height);
    };
    Sprite_DoctrineIconCell.prototype.setQuantity = function(qty) {
        var bmp = this._qty.bitmap;
        bmp.clear();
        if (qty != null && qty !== '') {
            bmp.fontSize = 11;
            bmp.textColor = '#ffd83b';
            bmp.outlineColor = 'rgba(0,0,0,0.92)';
            bmp.outlineWidth = 3;
            bmp.drawText(String(qty), 2, 0, this._size - 4, 13, 'left');
        }
        bmp._setDirty();
    };
    Sprite_DoctrineIconCell.prototype.setHovered = function(hovered) {
        this._hovered = !!hovered;
    };
    Sprite_DoctrineIconCell.prototype.update = function() {
        Sprite.prototype.update.call(this);
        var target = this._hovered ? 1 : 0;
        this._hoverT += (target - this._hoverT) * 0.35;
        var s = 1 + this._hoverT * 0.14;
        this.scale.x = s; this.scale.y = s;
        this.y = this._baseY - this._hoverT * 4;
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

    // ---- frame cap (S15/S16) ----
    // MV SceneManager.update runs once per requestAnimationFrame, so
    // frame-based logic runs at display refresh (75Hz = 25% fast).
    // Accumulator gate: logic+render advance at most Frame Cap times
    // per second; input polls every display tick (S16) with trigger
    // state latched across skipped ticks so no press is lost.
    // Maximum catch-up is 1 step per tick and the accumulator clamps
    // below 2 steps, so lag banks at most one step: no spiral.
    // Displays at or below the cap step every tick, unchanged.
    var frameCap = {
        cap: CFG.frameCap,
        enabled: false,
        stepMs: CFG.frameCap > 0 ? 1000 / CFG.frameCap : 0,
        maxStepsPerTick: 1,
        ticks: 0, polls: 0, steps: 0
    };
    (function installFrameCap() {
        if (CFG.frameCap <= 0) return;
        if (typeof SceneManager === 'undefined' || !SceneManager.update) return;
        var STEP = frameCap.stepMs;
        var EPS = 0.01;
        var acc = STEP;
        var last = null;
        var latch = { button: null, triggered: false, cancelled: false,
                      moved: false, released: false, wheelX: 0, wheelY: 0 };
        function captureLatch() {
            if (typeof Input !== 'undefined' && Input._latestButton &&
                    Input.isRepeated(Input._latestButton)) {
                latch.button = Input._latestButton;
            }
            if (typeof TouchInput !== 'undefined') {
                latch.triggered = latch.triggered || !!TouchInput._triggered;
                latch.cancelled = latch.cancelled || !!TouchInput._cancelled;
                latch.moved = latch.moved || !!TouchInput._moved;
                latch.released = latch.released || !!TouchInput._released;
                latch.wheelX += TouchInput._wheelX || 0;
                latch.wheelY += TouchInput._wheelY || 0;
            }
        }
        function applyLatch() {
            if (latch.button && typeof Input !== 'undefined') {
                Input._latestButton = latch.button;
                Input._pressedTime = 0;
            }
            if (typeof TouchInput !== 'undefined') {
                TouchInput._triggered = TouchInput._triggered || latch.triggered;
                TouchInput._cancelled = TouchInput._cancelled || latch.cancelled;
                TouchInput._moved = TouchInput._moved || latch.moved;
                TouchInput._released = TouchInput._released || latch.released;
                TouchInput._wheelX = (TouchInput._wheelX || 0) + latch.wheelX;
                TouchInput._wheelY = (TouchInput._wheelY || 0) + latch.wheelY;
            }
            latch.button = null;
            latch.triggered = latch.cancelled = false;
            latch.moved = latch.released = false;
            latch.wheelX = latch.wheelY = 0;
        }
        SceneManager.update = function(timestamp) {
            try {
                var now = (typeof timestamp === 'number' && isFinite(timestamp)) ?
                    timestamp : nowMs();
                if (last === null) {
                    last = now;
                } else {
                    var elapsed = now - last;
                    last = now;
                    if (elapsed > 0) {
                        acc = Math.min(acc + elapsed, STEP * 2 - EPS);
                    }
                }
                frameCap.ticks++;
                this.updateInputData();
                frameCap.polls++;
                if (acc >= STEP - EPS) {
                    acc = Math.max(0, acc - STEP);
                    applyLatch();
                    // FPS meter ticks once per logic/render step, so
                    // it reads the capped rate (60 on a 75Hz display).
                    this.tickStart();
                    this.updateMain();
                    this.tickEnd();
                    frameCap.steps++;
                } else {
                    captureLatch();
                    this.requestUpdate();
                }
            } catch (e) {
                this.catchException(e);
            }
        };
        frameCap.enabled = true;
    })();

    window.DoctrineCore = {
        version: '1.0',
        config: CFG,
        colors: COLORS,
        clamp: clamp, clamp01: clamp01, nowMs: nowMs,
        rgbObj: rgbObj, rgbArr: rgbArr, rgba: rgba, mixRgb: mixRgb,
        snake: snake, tooltip: tooltip, gauge: gauge, skin: skin,
        text: text, motion: motion, pointer: pointer,
        cache: { make: makeCache, shared: sharedCache, bitmap: cachedBitmap },
        diamond: diamond, state: state, button: button,
        iconCell: iconCell, dim: dim, sparkle: sparkle, audio: audio,
        frameCap: frameCap
    };
    // Compatibility export for contour consumers during migration.
    window.Sprite_BattlerEdgeSnake = Sprite_BattlerEdgeSnake;
})();
