/*:
 * @plugindesc v2.4 Troop sprite-fragment death animations, gauge fade on KO, and battle intro slide-in. Requires DoctrineCore (load first) and BattleEngine.
 * @author
 *
 * @param Death Style
 * @desc Default death style: flash, sink, dissolve, glitch, shatter, implode, vaporize
 * @default shatter
 *
 * @param Death Duration
 * @desc Base duration of death animation in frames.
 * @default 120
 *
 * @param Start Anim Frames
 * @desc Frames for battlers to slide in at battle start.
 * @default 36
 *
 * @param Start Anim Offset
 * @desc Horizontal slide-in offset in pixels.
 * @default 120
 *
 * @param Shatter Count
 * @desc Legacy ally shard count. Troop deaths use exact sprite fragments instead.
 * @default 52
 *
 * @param Fragment Cap
 * @desc Maximum mixed 2x2/4x4 troop sprite fragments per death. Boss cap is 1024.
 * @default 768
 *
 * @param Shatter Gravity
 * @desc Gravity acceleration per frame for falling/shatter particles.
 * @default 0.16
 *
 * @param Shatter Speed
 * @desc Base outward or directional speed for particles.
 * @default 3.2
 *
 * @param Gauge Shatter Duration
 * @desc Duration in frames for enemy gauge fade on death.
 * @default 26
 *
 * @param Battle End Delay
 * @desc Extra frames after last death animation finishes before triggering endBattle.
 * @default 0
 *
 * @help
 * BattleDeathAnim.js (v2.4)
 * =========================
 * Handles battler battle-start slide-in and KO/death visual animations
 * while leaving CRT transitions to BattleCamera.js.
 *
 * Troop deaths convert the frozen dead-row frame into exact mixed
 * 2x2/4x4 sprite fragments: 4x4 tiles cover solid interior, 2x2
 * tiles preserve edges and semi-transparent detail, and every
 * fragment retains its source pixels and color. The seven
 * existing death styles keep
 * their timing and choreography, now expressed through fragment
 * release waves, spin, gravity, bounce, swirl, erosion, collapse,
 * glitch bands, or flash pulses. Boss fragment travel, ring, and
 * soul use the established 1.62 scale. Ally deaths retain the
 * previous sprite-motion and sampled-shard presentation.
 *
 * Enemy sequence: BattleSprite dead row plays once, freezes greyed
 * on its last frame, then this effect starts immediately and the
 * assembled fragments replace the sprite. Enemy and boss deaths
 * also release the soul_departure particle preset (bright core
 * light plus large rainbow motes carried up on a breeze from the
 * visible body center, no SE) starting just after the anticipation
 * flash. Death residue remains integrated at the soul tail. When
 * the final enemy soul starts, living party members begin their
 * victory row alongside it. The death effect then stays alive
 * until the preset completes (240f), and BattleEndScreen starts
 * as soon as the last soul finishes; fragment motion keeps the
 * original death duration. Ally deaths do not release souls.
 * $nodeathanim skips the whole effect including souls.
 *
 * Note tags for enemies/actors:
 *   $deathanim:style      (flash, sink, dissolve, glitch, shatter, implode, vaporize)
 *   $deathduration:N      (override duration in frames)
 *   $nodeathanim          (skip custom death animation)
 *   $nodeathresidue       (skip ground residue after soul departure)
 */
