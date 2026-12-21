/*:
 * @plugindesc v1.0 FramePacing: fixed-rate logic accumulator with render interpolation. Logic runs at Frame Cap (default 60Hz) on any display; rendering interpolates display-tree transforms on every display tick, removing judder on non-multiple refresh rates (75Hz, 144Hz).
 * @author Calico
 *
 * @param Frame Cap
 * @type number
 * @min 0
 * @desc Logic updates per second ceiling. 0 disables pacing entirely (stock MV behavior).
 * @default 60
 *
 * @param Interpolation
 * @type boolean
 * @on On
 * @off Off
 * @desc Render interpolated transforms on skipped display ticks. Off = plain cap (repeated frames).
 * @default true
 *
 * @help
 * MV SceneManager.update runs once per requestAnimationFrame, so
 * frame-based logic runs at display refresh (75Hz = 25% fast,
 * 120Hz = double speed). FramePacing gates logic to Frame Cap
 * steps per second with an accumulator (maximum one catch-up step
 * per tick, accumulator clamped below two steps: no spiral of
 * death after lag). Input polls every display tick; trigger state
 * captured on skipped ticks is latched into the next logic frame
 * so no press expires between logic frames.
 *
 * With Interpolation on, display-tree transforms (position, scale,
 * rotation, alpha, pivot, skew, tilemap/tiling origin) are
 * snapshotted after each logic step. Every display tick renders
 * the interpolation between the previous and current logic
 * snapshots, so motion is smooth at the display rate while logic
 * timing stays exactly as authored. Authoritative transforms are
 * restored before each logic step; logic never sees interpolated
 * values. Cost: one logic frame of visual latency.
 *
 * Bitmap content (gauges, text, snake bitmaps) still updates at
 * logic rate; only transforms interpolate. Nodes with large
 * position jumps (teleports, scene cuts) snap instead of streaking.
 * Exclude a subtree via node._noInterpolate = true or
 * FramePacing.exclude(node); FramePacing.include(node) re-enables.
 *
 * The FPS meter wraps logic steps only, so it reads the logic
 * rate (60), not the display render rate. Graphics.frameCount is
 * preserved across interpolation renders, so playtime, timers and
 * frameCount-driven animation stay at logic rate.
 *
 * Load after DoctrineCore. No other plugin may wrap
 * SceneManager.update.
 */
