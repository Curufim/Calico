/*:
 * @plugindesc v1.0 Elemental hit residue on battlers (fire: localized scorch + smoke wisps).
 * @author Ozma
 *
 * @help
 * BattleElementResidue.js
 * Load after BattleStagger. When a battler takes HP damage from an
 * elemental hit, a single residue is left on the sprite. Residue
 * never stacks: a same-element hit refreshes it, a different
 * elemental hit overwrites it, death removes it.
 *
 * Implemented element: fire.
 *   2-4 dark jagged starburst burn marks (unfilled outlines with
 *   ash-gray edge flecks, no gradient) clipped to the battler's
 *   visible alpha silhouette, plus small smoke wisps outside it.
 *   Marks are embedded per animation frame (idle/graze/hit/crit
 *   and any other row encountered): each distinct frame gets a
 *   cached clipped bitmap with anchors remapped onto that
 *   frame's opaque pixels, swapped on frame change.
 *   Decay: 5 seconds full visibility, then 1 second fade-out.
 *   If a burnt enemy's turn starts, decay accelerates so the
 *   residue is gone by the end of its fake-thinking window.
 *
 * Element source matches BattleStagger: per-hit $multihit element,
 * then $element:<name> / $fire / $water / $earth skill/item note,
 * then Pixie element. Physical hits leave residue untouched.
 * Water/earth hits currently only clear an existing residue
 * (their own residue visuals are not implemented yet).
 *
 * Script API:
 *   BattleElementResidue.apply(scene, battler, 'fire')
 *   BattleElementResidue.clear(scene, battler)
 *   BattleElementResidue.state(scene, battler)
 * Edit CONFIG at the top of this file to tune.
 */
