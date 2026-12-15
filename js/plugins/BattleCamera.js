/*:
 * @plugindesc v1.1 Battle camera & transitions: CRT power-on intro, screen-wide zoom/pan tracking, action camera focus, and CRT power-off victory/escape outro.
 * @author
 *
 * @param Intro CRT Duration
 * @desc Frames for the CRT horizontal line -> vertical screen open transition at battle start.
 * @default 26
 *
 * @param Outro CRT Duration
 * @desc Frames for the CRT vertical collapse -> horizontal line -> dot collapse at battle end.
 * @default 24
 *
 * @param Idle Zoom
 * @desc Default battlefield zoom scale during charge/idle phases.
 * @default 1.0
 *
 * @param Action Zoom
 * @desc Target zoom scale when focusing on an acting battler or target during command/target/resolve.
 * @default 1.12
 *
 * @param Camera Lerp Speed
 * @desc Smoothing factor (0.01 - 1.0) for camera pan and zoom interpolation.
 * @default 0.12
 *
 * @param Max Pan X
 * @desc Maximum horizontal camera offset in pixels before clamping.
 * @default 90
 *
 * @param Max Pan Y
 * @desc Maximum vertical camera offset in pixels before clamping.
 * @default 50
 *
 * @param Camera Shake Scale
 * @desc Multiplier for subtle camera impact impulse when heavy or critical hits land.
 * @default 1.0
 *
 * @help
 * BattleCamera.js (v1.1)
 * ======================
 * Home to battlefield camera pan/zoom, action focus tracking, hit-impulse
 * camera nudge, and CRT power-on / power-off transitions.
 * Place AFTER BattleEngine.js (and BattleUI.js if used) in Plugin Manager.
 */