(function() {
    'use strict';
    var params = PluginManager.parameters('FramePacing');
    function num(name, def) {
        var v = Number(params[name]);
        return isFinite(v) ? v : def;
    }
    var CAP = Math.max(0, Math.round(num('Frame Cap', 60)));
    var INTERPOLATE = String(params['Interpolation']) !== 'false';

    var pacing = {
        cap: CAP,
        interpolation: INTERPOLATE,
        enabled: false,
        stepMs: CAP > 0 ? 1000 / CAP : 0,
        maxStepsPerTick: 1,
        ticks: 0, polls: 0, steps: 0,
        renders: 0, interpRenders: 0,
        snapshotNodes: 0, alpha: 1,
        exclude: function(node) { if (node) node._noInterpolate = true; },
        include: function(node) { if (node) node._noInterpolate = false; }
    };
    window.FramePacing = pacing;

    if (CAP <= 0) return;
    if (typeof SceneManager === 'undefined' || !SceneManager.update) return;

    var STEP = pacing.stepMs;
    var EPS = 0.01;
    var SNAP_DIST = 320;
    var acc = STEP;
    var last = null;
    var latch = { button: null, triggered: false, cancelled: false,
                  moved: false, released: false, wheelX: 0, wheelY: 0 };

    // ---- input latch (S16) ----
    function captureLatch() {
        if (typeof Input !== 'undefined' && Input._latestButton &&
                Input.isRepeated(Input._latestButton)) {
            latch.button = Input._latestButton;
        }
        if (typeof TouchInput !== 'undefined') {
            latch.triggered = latch.triggered || !!TouchInput._triggered;
            latch.cancelled = latch.cancelled || !!TouchInput._cancelled;
            latch.moved = latch.moved || !!TouchInput._moved;
            latch.released = latch.released || !!TouchInput._released;
            latch.wheelX += TouchInput._wheelX || 0;
            latch.wheelY += TouchInput._wheelY || 0;
        }
    }
    function applyLatch() {
        if (latch.button && typeof Input !== 'undefined') {
            Input._latestButton = latch.button;
            Input._pressedTime = 0;
        }
        if (typeof TouchInput !== 'undefined') {
            TouchInput._triggered = TouchInput._triggered || latch.triggered;
            TouchInput._cancelled = TouchInput._cancelled || latch.cancelled;
            TouchInput._moved = TouchInput._moved || latch.moved;
            TouchInput._released = TouchInput._released || latch.released;
            TouchInput._wheelX = (TouchInput._wheelX || 0) + latch.wheelX;
            TouchInput._wheelY = (TouchInput._wheelY || 0) + latch.wheelY;
        }
        latch.button = null;
        latch.triggered = latch.cancelled = false;
        latch.moved = latch.released = false;
        latch.wheelX = latch.wheelY = 0;
    }

    // ---- transform snapshots ----
    // Two reusable records per node (__fpPrev/__fpCurr) plus a
    // generation stamp so pooled/reused sprites never interpolate
    // from a stale previous life.
    var currList = [];
    var snapshotScene = null;
    var generation = 0;
    var snapshotsValid = false;

    function captureNode(node, list) {
        if (!node || node._noInterpolate) return;
        var rec = node.__fpCurr || (node.__fpCurr = {});
        rec.x = node.x || 0;
        rec.y = node.y || 0;
        rec.sx = node.scale ? node.scale.x : 1;
        rec.sy = node.scale ? node.scale.y : 1;
        rec.rot = node.rotation || 0;
        rec.alpha = (typeof node.alpha === 'number') ? node.alpha : 1;
        rec.px = node.pivot ? node.pivot.x : 0;
        rec.py = node.pivot ? node.pivot.y : 0;
        rec.kx = node.skew ? node.skew.x : 0;
        rec.ky = node.skew ? node.skew.y : 0;
        rec.hasOrigin = !!(node.origin &&
            typeof node.origin.x === 'number' &&
            typeof node.origin.y === 'number');
        rec.ox = rec.hasOrigin ? node.origin.x : 0;
        rec.oy = rec.hasOrigin ? node.origin.y : 0;
        list.push(node);
        var children = node.children;
        if (children) {
            for (var i = 0; i < children.length; i++) {
                captureNode(children[i], list);
            }
        }
    }

    function takeSnapshot(scene) {
        generation++;
        var sceneChanged = (scene !== snapshotScene);
        var i, node, tmp;
        for (i = 0; i < currList.length; i++) {
            node = currList[i];
            tmp = node.__fpPrev;
            node.__fpPrev = node.__fpCurr;
            node.__fpCurr = tmp;
            // Scene cut: no interpolation across scenes, even for
            // node objects reused by the new scene.
            node.__fpPrevGen = sceneChanged ? -1 : generation - 1;
        }
        currList = [];
        snapshotScene = scene;
        captureNode(scene, currList);
        pacing.snapshotNodes = currList.length;
        snapshotsValid = true;
    }

    function resetSnapshots() {
        currList = [];
        snapshotScene = null;
        snapshotsValid = false;
        pacing.snapshotNodes = 0;
    }

    function lerp(a, b, t) { return a + (b - a) * t; }

    function applyAlpha(alpha) {
        pacing.alpha = alpha;
        for (var i = 0; i < currList.length; i++) {
            var node = currList[i];
            var curr = node.__fpCurr;
            if (!curr) continue;
            var prev = (node.__fpPrevGen === generation - 1) ?
                node.__fpPrev : null;
            if (!prev || alpha >= 1) {
                node.x = curr.x; node.y = curr.y;
                if (node.scale) { node.scale.x = curr.sx; node.scale.y = curr.sy; }
                node.rotation = curr.rot;
                node.alpha = curr.alpha;
                if (node.pivot) { node.pivot.x = curr.px; node.pivot.y = curr.py; }
                if (node.skew) { node.skew.x = curr.kx; node.skew.y = curr.ky; }
                if (curr.hasOrigin && node.origin) {
                    node.origin.x = curr.ox; node.origin.y = curr.oy;
                }
                continue;
            }
            var dx = curr.x - prev.x;
            var dy = curr.y - prev.y;
            if (Math.abs(dx) > SNAP_DIST || Math.abs(dy) > SNAP_DIST) {
                node.x = curr.x; node.y = curr.y;
            } else {
                node.x = lerp(prev.x, curr.x, alpha);
                node.y = lerp(prev.y, curr.y, alpha);
            }
            if (node.scale) {
                node.scale.x = lerp(prev.sx, curr.sx, alpha);
                node.scale.y = lerp(prev.sy, curr.sy, alpha);
            }
            var dr = curr.rot - prev.rot;
            dr = dr - Math.PI * 2 * Math.round(dr / (Math.PI * 2));
            node.rotation = prev.rot + dr * alpha;
            node.alpha = lerp(prev.alpha, curr.alpha, alpha);
            if (node.pivot) {
                node.pivot.x = lerp(prev.px, curr.px, alpha);
                node.pivot.y = lerp(prev.py, curr.py, alpha);
            }
            if (node.skew) {
                node.skew.x = lerp(prev.kx, curr.kx, alpha);
                node.skew.y = lerp(prev.ky, curr.ky, alpha);
            }
            if (curr.hasOrigin && prev.hasOrigin && node.origin) {
                var dox = curr.ox - prev.ox;
                var doy = curr.oy - prev.oy;
                if (Math.abs(dox) > SNAP_DIST || Math.abs(doy) > SNAP_DIST) {
                    node.origin.x = curr.ox; node.origin.y = curr.oy;
                } else {
                    node.origin.x = lerp(prev.ox, curr.ox, alpha);
                    node.origin.y = lerp(prev.oy, curr.oy, alpha);
                }
            }
        }
    }

    function restoreAuthoritative() {
        if (snapshotsValid) applyAlpha(1);
    }

    function renderScenePreservingFrameCount(scene) {
        var saved = (typeof Graphics !== 'undefined') ?
            Graphics.frameCount : 0;
        SceneManager.renderScene();
        if (typeof Graphics !== 'undefined') {
            Graphics.frameCount = saved;
        }
        pacing.renders++;
    }

    SceneManager.update = function(timestamp) {
        try {
            var now = (typeof timestamp === 'number' && isFinite(timestamp)) ?
                timestamp : ((typeof performance !== 'undefined' &&
                    performance.now) ? performance.now() : Date.now());
            if (last === null) {
                last = now;
            } else {
                var elapsed = now - last;
                last = now;
                if (elapsed > 0) {
                    acc = Math.min(acc + elapsed, STEP * 2 - EPS);
                }
            }
            pacing.ticks++;
            this.updateInputData();
            pacing.polls++;
            if (acc >= STEP - EPS) {
                acc = Math.max(0, acc - STEP);
                applyLatch();
                // Logic must never observe interpolated transforms.
                restoreAuthoritative();
                // FPS meter wraps logic steps only: reads logic rate.
                this.tickStart();
                if (INTERPOLATE) {
                    this.changeScene();
                    this.updateScene();
                    var scene = this._scene;
                    if (scene && this.isCurrentSceneStarted()) {
                        takeSnapshot(scene);
                        var alpha = Math.max(0, Math.min(1, acc / STEP));
                        applyAlpha(alpha);
                        renderScenePreservingFrameCount(scene);
                        // Logic step renders count toward frameCount
                        // exactly once, matching stock behavior.
                        if (typeof Graphics !== 'undefined') {
                            Graphics.frameCount++;
                        }
                    } else {
                        resetSnapshots();
                        this.renderScene();
                    }
                    this.requestUpdate();
                } else {
                    this.updateMain();
                }
                this.tickEnd();
                pacing.steps++;
            } else {
                captureLatch();
                if (INTERPOLATE && snapshotsValid && this._scene &&
                        this.isCurrentSceneStarted()) {
                    var alpha2 = Math.max(0, Math.min(1, acc / STEP));
                    applyAlpha(alpha2);
                    renderScenePreservingFrameCount(this._scene);
                    pacing.interpRenders++;
                }
                this.requestUpdate();
            }
        } catch (e) {
            this.catchException(e);
        }
    };
    pacing.enabled = true;
})();
