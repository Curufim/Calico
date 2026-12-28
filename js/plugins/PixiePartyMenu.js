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
 * The Scene_PartyMenu block is one whole-surface button. It only
 * previews the three elemental pie slices, every point slot, and
 * the pixie floating in the center. It has no buttons, pool, or
 * socket interaction. Locked state hides every point/slot and
 * leaves the ??? teaser with a silhouette.
 *
 * Point slots fill sequentially from the center outward:
 * tier 1 = 1 triangle slot, tier 2 = 2 square slots,
 * tier 3 = 3 five-point-diamond slots. Allocated sockets contain
 * element-colored gems; the next sequential socket is available;
 * later sockets are locked/dimmed.
 *
 * Sprite groundwork:
 *   img/characters/pixie.png          base / locked silhouette
 *   img/characters/pixie_water.png    dominant water variant
 *   img/characters/pixie_earth.png    dominant earth variant
 *   img/characters/pixie_fire.png     dominant fire variant
 * The Pixie sheet is 384x240: 48x48 cells, 8 columns x 5 rows,
 * 8 frames per row; the first south-facing frame renders here.
 * With no allocated points the base pixie sheet is used.
 * Former Pixie sheets are not accepted. A 48x48 image renders
 * whole. A standard MV character sheet renders its
 * first south-facing frame. Missing art uses a procedural
 * placeholder; locked state renders a silhouette.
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
    var _spriteCache = {};
    var ELEMENT_INFO = {
        water: {
            label: 'Water', role: 'Healing', angle: -Math.PI / 2,
            color: '#41a6f6', light: '#73eff7', dark: '#3b5dc9',
            descriptions: [
                'Healing assistance',
                'Stronger healing assistance',
                'Greatest healing assistance'
            ]
        },
        earth: {
            label: 'Earth', role: 'Utility', angle: Math.PI * 5 / 6,
            color: '#38b764', light: '#a7f070', dark: '#257179',
            descriptions: [
                'Utility assistance',
                'Stronger utility assistance',
                'Greatest utility assistance'
            ]
        },
        fire: {
            label: 'Fire', role: 'Offensive', angle: Math.PI / 6,
            color: '#ef7d57', light: '#ffcd75', dark: '#b13e53',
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
            ctx.moveTo(cx, cy - radius);
            ctx.lineTo(cx + radius * 0.92, cy + radius * 0.72);
            ctx.lineTo(cx - radius * 0.92, cy + radius * 0.72);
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
        var bandInner = [centerR, ringRadii[0], ringRadii[1]];
        for (i = 0; i < ELEMENTS.length; i++) {
            element = ELEMENTS[i];
            info = ELEMENT_INFO[element];
            start = info.angle - Math.PI / 3;
            end = info.angle + Math.PI / 3;
            var allocated = points ?
                clonePoints(points)[element] : 6;
            for (var tier = 1; tier <= 3; tier++) {
                // A tier band stays dim until the previous tier
                // is fully allocated (tier2 needs 1 point,
                // tier3 needs 3 points in this element).
                var tierOpen = tier === 1 ||
                    allocated >= TIER_COSTS[tier - 1];
                ctx.save();
                ctx.beginPath();
                ctx.arc(cx, cy, ringRadii[tier - 1], start, end);
                ctx.arc(cx, cy, bandInner[tier - 1], end, start,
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
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, centerR, 0, Math.PI * 2);
        ctx.fillStyle = unlocked ? 'rgba(38,43,68,0.72)' :
            'rgba(38,43,68,0.88)';
        ctx.fill();
        ctx.strokeStyle = unlocked ? '#f4f4f4' : '#566c86';
        ctx.globalAlpha = 0.65;
        ctx.stroke();
        ctx.restore();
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
            pointsAvailable, unlocked, highlight) {
        if (!unlocked) return;
        for (var e = 0; e < ELEMENTS.length; e++) {
            var element = ELEMENTS[e];
            for (var tier = 1; tier <= 3; tier++) {
                for (var slot = 0; slot < TIER_SLOT_COUNTS[tier];
                        slot++) {
                    var pos = slotPosition(cx, cy, element, tier, slot,
                        radii);
                    var state = slotState(points, pointsAvailable,
                        element, tier, slot, unlocked);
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

    function PixieVisual(scale) {
        this.scale = scale || 1;
        this.tick = 0;
        this.centerX = 0;
        this.centerY = 0;
        this._spriteName = '';
        this._spriteBitmap = null;
        this._spriteReady = false;
        this._points = { water: 1, earth: 0, fire: 0 };
        this._lastAllocated = 'water';
        this._unlocked = false;

        this.root = new Sprite();
        this.fallback = new Sprite(new Bitmap(52, 44));
        this.fallback.anchor.x = 0.5;
        this.fallback.anchor.y = 0.5;
        this.fallback.scale.x = this.scale;
        this.fallback.scale.y = this.scale;
        this.root.addChild(this.fallback);

        this.centerSprite = new Sprite();
        this.centerSprite.anchor.x = 0.5;
        this.centerSprite.anchor.y = 0.5;
        this.centerSprite.visible = false;
        this.root.addChild(this.centerSprite);
    }

    PixieVisual.prototype.setPosition = function(x, y) {
        this.centerX = x;
        this.centerY = y;
        this.root.x = x;
        this.root.y = y;
        this.fallback.x = 0;
        this.fallback.y = 0;
        this.centerSprite.x = 0;
        this.centerSprite.y = 0;
    };

    PixieVisual.prototype.refresh = function(points, lastAllocated,
            unlocked, force) {
        this._points = clonePoints(points);
        this._lastAllocated = lastAllocated || 'water';
        this._unlocked = !!unlocked;
        this._refreshSprite(!!force);
    };

    PixieVisual.prototype._desiredSpriteName = function() {
        if (!this._unlocked) return 'pixie';
        var element = dominantFor(this._points,
            this._lastAllocated);
        return element ? 'pixie_' + element : 'pixie';
    };

    PixieVisual.prototype._drawFallback = function(element, unlocked) {
        var bmp = this.fallback.bitmap;
        var ctx = bmp._context;
        var info = ELEMENT_INFO[element] || {
            color: '#94b0c2', light: '#f4f4f4', dark: '#566c86'
        };
        bmp.clear();
        ctx.save();
        ctx.translate(26, 22);
        ctx.globalAlpha = unlocked ? 0.88 : 0.96;
        ctx.fillStyle = unlocked ? info.light : '#333c57';
        ctx.strokeStyle = unlocked ? info.dark : '#566c86';
        ctx.lineWidth = 1;
        var wing;
        for (wing = -1; wing <= 1; wing += 2) {
            ctx.beginPath();
            ctx.ellipse(wing * 10, -5, 11, 5, wing * -0.55,
                0, Math.PI * 2);
            ctx.fill(); ctx.stroke();
            ctx.beginPath();
            ctx.ellipse(wing * 9, 4, 9, 4, wing * 0.45,
                0, Math.PI * 2);
            ctx.fill(); ctx.stroke();
        }
        ctx.fillStyle = unlocked ? info.color : '#262b44';
        ctx.beginPath();
        ctx.ellipse(0, 5, 6, 10, 0, 0, Math.PI * 2);
        ctx.fill(); ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, -8, 7, 0, Math.PI * 2);
        ctx.fillStyle = unlocked ? '#f4f4f4' : '#333c57';
        ctx.fill(); ctx.stroke();
        if (unlocked) {
            ctx.fillStyle = '#262b44';
            ctx.fillRect(-3, -9, 2, 2);
            ctx.fillRect(2, -9, 2, 2);
        }
        ctx.restore();
        bmp._setDirty();
    };

    PixieVisual.prototype._refreshSprite = function(force) {
        var name = this._desiredSpriteName();
        var element = dominantFor(this._points, this._lastAllocated);
        if (force || name !== this._spriteName) {
            this._spriteName = name;
            if (!_spriteCache[name]) {
                // Bitmap.load directly: authored-later optional art
                // must not poison ImageManager readiness.
                _spriteCache[name] = Bitmap.load(
                    'img/characters/' + encodeURIComponent(name) + '.png');
                _spriteCache[name].smooth = false;
            }
            this._spriteBitmap = _spriteCache[name];
            this._spriteReady = false;
            this._drawFallback(element, this._unlocked);
        }
        var bmp = this._spriteBitmap;
        var ready = !!(bmp && bmp.isReady && bmp.isReady() &&
            bmp.width > 0 && bmp.height > 0 &&
            !(bmp.isError && bmp.isError()));
        if (!ready) {
            this.centerSprite.visible = false;
            this.fallback.visible = true;
            return;
        }
        if (!this._spriteReady || force) {
            this._spriteReady = true;
            var frameW, frameH, frameX = 0, frameY = 0;
            if (bmp.width === 48 && bmp.height === 48) {
                frameW = 48; frameH = 48;
            } else if (bmp.width === 384 && bmp.height === 240) {
                // Pixie sheet contract: 48x48 cells, 8x5.
                frameW = 48; frameH = 48;
            } else if ((bmp.width === 256 && bmp.height === 288) ||
                    (bmp.width === 192 && bmp.height === 288)) {
                // Former Pixie sheets: no compatibility.
                // Reject them here instead of slicing them as a
                // legacy MV sheet into a cut-off frame.
                this.centerSprite.visible = false;
                this.fallback.visible = true;
                return;
            } else if (bmp.width >= 96 && bmp.height >= 128 &&
                    bmp.width % 12 === 0 && bmp.height % 8 === 0) {
                frameW = bmp.width / 12;
                frameH = bmp.height / 8;
                frameX = frameW;
            } else if (bmp.width % 3 === 0 && bmp.height % 4 === 0) {
                frameW = bmp.width / 3;
                frameH = bmp.height / 4;
                frameX = frameW;
            } else {
                frameW = bmp.width;
                frameH = bmp.height;
            }
            this.centerSprite.bitmap = bmp;
            this.centerSprite.setFrame(frameX, frameY, frameW, frameH);
            var fit = Math.min(1, 48 / Math.max(frameW, frameH));
            if (frameW <= 48 && frameH <= 48) fit = 1;
            this.centerSprite.scale.x = fit * this.scale;
            this.centerSprite.scale.y = fit * this.scale;
            if (this._unlocked) {
                this.centerSprite.setColorTone([0, 0, 0, 0]);
                this.centerSprite.opacity = 255;
            } else {
                this.centerSprite.setColorTone([-255, -255, -255, 255]);
                this.centerSprite.opacity = 190;
            }
        }
        this.centerSprite.visible = true;
        this.fallback.visible = false;
    };

    PixieVisual.prototype.update = function() {
        this.tick++;
        var bob = Math.round(Math.sin(this.tick * 0.055) *
            1.5 * this.scale);
        this.fallback.y = bob;
        this.centerSprite.y = bob;
        this._refreshSprite(false);
    };

    function PixieBlock(opts) {
        opts = opts || {};
        this.width = opts.width || 150;
        this.height = opts.height || 150;
        this.centerX = Math.floor(this.width / 2);
        this.centerY = 82;
        this.circleRadius = 62;
        this.socketRadii = [0, 24, 42, 57];
        this.socketSizes = [0, 8, 9, 10];
        this.hovered = false;
        this.points = { water: 1, earth: 0, fire: 0 };
        this.lastAllocated = 'water';

        this.root = new Sprite();
        this.root._anchorX = opts.x || 0;
        this.root._anchorY = opts.y || 0;
        this.root.x = this.root._anchorX;
        this.root.y = this.root._anchorY;

        this.bitmap = new Bitmap(this.width, this.height);
        this.content = new Sprite(this.bitmap);
        this.root.addChild(this.content);

        this.visual = new PixieVisual(1);
        this.visual.setPosition(this.centerX, this.centerY);
        this.root.addChild(this.visual.root);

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
        this.visual.refresh(this.points, this.lastAllocated,
            PC.isUnlocked(), true);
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
        drawCircle(ctx, this.centerX, this.centerY, this.circleRadius,
            [32, 50, 62], unlocked, this.hovered, null, this.points);
        if (unlocked) {
            drawSockets(ctx, this.centerX, this.centerY,
                this.socketRadii, this.socketSizes, this.points,
                PC.pointsAvailable(), true, null);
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
        createVisual: function(scale) { return new PixieVisual(scale); },
        PixieBlock: PixieBlock,
        PixieVisual: PixieVisual,
        ELEMENTS: ELEMENTS.slice(),
        ELEMENT_INFO: ELEMENT_INFO,
        TIER_COSTS: TIER_COSTS.slice(),
        TIER_SLOT_COUNTS: TIER_SLOT_COUNTS.slice(),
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