(function() {
    'use strict';

    var params = PluginManager.parameters('BattleCamera');
    var INTRO_CRT_DURATION = Math.max(6, Number(params['Intro CRT Duration'] || 26));
    var OUTRO_CRT_DURATION = Math.max(6, Number(params['Outro CRT Duration'] || 24));
    var IDLE_ZOOM          = Math.max(0.5, Number(params['Idle Zoom'] || 1.0));
    var ACTION_ZOOM        = Math.max(0.5, Number(params['Action Zoom'] || 1.12));
    var CAMERA_LERP_SPEED  = Math.max(0.01, Math.min(1.0, Number(params['Camera Lerp Speed'] || 0.12)));
    var MAX_PAN_X          = Math.max(0, Number(params['Max Pan X'] || 90));
    var MAX_PAN_Y          = Math.max(0, Number(params['Max Pan Y'] || 50));
    var CAMERA_SHAKE_SCALE = Math.max(0, Number(params['Camera Shake Scale'] || 1.0));

    // ================================================================
    // Customization — Camera Focus Offsets & CRT Glow Styling
    // ================================================================
    var BASE_SCREEN_W = 960;
    var BASE_SCREEN_H = 540;

    function getScreenW() {
        return (Graphics && Graphics.width) ? Graphics.width : BASE_SCREEN_W;
    }

    function getScreenH() {
        return (Graphics && Graphics.height) ? Graphics.height : BASE_SCREEN_H;
    }

    var ALLY_COMMAND_ZOOM     = 1.08;
    var TARGET_SELECT_ZOOM    = 1.10;
    var RESOLVE_ACTION_ZOOM   = ACTION_ZOOM;
    var ENEMY_TURN_ZOOM       = 1.06;

    var ALLY_FOCUS_OFFSET_X   = 90;
    var ENEMY_FOCUS_OFFSET_X  = -90;
    var FOCUS_OFFSET_Y        = -24;

    var CRT_BG_COLOR          = '#000000';
    var CRT_BEAM_COLOR        = '#ffffff';
    var CRT_GLOW_COLOR        = 'rgba(185, 235, 255, 0.55)';
    var CRT_MIN_BEAM_THICK    = 2;

    // ================================================================
    // Sprite_CrtTransition – full-screen CRT power-on / power-off overlay
    // ================================================================
    function Sprite_CrtTransition() { this.initialize.apply(this, arguments); }
    Sprite_CrtTransition.prototype = Object.create(Sprite.prototype);
    Sprite_CrtTransition.prototype.constructor = Sprite_CrtTransition;

    Sprite_CrtTransition.prototype.initialize = function() {
        Sprite.prototype.initialize.call(this);
        this.bitmap = new Bitmap(getScreenW(), getScreenH());
        this.x = 0;
        this.y = 0;
        this.visible = false;
        this._mode = 'none';
        this._frame = 0;
        this._duration = INTRO_CRT_DURATION;
    };

    Sprite_CrtTransition.prototype.startIntro = function(duration) {
        this._mode = 'intro';
        this._frame = 0;
        this._duration = Math.max(6, duration || INTRO_CRT_DURATION);
        this.visible = true;
        this._redraw();
    };

    Sprite_CrtTransition.prototype.startOutro = function(duration) {
        this._mode = 'outro';
        this._frame = 0;
        this._duration = Math.max(6, duration || OUTRO_CRT_DURATION);
        this.visible = true;
        this._redraw();
    };

    Sprite_CrtTransition.prototype.isBusy = function() {
        return this._mode !== 'none';
    };

    Sprite_CrtTransition.prototype.update = function() {
        Sprite.prototype.update.call(this);
        if (this._mode === 'none') return;

        this._frame++;
        if (this._frame >= this._duration) {
            var finishedMode = this._mode;
            this._mode = 'none';
            if (finishedMode === 'intro') {
                this.visible = false;
                this.bitmap.clear();
            } else if (finishedMode === 'outro') {
                this._drawSolidBlack();
            }
            return;
        }
        this._redraw();
    };

    Sprite_CrtTransition.prototype._drawSolidBlack = function() {
        var sw = getScreenW();
        var sh = getScreenH();
        var bmp = this.bitmap;
        bmp.clear();
        bmp.fillRect(0, 0, sw, sh, CRT_BG_COLOR);
        bmp._setDirty();
    };

    Sprite_CrtTransition.prototype._redraw = function() {
        var sw = getScreenW();
        var sh = getScreenH();
        var bmp = this.bitmap;
        if (bmp.width !== sw || bmp.height !== sh) {
            bmp.resize(sw, sh);
        }
        var ctx = bmp._context;
        bmp.clear();

        var t = Math.max(0, Math.min(1, this._frame / this._duration));
        var prog = (this._mode === 'intro') ? t : (1 - t);

        var cx = sw * 0.5;
        var cy = sh * 0.5;

        var split = 0.38;
        var openW, openH, beamAlpha;

        if (prog <= split) {
            var hEase = prog / split;
            hEase = 1 - Math.pow(1 - hEase, 3);
            openW = Math.max(4, Math.round(sw * hEase));
            openH = CRT_MIN_BEAM_THICK;
            beamAlpha = 0.95;
        } else {
            var vEase = (prog - split) / (1 - split);
            vEase = vEase < 0.5
                ? 4 * vEase * vEase * vEase
                : 1 - Math.pow(-2 * vEase + 2, 3) / 2;
            openW = sw;
            openH = Math.max(CRT_MIN_BEAM_THICK, Math.round(sh * vEase));
            beamAlpha = Math.max(0, 1 - vEase * 1.15);
        }

        var left = Math.floor(cx - openW * 0.5);
        var right = Math.ceil(cx + openW * 0.5);
        var top = Math.floor(cy - openH * 0.5);
        var bottom = Math.ceil(cy + openH * 0.5);

        ctx.save();
        ctx.fillStyle = CRT_BG_COLOR;

        if (top > 0) {
            ctx.fillRect(0, 0, sw, top);
        }
        if (bottom < sh) {
            ctx.fillRect(0, bottom, sw, sh - bottom);
        }
        if (left > 0) {
            ctx.fillRect(0, top, left, Math.max(0, bottom - top));
        }
        if (right < sw) {
            ctx.fillRect(right, top, sw - right, Math.max(0, bottom - top));
        }

        if (beamAlpha > 0.02) {
            ctx.fillStyle = CRT_GLOW_COLOR;
            ctx.globalAlpha = beamAlpha * 0.65;
            ctx.fillRect(left, Math.max(0, top - 3), openW, openH + 6);

            ctx.fillStyle = CRT_BEAM_COLOR;
            ctx.globalAlpha = beamAlpha;
            if (prog <= split) {
                ctx.fillRect(left, top, openW, openH);
            } else {
                ctx.fillRect(left, top, openW, 2);
                ctx.fillRect(left, Math.max(top, bottom - 2), openW, 2);
            }
        }

        ctx.restore();
        bmp._setDirty();
    };

    // ================================================================
    // BattleCameraController – smooth zoom, pan tracking & hit impulse
    // ================================================================
    function BattleCameraController() { this.initialize.apply(this, arguments); }
    BattleCameraController.prototype.initialize = function(battleField) {
        this._field = battleField;
        this._currentZoom = IDLE_ZOOM;
        this._targetZoom = IDLE_ZOOM;
        this._currentFocusX = getScreenW() * 0.5;
        this._currentFocusY = getScreenH() * 0.5;
        this._targetFocusX = getScreenW() * 0.5;
        this._targetFocusY = getScreenH() * 0.5;

        this._impulseX = 0;
        this._impulseY = 0;
        this._impulseVx = 0;
        this._impulseVy = 0;
    };

    BattleCameraController.prototype.snapTo = function(focusX, focusY, zoom) {
        this._targetFocusX = focusX;
        this._targetFocusY = focusY;
        this._currentFocusX = focusX;
        this._currentFocusY = focusY;
        this._targetZoom = zoom;
        this._currentZoom = zoom;
        this._applyTransform();
    };

    BattleCameraController.prototype.setTarget = function(focusX, focusY, zoom) {
        this._targetFocusX = focusX;
        this._targetFocusY = focusY;
        this._targetZoom = zoom;
    };

    BattleCameraController.prototype.addImpulse = function(dx, dy) {
        this._impulseVx += dx * CAMERA_SHAKE_SCALE;
        this._impulseVy += dy * CAMERA_SHAKE_SCALE;
    };

    BattleCameraController.prototype.update = function() {
        var spd = CAMERA_LERP_SPEED;
        this._currentZoom += (this._targetZoom - this._currentZoom) * spd;
        this._currentFocusX += (this._targetFocusX - this._currentFocusX) * spd;
        this._currentFocusY += (this._targetFocusY - this._currentFocusY) * spd;

        this._impulseVx += -this._impulseX * 0.28;
        this._impulseVy += -this._impulseY * 0.28;
        this._impulseVx *= 0.68;
        this._impulseVy *= 0.68;
        this._impulseX += this._impulseVx;
        this._impulseY += this._impulseVy;

        if (Math.abs(this._impulseX) < 0.05 && Math.abs(this._impulseVx) < 0.05) {
            this._impulseX = 0;
            this._impulseVx = 0;
        }
        if (Math.abs(this._impulseY) < 0.05 && Math.abs(this._impulseVy) < 0.05) {
            this._impulseY = 0;
            this._impulseVy = 0;
        }

        this._applyTransform();
    };

    BattleCameraController.prototype._applyTransform = function() {
        if (!this._field) return;

        var sw = getScreenW();
        var sh = getScreenH();
        var zoom = Math.max(0.5, this._currentZoom);
        var centerX = sw * 0.5;
        var centerY = sh * 0.5;

        var rawPanX = (centerX - this._currentFocusX) * zoom;
        var rawPanY = (centerY - this._currentFocusY) * zoom;

        var boundX = MAX_PAN_X > 0 ? Math.min(MAX_PAN_X * zoom, Math.max(0, (sw * (zoom - 1)) / 2 + MAX_PAN_X)) : (sw * (zoom - 1)) / 2;
        var boundY = MAX_PAN_Y > 0 ? Math.min(MAX_PAN_Y * zoom, Math.max(0, (sh * (zoom - 1)) / 2 + MAX_PAN_Y)) : (sh * (zoom - 1)) / 2;
        var clampedPanX = Math.max(-boundX, Math.min(boundX, rawPanX));
        var clampedPanY = Math.max(-boundY, Math.min(boundY, rawPanY));

        this._field.scale.x = zoom;
        this._field.scale.y = zoom;
        this._field.x = centerX - centerX * zoom + clampedPanX + this._impulseX;
        this._field.y = centerY - centerY * zoom + clampedPanY + this._impulseY;
    };

    // ================================================================
    // Scene_Battle Camera & Transition Hooks
    // ================================================================
    var _BC_Scene_Battle_create = Scene_Battle.prototype.create;
    Scene_Battle.prototype.create = function() {
        _BC_Scene_Battle_create.call(this);
        this._cameraController = new BattleCameraController(this._battleField);
        this._crtTransition = new Sprite_CrtTransition();
        this.addChild(this._crtTransition);
    };

    var _BC_Scene_Battle_start = Scene_Battle.prototype.start;
    Scene_Battle.prototype.start = function() {
        _BC_Scene_Battle_start.call(this);
        if (this._cameraController) {
            this._cameraController.snapTo(getScreenW() * 0.5, getScreenH() * 0.5, IDLE_ZOOM);
        }
        if (BattleManager.setIntroRevealDone) {
            BattleManager.setIntroRevealDone(false);
        }
        if (this._crtTransition) {
            this._crtTransition.startIntro(INTRO_CRT_DURATION);
        }
    };

    var _BC_Scene_Battle_updateStartPhase = Scene_Battle.prototype.updateStartPhase;
    Scene_Battle.prototype.updateStartPhase = function() {
        if (this._crtTransition && this._crtTransition.isBusy()) {
            return;
        }
        if (BattleManager.setIntroRevealDone && !BattleManager.isIntroRevealDone()) {
            BattleManager.setIntroRevealDone(true);
        }
        _BC_Scene_Battle_updateStartPhase.call(this);
    };

    Scene_Battle.prototype._focusOnBattler = function(battler, zoom) {
        var cx = getScreenW() * 0.5;
        var cy = getScreenH() * 0.5;
        if (!battler || !this._spriteFor) return null;
        var sp = this._spriteFor(battler);
        if (!sp) return null;
        var isEnemy = !!(battler.isEnemy && battler.isEnemy());
        return {
            x: sp.x + (isEnemy ? ENEMY_FOCUS_OFFSET_X : ALLY_FOCUS_OFFSET_X),
            y: sp.y + FOCUS_OFFSET_Y,
            zoom: zoom
        };
    };

    Scene_Battle.prototype._computeTurnQueueDesiredFocus = function() {
        var cx = getScreenW() * 0.5;
        var cy = getScreenH() * 0.5;
        var step = this._activeStep;
        var act = this._pendingAction || (step && step.action) || null;
        var stepKind = step && step.kind ? step.kind : '';
        var stepBattler = (step && step.battler) || (act && act.attacker) || this._currentBattler || null;

        if (stepKind === 'action_select_target') {
            if (this._targetAllMode) {
                var firstTarget = this._targetPool && this._targetPool[0];
                var isAllyAll = !!(firstTarget && firstTarget.isActor && firstTarget.isActor());
                return {
                    x: cx + (isAllyAll ? -75 : 75),
                    y: cy + FOCUS_OFFSET_Y,
                    zoom: TARGET_SELECT_ZOOM
                };
            }
            var selectedTarget = this._targetEnemy || (this._targetPool && this._targetPool[this._targetIndex]);
            var selFocus = this._focusOnBattler(selectedTarget, TARGET_SELECT_ZOOM);
            if (selFocus) return selFocus;
            var actorFocus = this._focusOnBattler(stepBattler, ALLY_COMMAND_ZOOM);
            if (actorFocus) return actorFocus;
        }

        if (stepKind === 'counter_attack' || (act && act.source === 'counter')) {
            var counterAttacker = (act && act.attacker) || stepBattler;
            var counterFocus = this._focusOnBattler(counterAttacker, RESOLVE_ACTION_ZOOM);
            if (counterFocus) return counterFocus;
            var counterTarget = (act && (act.target || (act.targets && act.targets[0]))) || null;
            var counterTargetFocus = this._focusOnBattler(counterTarget, RESOLVE_ACTION_ZOOM);
            if (counterTargetFocus) return counterTargetFocus;
        }

        if (act) {
            var target = act.target || (act.targets && act.targets[0]);
            var targetFocus = this._focusOnBattler(target, RESOLVE_ACTION_ZOOM);
            if (targetFocus) return targetFocus;
            var attackerFocus = this._focusOnBattler((act.attacker || stepBattler), RESOLVE_ACTION_ZOOM);
            if (attackerFocus) return attackerFocus;
        }

        if (stepBattler) {
            var isEnemyBattler = !!(stepBattler.isEnemy && stepBattler.isEnemy());
            var turnZoom = isEnemyBattler ? ENEMY_TURN_ZOOM : ALLY_COMMAND_ZOOM;
            var battlerFocus = this._focusOnBattler(stepBattler, turnZoom);
            if (battlerFocus) return battlerFocus;
        }

        return { x: cx, y: cy, zoom: IDLE_ZOOM };
    };

    Scene_Battle.prototype._computeCameraDesiredFocus = function() {
        var cx = getScreenW() * 0.5;
        var cy = getScreenH() * 0.5;
        var phase = this._phase;
        var battler = this._currentBattler;

        if (phase === 'turn_queue') {
            return this._computeTurnQueueDesiredFocus();
        }

        if (phase === 'target_select') {
            if (this._targetAllMode) {
                var isAllyAll = this._aliveEnemies && this._aliveEnemies[0] &&
                    this._aliveEnemies[0].isActor && this._aliveEnemies[0].isActor();
                return {
                    x: cx + (isAllyAll ? -75 : 75),
                    y: cy + FOCUS_OFFSET_Y,
                    zoom: TARGET_SELECT_ZOOM
                };
            }
            if (this._targetEnemy && this._spriteFor) {
                var tsp = this._spriteFor(this._targetEnemy);
                if (tsp) {
                    var isEnemyTarget = this._targetEnemy.isEnemy && this._targetEnemy.isEnemy();
                    return {
                        x: tsp.x + (isEnemyTarget ? ENEMY_FOCUS_OFFSET_X : ALLY_FOCUS_OFFSET_X),
                        y: tsp.y + FOCUS_OFFSET_Y,
                        zoom: TARGET_SELECT_ZOOM
                    };
                }
            }
        }

        if (phase === 'command' && battler && this._spriteFor) {
            var asp = this._spriteFor(battler);
            if (asp) {
                return {
                    x: asp.x + ALLY_FOCUS_OFFSET_X,
                    y: asp.y + FOCUS_OFFSET_Y,
                    zoom: ALLY_COMMAND_ZOOM
                };
            }
        }

        if (phase === 'enemy_turn' && battler && this._spriteFor) {
            var esp = this._spriteFor(battler);
            if (esp) {
                return {
                    x: esp.x + ENEMY_FOCUS_OFFSET_X,
                    y: esp.y + FOCUS_OFFSET_Y,
                    zoom: ENEMY_TURN_ZOOM
                };
            }
        }

        if (phase === 'resolve' && this._pendingAction) {
            var act = this._pendingAction;
            var target = act.target || (act.targets && act.targets[0]);
            if (target && this._spriteFor) {
                var rtsp = this._spriteFor(target);
                if (rtsp) {
                    var targetIsEnemy = target.isEnemy && target.isEnemy();
                    return {
                        x: rtsp.x + (targetIsEnemy ? ENEMY_FOCUS_OFFSET_X : ALLY_FOCUS_OFFSET_X),
                        y: rtsp.y + FOCUS_OFFSET_Y,
                        zoom: RESOLVE_ACTION_ZOOM
                    };
                }
            }
            if (battler && this._spriteFor) {
                var rbsp = this._spriteFor(battler);
                if (rbsp) {
                    var actorIsAlly = battler.isActor && battler.isActor();
                    return {
                        x: rbsp.x + (actorIsAlly ? ALLY_FOCUS_OFFSET_X : ENEMY_FOCUS_OFFSET_X),
                        y: rbsp.y + FOCUS_OFFSET_Y,
                        zoom: RESOLVE_ACTION_ZOOM
                    };
                }
            }
        }

        return { x: cx, y: cy, zoom: IDLE_ZOOM };
    };

    var _BC_Scene_Battle_applyDamage = Scene_Battle.prototype.applyDamage;
    Scene_Battle.prototype.applyDamage = function(attacker, target, damage, style, hitIndex, totalHits, action) {
        _BC_Scene_Battle_applyDamage.call(this, attacker, target, damage, style, hitIndex, totalHits, action);
        if (this._cameraController && damage > 0) {
            var dir = (target && target.isEnemy && target.isEnemy()) ? 1 : -1;
            var mag = (style === 'crit') ? 7.5 : 3.5;
            this._cameraController.addImpulse(dir * mag, (Math.random() - 0.5) * mag * 0.7);
        }
    };

    var _BC_Scene_Battle_endBattle = Scene_Battle.prototype.endBattle;
    Scene_Battle.prototype.endBattle = function(result) {
        var wasEnding = (this._phase === 'end');
        _BC_Scene_Battle_endBattle.call(this, result);
        if (!wasEnding && this._phase === 'end') {
            this._outroTimer = OUTRO_CRT_DURATION + 4;
            if (this._crtTransition) {
                this._crtTransition.startOutro(OUTRO_CRT_DURATION);
            }
        }
    };

    var _BC_Scene_Battle_updateEndPhase = Scene_Battle.prototype.updateEndPhase;
    Scene_Battle.prototype.updateEndPhase = function() {
        if (this._crtTransition && this._crtTransition.isBusy()) {
            return;
        }
        _BC_Scene_Battle_updateEndPhase.call(this);
    };

    var _BC_Scene_Battle_update = Scene_Battle.prototype.update;
    Scene_Battle.prototype.update = function() {
        _BC_Scene_Battle_update.call(this);
        if (this._cameraController) {
            var desired = this._computeCameraDesiredFocus();
            this._cameraController.setTarget(desired.x, desired.y, desired.zoom);
            this._cameraController.update();
        }
    };

    window.Sprite_CrtTransition   = Sprite_CrtTransition;
    window.BattleCameraController = BattleCameraController;
})();