(function() {
    'use strict';
    if (!window.DoctrineCore) {
        throw new Error('BattleDeathAnim requires DoctrineCore loaded first');
    }
    // m9: load-order guard (see BattleDashFX). Stock Scene_Battle
    // lacks finishTurn/endBattle/updateStartPhase; capturing those
    // unchecked bound undefined and crashed on first call.
    if (!window.BattleEngine || typeof Scene_Battle === 'undefined' ||
            typeof Scene_Battle.prototype.finishTurn !== 'function' ||
            typeof Scene_Battle.prototype.endBattle !== 'function' ||
            typeof Scene_Battle.prototype.updateStartPhase !== 'function') {
        console.error('[BattleDeathAnim] Requires BattleEngine loaded ' +
            'before BattleDeathAnim; plugin disabled.');
        return;
    }
    var DC = window.DoctrineCore;

    // The death outro changes Scene_Battle phase outside the
    // selector cache's update/dispatch boundaries when endBattle
    // is deferred; drop any same-segment presentation snapshot.
    function invalidatePresentationCache() {
        if (window.BattlePresentationSelector &&
                typeof window.BattlePresentationSelector
                    .invalidateCache === 'function') {
            window.BattlePresentationSelector.invalidateCache();
        }
    }

    var params = PluginManager.parameters('BattleDeathAnim');
    function numParam(name, fallback) {
        var v = params[name];
        if (v == null || v === '') return fallback;
        var n = Number(v);
        return isFinite(n) ? n : fallback;
    }
    var DEFAULT_STYLE        = String(params['Death Style'] || 'shatter').toLowerCase().trim();
    var DEFAULT_DURATION     = Math.max(12, numParam('Death Duration', 120));
    var START_ANIM_FRAMES    = Math.max(1, numParam('Start Anim Frames', 36));
    var START_ANIM_OFFSET    = numParam('Start Anim Offset', 120);
    var SHATTER_COUNT        = Math.max(8, Math.min(140, numParam('Shatter Count', 52)));
    var FRAGMENT_CAP         = Math.max(128, Math.min(1024,
        Math.round(numParam('Fragment Cap', 768))));
    var BOSS_FRAGMENT_CAP    = 1024;
    var BOSS_DEATH_SCALE     = 1.62;
    var SHATTER_GRAVITY      = numParam('Shatter Gravity', 0.16);
    var SHATTER_SPEED        = Math.max(0.2, numParam('Shatter Speed', 3.2));
    var GAUGE_SHATTER_DUR    = Math.max(8, numParam('Gauge Shatter Duration', 26));
    var BATTLE_END_DELAY     = Math.max(0, numParam('Battle End Delay', 0));

    // Soul departure (ParticlePresets.soul_departure): enemy/boss only,
    // starts after anticipation, holds the outro until complete.
    var SOUL_START_FRAME = 18;
    var _soulTagCounter = 0;
    function soulDepartureFrames() {
        return (window.ParticlePresets &&
            window.ParticlePresets.SOUL_DEPARTURE_FRAMES) || 240;
    }

    var VALID_STYLES = ['flash', 'sink', 'dissolve', 'glitch', 'shatter', 'implode', 'vaporize'];

    function validateParticleDependencies() {
        var errors = [];
        if (!window.ParticlePresets ||
                typeof window.ParticlePresets.spawn !== 'function') {
            errors.push('ParticlePresets.spawn is unavailable');
        }
        if (!window.ParticleCore ||
                typeof window.ParticleCore.killByTag !== 'function') {
            errors.push('ParticleCore.killByTag is unavailable');
        }
        if (errors.length > 0) {
            throw new Error(
                '[BattleDeathAnim] Required particle dependencies failed:\n- ' +
                errors.join('\n- ')
            );
        }
    }

    function deathSeed(battler, style) {
        var id = 0;
        if (battler && battler.isActor && battler.isActor()) {
            id = Number(battler._actorId) || 0;
        } else if (battler && battler.isEnemy && battler.isEnemy()) {
            id = (Number(battler._enemyId) || 0) * 1000 +
                (typeof battler.index === 'function' ? battler.index() : 0);
        }
        var text = String(style || '') + ':' + id;
        var hash = 2166136261;
        for (var i = 0; i < text.length; i++) {
            hash ^= text.charCodeAt(i);
            hash = (hash * 16777619) >>> 0;
        }
        return hash || 1;
    }

    function seededRandom(seed) {
        var state = seed >>> 0;
        return function() {
            state += 0x6D2B79F5;
            var t = state;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    function registerDeathParticleTag(tag) {
        if (!tag) return;
        var scene = (typeof SceneManager !== 'undefined') ?
            SceneManager._scene : null;
        if (!scene) return;
        if (!Array.isArray(scene._deathParticleTags)) {
            scene._deathParticleTags = [];
        }
        if (scene._deathParticleTags.indexOf(tag) < 0) {
            scene._deathParticleTags.push(tag);
        }
    }

    // Side colors follow the target-snake semantics: red enemy,
    // green ally; gold marks a boss, matching the TP rarity accent.
    var COLOR_ENEMY = '#d94964';
    var COLOR_ALLY  = '#46d277';
    var COLOR_BOSS  = '#f5a61b';

    // Style SE pairing (S9). Names verified present in audio/se.
    var STYLE_SE = {
        flash:    { name: 'Flash1',    volume: 45, pitch: 100 },
        sink:     { name: 'Fall',      volume: 45, pitch: 90 },
        dissolve: { name: 'Darkness2', volume: 45, pitch: 100 },
        glitch:   { name: 'Crash',     volume: 38, pitch: 125 },
        shatter:  { name: 'Break',     volume: 55, pitch: 100 },
        implode:  { name: 'Break',     volume: 50, pitch: 80 },
        vaporize: { name: 'Darkness2', volume: 48, pitch: 110 }
    };

    // Easing: core motion family (S1/S20). inOutQuad normalized to
    // the core easeInOutCubic.
    var Ease = {
        outQuad: DC.motion.easeOutQuad,
        inQuad: DC.motion.easeInQuad,
        inOutQuad: DC.motion.easeInOutCubic,
        outCubic: DC.motion.easeOutCubic,
        inCubic: DC.motion.easeInCubic,
        inOutCubic: DC.motion.easeInOutCubic,
        outBack: DC.motion.easeOutBack
    };

    var clamp01 = DC.clamp01;
    function stageT(frame, start, len) { return clamp01((frame - start) / len); }

    // ================================================================
    // Battler note / style resolution
    // ================================================================
    function getBattlerNote(battler) {
        if (!battler) return '';
        if (battler.isEnemy && battler.isEnemy() && battler.enemy) {
            return (battler.enemy() && battler.enemy().note) || '';
        }
        if (battler.isActor && battler.isActor() && $dataActors[battler._actorId]) {
            return $dataActors[battler._actorId].note || '';
        }
        return '';
    }

    function getBattlerDeathStyle(battler) {
        var note = getBattlerNote(battler);
        if (/\$nodeathanim\b/i.test(note)) return 'none';
        var m = note.match(/\$deathanim:([a-z]+)/i);
        if (m) {
            var s = m[1].toLowerCase().trim();
            if (VALID_STYLES.indexOf(s) >= 0) return s;
        }
        return VALID_STYLES.indexOf(DEFAULT_STYLE) >= 0 ? DEFAULT_STYLE : 'shatter';
    }

    function getBattlerDeathDuration(battler) {
        var note = getBattlerNote(battler);
        var m = note.match(/\$deathduration:(\d+)/i);
        if (m) return Math.max(10, Number(m[1]));
        return DEFAULT_DURATION;
    }

    function isBossBattler(battler) {
        if (window.BattlePresentationSelector &&
                typeof BattlePresentationSelector.isBoss ===
                    'function') {
            return BattlePresentationSelector.isBoss(battler);
        }
        if (!battler || !(battler.isEnemy && battler.isEnemy())) return false;
        return /\$boss\b/i.test(getBattlerNote(battler));
    }

    // ================================================================
    // Shard bitmaps: small diamond / triangle / square shapes tinted
    // with colors sampled from the dying sprite. Cached by shape,
    // size and color so a death allocates no repeated bitmaps.
    // ================================================================
    function getShardBitmap(shape, size, color) {
        var s = Math.max(2, Math.min(9, Math.round(size)));
        if (shape === 'diamond') {
            return DC.diamond.bitmap(s * 2, color, true, 'rgba(0,0,0,0)');
        }
        return DC.cache.bitmap(
            'deathShard|' + shape + '|' + s + '|' + color, s * 2, s * 2,
            function(bmp, ctx) {
                ctx.save();
                ctx.beginPath();
                if (shape === 'triangle') {
                    ctx.moveTo(s, 0);
                    ctx.lineTo(s * 2, s * 2);
                    ctx.lineTo(0, s * 2);
                } else {
                    ctx.rect(s * 0.5, s * 0.5, s, s);
                }
                ctx.closePath();
                ctx.fillStyle = color;
                ctx.fill();
                // Top facet highlight, echoing the banded gauge fill.
                ctx.beginPath();
                ctx.moveTo(s, 0);
                ctx.lineTo(s * 2, s);
                ctx.lineTo(0, s);
                ctx.closePath();
                ctx.fillStyle = 'rgba(244,244,244,0.35)';
                ctx.fill();
                ctx.restore();
            });
    }


    // Sample opaque pixel colors AND their positions from the current
    // sprite frame, so shards burst from where the body actually was.
    function sampleSpritePixels(sprite, count, random) {
        random = random || function() { return 0.5; };
        var samples = [];
        var bmp = sprite && sprite.bitmap;
        var frame = sprite && sprite._frame;
        if (bmp && bmp.isReady() && bmp._canvas && frame && frame.width > 0 && frame.height > 0) {
            try {
                var ctx = bmp._context;
                var sx = Math.max(0, Math.floor(frame.x));
                var sy = Math.max(0, Math.floor(frame.y));
                var sw = Math.max(1, Math.min(bmp.width - sx, Math.floor(frame.width)));
                var sh = Math.max(1, Math.min(bmp.height - sy, Math.floor(frame.height)));
                var imgData = ctx.getImageData(sx, sy, sw, sh).data;
                var attempts = 0;
                var maxAttempts = count * 16;
                while (samples.length < count && attempts < maxAttempts) {
                    attempts++;
                    var px = Math.floor(random() * sw);
                    var py = Math.floor(random() * sh);
                    var idx = (py * sw + px) * 4;
                    if (imgData[idx + 3] > 40) {
                        samples.push({
                            color: 'rgb(' + imgData[idx] + ',' + imgData[idx + 1] + ',' + imgData[idx + 2] + ')',
                            u: sw > 1 ? px / (sw - 1) : 0.5,
                            v: sh > 1 ? py / (sh - 1) : 0.5
                        });
                    }
                }
            } catch (e) {
                // Fallback if canvas is tainted or inaccessible.
            }
        }
        var fallbackPalette = ['#fbf3e4', '#f1d8ad', '#e1b972', '#8aa5b8', '#e07f5e'];
        while (samples.length < count) {
            samples.push({
                color: fallbackPalette[samples.length % fallbackPalette.length],
                u: random(),
                v: random()
            });
        }
        return samples;
    }

    // ================================================================
    // Troop sprite fragments
    //
    // The frozen dead-row frame is tessellated once per sheet/frame:
    // solid opaque interior becomes exact 4x4 source crops, while
    // edges and semi-transparent detail split into exact 2x2 crops.
    // Descriptors and PIXI sprites/states are pooled/cached;
    // steady-state fragment update allocates nothing and redraws no
    // bitmap. WebGL renders through PIXI.SpriteBatch (one shared
    // base texture, per-fragment crop/alpha/rotation/scale); the
    // canvas renderer uses a plain container for transform fidelity.
    // ================================================================
    var FRAGMENT_POOL_MAX = 1536;
    var FRAGMENT_CACHE_MAX = 16;
    var SILHOUETTE_CACHE_MAX = 8;
    var _fragmentDescriptorCache = {};
    var _fragmentDescriptorOrder = [];
    var _silhouetteCache = {};
    var _silhouetteOrder = [];
    var _fragmentSpritePool = [];
    var _fragmentStatePool = [];
    var _activeFragmentCount = 0;
    var _peakFragmentCount = 0;
    var _fragmentCacheHits = 0;
    var _fragmentCacheMisses = 0;
    var _lastFragmentStats = null;

    function touchCacheOrder(order, key) {
        var index = order.indexOf(key);
        if (index >= 0) order.splice(index, 1);
        order.push(key);
    }

    function buildSilhouetteBitmap(data, frameW, frameH) {
        var out = new Bitmap(frameW, frameH);
        var target = out._context.createImageData(frameW, frameH);
        for (var i = 0; i < data.length; i += 4) {
            target.data[i] = 244;
            target.data[i + 1] = 244;
            target.data[i + 2] = 244;
            target.data[i + 3] = data[i + 3];
        }
        out._context.putImageData(target, 0, 0);
        out._setDirty();
        return out;
    }

    function fragmentRectStats(data, frameW, x, y, w, h) {
        var count = 0;
        var alphaMass = 0;
        var minAlpha = 255;
        var minR = 255, minG = 255, minB = 255;
        var maxR = 0, maxG = 0, maxB = 0;
        for (var py = y; py < y + h; py++) {
            var row = py * frameW;
            for (var px = x; px < x + w; px++) {
                var idx = (row + px) * 4;
                var alpha = data[idx + 3];
                if (alpha <= 16) continue;
                count++;
                alphaMass += alpha;
                if (alpha < minAlpha) minAlpha = alpha;
                if (data[idx] < minR) minR = data[idx];
                if (data[idx] > maxR) maxR = data[idx];
                if (data[idx + 1] < minG) minG = data[idx + 1];
                if (data[idx + 1] > maxG) maxG = data[idx + 1];
                if (data[idx + 2] < minB) minB = data[idx + 2];
                if (data[idx + 2] > maxB) maxB = data[idx + 2];
            }
        }
        var range = count ? Math.max(maxR - minR, maxG - minG,
            maxB - minB) : 0;
        return {
            count: count,
            alphaMass: alphaMass,
            minAlpha: count ? minAlpha : 0,
            range: range
        };
    }

    function adaptFragmentDescriptors(descriptors, cap) {
        if (descriptors.length <= cap) return descriptors;
        var groups = {};
        var groupList = [];
        var i, desc, key, group;
        for (i = 0; i < descriptors.length; i++) {
            desc = descriptors[i];
            key = desc.parentX + ',' + desc.parentY;
            group = groups[key];
            if (!group) {
                group = {
                    key: key,
                    parentX: desc.parentX,
                    parentY: desc.parentY,
                    parentW: desc.parentW,
                    parentH: desc.parentH,
                    items: [],
                    indices: [],
                    score: 0
                };
                groups[key] = group;
                groupList.push(group);
            }
            group.items.push(desc);
            group.indices.push(i);
            group.score += desc.range + (1 - desc.coverage) * 96;
        }
        groupList.sort(function(a, b) { return a.score - b.score; });
        var removed = [];
        var merged = [];
        var count = descriptors.length;
        for (i = 0; i < groupList.length && count > cap; i++) {
            group = groupList[i];
            if (group.items.length < 2) continue;
            var alphaMass = 0;
            var range = 0;
            var coverage = 0;
            for (var j = 0; j < group.items.length; j++) {
                removed[group.indices[j]] = true;
                alphaMass += group.items[j].alphaMass;
                range = Math.max(range, group.items[j].range);
                coverage += group.items[j].coverage;
            }
            merged.push({
                x: group.parentX,
                y: group.parentY,
                w: group.parentW,
                h: group.parentH,
                parentX: group.parentX,
                parentY: group.parentY,
                parentW: group.parentW,
                parentH: group.parentH,
                alphaMass: alphaMass,
                range: range,
                coverage: Math.min(1, coverage)
            });
            count -= group.items.length - 1;
        }
        var result = [];
        for (i = 0; i < descriptors.length; i++) {
            if (!removed[i]) result.push(descriptors[i]);
        }
        for (i = 0; i < merged.length; i++) result.push(merged[i]);
        if (result.length > cap) {
            // Last-resort budget degradation for frames larger than
            // the authored 128x128 contract: retain the strongest
            // alpha mass rather than exceeding the fragment cap.
            result.sort(function(a, b) {
                return b.alphaMass - a.alphaMass;
            });
            result.length = cap;
        }
        return result;
    }

    function getFragmentDescriptors(sprite, cap, frameOverride) {
        if (!window.PIXI || !PIXI.Sprite || !PIXI.Texture ||
                !PIXI.Rectangle || !sprite || sprite._usePlaceholder) {
            return null;
        }
        var bmp = sprite.bitmap;
        var frame = frameOverride || sprite._frame;
        if (!bmp || !bmp.isReady || !bmp.isReady() || !bmp._context ||
                !bmp.baseTexture || !frame || frame.width <= 0 ||
                frame.height <= 0) {
            return null;
        }
        var frameX = Math.max(0, Math.floor(frame.x));
        var frameY = Math.max(0, Math.floor(frame.y));
        var frameW = Math.min(Math.floor(frame.width),
            bmp.width - frameX);
        var frameH = Math.min(Math.floor(frame.height),
            bmp.height - frameY);
        if (frameW < 2 || frameH < 2) return null;
        var url = bmp._url || bmp.url || '';
        var key = url + '|' + frameX + ',' + frameY + ',' +
            frameW + ',' + frameH + '|' + cap;
        if (url && _fragmentDescriptorCache.hasOwnProperty(key)) {
            _fragmentCacheHits++;
            touchCacheOrder(_fragmentDescriptorOrder, key);
            return _fragmentDescriptorCache[key];
        }
        _fragmentCacheMisses++;
        var data;
        try {
            data = bmp._context.getImageData(
                frameX, frameY, frameW, frameH).data;
        } catch (e) {
            return null;
        }
        var descriptors = [];
        for (var cy = 0; cy < frameH; cy += 4) {
            var cellH = Math.min(4, frameH - cy);
            for (var cx = 0; cx < frameW; cx += 4) {
                var cellW = Math.min(4, frameW - cx);
                var cell = fragmentRectStats(
                    data, frameW, cx, cy, cellW, cellH);
                if (!cell.count) continue;
                if (cellW === 4 && cellH === 4 &&
                        cell.count === 16 && cell.minAlpha > 180) {
                    descriptors.push({
                        x: cx, y: cy, w: 4, h: 4,
                        parentX: cx, parentY: cy,
                        parentW: cellW, parentH: cellH,
                        alphaMass: cell.alphaMass,
                        range: cell.range,
                        coverage: 1
                    });
                    continue;
                }
                for (var qy = cy; qy < cy + cellH; qy += 2) {
                    var qh = Math.min(2, cy + cellH - qy);
                    for (var qx = cx; qx < cx + cellW; qx += 2) {
                        var qw = Math.min(2, cx + cellW - qx);
                        var quad = fragmentRectStats(
                            data, frameW, qx, qy, qw, qh);
                        if (!quad.count) continue;
                        descriptors.push({
                            x: qx, y: qy, w: qw, h: qh,
                            parentX: cx, parentY: cy,
                            parentW: cellW, parentH: cellH,
                            alphaMass: quad.alphaMass,
                            range: quad.range,
                            coverage: quad.count / (qw * qh)
                        });
                    }
                }
            }
        }
        if (!descriptors.length) return null;
        descriptors = adaptFragmentDescriptors(descriptors, cap);
        var info = {
            descriptors: descriptors,
            frameX: frameX,
            frameY: frameY,
            frameW: frameW,
            frameH: frameH,
            baseTexture: bmp.baseTexture,
            bitmap: bmp,
            silhouetteBitmap: null
        };
        try {
            // Share the descriptor alpha pass: the flash overlay
            // silhouette is built from the same getImageData result
            // instead of rescanning the frame at death time.
            info.silhouetteBitmap = buildSilhouetteBitmap(
                data, frameW, frameH);
        } catch (e2) {
            info.silhouetteBitmap = null;
        }
        if (url) {
            _fragmentDescriptorCache[key] = info;
            _fragmentDescriptorOrder.push(key);
            while (_fragmentDescriptorOrder.length >
                    FRAGMENT_CACHE_MAX) {
                var oldKey = _fragmentDescriptorOrder.shift();
                delete _fragmentDescriptorCache[oldKey];
            }
        }
        return info;
    }

    function getSilhouetteBitmap(sprite, info) {
        if (!sprite || !info || !info.bitmap) return null;
        var bmp = info.bitmap;
        var url = bmp._url || bmp.url || '';
        var key = url + '|' + info.frameX + ',' + info.frameY + ',' +
            info.frameW + ',' + info.frameH;
        if (url && _silhouetteCache.hasOwnProperty(key)) {
            touchCacheOrder(_silhouetteOrder, key);
            return _silhouetteCache[key];
        }
        if (info.silhouetteBitmap) {
            if (url) {
                _silhouetteCache[key] = info.silhouetteBitmap;
                touchCacheOrder(_silhouetteOrder, key);
                while (_silhouetteOrder.length >
                        SILHOUETTE_CACHE_MAX) {
                    var oldSharedKey = _silhouetteOrder.shift();
                    delete _silhouetteCache[oldSharedKey];
                }
            }
            return info.silhouetteBitmap;
        }
        var out;
        try {
            var source = bmp._context.getImageData(
                info.frameX, info.frameY,
                info.frameW, info.frameH);
            out = buildSilhouetteBitmap(
                source.data, info.frameW, info.frameH);
        } catch (e) {
            return null;
        }
        if (url) {
            _silhouetteCache[key] = out;
            _silhouetteOrder.push(key);
            while (_silhouetteOrder.length > SILHOUETTE_CACHE_MAX) {
                var oldKey = _silhouetteOrder.shift();
                delete _silhouetteCache[oldKey];
            }
        }
        return out;
    }

    // Precompute the frozen dead-row descriptors + silhouette during
    // battle intro so the first KO does not pay the synchronous
    // frame scan. BattleSprite dead row is row 13, held on its last
    // frame; legacy/no-dead-row sheets keep the death-time path
    // because their frozen frame is not known in advance.
    function prewarmDeathFragments(sprite) {
        if (!sprite || !sprite._isEnemy || sprite._usePlaceholder ||
                sprite._deathFragmentsPrewarmed) {
            return !!(sprite && sprite._deathFragmentsPrewarmed);
        }
        if (!sprite.bitmap || !sprite.bitmap.isReady ||
                !sprite.bitmap.isReady() ||
                typeof sprite._hasStateRow !== 'function' ||
                !sprite._hasStateRow('dead') ||
                typeof sprite._computeFrameSize !== 'function' ||
                typeof sprite._stateFrameCount !== 'function') {
            return false;
        }
        var fs = sprite._computeFrameSize();
        if (!fs || !fs.fw || !fs.fh) return false;
        var frames = Math.max(1, sprite._stateFrameCount('dead'));
        var cap = isBossBattler(sprite._battler) ?
            BOSS_FRAGMENT_CAP : FRAGMENT_CAP;
        var info = getFragmentDescriptors(sprite, cap, {
            x: (frames - 1) * fs.fw,
            y: 13 * fs.fh,
            width: fs.fw,
            height: fs.fh
        });
        if (!info) return false;
        getSilhouetteBitmap(sprite, info);
        sprite._deathFragmentsPrewarmed = true;
        return true;
    }

    function getRingBitmap(color, boss) {
        var rx = boss ? 84 : 66;
        var ry = rx * 0.30;
        return DC.cache.bitmap(
            'deathRing|' + color + '|' + (boss ? 1 : 0), 160, 48,
            function(bmp, ctx) {
                ctx.save();
                ctx.beginPath();
                ctx.ellipse(80, 24, rx, ry, 0, 0, Math.PI * 2);
                ctx.strokeStyle = color;
                ctx.globalAlpha = 0.75;
                ctx.lineWidth = 2;
                ctx.stroke();
                ctx.globalAlpha = 0.9;
                ctx.fillStyle = color;
                var ticks = [[80 - rx, 24], [80 + rx, 24],
                    [80, 24 - ry], [80, 24 + ry]];
                for (var i = 0; i < ticks.length; i++) {
                    DC.diamond.draw(ctx, ticks[i][0], ticks[i][1],
                        3.5, 3.5, color, null);
                }
                ctx.restore();
            });
    }

    function acquireFragmentSprite(baseTexture, x, y, w, h) {
        var sprite = _fragmentSpritePool.pop();
        if (!sprite) {
            sprite = new PIXI.Sprite(new PIXI.Texture(
                baseTexture, new PIXI.Rectangle(x, y, w, h)));
        } else {
            sprite.texture.baseTexture = baseTexture;
            sprite.texture.frame.x = x;
            sprite.texture.frame.y = y;
            sprite.texture.frame.width = w;
            sprite.texture.frame.height = h;
            sprite.texture.setFrame(sprite.texture.frame);
        }
        sprite.anchor.x = 0.5;
        sprite.anchor.y = 0.5;
        sprite.alpha = 1;
        sprite.rotation = 0;
        sprite.scale.x = 1;
        sprite.scale.y = 1;
        sprite.blendMode = 0;
        sprite.visible = true;
        return sprite;
    }

    function releaseFragmentSprite(sprite) {
        if (!sprite) return;
        if (sprite.parent) sprite.parent.removeChild(sprite);
        sprite.alpha = 1;
        sprite.rotation = 0;
        sprite.scale.x = 1;
        sprite.scale.y = 1;
        sprite.visible = true;
        if (_fragmentSpritePool.length < FRAGMENT_POOL_MAX) {
            _fragmentSpritePool.push(sprite);
        }
    }

    function acquireFragmentState() {
        return _fragmentStatePool.pop() || {};
    }

    function releaseFragmentState(state) {
        if (!state) return;
        state.sprite = null;
        if (_fragmentStatePool.length < FRAGMENT_POOL_MAX) {
            _fragmentStatePool.push(state);
        }
    }

    function fragmentStats() {
        return {
            active: _activeFragmentCount,
            peak: _peakFragmentCount,
            pooledSprites: _fragmentSpritePool.length,
            pooledStates: _fragmentStatePool.length,
            descriptorCacheEntries: _fragmentDescriptorOrder.length,
            silhouetteCacheEntries: _silhouetteOrder.length,
            cacheHits: _fragmentCacheHits,
            cacheMisses: _fragmentCacheMisses,
            last: _lastFragmentStats
        };
    }

    // ================================================================
    // Sprite_DeathEffect — staged death FX:
    //   anticipation (flash + squash, ~10% of duration)
    //   troop: exact sprite fragments perform the style choreography
    //   ally: legacy battler-sprite motion + sampled shards
    //   feet ring pulse + soul departure/residue integration
    // Fragment motion keeps the resolved death duration; enemy
    // effects remain alive through soul departure when present.
    // ================================================================
    function Sprite_DeathEffect() { this.initialize.apply(this, arguments); }
    Sprite_DeathEffect.prototype = Object.create(Sprite.prototype);
    Sprite_DeathEffect.prototype.constructor = Sprite_DeathEffect;

    Sprite_DeathEffect.prototype.initialize = function(battlerSprite, style, duration) {
        Sprite.prototype.initialize.call(this);
        this._targetSprite = battlerSprite;
        this._style = style || 'shatter';
        this._duration = Math.max(12, duration || DEFAULT_DURATION);
        this._frame = 0;
        this._done = false;
        this._disposed = false;
        this._motes = [];
        this._fragments = [];
        this._fragmentBatch = null;
        this._fragmentMode = false;
        this._fragmentVisualDone = false;
        this._visualDone = false;
        this._ringDone = false;
        this._fragmentsCounted = false;
        this._fragmentInfo = null;
        this._flashOverlay = null;
        this._sePlayed = false;
        this._soulsStarted = false;
        this._soulTag = null;
        this._residueTag = null;

        var battler = battlerSprite && battlerSprite._battler;
        this._random = seededRandom(deathSeed(battler, style));
        this._isEnemy = !!(battlerSprite && battlerSprite._isEnemy);
        this._isBoss = isBossBattler(battler);
        this._sideColor = this._isBoss ? COLOR_BOSS
            : this._isEnemy ? COLOR_ENEMY : COLOR_ALLY;

        // Origin is the battler's exact home position, never a transient
        // shake/dash offset: the effect replaces the sprite in place.
        var bx = battlerSprite
            ? (battlerSprite._targetX != null ? battlerSprite._targetX : battlerSprite.x) : 0;
        var by = battlerSprite
            ? (battlerSprite._targetY != null ? battlerSprite._targetY : battlerSprite.y) : 0;
        var fw = (battlerSprite && battlerSprite._frame && battlerSprite._frame.width) ? battlerSprite._frame.width : 48;
        var fh = (battlerSprite && battlerSprite._frame && battlerSprite._frame.height) ? battlerSprite._frame.height : 48;
        this._baseScaleX = battlerSprite && battlerSprite._baseScaleX != null
            ? battlerSprite._baseScaleX
            : ((battlerSprite && battlerSprite.scale &&
                battlerSprite.scale.x) || 1);
        this._baseScaleY = battlerSprite && battlerSprite._baseScaleY != null
            ? battlerSprite._baseScaleY
            : ((battlerSprite && battlerSprite.scale &&
                battlerSprite.scale.y) || 1);
        var sx = Math.abs(this._baseScaleX || 1);
        var sy = Math.abs(this._baseScaleY || 1);

        this._dispW = Math.max(16, fw * sx);
        this._dispH = Math.max(16, fh * sy);
        this._originX = bx;
        this._originY = by;
        this._centerX = bx;
        this._centerY = by - this._dispH * 0.5;
        this._bodyCenterX = this._centerX;
        this._bodyCenterY = this._centerY;
        this._bodyW = this._dispW;
        this._bodyH = this._dispH;
        this._bodyBounds = null;
        if (this._isEnemy && battlerSprite && DC.anchor &&
                DC.anchor.battlerBounds) {
            var bounds = DC.anchor.battlerBounds(battlerSprite);
            if (bounds) {
                this._bodyBounds = bounds;
                this._bodyCenterX = bounds.centerX + bx -
                    battlerSprite.x;
                this._bodyCenterY = bounds.centerY + by -
                    battlerSprite.y;
                this._bodyW = bounds.width;
                this._bodyH = bounds.height;
                this._centerX = this._bodyCenterX;
                this._centerY = this._bodyCenterY;
            }
        }
        this._floorY = by;
        this._anticipation = Math.max(4, Math.round(this._duration * 0.10));
        // Style motion keeps _duration; the effect (and therefore the
        // death_anim outro / BattleEndScreen) waits for soul departure
        // to play out on enemy and boss deaths.
        this._totalDuration = this._duration;

        this.x = 0;
        this.y = 0;

        // Feet ring pulse, drawn under fragments/shards. The ring
        // bitmap is cached; update only scales/fades it (S24).
        this._ringSprite = new Sprite(
            getRingBitmap(this._sideColor, this._isBoss));
        this._ringSprite.anchor.x = 0.5;
        this._ringSprite.anchor.y = 0.5;
        this._ringSprite.x = this._originX;
        this._ringSprite.y = this._originY;
        this._ringSprite.opacity = 0;
        this.addChild(this._ringSprite);

        if (!this._isEnemy || !this._buildFragments(battlerSprite)) {
            this._buildParticles(battlerSprite);
        }

    };

    Sprite_DeathEffect.prototype._releaseFragments = function() {
        if (this._fragments && this._fragments.length) {
            if (this._fragmentsCounted) {
                _activeFragmentCount = Math.max(0,
                    _activeFragmentCount - this._fragments.length);
                this._fragmentsCounted = false;
            }
            for (var i = 0; i < this._fragments.length; i++) {
                var state = this._fragments[i];
                releaseFragmentSprite(state.sprite);
                releaseFragmentState(state);
            }
            this._fragments.length = 0;
        }
        if (this._fragmentBatch && this._fragmentBatch.parent) {
            this._fragmentBatch.parent.removeChild(
                this._fragmentBatch);
        }
        this._fragmentBatch = null;
        if (this._flashOverlay) {
            this._flashOverlay.opacity = 0;
            this._flashOverlay.visible = false;
        }
        this._fragmentMode = false;
    };

    Sprite_DeathEffect.prototype.dispose = function() {
        if (this._disposed) return;
        this._disposed = true;
        this._releaseFragments();
    };

    Sprite_DeathEffect.prototype._buildFragments = function(battlerSprite) {
        var cap = this._isBoss ? BOSS_FRAGMENT_CAP : FRAGMENT_CAP;
        var info = getFragmentDescriptors(battlerSprite, cap);
        if (!info || !info.descriptors.length) return false;
        this._fragmentInfo = info;
        var useBatch = window.PIXI && PIXI.SpriteBatch &&
            typeof Graphics !== 'undefined' && Graphics.isWebGL &&
            Graphics.isWebGL();
        var batch = useBatch ? new PIXI.SpriteBatch()
            : new PIXI.DisplayObjectContainer();
        this._fragmentBatch = batch;
        this.addChild(batch);

        var anchorX = battlerSprite.anchor &&
            isFinite(battlerSprite.anchor.x)
            ? battlerSprite.anchor.x : 0.5;
        var anchorY = battlerSprite.anchor &&
            isFinite(battlerSprite.anchor.y)
            ? battlerSprite.anchor.y : 1;
        var motionScale = this._isBoss ? BOSS_DEATH_SCALE : 1;
        var maxRadius = Math.max(1, Math.sqrt(
            this._bodyW * this._bodyW +
            this._bodyH * this._bodyH) * 0.5);
        var swirlDir = this._random() < 0.5 ? -1 : 1;
        var fadeStart = 0.68;
        var fadeEnd = 1;
        if (this._style === 'implode') {
            fadeStart = 0.52; fadeEnd = 0.96;
        } else if (this._style === 'vaporize') {
            fadeStart = 0.42; fadeEnd = 1;
        } else if (this._style === 'dissolve') {
            fadeStart = 0.30; fadeEnd = 1;
        } else if (this._style === 'glitch') {
            fadeStart = 0.42; fadeEnd = 0.96;
        } else if (this._style === 'flash') {
            fadeStart = 0.22; fadeEnd = 0.92;
        } else if (this._style === 'sink') {
            fadeStart = 0.62; fadeEnd = 1;
        }
        this._fragmentFadeStart = fadeStart;
        this._fragmentFadeEnd = fadeEnd;

        var count2 = 0;
        var count4 = 0;
        var countOther = 0;
        try {
            for (var i = 0; i < info.descriptors.length; i++) {
                var desc = info.descriptors[i];
                if (desc.w === 2 && desc.h === 2) count2++;
                else if (desc.w === 4 && desc.h === 4) count4++;
                else countOther++;
                var sprite = acquireFragmentSprite(
                    info.baseTexture,
                    info.frameX + desc.x,
                    info.frameY + desc.y,
                    desc.w, desc.h);
                var centerLocalX = desc.x + desc.w * 0.5;
                var centerLocalY = desc.y + desc.h * 0.5;
                var homeX = this._originX +
                    (centerLocalX - anchorX * info.frameW) *
                    this._baseScaleX;
                var homeY = this._originY +
                    (centerLocalY - anchorY * info.frameH) *
                    this._baseScaleY;
                var dx = homeX - this._bodyCenterX;
                var dy = homeY - this._bodyCenterY;
                var dist = Math.max(1, Math.sqrt(dx * dx + dy * dy));
                var nx = dx / dist;
                var ny = dy / dist;
                var distNorm = Math.min(1, dist / maxRadius);
                var u = info.frameW > 1
                    ? centerLocalX / info.frameW : 0.5;
                var v = info.frameH > 1
                    ? centerLocalY / info.frameH : 0.5;
                var r1 = this._random();
                var r2 = this._random();
                var r3 = this._random();
                var r4 = this._random();
                var delay = this._anticipation;
                var vx = 0, vy = 0, grav = 0, drag = 0.985;
                var spin = (r4 - 0.5) * 0.16;
                var bounce = 0;

                if (this._style === 'shatter') {
                    delay += Math.floor(distNorm * 14 + r1 * 7);
                    var speed = SHATTER_SPEED *
                        (0.38 + r2 * 0.95) * motionScale;
                    vx = nx * speed + (r3 - 0.5) * 0.9;
                    vy = ny * speed - 1.05 - r1 * 1.25;
                    grav = SHATTER_GRAVITY * 0.8;
                    drag = 0.978;
                    bounce = 0.38;
                    spin = (r4 - 0.5) * 0.42;
                } else if (this._style === 'implode') {
                    delay += Math.floor((1 - distNorm) * 10 + r1 * 9);
                    vx = nx * 0.38 * motionScale;
                    vy = ny * 0.38 * motionScale;
                    drag = 0.96;
                    spin = swirlDir * (0.12 + r4 * 0.30);
                } else if (this._style === 'vaporize') {
                    delay += Math.floor((1 - v) * 24 + r1 * 11);
                    vx = (r2 - 0.5) * 0.70;
                    vy = -(0.55 + r3 * 1.15) * motionScale;
                    grav = -0.015;
                    drag = 0.985;
                    spin = (r4 - 0.5) * 0.12;
                } else if (this._style === 'dissolve') {
                    delay += Math.floor(r1 * 34 + (1 - v) * 12);
                    vx = (r2 - 0.5) * 0.52;
                    vy = -(0.22 + r3 * 0.68) * motionScale;
                    grav = -0.008;
                    drag = 0.98;
                    spin = (r4 - 0.5) * 0.10;
                } else if (this._style === 'sink') {
                    delay += Math.floor(v * 18 + r1 * 11);
                    vx = (r2 - 0.5) * 0.38;
                    vy = 0.20 + r3 * 0.58;
                    grav = 0.026;
                    drag = 0.985;
                    bounce = 0.18;
                    spin = (r4 - 0.5) * 0.14;
                } else if (this._style === 'glitch') {
                    var band = Math.min(7, Math.floor(v * 8));
                    delay += (band % 3) * 4 + Math.floor(r1 * 13);
                    vx = (r2 - 0.5) * SHATTER_SPEED * 1.45 *
                        motionScale;
                    vy = (r3 - 0.5) * 0.95;
                    drag = 0.92;
                    spin = (r4 - 0.5) * 0.72;
                } else { // flash
                    delay += Math.floor(distNorm * 10 + r1 * 9);
                    vx = nx * (0.38 + r2 * 0.72) * motionScale;
                    vy = ny * 0.52 - 0.28;
                    grav = 0.02;
                    drag = 0.965;
                    spin = (r4 - 0.5) * 0.20;
                }

                var state = acquireFragmentState();
                state.sprite = sprite;
                state.homeX = homeX;
                state.homeY = homeY;
                state.x = homeX;
                state.y = homeY;
                state.vx = vx;
                state.vy = vy;
                state.grav = grav;
                state.drag = drag;
                state.spin = spin;
                state.rotation = 0;
                state.phase = r1 * Math.PI * 2;
                state.delay = delay;
                state.bounce = bounce;
                state.floorY = this._floorY -
                    desc.h * Math.abs(this._baseScaleY) * 0.5 +
                    (r3 - 0.5) * 5;
                state.scaleFactor = 1;
                state.alpha = 1;
                state.band = Math.min(7, Math.floor(v * 8));
                state.swirlDir = swirlDir;
                state.nx = nx;
                state.ny = ny;
                state.u = u;
                state.v = v;
                state.distNorm = distNorm;
                state.settled = false;
                state.done = false;
                sprite.position.x = Math.round(homeX);
                sprite.position.y = Math.round(homeY);
                sprite.scale.x = this._baseScaleX;
                sprite.scale.y = this._baseScaleY;
                batch.addChild(sprite);
                this._fragments.push(state);
            }
        } catch (e) {
            this._releaseFragments();
            return false;
        }

        var silhouette = null;
        try {
            silhouette = getSilhouetteBitmap(battlerSprite, info);
        } catch (e) {
            silhouette = null;
        }
        if (silhouette) {
            this._flashOverlay = new Sprite(silhouette);
            this._flashOverlay.anchor.x = anchorX;
            this._flashOverlay.anchor.y = anchorY;
            this._flashOverlay.x = this._originX;
            this._flashOverlay.y = this._originY;
            this._flashOverlay.scale.x = this._baseScaleX;
            this._flashOverlay.scale.y = this._baseScaleY;
            this._flashOverlay.opacity = 0;
            this._flashOverlay.blendMode = 1;
            this._flashOverlay.tint = this._style === 'glitch'
                ? 0xff80a0 : 0xffffff;
            this.addChild(this._flashOverlay);
        }

        this._fragmentMode = true;
        this._fragmentsCounted = true;
        _activeFragmentCount += this._fragments.length;
        if (_activeFragmentCount > _peakFragmentCount) {
            _peakFragmentCount = _activeFragmentCount;
        }
        _lastFragmentStats = {
            style: this._style,
            boss: this._isBoss,
            count: this._fragments.length,
            count2x2: count2,
            count4x4: count4,
            countOther: countOther,
            cap: cap,
            frameW: info.frameW,
            frameH: info.frameH,
            renderer: useBatch ? 'SpriteBatch' : 'container'
        };
        battlerSprite.visible = false;
        battlerSprite.opacity = 0;
        if (battlerSprite.setBlendColor) {
            battlerSprite.setBlendColor([0, 0, 0, 0]);
        }
        DC.state.clearDesaturation(battlerSprite);
        return true;
    };

    Sprite_DeathEffect.prototype._buildParticles = function(battlerSprite) {
        var count = SHATTER_COUNT;
        if (this._isBoss) count = Math.min(140, Math.round(count * 1.6));
        var samples = sampleSpritePixels(battlerSprite, count, this._random);
        var shapes = ['diamond', 'triangle', 'square'];

        for (var i = 0; i < count; i++) {
            var sample = samples[i % samples.length];
            var size;
            if (this._style === 'glitch') size = 2 + (i % 2);
            else if (this._style === 'vaporize' || this._style === 'dissolve') size = 1.5 + (i % 3) * 0.7;
            else size = 2 + (i % 4) * 0.8;
            if (this._isBoss) size *= 1.25;

            var spr = new Sprite(getShardBitmap(shapes[i % 3], size, sample.color));
            spr.anchor.x = 0.5;
            spr.anchor.y = 0.5;

            // Spawn at the sampled body position (anchor is feet-center).
            var startX = this._originX + (sample.u - 0.5) * this._dispW;
            var startY = this._originY - (1 - sample.v) * this._dispH;

            var dx = startX - this._centerX;
            var dy = startY - this._centerY;
            var dist = Math.max(1, Math.sqrt(dx * dx + dy * dy));
            var nx = dx / dist;
            var ny = dy / dist;

            var vx = 0, vy = 0, grav = 0, drag = 0.985;
            var spin = (this._random() - 0.5) * 0.3;
            var bounce = 0;

            if (this._style === 'shatter') {
                var spd = SHATTER_SPEED * (0.45 + this._random() * 0.9);
                vx = nx * spd + (this._random() - 0.5) * 0.9;
                vy = ny * spd - 1.2 - this._random() * 1.2;
                grav = SHATTER_GRAVITY * 0.8;
                drag = 0.978;
                bounce = 0.38;
                spin = (this._random() - 0.5) * 0.45;
            } else if (this._style === 'implode') {
                var angle = (i / count) * Math.PI * 2 + (this._random() - 0.5) * 0.35;
                var radius = Math.max(this._dispW, this._dispH) * (0.45 + this._random() * 0.3);
                startX = this._centerX + Math.cos(angle) * radius;
                startY = this._centerY + Math.sin(angle) * radius;
                grav = 0;
                drag = 0.96;
                spin = (this._random() - 0.5) * 0.6;
            } else if (this._style === 'vaporize') {
                vx = (this._random() - 0.5) * 0.65;
                vy = -(0.6 + this._random() * 1.2);
                grav = -0.015;
                drag = 0.985;
                spin = (this._random() - 0.5) * 0.12;
            } else if (this._style === 'dissolve') {
                vx = (this._random() - 0.5) * 0.5;
                vy = -(0.25 + this._random() * 0.7);
                grav = -0.008;
                drag = 0.98;
                spin = (this._random() - 0.5) * 0.1;
            } else if (this._style === 'sink') {
                vx = (this._random() - 0.5) * 0.35;
                vy = 0.25 + this._random() * 0.5;
                grav = 0.02;
                drag = 0.98;
                bounce = 0.2;
            } else if (this._style === 'glitch') {
                vx = (this._random() - 0.5) * (SHATTER_SPEED * 1.3);
                vy = (this._random() - 0.5) * 0.9;
                grav = 0;
                drag = 0.92;
                spin = (this._random() - 0.5) * 0.8;
            } else { // flash
                vx = nx * 0.7;
                vy = ny * 0.7 - 0.35;
                grav = 0.03;
                drag = 0.96;
            }

            spr.x = Math.round(startX);
            spr.y = Math.round(startY);
            spr.opacity = 0;
            this.addChild(spr);

            this._motes.push({
                sprite: spr,
                x: startX,
                y: startY,
                vx: vx,
                vy: vy,
                grav: grav,
                drag: drag,
                spin: spin,
                bounce: bounce,
                phase: this._random() * Math.PI * 2,
                delay: this._anticipation +
                    Math.floor((i / count) * (this._duration * 0.30))
            });
        }
    };

    Sprite_DeathEffect.prototype.update = function() {
        Sprite.prototype.update.call(this);
        if (this._done) return;

        this._frame++;
        if (!this._sePlayed && this._frame >= this._anticipation) {
            this._sePlayed = true;
            var se = STYLE_SE[this._style];
            if (se && typeof AudioManager !== 'undefined') {
                AudioManager.playSe({
                    name: se.name,
                    volume: this._isBoss ? Math.min(100, se.volume + 20) : se.volume,
                    pitch: this._isBoss ? Math.max(50, se.pitch - 15) : se.pitch,
                    pan: 0
                });
            }
        }

        if (this._isEnemy && !this._soulsStarted &&
            this._frame >= SOUL_START_FRAME) {
            this._soulsStarted = true;
            if (window.ParticlePresets && window.ParticlePresets.spawn) {
                this._soulTag = 'soul_departure:death:' +
                    (++_soulTagCounter);
                var soulHandle = window.ParticlePresets.spawn('soul_departure',
                    this._centerX, this._centerY, {
                        space: 'screen',
                        tag: this._soulTag,
                        count: this._isBoss ? 41 : 22,
                        scale: this._isBoss ? BOSS_DEATH_SCALE : 1,
                        boss: this._isBoss,
                        battler: this._targetSprite &&
                            this._targetSprite._battler
                    });
                if (soulHandle) {
                    this._totalDuration = Math.max(
                        this._duration,
                        this._frame + soulDepartureFrames()
                    );
                }
                registerDeathParticleTag(this._soulTag);
                var deathBattler = this._targetSprite &&
                    this._targetSprite._battler;
                if (!/\$nodeathresidue\b/i.test(
                        getBattlerNote(deathBattler))) {
                    this._residueTag = 'death_residue:death:' +
                        _soulTagCounter;
                    var rb = this._bodyBounds;
                    var residueHandle = window.ParticlePresets.spawn('death_residue',
                        rb ? this._bodyCenterX : this._originX,
                        this._floorY - 4, {
                            space:'screen', tag:this._residueTag,
                            delay:Math.max(90,
                                soulDepartureFrames() - 75),
                            scale:(rb ? rb.contentScale : 1) *
                                (this._isBoss ? 1.45 : 1),
                            bodyWidth:rb ? rb.width *
                                (this._isBoss ? 1.2 : 1) : 72,
                            bodyHeight:rb ? rb.height : 96,
                            audio:false
                        });
                    if (residueHandle) {
                        registerDeathParticleTag(this._residueTag);
                    }
                }
            }
            var scene = (typeof SceneManager !== 'undefined') ?
                SceneManager._scene : null;
            if (scene && scene._maybeStartVictoryPresentation) {
                scene._maybeStartVictoryPresentation();
            }
        }

        var t = Math.min(1, this._frame / this._duration);
        var sp = this._targetSprite;
        if (this._fragmentMode || this._fragmentVisualDone) {
            if (sp) {
                sp.visible = false;
                sp.opacity = 0;
            }
            if (!this._fragmentVisualDone) {
                this._updateFragments();
                if (this._frame >= this._duration) {
                    // Fragments/overlay are fully faded at duration;
                    // release them to the pools instead of integrating
                    // invisible fragments through the soul tail.
                    this._fragmentVisualDone = true;
                    this._releaseFragments();
                }
            }
        } else if (this._isEnemy && this._frame > this._duration) {
            // Fallback shard path: same tail rule. Hide once, then
            // skip battler-motion/mote integration while soul plays.
            if (!this._visualDone) {
                this._visualDone = true;
                if (sp) {
                    sp.visible = false;
                    sp.opacity = 0;
                }
                for (var mi = 0; mi < this._motes.length; mi++) {
                    this._motes[mi].sprite.opacity = 0;
                    this._motes[mi].sprite.visible = false;
                }
            }
        } else {
            if (sp) this._applyBattlerMotion(sp, t);
            this._updateMotes();
        }
        if (!this._ringDone) this._updateRing();

        if (this._frame >= this._totalDuration) {
            this._finish();
        }
    };

    Sprite_DeathEffect.prototype._finish = function() {
        this._done = true;
        this.dispose();
        var sp = this._targetSprite;
        if (sp) {
            sp.opacity = 0;
            sp.visible = false;
            if (sp.setBlendColor) sp.setBlendColor([0, 0, 0, 0]);
            DC.state.clearDesaturation(sp);
        }
        this.visible = false;
        if (this.parent) this.parent.removeChild(this);
    };

    Sprite_DeathEffect.prototype._updateFragments = function() {
        var antT = stageT(this._frame, 0, this._anticipation);
        var anticipationFlash = Math.sin(antT * Math.PI);
        var st = stageT(this._frame, this._anticipation,
            Math.max(1, this._duration - this._anticipation));
        var overlay = this._flashOverlay;
        if (overlay) {
            if (antT < 1) {
                overlay.x = this._originX;
                overlay.y = this._originY;
                overlay.scale.x = this._baseScaleX *
                    (1 + anticipationFlash * 0.04);
                overlay.scale.y = this._baseScaleY *
                    (1 - anticipationFlash * 0.05);
                overlay.opacity = Math.round(
                    115 * anticipationFlash);
            } else if (this._style === 'flash') {
                var overlayPulse = Math.sin(st * Math.PI * 5) *
                    (1 - st);
                overlay.x = this._originX -
                    Math.sin(st * Math.PI) * 6;
                overlay.y = this._originY;
                overlay.scale.x = this._baseScaleX *
                    (1 + overlayPulse * 0.05);
                overlay.scale.y = this._baseScaleY *
                    (1 - overlayPulse * 0.04);
                overlay.opacity = Math.max(0, Math.round(
                    150 * (1 - st) *
                    (0.55 + 0.45 * Math.sin(st * Math.PI * 5))));
            } else if (this._style === 'glitch') {
                var glitchBurst = Math.pow(1 - st, 1.4);
                overlay.x = this._originX +
                    Math.sin(this._frame * 2.3) * 7 * glitchBurst;
                overlay.y = this._originY +
                    Math.cos(this._frame * 1.7) * 2.5 * glitchBurst;
                overlay.scale.x = this._baseScaleX *
                    (1 + Math.sin(st * 28) * 0.05 * glitchBurst);
                overlay.scale.y = this._baseScaleY *
                    (1 - Math.cos(st * 22) * 0.04 * glitchBurst);
                overlay.opacity = Math.round(82 * glitchBurst);
            } else {
                overlay.x = this._originX;
                overlay.y = this._originY;
                overlay.scale.x = this._baseScaleX;
                overlay.scale.y = this._baseScaleY;
                overlay.opacity = Math.max(0, Math.round(
                    92 * (1 - stageT(this._frame,
                        this._anticipation, 8))));
            }
        }

        for (var i = 0; i < this._fragments.length; i++) {
            var m = this._fragments[i];
            if (m.done) continue;
            var sprite = m.sprite;
            var renderX = m.x;
            var renderY = m.y;
            var scaleFactor = 1;
            var scaleYFactor = 1;
            var alpha = 1;

            if (antT < 1) {
                renderX = this._originX +
                    (m.homeX - this._originX) *
                    (1 + anticipationFlash * 0.04);
                renderY = this._originY +
                    (m.homeY - this._originY) *
                    (1 - anticipationFlash * 0.05);
                sprite.position.x = Math.round(renderX);
                sprite.position.y = Math.round(renderY);
                sprite.scale.x = this._baseScaleX *
                    (1 + anticipationFlash * 0.04);
                sprite.scale.y = this._baseScaleY *
                    (1 - anticipationFlash * 0.05);
                sprite.rotation = 0;
                sprite.alpha = 1;
                continue;
            }

            if (this._frame < m.delay) {
                renderX = m.homeX;
                renderY = m.homeY;
                if (this._style === 'implode') {
                    var expand = 1 + st * 0.07;
                    renderX = this._bodyCenterX +
                        (m.homeX - this._bodyCenterX) * expand;
                    renderY = this._bodyCenterY +
                        (m.homeY - this._bodyCenterY) * expand;
                } else if (this._style === 'sink') {
                    renderX += Math.sin(st * Math.PI * 2.5 +
                        m.phase) * 1.5 * m.v;
                    renderY += st * 5 * m.v;
                } else if (this._style === 'glitch') {
                    renderX += ((m.band % 2) ? 1 : -1) *
                        Math.sin(this._frame * 1.9 + m.band * 1.7) *
                        3.5 * (1 - st);
                    alpha = 0.72 + 0.28 *
                        Math.sin(this._frame * 1.7 + m.phase);
                } else if (this._style === 'flash') {
                    var prePulse = Math.sin(st * Math.PI * 5) *
                        (1 - st);
                    var pulseExpand = 1 + prePulse * 0.035;
                    renderX = this._bodyCenterX +
                        (m.homeX - this._bodyCenterX) * pulseExpand;
                    renderY = this._bodyCenterY +
                        (m.homeY - this._bodyCenterY) * pulseExpand;
                    scaleFactor = 1 + prePulse * 0.10;
                } else if (this._style === 'vaporize') {
                    renderY -= st * 4;
                } else if (this._style === 'dissolve') {
                    renderX += Math.sin(st * Math.PI * 6 +
                        m.phase) * 1.1 * (1 - st);
                    renderY -= st * 2;
                }
                sprite.position.x = Math.round(renderX);
                sprite.position.y = Math.round(renderY);
                sprite.scale.x = this._baseScaleX * scaleFactor;
                sprite.scale.y = this._baseScaleY * scaleFactor;
                sprite.rotation = 0;
                sprite.alpha = Math.max(0, Math.min(1, alpha));
                continue;
            }

            var activeLen = Math.max(1, this._duration - m.delay);
            var localT = Math.min(1,
                (this._frame - m.delay) / activeLen);
            var offsetX = 0;
            var offsetY = 0;

            if (this._style === 'implode') {
                var pullK = 0.045 + Ease.inCubic(localT) * 0.22;
                var tangent = (1 - localT) * 1.35 *
                    (this._isBoss ? BOSS_DEATH_SCALE : 1);
                m.x += (this._bodyCenterX - m.x) * pullK +
                    (-m.ny) * tangent * m.swirlDir;
                m.y += (this._bodyCenterY - m.y) * pullK +
                    m.nx * tangent * m.swirlDir;
                scaleFactor = Math.max(0.04,
                    1 - Ease.inCubic(localT) * 0.90);
            } else {
                if (!m.settled) {
                    m.vy += m.grav;
                    m.vx *= m.drag;
                    m.vy *= m.drag;
                    m.x += m.vx;
                    m.y += m.vy;
                    if (m.bounce > 0 && m.y > m.floorY &&
                            m.vy > 0) {
                        m.y = m.floorY;
                        m.vy = -m.vy * m.bounce;
                        m.vx *= 0.72;
                        m.spin *= 0.5;
                        if (Math.abs(m.vy) < 0.35) {
                            m.vy = 0;
                            m.settled = true;
                        }
                    }
                } else {
                    m.vx *= 0.82;
                    m.x += m.vx;
                }
                if (this._style === 'vaporize' ||
                        this._style === 'dissolve') {
                    offsetX = Math.cos(
                        this._frame * 0.14 + m.phase) * 0.55;
                } else if (this._style === 'glitch') {
                    offsetX = ((m.band % 2) ? 1 : -1) *
                        Math.sin(this._frame * 2.1 +
                            m.band * 1.7 + m.phase) *
                        5.5 * Math.pow(1 - localT, 1.4);
                    offsetY = Math.cos(this._frame * 1.6 +
                        m.phase) * 1.8 * (1 - localT);
                }
                if (this._style === 'vaporize') {
                    scaleFactor = 1 + localT * 0.12;
                } else if (this._style === 'dissolve') {
                    scaleFactor = 1 - localT * 0.28;
                } else if (this._style === 'shatter') {
                    scaleFactor = 1 - localT * 0.16;
                } else if (this._style === 'flash') {
                    scaleFactor = 1 + Math.sin(
                        localT * Math.PI * 5) * 0.16 *
                        (1 - localT);
                } else if (this._style === 'sink') {
                    scaleYFactor = m.settled ? 0.82
                        : 1 - localT * 0.12;
                }
            }

            var fadeT = stageT(localT, this._fragmentFadeStart,
                Math.max(0.01, this._fragmentFadeEnd -
                    this._fragmentFadeStart));
            alpha = 1 - Ease.inQuad(fadeT);
            if (this._style === 'glitch') {
                alpha *= 0.68 + 0.32 *
                    Math.sin(this._frame * 1.7 + m.phase);
            } else if (this._style === 'flash') {
                alpha *= 0.78 + 0.22 *
                    Math.sin(localT * Math.PI * 5);
            }
            m.rotation += m.spin * (1 - localT * 0.6);
            sprite.position.x = Math.round(m.x + offsetX);
            sprite.position.y = Math.round(m.y + offsetY);
            sprite.scale.x = this._baseScaleX * scaleFactor;
            sprite.scale.y = this._baseScaleY * scaleFactor *
                scaleYFactor;
            sprite.rotation = m.rotation;
            sprite.alpha = Math.max(0, Math.min(1, alpha));
            sprite.visible = sprite.alpha > 0.003;
            if (!sprite.visible && fadeT >= 1) {
                // Permanently faded: skip all later integration and
                // transform writes for this fragment.
                m.done = true;
            }
        }
    };

    // Ally anticipation: white flash, desaturation and a squash
    // before the legacy style motion takes over (S3).
    Sprite_DeathEffect.prototype._applyBattlerMotion = function(sp, t) {
        var baseX = sp._targetX != null ? sp._targetX : this._originX;
        var baseY = sp._targetY != null ? sp._targetY : this._originY;
        var baseSx = sp._baseScaleX != null ? sp._baseScaleX : (sp.scale.x || 1);
        var baseSy = sp._baseScaleY != null ? sp._baseScaleY : (sp.scale.y || 1);

        sp.visible = true;

        var antT = stageT(this._frame, 0, this._anticipation);
        if (antT < 1) {
            var flash = Math.sin(antT * Math.PI);
            sp.x = baseX;
            sp.y = baseY;
            sp.scale.x = baseSx * (1 + flash * 0.04);
            sp.scale.y = baseSy * (1 - flash * 0.05);
            sp.opacity = 255;
            if (sp.setBlendColor) {
                var w = Math.round(200 * flash);
                sp.setBlendColor([w, w, w, w]);
            }
            // BattleSprite's dead row already froze at gray=160.
            // Maintain that exact desaturation through anticipation
            // and style motion; do not ramp back toward color.
            DC.state.setDesaturation(sp, 160 / 255);
            return;
        }
        if (sp.setBlendColor && this._style !== 'flash' && this._style !== 'glitch') {
            sp.setBlendColor([0, 0, 0, 0]);
        }

        // Style progress excludes the anticipation window.
        var st = stageT(this._frame, this._anticipation,
            Math.max(1, this._duration - this._anticipation));

        if (this._style === 'flash') {
            var pulse = Math.sin(st * Math.PI * 5) * (1 - st);
            sp.x = baseX - Math.sin(st * Math.PI) * 6;
            sp.y = baseY;
            sp.scale.x = baseSx * (1 + pulse * 0.05);
            sp.scale.y = baseSy * (1 - pulse * 0.04);
            sp.opacity = Math.max(0, Math.round(255 * (1 - Ease.inCubic(st))));
            if (sp.setBlendColor) {
                var fw = Math.max(0, Math.min(255, Math.round(220 * (1 - st * 0.8))));
                sp.setBlendColor([fw, fw, fw, fw]);
            }
        } else if (this._style === 'sink') {
            var drop = Ease.inOutCubic(st) * (this._dispH * 0.72);
            var sway = Math.sin(st * Math.PI * 2.5) * 3.0 * (1 - st * 0.6);
            sp.x = baseX + sway;
            sp.y = baseY + drop;
            sp.scale.x = baseSx;
            sp.scale.y = baseSy * (1 - Ease.inQuad(st) * 0.25);
            sp.opacity = Math.max(0, Math.round(255 * (1 - Ease.inQuad(stageT(this._frame, this._duration * 0.25, this._duration * 0.75)))));
        } else if (this._style === 'dissolve') {
            sp.x = baseX + Math.sin(st * Math.PI * 6) * 1.2 * (1 - st);
            sp.y = baseY - st * 5;
            sp.scale.x = baseSx;
            sp.scale.y = baseSy;
            sp.opacity = Math.max(0, Math.round(255 * (1 - Ease.inOutQuad(st))));
        } else if (this._style === 'glitch') {
            var burst = Math.pow(1 - st, 1.4);
            sp.x = baseX + (this._random() - 0.5) * 14 * burst;
            sp.y = baseY + (this._random() - 0.5) * 4 * burst;
            sp.scale.x = baseSx * (1 + Math.sin(st * 28) * 0.08 * burst);
            sp.scale.y = baseSy * (1 - Math.cos(st * 22) * 0.06 * burst);
            sp.opacity = Math.max(0, Math.round(255 * (1 - Ease.inCubic(stageT(this._frame, this._duration * 0.3, this._duration * 0.7)))));
            if (sp.setBlendColor) {
                sp.setBlendColor([255, 80, 120, Math.round(140 * burst)]);
            }
        } else if (this._style === 'shatter') {
            var snap = Ease.outCubic(Math.min(1, st * 2.2));
            sp.x = baseX + (this._random() - 0.5) * 2.5 * (1 - st);
            sp.y = baseY;
            sp.scale.x = baseSx * (1 - snap * 0.25);
            sp.scale.y = baseSy * (1 - snap * 0.25);
            sp.opacity = Math.max(0, Math.round(255 * Math.pow(1 - Math.min(1, st * 1.5), 1.6)));
        } else if (this._style === 'implode') {
            var pull = Ease.inCubic(st);
            sp.x = baseX;
            sp.y = baseY - this._dispH * 0.45 * pull;
            var shrink = Math.max(0.02, 1 - pull * 0.92);
            sp.scale.x = baseSx * shrink;
            sp.scale.y = baseSy * shrink;
            sp.opacity = Math.max(0, Math.round(255 * (1 - Ease.inQuad(st))));
        } else if (this._style === 'vaporize') {
            var rise = Ease.outQuad(st) * 28;
            sp.x = baseX + Math.sin(st * Math.PI * 3) * 3.5 * st;
            sp.y = baseY - rise;
            sp.scale.x = baseSx * (1 + st * 0.12);
            sp.scale.y = baseSy * (1 + st * 0.12);
            sp.opacity = Math.max(0, Math.round(255 * (1 - Ease.inOutQuad(st))));
        }
    };

    Sprite_DeathEffect.prototype._updateMotes = function() {
        for (var i = 0; i < this._motes.length; i++) {
            var m = this._motes[i];
            if (this._frame < m.delay) {
                m.sprite.opacity = 0;
                continue;
            }
            var activeLen = Math.max(1, this._duration - m.delay);
            var localT = Math.min(1, (this._frame - m.delay) / activeLen);

            if (this._style === 'implode') {
                var pullK = 0.08 + Ease.inCubic(localT) * 0.25;
                m.x += (this._centerX - m.x) * pullK;
                m.y += (this._centerY - m.y) * pullK;
            } else {
                m.vy += m.grav;
                m.vx *= m.drag;
                m.vy *= m.drag;
                m.x += m.vx;
                m.y += m.vy;
                if (this._style === 'vaporize' || this._style === 'dissolve') {
                    m.x += Math.cos(this._frame * 0.14 + m.phase) * 0.45;
                }
                // Ground bounce: shards land, hop once or twice, settle.
                if (m.bounce > 0 && m.y > this._floorY && m.vy > 0) {
                    m.y = this._floorY;
                    m.vy = -m.vy * m.bounce;
                    m.vx *= 0.7;
                    m.spin *= 0.5;
                    if (Math.abs(m.vy) < 0.4) m.vy = 0;
                }
            }

            m.sprite.x = Math.round(m.x);
            m.sprite.y = Math.round(m.y);
            m.sprite.rotation += m.spin * (1 - localT * 0.6);

            var fadeOut = localT < 0.15
                ? Ease.outQuad(localT / 0.15)
                : Math.max(0, 1 - Ease.inQuad((localT - 0.15) / 0.85));
            m.sprite.opacity = Math.max(0, Math.min(255, Math.round(240 * fadeOut)));
        }
    };

    Sprite_DeathEffect.prototype._updateRing = function() {
        var ringT = stageT(this._frame, this._anticipation, Math.round(this._duration * 0.45));
        if (ringT <= 0 || ringT >= 1) {
            this._ringSprite.opacity = 0;
            if (ringT >= 1) this._ringDone = true;
            return;
        }
        var ease = Ease.outCubic(ringT);
        var finalRx = this._isBoss ? 84 : 66;
        var rx = 12 + ease * (finalRx - 12);
        var scale = rx / finalRx;
        this._ringSprite.scale.x = scale;
        this._ringSprite.scale.y = scale;
        this._ringSprite.opacity = Math.round(255 * (1 - ringT));
    };


    // ================================================================
    // Battler death trigger & state tracking
    // (contract preserved: _deathStarted/_deathFinished/_deathEffect,
    // startCustomDeathAnim() -> bool, isDeathAnimPlaying() -> bool)
    // ================================================================
    var BattlerSV = window.Sprite_BattlerSV;
    if (BattlerSV && BattlerSV.prototype) {
        var _BDA_Sprite_BattlerSV_init = BattlerSV.prototype.initialize;
        BattlerSV.prototype.initialize = function(battler, isEnemy) {
            _BDA_Sprite_BattlerSV_init.call(this, battler, isEnemy);
            this._deathStarted = false;
            this._deathFinished = false;
            this._deathEffect = null;
        };

        BattlerSV.prototype.startCustomDeathAnim = function() {
            if (this._deathStarted || this._deathFinished) return false;
            var style = getBattlerDeathStyle(this._battler);
            if (style === 'none') {
                this._deathStarted = true;
                this._deathFinished = true;
                this.opacity = 0;
                this.visible = false;
                return false;
            }

            this._deathStarted = true;
            this._deathFinished = false;
            if (this.cancelBasicAttackAnim) {
                this.cancelBasicAttackAnim();
            }
            this.visible = true;
            this.opacity = 255;

            var dur = getBattlerDeathDuration(this._battler);
            var fx = new Sprite_DeathEffect(this, style, dur);
            this._deathEffect = fx;
            if (!this.parent) {
                console.warn(
                    '[BattleDeathAnim] Cannot attach death effect: ' +
                    'battler sprite has no parent.'
                );
                this._deathFinished = true;
                this.opacity = 0;
                this.visible = false;
                this._deathEffect = null;
                return false;
            }
            var idx = this.parent.children.indexOf(this);
            if (idx >= 0) {
                this.parent.addChildAt(fx, idx + 1);
            } else {
                this.parent.addChild(fx);
            }
            return true;
        };

        BattlerSV.prototype.isDeathAnimPlaying = function() {
            if (this._pendingShatter) return true;
            if (!this._deathStarted || this._deathFinished) return false;
            if (this._deathEffect && !this._deathEffect._done) return true;
            this._deathFinished = true;
            return false;
        };

        var _BDA_Sprite_BattlerSV_update = BattlerSV.prototype.update;
        BattlerSV.prototype.update = function() {
            if (this._deathStarted && !this._pendingShatter &&
                (!this._deathEffect || this._deathEffect._done)) {
                this._deathFinished = true;
                this.opacity = 0;
                this.visible = false;
                return;
            }

            _BDA_Sprite_BattlerSV_update.call(this);

            if (this._battler && this._battler.isDead() && !this._deathStarted) {
                this.startCustomDeathAnim();
            }

            // Enemy dead row playing, shatter pending: the actual sprite
            // stays fully visible at its exact home position (base update
            // dims dead battlers to opacity 100 and applies shake/dash
            // offsets). The death effect then replaces it in place with
            // no vanish gap and no position movement.
            if (this._pendingShatter) {
                this.visible = true;
                this.opacity = 255;
                if (this._targetX != null) this.x = this._targetX;
                if (this._targetY != null) this.y = this._targetY;
            }
        };

        var _BDA_Sprite_BattlerSV_revive =
            BattlerSV.prototype.reviveFromDeath;
        BattlerSV.prototype.reviveFromDeath = function() {
            if (this._deathEffect) {
                if (this._deathEffect.dispose) {
                    this._deathEffect.dispose();
                }
                if (this._deathEffect.parent) {
                    this._deathEffect.parent.removeChild(
                        this._deathEffect);
                }
                this._deathEffect._done = true;
                this._deathEffect = null;
            }
            this._deathStarted = false;
            this._deathFinished = false;
            this._pendingShatter = false;
            if (typeof _BDA_Sprite_BattlerSV_revive === 'function') {
                _BDA_Sprite_BattlerSV_revive.call(this);
            }
            this.visible = true;
            this.opacity = 255;
            if (this._targetX != null) this.x = this._targetX;
            if (this._targetY != null) this.y = this._targetY;
            if (this._baseScaleX != null) {
                this.scale.x = this._baseScaleX;
                this.scale.y = this._baseScaleY;
            }
            if (this.setBlendColor) {
                this.setBlendColor([0, 0, 0, 0]);
            }
            DC.state.clearDesaturation(this);
        };
    }

    // ================================================================
    // Enemy action gauge fade on death: slides, shrinks and sheds a
    // few diamond shards over Gauge Shatter Duration. Restores fully
    // if the battler returns (revive path semantics unchanged).
    // ================================================================
    if (typeof Sprite_ChargeGauge === 'function') {
        var _BDA_Gauge_update = Sprite_ChargeGauge.prototype.update;
        Sprite_ChargeGauge.prototype.update = function() {
            if (this._battler && this._battler.isDead()) {
                if (this._gaugeBaseY == null) this._gaugeBaseY = this.y;
                if (this._gaugeBaseX == null) this._gaugeBaseX = this.x;
                this._deathFadeTimer = (this._deathFadeTimer || 0) + 1;
                var p = Math.min(1, this._deathFadeTimer / GAUGE_SHATTER_DUR);
                var ease = Ease.outCubic(p);
                this.opacity = Math.max(0, Math.round(255 * (1 - Ease.outQuad(p))));
                this.y = this._gaugeBaseY + ease * 9;
                this.x = this._gaugeBaseX + ease * 6;
                this.scale.x = 1 - ease * 0.12;
                if (this.opacity <= 0) {
                    this.visible = false;
                }
                if (this._updateParticles) {
                    this._updateParticles();
                }
                return;
            }
            this._deathFadeTimer = 0;
            // Opacity owned by base update (full authored opacity;
            // participant dimming never applies to the gauge). The
            // death fade above is the only gauge fade.
            this.visible = true;
            this.scale.x = 1;
            if (this._gaugeBaseY != null) this.y = this._gaugeBaseY;
            if (this._gaugeBaseX != null) this.x = this._gaugeBaseX;
            _BDA_Gauge_update.call(this);
        };
    }

    // ================================================================
    // Scene_Battle intro slide & death-anim outro coordination
    // (contract preserved: _startAnimFrame, _deathOutroTimer,
    // _pendingDeathResult, _deathOutroDone, phase 'death_anim',
    // endBattle deferral until death animations complete)
    // ================================================================
    var _BDA_Scene_Battle_create = Scene_Battle.prototype.create;
    Scene_Battle.prototype.create = function() {
        validateParticleDependencies();
        if (typeof _BDA_Scene_Battle_create === 'function') {
            _BDA_Scene_Battle_create.call(this);
        }
        this._deathParticleTags = [];
        this._victoryPresentationStarted = false;
    };

    var _BDA_Scene_Battle_start = Scene_Battle.prototype.start;
    Scene_Battle.prototype.start = function() {
        _BDA_Scene_Battle_start.call(this);
        this._startAnimFrame = 0;
        this._deathOutroTimer = 0;
        this._pendingDeathResult = null;
        this._deathOutroDone = false;
        this._victoryPresentationStarted = false;
        if (this._battlerSprites) {
            this._battlerSprites.forEach(function(sprite) {
                if (!sprite) return;
                if (sprite._deathEffect) {
                    if (sprite._deathEffect.dispose) {
                        sprite._deathEffect.dispose();
                    }
                    if (sprite._deathEffect.parent) {
                        sprite._deathEffect.parent.removeChild(
                            sprite._deathEffect);
                    }
                }
                sprite._deathStarted = false;
                sprite._deathFinished = false;
                sprite._deathEffect = null;
                sprite._pendingShatter = false;
                sprite._deathFragmentsPrewarmed = false;
                prewarmDeathFragments(sprite);
                var startX = sprite._targetX + (sprite._isEnemy ? START_ANIM_OFFSET : -START_ANIM_OFFSET);
                sprite.x = startX;
                sprite.opacity = 0;
            });
        }
    };

    var _BDA_Scene_Battle_updateStartPhase = Scene_Battle.prototype.updateStartPhase;
    Scene_Battle.prototype.updateStartPhase = function() {
        if (this._crtTransition && this._crtTransition.isBusy()) {
            return;
        }
        this._startAnimFrame = (this._startAnimFrame || 0) + 1;
        var t = Math.min(1, this._startAnimFrame / START_ANIM_FRAMES);
        var ease = Ease.outCubic(t);
        var op = Math.round(255 * Math.min(1, t * 1.4));

        if (this._battlerSprites) {
            var frame = this._startAnimFrame;
            this._battlerSprites.forEach(function(sprite, index) {
                if (!sprite || sprite._deathStarted) return;
                // Bitmap may finish loading during intro; retry the
                // bounded troop prewarm until it lands, still before
                // battle input opens.
                prewarmDeathFragments(sprite);
                // Small per-sprite stagger compressed inside the same
                // total window: every battler lands by the final frame.
                var delay = Math.min(index * 2, Math.floor(START_ANIM_FRAMES * 0.25));
                var localT = stageT(frame, delay, Math.max(1, START_ANIM_FRAMES - delay));
                var localEase = Ease.outCubic(localT);
                var startX = sprite._targetX + (sprite._isEnemy ? START_ANIM_OFFSET : -START_ANIM_OFFSET);
                sprite.x = Math.round(startX + (sprite._targetX - startX) * localEase);
                // Slight settle arc, zero at both ends.
                sprite.y = Math.round(sprite._targetY - Math.sin(localT * Math.PI) * 4);
                sprite.opacity = Math.round(255 * Math.min(1, localT * 1.4));
            });
        }

        if (t >= 1) {
            _BDA_Scene_Battle_updateStartPhase.call(this);
        }
    };

    Scene_Battle.prototype.isDeathAnimPlaying = function() {
        if (!this._battlerSprites) return false;
        for (var i = 0; i < this._battlerSprites.length; i++) {
            var sp = this._battlerSprites[i];
            if (sp && sp.isDeathAnimPlaying && sp.isDeathAnimPlaying()) {
                return true;
            }
        }
        return false;
    };

    Scene_Battle.prototype._maybeStartVictoryPresentation = function() {
        if (this._victoryPresentationStarted || this._phase === 'end') {
            return false;
        }
        if (typeof $gameTroop === 'undefined' || !$gameTroop ||
                !$gameTroop.members().length || !$gameTroop.isAllDead()) {
            return false;
        }
        if (typeof $gameParty !== 'undefined' && $gameParty &&
                $gameParty.isAllDead()) {
            return false;
        }
        if (!this._battlerSprites) return false;

        // Victory begins alongside the final soul_departure, not
        // after every soul has finished. Earlier enemy deaths may
        // already be complete; every remaining dead enemy must at
        // least have released its soul. $nodeathanim enemies are
        // marked finished immediately and do not block the row.
        for (var i = 0; i < this._battlerSprites.length; i++) {
            var enemySprite = this._battlerSprites[i];
            if (!enemySprite || !enemySprite._battler ||
                    !enemySprite._battler.isEnemy ||
                    !enemySprite._battler.isEnemy() ||
                    !enemySprite._battler.isDead()) {
                continue;
            }
            if (enemySprite._deathFinished) continue;
            if (!enemySprite._deathEffect ||
                    !enemySprite._deathEffect._soulsStarted) {
                return false;
            }
        }

        this._victoryPresentationStarted = true;
        for (var j = 0; j < this._battlerSprites.length; j++) {
            var sp = this._battlerSprites[j];
            if (!sp || (sp._isLegacySheet && sp._isLegacySheet())) {
                continue;
            }
            if (sp._battler && sp._battler.isActor &&
                    sp._battler.isActor() && sp._battler.isAlive() &&
                    sp.playState) {
                sp.playState('victory');
            }
        }

        // Pixie victory travel also starts with the soul so its
        // 150f sequence completes inside the 240f soul departure
        // and cannot delay BattleEndScreen after the soul ends.
        if (!this._pixieEndStarted && window.PixieCore &&
                PixieCore.isUnlocked() && window.PixieBattle &&
                PixieBattle.battler && this._spriteFor) {
            var pixieSprite = this._spriteFor(PixieBattle.battler());
            if (pixieSprite && pixieSprite.startEndSequence) {
                this._pixieEndStarted = true;
                this._pixieEndHold = true;
                pixieSprite.startEndSequence('victory');
                var gauge = this._gaugeFor ?
                    this._gaugeFor(PixieBattle.battler()) : null;
                if (gauge) gauge.visible = false;
            }
        }
        return true;
    };

    Scene_Battle.prototype._checkDeathOutroCondition = function() {
        if (this._phase === 'death_anim' || this._phase === 'end') return false;
        var hasEnemies = typeof $gameTroop !== 'undefined' && $gameTroop && $gameTroop.members().length > 0;
        var hasAllies = typeof $gameParty !== 'undefined' && $gameParty && $gameParty.battleMembers().length > 0;

        if (hasEnemies && $gameTroop.isAllDead()) {
            this._triggerDeathOutro('victory');
            return true;
        }
        if (hasAllies && $gameParty.isAllDead()) {
            this._triggerDeathOutro('defeat');
            return true;
        }
        return false;
    };

    var _BDA_Scene_Battle_finishTurn = Scene_Battle.prototype.finishTurn;
    Scene_Battle.prototype.finishTurn = function() {
        if (this._currentBattler && BattleManager.ctb && BattleManager.ctb.consume) {
            BattleManager.ctb.consume(this._currentBattler);
        }
        this._currentBattler = null;

        if (this._checkDeathOutroCondition()) {
            return;
        }

        _BDA_Scene_Battle_finishTurn.call(this);
    };

    if (typeof Scene_Battle.prototype._completeTurnQueueAction === 'function') {
        var _BDA_Scene_Battle_completeTurnQueueAction = Scene_Battle.prototype._completeTurnQueueAction;
        Scene_Battle.prototype._completeTurnQueueAction = function() {
            if (this._checkDeathOutroCondition()) {
                return;
            }
            _BDA_Scene_Battle_completeTurnQueueAction.call(this);
        };
    }

    Scene_Battle.prototype._triggerDeathOutro = function(result) {
        if (this._phase === 'death_anim' || this._phase === 'end') return;
        this._pendingDeathResult = result;
        this._deathOutroTimer = BATTLE_END_DELAY;
        this._phase = 'death_anim';

        if (this._battlerSprites) {
            this._battlerSprites.forEach(function(sp) {
                if (sp && sp._battler && sp._battler.isDead() && !sp._deathStarted) {
                    sp.startCustomDeathAnim();
                }
            });
        }
        if (result === 'victory') {
            this._maybeStartVictoryPresentation();
        }
        if (this._observeBattleState) {
            this._observeBattleState('death_outro', result);
        }
        invalidatePresentationCache();
    };

    var _BDA_Scene_Battle_update = Scene_Battle.prototype.update;
    Scene_Battle.prototype.update = function() {
        if (this._phase === 'death_anim') {
            _BDA_Scene_Battle_update.call(this);

            if (!this.isDeathAnimPlaying()) {
                if (this._deathOutroTimer > 0) {
                    this._deathOutroTimer--;
                } else {
                    var res = this._pendingDeathResult || 'victory';
                    this._pendingDeathResult = null;
                    this._deathOutroDone = true;
                    if (typeof this.endBattle === 'function') {
                        this.endBattle(res);
                    }
                    if (res === 'victory' && this._phase === 'end') {
                        // Battle End Delay is zero and the last soul
                        // has just completed. Do not add BattleEngine's
                        // generic 20f outro before BattleEndScreen.
                        // Pixie normally started with the soul and is
                        // already done; if a no-soul/short death left
                        // its sequence running, its updateEndPhase
                        // hold remains authoritative.
                        this._outroTimer = 0;
                        var pixieSprite = null;
                        if (window.PixieBattle && PixieBattle.battler &&
                                this._spriteFor) {
                            pixieSprite = this._spriteFor(
                                PixieBattle.battler());
                        }
                        var pixieDone = !this._pixieEndHold ||
                            !pixieSprite || !pixieSprite.endSequenceDone ||
                            pixieSprite.endSequenceDone();
                        if (pixieDone && this.updateEndPhase) {
                            this.updateEndPhase();
                        }
                    }
                }
            }
            return;
        }

        _BDA_Scene_Battle_update.call(this);
    };

    // N5: other finishTurn wrappers (e.g. BattleEnemyAI) call endBattle
    // directly when no enemies remain, bypassing the death_anim outro and
    // cutting the death animation. Defer victory/defeat until it completes.
    var _BDA_Scene_Battle_endBattle = Scene_Battle.prototype.endBattle;
    Scene_Battle.prototype.endBattle = function(result) {
        if ((result === 'victory' || result === 'defeat') && !this._deathOutroDone &&
            this._phase !== 'end') {
            var deathPending = (this._phase === 'death_anim');
            if (!deathPending && this._battlerSprites) {
                for (var i = 0; i < this._battlerSprites.length; i++) {
                    var sp = this._battlerSprites[i];
                    if (sp && sp._battler && sp._battler.isDead() && !sp._deathFinished) {
                        deathPending = true;
                        break;
                    }
                }
            }
            if (deathPending) {
                if (this._phase !== 'death_anim') this._triggerDeathOutro(result);
                return;
            }
        }
        _BDA_Scene_Battle_endBattle.call(this, result);
    };

    // Scene teardown: drop effect references so no FX sprite or shard
    // bitmap outlives the battle scene.
    if (typeof Scene_Battle.prototype.terminate === 'function') {
        var _BDA_Scene_Battle_terminate = Scene_Battle.prototype.terminate;
        Scene_Battle.prototype.terminate = function() {
            if (this._battlerSprites) {
                this._battlerSprites.forEach(function(sp) {
                    if (sp && sp._deathEffect) {
                        if (sp._deathEffect.dispose) {
                            sp._deathEffect.dispose();
                        }
                        if (sp._deathEffect.parent) {
                            sp._deathEffect.parent.removeChild(sp._deathEffect);
                        }
                        sp._deathEffect = null;
                    }
                });
            }
            if (Array.isArray(this._deathParticleTags)) {
                for (var i = 0; i < this._deathParticleTags.length; i++) {
                    window.ParticleCore.killByTag(
                        this._deathParticleTags[i]);
                }
                this._deathParticleTags = [];
            }
            _BDA_Scene_Battle_terminate.call(this);
        };
    }

    window.BattleDeathAnim = {
        isAnimating: function() {
            var scene = SceneManager._scene;
            return !!(scene && scene.isDeathAnimPlaying && scene.isDeathAnimPlaying());
        },
        fragmentStats: fragmentStats,
        prewarm: prewarmDeathFragments
    };
})();
