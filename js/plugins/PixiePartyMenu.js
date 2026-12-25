/*:
 * @plugindesc v1.0 PixiePartyMenu: square elemental allocation block for Scene_PartyMenu.
 * @author
 *
 * @help
 * PixiePartyMenu.js
 * ==================
 * Phase 02 companion allocation surface. Load after DoctrineCore.js
 * and PixieCore.js, before Scene_PartyMenu.js.
 *
 * The block is rendered inside Scene_PartyMenu below Status and
 * beside Items. It is square and uses pixie_window.png as its
 * nine-slice placeholder skin. The circle is divided into three
 * elemental pie slices. Tiers run from the center outward:
 * tier 1 triangle, tier 2 square, tier 3 five-point diamond.
 * Locked sockets are dimmed, available sockets are empty, and
 * allocated sockets contain an element-colored gem.
 *
 * Interaction is mouse-first and staged: click a socket, drag an
 * available point into a socket, drag an allocated gem out to
 * deallocate it, or drag it to another available socket to move
 * the allocation when the refund makes the target affordable.
 * Reset stages the base allocation. The Exit button becomes Save
 * after any staged change; Save commits through PixieCore and
 * exits the party menu. Cancel discards staged changes first.
 *
 * Sprite groundwork:
 *   img/characters/pixie.png          base / locked silhouette
 *   img/characters/pixie_water.png    dominant water variant
 *   img/characters/pixie_earth.png    dominant earth variant
 *   img/characters/pixie_fire.png     dominant fire variant
 * A 32x32 image renders whole. A standard MV character sheet
 * renders its first south-facing frame. Missing art uses a
 * procedural placeholder; locked state renders a silhouette.
 * No behavior configuration or charge display belongs here.
 */

