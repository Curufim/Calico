/*:
 * @plugindesc v1.1 FramePacing: fixed-rate logic accumulator with render interpolation. Logic runs at Frame Cap (default 60Hz) on any display; rendering interpolates display-tree transforms on every display tick, removing judder on non-multiple refresh rates (75Hz, 144Hz).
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
 * steps per second with an accumulator. Displays above the cap
 * skip logic on some ticks; displays below the cap run multiple
 * logic steps per tick (maximum 4, accumulator clamped to
 * four steps: bounded catch-up, no spiral of death after lag,
 * excess lag time is dropped as brief slow motion).
 *
 * Input polls every display tick, but the pressed-time clock
 * advances only on logic steps, so key repeat (wait 24, interval
 * 6) and long-press thresholds keep their authored logic-frame
 * timing at any refresh rate. Only an initial press captured on
 * a skipped tick is latched into the next logic frame; a held
 * key never retriggers. Touch one-shot flags and wheel deltas
 * latch the same way and are consumed by the first logic step
 * of a tick only.
 *
 * With Interpolation on, display-tree transforms (position, scale,
 * rotation, alpha, pivot, skew, tilemap/tiling origin) are
 * snapshotted after each logic step. Every display tick renders
 * the interpolation between the previous and current logic
 * snapshots, so motion is smooth at the display rate while logic
 * timing stays exactly as authored. Authoritative transforms are
 * restored before each tick's logic steps; logic never sees
 * interpolated values. Cost: one logic frame of visual latency.
 *
 * Bitmap content (gauges, text, snake bitmaps) still updates at
 * logic rate; only transforms interpolate. Nodes snap instead of
 * interpolating on discontinuity: large position jumps, parent or
 * visibility change, bitmap or blend-mode change, or an alpha
 * jump over 0.5 (pooled-sprite recycle). Scale sign flips snap
 * the sign and interpolate magnitude, never squashing through
 * zero. Interpolated positions of unrotated normal-blend bitmap
 * sprites round to whole pixels (sub-pixel shimmer discipline);
 * containers and tilemap/tiling origin stay fractional so camera
 * and parallax motion stay smooth. Exclude a subtree via
 * node._noInterpolate = true or FramePacing.exclude(node);
 * FramePacing.include(node) re-enables.
 *
 * The FPS meter wraps ticks that run logic, so above the cap it
 * reads the logic rate (60); below the cap it reads the rendered
 * display rate while logic still runs at the cap. Graphics.
 * frameCount advances exactly once per logic step and never on
 * interpolation renders, so playtime, timers and frameCount-
 * driven animation stay at logic rate.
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
    // Bounded catch-up for sub-cap displays and lag spikes (N40).
    // 4 steps covers 15Hz displays and 66ms hitches at a 60 cap;
    // longer stalls drop the excess instead of spiraling (S15).
    var MAX_STEPS = 4;

    var pacing = {
        cap: CAP,
        interpolation: INTERPOLATE,
        enabled: false,
        stepMs: CAP > 0 ? 1000 / CAP : 0,
        maxStepsPerTick: MAX_STEPS,
        ticks: 0, polls: 0, steps: 0,
        renders: 0, interpRenders: 0,
        snapshotNodes: 0, alpha: 1, latchedPresses: 0,
        exclude: function(node) { if (node) node._noInterpolate = true; },
        include: function(node) { if (node) node._noInterpolate = false; }
    };
    window.FramePacing = pacing;

    if (CAP <= 0) return;
    if (typeof SceneManager === 'undefined' || !SceneManager.update) return;

    var STEP = pacing.stepMs;
    var EPS = 0.01;
    var SNAP_DIST = 320;
    var ALPHA_SNAP = 0.5;
    var MAX_LATCHED_PRESSES = 8;
    var acc = STEP;
    var last = null;
    // Initial presses captured between logic frames, oldest first.
    // Repeats are never queued: repeat state lives in the logic-rate
    // pressed-time clock itself (N36).
    var pressQueue = [];
    var latch = { triggered: false, cancelled: false,
                  moved: false, released: false, wheelX: 0, wheelY: 0 };

    // ---- input latch and logic-rate pressed-time clock (S16) ----
    function queuePress(button) {
        if (!button) return;
        pressQueue.push(button);
        while (pressQueue.length > MAX_LATCHED_PRESSES) {
            pressQueue.shift();
        }
        pacing.latchedPresses = pressQueue.length;
    }

    function captureTouchLatch() {
        if (typeof TouchInput === 'undefined') return;
        latch.triggered = latch.triggered || !!TouchInput._triggered;
        latch.cancelled = latch.cancelled || !!TouchInput._cancelled;
        latch.moved = latch.moved || !!TouchInput._moved;
        latch.released = latch.released || !!TouchInput._released;
        latch.wheelX += TouchInput._wheelX || 0;
        latch.wheelY += TouchInput._wheelY || 0;
    }

    // Poll input for this display tick. Pressed-time advances only
    // when the tick runs logic; on skipped ticks the poll's
    // increment is undone so repeat/long-press timing counts logic
    // frames at any refresh rate (N37). An initial press is the
    // only keyboard event latched, and it is detected at the poll
    // edge, never from a frozen pressedTime of 0 (N36).
    function pollInput(stepping) {
        var hasInput = (typeof Input !== 'undefined');
        var hasTouch = (typeof TouchInput !== 'undefined');
        var prevButton = hasInput ? Input._latestButton : null;
        var prevPressedTime = hasInput ? Input._pressedTime : 0;
        var prevTouchTime = hasTouch ? TouchInput._pressedTime : 0;
        SceneManager.updateInputData();
        pacing.polls++;
        var newPress = hasInput && !!Input._latestButton &&
            Input._pressedTime === 0 &&
            (Input._latestButton !== prevButton || prevPressedTime !== 0);
        if (stepping) {
            // A fresh press queues behind older latched presses so
            // each trigger lands on its own logic frame, in order.
            if (newPress && pressQueue.length > 0) {
                queuePress(Input._latestButton);
            }
        } else {
            if (hasInput && !newPress) {
                Input._pressedTime = prevPressedTime;
            }
            if (hasTouch) {
                TouchInput._pressedTime = prevTouchTime;
            }
            if (newPress) queuePress(Input._latestButton);
            captureTouchLatch();
        }
    }

    function deliverQueuedPress() {
        if (pressQueue.length === 0) return false;
        var button = pressQueue.shift();
        pacing.latchedPresses = pressQueue.length;
        if (typeof Input !== 'undefined') {
            Input._latestButton = button;
            Input._pressedTime = 0;
        }
        return true;
    }

    // Before the first logic step of a tick: merge latched touch
    // state and deliver the oldest latched initial press, if any.
    // With no queue the polled state stands untouched, preserving
    // the repeat clock of a held key.
    function applyLatch() {
        if (typeof TouchInput !== 'undefined') {
            TouchInput._triggered = TouchInput._triggered || latch.triggered;
            TouchInput._cancelled = TouchInput._cancelled || latch.cancelled;
            TouchInput._moved = TouchInput._moved || latch.moved;
            TouchInput._released = TouchInput._released || latch.released;
            TouchInput._wheelX = (TouchInput._wheelX || 0) + latch.wheelX;
            TouchInput._wheelY = (TouchInput._wheelY || 0) + latch.wheelY;
        }
        latch.triggered = latch.cancelled = false;
        latch.moved = latch.released = false;
        latch.wheelX = latch.wheelY = 0;
        deliverQueuedPress();
    }

    // Between logic steps of one tick there is no poll, so advance
    // the input clock by exactly one logic frame: triggers and
    // touch one-shots fire on the first step only, held-key repeat
    // timing counts steps (N37, N40).
    function advanceInputClock() {
        if (typeof TouchInput !== 'undefined') {
            TouchInput._triggered = false;
            TouchInput._cancelled = false;
            TouchInput._moved = false;
            TouchInput._released = false;
            TouchInput._wheelX = 0;
            TouchInput._wheelY = 0;
            if (TouchInput.isPressed()) TouchInput._pressedTime++;
        }
        if (deliverQueuedPress()) return;
        if (typeof Input !== 'undefined' && Input._latestButton) {
            if (Input._currentState &&
                    Input._currentState[Input._latestButton]) {
                Input._pressedTime++;
            } else {
                Input._latestButton = null;
            }
        }
    }

    // ---- transform snapshots ----
    // Two reusable records per node (__fpPrev/__fpCurr) plus a
    // generation stamp so pooled/reused sprites never interpolate
    // from a stale previous life. Parent, visibility, bitmap and
    // blend mode are recorded so a same-step pool recycle snaps
    // instead of sliding from its death point (N39).
    var currList = [];
    var prevList = [];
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
        rec.parent = node.parent || null;
        rec.visible = node.visible !== false;
        rec.bitmap = node._bitmap || node.texture || null;
        rec.blendMode = (typeof node.blendMode === 'number') ?
            node.blendMode : 0;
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
        // C1: swap reusable arrays instead of allocating [] every step.
        tmp = prevList;
        prevList = currList;
        currList = tmp;
        currList.length = 0;
        snapshotScene = scene;
        captureNode(scene, currList);
        pacing.snapshotNodes = currList.length;
        snapshotsValid = true;
    }

    function resetSnapshots() {
        currList.length = 0;
        prevList.length = 0;
        snapshotScene = null;
        snapshotsValid = false;
        pacing.snapshotNodes = 0;
    }

    function lerp(a, b, t) { return a + (b - a) * t; }

    // Sign flip (mirrored sprite): snap the sign, interpolate the
    // magnitude, so the axis never squashes through near-zero (N38).
    function scaleLerp(a, b, t) {
        if (a * b < 0) {
            return (b < 0 ? -1 : 1) * lerp(Math.abs(a), Math.abs(b), t);
        }
        return lerp(a, b, t);
    }

    function applyCurr(node, curr) {
        // C4: guard writes so unchanged nodes do not churn transforms.
        if (node.x !== curr.x) node.x = curr.x;
        if (node.y !== curr.y) node.y = curr.y;
        if (node.scale) {
            if (node.scale.x !== curr.sx) node.scale.x = curr.sx;
            if (node.scale.y !== curr.sy) node.scale.y = curr.sy;
        }
        if (node.rotation !== curr.rot) node.rotation = curr.rot;
        if (node.alpha !== curr.alpha) node.alpha = curr.alpha;
        if (node.pivot) {
            if (node.pivot.x !== curr.px) node.pivot.x = curr.px;
            if (node.pivot.y !== curr.py) node.pivot.y = curr.py;
        }
        if (node.skew) {
            if (node.skew.x !== curr.kx) node.skew.x = curr.kx;
            if (node.skew.y !== curr.ky) node.skew.y = curr.ky;
        }
        if (curr.hasOrigin && node.origin) {
            if (node.origin.x !== curr.ox) node.origin.x = curr.ox;
            if (node.origin.y !== curr.oy) node.origin.y = curr.oy;
        }
    }

    // A new life in the same step (pool recycle, reparent, spawn)
    // is discontinuous with the previous snapshot: snap whole.
    function isDiscontinuous(prev, curr) {
        return prev.parent !== curr.parent ||
            prev.visible !== curr.visible ||
            prev.bitmap !== curr.bitmap ||
            prev.blendMode !== curr.blendMode ||
            Math.abs(curr.alpha - prev.alpha) > ALPHA_SNAP;
    }

    // Pixel-art discipline (S13, N41): unrotated normal-blend
    // bitmap sprites land on whole pixels on display renders;
    // containers, additive glow and origin (camera/parallax)
    // keep fractional glide. Display only: authoritative restore
    // never rounds, so logic positions stay exact.
    function isPixelSprite(prev, curr) {
        return !!curr.bitmap && curr.blendMode === 0 &&
            curr.rot === 0 && curr.kx === 0 && curr.ky === 0 &&
            (!prev || (prev.rot === 0 && prev.kx === 0 && prev.ky === 0));
    }

    function applyAlpha(alpha) {
        pacing.alpha = alpha;
        for (var i = 0; i < currList.length; i++) {
            var node = currList[i];
            var curr = node.__fpCurr;
            if (!curr) continue;
            var prev = (node.__fpPrevGen === generation - 1) ?
                node.__fpPrev : null;
            if (!prev || alpha >= 1 || isDiscontinuous(prev, curr)) {
                applyCurr(node, curr);
                if (isPixelSprite(prev, curr)) {
                    var sxr = Math.round(curr.x);
                    var syr = Math.round(curr.y);
                    if (node.x !== sxr) node.x = sxr;
                    if (node.y !== syr) node.y = syr;
                }
                continue;
            }
            // C3: settled node (prev === curr) skips all lerp math.
            var sameOrigin = !curr.hasOrigin || !prev.hasOrigin ||
                (prev.ox === curr.ox && prev.oy === curr.oy);
            if (prev.x === curr.x && prev.y === curr.y &&
                    prev.sx === curr.sx && prev.sy === curr.sy &&
                    prev.rot === curr.rot && prev.alpha === curr.alpha &&
                    prev.px === curr.px && prev.py === curr.py &&
                    prev.kx === curr.kx && prev.ky === curr.ky &&
                    sameOrigin) {
                applyCurr(node, curr);
                if (isPixelSprite(prev, curr)) {
                    var rx0 = Math.round(curr.x);
                    var ry0 = Math.round(curr.y);
                    if (node.x !== rx0) node.x = rx0;
                    if (node.y !== ry0) node.y = ry0;
                }
                continue;
            }
            var dx = curr.x - prev.x;
            var dy = curr.y - prev.y;
            var nx = Math.abs(dx) > SNAP_DIST ? curr.x : lerp(prev.x, curr.x, alpha);
            var ny = Math.abs(dy) > SNAP_DIST ? curr.y : lerp(prev.y, curr.y, alpha);
            if (isPixelSprite(prev, curr)) {
                nx = Math.round(nx);
                ny = Math.round(ny);
            }
            if (node.x !== nx) node.x = nx;
            if (node.y !== ny) node.y = ny;
            if (node.scale) {
                var nsx = scaleLerp(prev.sx, curr.sx, alpha);
                var nsy = scaleLerp(prev.sy, curr.sy, alpha);
                if (node.scale.x !== nsx) node.scale.x = nsx;
                if (node.scale.y !== nsy) node.scale.y = nsy;
            }
            if (prev.rot !== curr.rot) {
                var dr = curr.rot - prev.rot;
                dr = dr - Math.PI * 2 * Math.round(dr / (Math.PI * 2));
                var nrot = prev.rot + dr * alpha;
                if (node.rotation !== nrot) node.rotation = nrot;
            } else if (node.rotation !== curr.rot) {
                node.rotation = curr.rot;
            }
            var na = prev.alpha === curr.alpha ? curr.alpha :
                lerp(prev.alpha, curr.alpha, alpha);
            if (node.alpha !== na) node.alpha = na;
            if (node.pivot) {
                var npx = prev.px === curr.px ? curr.px : lerp(prev.px, curr.px, alpha);
                var npy = prev.py === curr.py ? curr.py : lerp(prev.py, curr.py, alpha);
                if (node.pivot.x !== npx) node.pivot.x = npx;
                if (node.pivot.y !== npy) node.pivot.y = npy;
            }
            if (node.skew) {
                var nkx = prev.kx === curr.kx ? curr.kx : lerp(prev.kx, curr.kx, alpha);
                var nky = prev.ky === curr.ky ? curr.ky : lerp(prev.ky, curr.ky, alpha);
                if (node.skew.x !== nkx) node.skew.x = nkx;
                if (node.skew.y !== nky) node.skew.y = nky;
            }
            if (curr.hasOrigin && prev.hasOrigin && node.origin) {
                var dox = curr.ox - prev.ox;
                var doy = curr.oy - prev.oy;
                var nox = Math.abs(dox) > SNAP_DIST ? curr.ox : lerp(prev.ox, curr.ox, alpha);
                var noy = Math.abs(doy) > SNAP_DIST ? curr.oy : lerp(prev.oy, curr.oy, alpha);
                if (node.origin.x !== nox) node.origin.x = nox;
                if (node.origin.y !== noy) node.origin.y = noy;
            }
        }
    }

    function restoreAuthoritative() {
        if (!snapshotsValid) return;
        pacing.alpha = 1;
        for (var i = 0; i < currList.length; i++) {
            var node = currList[i];
            if (node.__fpCurr) applyCurr(node, node.__fpCurr);
        }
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
                    acc = Math.min(acc + elapsed, STEP * MAX_STEPS);
                }
            }
            pacing.ticks++;
            // Logic steps owed this tick: zero above the cap,
            // several below it, never more than MAX_STEPS (N40).
            var steps = 0;
            while (steps < MAX_STEPS && acc >= STEP - EPS) {
                steps++;
                acc -= STEP;
            }
            if (acc < 0) acc = 0;
            pollInput(steps > 0);
            if (steps === 0) {
                if (INTERPOLATE && snapshotsValid && this._scene &&
                        this.isCurrentSceneStarted()) {
                    var alpha2 = Math.max(0, Math.min(1, acc / STEP));
                    applyAlpha(alpha2);
                    renderScenePreservingFrameCount(this._scene);
                    pacing.interpRenders++;
                }
                this.requestUpdate();
                return;
            }
            applyLatch();
            // Logic must never observe interpolated transforms.
            restoreAuthoritative();
            // FPS meter wraps the tick's logic steps only.
            this.tickStart();
            var scene = null;
            for (var s = 0; s < steps; s++) {
                if (s > 0) advanceInputClock();
                this.changeScene();
                this.updateScene();
                scene = this._scene;
                if (INTERPOLATE) {
                    if (scene && this.isCurrentSceneStarted()) {
                        // Snapshot every step: prev/curr must be
                        // the last two logic states even when a
                        // tick runs several steps.
                        takeSnapshot(scene);
                    } else {
                        resetSnapshots();
                    }
                }
                pacing.steps++;
            }
            if (scene && this.isCurrentSceneStarted()) {
                if (INTERPOLATE && snapshotsValid) {
                    var alpha = Math.max(0, Math.min(1, acc / STEP));
                    applyAlpha(alpha);
                }
                renderScenePreservingFrameCount(scene);
                // frameCount advances once per logic step,
                // matching stock behavior at the cap.
                if (typeof Graphics !== 'undefined') {
                    Graphics.frameCount += steps;
                }
            } else {
                if (INTERPOLATE) resetSnapshots();
                this.renderScene();
            }
            this.tickEnd();
            this.requestUpdate();
        } catch (e) {
            this.catchException(e);
        }
    };
    pacing.enabled = true;
})();
