/*:
 * @plugindesc v1.2 PartyMenu_PixieSubMenu: 760x500 elemental point-slot allocation pie.
 * @author
 *
 * @help
 * PartyMenu_PixieSubMenu.js
 * ==========================
 * Load after DoctrineCore.js, PixieCore.js, PixiePartyMenu.js, and
 * Scene_PartyMenu.js. The Scene_PartyMenu pixie block is a single
 * whole-surface button that opens this window; allocation happens
 * only here.
 *
 * Layout: authored 416x416 tier sprites form the pie directly
 * over the PartyMenu paper, with
 * Points: available + pixie_point.png, point pool, Reset, and
 * Exit/Save beside it. The center gemstones are tier 1; tier 2
 * has 2 slots and tier 3 has 3 slots. Every allocated tier uses
 * the element-tinted pixie_gemstone.png. Slots fill sequentially
 * outward, so a later ring stays locked until the previous tier
 * is full. Placing a point drops the gemstone into its socket
 * with a bounce, squash, and element-colored socket glow.
 * Allocation-driven tier unlocks flash white and reveal color;
 * removing the gating point quickly relocks the tier. Element
 * glyphs overlay the pie with escalating pixie_glyph_glow.
 *
 * Interaction is staged until Save: click an available socket,
 * drag a pool point into it, drag the outermost allocated gem out
 * to remove one point, drag it to another element's next socket
 * to move one point, or fast double-click an allocated removable
 * socket to remove one point. Reset stages zero allocated points, leaving Pixie with no elemental skills until points are reassigned and saved.
 * Exit becomes Save after any staged change. Cancel/Esc discards
 * staged changes and returns to Scene_PartyMenu. Like the relic
 * grid subview, opening hides the main PartyMenu content, snake,
 * banner, and tooltip completely until close finishes. Locked
 * pixie opens as a read-only ??? teaser with empty sockets.
 */

