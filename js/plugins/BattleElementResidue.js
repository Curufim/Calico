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
 *   Localized minor scorch patches clipped to the battler's visible
 *   alpha silhouette, plus small smoke wisps rising from the patches.
 *   Decay runs 6 seconds at a constant rate.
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
        decayFrames: 360,          // 6 seconds at 60fps
        fadeInFrames: 12,
        scorchPatchCount: 3,       // localized patches, never stacks
        scorchPatchMinRadius: 5,
        scorchPatchMaxRadius: 9,
        scorchPeakOpacity: 118,    // minor tint, sprite stays readable
        scorchColor: '38,43,68',   // palette navy #262b44, never black
        scorchEdgeColor: '93,39,93', // palette #5d275d warm edge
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

    // ---- Scorch bitmap: patches clipped to visible alpha ----
    // Patch centers are sampled from opaque pixels of the battler's
    // current frame (weighted away from the silhouette edge), drawn
    // as irregular soft blobs, then clipped with destination-in
    // against the frame alpha so scorch never floats off-body.
    function buildScorch(sprite) {
        var frame = (sprite && sprite._frame && sprite._frame.width > 0)
            ? sprite._frame
            : { x: 0, y: 0, width: 128, height: 128 };
        var fw = Math.max(8, Math.floor(frame.width));
        var fh = Math.max(8, Math.floor(frame.height));
        var bmp = new Bitmap(fw, fh);
        var ctx = bmp._context;
        var patches = [];
        if (!ctx) return { bitmap: bmp, patches: patches, bounds: bounds, fw: fw, fh: fh };

        var alpha = null;
        var src = sprite && sprite.bitmap;
        if (src && src.isReady && src.isReady() && src._context) {
            try {
                alpha = src._context.getImageData(
                    Math.floor(frame.x), Math.floor(frame.y), fw, fh).data;
            } catch (e) { alpha = null; }
        }
        function opaque(x, y) {
            if (!alpha) return x > fw * 0.25 && x < fw * 0.75 &&
                y > fh * 0.2 && y < fh * 0.9;
            if (x < 0 || y < 0 || x >= fw || y >= fh) return false;
            return alpha[(y * fw + x) * 4 + 3] > 24;
        }

        var bounds = { left: fw * 0.25, right: fw * 0.75,
            top: fh * 0.15, bottom: fh * 0.95 };
        if (alpha) {
            bounds = { left: fw, right: 0, top: fh, bottom: 0 };
            for (var by = 0; by < fh; by++) {
                for (var bx = 0; bx < fw; bx++) {
                    if (alpha[(by * fw + bx) * 4 + 3] <= 24) continue;
                    if (bx < bounds.left) bounds.left = bx;
                    if (bx > bounds.right) bounds.right = bx;
                    if (by < bounds.top) bounds.top = by;
                    if (by > bounds.bottom) bounds.bottom = by;
                }
            }
            if (bounds.right < bounds.left) {
                bounds = { left: fw * 0.25, right: fw * 0.75,
                    top: fh * 0.15, bottom: fh * 0.95 };
            }
        }

        var tries = 0;
        while (patches.length < CONFIG.scorchPatchCount && tries < 400) {
            tries++;
            var x = Math.floor(fw * (0.12 + Math.random() * 0.76));
            var y = Math.floor(fh * (0.10 + Math.random() * 0.82));
            if (!opaque(x, y)) continue;
            // Keep patches off the silhouette edge: neighbors opaque.
            if (!opaque(x - 4, y) || !opaque(x + 4, y) ||
                    !opaque(x, y - 4) || !opaque(x, y + 4)) continue;
            var separated = true;
            for (var pi = 0; pi < patches.length; pi++) {
                var dx = x - patches[pi].x;
                var dy = y - patches[pi].y;
                if (dx * dx + dy * dy < 28 * 28) separated = false;
            }
            if (!separated) continue;
            var r = CONFIG.scorchPatchMinRadius + Math.random() *
                (CONFIG.scorchPatchMaxRadius - CONFIG.scorchPatchMinRadius);
            patches.push({ x: x, y: y, r: r });
        }
        if (!patches.length) {
            patches.push({ x: fw / 2, y: fh * 0.5, r: 12 });
        }

        for (var i = 0; i < patches.length; i++) {
            var p = patches[i];
            // Irregular blob: overlapping offset circles, warm edge
            // under a darker core, all soft alpha (minor tint).
            var blobs = 3;
            for (var b = 0; b < blobs; b++) {
                var ang = Math.random() * Math.PI * 2;
                var dist = Math.random() * p.r * 0.55;
                var bx = p.x + Math.cos(ang) * dist;
                var by = p.y + Math.sin(ang) * dist * 0.8;
                var br = p.r * (0.45 + Math.random() * 0.5);
                var g = ctx.createRadialGradient(bx, by, 0, bx, by, br);
                g.addColorStop(0, 'rgba(' + CONFIG.scorchColor + ',0.62)');
                g.addColorStop(0.7, 'rgba(' + CONFIG.scorchEdgeColor + ',0.30)');
                g.addColorStop(1, 'rgba(' + CONFIG.scorchEdgeColor + ',0)');
                ctx.fillStyle = g;
                ctx.beginPath();
                ctx.arc(bx, by, br, 0, Math.PI * 2);
                ctx.fill();
            }
        }

        if (alpha && src && src._canvas) {
            // Clip to the battler silhouette.
            ctx.globalCompositeOperation = 'destination-in';
            try {
                ctx.drawImage(src._canvas,
                    Math.floor(frame.x), Math.floor(frame.y), fw, fh,
                    0, 0, fw, fh);
            } catch (e) { /* unclipped fallback stays minor */ }
            ctx.globalCompositeOperation = 'source-over';
        }
        if (bmp._setDirty) bmp._setDirty();
        return { bitmap: bmp, patches: patches, bounds: bounds, fw: fw, fh: fh };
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
            existing.remaining = CONFIG.decayFrames;
            existing.age = Math.max(existing.age, CONFIG.fadeInFrames);
            return existing;
        }

        var sprite = spriteFor(scene, battler);
        if (!sprite || typeof Sprite === 'undefined') return null;
        var built = buildScorch(sprite);
        var anchorX = sprite.anchor ? sprite.anchor.x : 0.5;
        var anchorY = sprite.anchor ? sprite.anchor.y : 1;

        var container = new Sprite();
        container.x = -anchorX * built.fw;
        container.y = -anchorY * built.fh;

        var scorch = new Sprite(built.bitmap);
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

        var record = {
            battler: battler,
            element: element,
            container: container,
            scorch: scorch,
            smoke: smoke,
            patches: built.patches,
            bounds: built.bounds,
            remaining: CONFIG.decayFrames,
            age: 0,
            spawnTimer: 0
        };
        records(scene).push(record);
        return record;
    }

    function strengthOf(record) {
        var t = Math.max(0, Math.min(1,
            record.remaining / CONFIG.decayFrames));
        // Hold readable early, ease out late.
        return t * t * (3 - 2 * t);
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
                var p = record.patches[
                    Math.floor(Math.random() * record.patches.length)];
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
                smokeActive: record.smoke.filter(function(w) {
                    return w.life > 0;
                }).length
            };
        }
    };
})();