(function() {
    'use strict';

    if (!window.DoctrineCore) {
        throw new Error('PixiePartyMenu requires DoctrineCore');
    }
    if (!window.PixieCore) {
        throw new Error('PixiePartyMenu requires PixieCore');
    }
    var DC = window.DoctrineCore;
    var PC = window.PixieCore;

    var ELEMENTS = ['water', 'earth', 'fire'];
    var _spriteCache = {};
    var TIER_COSTS = [0, 1, 3, 6];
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

    function cloneTiers(tiers) {
        return {
            water: tiers.water || 0,
            earth: tiers.earth || 0,
            fire: tiers.fire || 0
        };
    }

    function spentFor(tiers) {
        var total = 0;
        for (var i = 0; i < ELEMENTS.length; i++) {
            total += TIER_COSTS[clamp(tiers[ELEMENTS[i]] || 0, 0, 3)];
        }
        return total;
    }

    function dominantFor(tiers, lastAllocated) {
        var best = -1;
        var i, element, points;
        for (i = 0; i < ELEMENTS.length; i++) {
            points = TIER_COSTS[tiers[ELEMENTS[i]] || 0];
            if (points > best) best = points;
        }
        if (lastAllocated &&
                TIER_COSTS[tiers[lastAllocated] || 0] === best) {
            return lastAllocated;
        }
        for (i = 0; i < ELEMENTS.length; i++) {
            element = ELEMENTS[i];
            if (TIER_COSTS[tiers[element] || 0] === best) return element;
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

    function PixieBlock(opts) {
        opts = opts || {};
        this.width = opts.width || 150;
        this.height = opts.height || 150;
        this.imgDir = opts.imgDir || 'img/battle/';
        this.onExit = opts.onExit || function() {};
        this.onSave = opts.onSave || function() {};
        this.centerX = Math.floor(this.width / 2);
        this.centerY = 70;
        this.circleRadius = 37;
        this.socketRadii = [0, 14, 24, 34];
        this.socketSizes = [0, 7, 8, 9];
        this.hoverTarget = null;
        this.pressTarget = null;
        this.drag = null;
        this.tick = 0;
        this._spriteName = '';
        this._spriteBitmap = null;
        this._spriteReady = false;

        this.root = new Sprite();
        this.root._anchorX = opts.x || 0;
        this.root._anchorY = opts.y || 0;
        this.root.x = this.root._anchorX;
        this.root.y = this.root._anchorY;

        this.bitmap = new Bitmap(this.width, this.height);
        this.content = new Sprite(this.bitmap);
        this.root.addChild(this.content);

        this.fallback = new Sprite(new Bitmap(44, 44));
        this.fallback.anchor.x = 0.5;
        this.fallback.anchor.y = 0.5;
        this.fallback.x = this.centerX;
        this.fallback.y = this.centerY;
        this.root.addChild(this.fallback);

        this.centerSprite = new Sprite();
        this.centerSprite.anchor.x = 0.5;
        this.centerSprite.anchor.y = 0.5;
        this.centerSprite.x = this.centerX;
        this.centerSprite.y = this.centerY;
        this.centerSprite.visible = false;
        this.root.addChild(this.centerSprite);

        this.dragSprite = new Sprite(new Bitmap(28, 28));
        this.dragSprite.anchor.x = 0.5;
        this.dragSprite.anchor.y = 0.5;
        this.dragSprite.visible = false;
        this.root.addChild(this.dragSprite);

        this.resetButton = this._makeButton('R');
        this.resetButton.setBasePos(0, this.height - 40);
        this.root.addChild(this.resetButton);

        this.exitButton = this._makeButton('Exit');
        this.exitButton.setBasePos(
            this.width - this.exitButton._btnW, this.height - 40);
        this.root.addChild(this.exitButton);

        this.syncFromCore(true);
    }

    PixieBlock.prototype._makeButton = function(label) {
        var width = DC.button.width(label);
        var button = DC.button.create({
            label: label, sheet: 'button', dir: this.imgDir,
            width: width, height: 36, fontSize: 15,
            leftW: 12, midW: 17, rightW: 12, srcH: 36
        });
        button._btnW = width;
        button._btnH = 36;
        return button;
    };

    PixieBlock.prototype.syncFromCore = function(force) {
        if (!force && this.isDirty()) return;
        var state = PC.state();
        this.committedTiers = cloneTiers(state.tiers);
        this.committedLast = state.lastAllocatedElement || 'water';
        this.stagedTiers = cloneTiers(state.tiers);
        this.stagedLast = this.committedLast;
        this.refresh();
    };

    PixieBlock.prototype.isDirty = function() {
        if (!this.stagedTiers || !this.committedTiers) return false;
        for (var i = 0; i < ELEMENTS.length; i++) {
            var element = ELEMENTS[i];
            if (this.stagedTiers[element] !==
                    this.committedTiers[element]) return true;
        }
        return this.stagedLast !== this.committedLast;
    };

    PixieBlock.prototype.pointsAvailable = function() {
        return Math.max(0, PC.pointsEarned() - spentFor(this.stagedTiers));
    };

    PixieBlock.prototype.socketState = function(element, tier) {
        if (!PC.isUnlocked()) return 'locked';
        var current = this.stagedTiers[element] || 0;
        if (tier <= current) return 'allocated';
        if (tier === current + 1 &&
                TIER_COSTS[tier] - TIER_COSTS[current] <=
                    this.pointsAvailable()) {
            return 'available';
        }
        return 'locked';
    };

    PixieBlock.prototype.socketPosition = function(element, tier) {
        var angle = ELEMENT_INFO[element].angle;
        var radius = this.socketRadii[tier];
        return {
            x: this.centerX + Math.cos(angle) * radius,
            y: this.centerY + Math.sin(angle) * radius
        };
    };

    PixieBlock.prototype.poolPosition = function(index) {
        var earned = PC.pointsEarned();
        var spacing = 11;
        var startX = this.centerX - (earned - 1) * spacing / 2;
        return { x: startX + index * spacing, y: 25 };
    };

    PixieBlock.prototype.refresh = function() {
        this._draw();
        this._refreshButtons();
        this._refreshCenterSprite(true);
    };

    PixieBlock.prototype._refreshButtons = function() {
        var dirty = this.isDirty();
        var label = dirty ? 'Save' : 'Exit';
        if (this.exitButton._label !== label) {
            this.exitButton.setLabel(label);
            this.exitButton._btnW = DC.button.width(label);
            this.exitButton._opts.width = this.exitButton._btnW;
            this.exitButton._redraw();
            this.exitButton.setBasePos(
                this.width - this.exitButton._btnW,
                this.height - 40);
        }
        this.resetButton.setEnabled(PC.isUnlocked() &&
            (dirty || spentFor(this.stagedTiers) > 1));
        this.exitButton.setEnabled(true);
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
        bmp.fontSize = 13;
        bmp.textColor = unlocked ? '#ffcd75' : '#566c86';
        bmp.drawText(this.pointsAvailable() + '/' + PC.pointsEarned(),
            this.width - 52, 5, 40, 20, 'right');

        this._drawPool(ctx, unlocked);
        this._drawCircle(ctx, unlocked);
        this._drawSockets(ctx, unlocked);
        ctx.restore();
        bmp._setDirty();
    };

    PixieBlock.prototype._drawPool = function(ctx, unlocked) {
        var earned = PC.pointsEarned();
        var available = this.pointsAvailable();
        for (var i = 0; i < earned; i++) {
            var pos = this.poolPosition(i);
            var isAvailable = i < available;
            var hovered = this.hoverTarget &&
                this.hoverTarget.kind === 'pool';
            ctx.save();
            ctx.globalAlpha = unlocked ? (isAvailable ? 1 : 0.32) : 0.22;
            shapePath(ctx, 3, pos.x, pos.y, hovered && isAvailable ? 6 : 5);
            ctx.fillStyle = isAvailable ? '#ffcd75' : '#566c86';
            ctx.fill();
            ctx.lineWidth = 1;
            ctx.strokeStyle = '#262b44';
            ctx.stroke();
            ctx.restore();
        }
    };

    PixieBlock.prototype._drawCircle = function(ctx, unlocked) {
        var i, element, info, start, end;
        for (i = 0; i < ELEMENTS.length; i++) {
            element = ELEMENTS[i];
            info = ELEMENT_INFO[element];
            start = info.angle - Math.PI / 3;
            end = info.angle + Math.PI / 3;
            ctx.save();
            ctx.beginPath();
            ctx.moveTo(this.centerX, this.centerY);
            ctx.arc(this.centerX, this.centerY, this.circleRadius,
                start, end);
            ctx.closePath();
            ctx.globalAlpha = unlocked ? 0.34 : 0.18;
            ctx.fillStyle = info.color;
            ctx.fill();
            ctx.globalAlpha = unlocked ? 0.78 : 0.42;
            ctx.lineWidth = 1;
            ctx.strokeStyle = info.light;
            ctx.stroke();
            ctx.restore();
        }
        var ringRadii = [19, 29, 37];
        for (i = 0; i < ringRadii.length; i++) {
            ctx.save();
            ctx.beginPath();
            ctx.arc(this.centerX, this.centerY, ringRadii[i], 0,
                Math.PI * 2);
            ctx.globalAlpha = unlocked ? 0.34 : 0.14;
            ctx.lineWidth = 1;
            ctx.strokeStyle = '#f4f4f4';
            ctx.stroke();
            ctx.restore();
        }
        ctx.save();
        ctx.beginPath();
        ctx.arc(this.centerX, this.centerY, 10, 0, Math.PI * 2);
        ctx.fillStyle = unlocked ? 'rgba(38,43,68,0.72)' :
            'rgba(38,43,68,0.88)';
        ctx.fill();
        ctx.strokeStyle = unlocked ? '#f4f4f4' : '#566c86';
        ctx.globalAlpha = 0.65;
        ctx.stroke();
        ctx.restore();
    };

    PixieBlock.prototype._drawSockets = function(ctx, unlocked) {
        for (var e = 0; e < ELEMENTS.length; e++) {
            var element = ELEMENTS[e];
            var info = ELEMENT_INFO[element];
            for (var tier = 1; tier <= 3; tier++) {
                var pos = this.socketPosition(element, tier);
                var state = this.socketState(element, tier);
                var hovered = this.hoverTarget &&
                    this.hoverTarget.kind === 'socket' &&
                    this.hoverTarget.element === element &&
                    this.hoverTarget.tier === tier;
                var dropTarget = this.drag && this.drag.target &&
                    this.drag.target.kind === 'socket' &&
                    this.drag.target.element === element &&
                    this.drag.target.tier === tier;
                var radius = this.socketSizes[tier] +
                    (hovered || dropTarget ? 1 : 0);
                ctx.save();
                if (hovered || dropTarget) {
                    ctx.beginPath();
                    ctx.arc(pos.x, pos.y, radius + 4, 0, Math.PI * 2);
                    ctx.globalAlpha = dropTarget ? 0.34 : 0.20;
                    ctx.fillStyle = info.light;
                    ctx.fill();
                }
                shapePath(ctx, tier, pos.x, pos.y, radius + 2);
                ctx.globalAlpha = state === 'locked' ? 0.58 : 0.92;
                ctx.fillStyle = '#262b44';
                ctx.fill();
                ctx.lineWidth = state === 'available' ? 2 : 1;
                ctx.strokeStyle = state === 'locked' ? '#566c86' :
                    info.light;
                ctx.stroke();

                shapePath(ctx, tier, pos.x, pos.y, radius);
                if (state === 'allocated') {
                    ctx.globalAlpha = unlocked ? 1 : 0.35;
                    ctx.fillStyle = info.color;
                    ctx.fill();
                    ctx.lineWidth = 1;
                    ctx.strokeStyle = info.dark;
                    ctx.stroke();
                    ctx.beginPath();
                    ctx.moveTo(pos.x, pos.y - radius * 0.72);
                    ctx.lineTo(pos.x + radius * 0.42, pos.y);
                    ctx.lineTo(pos.x, pos.y + radius * 0.72);
                    ctx.lineTo(pos.x - radius * 0.42, pos.y);
                    ctx.closePath();
                    ctx.globalAlpha = 0.42;
                    ctx.fillStyle = info.light;
                    ctx.fill();
                    ctx.beginPath();
                    ctx.arc(pos.x - radius * 0.28,
                        pos.y - radius * 0.34, 1.6, 0, Math.PI * 2);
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
        }
    };

    PixieBlock.prototype._drawFallback = function(element, unlocked) {
        var bmp = this.fallback.bitmap;
        var ctx = bmp._context;
        var info = ELEMENT_INFO[element] || ELEMENT_INFO.water;
        bmp.clear();
        ctx.save();
        ctx.translate(22, 22);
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

    PixieBlock.prototype._desiredSpriteName = function() {
        if (!PC.isUnlocked()) return 'pixie';
        return 'pixie_' + dominantFor(this.stagedTiers, this.stagedLast);
    };

    PixieBlock.prototype._refreshCenterSprite = function(force) {
        var name = this._desiredSpriteName();
        var element = dominantFor(this.stagedTiers, this.stagedLast);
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
            this._drawFallback(element, PC.isUnlocked());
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
            if (bmp.width === 32 && bmp.height === 32) {
                frameW = 32; frameH = 32;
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
            var scale = Math.min(1, 32 / Math.max(frameW, frameH));
            if (frameW <= 32 && frameH <= 32) scale = 1;
            this.centerSprite.scale.x = scale;
            this.centerSprite.scale.y = scale;
            if (PC.isUnlocked()) {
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

    PixieBlock.prototype.update = function() {
        this.tick++;
        var bob = Math.round(Math.sin(this.tick * 0.055) * 1.5);
        this.centerSprite.y = this.centerY + bob;
        this.fallback.y = this.centerY + bob;
        this._refreshCenterSprite(false);
    };

    PixieBlock.prototype._local = function(px, py) {
        return { x: px - this.root.x, y: py - this.root.y };
    };

    PixieBlock.prototype.hitAt = function(px, py) {
        var local = this._local(px, py);
        if (local.x < 0 || local.y < 0 || local.x > this.width ||
                local.y > this.height) return null;
        var buttons = [
            { kind: 'reset', sprite: this.resetButton },
            { kind: 'exit', sprite: this.exitButton }
        ];
        for (var b = 0; b < buttons.length; b++) {
            var button = buttons[b].sprite;
            if (local.x >= button._baseX &&
                    local.x <= button._baseX + button._btnW &&
                    local.y >= button._baseY &&
                    local.y <= button._baseY + button._btnH) {
                return { kind: buttons[b].kind, x: local.x, y: local.y };
            }
        }
        var nearestSocket = null;
        var nearestDistance = 121;
        for (var e = 0; e < ELEMENTS.length; e++) {
            var element = ELEMENTS[e];
            for (var tier = 1; tier <= 3; tier++) {
                var pos = this.socketPosition(element, tier);
                var dx = local.x - pos.x;
                var dy = local.y - pos.y;
                var distance = dx * dx + dy * dy;
                if (distance <= nearestDistance) {
                    nearestDistance = distance;
                    nearestSocket = {
                        kind: 'socket', element: element, tier: tier,
                        x: local.x, y: local.y
                    };
                }
            }
        }
        if (nearestSocket) return nearestSocket;
        if (local.y >= 17 && local.y <= 34) {
            for (var i = 0; i < PC.pointsEarned(); i++) {
                var pool = this.poolPosition(i);
                if (Math.abs(local.x - pool.x) <= 7 &&
                        Math.abs(local.y - pool.y) <= 8) {
                    return { kind: 'pool', index: i, x: local.x, y: local.y };
                }
            }
        }
        return { kind: 'block', x: local.x, y: local.y };
    };

    PixieBlock.prototype.setHoverTarget = function(target) {
        var old = this.hoverTarget;
        var changed = (!old && !!target) || (!!old && !target) ||
            (old && target && (old.kind !== target.kind ||
                old.element !== target.element || old.tier !== target.tier));
        this.hoverTarget = target;
        this.resetButton.setHovered(!!target && target.kind === 'reset');
        this.exitButton.setHovered(!!target && target.kind === 'exit');
        if (changed) {
            if (target && target.kind === 'socket') DC.audio.hover();
            this._draw();
        }
    };

    PixieBlock.prototype.tooltipFor = function(target) {
        if (!target) return '';
        if (!PC.isUnlocked()) {
            return target.kind === 'exit' ? 'Return to Field' :
                'A companion yet to be found';
        }
        if (target.kind === 'reset') return 'Reset Pixie allocation';
        if (target.kind === 'exit') {
            return this.isDirty() ? 'Save Pixie allocation and exit' :
                'Return to Field';
        }
        if (target.kind === 'pool') {
            return 'Pixie points · ' + this.pointsAvailable() +
                ' available · Drag to a socket';
        }
        if (target.kind === 'socket') {
            var info = ELEMENT_INFO[target.element];
            var state = this.socketState(target.element, target.tier);
            var cost = TIER_COSTS[target.tier] -
                TIER_COSTS[target.tier - 1];
            var text = info.label + ' Tier ' + target.tier + ' · ' +
                info.descriptions[target.tier - 1] + ' · Cost ' + cost;
            if (target.element === 'water' && target.tier === 1) {
                text += ' · Base allocation';
            } else if (state === 'available') {
                text += ' · Click or drop a point';
            } else if (state === 'allocated' &&
                    target.tier === this.stagedTiers[target.element]) {
                text += ' · Click or drag out to remove';
            } else if (state === 'locked') {
                text += ' · Locked';
            }
            return text;
        }
        return 'Pixie · ' + ELEMENT_INFO[
            dominantFor(this.stagedTiers, this.stagedLast)].label +
            ' dominant';
    };

    PixieBlock.prototype._canAllocateStaged = function(element) {
        var tier = this.stagedTiers[element] || 0;
        return PC.isUnlocked() && tier < 3 &&
            TIER_COSTS[tier + 1] - TIER_COSTS[tier] <=
                this.pointsAvailable();
    };

    PixieBlock.prototype._allocateStaged = function(element) {
        if (!this._canAllocateStaged(element)) return false;
        this.stagedTiers[element]++;
        this.stagedLast = element;
        this.refresh();
        DC.audio.confirm();
        return true;
    };

    PixieBlock.prototype._canDeallocateStaged = function(element) {
        return PC.isUnlocked() &&
            (this.stagedTiers[element] || 0) >
                (element === 'water' ? 1 : 0);
    };

    PixieBlock.prototype._deallocateStaged = function(element) {
        if (!this._canDeallocateStaged(element)) return false;
        this.stagedTiers[element]--;
        this.refresh();
        DC.audio.cancel();
        return true;
    };

    PixieBlock.prototype._resetStaged = function() {
        if (!PC.isUnlocked()) return false;
        this.stagedTiers = { water: 1, earth: 0, fire: 0 };
        this.stagedLast = 'water';
        this.refresh();
        DC.audio.confirm();
        return true;
    };

    PixieBlock.prototype._drawDragSprite = function() {
        var bmp = this.dragSprite.bitmap;
        var ctx = bmp._context;
        bmp.clear();
        if (!this.drag) {
            this.dragSprite.visible = false;
            return;
        }
        var element = this.drag.element;
        var info = element ? ELEMENT_INFO[element] : null;
        ctx.save();
        shapePath(ctx, this.drag.tier || 3, 14, 14, 10);
        ctx.globalAlpha = 0.96;
        ctx.fillStyle = info ? info.color : '#ffcd75';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = info ? info.light : '#f4f4f4';
        ctx.stroke();
        ctx.restore();
        bmp._setDirty();
        this.dragSprite.visible = true;
    };

    PixieBlock.prototype.beginPointer = function(px, py) {
        var target = this.hitAt(px, py);
        if (!target) return false;
        this.pressTarget = target;
        this.setHoverTarget(target);
        if (!PC.isUnlocked()) return true;
        if (target.kind === 'pool' && this.pointsAvailable() > 0) {
            this.drag = {
                source: 'pool', element: null, tier: 3,
                startX: target.x, startY: target.y,
                x: target.x, y: target.y, moved: false, target: null
            };
        } else if (target.kind === 'socket' &&
                this.socketState(target.element, target.tier) ===
                    'allocated' &&
                target.tier === this.stagedTiers[target.element] &&
                this._canDeallocateStaged(target.element)) {
            this.drag = {
                source: 'socket', element: target.element,
                tier: target.tier, startX: target.x, startY: target.y,
                x: target.x, y: target.y, moved: false, target: target
            };
        }
        if (this.drag) {
            this.dragSprite.x = target.x;
            this.dragSprite.y = target.y;
            this._drawDragSprite();
        }
        return true;
    };

    PixieBlock.prototype.updatePointer = function(px, py) {
        var target = this.hitAt(px, py);
        this.setHoverTarget(target);
        if (!this.drag) return !!target;
        var local = this._local(px, py);
        this.drag.x = local.x;
        this.drag.y = local.y;
        if (Math.abs(local.x - this.drag.startX) +
                Math.abs(local.y - this.drag.startY) > 5) {
            this.drag.moved = true;
        }
        this.drag.target = target && target.kind === 'socket' ?
            target : null;
        this.dragSprite.x = local.x;
        this.dragSprite.y = local.y;
        this.dragSprite.visible = this.drag.moved;
        this._draw();
        return true;
    };

    PixieBlock.prototype._dropDrag = function(target, drag) {
        drag = drag || this.drag;
        if (!drag || !drag.moved) return false;
        if (target && target.kind === 'socket' &&
                this.socketState(target.element, target.tier) ===
                    'available') {
            if (drag.source === 'pool') {
                return this._allocateStaged(target.element);
            }
            if (drag.source === 'socket' &&
                    drag.element !== target.element) {
                var refund = TIER_COSTS[drag.tier] -
                    TIER_COSTS[drag.tier - 1];
                var cost = TIER_COSTS[target.tier] -
                    TIER_COSTS[target.tier - 1];
                if (cost <= this.pointsAvailable() + refund &&
                        this._canDeallocateStaged(drag.element)) {
                    this.stagedTiers[drag.element]--;
                    this.stagedTiers[target.element]++;
                    this.stagedLast = target.element;
                    this.refresh();
                    DC.audio.confirm();
                    return true;
                }
            }
            DC.audio.buzzer();
            return true;
        }
        if (drag.source === 'socket') {
            var dx = drag.x - this.centerX;
            var dy = drag.y - this.centerY;
            if (dx * dx + dy * dy > this.circleRadius * this.circleRadius ||
                    (target && target.kind === 'pool')) {
                return this._deallocateStaged(drag.element);
            }
        }
        return false;
    };

    PixieBlock.prototype.endPointer = function(px, py) {
        var target = this.hitAt(px, py);
        var press = this.pressTarget;
        var drag = this.drag;
        this.pressTarget = null;
        this.drag = null;
        this.dragSprite.visible = false;
        if (!press) return null;
        if (drag && drag.moved) {
            this._dropDrag(target, drag);
            this._draw();
            return null;
        }
        if (!target || target.kind !== press.kind) return null;
        if (target.kind === 'reset') {
            if (this.resetButton._enabled) {
                this.resetButton.press();
                this._resetStaged();
            } else {
                DC.audio.buzzer();
            }
            return null;
        }
        if (target.kind === 'exit') {
            this.exitButton.press();
            if (this.isDirty()) {
                if (PC.applyAllocation(this.stagedTiers, this.stagedLast)) {
                    this.committedTiers = cloneTiers(this.stagedTiers);
                    this.committedLast = this.stagedLast;
                    this.refresh();
                    this.onSave();
                    return 'save-exit';
                }
                DC.audio.buzzer();
                return null;
            }
            this.onExit();
            return 'exit';
        }
        if (!PC.isUnlocked()) {
            DC.audio.buzzer();
            return null;
        }
        if (target.kind === 'socket') {
            if (target.element !== press.element ||
                    target.tier !== press.tier) return null;
            var state = this.socketState(target.element, target.tier);
            if (state === 'available') {
                this._allocateStaged(target.element);
            } else if (state === 'allocated' &&
                    target.tier === this.stagedTiers[target.element]) {
                if (!this._deallocateStaged(target.element)) {
                    DC.audio.buzzer();
                }
            } else {
                DC.audio.buzzer();
            }
        }
        return null;
    };

    PixieBlock.prototype.cancelPointer = function() {
        var hadDrag = !!this.drag;
        this.drag = null;
        this.pressTarget = null;
        this.dragSprite.visible = false;
        if (hadDrag) this._draw();
        return hadDrag;
    };

    PixieBlock.prototype.discardStaged = function() {
        if (!this.isDirty()) return false;
        this.stagedTiers = cloneTiers(this.committedTiers);
        this.stagedLast = this.committedLast;
        this.cancelPointer();
        this.refresh();
        return true;
    };

    window.PixiePartyMenu = {
        createBlock: function(opts) { return new PixieBlock(opts); },
        PixieBlock: PixieBlock,
        ELEMENT_INFO: ELEMENT_INFO
    };
})();