(function() {
    'use strict';

    // ============================================================
    // CONFIG: edit residue tuning here.
    // ============================================================
    var CONFIG = {
        fullFrames: 300,           // 5 seconds full visibility
        fadeFrames: 60,            // then 1 second fade-out
        fadeInFrames: 12,
        scorchPatchMinCount: 2,    // 2-4 marks, never stacks
        scorchPatchMaxCount: 4,
        scorchPatchMinRadius: 7,
        scorchPatchMaxRadius: 12,
        scorchPeakOpacity: 205,    // hard cartoon outline, unfilled
        scorchColor: '38,43,68',   // palette navy #262b44, never black
        ashColor: '148,176,194',   // palette #94b0c2 ash-gray flecks
        smokePoolSize: 10,
        smokeSpawnInterval: 16,    // frames between wisps at full strength
        smokeLifeFrames: 64,
        smokeRisePixels: 34,
        smokeStartScale: 0.35,
        smokeEndScale: 0.95,
        smokePeakOpacity: 72,
        smokeTint: 0x94b0c2        // palette gray-blue
    };
    // ============================================================

    var ELEMENTS = { fire: true, water: true, earth: true };

    function noteOf(obj) { return obj && obj.note ? String(obj.note) : ''; }

    function parseElementNote(note) {
        note = String(note || '');
        var m = note.match(/\$element:\s*(fire|water|earth|physical)\b/i);
        if (m) return m[1].toLowerCase();
        var names = ['fire', 'water', 'earth', 'physical'];
        for (var i = 0; i < names.length; i++) {
            if (new RegExp('\\$' + names[i] + '(?![\\w:])', 'i').test(note)) {
                return names[i];
            }
        }
        return '';
    }

    function actionObject(action) {
        if (!action) return null;
        if (action.type === 'skill' && action.skillId &&
                typeof $dataSkills !== 'undefined') {
            return $dataSkills[action.skillId] || null;
        }
        if (action.type === 'item' && action.itemId &&
                typeof $dataItems !== 'undefined') {
            return $dataItems[action.itemId] || null;
        }
        return null;
    }

    function hitElementOf(action, hitElement) {
        if (hitElement) {
            var h = String(hitElement).toLowerCase();
            if (ELEMENTS[h] || h === 'physical') return h;
        }
        var e = parseElementNote(noteOf(actionObject(action)));
        if (e) return e;
        if (action && action.element) {
            var ae = String(action.element).toLowerCase();
            if (ELEMENTS[ae] || ae === 'physical') return ae;
        }
        if (action && ELEMENTS[action._pixieElement]) {
            return action._pixieElement;
        }
        return 'physical';
    }

    function damageTypeOf(action) {
        var obj = actionObject(action);
        return obj && obj.damage ? obj.damage.type : 1;
    }

    function spriteFor(scene, battler) {
        if (!scene || !battler) return null;
        if (typeof scene._spriteFor === 'function') {
            try { return scene._spriteFor(battler); } catch (e) { return null; }
        }
        return null;
    }

    function isDead(battler) {
        if (!battler) return true;
        if (battler.isDead) return !!battler.isDead();
        return (battler.hp || 0) <= 0;
    }

    // ---- Shared smoke texture (generated once, pooled sprites) ----
    var _smokeBitmap = null;
    function smokeBitmap() {
        if (_smokeBitmap) return _smokeBitmap;
        var size = 48;
        var bmp = new Bitmap(size, size);
        var ctx = bmp._context;
        if (ctx) {
            var g = ctx.createRadialGradient(
                size / 2, size / 2, 2, size / 2, size / 2, size / 2);
            g.addColorStop(0, 'rgba(244,244,244,0.85)');
            g.addColorStop(0.55, 'rgba(244,244,244,0.38)');
            g.addColorStop(1, 'rgba(244,244,244,0)');
            ctx.fillStyle = g;
            ctx.fillRect(0, 0, size, size);
        }
        if (bmp._setDirty) bmp._setDirty();
        _smokeBitmap = bmp;
        return bmp;
    }

    // ---- Scorch marks embedded per animation frame ----
    // Patch anchors/shapes are defined once (normalized frame
    // coordinates + fixed jagged geometry). For every distinct
    // battler frame encountered (idle, graze, hit, crit, any row)
    // a clipped bitmap is rendered once and cached: anchors are
    // remapped onto that frame's nearest opaque pixels and marks
    // are clipped to that frame's silhouette, so burns move and
    // deform with the animation instead of floating over it.
    // Frame changes only swap the cached bitmap (no redraw).
    function frameAlpha(sprite, frame) {
        var src = sprite && sprite.bitmap;
        if (!src || !src.isReady || !src.isReady() || !src._context) {
            return null;
        }
        try {
            return src._context.getImageData(
                Math.floor(frame.x), Math.floor(frame.y),
                Math.floor(frame.width), Math.floor(frame.height)).data;
        } catch (e) { return null; }
    }

    function alphaBounds(alpha, fw, fh) {
        var bounds = { left: fw * 0.25, right: fw * 0.75,
            top: fh * 0.15, bottom: fh * 0.95 };
        if (!alpha) return bounds;
        bounds = { left: fw, right: 0, top: fh, bottom: 0 };
        for (var y = 0; y < fh; y++) {
            for (var x = 0; x < fw; x++) {
                if (alpha[(y * fw + x) * 4 + 3] <= 24) continue;
                if (x < bounds.left) bounds.left = x;
                if (x > bounds.right) bounds.right = x;
                if (y < bounds.top) bounds.top = y;
                if (y > bounds.bottom) bounds.bottom = y;
            }
        }
        if (bounds.right < bounds.left) {
            return { left: fw * 0.25, right: fw * 0.75,
                top: fh * 0.15, bottom: fh * 0.95 };
        }
        return bounds;
    }

    function makePatchDef(u, v, r) {
        var spikes = 9 + Math.floor(Math.random() * 5);
        var radii = [];
        for (var k = 0; k <= spikes * 2; k++) {
            radii.push(k % 2 === 0
                ? 0.85 + Math.random() * 0.45
                : 0.38 + Math.random() * 0.22);
        }
        var arcSegs = 5 + Math.floor(Math.random() * 3);
        var arcRadii = [];
        for (var a = 0; a <= arcSegs; a++) {
            arcRadii.push((a % 2 === 0 ? 0.52 : 0.30) *
                (0.85 + Math.random() * 0.3));
        }
        var flecks = [];
        var fleckCount = 6 + Math.floor(Math.random() * 5);
        for (var f = 0; f < fleckCount; f++) {
            flecks.push({
                ang: Math.random() * Math.PI * 2,
                dist: 0.8 + Math.random() * 0.55,
                size: Math.random() < 0.35 ? 2 : 1
            });
        }
        return {
            u: u, v: v, r: r, spikes: spikes, radii: radii,
            rot: Math.random() * Math.PI * 2,
            arcStart: Math.random() * Math.PI * 2,
            arcSegs: arcSegs, arcRadii: arcRadii, flecks: flecks
        };
    }

    // Sample patch anchors from opaque pixels of the frame the
    // hit landed on, stored normalized so other frames can remap.
    function definePatches(sprite) {
        var frame = currentFrame(sprite);
        var fw = frame.width, fh = frame.height;
        var alpha = frameAlpha(sprite, frame);
        function opaque(x, y) {
            if (!alpha) return x > fw * 0.25 && x < fw * 0.75 &&
                y > fh * 0.2 && y < fh * 0.9;
            if (x < 0 || y < 0 || x >= fw || y >= fh) return false;
            return alpha[(y * fw + x) * 4 + 3] > 24;
        }
        var patches = [];
        var target = CONFIG.scorchPatchMinCount + Math.floor(Math.random() *
            (CONFIG.scorchPatchMaxCount - CONFIG.scorchPatchMinCount + 1));
        var tries = 0;
        while (patches.length < target && tries < 400) {
            tries++;
            var x = Math.floor(fw * (0.12 + Math.random() * 0.76));
            var y = Math.floor(fh * (0.10 + Math.random() * 0.82));
            if (!opaque(x, y)) continue;
            if (!opaque(x - 4, y) || !opaque(x + 4, y) ||
                    !opaque(x, y - 4) || !opaque(x, y + 4)) continue;
            var separated = true;
            for (var i = 0; i < patches.length; i++) {
                var dx = x - patches[i].u * fw;
                var dy = y - patches[i].v * fh;
                if (dx * dx + dy * dy < 28 * 28) separated = false;
            }
            if (!separated) continue;
            var r = CONFIG.scorchPatchMinRadius + Math.random() *
                (CONFIG.scorchPatchMaxRadius - CONFIG.scorchPatchMinRadius);
            patches.push(makePatchDef(x / fw, y / fh, r));
        }
        if (!patches.length) patches.push(makePatchDef(0.5, 0.5, 12));
        return patches;
    }

    function currentFrame(sprite) {
        var f = sprite && sprite._frame;
        if (f && f.width > 0 && f.height > 0) {
            return { x: f.x || 0, y: f.y || 0,
                width: Math.floor(f.width), height: Math.floor(f.height) };
        }
        return { x: 0, y: 0, width: 128, height: 128 };
    }

    function frameKey(sprite, frame) {
        var url = sprite && sprite.bitmap && sprite.bitmap._url;
        return (url || 'bmp') + '|' + frame.x + ',' + frame.y + ',' +
            frame.width + 'x' + frame.height;
    }

    // Nearest opaque pixel to (x,y) within search radius, so the
    // anchor follows the body as the frame deforms.
    function snapOpaque(alpha, fw, fh, x, y) {
        if (!alpha) return { x: x, y: y };
        function opaque(px, py) {
            return px >= 0 && py >= 0 && px < fw && py < fh &&
                alpha[(py * fw + px) * 4 + 3] > 24;
        }
        if (opaque(x, y)) return { x: x, y: y };
        for (var ring = 1; ring <= 24; ring++) {
            var best = null, bestDist = 1e9;
            for (var dy = -ring; dy <= ring; dy++) {
                for (var dx = -ring; dx <= ring; dx++) {
                    if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
                    var px = x + dx, py = y + dy;
                    if (!opaque(px, py)) continue;
                    var d = dx * dx + dy * dy;
                    if (d < bestDist) { bestDist = d; best = { x: px, y: py }; }
                }
            }
            if (best) return best;
        }
        return null;
    }

    function renderFrameMarks(sprite, frame, patches) {
        var fw = frame.width, fh = frame.height;
        var bmp = new Bitmap(fw, fh);
        var ctx = bmp._context;
        var alpha = frameAlpha(sprite, frame);
        var bounds = alphaBounds(alpha, fw, fh);
        var placed = [];
        if (!ctx) return { bitmap: bmp, bounds: bounds, placed: placed };
        for (var i = 0; i < patches.length; i++) {
            var def = patches[i];
            var anchor = snapOpaque(alpha, fw, fh,
                Math.round(def.u * fw), Math.round(def.v * fh));
            if (!anchor) continue;
            var p = { x: anchor.x, y: anchor.y, r: def.r };
            placed.push(p);
            ctx.strokeStyle = 'rgba(' + CONFIG.scorchColor + ',0.92)';
            ctx.lineWidth = 2;
            ctx.lineJoin = 'miter';
            ctx.beginPath();
            for (var k = 0; k <= def.spikes * 2; k++) {
                var ang = def.rot + (k / (def.spikes * 2)) * Math.PI * 2;
                var rr = def.r * def.radii[k];
                var px = p.x + Math.cos(ang) * rr;
                var py = p.y + Math.sin(ang) * rr * 0.88;
                if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
            }
            ctx.closePath();
            ctx.stroke();
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            for (var a = 0; a <= def.arcSegs; a++) {
                var aang = def.arcStart + (a / def.arcSegs) * Math.PI * 1.15;
                var arr = def.r * def.arcRadii[a];
                var ax = p.x + Math.cos(aang) * arr;
                var ay = p.y + Math.sin(aang) * arr * 0.88;
                if (a === 0) ctx.moveTo(ax, ay); else ctx.lineTo(ax, ay);
            }
            ctx.stroke();
            ctx.fillStyle = 'rgba(' + CONFIG.ashColor + ',0.95)';
            for (var f = 0; f < def.flecks.length; f++) {
                var fleck = def.flecks[f];
                var fx = Math.round(p.x + Math.cos(fleck.ang) *
                    def.r * fleck.dist);
                var fy = Math.round(p.y + Math.sin(fleck.ang) *
                    def.r * fleck.dist * 0.88);
                ctx.fillRect(fx, fy, fleck.size, fleck.size);
            }
        }
        var src = sprite && sprite.bitmap;
        if (alpha && src && src._canvas) {
            ctx.globalCompositeOperation = 'destination-in';
            try {
                ctx.drawImage(src._canvas,
                    Math.floor(frame.x), Math.floor(frame.y), fw, fh,
                    0, 0, fw, fh);
            } catch (e) { /* unclipped fallback stays minor */ }
            ctx.globalCompositeOperation = 'source-over';
        }
        if (bmp._setDirty) bmp._setDirty();
        return { bitmap: bmp, bounds: bounds, placed: placed };
    }

    // ---- Residue record lifecycle ----
    function records(scene) {
        if (!scene._elementResidues) scene._elementResidues = [];
        return scene._elementResidues;
    }

    function findRecord(scene, battler) {
        var list = records(scene);
        for (var i = 0; i < list.length; i++) {
            if (list[i].battler === battler) return list[i];
        }
        return null;
    }

    function destroyRecord(scene, record) {
        var list = records(scene);
        var idx = list.indexOf(record);
        if (idx >= 0) list.splice(idx, 1);
        if (record.container && record.container.parent) {
            record.container.parent.removeChild(record.container);
        }
        record.container = null;
        record.scorch = null;
        record.sprite = null;
        record.frameCache = {};
        record.frameCacheOrder = [];
        record.smoke = [];
    }

    function clearResidue(scene, battler) {
        var record = scene && battler ? findRecord(scene, battler) : null;
        if (record) destroyRecord(scene, record);
        return !!record;
    }

    function applyResidue(scene, battler, element) {
        if (!scene || !battler || !ELEMENTS[element]) return null;
        if (isDead(battler)) { clearResidue(scene, battler); return null; }

        var existing = findRecord(scene, battler);
        if (existing && existing.element !== element) {
            // Different element overwrites; never stacks.
            destroyRecord(scene, existing);
            existing = null;
        }
        if (element !== 'fire') {
            // Water/earth visuals not implemented yet: the overwrite
            // above is their whole effect for now.
            return null;
        }
        if (existing) {
            // Same element refreshes only.
            existing.remaining = CONFIG.fullFrames + CONFIG.fadeFrames;
            existing.accelerated = false;
            existing.age = Math.max(existing.age, CONFIG.fadeInFrames);
            return existing;
        }

        var sprite = spriteFor(scene, battler);
        if (!sprite || typeof Sprite === 'undefined') return null;
        var patches = definePatches(sprite);
        var frame = currentFrame(sprite);
        var rendered = renderFrameMarks(sprite, frame, patches);
        var anchorX = sprite.anchor ? sprite.anchor.x : 0.5;
        var anchorY = sprite.anchor ? sprite.anchor.y : 1;

        var container = new Sprite();
        container.x = -anchorX * frame.width;
        container.y = -anchorY * frame.height;

        var scorch = new Sprite(rendered.bitmap);
        scorch.opacity = 0;
        container.addChild(scorch);

        var smoke = [];
        for (var i = 0; i < CONFIG.smokePoolSize; i++) {
            var wisp = new Sprite(smokeBitmap());
            wisp.anchor.set(0.5, 0.5);
            wisp.tint = CONFIG.smokeTint;
            wisp.opacity = 0;
            wisp.visible = false;
            container.addChild(wisp);
            smoke.push({ sprite: wisp, age: 0, life: 0, x: 0, y: 0,
                drift: 0 });
        }
        sprite.addChild(container);

        var frameCache = {};
        frameCache[frameKey(sprite, frame)] = rendered;
        var record = {
            battler: battler,
            element: element,
            sprite: sprite,
            container: container,
            scorch: scorch,
            smoke: smoke,
            patches: patches,
            placed: rendered.placed,
            bounds: rendered.bounds,
            frameCache: frameCache,
            frameCacheOrder: [frameKey(sprite, frame)],
            lastFrameKey: frameKey(sprite, frame),
            remaining: CONFIG.fullFrames + CONFIG.fadeFrames,
            accelerated: false,
            age: 0,
            spawnTimer: 0
        };
        records(scene).push(record);
        return record;
    }

    function strengthOf(record) {
        // Full visibility through the hold phase; smoothstep
        // fade across the final fadeFrames only.
        if (record.remaining > CONFIG.fadeFrames) return 1;
        var t = Math.max(0, Math.min(1,
            record.remaining / CONFIG.fadeFrames));
        return t * t * (3 - 2 * t);
    }

    function thinkFrames() {
        var base = (window.BattleEnemyAI &&
            typeof BattleEnemyAI.thinkDelayFrames === 'number')
            ? BattleEnemyAI.thinkDelayFrames : 80;
        var cycle = (window.BattleTargetLines &&
            BattleTargetLines.cycleFrames) || 80;
        return Math.max(cycle, base);
    }

    // Burnt enemy turn start: accelerate so residue is gone by
    // the end of the fake-thinking window. Remaining time is
    // capped at the think window (hold remainder + 1s fade).
    function accelerateForTurn(scene, battler) {
        var record = scene && battler ? findRecord(scene, battler) : null;
        if (!record) return false;
        var cap = thinkFrames();
        if (record.remaining > cap) record.remaining = cap;
        record.accelerated = true;
        record.age = Math.max(record.age, CONFIG.fadeInFrames);
        return true;
    }

    // Swap to the cached mark bitmap for the battler's current
    // animation frame; render+cache on first sight of a frame.
    // Cache is bounded (idle/graze/hit/crit = 32 frames typical).
    function syncFrameMarks(record) {
        var sprite = record.sprite;
        if (!sprite) return;
        var frame = currentFrame(sprite);
        var key = frameKey(sprite, frame);
        if (key === record.lastFrameKey) return;
        record.lastFrameKey = key;
        var rendered = record.frameCache[key];
        if (!rendered) {
            rendered = renderFrameMarks(sprite, frame, record.patches);
            record.frameCache[key] = rendered;
            record.frameCacheOrder.push(key);
            while (record.frameCacheOrder.length > 64) {
                delete record.frameCache[record.frameCacheOrder.shift()];
            }
        }
        record.scorch.bitmap = rendered.bitmap;
        record.bounds = rendered.bounds;
        record.placed = rendered.placed;
        var anchorX = sprite.anchor ? sprite.anchor.x : 0.5;
        var anchorY = sprite.anchor ? sprite.anchor.y : 1;
        record.container.x = -anchorX * frame.width;
        record.container.y = -anchorY * frame.height;
    }

    function updateRecord(scene, record) {
        var battler = record.battler;
        if (isDead(battler) || !record.container ||
                !record.container.parent) {
            destroyRecord(scene, record);
            return;
        }
        record.age++;
        record.remaining -= 1;
        if (record.remaining <= 0) {
            destroyRecord(scene, record);
            return;
        }
        syncFrameMarks(record);
        var strength = strengthOf(record);
        var fadeIn = Math.min(1, record.age / CONFIG.fadeInFrames);
        record.scorch.opacity = Math.round(
            CONFIG.scorchPeakOpacity * strength * fadeIn);

        // Smoke wisps: pooled, spawn rate scales with strength.
        record.spawnTimer--;
        var interval = Math.max(4, Math.round(
            CONFIG.smokeSpawnInterval / Math.max(0.15, strength)));
        if (record.spawnTimer <= 0 && strength > 0.08) {
            record.spawnTimer = interval;
            for (var i = 0; i < record.smoke.length; i++) {
                var w = record.smoke[i];
                if (w.life > 0) continue;
                var placed = record.placed.length ? record.placed :
                    [{ x: record.bounds.left, y: record.bounds.top, r: 8 }];
                var p = placed[
                    Math.floor(Math.random() * placed.length)];
                var b = record.bounds;
                var side = p.x < (b.left + b.right) / 2 ? -1 : 1;
                // Smoke lives outside the visible silhouette: spawn
                // beyond the nearest side bound and drift outward.
                w.x = side < 0 ? b.left - 7 : b.right + 7;
                w.y = p.y - p.r * 0.3;
                w.drift = side * (0.12 + Math.random() * 0.12);
                w.age = 0;
                w.life = CONFIG.smokeLifeFrames *
                    (0.75 + Math.random() * 0.5);
                w.sprite.visible = true;
                break;
            }
        }
        for (var j = 0; j < record.smoke.length; j++) {
            var wisp = record.smoke[j];
            if (wisp.life <= 0) continue;
            wisp.age++;
            if (wisp.age >= wisp.life) {
                wisp.life = 0;
                wisp.sprite.visible = false;
                wisp.sprite.opacity = 0;
                continue;
            }
            var t = wisp.age / wisp.life;
            var ease = 1 - Math.pow(1 - t, 2);
            wisp.sprite.x = wisp.x + wisp.drift * wisp.age +
                Math.sin(wisp.age * 0.11 + j) * 2.2;
            wisp.sprite.y = wisp.y - CONFIG.smokeRisePixels * ease;
            var scale = CONFIG.smokeStartScale +
                (CONFIG.smokeEndScale - CONFIG.smokeStartScale) * ease;
            wisp.sprite.scale.x = scale;
            wisp.sprite.scale.y = scale;
            var envelope = Math.sin(Math.PI * Math.min(1, t * 1.08));
            wisp.sprite.opacity = Math.round(
                CONFIG.smokePeakOpacity * envelope * strength * fadeIn);
        }
    }

    function updateResidues(scene) {
        var list = records(scene);
        for (var i = list.length - 1; i >= 0; i--) {
            updateRecord(scene, list[i]);
        }
    }

    // ---- Scene hooks ----
    if (typeof Scene_Battle !== 'undefined') {
        var _BER_applyDamage = Scene_Battle.prototype.applyDamage;
        Scene_Battle.prototype.applyDamage = function(
                attacker, target, damage, style, hitIndex, totalHits,
                action, hitElement) {
            _BER_applyDamage.call(this, attacker, target, damage, style,
                hitIndex, totalHits, action, hitElement);
            if (!target || !(damage > 0)) return;
            var act = action || this._pendingAction;
            var type = damageTypeOf(act);
            if (type !== 1 && type !== 5) return; // HP damage only
            if (isDead(target)) {
                clearResidue(this, target);
                return;
            }
            var element = hitElementOf(act, hitElement);
            if (ELEMENTS[element]) {
                applyResidue(this, target, element);
            }
        };

        var _BER_turnStart = Scene_Battle.prototype._runTurnStartNegativeStatus;
        if (typeof _BER_turnStart === 'function') {
            Scene_Battle.prototype._runTurnStartNegativeStatus = function(step) {
                var battler = (step && step.battler) || this._currentBattler;
                if (battler && battler.isEnemy && battler.isEnemy()) {
                    accelerateForTurn(this, battler);
                }
                _BER_turnStart.call(this, step);
            };
        }

        var _BER_update = Scene_Battle.prototype.update;
        Scene_Battle.prototype.update = function() {
            _BER_update.call(this);
            updateResidues(this);
        };

        var _BER_terminate = Scene_Battle.prototype.terminate;
        if (typeof _BER_terminate === 'function') {
            Scene_Battle.prototype.terminate = function() {
                var list = records(this).slice();
                for (var i = 0; i < list.length; i++) {
                    destroyRecord(this, list[i]);
                }
                _BER_terminate.call(this);
            };
        }
    }

    window.BattleElementResidue = {
        CONFIG: CONFIG,
        apply: applyResidue,
        clear: clearResidue,
        update: updateResidues,
        state: function(scene, battler) {
            var record = scene && battler
                ? findRecord(scene, battler) : null;
            if (!record) return null;
            return {
                element: record.element,
                remaining: record.remaining,
                strength: strengthOf(record),
                patches: record.patches.length,
                cachedFrames: record.frameCacheOrder.length,
                frameKey: record.lastFrameKey,
                accelerated: !!record.accelerated,
                smokeActive: record.smoke.filter(function(w) {
                    return w.life > 0;
                }).length
            };
        }
    };
})();
