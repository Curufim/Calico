/*:
 * @plugindesc v1.1 PixiePartyMenu: non-interactive elemental summary block for Scene_PartyMenu.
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
 *
 * In the allocation subview the center gems are tier 1. Point
 * slots then fill sequentially outward: tier 2 = 2 square
 * slots, tier 3 = 3 five-point-diamond slots. All allocated
 * tiers use the element-tinted pixie_gemstone.png. The next
 * sequential socket is available; later sockets are locked.
 * Allocation-driven tier unlocks flash white, pop, and reveal
 * color from desaturation; relocks quickly dim/desaturate.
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
 * The grayscale gem is tinted by element. Glow, inner highlight,
 * and particle speed/intensity scale with the element tier.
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
    var GEM_PARTICLE_COUNTS = [0, 3, 5, 8];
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
            tint: 0x41a6f6, lightTint: 0x73eff7, phase: 0,
            descriptions: [
                'Healing assistance',
                'Stronger healing assistance',
                'Greatest healing assistance'
            ]
        },
        earth: {
            label: 'Earth', role: 'Utility', angle: Math.PI * 5 / 6,
            color: '#38b764', light: '#a7f070', dark: '#257179',
            tint: 0x38b764, lightTint: 0xa7f070, phase: 2.1,
            descriptions: [
                'Utility assistance',
                'Stronger utility assistance',
                'Greatest utility assistance'
            ]
        },
        fire: {
            label: 'Fire', role: 'Offensive', angle: Math.PI / 6,
            color: '#ef7d57', light: '#ffcd75', dark: '#b13e53',
            tint: 0xef7d57, lightTint: 0xffcd75, phase: 4.2,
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

    function clonePoints(points) {
        points = points || {};
        return {
            water: clamp(Math.round(Number(points.water) || 0), 0, 6),
            earth: clamp(Math.round(Number(points.earth) || 0), 0, 6),
            fire: clamp(Math.round(Number(points.fire) || 0), 0, 6)
        };
    }

    function spentFor(points) {
        points = clonePoints(points);
        return points.water + points.earth + points.fire;
    }

    function tierForPoints(points) {
        points = clamp(Math.round(Number(points) || 0), 0, 6);
        if (points >= 6) return 3;
        if (points >= 3) return 2;
        if (points >= 1) return 1;
        return 0;
    }

    function dominantFor(points, lastAllocated) {
        points = clonePoints(points);
        if (spentFor(points) <= 0) return null;
        var best = -1;
        var i, element;
        for (i = 0; i < ELEMENTS.length; i++) {
            if (points[ELEMENTS[i]] > best) best = points[ELEMENTS[i]];
        }
        if (lastAllocated && points[lastAllocated] === best) {
            return lastAllocated;
        }
        for (i = 0; i < ELEMENTS.length; i++) {
            element = ELEMENTS[i];
            if (points[element] === best) return element;
        }
        return 'water';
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

    function slotState(points, pointsAvailable, element, tier, slotIndex,
            unlocked) {
        if (!unlocked) return 'locked';
        var allocated = clonePoints(points)[element];
        var slotPoint = TIER_COSTS[tier - 1] + slotIndex + 1;
        if (slotPoint <= allocated) return 'allocated';
        if (slotPoint === allocated + 1 && pointsAvailable > 0) {
            return 'available';
        }
        return 'locked';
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
                clonePoints(points)[element] : 6;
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
            pointsAvailable, unlocked, highlight, hidden) {
        if (!unlocked) return;
        for (var e = 0; e < ELEMENTS.length; e++) {
            var element = ELEMENTS[e];
            for (var tier = 2; tier <= 3; tier++) {
                for (var slot = 0; slot < TIER_SLOT_COUNTS[tier];
                        slot++) {
                    var pos = slotPosition(cx, cy, element, tier, slot,
                        radii);
                    var state = slotState(points, pointsAvailable,
                        element, tier, slot, unlocked);
                    if (hidden && hidden.element === element &&
                            hidden.tier === tier &&
                            hidden.slot === slot) continue;
                    var highlighted = !!(highlight &&
                        highlight.element === element &&
                        highlight.tier === tier &&
                        highlight.slot === slot);
                    drawSocket(ctx, element, tier, pos.x, pos.y,
                        sizes[tier] + (highlighted ? 1 : 0), state,
                        unlocked, highlighted);
                }
            }
        }
    }

    function drawAuthoredSockets(ctx, cx, cy, radii, points,
            pointsAvailable, unlocked, highlight, hidden) {
        if (!unlocked) return;
        for (var e = 0; e < ELEMENTS.length; e++) {
            var element = ELEMENTS[e];
            var info = ELEMENT_INFO[element];
            for (var tier = 2; tier <= 3; tier++) {
                for (var slot = 0; slot < TIER_SLOT_COUNTS[tier];
                        slot++) {
                    var pos = slotPosition(cx, cy, element, tier,
                        slot, radii);
                    var state = slotState(points, pointsAvailable,
                        element, tier, slot, unlocked);
                    if (hidden && hidden.element === element &&
                            hidden.tier === tier &&
                            hidden.slot === slot) continue;
                    var highlighted = !!(highlight &&
                        highlight.element === element &&
                        highlight.tier === tier &&
                        highlight.slot === slot);
                    if (highlighted || state === 'available') {
                        ctx.save();
                        ctx.beginPath();
                        ctx.arc(pos.x, pos.y, highlighted ? 25 : 23,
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
                    drawSocket(ctx, element, tier, pos.x, pos.y,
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
                this.root.addChild(sprite);
            }
        }
        sprite = new Sprite(tierBitmap(1));
        sprite.anchor.x = 0.5;
        sprite.anchor.y = 0.5;
        sprite._toneKey = '';
        this.sprites['1'] = sprite;
        this.root.addChild(sprite);
        this.glyphSprites = {};
        this._glyphStrength = { water: 0, earth: 0, fire: 0 };
        this._glyphEmitters = {};
        this._glowActive = false;
        this._glowOffsetY = 0;
        this._points = { water: 0, earth: 0, fire: 0 };
        this._unlocked = false;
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
        for (var key in this.sprites) {
            if (!bitmapReady(this.sprites[key].bitmap)) {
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
        for (var key in this.sprites) {
            var sprite = this.sprites[key];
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
        if (this._glowActive) this._positionGlyphGlow();
        return changed;
    };

    PixiePie.prototype._applyBaseTransform = function(sprite) {
        var key = !this._unlocked ? 'teaser' :
            sprite._open ? 'open' : 'locked';
        sprite._toneKey = key;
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

    PixiePie.prototype._applyTierAnimation = function(sprite) {
        var anim = sprite._anim;
        if (!anim) return;
        var progress = clamp(anim.frame / anim.duration, 0, 1);
        var eased = 1 - Math.pow(1 - progress, 3);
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
        if (sprite.setColorTone) {
            sprite.setColorTone([tone, tone, tone, gray]);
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
        if (handle && handle.stop) handle.stop();
        this._glyphEmitters[element] = null;
    };

    PixiePie.prototype._positionGlyphGlow = function() {
        for (var i = 0; i < ELEMENTS.length; i++) {
            var element = ELEMENTS[i];
            var handle = this._glyphEmitters[element];
            if (!handle || !handle.emitters) continue;
            var pos = GLYPH_POSITIONS[element];
            for (var j = 0; j < handle.emitters.length; j++) {
                var emitter = handle.emitters[j];
                emitter.x = this.root.x + pos.x;
                emitter.y = this.root.y + this._glowOffsetY + pos.y;
            }
        }
    };

    PixiePie.prototype._syncGlyphGlow = function() {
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
                    colorEnd: parseInt(info.dark.slice(1), 16)
                });
            if (handle) {
                handle._pixieStrength = strength;
                this._glyphEmitters[element] = handle;
            }
        }
        if (this._glowActive) this._positionGlyphGlow();
    };

    PixiePie.prototype.refresh = function(points, unlocked) {
        points = clonePoints(points);
        this._points = points;
        this._unlocked = !!unlocked;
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
        this.socketSprite.opacity = this._unlocked ? 255 : 190;
        if (this.socketSprite.setColorTone) {
            this.socketSprite.setColorTone(this._unlocked ?
                [0, 0, 0, 0] : [-170, -170, -170, 170]);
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
        if (socketBitmap === this._socketBitmap) {
            // Block: native center crop. Subview: PixiePie owns
            // the full tier-1 sprite, so this layer stays hidden.
            this.socketSprite.setFrame(144, 144, 128, 128);
            this.socketSprite.visible = this.staticNative;
        } else {
            this.socketSprite.setFrame(0, 0, 128, 128);
            this.socketSprite.visible = true;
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
        for (var i = 0; i < ELEMENTS.length; i++) {
            var element = ELEMENTS[i];
            var info = ELEMENT_INFO[element];
            var center = SOCKET_CENTERS[element];
            var entry = this.gems[element];
            var tier = this._tiers[element];
            var active = tier > 0;
            entry.gem.visible = active;
            entry.glow.visible = active && !this.staticNative;
            entry.highlight.visible = active && !this.staticNative;
            if (this.staticNative) {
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

            var pulse = Math.sin(this.tick *
                (0.025 + tier * 0.018) + info.phase);
            var gemPulse = 1 + pulse * 0.008 * tier;
            var squash = entry.placementGlowFrames > 14 ?
                (entry.placementGlowFrames - 14) / 4 : 0;
            entry.gem.y = center.y + entry.placementOffsetY;
            entry.gem.scale.x = gemPulse * (1 + squash * 0.12);
            entry.gem.scale.y = gemPulse * (1 - squash * 0.10);
            entry.gem.opacity = 225 + tier * 10;

            var glowScale = 0.96 + tier * 0.10 +
                pulse * 0.035 * tier;
            entry.glow.scale.x = glowScale;
            entry.glow.scale.y = glowScale;
            entry.glow.opacity = Math.round(42 + tier * 34 +
                pulse * (6 + tier * 5));

            var highlightAngle = this.tick *
                (0.012 + tier * 0.011) + info.phase;
            entry.highlight.x = center.x +
                Math.cos(highlightAngle) * 6.5;
            entry.highlight.y = center.y - 2 +
                Math.sin(highlightAngle) * 4.5;
            var highlightScale = 0.52 + tier * 0.13 +
                pulse * 0.035 * tier;
            entry.highlight.scale.x = highlightScale;
            entry.highlight.scale.y = highlightScale;
            entry.highlight.opacity = Math.round(74 + tier * 42 +
                pulse * (8 + tier * 6));

            var count = GEM_PARTICLE_COUNTS[tier];
            for (var j = 0; j < entry.particles.length; j++) {
                var particle = entry.particles[j];
                particle.visible = j < count;
                if (!particle.visible) continue;
                var angle = particle._seed + this.tick *
                    (0.016 + tier * 0.014) *
                    (j % 2 ? -1 : 1);
                var radiusX = 6 + (j % 4) * 2.5;
                var radiusY = 4 + (j % 3) * 2.5;
                particle.x = center.x + Math.cos(angle) * radiusX;
                particle.y = center.y + Math.sin(angle) * radiusY -
                    ((this.tick * (0.06 + tier * 0.05) +
                    j * 3.5) % 9) + 4.5;
                var particleScale = 0.42 + tier * 0.13 +
                    Math.sin(this.tick * 0.08 + particle._seed) *
                    0.08;
                particle.scale.x = particleScale;
                particle.scale.y = particleScale;
                particle.opacity = Math.round(92 + tier * 38 +
                    Math.sin(this.tick * (0.05 + tier * 0.025) +
                    particle._seed) * (18 + tier * 8));
            }
        }
    };

    PixieVisual.prototype.update = function() {
        this.tick++;
        this._refreshAssets();
        this._updateEffects();
    };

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

        this.miniPieSprite = new Sprite(miniPieBitmap());
        this.miniPieSprite.x = Math.floor((this.width - 128) / 2);
        this.miniPieSprite.y = Math.floor((this.height - 128) / 2);
        this.root.addChild(this.miniPieSprite);

        this.bitmap = new Bitmap(this.width, this.height);
        this.content = new Sprite(this.bitmap);
        this.root.addChild(this.content);

        this.syncFromCore(true);
    }

    PixieBlock.prototype.syncFromCore = function(force) {
        var state = PC.state();
        var points = clonePoints(state.points);
        var available = PC.pointsAvailable();
        var blockReady = bitmapReady(miniPieBitmap());
        var changed = force || blockReady !== this._blockReady || spentFor(points) !== spentFor(this.points) ||
            points.water !== this.points.water ||
            points.earth !== this.points.earth ||
            points.fire !== this.points.fire ||
            available !== this._pointsAvailable ||
            state.lastAllocatedElement !== this.lastAllocated ||
            state.unlocked !== this._unlocked;
        this.points = points;
        this._pointsAvailable = available;
        this._blockReady = blockReady;
        this.lastAllocated = state.lastAllocatedElement || 'water';
        this._unlocked = !!state.unlocked;
        if (changed) this.refresh();
    };

    PixieBlock.prototype.refresh = function() {
        this.miniPieSprite.visible = !!this._blockReady;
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
        this._draw();
    };

    PixieBlock.prototype.setHovered = function(hovered) {
        hovered = !!hovered;
        if (this.hovered === hovered) return;
        this.hovered = hovered;
        this._draw();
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
            var sectors = [
                [-Math.PI * 5 / 6, -Math.PI / 6, '#5b97cf'],
                [-Math.PI / 6, Math.PI / 2, '#d98a68'],
                [Math.PI / 2, Math.PI * 7 / 6, '#5da873']
            ];
            var radii = [27, 39, 51];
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
        bmp.drawText(unlocked ? String(PC.pointsAvailable()) : '?',
            this.centerX - 23, this.centerY - 17, 46, 34, 'center');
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
    };

    window.PixiePartyMenu = {
        createBlock: function(opts) { return new PixieBlock(opts); },
        createVisual: function(scale, staticNative) {
            return new PixieVisual(scale, staticNative);
        },
        createPie: function() { return new PixiePie(); },
        PixiePie: PixiePie,
        pointBitmap: pointBitmap,
        pointReady: pointReady,
        gemReady: gemReady,
        tintedGemCanvas: tintedGemCanvas,
        PixieBlock: PixieBlock,
        PixieVisual: PixieVisual,
        ELEMENTS: ELEMENTS.slice(),
        ELEMENT_INFO: ELEMENT_INFO,
        TIER_COSTS: TIER_COSTS.slice(),
        TIER_SLOT_COUNTS: TIER_SLOT_COUNTS.slice(),
        SOCKET_CENTERS: SOCKET_CENTERS,
        clonePoints: clonePoints,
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
