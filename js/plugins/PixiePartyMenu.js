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
 * The Scene_PartyMenu block is one whole-surface button showing
 * only the native-size three-socket sprite and its three native
 * gem sprites, always shown regardless of allocation or lock
 * state. It has no pie, rings, point slots, buttons, pool, or
 * interaction.
 *
 * In the allocation subview the center gems are tier 1. Point
 * slots then fill sequentially outward: tier 2 = 2 square
 * slots, tier 3 = 3 five-point-diamond slots. The next
 * sequential socket is available; later sockets are locked.
 *
 * Centerpiece assets:
 *   img/menu/pixie_sockets.png    128x128 three-socket frame
 *   img/menu/pixie_gemstone.png   36x36 grayscale round gem
 * Water/earth/fire gems occupy the top/lower-left/lower-right
 * sockets as the tier-1 point in the subview; the PartyMenu
 * block always shows all three gems.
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

        shapePath(ctx, tier, x, y, radius);
        if (state === 'allocated') {
            ctx.globalAlpha = unlocked ? 1 : 0.35;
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
        } else {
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
        this._socketBitmap = loadCenterpieceBitmap('sockets',
            'img/menu/pixie_sockets.png');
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
        this.centerY = 82;
        this.hovered = false;
        this.points = { water: 1, earth: 0, fire: 0 };
        this.lastAllocated = 'water';

        this.root = new Sprite();
        this.root._anchorX = opts.x || 0;
        this.root._anchorY = opts.y || 0;
        this.root.x = this.root._anchorX;
        this.root.y = this.root._anchorY;

        this.visual = new PixieVisual(1, true);
        this.visual.setPosition(this.centerX, this.centerY);
        this.root.addChild(this.visual.root);

        this.bitmap = new Bitmap(this.width, this.height);
        this.content = new Sprite(this.bitmap);
        this.root.addChild(this.content);
        this.root.addChild(this.visual.effectRoot);

        this.syncFromCore(true);
    }

    PixieBlock.prototype.syncFromCore = function(force) {
        var state = PC.state();
        var points = clonePoints(state.points);
        var changed = force || spentFor(points) !== spentFor(this.points) ||
            points.water !== this.points.water ||
            points.earth !== this.points.earth ||
            points.fire !== this.points.fire ||
            state.lastAllocatedElement !== this.lastAllocated ||
            state.unlocked !== this._unlocked;
        this.points = points;
        this.lastAllocated = state.lastAllocatedElement || 'water';
        this._unlocked = !!state.unlocked;
        if (changed) this.refresh();
    };

    PixieBlock.prototype.refresh = function() {
        this._draw();
        // Immutable centerpiece: sockets and all three gems are
        // always shown at tier 1, whatever the allocation is.
        this.visual.refresh({ water: 1, earth: 1, fire: 1 },
            'water', true, true);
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
        bmp.fontSize = 15;
        bmp.textColor = unlocked ? '#f4f4f4' : '#94b0c2';
        bmp.outlineColor = 'rgba(38,43,68,0.92)';
        bmp.outlineWidth = 3;
        bmp.drawText(unlocked ? 'Pixie' : '???', 12, 3, 64, 22, 'left');
        if (unlocked) {
            bmp.fontSize = 13;
            bmp.textColor = '#ffcd75';
            bmp.drawText(PC.pointsAvailable() + '/' + PC.pointsEarned(),
                this.width - 52, 5, 40, 20, 'right');
        }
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
        this.visual.update();
    };

    window.PixiePartyMenu = {
        createBlock: function(opts) { return new PixieBlock(opts); },
        createVisual: function(scale, staticNative) {
            return new PixieVisual(scale, staticNative);
        },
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
        drawSockets: drawSockets
    };
})();
