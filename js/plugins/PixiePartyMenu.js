/*:
 * @plugindesc v1.2.2 PixiePartyMenu: non-interactive elemental summary block for Scene_PartyMenu.
 * @author
 *
 * @help
 * PixiePartyMenu.js
 * ==================
 * Load after DoctrineCore.js and PixieCore.js, before
 * Scene_PartyMenu.js. PartyMenu_PixieSubMenu.js loads after
 * Scene_PartyMenu.js and owns allocation interaction.
 *
 * The Scene_PartyMenu block is one whole-surface 150x150 button:
 * pixie_window.png nine-sliced beneath the separate native
 * 128x128 pixie_mini_pie.png, both centered at 75,75. The mini
 * pie shows three elemental wedges and tier arcs by color
 * identity only, no glyphs, sockets, or label. Its only dynamic
 * value is the yellow available-point count at the exact center.
 * While points are available, three short additive soft wavy
 * ribbons flow circularly inside the mini pie (same direction,
 * rim-weighted, hub kept clear), each wiggling gently as it
 * moves; speed and opacity rise with the count and the flow
 * fades out at zero.
 *
 * In the allocation subview the center gems are tier 1. Point
 * tier 2 has 2 square slots and tier 3 has 3 five-point-
 * diamond slots. All allocated tiers use the element-tinted
 * pixie_gemstone.png. Once unlocked, a tier's empty sockets
 * can be filled freely in any order by clicking them.
 * Allocation-driven tier unlocks flash white, pop, and reveal
 * color from desaturation; relocks quickly dim/desaturate.
 * Fully socketing tier 3 pulses the whole element segment
 * from the pie center outward, with a delayed echo. While it
 * remains full, a softer, slower ambient version repeats
 * occasionally; removing any point stops it immediately.
 * Element glyphs overlay their authored outer-annulus marks;
 * pixie_glyph_glow strength follows element tier 1/2/3.
 *
 * Authored pie assets (416x416, shared center 208,208):
 *   img/menu/pixie_pie_tier1.png
 *   img/menu/pixie_pie_tier2_<water|earth|fire>.png
 *   img/menu/pixie_pie_tier3_<water|earth|fire>.png
 *   img/menu/pixie_glyph_<water|earth|fire>.png  32x32
 *   img/menu/pixie_point.png                     32x32 point icon
 *   img/menu/pixie_gemstone.png   36x36 grayscale round gem
 *   img/menu/pixie_window.png     96x96 nine-slice block window
 *   img/menu/pixie_mini_pie.png   128x128 simplified mini pie
 * Locked tier sprites are dimmed/desaturated by transform.
 * Water/earth/fire gems occupy the top/lower-left/lower-right
 * sockets as the tier-1 point in the subview.
 * The grayscale gem is tinted by element. Placed-gem glow, highlight, and motes stay at fixed
 * level-1 strength at every tier.
 * Missing art uses procedural socket/gem fallbacks.
 */