(function() {
    'use strict';

    if (!window.DoctrineCore) {
        throw new Error('PartyMenu_PixieSubMenu requires DoctrineCore');
    }
    if (!window.PixieCore) {
        throw new Error('PartyMenu_PixieSubMenu requires PixieCore');
    }
    if (!window.PixiePartyMenu) {
        throw new Error('PartyMenu_PixieSubMenu requires PixiePartyMenu');
    }
    if (!window.Scene_PartyMenu) {
        throw new Error('PartyMenu_PixieSubMenu requires Scene_PartyMenu');
    }
    var DC = window.DoctrineCore;
    var PC = window.PixieCore;
    var PM = window.PixiePartyMenu;
    var ELEMENTS = PM.ELEMENTS;
    var ELEMENT_INFO = PM.ELEMENT_INFO;
    var TIER_SLOT_COUNTS = PM.TIER_SLOT_COUNTS;

    var PANEL_W = 760;
    var PANEL_H = 500;
    var PANEL_X = Math.floor(((Graphics.width || 960) - PANEL_W) / 2);
    var PANEL_Y = Math.floor(((Graphics.height || 540) - PANEL_H) / 2);
    var CENTER_X = 380; // panel center = screen center
    var CENTER_Y = 250;
    var CENTER_RADIUS = 64;
    var CIRCLE_RADIUS = 192;
    var RING_RADII = [128, CIRCLE_RADIUS];
    var SOCKET_RADII = [0, 0, 96, 160];
    var SOCKET_SIZES = [0, 21, 22, 22];
    var SIDE_X = 584;
    var SIDE_W = 160;
    var DOUBLE_CLICK_FRAMES = 18;
    var OPEN_FRAMES = DC.motion.STANDARD || 12;
    var CLOSE_FRAMES = DC.motion.FAST || 6;

    function clamp(value, min, max) {
        return Math.max(min, Math.min(max, value));
    }

    function sameSocket(a, b) {
        return !!(a && b && a.kind === 'socket' && b.kind === 'socket' &&
            a.element === b.element && a.tier === b.tier &&
            a.slot === b.slot);
    }

    function PixieSubMenuController(scene) {
        this._scene = scene;
        this._visible = false;
        this._closing = false;
        this._openProgress = 0;
        this._closeProgress = 0;
        this._openFrame = -1;
        this.hoverTarget = null;
        this.pressTarget = null;
        this.drag = null;
        this._lastAllocatedClick = null;
        this._placement = null;
        this.committedPoints = { water: 1, earth: 0, fire: 0 };
        this.committedLast = 'water';
        this.stagedPoints = { water: 1, earth: 0, fire: 0 };
        this.stagedLast = 'water';
        this._createLayers();
    }

    PixieSubMenuController.prototype._createLayers = function() {
        this._rootLayer = new Sprite();
        this._rootLayer.visible = false;
        this._scene.addChild(this._rootLayer);

        // No full-screen dim/desaturation backdrop: the drifting
        // paper background remains at full strength behind Pixie.
        // Removing the layer also removes one full-screen alpha
        // composite from every Pixie-menu frame (S24).
        this._backdrop = null;

        this.pie = PM.createPie();
        this.pie.setPosition(PANEL_X + CENTER_X,
            PANEL_Y + CENTER_Y);
        this._rootLayer.addChild(this.pie.root);
        this._pointReady = false;

        this.visual = PM.createVisual(1);
        this.visual.setPosition(PANEL_X + CENTER_X, PANEL_Y + CENTER_Y);
        this._rootLayer.addChild(this.visual.root);

        this._bitmap = new Bitmap(PANEL_W, PANEL_H);
        this._content = new Sprite(this._bitmap);
        this._content.x = PANEL_X;
        this._content.y = PANEL_Y;
        this._rootLayer.addChild(this._content);
        this._rootLayer.addChild(this.visual.effectRoot);

        this._placementGlow = new Sprite(this._makeGlowBitmap());
        this._placementGlow.anchor.x = 0.5;
        this._placementGlow.anchor.y = 0.5;
        this._placementGlow.blendMode = 1;
        this._placementGlow.visible = false;
        this._rootLayer.addChild(this._placementGlow);
        this._placementSprite = new Sprite(new Bitmap(96, 96));
        this._placementSprite.anchor.x = 0.5;
        this._placementSprite.anchor.y = 0.5;
        this._placementSprite.visible = false;
        this._rootLayer.addChild(this._placementSprite);

        this.dragSprite = new Sprite(new Bitmap(64, 64));
        this.dragSprite.anchor.x = 0.5;
        this.dragSprite.anchor.y = 0.5;
        this.dragSprite.visible = false;
        this._rootLayer.addChild(this.dragSprite);

        this.resetButton = this._makeButton('Reset');
        this.resetButton.setBasePos(PANEL_X + SIDE_X,
            PANEL_Y + 386);
        this._rootLayer.addChild(this.resetButton);

        this.exitButton = this._makeButton('Exit');
        this.exitButton.setBasePos(PANEL_X + SIDE_X,
            PANEL_Y + 430);
        this._rootLayer.addChild(this.exitButton);

        this._tooltipSpr = DC.tooltip.create({
            fontSize: 14, border: '#f7b643',
            offsetX: 12, offsetY: -30
        });
        this._rootLayer.addChild(this._tooltipSpr);
        this._tooltipOpacity = 0;
        this._hoverKey = '';
    };

    PixieSubMenuController.prototype._makeGlowBitmap = function() {
        var bmp = new Bitmap(96, 96);
        var ctx = bmp._context;
        var gradient = ctx.createRadialGradient(48, 48, 0,
            48, 48, 48);
        gradient.addColorStop(0, 'rgba(244,244,244,0.95)');
        gradient.addColorStop(0.42, 'rgba(244,244,244,0.42)');
        gradient.addColorStop(1, 'rgba(244,244,244,0)');
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, 96, 96);
        bmp._setDirty();
        bmp.smooth = true;
        return bmp;
    };

    PixieSubMenuController.prototype._socketForPoint = function(
            element, point) {
        if (point <= 1) return { element: element, tier: 1, slot: 0 };
        if (point <= 3) {
            return { element: element, tier: 2, slot: point - 2 };
        }
        return { element: element, tier: 3, slot: point - 4 };
    };

    PixieSubMenuController.prototype._triggerPlacement = function(
            element) {
        var target = this._socketForPoint(element,
            this.stagedPoints[element]);
        this._placement = null;
        this._placementSprite.visible = false;
        this._placementGlow.visible = false;
        if (target.tier === 1) {
            this.visual.triggerPlacement(element);
            return;
        }
        var pos = PM.slotPosition(CENTER_X, CENTER_Y, element,
            target.tier, target.slot, SOCKET_RADII);
        var info = ELEMENT_INFO[element];
        var bmp = this._placementSprite.bitmap;
        var ctx = bmp._context;
        bmp.clear();
        var gemCanvas = PM.tintedGemCanvas(element);
        ctx.save();
        if (gemCanvas) {
            ctx.drawImage(gemCanvas, 30, 30, 36, 36);
        } else {
            var radius = 16;
            PM.shapePath(ctx, target.tier, 48, 48, radius);
            ctx.fillStyle = info.color;
            ctx.fill();
            ctx.lineWidth = 1;
            ctx.strokeStyle = info.dark;
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(48, 48 - radius * 0.72);
            ctx.lineTo(48 + radius * 0.42, 48);
            ctx.lineTo(48, 48 + radius * 0.72);
            ctx.lineTo(48 - radius * 0.42, 48);
            ctx.closePath();
            ctx.globalAlpha = 0.42;
            ctx.fillStyle = info.light;
            ctx.fill();
            ctx.beginPath();
            ctx.arc(48 - radius * 0.28, 48 - radius * 0.34,
                Math.max(1.4, radius * 0.14), 0, Math.PI * 2);
            ctx.globalAlpha = 0.9;
            ctx.fillStyle = '#f4f4f4';
            ctx.fill();
        }
        ctx.restore();
        bmp._setDirty();
        this._placement = {
            element: element, tier: target.tier, slot: target.slot,
            x: pos.x, y: pos.y, offsetY: -34, velY: 1.4,
            falling: true, glowFrames: 0
        };
        this._placementSprite.x = PANEL_X + pos.x;
        this._placementSprite.y = PANEL_Y + pos.y - 34;
        this._placementSprite.scale.x = 1.08;
        this._placementSprite.scale.y = 1.08;
        this._placementSprite.visible = true;
        this._placementGlow.x = PANEL_X + pos.x;
        this._placementGlow.y = PANEL_Y + pos.y;
        this._placementGlow.tint = info.lightTint;
        this._placementGlow.visible = false;
        this._draw();
    };

    PixieSubMenuController.prototype._updatePlacement = function() {
        var placement = this._placement;
        if (!placement) return;
        if (placement.falling) {
            placement.offsetY += placement.velY;
            if (placement.offsetY >= 0) {
                placement.offsetY = 0;
                placement.velY = -2.6;
                placement.falling = false;
                placement.glowFrames = 18;
                this._draw();
            } else {
                placement.velY += 0.55;
            }
        } else if (Math.abs(placement.offsetY) > 0.01 ||
                Math.abs(placement.velY) > 0.01) {
            var springForce = -placement.offsetY * 0.26;
            placement.velY = (placement.velY + springForce) * 0.72;
            placement.offsetY += placement.velY;
            if (Math.abs(placement.offsetY) < 0.05 &&
                    Math.abs(placement.velY) < 0.05) {
                placement.offsetY = 0;
                placement.velY = 0;
            }
        }
        var squash = placement.glowFrames > 14 ?
            (placement.glowFrames - 14) / 4 : 0;
        this._placementSprite.y = PANEL_Y + placement.y +
            placement.offsetY;
        this._placementSprite.scale.x = 1 + squash * 0.12;
        this._placementSprite.scale.y = 1 - squash * 0.10;
        if (placement.glowFrames > 0) {
            var progress = 1 - placement.glowFrames / 18;
            var glowScale = 0.75 + progress * 0.85;
            this._placementGlow.visible = true;
            this._placementGlow.scale.x = glowScale;
            this._placementGlow.scale.y = glowScale;
            this._placementGlow.opacity = Math.round(
                205 * (1 - progress));
            placement.glowFrames--;
        } else if (!placement.falling &&
                placement.offsetY === 0 && placement.velY === 0) {
            this._placement = null;
            this._placementSprite.visible = false;
            this._placementGlow.visible = false;
            this._draw();
        }
    };

    PixieSubMenuController.prototype._makeButton = function(label) {
        var width = Math.max(160, DC.button.width(label));
        var button = DC.button.create({
            label: label, sheet: 'button', dir: 'img/shared/',
            width: width, height: 36, fontSize: 15,
            leftW: 12, midW: 17, rightW: 12, srcH: 36
        });
        button._btnW = width;
        button._btnH = 36;
        return button;
    };

    PixieSubMenuController.prototype.isVisible = function() {
        return this._visible;
    };

    PixieSubMenuController.prototype._setMainMenuVisible =
            function(visible) {
        // Mirror PartyMenu_RelicGridSubView: the main menu is not
        // dimmed behind this page, it is removed from presentation
        // entirely. Scene background remains, as in relic grid.
        if (this._scene._contentRoot) {
            this._scene._contentRoot.visible = visible;
        }
        if (this._scene._snakeSprite) {
            this._scene._snakeSprite.visible = visible;
        }
        if (this._scene._subPanelBanner) {
            this._scene._subPanelBanner.visible = false;
        }
        if (this._scene._tooltipSpr) {
            this._scene._tooltipSpr.visible = visible;
        }
    };

    PixieSubMenuController.prototype.open = function() {
        var state = PC.state();
        this.committedPoints = PM.clonePoints(state.points);
        this.committedLast = state.lastAllocatedElement || 'water';
        this.stagedPoints = PM.clonePoints(state.points);
        this.stagedLast = this.committedLast;
        this.hoverTarget = null;
        this.pressTarget = null;
        this.drag = null;
        this._lastAllocatedClick = null;
        this._placement = null;
        this._placementSprite.visible = false;
        this._placementGlow.visible = false;
        this._visible = true;
        this._closing = false;
        this._openProgress = 0;
        this._closeProgress = 0;
        this._openFrame = Graphics.frameCount || 0;
        this._setMainMenuVisible(false);
        this._rootLayer.visible = true;
        this.refresh();
        this._applyTransform();
        return true;
    };

    PixieSubMenuController.prototype.close = function() {
        if (!this._visible || this._closing) return false;
        this._closing = true;
        this._closeProgress = 0;
        this.pressTarget = null;
        this.drag = null;
        this.dragSprite.visible = false;
        this.pie.setGlyphGlowActive(false, this._rootLayer.y);
        this._resetTooltip();
        return true;
    };

    PixieSubMenuController.prototype._finishClose = function() {
        this._visible = false;
        this._closing = false;
        this.pie.setGlyphGlowActive(false, 0);
        this._rootLayer.visible = false;
        this._setMainMenuVisible(true);
        if (this._scene._activeSubPanel === 'pixie') {
            this._scene._activeSubPanel = null;
        }
        this._scene._refreshSubPanelBanner();
        this._scene._setFocusKey('pixie', true);
        this._scene._refreshAll();
    };

    PixieSubMenuController.prototype.isDirty = function() {
        for (var i = 0; i < ELEMENTS.length; i++) {
            var element = ELEMENTS[i];
            if (this.stagedPoints[element] !==
                    this.committedPoints[element]) return true;
        }
        return this.stagedLast !== this.committedLast;
    };

    PixieSubMenuController.prototype.pointsAvailable = function() {
        return Math.max(0, PC.pointsEarned() -
            PM.spentFor(this.stagedPoints));
    };

    PixieSubMenuController.prototype.socketState = function(element,
            tier, slot) {
        return PM.slotState(this.stagedPoints, this.pointsAvailable(),
            element, tier, slot, PC.isUnlocked());
    };

    PixieSubMenuController.prototype._isNextSocket = function(element,
            tier, slot) {
        var slotPoint = PM.TIER_COSTS[tier - 1] + slot + 1;
        return slotPoint === this.stagedPoints[element] + 1;
    };

    PixieSubMenuController.prototype._isRemovableSocket = function(
            element, tier, slot) {
        var slotPoint = PM.TIER_COSTS[tier - 1] + slot + 1;
        return PC.isUnlocked() &&
            slotPoint === this.stagedPoints[element] &&
            this.stagedPoints[element] > 0;
    };

    PixieSubMenuController.prototype.refresh = function() {
        this.pie.refresh(this.stagedPoints, PC.isUnlocked());
        this._draw();
        this._refreshButtons();
        this.visual.refresh(this.stagedPoints, this.stagedLast,
            PC.isUnlocked(), true);
    };

    PixieSubMenuController.prototype._refreshButtons = function() {
        var dirty = this.isDirty();
        var label = dirty ? 'Save' : 'Exit';
        if (this.exitButton._label !== label) {
            this.exitButton.setLabel(label);
            this.exitButton._redraw();
        }
        this.resetButton.setEnabled(PC.isUnlocked() &&
            PM.spentFor(this.stagedPoints) > 0);
        this.exitButton.setEnabled(true);
    };

    PixieSubMenuController.prototype._draw = function() {
        var bmp = this._bitmap;
        var ctx = bmp._context;
        var unlocked = PC.isUnlocked();
        bmp.clear();
        ctx.save();

        var authored = this.pie.ready();
        if (!authored) {
            PM.drawCircle(ctx, CENTER_X, CENTER_Y, CIRCLE_RADIUS,
                RING_RADII, unlocked, false, CENTER_RADIUS,
                this.stagedPoints);
        }
        if (unlocked) {
            var highlight = this.drag && this.drag.target &&
                    this.drag.target.kind === 'socket' ?
                this.drag.target : this.hoverTarget;
            var hidden = this._placement &&
                    this._placement.falling ?
                this._placement : null;
            if (authored) {
                PM.drawAuthoredSockets(ctx, CENTER_X, CENTER_Y,
                    SOCKET_RADII, this.stagedPoints,
                    this.pointsAvailable(), true, highlight,
                    hidden);
            } else {
                PM.drawSockets(ctx, CENTER_X, CENTER_Y,
                    SOCKET_RADII, SOCKET_SIZES, this.stagedPoints,
                    this.pointsAvailable(), true, highlight,
                    hidden);
            }
        } else if (!authored) {
            // Read-only teaser: socket silhouettes only, no points.
            for (var e = 0; e < ELEMENTS.length; e++) {
                for (var tier = 2; tier <= 3; tier++) {
                    for (var slot = 0; slot < TIER_SLOT_COUNTS[tier];
                            slot++) {
                        var pos = PM.slotPosition(CENTER_X, CENTER_Y,
                            ELEMENTS[e], tier, slot, SOCKET_RADII);
                        PM.drawSocket(ctx, ELEMENTS[e], tier, pos.x,
                            pos.y, SOCKET_SIZES[tier], 'locked',
                            false, false);
                    }
                }
            }
        }

        this._drawSidePanel(bmp, ctx, unlocked);
        ctx.restore();
        bmp._setDirty();
    };

    PixieSubMenuController.prototype._poolPosition = function(index) {
        var col = index % 5;
        var row = Math.floor(index / 5);
        return {
            x: SIDE_X + 14 + col * 32,
            y: 76 + row * 34
        };
    };

    PixieSubMenuController.prototype._drawSidePanel = function(bmp, ctx,
            unlocked) {
        // Only available Points beside the centered circle;
        // element/tier labels and instructions are removed.
        // Buttons are separate sprites below the point pool.
        bmp.fontSize = 16;
        bmp.textColor = unlocked ? '#ffcd75' : '#94b0c2';
        bmp.outlineColor = 'rgba(38,43,68,0.92)';
        bmp.outlineWidth = 3;
        if (unlocked) {
            var pointsLabel = 'Points: ' + this.pointsAvailable();
            var labelWidth = bmp.measureTextWidth(pointsLabel);
            var groupWidth = labelWidth + 4 + 32;
            var groupX = SIDE_X + SIDE_W - groupWidth;
            bmp.drawText(pointsLabel, groupX, 24,
                labelWidth, 24, 'left');
            if (PM.pointReady()) {
                ctx.drawImage(PM.pointBitmap()._canvas,
                    groupX + labelWidth + 4, 20, 32, 32);
            } else {
                PM.shapePath(ctx, 3,
                    groupX + labelWidth + 20, 36, 11);
                ctx.fillStyle = '#ffcd75';
                ctx.fill();
                ctx.lineWidth = 1;
                ctx.strokeStyle = '#262b44';
                ctx.stroke();
            }
        } else {
            bmp.drawText('???', SIDE_X, 24, SIDE_W, 24, 'right');
        }
        if (!unlocked) return;
        var earned = PC.pointsEarned();
        var available = this.pointsAvailable();
        for (var i = 0; i < earned; i++) {
            var pos = this._poolPosition(i);
            var isAvailable = i < available;
            var hovered = this.hoverTarget &&
                this.hoverTarget.kind === 'pool';
            ctx.save();
            if (hovered && isAvailable) {
                ctx.beginPath();
                ctx.arc(pos.x, pos.y, 17, 0, Math.PI * 2);
                ctx.globalAlpha = 0.28;
                ctx.fillStyle = '#ffcd75';
                ctx.fill();
            }
            ctx.globalAlpha = isAvailable ? 1 : 0.28;
            if (PM.pointReady()) {
                var pointBmp = PM.pointBitmap();
                ctx.drawImage(pointBmp._canvas, pos.x - 16,
                    pos.y - 16, 32, 32);
            } else {
                PM.shapePath(ctx, 3, pos.x, pos.y,
                    hovered && isAvailable ? 13 : 11);
                ctx.fillStyle = isAvailable ? '#ffcd75' : '#566c86';
                ctx.fill();
                ctx.lineWidth = 1;
                ctx.strokeStyle = '#262b44';
                ctx.stroke();
            }
            ctx.restore();
        }
    };

    PixieSubMenuController.prototype._applyTransform = function() {
        var progress, eased, offsetY, opacity;
        if (this._closing) {
            progress = clamp(this._closeProgress, 0, 1);
            eased = DC.motion.easeInCubic(progress);
            offsetY = Math.round(eased * 14);
            opacity = Math.round(255 * (1 - eased));
        } else {
            progress = clamp(this._openProgress, 0, 1);
            eased = DC.motion.easeOutCubic(progress);
            offsetY = Math.round((1 - eased) * 14);
            opacity = Math.round(255 * eased);
        }
        this._rootLayer.y = offsetY;
        this._rootLayer.opacity = opacity;
    };

    PixieSubMenuController.prototype._local = function(px, py) {
        return { x: px - PANEL_X, y: py - PANEL_Y - this._rootLayer.y };
    };

    PixieSubMenuController.prototype.hitAt = function(px, py) {
        var local = this._local(px, py);
        if (local.x < 0 || local.y < 0 || local.x > PANEL_W ||
                local.y > PANEL_H) {
            return { kind: 'outside', x: local.x, y: local.y };
        }
        var buttons = [
            { kind: 'reset', sprite: this.resetButton,
                x: SIDE_X, y: 386 },
            { kind: 'exit', sprite: this.exitButton,
                x: SIDE_X, y: 430 }
        ];
        for (var b = 0; b < buttons.length; b++) {
            var button = buttons[b];
            if (local.x >= button.x &&
                    local.x <= button.x + button.sprite._btnW &&
                    local.y >= button.y &&
                    local.y <= button.y + button.sprite._btnH) {
                return { kind: button.kind, x: local.x, y: local.y };
            }
        }
        var nearest = null;
        var nearestDistance = 34 * 34;
        for (var g = 0; g < ELEMENTS.length; g++) {
            var gemElement = ELEMENTS[g];
            var center = PM.SOCKET_CENTERS[gemElement];
            var gdx = local.x - (CENTER_X + center.x);
            var gdy = local.y - (CENTER_Y + center.y);
            var gemDistance = gdx * gdx + gdy * gdy;
            if (gemDistance <= 26 * 26 &&
                    gemDistance <= nearestDistance) {
                nearestDistance = gemDistance;
                nearest = {
                    kind: 'socket', element: gemElement,
                    tier: 1, slot: 0, x: local.x, y: local.y
                };
            }
        }
        for (var e = 0; e < ELEMENTS.length; e++) {
            var element = ELEMENTS[e];
            for (var tier = 2; tier <= 3; tier++) {
                for (var slot = 0; slot < TIER_SLOT_COUNTS[tier];
                        slot++) {
                    var pos = PM.slotPosition(CENTER_X, CENTER_Y,
                        element, tier, slot, SOCKET_RADII);
                    var dx = local.x - pos.x;
                    var dy = local.y - pos.y;
                    var distance = dx * dx + dy * dy;
                    if (distance <= nearestDistance) {
                        nearestDistance = distance;
                        nearest = {
                            kind: 'socket', element: element,
                            tier: tier, slot: slot,
                            x: local.x, y: local.y
                        };
                    }
                }
            }
        }
        if (nearest) return nearest;
        if (PC.isUnlocked() && local.x >= SIDE_X - 8 &&
                local.y >= 54 && local.y <= 126) {
            for (var i = 0; i < PC.pointsEarned(); i++) {
                var pool = this._poolPosition(i);
                if (Math.abs(local.x - pool.x) <= 16 &&
                        Math.abs(local.y - pool.y) <= 16) {
                    return { kind: 'pool', index: i,
                        x: local.x, y: local.y };
                }
            }
            return { kind: 'pool', index: -1, x: local.x, y: local.y };
        }
        return { kind: 'panel', x: local.x, y: local.y };
    };

    PixieSubMenuController.prototype._setHoverTarget = function(target) {
        var old = this.hoverTarget;
        var changed = (!old && !!target) || (!!old && !target) ||
            (old && target && (old.kind !== target.kind ||
                old.element !== target.element || old.tier !== target.tier ||
                old.slot !== target.slot));
        this.hoverTarget = target;
        this.resetButton.setHovered(!!target && target.kind === 'reset');
        this.exitButton.setHovered(!!target && target.kind === 'exit');
        if (changed) {
            if (target && (target.kind === 'socket' ||
                    target.kind === 'pool')) {
                DC.audio.hover();
            }
            this._draw();
        }
    };

    PixieSubMenuController.prototype.tooltipFor = function(target) {
        if (!target) return '';
        if (!PC.isUnlocked()) {
            return target.kind === 'exit' ? 'Return' :
                '??? · A companion yet to be found';
        }
        if (target.kind === 'reset') return 'Reset Pixie allocation';
        if (target.kind === 'exit') {
            return this.isDirty() ? 'Save Pixie allocation' : 'Return';
        }
        if (target.kind === 'pool') {
            return 'Pixie points · ' + this.pointsAvailable() +
                ' available · Drag to the next socket';
        }
        if (target.kind === 'socket') {
            var info = ELEMENT_INFO[target.element];
            var state = this.socketState(target.element, target.tier,
                target.slot);
            var text = info.label + ' Tier ' + target.tier +
                (target.tier === 1 ? ' · Gemstone' :
                    ' · Point ' + (target.slot + 1) + '/' +
                    TIER_SLOT_COUNTS[target.tier]) + ' · ' +
                info.descriptions[target.tier - 1];
            if (target.element === 'water' && target.tier === 1) {
                text += ' · Default point, freely reallocatable';
            } else if (state === 'available') {
                text += ' · Click or drop a point';
            } else if (state === 'allocated') {
                text += this._isRemovableSocket(target.element,
                    target.tier, target.slot) ?
                    ' · Double-click or drag out to remove' :
                    ' · Remove outer points first';
            } else if (this._isNextSocket(target.element, target.tier,
                    target.slot)) {
                text += ' · No points available';
            } else {
                text += ' · Locked · Fill inner slots first';
            }
            return text;
        }
        var element = PM.dominantFor(this.stagedPoints,
            this.stagedLast);
        return element ? 'Pixie · ' + ELEMENT_INFO[element].label +
            ' dominant' : 'Pixie · No element allocated';
    };

    PixieSubMenuController.prototype._resetTooltip = function() {
        this._tooltipOpacity = 0;
        this._hoverKey = '';
        if (this._tooltipSpr) this._tooltipSpr.hide();
    };

    PixieSubMenuController.prototype._updateTooltip = function(px, py) {
        if (this.drag || this._closing) {
            this._resetTooltip();
            return;
        }
        var target = this.hoverTarget;
        if (!target || target.kind === 'outside' ||
                target.kind === 'panel') {
            this._resetTooltip();
            return;
        }
        var key = 'pixie_sub_' + target.kind + '_' +
            (target.element || '') + '_' + (target.tier || '') + '_' +
            (target.slot != null ? target.slot : '') + '_' +
            this.pointsAvailable() + '_' + this.isDirty();
        if (DC.pointer.consumeMoved && DC.pointer.consumeMoved()) {
            this._hoverKey = key;
            this._tooltipOpacity = 0;
            this._tooltipSpr.hide();
            return;
        }
        this._hoverKey = key;
        var shown = this._tooltipSpr.updateHover(key,
            this.tooltipFor(target), px, py - this._rootLayer.y);
        if (shown) {
            this._tooltipOpacity = Math.min(255,
                this._tooltipOpacity + 255 / (DC.motion.FAST || 6));
            this._tooltipSpr.opacity = Math.round(this._tooltipOpacity);
        }
    };

    PixieSubMenuController.prototype._triggerTierTransitions =
            function(before, after) {
        // Allocation actions only: menu open/discard refreshes
        // never call this, so existing unlocks do not replay.
        for (var i = 0; i < ELEMENTS.length; i++) {
            var element = ELEMENTS[i];
            for (var tier = 2; tier <= 3; tier++) {
                var gate = PM.TIER_COSTS[tier - 1];
                var wasOpen = before[element] >= gate;
                var isOpen = after[element] >= gate;
                if (wasOpen !== isOpen) {
                    this.pie.triggerTierTransition(element, tier,
                        isOpen);
                }
            }
        }
    };

    PixieSubMenuController.prototype._allocateStaged = function(element,
            beforeOverride) {
        if (!PC.isUnlocked() || this.stagedPoints[element] >= 6 ||
                this.pointsAvailable() < 1) return false;
        var before = beforeOverride || PM.clonePoints(
            this.stagedPoints);
        this.stagedPoints[element]++;
        this.stagedLast = element;
        this.refresh();
        this._triggerTierTransitions(before, this.stagedPoints);
        this._triggerPlacement(element);
        DC.audio.confirm();
        return true;
    };

    PixieSubMenuController.prototype._deallocateStaged = function(element) {
        if (!PC.isUnlocked() ||
                this.stagedPoints[element] <= 0) return false;
        var before = PM.clonePoints(this.stagedPoints);
        this.stagedPoints[element]--;
        this.refresh();
        this._triggerTierTransitions(before, this.stagedPoints);
        DC.audio.cancel();
        return true;
    };

    PixieSubMenuController.prototype._resetStaged = function() {
        if (!PC.isUnlocked()) return false;
        var before = PM.clonePoints(this.stagedPoints);
        this.stagedPoints = { water: 0, earth: 0, fire: 0 };
        this._placement = null;
        this._placementSprite.visible = false;
        this._placementGlow.visible = false;
        this.refresh();
        this._triggerTierTransitions(before, this.stagedPoints);
        DC.audio.confirm();
        return true;
    };

    PixieSubMenuController.prototype._drawDragSprite = function() {
        var bmp = this.dragSprite.bitmap;
        var ctx = bmp._context;
        bmp.clear();
        if (!this.drag) {
            this.dragSprite.visible = false;
            return;
        }
        var info = this.drag.element ?
            ELEMENT_INFO[this.drag.element] : null;
        ctx.save();
        if (info) {
            ctx.beginPath();
            ctx.arc(32, 32, 19, 0, Math.PI * 2);
            ctx.globalAlpha = 0.30;
            ctx.fillStyle = info.light;
            ctx.fill();
        }
        ctx.globalAlpha = 0.98;
        var dragGem = this.drag.source === 'socket' && info ?
            PM.tintedGemCanvas(this.drag.element) : null;
        if (dragGem) {
            ctx.drawImage(dragGem, 14, 14, 36, 36);
        } else if (PM.pointReady()) {
            ctx.drawImage(PM.pointBitmap()._canvas, 16, 16,
                32, 32);
        } else {
            PM.shapePath(ctx, this.drag.tier || 3, 32, 32, 16);
            ctx.fillStyle = info ? info.color : '#ffcd75';
            ctx.fill();
            ctx.lineWidth = 2;
            ctx.strokeStyle = info ? info.light : '#f4f4f4';
            ctx.stroke();
        }
        ctx.restore();
        bmp._setDirty();
        this.dragSprite.visible = true;
    };

    PixieSubMenuController.prototype._beginPointer = function(px, py) {
        var target = this.hitAt(px, py);
        this.pressTarget = target;
        this._setHoverTarget(target);
        if (!PC.isUnlocked()) return;
        if (target.kind === 'pool' && this.pointsAvailable() > 0) {
            this.drag = {
                source: 'pool', element: null, tier: 3,
                startX: target.x, startY: target.y,
                x: target.x, y: target.y, moved: false, target: null
            };
        } else if (target.kind === 'socket' &&
                this.socketState(target.element, target.tier,
                    target.slot) === 'allocated' &&
                this._isRemovableSocket(target.element, target.tier,
                    target.slot)) {
            this.drag = {
                source: 'socket', element: target.element,
                tier: target.tier, slot: target.slot,
                startX: target.x, startY: target.y,
                x: target.x, y: target.y, moved: false, target: target
            };
        }
        if (this.drag) {
            this.dragSprite.x = PANEL_X + target.x;
            this.dragSprite.y = PANEL_Y + target.y;
            this._drawDragSprite();
            this.dragSprite.visible = false;
        }
    };

    PixieSubMenuController.prototype._updatePointer = function(px, py) {
        var target = this.hitAt(px, py);
        this._setHoverTarget(target);
        if (!this.drag) return;
        var local = this._local(px, py);
        this.drag.x = local.x;
        this.drag.y = local.y;
        if (Math.abs(local.x - this.drag.startX) +
                Math.abs(local.y - this.drag.startY) > 6) {
            this.drag.moved = true;
        }
        this.drag.target = target && target.kind === 'socket' ?
            target : null;
        this.dragSprite.x = PANEL_X + local.x;
        this.dragSprite.y = PANEL_Y + local.y;
        this.dragSprite.visible = this.drag.moved;
        if (this.drag.moved) this._draw();
    };

    PixieSubMenuController.prototype._canDropOn = function(target, drag) {
        if (!target || target.kind !== 'socket' || !drag) return false;
        if (!this._isNextSocket(target.element, target.tier,
                target.slot)) return false;
        if (drag.source === 'pool') return this.pointsAvailable() > 0;
        return drag.source === 'socket' &&
            drag.element !== target.element;
    };

    PixieSubMenuController.prototype._dropDrag = function(target, drag) {
        if (!drag || !drag.moved) return false;
        if (this._canDropOn(target, drag)) {
            if (drag.source === 'pool') {
                return this._allocateStaged(target.element);
            }
            var before = PM.clonePoints(this.stagedPoints);
            this.stagedPoints[drag.element]--;
            return this._allocateStaged(target.element, before);
        }
        if (drag.source === 'socket') {
            var dx = drag.x - CENTER_X;
            var dy = drag.y - CENTER_Y;
            if (dx * dx + dy * dy > CIRCLE_RADIUS * CIRCLE_RADIUS ||
                    (target && target.kind === 'pool')) {
                return this._deallocateStaged(drag.element);
            }
        }
        if (target && target.kind === 'socket') DC.audio.buzzer();
        return false;
    };

    PixieSubMenuController.prototype._saveAndClose = function() {
        if (this.isDirty()) {
            if (!PC.applyPointAllocation(this.stagedPoints,
                    this.stagedLast)) {
                DC.audio.buzzer();
                return false;
            }
            this.committedPoints = PM.clonePoints(this.stagedPoints);
            this.committedLast = this.stagedLast;
            DC.audio.confirm();
        } else {
            DC.audio.cancel();
        }
        this.close();
        return true;
    };

    PixieSubMenuController.prototype._discardAndClose = function() {
        this.stagedPoints = PM.clonePoints(this.committedPoints);
        this.stagedLast = this.committedLast;
        this.refresh();
        DC.audio.cancel();
        this.close();
    };

    PixieSubMenuController.prototype.cancel = function() {
        if (!this._visible || this._closing) return false;
        if (this.drag) {
            this.drag = null;
            this.pressTarget = null;
            this.dragSprite.visible = false;
            this._draw();
            DC.audio.cancel();
            return true;
        }
        this._discardAndClose();
        return true;
    };

    PixieSubMenuController.prototype._endPointer = function(px, py) {
        var target = this.hitAt(px, py);
        var press = this.pressTarget;
        var drag = this.drag;
        this.pressTarget = null;
        this.drag = null;
        this.dragSprite.visible = false;
        if (!press) return;
        if (drag && drag.moved) {
            this._dropDrag(target, drag);
            this._draw();
            return;
        }
        if (!target || target.kind !== press.kind) return;
        if (target.kind === 'reset') {
            if (this.resetButton._enabled) {
                this.resetButton.press();
                this._resetStaged();
            } else {
                DC.audio.buzzer();
            }
            return;
        }
        if (target.kind === 'exit') {
            this.exitButton.press();
            this._saveAndClose();
            return;
        }
        if (target.kind === 'outside') {
            this.cancel();
            return;
        }
        if (!PC.isUnlocked()) {
            if (target.kind === 'socket' || target.kind === 'pool') {
                DC.audio.buzzer();
            }
            return;
        }
        if (target.kind !== 'socket' || !sameSocket(target, press)) {
            return;
        }
        var state = this.socketState(target.element, target.tier,
            target.slot);
        if (state === 'available') {
            this._lastAllocatedClick = null;
            this._allocateStaged(target.element);
            return;
        }
        if (state === 'allocated') {
            var now = Graphics.frameCount || 0;
            var last = this._lastAllocatedClick;
            if (last && sameSocket(last.target, target) &&
                    now - last.frame <= DOUBLE_CLICK_FRAMES) {
                this._lastAllocatedClick = null;
                if (this._isRemovableSocket(target.element,
                        target.tier, target.slot)) {
                    this._deallocateStaged(target.element);
                } else {
                    DC.audio.buzzer();
                }
            } else {
                this._lastAllocatedClick = {
                    target: target, frame: now
                };
            }
            return;
        }
        DC.audio.buzzer();
    };

    PixieSubMenuController.prototype._cursorXY = function() {
        if (DC.pointer.inside && DC.pointer.inside()) {
            return DC.pointer.pos();
        }
        return {
            x: TouchInput.x || 0,
            y: TouchInput.y || 0
        };
    };

    PixieSubMenuController.prototype.update = function() {
        if (!this._visible) return;
        if (this._closing) {
            this._closeProgress = Math.min(1,
                this._closeProgress + 1 / CLOSE_FRAMES);
            this._applyTransform();
            this.pie.setGlyphGlowActive(false, this._rootLayer.y);
            this.pie.update();
            this.visual.update();
            this._updatePlacement();
            if (this._closeProgress >= 1) this._finishClose();
            return;
        }
        if (this._openProgress < 1) {
            this._openProgress = Math.min(1,
                this._openProgress + 1 / OPEN_FRAMES);
            this._applyTransform();
        }
        this.visual.update();
        this._updatePlacement();
        this.pie.setGlyphGlowActive(this._openProgress >= 1,
            this._rootLayer.y);
        var pointReady = PM.pointReady();
        var gemReady = PM.gemReady();
        if (this.pie.update() || pointReady !== this._pointReady ||
                gemReady !== this._gemReady) {
            this._pointReady = pointReady;
            this._gemReady = gemReady;
            this._draw();
        }

        var cursor = this._cursorXY();
        var frame = Graphics.frameCount || 0;
        if (frame > this._openFrame) {
            if (TouchInput.isTriggered && TouchInput.isTriggered()) {
                if (TouchInput._triggered !== undefined) {
                    TouchInput._triggered = false;
                }
                this._resetTooltip();
                this._beginPointer(cursor.x, cursor.y);
            } else if (this.pressTarget) {
                this._updatePointer(cursor.x, cursor.y);
                if (TouchInput.isReleased && TouchInput.isReleased()) {
                    if (TouchInput._released !== undefined) {
                        TouchInput._released = false;
                    }
                    this._endPointer(cursor.x, cursor.y);
                }
            } else {
                this._setHoverTarget(this.hitAt(cursor.x, cursor.y));
            }
            if (!this._closing && Input.isTriggered('ok') &&
                    !this.pressTarget) {
                this._saveAndClose();
                return;
            }
        }
        this._updateTooltip(cursor.x, cursor.y);
    };

    // ================================================================
    // Scene_PartyMenu Hook
    // ================================================================
    var _PMPX_Scene_PartyMenu_create = Scene_PartyMenu.prototype.create;
    Scene_PartyMenu.prototype.create = function() {
        _PMPX_Scene_PartyMenu_create.call(this);
        this._pixieSubMenu = new PixieSubMenuController(this);
    };

    var _PMPX_Scene_PartyMenu_activateTargetKey =
        Scene_PartyMenu.prototype._activateTargetKey;
    Scene_PartyMenu.prototype._activateTargetKey = function(key) {
        if (key === 'pixie') {
            this._previewGoldHoverIndex = -1;
            this._resetHoverTooltip();
            this._setFocusKey('pixie', true);
            DC.audio.confirm();
            this._activeSubPanel = 'pixie';
            if (this._subPanelBanner) {
                this._subPanelBanner.visible = false;
            }
            if (this._pixieSubMenu) this._pixieSubMenu.open();
            return;
        }
        _PMPX_Scene_PartyMenu_activateTargetKey.call(this, key);
    };

    var _PMPX_Scene_PartyMenu_handleCancel =
        Scene_PartyMenu.prototype._handleCancel;
    Scene_PartyMenu.prototype._handleCancel = function() {
        if (this._activeSubPanel === 'pixie' && this._pixieSubMenu &&
                this._pixieSubMenu.isVisible()) {
            this._pixieSubMenu.cancel();
            return;
        }
        _PMPX_Scene_PartyMenu_handleCancel.call(this);
    };

    var _PMPX_Scene_PartyMenu_update = Scene_PartyMenu.prototype.update;
    Scene_PartyMenu.prototype.update = function() {
        if (this._pixieSubMenu && this._pixieSubMenu.isVisible()) {
            Scene_Base.prototype.update.call(this);
            this._pulseTick++;
            if (Input.isTriggered('cancel') ||
                    TouchInput.isCancelled()) {
                this._handleCancel();
            } else {
                this._pixieSubMenu.update();
            }
            this._updateSubViewGrayscale();
            return;
        }
        _PMPX_Scene_PartyMenu_update.call(this);
    };

    window.PartyMenu_PixieSubMenu = {
        Controller: PixieSubMenuController,
        PANEL_W: PANEL_W,
        PANEL_H: PANEL_H,
        CENTER_X: CENTER_X,
        CENTER_Y: CENTER_Y,
        CENTER_RADIUS: CENTER_RADIUS,
        CIRCLE_RADIUS: CIRCLE_RADIUS,
        RING_RADII: RING_RADII,
        SOCKET_RADII: SOCKET_RADII,
        SOCKET_SIZES: SOCKET_SIZES
    };
})();
