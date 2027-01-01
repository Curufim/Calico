/*:
 * @plugindesc v1.2.1 PartyMenu_PixieSubMenu: 760x500 elemental point-slot allocation pie.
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
 * Points: available + one pixie_point.png icon, Reset, and
 * Exit/Save beside it. The icon is fully desaturated at zero. The center gemstones are tier 1; tier 2
 * has 2 slots and tier 3 has 3 slots. Every allocated tier uses
 * the element-tinted pixie_gemstone.png. A later ring stays
 * locked until the previous tier is full; inside an unlocked
 * tier, sockets fill freely in any order. Placing a point drops the gemstone into its socket
 * with a bounce, squash, and element-colored socket glow.
 * Removing a point untints its gem immediately; the raw gem
 * pixel-dissolves upward over 18 frames.
 * Allocation-driven tier unlocks flash white and reveal color;
 * removing the gating point quickly relocks the tier. Fully
 * socketing tier 3 pulses that element segment center-outward.
 * Element
 * glyphs overlay the pie with escalating pixie_glyph_glow.
 *
 * Interaction is staged until Save: click an empty socket in
 * an unlocked tier to place a point; click a placed gem in the
 * highest occupied tier to remove it and return the point. Reset stages zero allocated points, leaving Pixie with no elemental skills until points are reassigned and saved.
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
    var OPEN_FRAMES = DC.motion.STANDARD || 12;
    var CLOSE_FRAMES = DC.motion.FAST || 6;
    var DISSOLVE_FRAMES = 18;
    var DISSOLVE_POOL_SIZE = 18;
    // Deterministic 3px-block thresholds for gem dissolve;
    // computed once, never per frame (C1/C10).
    var DISSOLVE_THRESHOLDS = [];
    for (var _di = 0; _di < 144; _di++) {
        var _dv = Math.sin((_di + 1) * 12.9898) * 43758.5453;
        DISSOLVE_THRESHOLDS.push(_dv - Math.floor(_dv));
    }

    // S24/C1: socket hit geometry is constant; precompute once
    // instead of PM.slotPosition allocations for every socket on
    // every frame's hit test.
    var SOCKET_HIT_POSITIONS = [];
    for (var _he = 0; _he < ELEMENTS.length; _he++) {
        for (var _ht = 2; _ht <= 3; _ht++) {
            for (var _hs = 0; _hs < TIER_SLOT_COUNTS[_ht]; _hs++) {
                var _hp = PM.slotPosition(CENTER_X, CENTER_Y,
                    ELEMENTS[_he], _ht, _hs, SOCKET_RADII);
                SOCKET_HIT_POSITIONS.push({
                    element: ELEMENTS[_he], tier: _ht, slot: _hs,
                    x: _hp.x, y: _hp.y
                });
            }
        }
    }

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
        this._placement = null;
        this._dissolves = [];
        this._activeDissolves = 0;
        this.committedPoints = { water: 1, earth: 0, fire: 0 };
        this.committedSockets = PM.socketsForPoints(this.committedPoints);
        this.committedLast = 'water';
        this.stagedPoints = { water: 1, earth: 0, fire: 0 };
        this.stagedSockets = PM.socketsForPoints(this.stagedPoints);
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

        // Bounded dissolve pool: 18 = every socket in the pie,
        // so Reset can dissolve the full allocation at once.
        // Dormant entries cost no per-frame work (C3/C5).
        for (var di = 0; di < DISSOLVE_POOL_SIZE; di++) {
            var dissolveSprite = new Sprite(new Bitmap(64, 64));
            dissolveSprite.anchor.x = 0.5;
            dissolveSprite.anchor.y = 0.5;
            dissolveSprite.visible = false;
            this._rootLayer.addChild(dissolveSprite);
            this._dissolves.push({
                sprite: dissolveSprite, active: false, frame: 0,
                element: null, tier: 0, slot: 0, seed: di * 37
            });
        }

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
        this._dirtyCache = null;
        this._pointsCache = null;
        this._hitCacheX = null;
        this._hitCacheY = null;
        this._hitCacheRootY = null;
        this._hitCacheTarget = null;
        this._cursorX = 0;
        this._cursorY = 0;
        this._tooltipTextKey = null;
        this._tooltipText = '';
        this._pointsLabelCache = '';
        this._pointsLabelWidth = 0;
        this._lastTransformY = null;
        this._lastTransformOpacity = null;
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

    PixieSubMenuController.prototype._triggerPlacement = function(
            element, tier, slot) {
        var target = { element: element, tier: tier, slot: slot };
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
            // No redraw: the landing frame already drew the gem into
            // the content bitmap under the bouncing sprite (S24/C4).
            this._placement = null;
            this._placementSprite.visible = false;
            this._placementGlow.visible = false;
        }
    };

    PixieSubMenuController.prototype._socketCenter = function(
            element, tier, slot) {
        if (tier === 1) {
            var center = PM.SOCKET_CENTERS[element];
            return { x: CENTER_X + center.x, y: CENTER_Y + center.y };
        }
        return PM.slotPosition(CENTER_X, CENTER_Y, element,
            tier, slot, SOCKET_RADII);
    };

    PixieSubMenuController.prototype._drawDissolve = function(entry) {
        var bmp = entry.sprite.bitmap;
        var ctx = bmp._context;
        var progress = entry.frame / DISSOLVE_FRAMES;
        bmp.clear();
        ctx.save();
        var gemCanvas = PM.untintedGemCanvas ?
            PM.untintedGemCanvas() : null;
        if (gemCanvas) {
            ctx.drawImage(gemCanvas, 14, 14, 36, 36);
        } else {
            // Asset not ready: raw slate gem silhouette, still
            // untinted, so removal never flashes element color.
            PM.shapePath(ctx, entry.tier, 32, 32, 16);
            ctx.fillStyle = '#94b0c2';
            ctx.fill();
            ctx.lineWidth = 1;
            ctx.strokeStyle = '#566c86';
            ctx.stroke();
        }
        // Pixel dissolve: deterministic 3px blocks vanish in
        // threshold order, biased upward as progress rises.
        ctx.globalCompositeOperation = 'destination-out';
        for (var by = 0; by < 12; by++) {
            for (var bx = 0; bx < 12; bx++) {
                var index = (by * 12 + bx + entry.seed) % 144;
                var threshold = DISSOLVE_THRESHOLDS[index] * 0.72 +
                    (by / 11) * 0.28;
                if (threshold < progress) {
                    ctx.fillRect(14 + bx * 3, 14 + by * 3, 3, 3);
                }
            }
        }
        ctx.globalCompositeOperation = 'source-over';
        // Untinted motes lift off the dissolving gem.
        ctx.fillStyle = '#f4f4f4';
        for (var m = 0; m < 8; m++) {
            var moteSeed = DISSOLVE_THRESHOLDS[
                (entry.seed + m * 17) % 144];
            var moteT = clamp(progress * 1.25 - moteSeed * 0.25,
                0, 1);
            if (moteT <= 0 || moteT >= 1) continue;
            ctx.globalAlpha = 0.75 * (1 - moteT);
            var moteX = 20 + moteSeed * 24 +
                Math.sin((entry.frame + m * 3) * 0.45) * 2;
            var moteY = 42 - moteT * 34;
            ctx.fillRect(Math.round(moteX), Math.round(moteY),
                m % 3 === 0 ? 3 : 2, m % 3 === 0 ? 3 : 2);
        }
        ctx.restore();
        bmp._setDirty();
        entry.sprite.opacity = Math.round(255 *
            (1 - progress * progress));
        var scale = 1 - progress * 0.10;
        entry.sprite.scale.x = scale;
        entry.sprite.scale.y = scale;
    };

    PixieSubMenuController.prototype._triggerDissolve = function(
            element, tier, slot) {
        var entry = null;
        for (var i = 0; i < this._dissolves.length; i++) {
            if (!this._dissolves[i].active) {
                entry = this._dissolves[i];
                break;
            }
        }
        if (!entry) {
            // Pool exhausted: reuse the oldest dissolve.
            entry = this._dissolves[0];
            for (var j = 1; j < this._dissolves.length; j++) {
                if (this._dissolves[j].frame > entry.frame) {
                    entry = this._dissolves[j];
                }
            }
        } else {
            this._activeDissolves++;
        }
        var pos = this._socketCenter(element, tier, slot);
        entry.active = true;
        entry.frame = 0;
        entry.element = element;
        entry.tier = tier;
        entry.slot = slot;
        entry.sprite.x = PANEL_X + pos.x;
        entry.sprite.y = PANEL_Y + pos.y;
        entry.sprite.visible = true;
        this._drawDissolve(entry);
    };

    PixieSubMenuController.prototype._cancelDissolve = function(
            element, tier, slot) {
        for (var i = 0; i < this._dissolves.length; i++) {
            var entry = this._dissolves[i];
            if (entry.active && entry.element === element &&
                    entry.tier === tier && entry.slot === slot) {
                entry.active = false;
                entry.sprite.visible = false;
                this._activeDissolves--;
            }
        }
    };

    PixieSubMenuController.prototype._clearDissolves = function() {
        if (!this._activeDissolves) return;
        for (var i = 0; i < this._dissolves.length; i++) {
            this._dissolves[i].active = false;
            this._dissolves[i].sprite.visible = false;
        }
        this._activeDissolves = 0;
    };

    PixieSubMenuController.prototype._updateDissolves = function() {
        if (!this._activeDissolves) return;
        for (var i = 0; i < this._dissolves.length; i++) {
            var entry = this._dissolves[i];
            if (!entry.active) continue;
            entry.frame++;
            if (entry.frame >= DISSOLVE_FRAMES) {
                entry.active = false;
                entry.sprite.visible = false;
                this._activeDissolves--;
            } else {
                this._drawDissolve(entry);
            }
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
        this.committedSockets = PM.cloneSockets(state.sockets,
            state.points);
        this.committedLast = state.lastAllocatedElement || 'water';
        this.stagedPoints = PM.clonePoints(state.points);
        this.stagedSockets = PM.cloneSockets(state.sockets,
            state.points);
        this.stagedLast = this.committedLast;
        this.hoverTarget = null;
        this.pressTarget = null;
        this._placement = null;
        this._placementSprite.visible = false;
        this._placementGlow.visible = false;
        this._clearDissolves();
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
        // Cached; refresh() (every staged/committed mutation path)
        // and _saveAndClose invalidate. Tooltip polling called this
        // plus pointsAvailable() every frame.
        if (this._dirtyCache != null) return this._dirtyCache;
        var dirty = this._computeDirty();
        this._dirtyCache = dirty;
        return dirty;
    };

    PixieSubMenuController.prototype._computeDirty = function() {
        for (var i = 0; i < ELEMENTS.length; i++) {
            var element = ELEMENTS[i];
            if (this.stagedPoints[element] !==
                    this.committedPoints[element]) return true;
        }
        for (var j = 0; j < ELEMENTS.length; j++) {
            for (var k = 0; k < 6; k++) {
                if (this.stagedSockets[ELEMENTS[j]][k] !==
                        this.committedSockets[ELEMENTS[j]][k]) {
                    return true;
                }
            }
        }
        return this.stagedLast !== this.committedLast;
    };

    PixieSubMenuController.prototype.pointsAvailable = function() {
        if (this._pointsCache != null) return this._pointsCache;
        var available = Math.max(0, PC.pointsEarned() -
            PM.spentFor(this.stagedPoints));
        this._pointsCache = available;
        return available;
    };

    PixieSubMenuController.prototype.socketState = function(element,
            tier, slot) {
        return PM.slotState(this.stagedPoints, this.pointsAvailable(),
            element, tier, slot, PC.isUnlocked(), this.stagedSockets);
    };

    PixieSubMenuController.prototype._isOpenSocket = function(element,
            tier) {
        return PM.tierUnlocked(this.stagedPoints, element, tier);
    };

    PixieSubMenuController.prototype._isRemovableSocket = function(
            element, tier, slot) {
        if (!PC.isUnlocked() ||
                !this.stagedSockets[element][
                    PM.socketIndex(tier, slot)]) return false;
        // A lower tier cannot be emptied beneath placed higher
        // gems; any gem in the highest occupied tier is removable.
        for (var higher = tier + 1; higher <= 3; higher++) {
            for (var i = 0; i < TIER_SLOT_COUNTS[higher]; i++) {
                if (this.stagedSockets[element][
                        PM.socketIndex(higher, i)]) return false;
            }
        }
        return true;
    };

    PixieSubMenuController.prototype.refresh = function(skipDraw) {
        this._dirtyCache = null;
        this._pointsCache = null;
        this.pie.refresh(this.stagedPoints, PC.isUnlocked(),
            this.stagedSockets);
        // skipDraw: allocation of a tier 2/3 gem redraws once in
        // _triggerPlacement with the falling gem hidden; drawing
        // here too was a second full 760x500 redraw per click.
        if (!skipDraw) this._draw();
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
        var resetEnabled = PC.isUnlocked() &&
            PM.spentFor(this.stagedPoints) > 0;
        if (this.resetButton._enabled !== resetEnabled) {
            this.resetButton.setEnabled(resetEnabled);
        }
        if (!this.exitButton._enabled) {
            this.exitButton.setEnabled(true);
        }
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
            var highlight = this.hoverTarget &&
                    this.hoverTarget.kind === 'socket' ?
                this.hoverTarget : null;
            var hidden = this._placement &&
                    this._placement.falling ?
                this._placement : null;
            var available = this.pointsAvailable();
            if (authored) {
                PM.drawAuthoredSockets(ctx, CENTER_X, CENTER_Y,
                    SOCKET_RADII, this.stagedPoints,
                    available, true, highlight,
                    hidden, this.stagedSockets);
            } else {
                PM.drawSockets(ctx, CENTER_X, CENTER_Y,
                    SOCKET_RADII, SOCKET_SIZES, this.stagedPoints,
                    available, true, highlight,
                    hidden, this.stagedSockets);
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

    PixieSubMenuController.prototype._drawSidePanel = function(bmp, ctx,
            unlocked) {
        // Only available Points beside the centered circle;
        // element/tier labels and instructions are removed.
        // Buttons are separate sprites below the label.
        bmp.fontSize = 16;
        bmp.textColor = unlocked ? '#ffcd75' : '#94b0c2';
        bmp.outlineColor = 'rgba(38,43,68,0.92)';
        bmp.outlineWidth = 3;
        if (unlocked) {
            var available = this.pointsAvailable();
            var pointsLabel = 'Points: ' + available;
            var labelWidth;
            if (this._pointsLabelCache === pointsLabel) {
                labelWidth = this._pointsLabelWidth;
            } else {
                labelWidth = bmp.measureTextWidth(pointsLabel);
                this._pointsLabelCache = pointsLabel;
                this._pointsLabelWidth = labelWidth;
            }
            var groupWidth = labelWidth + 4 + 32;
            var groupX = SIDE_X + SIDE_W - groupWidth;
            bmp.drawText(pointsLabel, groupX, 24,
                labelWidth, 24, 'left');
            var pointCanvas = PM.pointCanvas(available <= 0);
            if (pointCanvas) {
                ctx.drawImage(pointCanvas,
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
        if (this._lastTransformY !== offsetY) {
            this._lastTransformY = offsetY;
            this._rootLayer.y = offsetY;
        }
        if (this._lastTransformOpacity !== opacity) {
            this._lastTransformOpacity = opacity;
            this._rootLayer.opacity = opacity;
        }
    };

    PixieSubMenuController.prototype._local = function(px, py) {
        return { x: px - PANEL_X, y: py - PANEL_Y - this._rootLayer.y };
    };

    PixieSubMenuController.prototype.hitAt = function(px, py) {
        // Stationary cursor + settled root: reuse the last target
        // object. Geometry is constant, so identity is stable until
        // the pointer or the open/close offset moves.
        if (this._hitCacheTarget && px === this._hitCacheX &&
                py === this._hitCacheY &&
                this._rootLayer.y === this._hitCacheRootY) {
            return this._hitCacheTarget;
        }
        var localX = px - PANEL_X;
        var localY = py - PANEL_Y - this._rootLayer.y;
        var result;
        if (localX < 0 || localY < 0 || localX > PANEL_W ||
                localY > PANEL_H) {
            result = { kind: 'outside', x: localX, y: localY };
        } else if (localX >= SIDE_X &&
                localX <= SIDE_X + this.resetButton._btnW &&
                localY >= 386 &&
                localY <= 386 + this.resetButton._btnH) {
            result = { kind: 'reset', x: localX, y: localY };
        } else if (localX >= SIDE_X &&
                localX <= SIDE_X + this.exitButton._btnW &&
                localY >= 430 &&
                localY <= 430 + this.exitButton._btnH) {
            result = { kind: 'exit', x: localX, y: localY };
        } else {
            var nearest = null;
            var nearestDistance = 34 * 34;
            for (var g = 0; g < ELEMENTS.length; g++) {
                var gemElement = ELEMENTS[g];
                var center = PM.SOCKET_CENTERS[gemElement];
                var gdx = localX - (CENTER_X + center.x);
                var gdy = localY - (CENTER_Y + center.y);
                var gemDistance = gdx * gdx + gdy * gdy;
                if (gemDistance <= 26 * 26 &&
                        gemDistance <= nearestDistance) {
                    nearestDistance = gemDistance;
                    nearest = {
                        kind: 'socket', element: gemElement,
                        tier: 1, slot: 0, x: localX, y: localY
                    };
                }
            }
            for (var i = 0; i < SOCKET_HIT_POSITIONS.length; i++) {
                var pos = SOCKET_HIT_POSITIONS[i];
                var dx = localX - pos.x;
                var dy = localY - pos.y;
                var distance = dx * dx + dy * dy;
                if (distance <= nearestDistance) {
                    nearestDistance = distance;
                    nearest = {
                        kind: 'socket', element: pos.element,
                        tier: pos.tier, slot: pos.slot,
                        x: localX, y: localY
                    };
                }
            }
            result = nearest ||
                { kind: 'panel', x: localX, y: localY };
        }
        this._hitCacheX = px;
        this._hitCacheY = py;
        this._hitCacheRootY = this._rootLayer.y;
        this._hitCacheTarget = result;
        return result;
    };

    PixieSubMenuController.prototype._setHoverTarget = function(target) {
        var old = this.hoverTarget;
        var changed = (!old && !!target) || (!!old && !target) ||
            (old && target && (old.kind !== target.kind ||
                old.element !== target.element || old.tier !== target.tier ||
                old.slot !== target.slot));
        this.hoverTarget = target;
        var resetHovered = !!target && target.kind === 'reset';
        var exitHovered = !!target && target.kind === 'exit';
        if (this.resetButton._hovered !== resetHovered) {
            this.resetButton.setHovered(resetHovered);
        }
        if (this.exitButton._hovered !== exitHovered) {
            this.exitButton.setHovered(exitHovered);
        }
        if (changed) {
            if (target && (target.kind === 'socket')) {
                DC.audio.hover();
            }
            // Full content redraw only when the socket highlight
            // itself changes; panel/outside/button hover swaps do
            // not alter the drawn sockets or side panel (S24/C4).
            var oldSocket = old && old.kind === 'socket' ? old : null;
            var newSocket = target && target.kind === 'socket' ?
                target : null;
            if ((oldSocket == null) !== (newSocket == null) ||
                    (oldSocket && newSocket &&
                        !sameSocket(oldSocket, newSocket))) {
                this._draw();
            }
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
                text += ' · Click to place a point';
            } else if (state === 'allocated') {
                text += this._isRemovableSocket(target.element,
                    target.tier, target.slot) ?
                    ' · Click to remove' :
                    ' · Remove higher-tier gems first';
            } else if (this._isOpenSocket(target.element,
                    target.tier)) {
                text += ' · No points available';
            } else {
                text += ' · Locked · Fill previous tier first';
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
        this._tooltipTextKey = null;
        if (this._tooltipSpr) this._tooltipSpr.hide();
    };

    PixieSubMenuController.prototype._updateTooltip = function(px, py) {
        if (this._closing) {
            if (this._hoverKey) this._resetTooltip();
            return;
        }
        var target = this.hoverTarget;
        if (!target || target.kind === 'outside' ||
                target.kind === 'panel') {
            if (this._hoverKey) this._resetTooltip();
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
        // tooltipFor builds strings and queries socket state; the
        // text cannot change while the key is stable (S24/C2).
        if (this._tooltipTextKey !== key) {
            this._tooltipTextKey = key;
            this._tooltipText = this.tooltipFor(target);
        }
        var shown = this._tooltipSpr.updateHover(key,
            this._tooltipText, px, py - this._rootLayer.y);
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
            tier, slot) {
        if (!PC.isUnlocked() || this.pointsAvailable() < 1 ||
                this.socketState(element, tier, slot) !==
                    'available') return false;
        var before = PM.clonePoints(this.stagedPoints);
        this._cancelDissolve(element, tier, slot);
        this.stagedSockets[element][PM.socketIndex(tier, slot)] = true;
        this.stagedPoints[element]++;
        this.stagedLast = element;
        this.refresh(tier > 1);
        this._triggerTierTransitions(before, this.stagedPoints);
        if (before[element] < 6 && this.stagedPoints[element] >= 6) {
            this.pie.triggerCompletionPulse(element);
        }
        this._triggerPlacement(element, tier, slot);
        DC.audio.confirm();
        return true;
    };

    PixieSubMenuController.prototype._deallocateStaged = function(element,
            tier, slot) {
        if (!this._isRemovableSocket(element, tier, slot)) {
            return false;
        }
        var before = PM.clonePoints(this.stagedPoints);
        this.stagedSockets[element][PM.socketIndex(tier, slot)] = false;
        this.stagedPoints[element]--;
        this.refresh();
        this._triggerTierTransitions(before, this.stagedPoints);
        this._triggerDissolve(element, tier, slot);
        DC.audio.cancel();
        return true;
    };

    PixieSubMenuController.prototype._resetStaged = function() {
        if (!PC.isUnlocked()) return false;
        var before = PM.clonePoints(this.stagedPoints);
        // Every staged gem unequips: dissolve each in place.
        for (var e = 0; e < ELEMENTS.length; e++) {
            for (var t = 1; t <= 3; t++) {
                for (var s = 0; s < TIER_SLOT_COUNTS[t]; s++) {
                    if (this.stagedSockets[ELEMENTS[e]][
                            PM.socketIndex(t, s)]) {
                        this._triggerDissolve(ELEMENTS[e], t, s);
                    }
                }
            }
        }
        this.stagedPoints = { water: 0, earth: 0, fire: 0 };
        this.stagedSockets = PM.socketsForPoints(this.stagedPoints);
        this._placement = null;
        this._placementSprite.visible = false;
        this._placementGlow.visible = false;
        this.refresh();
        this._triggerTierTransitions(before, this.stagedPoints);
        DC.audio.confirm();
        return true;
    };

    PixieSubMenuController.prototype._beginPointer = function(px, py) {
        var target = this.hitAt(px, py);
        this.pressTarget = target;
        this._setHoverTarget(target);
    };

    PixieSubMenuController.prototype._updatePointer = function(px, py) {
        this._setHoverTarget(this.hitAt(px, py));
    };

    PixieSubMenuController.prototype._saveAndClose = function() {
        if (this.isDirty()) {
            if (!PC.applyPointAllocation(this.stagedPoints,
                    this.stagedLast, this.stagedSockets)) {
                DC.audio.buzzer();
                return false;
            }
            this.committedPoints = PM.clonePoints(this.stagedPoints);
            this.committedSockets = PM.cloneSockets(
                this.stagedSockets, this.stagedPoints);
            this.committedLast = this.stagedLast;
            this._dirtyCache = null;
            DC.audio.confirm();
        } else {
            DC.audio.cancel();
        }
        this.close();
        return true;
    };

    PixieSubMenuController.prototype._discardAndClose = function() {
        this.stagedPoints = PM.clonePoints(this.committedPoints);
        this.stagedSockets = PM.cloneSockets(this.committedSockets,
            this.committedPoints);
        this.stagedLast = this.committedLast;
        this._clearDissolves();
        this.refresh();
        DC.audio.cancel();
        this.close();
    };

    PixieSubMenuController.prototype.cancel = function() {
        if (!this._visible || this._closing) return false;
        this._discardAndClose();
        return true;
    };

    PixieSubMenuController.prototype._endPointer = function(px, py) {
        var target = this.hitAt(px, py);
        var press = this.pressTarget;
        this.pressTarget = null;
        if (!press) return;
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
            if (target.kind === 'socket') {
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
            this._allocateStaged(target.element, target.tier,
                target.slot);
            return;
        }
        if (state === 'allocated') {
            if (!this._deallocateStaged(target.element,
                    target.tier, target.slot)) {
                DC.audio.buzzer();
            }
            return;
        }
        DC.audio.buzzer();
    };

    PixieSubMenuController.prototype._readCursor = function() {
        if (DC.pointer.inside && DC.pointer.inside() &&
                DC.pointer.x && DC.pointer.y) {
            this._cursorX = DC.pointer.x();
            this._cursorY = DC.pointer.y();
        } else if (DC.pointer.inside && DC.pointer.inside()) {
            var pos = DC.pointer.pos();
            this._cursorX = pos.x;
            this._cursorY = pos.y;
        } else {
            this._cursorX = TouchInput.x || 0;
            this._cursorY = TouchInput.y || 0;
        }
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
            this._updateDissolves();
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
        this._updateDissolves();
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

        this._readCursor();
        var cursorX = this._cursorX;
        var cursorY = this._cursorY;
        var frame = Graphics.frameCount || 0;
        if (frame > this._openFrame) {
            if (TouchInput.isTriggered && TouchInput.isTriggered()) {
                if (TouchInput._triggered !== undefined) {
                    TouchInput._triggered = false;
                }
                this._resetTooltip();
                this._beginPointer(cursorX, cursorY);
            } else if (this.pressTarget) {
                this._updatePointer(cursorX, cursorY);
                if (TouchInput.isReleased && TouchInput.isReleased()) {
                    if (TouchInput._released !== undefined) {
                        TouchInput._released = false;
                    }
                    this._endPointer(cursorX, cursorY);
                }
            } else {
                this._setHoverTarget(this.hitAt(cursorX, cursorY));
            }
            if (!this._closing && Input.isTriggered('ok') &&
                    !this.pressTarget) {
                this._saveAndClose();
                return;
            }
        }
        this._updateTooltip(cursorX, cursorY);
    };

    // ================================================================
    // Scene_PartyMenu Hook
    // ================================================================
    var _PMPX_Scene_PartyMenu_create = Scene_PartyMenu.prototype.create;
    function makePixieSubMenuController(scene) {
        scene._pixieSubMenu = new PixieSubMenuController(scene);
    }
    Scene_PartyMenu.prototype.create = function() {
        _PMPX_Scene_PartyMenu_create.call(this);
        // PartyMenuPrewarm may defer this construction to an
        // idle Scene_Map slice (same order, same z-order).
        if (!(window.PartyMenuPrewarm &&
                window.PartyMenuPrewarm.defer(this, 'pixieSubMenu',
                    makePixieSubMenuController))) {
            makePixieSubMenuController(this);
        }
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
