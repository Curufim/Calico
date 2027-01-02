/*:
 * @plugindesc v1.2.4 Target selection, single/all scope resolution, and floating target cursor controller. Requires BattleEngine.
 * @author
 *
 * Target highlight is the edge snake (red enemy / blue ally) plus
 * FFXII-style pulsing caster-to-target lines; the
 * former floating-cursor parameters (Cursor Offset Y / Pulse Speed /
 * Pulse Amplitude) were inert after the snake replaced the cursor and
 * were removed (MAJOR-05).
 *
 * @help
 * BattleTarget.js (v1.2.4)
 * ========================
 * Owns target selection state, single/all target scoping (enemies & allies),
 * command/submenu target-selection entry points, and the floating target cursor.
 * Place AFTER DoctrineCore.js (hard requirement, loaded first),
 * BattleEngine.js, and BattleUI.js if used, in Plugin Manager.
 */
(function() {
    'use strict';

    if (!window.DoctrineCore) {
        throw new Error('BattleTarget.js requires DoctrineCore.js loaded before it (window.DoctrineCore missing).');
    }
    var DoctrineCore = window.DoctrineCore;

    function validateRequiredBattleHooks() {
        var errors = [];
        if (!window.BattleEngine ||
                typeof window.BattleEngine.getActionScope !== 'function' ||
                typeof window.BattleEngine.isAllTargetScope !== 'function' ||
                typeof window.BattleEngine.isAllyTargetScope !== 'function' ||
                typeof window.BattleEngine.getSkillTpCost !== 'function' ||
                typeof window.BattleEngine.dispatchInputIntent !== 'function' ||
                !window.BattlePresentationSelector ||
                typeof BattlePresentationSelector.dimming !== 'function') {
            errors.push('BattleEngine target APIs are unavailable');
        }
        if (typeof Scene_Battle === 'undefined' ||
                !Scene_Battle.prototype ||
                typeof Scene_Battle.prototype.initialize !== 'function' ||
                typeof Scene_Battle.prototype.create !== 'function' ||
                typeof Scene_Battle.prototype.update !== 'function') {
            errors.push('BattleEngine Scene_Battle hooks are unavailable');
        }
        if (errors.length > 0) {
            throw new Error(
                '[BattleTarget] Required battle hooks failed:\n- ' +
                errors.join('\n- ')
            );
        }
    }

    validateRequiredBattleHooks();


    function getActionDatabaseObject(action, attacker) {
        if (!action) return null;
        if (action.type === 'skill' && action.skillId) {
            return $dataSkills[action.skillId] || null;
        }
        if (action.type === 'item' && action.itemId) {
            return $dataItems[action.itemId] || null;
        }
        var atkSkillId = (attacker && attacker.attackSkillId) ? attacker.attackSkillId() : 1;
        return $dataSkills[atkSkillId] || null;
    }

    function getActionScope(action, attacker) {
        return BattleEngine.getActionScope(action, attacker);
    }

    function isAllyTargetScope(scope) {
        return BattleEngine.isAllyTargetScope(scope);
    }

    function isDeadAllyScope(scope) {
        return scope === 9 || scope === 10;
    }

    function isSelfScope(scope) {
        return scope === 11;
    }

    function getSkillTpCost(skill) {
        return BattleEngine.getSkillTpCost(skill);
    }

    // Target highlight: DoctrineCore contour snake attached to each
    // selected target sprite, replacing the former floating arrow.
    // One pooled snake instance per simultaneous target (all-scope
    // selection highlights every target), recreated only when the
    // pooled slot switches between enemy (red) and ally (blue).
    function Sprite_TargetCursor() {
        this.initialize.apply(this, arguments);
    }
    Sprite_TargetCursor.prototype = Object.create(Sprite.prototype);
    Sprite_TargetCursor.prototype.constructor = Sprite_TargetCursor;

    Sprite_TargetCursor.prototype.initialize = function() {
        Sprite.prototype.initialize.call(this);
        this.visible = false;
        this._snakes = [];        // pooled DoctrineCore contour snakes
        this._snakeTargets = [];  // sprite each pooled snake is bound to
        this._snakeKindCache = []; // per-slot {enemy, ally} snake cache
    };

    Sprite_TargetCursor.prototype._ensureSnakeCount = function(needed) {
        while (this._snakes.length < needed) {
            this._snakes.push(null);
            this._snakeTargets.push(null);
            this._snakeKindCache.push({});
        }
    };

    Sprite_TargetCursor.prototype._snakeForKind = function(index, isEnemy) {
        var kind = isEnemy ? 'enemy' : 'ally';
        var snake = this._snakes[index];
        if (snake && snake._targetKind === kind) return snake;
        if (snake && snake.parent) snake.parent.removeChild(snake);
        snake = this._snakeKindCache[index][kind];
        if (!snake) {
            snake = isEnemy
                ? DoctrineCore.snake.createContour({
                    color: 'red', thickness: 3, length: 34, speed: 2.0 })
                : DoctrineCore.snake.createContour({
                    color: 'blue', thickness: 2, length: 24, speed: 2.0 });
            snake._targetKind = kind;
            this._snakeKindCache[index][kind] = snake;
        }
        this._snakes[index] = snake;
        this._snakeTargets[index] = null;
        return snake;
    };

    Sprite_TargetCursor.prototype._detachSnake = function(index) {
        var snake = this._snakes[index];
        if (!snake) return;
        snake.visible = false;
        if (snake.parent) snake.parent.removeChild(snake);
        this._snakeTargets[index] = null;
    };

    Sprite_TargetCursor.prototype.hideAll = function() {
        this.visible = false;
        for (var i = 0; i < this._snakes.length; i++) {
            this._detachSnake(i);
        }
    };

    Sprite_TargetCursor.prototype.syncToTargets = function(targets, spriteLookupFn) {
        if (!targets || targets.length === 0 || !spriteLookupFn) {
            this.hideAll();
            return;
        }
        var sprites = [];
        for (var i = 0; i < targets.length; i++) {
            // Pixie never receives a snake highlight.
            if (targets[i] && targets[i]._isPixie) continue;
            var sp = spriteLookupFn(targets[i]);
            if (sp && !sp._isPixieSprite && sprites.indexOf(sp) < 0) {
                sprites.push(sp);
            }
        }
        if (sprites.length === 0) {
            this.hideAll();
            return;
        }
        this._ensureSnakeCount(sprites.length);
        for (var j = 0; j < this._snakes.length; j++) {
            if (j >= sprites.length) {
                this._detachSnake(j);
                continue;
            }
            var targetSpr = sprites[j];
            var tb = targetSpr._battler;
            var isEnemy = !!(tb && typeof tb.isEnemy === 'function' && tb.isEnemy());
            var snake = this._snakeForKind(j, isEnemy);
            if (this._snakeTargets[j] !== targetSpr || snake.parent !== targetSpr) {
                if (snake.parent) snake.parent.removeChild(snake);
                targetSpr.addChild(snake);
                this._snakeTargets[j] = targetSpr;
                snake.resetTrail();
            }
            snake.updateSnake(targetSpr, true);
        }
        this.visible = false; // container only; snakes render on targets
    };


    // FFXII-style target lines: shallow arc, 4px core + faint glow
    // decaying perpendicular from the centerline,
    // 10px endpoint/self dot (self: no line), white center with
    // color-coded border, always visible while targeting (including
    // pulse delay). Pulse travels
    // caster -> target over 48f, then 32f delay; party selection
    // repeats, enemy thinking plays once. Hostile relation red
    // #b13e53, allied relation blue #41a6f6. Single-target endpoint
    // springs between targets (no disappear/reappear); all-target
    // endpoints sit on their targets.
    var TARGET_LINE_PULSE_FRAMES = 48;
    var TARGET_LINE_DELAY_FRAMES = 32;
    var TARGET_LINE_CYCLE = TARGET_LINE_PULSE_FRAMES + TARGET_LINE_DELAY_FRAMES;
    var TARGET_LINE_RED = 0xb13e53;
    var TARGET_LINE_BLUE = 0x41a6f6;
    var TARGET_DOT_CENTER = 0xf4f4f4;
    var TARGET_LINE_SEGMENTS = 40;
    // Segment alpha depends only on pulse phase and segment index,
    // never on geometry. Precompute the full 80f x 40 table once
    // (identical formula/arithmetic) so the per-frame draw does no
    // exponential/trigonometric work and allocates no segment data.
    var TARGET_LINE_ALPHA = (function() {
        var table = new Array(TARGET_LINE_CYCLE * TARGET_LINE_SEGMENTS);
        for (var phase = 0; phase < TARGET_LINE_CYCLE; phase++) {
            var inPulse = phase < TARGET_LINE_PULSE_FRAMES;
            var front = inPulse ? phase / (TARGET_LINE_PULSE_FRAMES - 1) : 1;
            var envelope = inPulse
                ? Math.pow(Math.sin(Math.PI *
                    Math.min(1, phase / TARGET_LINE_PULSE_FRAMES)), 0.5)
                : Math.max(0, 1 - (phase - TARGET_LINE_PULSE_FRAMES) / 12);
            for (var j = 1; j <= TARGET_LINE_SEGMENTS; j++) {
                var um = j / TARGET_LINE_SEGMENTS -
                    0.5 / TARGET_LINE_SEGMENTS;
                var band = Math.exp(-Math.pow((um - front) / 0.16, 2));
                var trail = (inPulse && um <= front)
                    ? Math.exp(-(front - um) * 2.2) * 0.35 : 0;
                var originFade = Math.min(1, um / 0.10);
                originFade = originFade * originFade *
                    (3 - 2 * originFade);
                table[phase * TARGET_LINE_SEGMENTS + j - 1] =
                    (0.10 + 0.75 * band + 0.35 * trail) *
                    envelope * originFade;
            }
        }
        return table;
    })();

    function Sprite_TargetLines() {
        this.initialize.apply(this, arguments);
    }
    Sprite_TargetLines.prototype = Object.create(Sprite.prototype);
    Sprite_TargetLines.prototype.constructor = Sprite_TargetLines;

    Sprite_TargetLines.prototype.initialize = function() {
        Sprite.prototype.initialize.call(this);
        this._gfx = new PIXI.Graphics();
        this.addChild(this._gfx);
        this._scene = null;
        this._caster = null;
        this._targets = []; // reused; length = active target count
        this._mode = '';
        this._once = false;
        this._allMode = false;
        this._phase = 0;
        this._endpoints = []; // pooled {x,y,vx,vy,target}, never shrunk
        this._endpointCount = 0;
        this._segmentPool = [];
        for (var i = 0; i < TARGET_LINE_SEGMENTS; i++) {
            this._segmentPool.push({ x1: 0, y1: 0, x2: 0, y2: 0, alpha: 0 });
        }
        this._originPoint = { x: 0, y: 0 };
        this._destPoint = { x: 0, y: 0 };
        this._syncPoint = { x: 0, y: 0 };
        this.visible = false;
    };

    // Fills the caller-owned scratch point; returns false when the
    // battler has no sprite. No per-call point allocation.
    Sprite_TargetLines.prototype._spritePoint = function(scene, battler, chest, out) {
        var sp = scene && scene._spriteFor ? scene._spriteFor(battler) : null;
        if (!sp) return false;
        var fh = (sp._frame && sp._frame.height) ? sp._frame.height : (sp.height || 96);
        fh *= Math.abs(sp.scale.y || 1);
        out.x = sp.x;
        out.y = sp.y - fh * (chest ? 0.48 : 0.5);
        return true;
    };

    Sprite_TargetLines.prototype._ensureParent = function(scene) {
        var parent = scene._battleField || scene;
        if (this.parent !== parent) {
            if (this.parent) this.parent.removeChild(this);
            parent.addChild(this);
        } else if (parent.children[parent.children.length - 1] !== this) {
            parent.removeChild(this);
            parent.addChild(this);
        }
    };

    // State sync only; never draws. Scene_Battle.update ticks this
    // sprite once, after target-selection sync/input, so each frame
    // renders exactly one draw with the final caster/target state.
    // Identical re-syncs (the steady selection frame) exit after the
    // identity check and parent-front check.
    Sprite_TargetLines.prototype._sync = function(scene, caster, targets, mode, once, allMode) {
        if (!scene || !caster || !targets) { this.hide(); return; }
        var count = 0;
        var i;
        for (i = 0; i < targets.length; i++) {
            if (targets[i]) count++;
        }
        if (count === 0) { this.hide(); return; }
        mode = mode || 'selection';
        once = !!once;
        allMode = !!allMode || count > 1;
        if (this.visible && this._scene === scene &&
                this._caster === caster && this._mode === mode &&
                this._once === once && this._allMode === allMode &&
                this._targets.length === count) {
            var idx = 0;
            var same = true;
            for (i = 0; i < targets.length; i++) {
                if (!targets[i]) continue;
                if (this._targets[idx] !== targets[i]) { same = false; break; }
                idx++;
            }
            if (same) {
                this._ensureParent(scene);
                return;
            }
        }
        var sameCaster = this._caster === caster && this._mode === mode;
        var prevEndpointCount = this._endpointCount;
        idx = 0;
        for (i = 0; i < targets.length; i++) {
            if (targets[i]) this._targets[idx++] = targets[i];
        }
        this._targets.length = count;
        this._scene = scene;
        this._caster = caster;
        this._mode = mode;
        this._once = once;
        this._allMode = allMode;
        if (!sameCaster) this._phase = 0;
        // Endpoint slots persist across retargets so the dot springs
        // to the new target instead of vanishing and reappearing.
        // Pooled slots beyond the active count are retained for reuse.
        for (var e = 0; e < count; e++) {
            while (this._endpoints.length <= e) {
                this._endpoints.push({ x: 0, y: 0, vx: 0, vy: 0, target: null });
            }
            var endpoint = this._endpoints[e];
            var fresh = !sameCaster || e >= prevEndpointCount;
            if (fresh || endpoint.target !== this._targets[e]) {
                var found = this._spritePoint(scene, this._targets[e],
                    false, this._syncPoint);
                endpoint.target = this._targets[e];
                if (found) {
                    endpoint.x = this._syncPoint.x;
                    endpoint.y = this._syncPoint.y;
                } else if (fresh) {
                    endpoint.x = 0;
                    endpoint.y = 0;
                }
                endpoint.vx = 0;
                endpoint.vy = 0;
            }
        }
        this._endpointCount = count;
        this._ensureParent(scene);
        this.visible = true;
    };

    Sprite_TargetLines.prototype.show = function(scene, caster, targets, opts) {
        opts = opts || {};
        this._sync(scene, caster, targets, opts.mode, opts.once, opts.allMode);
    };

    Sprite_TargetLines.prototype.hide = function() {
        if (!this.visible && !this._caster && this._mode === '') return;
        this.visible = false;
        this._caster = null;
        this._targets.length = 0;
        this._mode = '';
        this._once = false;
        this._allMode = false;
        this._endpointCount = 0;
        if (this._gfx) this._gfx.clear();
    };

    Sprite_TargetLines.prototype.update = function() {
        Sprite.prototype.update.call(this);
        if (!this.visible || !this._caster) return;
        this._phase++;
        if (this._once && this._phase >= TARGET_LINE_CYCLE) {
            this.hide();
            return;
        }
        if (!this._once) this._phase %= TARGET_LINE_CYCLE;
        this._draw();
    };

    Sprite_TargetLines.prototype._drawTargetDot = function(x, y, radius, color) {
        var gfx = this._gfx;
        var borderWidth = radius >= 5 ? 2.5 : 2;
        gfx.lineStyle(borderWidth, color, 1);
        gfx.beginFill(TARGET_DOT_CENTER, 1);
        gfx.drawCircle(x, y, Math.max(0.5, radius - borderWidth * 0.5));
        gfx.endFill();
        gfx.lineStyle(0);
    };

    Sprite_TargetLines.prototype._draw = function() {
        var gfx = this._gfx;
        gfx.clear();
        var origin = this._originPoint;
        if (!this._spritePoint(this._scene, this._caster, true, origin)) return;
        var dest = this._destPoint;
        var phase = Math.min(this._phase, TARGET_LINE_CYCLE - 1);
        var alphaBase = phase * TARGET_LINE_SEGMENTS;
        // Selection endpoints previously integrated twice per frame
        // (tick draw + sync draw, second overwriting the first).
        // Keep both spring steps inside the single draw so the
        // endpoint trajectory is unchanged; once-mode integrated
        // once per frame and still does.
        var springSteps = this._mode === 'selection' ? 2 : 1;
        for (var i = 0; i < this._targets.length; i++) {
            var target = this._targets[i];
            if (!this._spritePoint(this._scene, target, false, dest)) continue;
            var ep = this._endpoints[i];
            if (this._allMode) {
                ep.x = dest.x; ep.y = dest.y; ep.vx = 0; ep.vy = 0;
            } else {
                for (var step = 0; step < springSteps; step++) {
                    ep.vx = (ep.vx + (dest.x - ep.x) * 0.32) * 0.52;
                    ep.vy = (ep.vy + (dest.y - ep.y) * 0.32) * 0.52;
                    ep.x += ep.vx; ep.y += ep.vy;
                    if (Math.abs(dest.x - ep.x) < 0.5 &&
                            Math.abs(dest.y - ep.y) < 0.5) {
                        ep.x = dest.x; ep.y = dest.y; ep.vx = 0; ep.vy = 0;
                    }
                }
            }
            var hostile = !!(this._caster.isEnemy && target.isEnemy &&
                this._caster.isEnemy() !== target.isEnemy());
            var color = hostile ? TARGET_LINE_RED : TARGET_LINE_BLUE;
            if (target === this._caster) {
                // Self target: 10px dot, no line. Dot ignores pulse alpha.
                this._drawTargetDot(dest.x, dest.y, 5, color);
                continue;
            }
            var dx = ep.x - origin.x, dy = ep.y - origin.y;
            var dist = Math.sqrt(dx * dx + dy * dy);
            var lift = Math.max(24, Math.min(72, dist * 0.18));
            var cx = (origin.x + ep.x) / 2;
            var cy = Math.min(origin.y, ep.y) - lift;
            // Quadratic Bezier (A26), 40 segments retained: segment
            // count sets pulse-band/trail alpha granularity and arc
            // faceting, so reduction would change the rendered line.
            var retained = 0;
            var prevX = origin.x;
            var prevY = origin.y;
            for (var j = 1; j <= TARGET_LINE_SEGMENTS; j++) {
                var u = j / TARGET_LINE_SEGMENTS;
                var mt = 1 - u;
                var px = mt * mt * origin.x + 2 * mt * u * cx + u * u * ep.x;
                var py = mt * mt * origin.y + 2 * mt * u * cy + u * u * ep.y;
                var alpha = TARGET_LINE_ALPHA[alphaBase + j - 1];
                if (alpha > 0.01) {
                    var seg = this._segmentPool[retained++];
                    seg.x1 = prevX; seg.y1 = prevY;
                    seg.x2 = px; seg.y2 = py;
                    seg.alpha = alpha;
                }
                prevX = px;
                prevY = py;
            }
            // Color-coded 2px border around a 3px white core.
            for (var c = 0; c < retained; c++) {
                var coreSeg = this._segmentPool[c];
                gfx.lineStyle(7, color, Math.min(0.9, coreSeg.alpha));
                gfx.moveTo(coreSeg.x1, coreSeg.y1);
                gfx.lineTo(coreSeg.x2, coreSeg.y2);
                gfx.lineStyle(3, TARGET_DOT_CENTER,
                    Math.min(0.95, coreSeg.alpha));
                gfx.moveTo(coreSeg.x1, coreSeg.y1);
                gfx.lineTo(coreSeg.x2, coreSeg.y2);
            }
            // Endpoint dot ignores pulse/delay alpha.
            this._drawTargetDot(ep.x, ep.y, 5, color);
        }
    };

    var _BT_Scene_Battle_init = Scene_Battle.prototype.initialize;
    Scene_Battle.prototype.initialize = function() {
        if (typeof _BT_Scene_Battle_init === 'function') _BT_Scene_Battle_init.call(this);
        this._targetPool = [];
        this._targetIndex = 0;
        this._pendingTargetAction = null;
        this._targetReturnSource = 'command';
    };

    var _BT_Scene_Battle_create = Scene_Battle.prototype.create;
    Scene_Battle.prototype.create = function() {
        if (typeof _BT_Scene_Battle_create === 'function') _BT_Scene_Battle_create.call(this);
        this._targetCursorSprite = new Sprite_TargetCursor();
        this.addChild(this._targetCursorSprite);
        this._targetLineSprite = new Sprite_TargetLines();
        // Hover tracking via DoctrineCore.pointer (TouchInput only
        // updates coordinates while pressed).
    };

    Scene_Battle.prototype._isInTargetSelectionPhase = function() {
        return BattlePresentationSelector.dimming(this)
            .targetSelection.active;
    };

    Scene_Battle.prototype._getActiveSelectionBattler = function() {
        return BattlePresentationSelector.dimming(this).inputBattler;
    };

    // Post-phase target reads use the lightweight dimming selector:
    // settled target identity/scope without rebuilding full HUD
    // facts or evaluating damage previews. Actual input intents
    // still validate against fresh full presentation in
    // BattleEngine.dispatchInputIntent.
    var _BT_Scene_Battle_update = Scene_Battle.prototype.update;
    Scene_Battle.prototype.update = function() {
        if (typeof _BT_Scene_Battle_update === 'function') _BT_Scene_Battle_update.call(this);
        if (this._isInTargetSelectionPhase()) {
            this.updateTargetSelectPhase();
        } else if (this._targetCursorSprite) {
            this._targetCursorSprite.hideAll();
            if (this._targetLineSprite && this._targetLineSprite._mode === 'selection') {
                this._targetLineSprite.hide();
            }
        }
        // Line sprite lives in _battleField; field children are not
        // auto-updated, so tick it here (pulse phase + endpoint
        // spring). Ticked last, after selection sync/input, and
        // show/_sync never draw: exactly one line draw per frame,
        // with the final caster/target state for that frame.
        if (this._targetLineSprite && this._targetLineSprite.visible) {
            this._targetLineSprite.update();
        }
    };

    Scene_Battle.prototype._buildTargetPoolForScope = function(scope, actor, actionData) {
        if (isSelfScope(scope)) {
            return actor ? [actor] : [];
        }

        var isActor = !!(actor && actor.isActor && actor.isActor());

        var isRevive = false;
        if (actionData) {
            if (window.BattleEngine && BattleEngine.getActionCategory) {
                isRevive = BattleEngine.getActionCategory(actionData, actor) === 'revive';
            } else {
                var obj = getActionDatabaseObject(actionData, actor);
                if (obj && obj.damage && obj.damage.type === 3 &&
                    (obj.scope === 9 || obj.scope === 10)) {
                    isRevive = true;
                }
            }
        }

        if (isAllyTargetScope(scope)) {
            var allies = isActor ? $gameParty.battleMembers() : $gameTroop.members();

            if (isDeadAllyScope(scope)) {
                return allies.filter(function(a) {
                    return a.isDead() && (!a.hasFled || !a.hasFled());
                });
            }
            return allies.filter(function(a) { return a.isAlive(); });
        }

        var opponents = isActor ? $gameTroop.members() : $gameParty.battleMembers();
        return opponents.filter(function(e) { return e && e.isAlive(); });
    };

    Scene_Battle.prototype._sortTargetPoolVisualOrder = function(pool) {
        var self = this;
        return pool.slice().sort(function(a, b) {
            var sa = self._spriteFor ? self._spriteFor(a) : null;
            var sb = self._spriteFor ? self._spriteFor(b) : null;
            var ya = sa ? sa.y : 0;
            var yb = sb ? sb.y : 0;
            if (Math.abs(ya - yb) > 4) return ya - yb;
            var xa = sa ? sa.x : 0;
            var xb = sb ? sb.x : 0;
            return xa - xb;
        });
    };

    Scene_Battle.prototype._beginTargetSelection = function(actionData, returnSource) {
        var actor = this._getActiveSelectionBattler();
        if (!actor || !actionData) return;

        var scope = getActionScope(actionData, actor);
        var rawPool = (scope === 0) ? [actor] : this._buildTargetPoolForScope(scope, actor, actionData);
        if (rawPool.length === 0) {
            DoctrineCore.audio.buzzer();
            if (this._phase === 'turn_queue') {
                this.onTurnQueueTargetCancelled(returnSource || 'command');
            } else if (returnSource === 'submenu' && this._subMenuWindow) {
                this._phase = 'command';
                this._subMenuWindow.open();
                this._subMenuWindow.activate();
            } else if (typeof this.openCommandMenu === 'function') {
                this.openCommandMenu();
            }
            if (this._observeBattleState) {
                this._observeBattleState('target_begin_empty',
                    returnSource || 'command');
            }
            return;
        }
        this._targetInputGuardFrame = (typeof Graphics !== 'undefined') ? Graphics.frameCount : -1;

        var sortedPool = this._sortTargetPoolVisualOrder(rawPool);
        this._pendingTargetAction = actionData;
        this._targetReturnSource = returnSource || 'command';
        this._targetPool = sortedPool;
        this._targetIndex = 0;
        // Single-ally actions (scope 7) fall back to self, so the
        // cursor opens on the acting party member instead of the
        // visually first ally. Other scopes retain pool order.
        if (scope === 7) {
            var selfIndex = sortedPool.indexOf(actor);
            if (selfIndex >= 0) this._targetIndex = selfIndex;
        }
        // N14: hover movement before this phase must not move selection.
        DoctrineCore.pointer.consumeMoved();

        if (this._commandWindow) {
            this._commandWindow.deactivate();
            this._commandWindow.close();
        }
        if (this._subMenuWindow) {
            this._subMenuWindow.deactivate();
            this._subMenuWindow.close();
        }

        if (this._phase !== 'turn_queue') {
            this._phase = 'target_select';
        }
        if (scope >= 3 && scope <= 6) {
            var autoTargets = [];
            for (var ri = 0; ri < scope - 2; ri++) {
                autoTargets.push(sortedPool[Math.floor(Math.random() * sortedPool.length)]);
            }
            this._targetAutoTargets = autoTargets;
            this._confirmTargetSelection();
            return;
        }
        if (this._observeBattleState) {
            this._observeBattleState('target_begin',
                returnSource || 'command');
        }
        this._updateTargetCursor();
    };

    Scene_Battle.prototype._moveTargetCursor = function(delta) {
        var targetSelection = BattlePresentationSelector.dimming(this)
            .targetSelection;
        if (!targetSelection.canMove) return;
        var len = targetSelection.pool.length;
        this._setTargetSelectionIndex(
            (targetSelection.selectedIndex + delta + len) % len);
    };

    Scene_Battle.prototype._setTargetSelectionIndex = function(index) {
        var targetSelection = BattlePresentationSelector.dimming(this)
            .targetSelection;
        if (!targetSelection.active || targetSelection.allMode ||
                index < 0 || index >= targetSelection.pool.length ||
                index === targetSelection.selectedIndex) {
            return;
        }
        this._targetIndex = index;
        DoctrineCore.audio.hover();
        this._updateTargetCursor();
    };

    Scene_Battle.prototype._updateTargetCursor = function() {
        if (!this._targetCursorSprite) return;
        var targetSelection = BattlePresentationSelector.dimming(this)
            .targetSelection;
        if (!targetSelection.active) {
            this._targetCursorSprite.hideAll();
            return;
        }
        var activeTargets = targetSelection.selectedTargets;
        this._targetCursorSprite.syncToTargets(activeTargets, this._spriteFor.bind(this));
        if (this._targetLineSprite) {
            if (targetSelection.scope === 0) {
                this._targetLineSprite.hide();
            } else {
                this._targetLineSprite._sync(this, targetSelection.caster,
                    activeTargets, 'selection', false,
                    targetSelection.allMode);
            }
        }
    };

    Scene_Battle.prototype._targetIndexAtPoint = function(tx, ty) {
        var pool = BattlePresentationSelector.dimming(this)
            .targetSelection.pool;
        for (var i = 0; i < pool.length; i++) {
            var sp = this._spriteFor(pool[i]);
            if (!sp) continue;
            var fw = (sp._frame && sp._frame.width) ? sp._frame.width * Math.abs(sp.scale.x || 1) : 64;
            var fh = (sp._frame && sp._frame.height) ? sp._frame.height * Math.abs(sp.scale.y || 1) : 64;
            if (tx >= sp.x - fw * 0.5 - 12 && tx <= sp.x + fw * 0.5 + 12 &&
                    ty >= sp.y - fh - 16 && ty <= sp.y + 12) {
                return i;
            }
        }
        return -1;
    };

    Scene_Battle.prototype.updateTargetSelectPhase = function() {
        this._updateTargetCursor();
        if (typeof Graphics !== 'undefined' && this._targetInputGuardFrame === Graphics.frameCount) {
            return;
        }

        var touchCancelled = !!(TouchInput && TouchInput.isCancelled());
        if (Input.isTriggered('cancel') || touchCancelled) {
            BattleEngine.dispatchInputIntent(this, {
                type: 'target_cancel',
                fromTouch: touchCancelled
            });
            if (TouchInput && TouchInput._cancelled !== undefined) {
                TouchInput._cancelled = false;
            }
            return;
        }

        if (Input.isRepeated('up') || Input.isRepeated('left')) {
            BattleEngine.dispatchInputIntent(this, {
                type: 'target_move', delta: -1
            });
            return;
        }
        if (Input.isRepeated('down') || Input.isRepeated('right')) {
            BattleEngine.dispatchInputIntent(this, {
                type: 'target_move', delta: 1
            });
            return;
        }

        var targetSelection = BattlePresentationSelector.dimming(this)
            .targetSelection;

        // Hover follows selection without click; click confirms.
        if (!targetSelection.allMode &&
                DoctrineCore.pointer.consumeMoved()) {
            var hoverPos = DoctrineCore.pointer.pos();
            var hoverIdx = this._targetIndexAtPoint(hoverPos.x, hoverPos.y);
            if (hoverIdx >= 0) {
                BattleEngine.dispatchInputIntent(this, {
                    type: 'target_hover', index: hoverIdx
                });
            }
        }

        if (TouchInput.isTriggered() && targetSelection.active) {
            var clickIdx = this._targetIndexAtPoint(TouchInput.x, TouchInput.y);
            if (clickIdx >= 0) {
                BattleEngine.dispatchInputIntent(this, {
                    type: 'target_click', index: clickIdx
                });
                if (TouchInput._triggered !== undefined) {
                    TouchInput._triggered = false;
                }
                if (TouchInput._released !== undefined) {
                    TouchInput._released = false;
                }
                return;
            }
        }

        if (Input.isTriggered('ok')) {
            BattleEngine.dispatchInputIntent(this, {
                type: 'target_confirm'
            });
        }
    };

    Scene_Battle.prototype.onTurnQueueTargetConfirmed = function(action) {
        if (typeof this._queueAction === 'function') {
            this._queueAction(action);
        } else {
            this._activeStep = null;
            this._insertNextStep({
                kind: 'action_execute',
                battler: action.attacker || this._currentBattler,
                action: action
            });
        }
    };

    Scene_Battle.prototype.onTurnQueueTargetCancelled = function(returnSource) {
        var backToSubmenu = returnSource === 'submenu' && this._subMenuWindow &&
            typeof this._openActionSubmenu === 'function';
        if (!backToSubmenu && this._activeStep &&
                this._activeStep.kind === 'action_select_target') {
            // Only the diamond return reopens the command menu next
            // frame. Resetting this on submenu return reopened the
            // diamond over the skill list (both interactable).
            this._activeStep.menuOpened = false;
        }
        if (backToSubmenu) {
            var mode = this._subMenuWindow._mode || 'magic';
            this._openActionSubmenu(mode, this._getActiveSelectionBattler());
            if (this._targetCancelFromTouch &&
                    this._subMenuWindow.suppressNextRightClickCancel) {
                this._subMenuWindow.suppressNextRightClickCancel();
            }
        } else if (typeof this.openCommandMenu === 'function') {
            this.openCommandMenu();
        } else if (this._commandWindow) {
            this._commandWindow.open();
            this._commandWindow.activate();
        }
    };

    Scene_Battle.prototype._confirmTargetSelection = function() {
        var action = this._pendingTargetAction;
        var actor = this._getActiveSelectionBattler();
        if (!action || !actor || !this._targetPool || this._targetPool.length === 0) return;

        var chosenTargets = (this._targetAutoTargets && this._targetAutoTargets.length > 0)
            ? this._targetAutoTargets.slice()
            : BattlePresentationSelector.dimming(this)
                .targetSelection.selectedTargets.slice();
        this._targetAutoTargets = null;

        if (chosenTargets.length === 0) {
            DoctrineCore.audio.buzzer();
            return;
        }

        if (action.type === 'skill' && action.skillId) {
            var skill = $dataSkills[action.skillId];
            if (!skill) return;
            if (action.tpCost > 0 && $gameParty.groupTp() < action.tpCost) {
                DoctrineCore.audio.buzzer();
                return;
            }
            if (action.mpCost > 0 && actor.mp < action.mpCost) {
                DoctrineCore.audio.buzzer();
                return;
            }
            if (action.tpCost > 0) $gameParty.gainGroupTp(-action.tpCost);
            if (action.mpCost > 0) actor.gainMp(-action.mpCost);
        } else if (action.type === 'item' && action.itemId) {
            var item = $dataItems[action.itemId];
            if (!item || !$gameParty.hasItem(item)) {
                DoctrineCore.audio.buzzer();
                return;
            }
            $gameParty.consumeItem(item);
        }

        DoctrineCore.audio.confirm();
        action.attacker = actor;
        action.source = action.source || 'action';
        action.targets = chosenTargets;
        action.target = chosenTargets[0];

        if (this._targetCursorSprite) {
            this._targetCursorSprite.hideAll();
        }
        if (this._targetLineSprite) this._targetLineSprite.hide();

        var inTurnQueue = this._phase === 'turn_queue';
        this._pendingTargetAction = null;
        this._targetPool = [];

        if (inTurnQueue) {
            this.onTurnQueueTargetConfirmed(action);
            if (this._observeBattleState) {
                this._observeBattleState('target_confirm',
                    action.type);
            }
            return;
        }

        this._pendingAction = action;
        this._actionStarted = false;
        this._hitQueue = [];
        this._phase = 'resolve';
        if (this._observeBattleState) {
            this._observeBattleState('target_confirm', action.type);
        }
    };

    Scene_Battle.prototype._cancelTargetSelection = function(fromTouch) {
        this._targetCancelFromTouch = !!fromTouch;
        DoctrineCore.audio.cancel();
        if (this._targetCursorSprite) {
            this._targetCursorSprite.hideAll();
        }
        if (this._targetLineSprite) this._targetLineSprite.hide();
        var returnSource = this._targetReturnSource || 'command';
        if (TouchInput && TouchInput._cancelled !== undefined) {
            TouchInput._cancelled = false;
        }
        var inTurnQueue = this._phase === 'turn_queue';
        this._pendingTargetAction = null;
        this._targetPool = [];

        if (inTurnQueue) {
            this.onTurnQueueTargetCancelled(returnSource);
            if (this._observeBattleState) {
                this._observeBattleState('target_cancel',
                    returnSource);
            }
            return;
        }

        if (returnSource === 'submenu' && this._subMenuWindow) {
            this._phase = 'command';
            this._subMenuWindow.open();
            this._subMenuWindow.activate();
            if (fromTouch && this._subMenuWindow.suppressNextRightClickCancel) {
                this._subMenuWindow.suppressNextRightClickCancel();
            }
        } else {
            this._phase = 'command';
            if (typeof this.openCommandMenu === 'function') {
                this.openCommandMenu();
            } else if (this._commandWindow) {
                this._commandWindow.open();
                this._commandWindow.activate();
            }
        }
        if (this._observeBattleState) {
            this._observeBattleState('target_cancel', returnSource);
        }
    };

    Scene_Battle.prototype.onCommandAttack = function() {
        var actor = this._getActiveSelectionBattler();
        if (!actor) return;
        // $attack swap: basic command resolves to the actor/relic
        // skill; scope and costs come from that skill and deduct
        // at target confirm like any skill action.
        if (window.BattleEngine && BattleEngine.makeBasicAttackAction) {
            if (BattleEngine.isBasicAttackEnabled &&
                    !BattleEngine.isBasicAttackEnabled(actor)) {
                DoctrineCore.audio.buzzer();
                return;
            }
            this._beginTargetSelection(
                BattleEngine.makeBasicAttackAction(actor), 'command');
            return;
        }
        this._beginTargetSelection({ type: 'attack' }, 'command');
    };

    Scene_Battle.prototype.onMagicSkillSelected = function(skillId) {
        var skill = $dataSkills[skillId];
        var actor = this._getActiveSelectionBattler();
        if (!skill || !actor) return;
        var mpCost = skill.mpCost || 0;
        var tpCost = getSkillTpCost(skill);
        if (actor.mp < mpCost || $gameParty.groupTp() < tpCost) {
            DoctrineCore.audio.buzzer();
            return;
        }
        this._beginTargetSelection({
            type: 'skill',
            skillId: skillId,
            mpCost: mpCost,
            tpCost: tpCost
        }, 'submenu');
    };

    Scene_Battle.prototype.onSpecialSkillSelected = function(skillId) {
        var skill = $dataSkills[skillId];
        var actor = this._getActiveSelectionBattler();
        if (!skill || !actor) return;
        var cost = getSkillTpCost(skill);
        var spMpCost = skill.mpCost || 0;
        if ($gameParty.groupTp() < cost || actor.mp < spMpCost) {
            DoctrineCore.audio.buzzer();
            return;
        }
        this._beginTargetSelection({
            type: 'skill',
            skillId: skillId,
            mpCost: spMpCost,
            tpCost: cost
        }, 'submenu');
    };

    Scene_Battle.prototype.onItemSelected = function(itemId) {
        var item = $dataItems[itemId];
        if (!item || !$gameParty.hasItem(item)) {
            DoctrineCore.audio.buzzer();
            return;
        }
        this._beginTargetSelection({
            type: 'item',
            itemId: itemId
        }, 'submenu');
    };

    window.Sprite_TargetCursor = Sprite_TargetCursor;

    window.BattleTargetLines = {
        pulseFrames: TARGET_LINE_PULSE_FRAMES,
        delayFrames: TARGET_LINE_DELAY_FRAMES,
        cycleFrames: TARGET_LINE_CYCLE,
        showOnce: function(scene, caster, targets) {
            if (scene && scene._targetLineSprite) {
                scene._targetLineSprite._sync(scene, caster, targets,
                    'once', true, targets && targets.length > 1);
            }
        },
        hide: function(scene) {
            if (scene && scene._targetLineSprite) scene._targetLineSprite.hide();
        }
    };
})();