(function() {
    'use strict';

    if (!window.DoctrineCore) {
        throw new Error('PixiePartyMenu requires DoctrineCore');
    }
    if (!window.PixieCore) {
        throw new Error('PixiePartyMenu requires PixieCore');
    }
    var PC = window.PixieCore;

    var ELEMENTS = ['water', 'earth', 'fire'];
    var TIER_COSTS = [0, 1, 3, 6];
    var TIER_SLOT_COUNTS = [0, 1, 2, 3];
    var SLOT_ANGLE_OFFSETS = [
        [],
        [0],
        [-0.32, 0.32],
        [-0.42, 0, 0.42]
    ];
    var SOCKET_CENTERS = {
        water: { x: 0, y: -30.25 },
        earth: { x: -27, y: 14.25 },
        fire: { x: 26.75, y: 14.25 }
    };
    var GEM_PARTICLE_COUNTS = [0, 3, 3, 3];
    var COMPLETION_PULSE_DURATION = 48;
    var COMPLETION_PULSE_ECHO_DELAY = 12;
    var AMBIENT_PULSE_DURATION = 180;
    var AMBIENT_PULSE_PEAK_OPACITY = 72;
    var AMBIENT_PULSE_MIN_DELAY = 300;
    var AMBIENT_PULSE_MAX_DELAY = 600;
    // Baked glyph terminals in the authored tier-3 sprites,
    // relative to the shared 416x416 pie center.
    var GLYPH_POSITIONS = {
        water: { x: 132.7, y: -89.5 },
        earth: { x: -143.8, y: -70.2 },
        fire: { x: 11.2, y: 159.6 }
    };
    var GLYPH_GLOW_STRENGTHS = [null,
        { interval: 16, maxParticles: 6, radius: 9,
            opacityStart: 70, scaleStart: 0.35, scaleEnd: 0.65 },
        { interval: 11, maxParticles: 10, radius: 12,
            opacityStart: 105, scaleStart: 0.45, scaleEnd: 0.85 },
        { interval: 7, maxParticles: 16, radius: 15,
            opacityStart: 145, scaleStart: 0.55, scaleEnd: 1.05 }
    ];
    var _assetCache = {};
    var ELEMENT_INFO = {
        water: {
            label: 'Water', role: 'Healing', angle: -Math.PI / 2,
            color: '#41a6f6', light: '#73eff7', dark: '#3b5dc9',
            tint: 0x41a6f6, lightTint: 0x73eff7, darkTint: 0x3b5dc9,
            phase: 0,
            descriptions: [
                'Healing assistance',
                'Stronger healing assistance',
                'Greatest healing assistance'
            ]
        },
        earth: {
            label: 'Earth', role: 'Utility', angle: Math.PI * 5 / 6,
            color: '#38b764', light: '#a7f070', dark: '#257179',
            tint: 0x38b764, lightTint: 0xa7f070, darkTint: 0x257179,
            phase: 2.1,
            descriptions: [
                'Utility assistance',
                'Stronger utility assistance',
                'Greatest utility assistance'
            ]
        },
        fire: {
            label: 'Fire', role: 'Offensive', angle: Math.PI / 6,
            color: '#ef7d57', light: '#ffcd75', dark: '#b13e53',
            tint: 0xef7d57, lightTint: 0xffcd75, darkTint: 0xb13e53,
            phase: 4.2,
            descriptions: [
                'Offensive assistance',
                'Stronger offensive assistance',
                'Greatest offensive assistance'
            ]
        }
    };

    function clamp(value, min, max) {
        return Math.max(min, Math.min(max, value));
    }

    // Scalar normalization shared by the hot helpers below:
    // spent/dominant/tier/slot queries run per frame or per
    // socket and must not clone the points object (C1).
    function normalizedPoint(value) {
        return clamp(Math.round(Number(value) || 0), 0, 6);
    }

    function clonePoints(points) {
        points = points || {};
        return {
            water: normalizedPoint(points.water),
            earth: normalizedPoint(points.earth),
            fire: normalizedPoint(points.fire)
        };
    }

    function spentFor(points) {
        points = points || {};
        return normalizedPoint(points.water) +
            normalizedPoint(points.earth) +
            normalizedPoint(points.fire);
    }

    function tierForPoints(points) {
        points = clamp(Math.round(Number(points) || 0), 0, 6);
        if (points >= 6) return 3;
        if (points >= 3) return 2;
        if (points >= 1) return 1;
        return 0;
    }

    function dominantFor(points, lastAllocated) {
        points = points || {};
        var water = normalizedPoint(points.water);
        var earth = normalizedPoint(points.earth);
        var fire = normalizedPoint(points.fire);
        if (water + earth + fire <= 0) return null;
        var best = Math.max(water, earth, fire);
        if (lastAllocated === 'water' && water === best) {
            return 'water';
        }
        if (lastAllocated === 'earth' && earth === best) {
            return 'earth';
        }
        if (lastAllocated === 'fire' && fire === best) {
            return 'fire';
        }
        if (water === best) return 'water';
        if (earth === best) return 'earth';
        return 'fire';
    }

    function socketIndex(tier, slotIndex) {
        return TIER_COSTS[tier - 1] + slotIndex;
    }

    function socketsForPoints(points) {
        points = points || {};
        var result = {};
        for (var i = 0; i < ELEMENTS.length; i++) {
            var element = ELEMENTS[i];
            var allocated = normalizedPoint(points[element]);
            result[element] = [];
            for (var j = 0; j < 6; j++) {
                result[element].push(j < allocated);
            }
        }
        return result;
    }

    // Allocation-free layout validation: exact cloneSockets
    // acceptance rules (count match + tier gating per element)
    // without building the fallback or a copy. normPoints must
    // already be normalized (clonePoints output).
    function socketsLayoutValid(sockets, normPoints) {
        if (!sockets || typeof sockets !== 'object') return false;
        for (var i = 0; i < ELEMENTS.length; i++) {
            var element = ELEMENTS[i];
            var source = sockets[element];
            if (!Array.isArray(source)) return false;
            var count = 0;
            for (var j = 0; j < 6; j++) {
                if (source[j]) count++;
            }
            if (count !== normPoints[element] ||
                    ((source[1] || source[2]) && !source[0]) ||
                    ((source[3] || source[4] || source[5]) &&
                        !(source[1] && source[2]))) return false;
        }
        return true;
    }

    function cloneSockets(sockets, points) {
        var norm = clonePoints(points);
        // Validate first: the sequential fallback is built only
        // for an invalid layout, never allocated and discarded
        // on the valid path (C6).
        if (!socketsLayoutValid(sockets, norm)) {
            return socketsForPoints(norm);
        }
        var result = {};
        for (var i = 0; i < ELEMENTS.length; i++) {
            var element = ELEMENTS[i];
            var source = sockets[element];
            var copy = [];
            for (var j = 0; j < 6; j++) {
                copy.push(!!source[j]);
            }
            result[element] = copy;
        }
        return result;
    }

    function tierUnlocked(points, element, tier) {
        return tier <= 1 ||
            normalizedPoint(points && points[element]) >=
                TIER_COSTS[tier - 1];
    }

    function shapePath(ctx, tier, cx, cy, radius) {
        var i, angle, x, y;
        ctx.beginPath();
        if (tier === 1) {
            // Tier 1 is the round center gemstone itself.
            ctx.arc(cx, cy, radius, 0, Math.PI * 2);
            ctx.closePath();
        } else if (tier === 2) {
            ctx.rect(cx - radius * 0.82, cy - radius * 0.82,
                radius * 1.64, radius * 1.64);
        } else {
            // Five-point diamond: elongated pentagonal gem.
            for (i = 0; i < 5; i++) {
                angle = -Math.PI / 2 + i * Math.PI * 2 / 5;
                x = cx + Math.cos(angle) * radius * 0.92;
                y = cy + Math.sin(angle) * radius * 1.08;
                if (i === 0) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);
            }
            ctx.closePath();
        }
    }

    function slotPosition(cx, cy, element, tier, slotIndex, radii) {
        var angle = ELEMENT_INFO[element].angle +
            SLOT_ANGLE_OFFSETS[tier][slotIndex];
        var radius = radii[tier];
        return {
            x: cx + Math.cos(angle) * radius,
            y: cy + Math.sin(angle) * radius,
            angle: angle,
            radius: radius
        };
    }

    // State from a pre-validated layout; normPoints normalized.
    // Invalid layouts read as the sequential fallback, exactly
    // as cloneSockets would have returned (C1: no per-socket
    // clone of all 18 sockets).
    function socketStateFromLayout(normPoints, pointsAvailable,
            element, tier, slotIndex, sockets, layoutValid) {
        var index = socketIndex(tier, slotIndex);
        var allocated = layoutValid ?
            !!sockets[element][index] :
            index < normPoints[element];
        if (allocated) return 'allocated';
        if ((tier <= 1 ||
                normPoints[element] >= TIER_COSTS[tier - 1]) &&
                pointsAvailable > 0) return 'available';
        return 'locked';
    }

    function slotState(points, pointsAvailable, element, tier, slotIndex,
            unlocked, sockets) {
        if (!unlocked) return 'locked';
        var norm = clonePoints(points);
        return socketStateFromLayout(norm, pointsAvailable,
            element, tier, slotIndex, sockets,
            socketsLayoutValid(sockets, norm));
    }

    function drawCircle(ctx, cx, cy, radius, ringRadii, unlocked,
            hovered, centerRadius, points) {
        var i, element, info, start, end;
        var centerR = centerRadius ||
            Math.max(12, radius * 0.20);
        // Only two outer bands remain: tier 2 and tier 3. The
        // center circle belongs to the tier-1 gemstones.
        var bandInner = [centerR, ringRadii[0]];
        for (i = 0; i < ELEMENTS.length; i++) {
            element = ELEMENTS[i];
            info = ELEMENT_INFO[element];
            start = info.angle - Math.PI / 3;
            end = info.angle + Math.PI / 3;
            var allocated = points ?
                normalizedPoint(points[element]) : 6;
            for (var tier = 2; tier <= 3; tier++) {
                // A tier band stays dim until the previous tier
                // is fully allocated (tier2 needs the tier-1 gem,
                // tier3 needs 3 points in this element).
                var tierOpen = allocated >= TIER_COSTS[tier - 1];
                ctx.save();
                ctx.beginPath();
                ctx.arc(cx, cy, ringRadii[tier - 2], start, end);
                ctx.arc(cx, cy, bandInner[tier - 2], end, start,
                    true);
                ctx.closePath();
                ctx.globalAlpha = !unlocked ? 0.08 :
                    tierOpen ? (hovered ? 0.42 : 0.34) : 0.10;
                ctx.fillStyle = info.color;
                ctx.fill();
                ctx.restore();
            }
            ctx.save();
            ctx.beginPath();
            ctx.moveTo(cx, cy);
            ctx.arc(cx, cy, radius, start, end);
            ctx.closePath();
            ctx.globalAlpha = unlocked ? 0.82 : 0.40;
            ctx.lineWidth = hovered ? 2 : 1;
            ctx.strokeStyle = info.light;
            ctx.stroke();
            ctx.restore();
        }
        for (i = 0; i < ringRadii.length; i++) {
            ctx.save();
            ctx.beginPath();
            ctx.arc(cx, cy, ringRadii[i], 0, Math.PI * 2);
            ctx.globalAlpha = unlocked ? 0.34 : 0.14;
            ctx.lineWidth = 1;
            ctx.strokeStyle = '#f4f4f4';
            ctx.stroke();
            ctx.restore();
        }
    }

    function gemBitmap() {
        return loadCenterpieceBitmap('gemstone',
            'img/menu/pixie_gemstone.png');
    }

    function gemReady() {
        return bitmapReady(gemBitmap());
    }

    function tintedGemCanvas(element) {
        var key = 'tintedGem:' + element;
        if (_assetCache[key]) return _assetCache[key];
        if (!gemReady()) return null;
        var canvas = document.createElement('canvas');
        canvas.width = 36;
        canvas.height = 36;
        var ctx = canvas.getContext('2d');
        ctx.drawImage(gemBitmap()._canvas, 0, 0, 36, 36);
        ctx.globalCompositeOperation = 'multiply';
        ctx.fillStyle = ELEMENT_INFO[element].color;
        ctx.fillRect(0, 0, 36, 36);
        ctx.globalCompositeOperation = 'destination-in';
        ctx.drawImage(gemBitmap()._canvas, 0, 0, 36, 36);
        ctx.globalCompositeOperation = 'source-over';
        _assetCache[key] = canvas;
        return canvas;
    }

    function untintedGemCanvas() {
        if (_assetCache.untintedGem) return _assetCache.untintedGem;
        if (!gemReady()) return null;
        var canvas = document.createElement('canvas');
        canvas.width = 36;
        canvas.height = 36;
        canvas.getContext('2d').drawImage(
            gemBitmap()._canvas, 0, 0, 36, 36);
        _assetCache.untintedGem = canvas;
        return canvas;
    }

    function drawSocket(ctx, element, tier, x, y, radius, state,
            unlocked, highlighted) {
        var info = ELEMENT_INFO[element];
        ctx.save();
        if (highlighted) {
            ctx.beginPath();
            ctx.arc(x, y, radius + Math.max(4, radius * 0.28),
                0, Math.PI * 2);
            ctx.globalAlpha = 0.28;
            ctx.fillStyle = info.light;
            ctx.fill();
        }
        shapePath(ctx, tier, x, y, radius + Math.max(2, radius * 0.16));
        ctx.globalAlpha = state === 'locked' ? 0.34 : 0.94;
        ctx.fillStyle = '#262b44';
        ctx.fill();
        ctx.lineWidth = state === 'available' ? 2 : 1;
        ctx.strokeStyle = state === 'locked' ? '#566c86' : info.light;
        ctx.stroke();

        if (state === 'allocated') {
            var gemCanvas = tintedGemCanvas(element);
            ctx.globalAlpha = unlocked ? 1 : 0.35;
            if (gemCanvas) {
                // Native 36x36 tinted gemstone at every tier,
                // seated in the authored socket inner radius.
                ctx.drawImage(gemCanvas, x - 18, y - 18, 36, 36);
            } else {
                shapePath(ctx, tier, x, y, radius);
                ctx.fillStyle = info.color;
                ctx.fill();
                ctx.lineWidth = 1;
                ctx.strokeStyle = info.dark;
                ctx.stroke();
                ctx.beginPath();
                ctx.moveTo(x, y - radius * 0.72);
                ctx.lineTo(x + radius * 0.42, y);
                ctx.lineTo(x, y + radius * 0.72);
                ctx.lineTo(x - radius * 0.42, y);
                ctx.closePath();
                ctx.globalAlpha = 0.42;
                ctx.fillStyle = info.light;
                ctx.fill();
                ctx.beginPath();
                ctx.arc(x - radius * 0.28, y - radius * 0.34,
                    Math.max(1.4, radius * 0.14), 0, Math.PI * 2);
                ctx.globalAlpha = 0.9;
                ctx.fillStyle = '#f4f4f4';
                ctx.fill();
            }
        } else {
            shapePath(ctx, tier, x, y, radius);
            ctx.globalAlpha = state === 'available' ? 0.20 : 0.08;
            ctx.fillStyle = info.color;
            ctx.fill();
            ctx.lineWidth = 1;
            ctx.strokeStyle = state === 'available' ?
                info.light : '#566c86';
            ctx.stroke();
        }
        ctx.restore();
    }

    function drawSockets(ctx, cx, cy, radii, sizes, points,
            pointsAvailable, unlocked, highlight, hidden, sockets) {
        if (!unlocked) return;
        // Layout validated once for all 15 sockets; positions
        // computed as scalars (slotPosition object per socket
        // and a full layout clone per socket were the waste).
        var norm = clonePoints(points);
        var layoutValid = socketsLayoutValid(sockets, norm);
        for (var e = 0; e < ELEMENTS.length; e++) {
            var element = ELEMENTS[e];
            for (var tier = 2; tier <= 3; tier++) {
                for (var slot = 0; slot < TIER_SLOT_COUNTS[tier];
                        slot++) {
                    if (hidden && hidden.element === element &&
                            hidden.tier === tier &&
                            hidden.slot === slot) continue;
                    var angle = ELEMENT_INFO[element].angle +
                        SLOT_ANGLE_OFFSETS[tier][slot];
                    var radius = radii[tier];
                    var state = socketStateFromLayout(norm,
                        pointsAvailable, element, tier, slot,
                        sockets, layoutValid);
                    var highlighted = !!(highlight &&
                        highlight.element === element &&
                        highlight.tier === tier &&
                        highlight.slot === slot);
                    drawSocket(ctx, element, tier,
                        cx + Math.cos(angle) * radius,
                        cy + Math.sin(angle) * radius,
                        sizes[tier] + (highlighted ? 1 : 0), state,
                        unlocked, highlighted);
                }
            }
        }
    }

    function drawAuthoredSockets(ctx, cx, cy, radii, points,
            pointsAvailable, unlocked, highlight, hidden, sockets) {
        if (!unlocked) return;
        var norm = clonePoints(points);
        var layoutValid = socketsLayoutValid(sockets, norm);
        for (var e = 0; e < ELEMENTS.length; e++) {
            var element = ELEMENTS[e];
            var info = ELEMENT_INFO[element];
            for (var tier = 2; tier <= 3; tier++) {
                for (var slot = 0; slot < TIER_SLOT_COUNTS[tier];
                        slot++) {
                    if (hidden && hidden.element === element &&
                            hidden.tier === tier &&
                            hidden.slot === slot) continue;
                    var angle = info.angle +
                        SLOT_ANGLE_OFFSETS[tier][slot];
                    var radius = radii[tier];
                    var posX = cx + Math.cos(angle) * radius;
                    var posY = cy + Math.sin(angle) * radius;
                    var state = socketStateFromLayout(norm,
                        pointsAvailable, element, tier, slot,
                        sockets, layoutValid);
                    var highlighted = !!(highlight &&
                        highlight.element === element &&
                        highlight.tier === tier &&
                        highlight.slot === slot);
                    if (highlighted || state === 'available') {
                        ctx.save();
                        ctx.beginPath();
                        ctx.arc(posX, posY, highlighted ? 25 : 23,
                            0, Math.PI * 2);
                        ctx.globalAlpha = highlighted ? 0.30 : 0.16;
                        ctx.fillStyle = info.light;
                        ctx.fill();
                        ctx.globalAlpha = highlighted ? 0.95 : 0.55;
                        ctx.lineWidth = highlighted ? 2 : 1;
                        ctx.strokeStyle = info.light;
                        ctx.stroke();
                        ctx.restore();
                    }
                    if (state !== 'allocated') continue;
                    // Point shape seats inside authored socket
                    // inner radius 18; socket ring remains visible.
                    drawSocket(ctx, element, tier, posX, posY,
                        16, state, unlocked, false);
                }
            }
        }
    }

    function radialBitmap(size, stops) {
        var bmp = new Bitmap(size, size);
        var ctx = bmp._context;
        var gradient = ctx.createRadialGradient(size / 2, size / 2,
            0, size / 2, size / 2, size / 2);
        for (var i = 0; i < stops.length; i++) {
            gradient.addColorStop(stops[i][0], stops[i][1]);
        }
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, size, size);
        bmp._setDirty();
        bmp.smooth = true;
        return bmp;
    }

    function completionPulseBitmap(element) {
        var key = 'completionPulse:' + element;
        if (_assetCache[key]) return _assetCache[key];
        var info = ELEMENT_INFO[element];
        var bmp = new Bitmap(416, 416);
        var ctx = bmp._context;
        var center = 208;
        var start = info.angle - Math.PI / 3;
        var end = info.angle + Math.PI / 3;
        var gradient = ctx.createRadialGradient(center, center, 0,
            center, center, 196);
        gradient.addColorStop(0, 'rgba(244,244,244,0)');
        gradient.addColorStop(0.34, info.light);
        gradient.addColorStop(0.72, info.color);
        gradient.addColorStop(1, info.dark);
        ctx.save();
        ctx.globalAlpha = 0.34;
        ctx.beginPath();
        ctx.moveTo(center, center);
        ctx.arc(center, center, 196, start, end);
        ctx.closePath();
        ctx.fillStyle = gradient;
        ctx.fill();
        ctx.globalAlpha = 0.95;
        ctx.beginPath();
        ctx.arc(center, center, 188, start + 0.035, end - 0.035);
        ctx.lineWidth = 7;
        ctx.strokeStyle = info.light;
        ctx.stroke();
        ctx.globalAlpha = 0.55;
        ctx.beginPath();
        ctx.arc(center, center, 126, start + 0.045, end - 0.045);
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#f4f4f4';
        ctx.stroke();
        ctx.restore();
        bmp._setDirty();
        bmp.smooth = true;
        _assetCache[key] = bmp;
        return bmp;
    }

    function fallbackSocketBitmap() {
        if (_assetCache.fallbackSockets) {
            return _assetCache.fallbackSockets;
        }
        var bmp = new Bitmap(128, 128);
        var ctx = bmp._context;
        for (var i = 0; i < ELEMENTS.length; i++) {
            var center = SOCKET_CENTERS[ELEMENTS[i]];
            var x = 64 + center.x;
            var y = 64 + center.y;
            ctx.beginPath();
            ctx.arc(x, y, 21.5, 0, Math.PI * 2);
            ctx.fillStyle = '#ef7d57';
            ctx.fill();
            ctx.lineWidth = 2;
            ctx.strokeStyle = '#ffcd75';
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(x, y, 18, 0, Math.PI * 2);
            ctx.fillStyle = '#29366f';
            ctx.fill();
            ctx.lineWidth = 1;
            ctx.strokeStyle = '#5d275d';
            ctx.stroke();
        }
        bmp._setDirty();
        bmp.smooth = false;
        _assetCache.fallbackSockets = bmp;
        return bmp;
    }

    function fallbackGemBitmap() {
        if (_assetCache.fallbackGem) return _assetCache.fallbackGem;
        var bmp = new Bitmap(36, 36);
        var ctx = bmp._context;
        var gradient = ctx.createRadialGradient(13, 11, 1,
            18, 18, 18);
        gradient.addColorStop(0, '#f4f4f4');
        gradient.addColorStop(0.38, '#c8c8c8');
        gradient.addColorStop(0.78, '#707070');
        gradient.addColorStop(1, '#303030');
        ctx.beginPath();
        ctx.arc(18, 18, 17.5, 0, Math.PI * 2);
        ctx.fillStyle = gradient;
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = '#262b44';
        ctx.stroke();
        bmp._setDirty();
        bmp.smooth = false;
        _assetCache.fallbackGem = bmp;
        return bmp;
    }

    function loadCenterpieceBitmap(key, path) {
        if (!_assetCache[key]) {
            // Bitmap.load directly: authored-later optional art
            // must not poison ImageManager readiness.
            _assetCache[key] = Bitmap.load(path);
            // Pixel-clean authored sprites: nearest sampling
            // preserves binary alpha at fractional positions.
            _assetCache[key].smooth = false;
        }
        return _assetCache[key];
    }

    function bitmapReady(bmp) {
        return !!(bmp && bmp.isReady && bmp.isReady() &&
            bmp.width > 0 && bmp.height > 0 &&
            !(bmp.isError && bmp.isError()));
    }

    function pieBitmap(key, path) {
        return loadCenterpieceBitmap(key, path);
    }

    function tierBitmap(tier, element) {
        if (tier === 1) {
            return pieBitmap('pieTier1',
                'img/menu/pixie_pie_tier1.png');
        }
        return pieBitmap('pieTier' + tier + element,
            'img/menu/pixie_pie_tier' + tier + '_' + element +
            '.png');
    }

    function pointBitmap() {
        return pieBitmap('point', 'img/menu/pixie_point.png');
    }

    function pointReady() {
        return bitmapReady(pointBitmap());
    }

    function pointCanvas(desaturated) {
        if (!pointReady()) return null;
        if (!desaturated) return pointBitmap()._canvas;
        if (_assetCache.pointGray) return _assetCache.pointGray;
        var canvas = document.createElement('canvas');
        canvas.width = 32;
        canvas.height = 32;
        var ctx = canvas.getContext('2d');
        ctx.drawImage(pointBitmap()._canvas, 0, 0, 32, 32);
        var image = ctx.getImageData(0, 0, 32, 32);
        var data = image.data;
        for (var i = 0; i < data.length; i += 4) {
            var gray = Math.round(data[i] * 0.299 +
                data[i + 1] * 0.587 + data[i + 2] * 0.114);
            data[i] = gray;
            data[i + 1] = gray;
            data[i + 2] = gray;
        }
        ctx.putImageData(image, 0, 0);
        _assetCache.pointGray = canvas;
        return canvas;
    }

    function glyphBitmap(element) {
        return pieBitmap('glyph:' + element,
            'img/menu/pixie_glyph_' + element + '.png');
    }

    function miniPieBitmap() {
        return pieBitmap('miniPie', 'img/menu/pixie_mini_pie.png');
    }

    function PixiePie() {
        this.root = new Sprite();
        this.sprites = {};
        this._tierSprites = [];
        this._ready = false;
        var tier, i, element, sprite;
        for (tier = 2; tier <= 3; tier++) {
            for (i = 0; i < ELEMENTS.length; i++) {
                element = ELEMENTS[i];
                sprite = new Sprite(tierBitmap(tier, element));
                sprite.anchor.x = 0.5;
                sprite.anchor.y = 0.5;
                sprite._toneKey = '';
                this.sprites[tier + ':' + element] = sprite;
                this._tierSprites.push(sprite);
                this.root.addChild(sprite);
            }
        }
        sprite = new Sprite(tierBitmap(1));
        sprite.anchor.x = 0.5;
        sprite.anchor.y = 0.5;
        sprite._toneKey = '';
        this.sprites['1'] = sprite;
        this._tierSprites.push(sprite);
        this.root.addChild(sprite);
        this._completionPulses = {};
        for (i = 0; i < ELEMENTS.length; i++) {
            element = ELEMENTS[i];
            var pulses = [];
            for (var pulseIndex = 0; pulseIndex < 2; pulseIndex++) {
                var pulse = new Sprite(
                    completionPulseBitmap(element));
                pulse.anchor.x = 0.5;
                pulse.anchor.y = 0.5;
                pulse.blendMode = 1;
                pulse.visible = false;
                pulse.opacity = 0;
                pulse._delay = pulseIndex *
                    COMPLETION_PULSE_ECHO_DELAY;
                pulses.push(pulse);
                this.root.addChild(pulse);
            }
            var ambient = new Sprite(
                completionPulseBitmap(element));
            ambient.anchor.x = 0.5;
            ambient.anchor.y = 0.5;
            ambient.blendMode = 1;
            ambient.visible = false;
            ambient.opacity = 0;
            this.root.addChild(ambient);
            this._completionPulses[element] = {
                frame: -1, duration: COMPLETION_PULSE_DURATION,
                sprites: pulses, ambientSprite: ambient,
                ambientFrame: -1, ambientDelay: -1
            };
        }
        this.glyphSprites = {};
        this._glyphStrength = { water: 0, earth: 0, fire: 0 };
        this._glyphEmitters = {};
        this._glyphHandleCount = 0;
        this._glowPosX = null;
        this._glowPosY = null;
        this._glowActive = false;
        this._glowOffsetY = 0;
        this._points = { water: 0, earth: 0, fire: 0 };
        this._sockets = socketsForPoints(this._points);
        this._unlocked = false;
        this._moteTick = 0;
        this._gemMotes = [];
        if (!_assetCache.particle) {
            _assetCache.particle = radialBitmap(8, [
                [0, 'rgba(244,244,244,1)'],
                [0.45, 'rgba(244,244,244,0.55)'],
                [1, 'rgba(244,244,244,0)']
            ]);
        }
        for (tier = 2; tier <= 3; tier++) {
            for (i = 0; i < ELEMENTS.length; i++) {
                element = ELEMENTS[i];
                for (var slot = 0; slot < TIER_SLOT_COUNTS[tier];
                        slot++) {
                    var motePos = slotPosition(0, 0, element, tier,
                        slot, [0, 0, 96, 160]);
                    var moteEntry = {
                        element: element, tier: tier, slot: slot,
                        socketIdx: socketIndex(tier, slot),
                        x: motePos.x, y: motePos.y, particles: []
                    };
                    for (var p = 0; p < GEM_PARTICLE_COUNTS[1]; p++) {
                        var mote = new Sprite(_assetCache.particle);
                        mote.anchor.x = 0.5;
                        mote.anchor.y = 0.5;
                        mote.tint = ELEMENT_INFO[element].lightTint;
                        mote.blendMode = 1;
                        mote.visible = false;
                        mote._seed = p * 2.39996 +
                            ELEMENT_INFO[element].phase + slot;
                        mote._dir = (p % 2) ? -1 : 1;
                        mote._radiusX = 6 + (p % 4) * 2.5;
                        mote._radiusY = 4 + (p % 3) * 2.5;
                        mote._riseOffset = p * 3.5;
                        moteEntry.particles.push(mote);
                        this.root.addChild(mote);
                    }
                    this._gemMotes.push(moteEntry);
                }
            }
        }
        for (i = 0; i < ELEMENTS.length; i++) {
            element = ELEMENTS[i];
            sprite = new Sprite(glyphBitmap(element));
            sprite.anchor.x = 0.5;
            sprite.anchor.y = 0.5;
            sprite.x = GLYPH_POSITIONS[element].x;
            sprite.y = GLYPH_POSITIONS[element].y;
            sprite._toneKey = '';
            this.glyphSprites[element] = sprite;
            this.root.addChild(sprite);
        }
        this.root.visible = false;
    }

    PixiePie.prototype.setPosition = function(x, y) {
        this.root.x = x;
        this.root.y = y;
    };

    PixiePie.prototype.ready = function() {
        if (this._ready) return true;
        for (var i = 0; i < this._tierSprites.length; i++) {
            if (!bitmapReady(this._tierSprites[i].bitmap)) {
                return false;
            }
        }
        this._ready = true;
        this.root.visible = true;
        return true;
    };

    PixiePie.prototype.update = function() {
        var wasReady = this._ready;
        var changed = this.ready() !== wasReady;
        for (var si = 0; si < this._tierSprites.length; si++) {
            var sprite = this._tierSprites[si];
            if (!sprite._anim) continue;
            sprite._anim.frame++;
            this._applyTierAnimation(sprite);
            if (sprite._anim.frame >= sprite._anim.duration) {
                sprite._anim = null;
                sprite.scale.x = 1;
                sprite.scale.y = 1;
                this._applyBaseTransform(sprite);
            }
        }
        this._updateCompletionPulses();
        this._moteTick++;
        this._updateGemMotes();
        if (this._glowActive) this._positionGlyphGlow();
        return changed;
    };

    PixiePie.prototype._applyBaseTransform = function(sprite) {
        var key = !this._unlocked ? 'teaser' :
            sprite._open ? 'open' : 'locked';
        sprite._toneKey = key;
        sprite._animTone = null;
        sprite._animGray = null;
        sprite.opacity = key === 'open' ? 255 :
            key === 'locked' ? 118 : 92;
        if (sprite.setColorTone) {
            sprite.setColorTone(key === 'open' ? [0, 0, 0, 0] :
                key === 'locked' ? [-105, -105, -105, 175] :
                [-150, -150, -150, 190]);
        }
    };

    PixiePie.prototype._setTransform = function(sprite, open,
            unlocked) {
        sprite._open = !!open;
        this._unlocked = !!unlocked;
        if (sprite._anim) {
            this._applyTierAnimation(sprite);
            return;
        }
        var key = !unlocked ? 'teaser' : open ? 'open' : 'locked';
        if (sprite._toneKey === key) return;
        this._applyBaseTransform(sprite);
    };

    PixiePie.prototype.triggerTierTransition = function(element,
            tier, unlocking) {
        var sprite = this.sprites[tier + ':' + element];
        if (!sprite || !this._unlocked) return;
        sprite._anim = {
            frame: 0,
            duration: unlocking ? 36 : 24,
            unlocking: !!unlocking
        };
        this._applyTierAnimation(sprite);
    };

    PixiePie.prototype.triggerCompletionPulse = function(element) {
        var pulse = this._completionPulses[element];
        if (!pulse || !this._unlocked) return;
        pulse.frame = 0;
        this._stopAmbientPulse(pulse, true);
        this._applyCompletionPulse(pulse);
    };

    PixiePie.prototype._scheduleAmbientPulse = function(pulse) {
        var span = AMBIENT_PULSE_MAX_DELAY -
            AMBIENT_PULSE_MIN_DELAY;
        pulse.ambientFrame = -1;
        pulse.ambientDelay = AMBIENT_PULSE_MIN_DELAY +
            Math.floor(Math.random() * (span + 1));
    };

    PixiePie.prototype._stopAmbientPulse = function(pulse,
            reschedule) {
        pulse.ambientFrame = -1;
        pulse.ambientDelay = -1;
        pulse.ambientSprite.visible = false;
        pulse.ambientSprite.opacity = 0;
        pulse.ambientSprite.scale.x = 1;
        pulse.ambientSprite.scale.y = 1;
        if (reschedule) this._scheduleAmbientPulse(pulse);
    };

    PixiePie.prototype._applyAmbientPulse = function(pulse) {
        var sprite = pulse.ambientSprite;
        if (pulse.ambientFrame < 0 ||
                pulse.ambientFrame >= AMBIENT_PULSE_DURATION) {
            sprite.visible = false;
            sprite.opacity = 0;
            return;
        }
        var progress = pulse.ambientFrame /
            AMBIENT_PULSE_DURATION;
        // Slow ease across the whole segment; the sine
        // envelope keeps both ends fully soft.
        var eased = progress * progress * (3 - 2 * progress);
        var scale = 0.52 + eased * 0.50;
        sprite.visible = true;
        sprite.scale.x = scale;
        sprite.scale.y = scale;
        sprite.opacity = Math.round(AMBIENT_PULSE_PEAK_OPACITY *
            Math.sin(progress * Math.PI));
    };

    PixiePie.prototype._applyCompletionPulse = function(pulse) {
        for (var i = 0; i < pulse.sprites.length; i++) {
            var sprite = pulse.sprites[i];
            var frame = pulse.frame - sprite._delay;
            if (frame < 0 || frame >= pulse.duration) {
                sprite.visible = false;
                sprite.opacity = 0;
                continue;
            }
            var progress = frame / pulse.duration;
            var inv = 1 - progress;
            var eased = 1 - inv * inv * inv;
            var scale = 0.14 + eased * 0.90;
            sprite.visible = true;
            sprite.scale.x = scale;
            sprite.scale.y = scale;
            sprite.opacity = Math.round((i === 0 ? 205 : 125) *
                Math.sin(progress * Math.PI));
        }
    };

    PixiePie.prototype._updateCompletionPulses = function() {
        for (var i = 0; i < ELEMENTS.length; i++) {
            var element = ELEMENTS[i];
            var pulse = this._completionPulses[element];
            if (!pulse) continue;
            if (pulse.frame >= 0) {
                pulse.frame++;
                if (pulse.frame >= pulse.duration +
                        COMPLETION_PULSE_ECHO_DELAY) {
                    pulse.frame = -1;
                    for (var j = 0; j < pulse.sprites.length;
                            j++) {
                        pulse.sprites[j].visible = false;
                        pulse.sprites[j].opacity = 0;
                        pulse.sprites[j].scale.x = 1;
                        pulse.sprites[j].scale.y = 1;
                    }
                } else {
                    this._applyCompletionPulse(pulse);
                }
            }
            var complete = this._unlocked &&
                this._points[element] >= 6;
            if (!complete) {
                if (pulse.ambientFrame >= 0 ||
                        pulse.ambientDelay >= 0) {
                    this._stopAmbientPulse(pulse, false);
                }
                continue;
            }
            // The allocation pulse owns the segment first;
            // ambient timing starts only after it settles.
            if (pulse.frame >= 0) continue;
            if (pulse.ambientFrame >= 0) {
                pulse.ambientFrame++;
                if (pulse.ambientFrame >=
                        AMBIENT_PULSE_DURATION) {
                    this._stopAmbientPulse(pulse, true);
                } else {
                    this._applyAmbientPulse(pulse);
                }
            } else if (pulse.ambientDelay > 0) {
                pulse.ambientDelay--;
            } else if (pulse.ambientDelay === 0) {
                pulse.ambientDelay = -1;
                pulse.ambientFrame = 0;
                this._applyAmbientPulse(pulse);
            } else {
                this._scheduleAmbientPulse(pulse);
            }
        }
    };

    PixiePie.prototype._applyTierAnimation = function(sprite) {
        var anim = sprite._anim;
        if (!anim) return;
        var progress = clamp(anim.frame / anim.duration, 0, 1);
        var inv = 1 - progress;
        var eased = 1 - inv * inv * inv;
        var flash, tone, gray, scale;
        if (anim.unlocking) {
            // White flash first, then desaturation lifts while
            // the sector pops and settles at native scale.
            flash = progress < 0.22 ?
                Math.sin(progress / 0.22 * Math.PI) : 0;
            tone = Math.round(-105 * (1 - eased) + 190 * flash);
            gray = Math.round(175 * (1 - eased));
            sprite.opacity = Math.round(118 + 137 * eased);
            scale = 1 + Math.sin(progress * Math.PI) * 0.025;
        } else {
            // Quick relock: color drains back to dim gray.
            tone = Math.round(-105 * eased);
            gray = Math.round(175 * eased);
            sprite.opacity = Math.round(255 - 137 * eased);
            scale = 1 - Math.sin(progress * Math.PI) * 0.015;
        }
        sprite.scale.x = scale;
        sprite.scale.y = scale;
        if (sprite.setColorTone &&
                (sprite._animTone !== tone ||
                    sprite._animGray !== gray)) {
            sprite._animTone = tone;
            sprite._animGray = gray;
            sprite.setColorTone([tone, tone, tone, gray]);
        }
    };

    PixiePie.prototype._updateGemMotes = function() {
        var tickAngle = this._moteTick * 0.030;
        var tickRise = this._moteTick * 0.11;
        var tickScale = this._moteTick * 0.08;
        var tickOpacity = this._moteTick * 0.075;
        for (var i = 0; i < this._gemMotes.length; i++) {
            var entry = this._gemMotes[i];
            var active = !!(this._unlocked &&
                this._sockets[entry.element][entry.socketIdx]);
            for (var j = 0; j < entry.particles.length; j++) {
                var particle = entry.particles[j];
                if (particle.visible !== active) {
                    particle.visible = active;
                }
                if (!active) continue;
                var angle = particle._seed +
                    tickAngle * particle._dir;
                particle.x = entry.x +
                    Math.cos(angle) * particle._radiusX;
                particle.y = entry.y +
                    Math.sin(angle) * particle._radiusY -
                    ((tickRise + particle._riseOffset) % 9) + 4.5;
                var scale = 0.55 +
                    Math.sin(tickScale + particle._seed) * 0.08;
                particle.scale.x = scale;
                particle.scale.y = scale;
                particle.opacity = Math.round(130 +
                    Math.sin(tickOpacity + particle._seed) * 26);
            }
        }
    };

    PixiePie.prototype.setGlyphGlowActive = function(active,
            offsetY) {
        active = !!active;
        offsetY = Number(offsetY) || 0;
        var changed = active !== this._glowActive ||
            offsetY !== this._glowOffsetY;
        this._glowActive = active;
        this._glowOffsetY = offsetY;
        if (changed) this._syncGlyphGlow();
        else if (active) this._positionGlyphGlow();
    };

    PixiePie.prototype._stopGlyphGlow = function(element) {
        var handle = this._glyphEmitters[element];
        if (handle) {
            if (handle.stop) handle.stop();
            this._glyphHandleCount--;
            this._glowPosX = null;
        }
        this._glyphEmitters[element] = null;
    };

    PixiePie.prototype._positionGlyphGlow = function() {
        // Settled root/offset: emitter positions cannot change;
        // skip the per-frame writes (C3). Handle create/stop
        // invalidates the cached origin.
        var originX = this.root.x;
        var originY = this.root.y + this._glowOffsetY;
        if (this._glowPosX === originX &&
                this._glowPosY === originY) return;
        this._glowPosX = originX;
        this._glowPosY = originY;
        for (var i = 0; i < ELEMENTS.length; i++) {
            var element = ELEMENTS[i];
            var handle = this._glyphEmitters[element];
            if (!handle || !handle.emitters) continue;
            var pos = GLYPH_POSITIONS[element];
            for (var j = 0; j < handle.emitters.length; j++) {
                var emitter = handle.emitters[j];
                emitter.x = originX + pos.x;
                emitter.y = originY + pos.y;
            }
        }
    };

    PixiePie.prototype._syncGlyphGlow = function() {
        if (!this._glowActive && this._glyphHandleCount <= 0) {
            return;
        }
        for (var i = 0; i < ELEMENTS.length; i++) {
            var element = ELEMENTS[i];
            var strength = this._glowActive ?
                this._glyphStrength[element] : 0;
            var handle = this._glyphEmitters[element];
            if (handle && handle._pixieStrength !== strength) {
                this._stopGlyphGlow(element);
                handle = null;
            }
            if (!strength || handle) continue;
            if (!window.ParticlePresets ||
                    !window.ParticlePresets.start) continue;
            var spec = GLYPH_GLOW_STRENGTHS[strength];
            var info = ELEMENT_INFO[element];
            var pos = GLYPH_POSITIONS[element];
            handle = window.ParticlePresets.start(
                'pixie_glyph_glow',
                this.root.x + pos.x,
                this.root.y + this._glowOffsetY + pos.y, {
                    tag: 'pixie_glyph_glow:' + element,
                    audio: false,
                    interval: spec.interval,
                    maxParticles: spec.maxParticles,
                    radius: spec.radius,
                    opacityStart: spec.opacityStart,
                    scaleStart: spec.scaleStart,
                    scaleEnd: spec.scaleEnd,
                    colorStart: info.lightTint,
                    colorMid: info.tint,
                    colorEnd: info.darkTint
                });
            if (handle) {
                handle._pixieStrength = strength;
                this._glyphEmitters[element] = handle;
                this._glyphHandleCount++;
                this._glowPosX = null;
            }
        }
        if (this._glowActive) this._positionGlyphGlow();
    };

    PixiePie.prototype.refresh = function(points, unlocked, sockets) {
        points = clonePoints(points);
        this._points = points;
        this._sockets = cloneSockets(sockets, points);
        this._unlocked = !!unlocked;
        for (var p = 0; p < ELEMENTS.length; p++) {
            var pulseElement = ELEMENTS[p];
            var pulse = this._completionPulses[pulseElement];
            if (unlocked && points[pulseElement] >= 6) {
                if (pulse.frame < 0 && pulse.ambientFrame < 0 &&
                        pulse.ambientDelay < 0) {
                    this._scheduleAmbientPulse(pulse);
                }
                continue;
            }
            pulse.frame = -1;
            this._stopAmbientPulse(pulse, false);
            for (var s = 0; s < pulse.sprites.length; s++) {
                pulse.sprites[s].visible = false;
                pulse.sprites[s].opacity = 0;
            }
        }
        this._setTransform(this.sprites['1'], true, unlocked);
        for (var tier = 2; tier <= 3; tier++) {
            for (var i = 0; i < ELEMENTS.length; i++) {
                var element = ELEMENTS[i];
                var open = points[element] >= TIER_COSTS[tier - 1];
                this._setTransform(
                    this.sprites[tier + ':' + element], open,
                    unlocked);
            }
        }
        for (var g = 0; g < ELEMENTS.length; g++) {
            var glyphElement = ELEMENTS[g];
            // Tier 1 glow only after its point is allocated;
            // strength then escalates with element tier 1/2/3.
            this._glyphStrength[glyphElement] = unlocked ?
                tierForPoints(points[glyphElement]) : 0;
            var glyph = this.glyphSprites[glyphElement];
            var glyphKey = !unlocked ? 'teaser' :
                this._glyphStrength[glyphElement] > 0 ?
                'open' : 'locked';
            if (glyph._toneKey !== glyphKey) {
                glyph._toneKey = glyphKey;
                glyph.opacity = glyphKey === 'open' ? 255 :
                    glyphKey === 'locked' ? 118 : 92;
                if (glyph.setColorTone) {
                    glyph.setColorTone(glyphKey === 'open' ?
                        [0, 0, 0, 0] : glyphKey === 'locked' ?
                        [-105, -105, -105, 175] :
                        [-150, -150, -150, 190]);
                }
            }
        }
        this._syncGlyphGlow();
        this._updateGemMotes();
        this.ready();
    };

    function PixieVisual(scale, staticNative) {
        this.scale = scale || 1;
        this.staticNative = !!staticNative;
        this.tick = 0;
        this.centerX = 0;
        this.centerY = 0;
        this._points = { water: 1, earth: 0, fire: 0 };
        this._lastAllocated = 'water';
        this._unlocked = false;
        this._tiers = { water: 0, earth: 0, fire: 0 };
        this._assetsReady = false;
        this._socketBitmap = tierBitmap(1);
        this._gemBitmap = loadCenterpieceBitmap('gemstone',
            'img/menu/pixie_gemstone.png');
        if (!_assetCache.glow) {
            _assetCache.glow = radialBitmap(64, [
                [0, 'rgba(244,244,244,0.90)'],
                [0.42, 'rgba(244,244,244,0.42)'],
                [1, 'rgba(244,244,244,0)']
            ]);
            _assetCache.highlight = radialBitmap(36, [
                [0, 'rgba(244,244,244,0.95)'],
                [0.45, 'rgba(244,244,244,0.38)'],
                [1, 'rgba(244,244,244,0)']
            ]);
            _assetCache.particle = radialBitmap(8, [
                [0, 'rgba(244,244,244,1)'],
                [0.45, 'rgba(244,244,244,0.55)'],
                [1, 'rgba(244,244,244,0)']
            ]);
        }

        this.root = new Sprite();
        this.root.scale.x = this.scale;
        this.root.scale.y = this.scale;
        this.effectRoot = new Sprite();
        this.effectRoot.scale.x = this.scale;
        this.effectRoot.scale.y = this.scale;
        this.gems = {};

        var i, element, info, center, entry, particle;
        for (i = 0; i < ELEMENTS.length; i++) {
            element = ELEMENTS[i];
            info = ELEMENT_INFO[element];
            center = SOCKET_CENTERS[element];
            entry = {
                glow: new Sprite(_assetCache.glow),
                placementGlow: new Sprite(_assetCache.glow),
                gem: new Sprite(fallbackGemBitmap()),
                highlight: new Sprite(_assetCache.highlight),
                particles: [],
                placementOffsetY: 0,
                placementVelY: 0,
                placementFalling: false,
                placementGlowFrames: 0
            };
            entry.glow.anchor.x = 0.5;
            entry.glow.anchor.y = 0.5;
            entry.glow.x = center.x;
            entry.glow.y = center.y;
            entry.glow.tint = info.tint;
            entry.glow.blendMode = 1;
            entry.glow.visible = false;
            this.effectRoot.addChild(entry.glow);
            entry.placementGlow.anchor.x = 0.5;
            entry.placementGlow.anchor.y = 0.5;
            entry.placementGlow.x = center.x;
            entry.placementGlow.y = center.y;
            entry.placementGlow.tint = info.lightTint;
            entry.placementGlow.blendMode = 1;
            entry.placementGlow.visible = false;
            this.effectRoot.addChild(entry.placementGlow);
            this.gems[element] = entry;
        }

        this.socketSprite = new Sprite(fallbackSocketBitmap());
        this.socketSprite.anchor.x = 0.5;
        this.socketSprite.anchor.y = 0.5;
        this.root.addChild(this.socketSprite);

        for (i = 0; i < ELEMENTS.length; i++) {
            element = ELEMENTS[i];
            info = ELEMENT_INFO[element];
            center = SOCKET_CENTERS[element];
            entry = this.gems[element];
            entry.gem.anchor.x = 0.5;
            entry.gem.anchor.y = 0.5;
            entry.gem.x = center.x;
            entry.gem.y = center.y;
            entry.gem.tint = info.tint;
            entry.gem.visible = false;
            this.root.addChild(entry.gem);

            entry.highlight.anchor.x = 0.5;
            entry.highlight.anchor.y = 0.5;
            entry.highlight.x = center.x;
            entry.highlight.y = center.y;
            entry.highlight.tint = info.lightTint;
            entry.highlight.blendMode = 1;
            entry.highlight.visible = false;
            this.effectRoot.addChild(entry.highlight);

            for (var p = 0; p < GEM_PARTICLE_COUNTS[3]; p++) {
                particle = new Sprite(_assetCache.particle);
                particle.anchor.x = 0.5;
                particle.anchor.y = 0.5;
                particle.tint = info.lightTint;
                particle.blendMode = 1;
                particle.visible = false;
                particle._seed = p * 2.39996 + info.phase;
                particle._dir = (p % 2) ? -1 : 1;
                particle._radiusX = 6 + (p % 4) * 2.5;
                particle._radiusY = 4 + (p % 3) * 2.5;
                particle._riseOffset = p * 3.5;
                entry.particles.push(particle);
                this.effectRoot.addChild(particle);
            }
        }
        this._refreshAssets();
    }

    PixieVisual.prototype.setPosition = function(x, y) {
        this.centerX = x;
        this.centerY = y;
        this.root.x = x;
        this.root.y = y;
        this.effectRoot.x = x;
        this.effectRoot.y = y;
    };

    PixieVisual.prototype.triggerPlacement = function(element) {
        var entry = this.gems[element];
        if (!entry) return;
        // Relic-grid weight: the gem drops into its socket,
        // lands with a small bounce/squash, and the socket
        // flashes an element-colored glow on impact.
        entry.placementOffsetY = -30;
        entry.placementVelY = 1.4;
        entry.placementFalling = true;
        entry.placementGlowFrames = 0;
        entry._inactiveApplied = false;
        this._updateEffects();
    };

    PixieVisual.prototype.refresh = function(points, lastAllocated,
            unlocked, force) {
        this._points = clonePoints(points);
        this._lastAllocated = lastAllocated || 'water';
        this._unlocked = !!unlocked;
        for (var i = 0; i < ELEMENTS.length; i++) {
            var element = ELEMENTS[i];
            this._tiers[element] = this._unlocked ?
                tierForPoints(this._points[element]) : 0;
        }
        if (this._toneUnlocked !== this._unlocked) {
            this._toneUnlocked = this._unlocked;
            this.socketSprite.opacity = this._unlocked ? 255 : 190;
            if (this.socketSprite.setColorTone) {
                this.socketSprite.setColorTone(this._unlocked ?
                    [0, 0, 0, 0] : [-170, -170, -170, 170]);
            }
        }
        this._refreshAssets();
        this._updateEffects();
    };

    PixieVisual.prototype._refreshAssets = function() {
        if (this._assetsReady) return;
        var socketBitmap = bitmapReady(this._socketBitmap) ?
            this._socketBitmap : fallbackSocketBitmap();
        if (this.socketSprite.bitmap !== socketBitmap) {
            this.socketSprite.bitmap = socketBitmap;
        }
        var frameMode = socketBitmap === this._socketBitmap ?
            'authored' : 'fallback';
        if (this._assetFrameMode !== frameMode) {
            this._assetFrameMode = frameMode;
            if (frameMode === 'authored') {
                // Block: native center crop. Subview: PixiePie
                // owns the full tier-1 sprite, so this layer
                // stays hidden.
                this.socketSprite.setFrame(144, 144, 128, 128);
                this.socketSprite.visible = this.staticNative;
            } else {
                this.socketSprite.setFrame(0, 0, 128, 128);
                this.socketSprite.visible = true;
            }
        }
        var gemBitmap = bitmapReady(this._gemBitmap) ?
            this._gemBitmap : fallbackGemBitmap();
        for (var i = 0; i < ELEMENTS.length; i++) {
            var gem = this.gems[ELEMENTS[i]].gem;
            if (gem.bitmap !== gemBitmap) gem.bitmap = gemBitmap;
        }
        this._assetsReady = socketBitmap === this._socketBitmap &&
            gemBitmap === this._gemBitmap;
    };

    PixieVisual.prototype._updateEffects = function() {
        var tickPulse = this.tick * 0.043;
        var tickAngle = this.tick * 0.030;
        var tickRise = this.tick * 0.11;
        var tickScale = this.tick * 0.08;
        var tickOpacity = this.tick * 0.075;
        var tickHighlight = this.tick * 0.023;
        for (var i = 0; i < ELEMENTS.length; i++) {
            var element = ELEMENTS[i];
            var info = ELEMENT_INFO[element];
            var center = SOCKET_CENTERS[element];
            var entry = this.gems[element];
            var tier = this._tiers[element];
            var active = tier > 0;
            if (this.staticNative) {
                // Static native rendering cannot change between
                // refreshes; apply once per active-state (C3).
                if (entry._staticActive === active) continue;
                entry._staticActive = active;
                entry.gem.visible = active;
                entry.glow.visible = false;
                entry.highlight.visible = false;
                entry.gem.x = center.x;
                entry.gem.y = center.y;
                entry.gem.scale.x = 1;
                entry.gem.scale.y = 1;
                entry.gem.opacity = 255;
                entry.placementGlow.visible = false;
                for (var sp = 0; sp < entry.particles.length; sp++) {
                    entry.particles[sp].visible = false;
                }
                continue;
            }
            if (!active) {
                if (entry._inactiveApplied) continue;
                entry._inactiveApplied = true;
                entry.gem.visible = false;
                entry.glow.visible = false;
                entry.highlight.visible = false;
                entry.placementOffsetY = 0;
                entry.placementVelY = 0;
                entry.placementFalling = false;
                entry.placementGlowFrames = 0;
                entry.placementGlow.visible = false;
                entry.gem.y = center.y;
                for (var p = 0; p < entry.particles.length; p++) {
                    entry.particles[p].visible = false;
                }
                continue;
            }
            entry._inactiveApplied = false;
            entry.gem.visible = true;
            entry.glow.visible = true;
            entry.highlight.visible = true;
            if (entry.placementFalling) {
                entry.placementOffsetY += entry.placementVelY;
                if (entry.placementOffsetY >= 0) {
                    entry.placementOffsetY = 0;
                    entry.placementVelY = -2.6;
                    entry.placementFalling = false;
                    entry.placementGlowFrames = 18;
                } else {
                    entry.placementVelY += 0.55;
                }
            } else if (Math.abs(entry.placementOffsetY) > 0.01 ||
                    Math.abs(entry.placementVelY) > 0.01) {
                var springForce = -entry.placementOffsetY * 0.26;
                entry.placementVelY =
                    (entry.placementVelY + springForce) * 0.72;
                entry.placementOffsetY += entry.placementVelY;
                if (Math.abs(entry.placementOffsetY) < 0.05 &&
                        Math.abs(entry.placementVelY) < 0.05) {
                    entry.placementOffsetY = 0;
                    entry.placementVelY = 0;
                }
            }
            if (entry.placementGlowFrames > 0) {
                var glowProgress = 1 -
                    entry.placementGlowFrames / 18;
                entry.placementGlow.visible = true;
                entry.placementGlow.scale.x =
                    0.75 + glowProgress * 0.85;
                entry.placementGlow.scale.y =
                    entry.placementGlow.scale.x;
                entry.placementGlow.opacity = Math.round(
                    205 * (1 - glowProgress));
                entry.placementGlowFrames--;
            } else {
                entry.placementGlow.visible = false;
            }

            var pulse = Math.sin(tickPulse + info.phase);
            var gemPulse = 1 + pulse * 0.008;
            var squash = entry.placementGlowFrames > 14 ?
                (entry.placementGlowFrames - 14) / 4 : 0;
            entry.gem.y = center.y + entry.placementOffsetY;
            entry.gem.scale.x = gemPulse * (1 + squash * 0.12);
            entry.gem.scale.y = gemPulse * (1 - squash * 0.10);
            entry.gem.opacity = 235;

            var glowScale = 1.06 + pulse * 0.035;
            entry.glow.scale.x = glowScale;
            entry.glow.scale.y = glowScale;
            entry.glow.opacity = Math.round(76 + pulse * 11);

            var highlightAngle = tickHighlight + info.phase;
            entry.highlight.x = center.x +
                Math.cos(highlightAngle) * 6.5;
            entry.highlight.y = center.y - 2 +
                Math.sin(highlightAngle) * 4.5;
            var highlightScale = 0.65 + pulse * 0.035;
            entry.highlight.scale.x = highlightScale;
            entry.highlight.scale.y = highlightScale;
            entry.highlight.opacity = Math.round(116 + pulse * 14);

            var count = GEM_PARTICLE_COUNTS[1];
            for (var j = 0; j < entry.particles.length; j++) {
                var particle = entry.particles[j];
                var particleVisible = j < count;
                if (particle.visible !== particleVisible) {
                    particle.visible = particleVisible;
                }
                if (!particleVisible) continue;
                var angle = particle._seed +
                    tickAngle * particle._dir;
                particle.x = center.x +
                    Math.cos(angle) * particle._radiusX;
                particle.y = center.y +
                    Math.sin(angle) * particle._radiusY -
                    ((tickRise + particle._riseOffset) % 9) + 4.5;
                var particleScale = 0.55 +
                    Math.sin(tickScale + particle._seed) * 0.08;
                particle.scale.x = particleScale;
                particle.scale.y = particleScale;
                particle.opacity = Math.round(130 +
                    Math.sin(tickOpacity + particle._seed) * 26);
            }
        }
    };

    PixieVisual.prototype.update = function() {
        this.tick++;
        this._refreshAssets();
        this._updateEffects();
    };

    // Three short additive flow ribbons for the mini pie, each
    // pre-rendered once into its own block-sized bitmap so it can
    // wiggle independently while all three travel the same
    // circular direction. Each line is a tapered ribbon following
    // a wavy circular path built from quadratic Bezier spans
    // (A26), crest/trough phase offset between lines like stacked
    // wave lines. Spans stay short (about 86..103 degrees) and
    // radii rim-weighted (35..48) so the hub number remains clear
    // and the lines never leave the 128px pie (radius 56), even
    // at the extremes of the wiggle scale.
    var FLOW_LINES = [
        { radius: 48, wave: 2.0, phase: 0, start: -2.7,
          span: 1.8, width: 3.2, wigglePhase: 0 },
        { radius: 42, wave: 1.8, phase: 2.1, start: -0.55,
          span: 1.65, width: 2.8, wigglePhase: 2.2 },
        { radius: 36, wave: 1.6, phase: 4.2, start: 1.55,
          span: 1.5, width: 2.4, wigglePhase: 4.4 }
    ];
    var _flowBitmaps = [null, null, null];
    var BLOCK_FALLBACK_SECTORS = [
        [-Math.PI * 5 / 6, -Math.PI / 6, '#5b97cf'],
        [-Math.PI / 6, Math.PI / 2, '#d98a68'],
        [Math.PI / 2, Math.PI * 7 / 6, '#5da873']
    ];
    var BLOCK_FALLBACK_RADII = [27, 39, 51];
    var _blockLabelMetrics = null;
    function flowBitmap(index) {
        if (_flowBitmaps[index]) return _flowBitmaps[index];
        var size = 150, c = 75;
        var bmp = new Bitmap(size, size);
        var ctx = bmp._context;
        var line = FLOW_LINES[index];
        var passes = [
            { grow: 3.2, color: 'rgba(115,239,247,0.16)' },
            { grow: 1.4, color: 'rgba(115,239,247,0.30)' },
            { grow: 0, color: 'rgba(244,244,244,0.85)' }
        ];
        function pointAt(t) {
            var a = line.start + line.span * t;
            var r = line.radius +
                Math.sin(a * 3 + line.phase) * line.wave;
            return { x: c + Math.cos(a) * r,
                     y: c + Math.sin(a) * r, a: a };
        }
        var steps = 28, pts = [], i, t;
        for (i = 0; i <= steps; i++) {
            pts.push(pointAt(i / steps));
        }
        for (var pi = 0; pi < passes.length; pi++) {
            var pass = passes[pi];
            ctx.beginPath();
            for (i = 0; i <= steps; i++) {
                t = i / steps;
                var w = (line.width + pass.grow) *
                    Math.sin(Math.PI * Math.min(1,
                        Math.max(0, t)));
                w = Math.max(0.01, w);
                var nx = Math.cos(pts[i].a), ny = Math.sin(pts[i].a);
                var x = pts[i].x + nx * w / 2;
                var y = pts[i].y + ny * w / 2;
                if (i === 0) ctx.moveTo(x, y);
                else {
                    var prev = pts[i - 1];
                    var mx = (prev.x + pts[i].x) / 2 +
                        Math.cos((prev.a + pts[i].a) / 2) * w / 2;
                    var my = (prev.y + pts[i].y) / 2 +
                        Math.sin((prev.a + pts[i].a) / 2) * w / 2;
                    ctx.quadraticCurveTo(mx, my, x, y);
                }
            }
            for (i = steps; i >= 0; i--) {
                t = i / steps;
                var w2 = (line.width + pass.grow) *
                    Math.sin(Math.PI * Math.min(1,
                        Math.max(0, t)));
                w2 = Math.max(0.01, w2);
                var x2 = pts[i].x - Math.cos(pts[i].a) * w2 / 2;
                var y2 = pts[i].y - Math.sin(pts[i].a) * w2 / 2;
                if (i === steps) ctx.lineTo(x2, y2);
                else {
                    var nxt = pts[i + 1];
                    var mx2 = (nxt.x + pts[i].x) / 2 -
                        Math.cos((nxt.a + pts[i].a) / 2) * w2 / 2;
                    var my2 = (nxt.y + pts[i].y) / 2 -
                        Math.sin((nxt.a + pts[i].a) / 2) * w2 / 2;
                    ctx.quadraticCurveTo(mx2, my2, x2, y2);
                }
            }
            ctx.closePath();
            ctx.fillStyle = pass.color;
            ctx.fill();
        }
        bmp._setDirty();
        _flowBitmaps[index] = bmp;
        return bmp;
    }

    function PixieBlock(opts) {
        opts = opts || {};
        this.width = opts.width || 150;
        this.height = opts.height || 150;
        this.centerX = Math.floor(this.width / 2);
        this.centerY = Math.floor(this.height / 2);
        this.hovered = false;
        this.points = { water: 1, earth: 0, fire: 0 };
        this.lastAllocated = 'water';

        this.root = new Sprite();
        this.root._anchorX = opts.x || 0;
        this.root._anchorY = opts.y || 0;
        this.root.x = this.root._anchorX;
        this.root.y = this.root._anchorY;

        this.windowSprite = window.DoctrineCore.skin.createNineSlice(
            'img/menu/', 'pixie_window', {
                fallbackKind: 'status', corner: 32,
                width: this.width, height: this.height
            });
        this.windowSprite.x = 0;
        this.windowSprite.y = 0;
        this.root.addChild(this.windowSprite);

        this._miniPieBitmap = miniPieBitmap();
        this.miniPieSprite = new Sprite(this._miniPieBitmap);
        this.miniPieSprite.x = Math.floor((this.width - 128) / 2);
        this.miniPieSprite.y = Math.floor((this.height - 128) / 2);
        this.root.addChild(this.miniPieSprite);

        // Circular flow overlay: three additive lines above the
        // pie, below the count. Separate sprites so each line can
        // wiggle on its own phase while travelling together.
        this.flowSprites = [];
        for (var fi = 0; fi < FLOW_LINES.length; fi++) {
            var flowSprite = new Sprite(flowBitmap(fi));
            flowSprite.anchor.x = 0.5;
            flowSprite.anchor.y = 0.5;
            flowSprite.x = this.centerX;
            flowSprite.y = this.centerY;
            flowSprite.blendMode = 1;
            flowSprite.opacity = 0;
            flowSprite.visible = false;
            this.flowSprites.push(flowSprite);
            this.root.addChild(flowSprite);
        }
        this._flowOpacity = 0;
        this._flowRotation = 0;
        this._flowTick = 0;

        this.bitmap = new Bitmap(this.width, this.height);
        this.content = new Sprite(this.bitmap);
        this.root.addChild(this.content);

        this.syncFromCore(true);
    }

    PixieBlock.prototype.syncFromCore = function(force) {
        // Per-frame poll (Scene_PartyMenu.update): scalar
        // accessors only. PC.state() deep-clones the whole
        // Pixie state and clonePoints/spentFor added three more
        // objects every frame for a change check (C1/C2).
        var water, earth, fire, available, lastAllocated, unlocked;
        if (PC.allocatedPoints) {
            water = PC.allocatedPoints('water');
            earth = PC.allocatedPoints('earth');
            fire = PC.allocatedPoints('fire');
            available = PC.pointsAvailable();
            lastAllocated = PC.lastAllocatedElement ?
                PC.lastAllocatedElement() : 'water';
            unlocked = PC.isUnlocked();
        } else {
            var state = PC.state();
            water = state.points.water;
            earth = state.points.earth;
            fire = state.points.fire;
            available = PC.pointsAvailable();
            lastAllocated = state.lastAllocatedElement;
            unlocked = state.unlocked;
        }
        water = normalizedPoint(water);
        earth = normalizedPoint(earth);
        fire = normalizedPoint(fire);
        lastAllocated = lastAllocated || 'water';
        unlocked = !!unlocked;
        var blockReady = bitmapReady(this._miniPieBitmap);
        var changed = force || blockReady !== this._blockReady ||
            water !== this.points.water ||
            earth !== this.points.earth ||
            fire !== this.points.fire ||
            available !== this._pointsAvailable ||
            lastAllocated !== this.lastAllocated ||
            unlocked !== this._unlocked;
        if (changed) {
            this.points = {
                water: water, earth: earth, fire: fire
            };
            this._pointsAvailable = available;
            this._blockReady = blockReady;
            this.lastAllocated = lastAllocated;
            this._unlocked = unlocked;
            this.refresh();
        }
    };

    PixieBlock.prototype.refresh = function() {
        this.miniPieSprite.visible = !!this._blockReady;
        if (this._toneUnlocked !== this._unlocked) {
            this._toneUnlocked = this._unlocked;
            var opacity = this._unlocked ? 255 : 190;
            var tone = this._unlocked ? [0, 0, 0, 0] :
                [-170, -170, -170, 170];
            this.windowSprite.opacity = opacity;
            this.miniPieSprite.opacity = opacity;
            if (this.windowSprite.setColorTone) {
                this.windowSprite.setColorTone(tone);
            }
            if (this.miniPieSprite.setColorTone) {
                this.miniPieSprite.setColorTone(tone);
            }
        }
        this._draw();
    };

    PixieBlock.prototype.setHovered = function(hovered) {
        // Hover state is not drawn by _draw (focus snake/tone
        // are scene-owned); redrawing the identical bitmap on
        // every hover transition was pure waste (C4).
        this.hovered = !!hovered;
    };

    PixieBlock.prototype._draw = function() {
        var bmp = this.bitmap;
        var ctx = bmp._context;
        var unlocked = PC.isUnlocked();
        bmp.clear();
        ctx.save();
        if (!this._blockReady) {
            // Missing mini-pie fallback: same simplified wedges,
            // tier arcs, and center room over pixie_window,
            // drawn once per refresh.
            var sectors = BLOCK_FALLBACK_SECTORS;
            var radii = BLOCK_FALLBACK_RADII;
            ctx.lineWidth = 9;
            for (var si = 0; si < sectors.length; si++) {
                ctx.strokeStyle = sectors[si][2];
                for (var ri = 0; ri < radii.length; ri++) {
                    ctx.beginPath();
                    ctx.arc(this.centerX, this.centerY, radii[ri],
                        sectors[si][0] + 0.025,
                        sectors[si][1] - 0.025);
                    ctx.stroke();
                }
            }
            ctx.beginPath();
            ctx.arc(this.centerX, this.centerY, 23, 0,
                Math.PI * 2);
            ctx.fillStyle = '#262b44';
            ctx.fill();
            ctx.lineWidth = 3;
            ctx.strokeStyle = '#ffcd75';
            ctx.stroke();
        }
        bmp.outlineColor = 'rgba(38,43,68,0.92)';
        bmp.fontSize = 26;
        bmp.textColor = '#ffcd75';
        bmp.outlineWidth = 4;
        // Bitmap.drawText centers the advance box, but Dogica's
        // digit ink sits left and high inside that box. Center the
        // measured ink bounds on the mini-pie center instead; the
        // uniform outline does not move that center. The fallback
        // values are Dogica's digit bounds (ink x 100..600 of an
        // 800-unit advance, cap height 700 units, no descender).
        var label = unlocked ? String(PC.pointsAvailable()) : '?';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        // Ink metrics depend only on label + font; cache the
        // single last measurement instead of re-measuring on
        // every refresh (C2, bounded one entry).
        var cached = _blockLabelMetrics;
        if (!cached || cached.label !== label ||
                cached.fontFace !== bmp.fontFace ||
                cached.fontSize !== bmp.fontSize) {
            var fontName = bmp._makeFontNameText();
            ctx.font = fontName;
            var metrics = ctx.measureText(label);
            var inkLeft = metrics.actualBoundingBoxLeft;
            var inkRight = metrics.actualBoundingBoxRight;
            var inkAscent = metrics.actualBoundingBoxAscent;
            var inkDescent = metrics.actualBoundingBoxDescent;
            if (!(isFinite(inkLeft) && isFinite(inkRight) &&
                    isFinite(inkAscent) && isFinite(inkDescent))) {
                inkLeft = -bmp.fontSize / 8;
                inkRight = metrics.width - bmp.fontSize / 4;
                inkAscent = bmp.fontSize * 7 / 8;
                inkDescent = 0;
            }
            cached = {
                label: label, fontName: fontName,
                fontFace: bmp.fontFace,
                fontSize: bmp.fontSize, inkLeft: inkLeft,
                inkRight: inkRight, inkAscent: inkAscent,
                inkDescent: inkDescent, width: metrics.width
            };
            _blockLabelMetrics = cached;
        } else {
            // save/restore around the draw resets ctx.font;
            // reapply the cached font string for stroke/fill.
            ctx.font = cached.fontName;
        }
        var inkLeft = cached.inkLeft;
        var inkRight = cached.inkRight;
        var inkAscent = cached.inkAscent;
        var inkDescent = cached.inkDescent;
        var squeeze = Math.min(1,
            46 / Math.max(1, cached.width));
        var labelX = this.centerX -
            (inkRight - inkLeft) * squeeze / 2;
        var labelY = this.centerY +
            (inkAscent - inkDescent) / 2;
        ctx.strokeStyle = bmp.outlineColor;
        ctx.lineWidth = bmp.outlineWidth;
        ctx.lineJoin = 'round';
        ctx.strokeText(label, labelX, labelY, 46);
        ctx.fillStyle = bmp.textColor;
        ctx.fillText(label, labelX, labelY, 46);
        ctx.restore();
        bmp._setDirty();
    };

    PixieBlock.prototype.tooltipText = function() {
        if (!PC.isUnlocked()) return '??? · A companion yet to be found';
        var element = dominantFor(this.points, this.lastAllocated);
        return element ? 'Pixie · ' + ELEMENT_INFO[element].label +
            ' dominant · Open allocation' :
            'Pixie · No element allocated · Open allocation';
    };

    PixieBlock.prototype.update = function() {
        this.syncFromCore(false);
        // Flow only while unlocked with points to allocate.
        // Speed/opacity scale with the available count; all three
        // ribbons rotate together in one direction, each with a
        // soft independent wiggle: a small phase-offset rotation
        // sway plus radial breathing, so the lines undulate as
        // they travel. Scalar rotation/scale/opacity only on the
        // three cached sprites, no redraw (S24).
        var available = this._unlocked ?
            (this._pointsAvailable || 0) : 0;
        var target = available > 0 ?
            Math.min(255, 150 + available * 18) : 0;
        this._flowOpacity += (target - this._flowOpacity) * 0.06;
        if (Math.abs(target - this._flowOpacity) < 1) {
            this._flowOpacity = target;
        }
        var flowVisible = this._flowOpacity > 0.5;
        if (!flowVisible) {
            if (!this._flowHiddenApplied) {
                this._flowHiddenApplied = true;
                for (var hi = 0; hi < this.flowSprites.length;
                        hi++) {
                    this.flowSprites[hi].visible = false;
                }
            }
            return;
        }
        this._flowHiddenApplied = false;
        this._flowTick++;
        this._flowRotation +=
            0.004 + Math.min(available, 10) * 0.0009;
        var flowOpacity = Math.round(this._flowOpacity);
        var flowTickAngle = this._flowTick * 0.045;
        for (var fi = 0; fi < this.flowSprites.length; fi++) {
            var flowSprite = this.flowSprites[fi];
            flowSprite.visible = true;
            var phase = FLOW_LINES[fi].wigglePhase;
            var sway = Math.sin(flowTickAngle + phase);
            var breathe = Math.sin(
                flowTickAngle + phase + 1.1);
            flowSprite.opacity = flowOpacity;
            flowSprite.rotation =
                this._flowRotation + sway * 0.035;
            var flowScale = 1 + breathe * 0.018;
            flowSprite.scale.x = flowScale;
            flowSprite.scale.y = flowScale;
        }
    };

    window.PixiePartyMenu = {
        createBlock: function(opts) { return new PixieBlock(opts); },
        createVisual: function(scale, staticNative) {
            return new PixieVisual(scale, staticNative);
        },
        createPie: function() { return new PixiePie(); },
        PixiePie: PixiePie,
        pointBitmap: pointBitmap,
        pointCanvas: pointCanvas,
        pointReady: pointReady,
        gemReady: gemReady,
        tintedGemCanvas: tintedGemCanvas,
        untintedGemCanvas: untintedGemCanvas,
        PixieBlock: PixieBlock,
        PixieVisual: PixieVisual,
        ELEMENTS: ELEMENTS.slice(),
        ELEMENT_INFO: ELEMENT_INFO,
        TIER_COSTS: TIER_COSTS.slice(),
        TIER_SLOT_COUNTS: TIER_SLOT_COUNTS.slice(),
        SOCKET_CENTERS: SOCKET_CENTERS,
        clonePoints: clonePoints,
        cloneSockets: cloneSockets,
        socketsForPoints: socketsForPoints,
        socketIndex: socketIndex,
        tierUnlocked: tierUnlocked,
        spentFor: spentFor,
        tierForPoints: tierForPoints,
        dominantFor: dominantFor,
        shapePath: shapePath,
        slotPosition: slotPosition,
        slotState: slotState,
        drawCircle: drawCircle,
        drawSocket: drawSocket,
        drawSockets: drawSockets,
        drawAuthoredSockets: drawAuthoredSockets
    };
})();
