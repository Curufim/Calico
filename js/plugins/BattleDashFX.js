/*:
 * @plugindesc v2.5 Ally melee dash-to-target; default attacks stay visible and hold attack row, other melee fades. Requires BattleEngine.
 * @author
 *
 * @help
 * BattleDashFX.js (v2.5)
 * ======================
 * Handles ally melee presentation (skills tagged $melee): smooth dash
 * toward target stopping X pixels away, trailing afterimage echoes,
 * action/animation/damage trigger on arrival, and return dash using
 * BattleSprite's 'dashing' state flipped toward formation.
 * Default attack only (basic command incl. relic $attack swap,
 * party counters, confusion-forced attack) never fades: at arrival
 * BattleSprite row 11 'attack' starts with database/preset action,
 * loops only if that action outlasts one loop, finishes the
 * current loop, then returns. Echoes run continuously through
 * outbound dash, attack hold, and return dash. Missing row 11
 * loops 'dashing'.
 * Non-default ally $melee skills retain distance fade/invisible goal.
 * All-target default attacks dash/attack once at one primary target.
 * Enemy troop $melee actions do not use
 * BattleDashFX movement; BattleSprite plays their dashing row once in
 * place. Ranged skills/attacks default to ranged (no dash FX). Items use
 * their own animation.
 * Hit-stop stays in BattleEngine.js. A faint dust_puff burst marks
 * outbound dash start only; $nodust in the skill/item note opts out.
 */
(function() {
    'use strict';

    // m9: load-order guard. Without BattleEngine (Sprite_BattlerSV /
    // Scene_Battle._resetActionState), captures would bind stock
    // methods and dash calls would TypeError mid-battle. Fail loud
    // at load with the required order instead.
    if (!window.BattleEngine || !window.Sprite_BattlerSV ||
            typeof Scene_Battle === 'undefined' ||
            typeof Scene_Battle.prototype._resetActionState !== 'function') {
        console.error('[BattleDashFX] Requires BattleEngine loaded ' +
            'before BattleDashFX; plugin disabled.');
        return;
    }

    function validateRequiredDependencies() {
        var errors = [];
        if (!window.DoctrineCore ||
                !window.DoctrineCore.anchor ||
                typeof window.DoctrineCore.anchor.battlerBounds !== 'function') {
            errors.push('DoctrineCore.anchor.battlerBounds is unavailable');
        }
        if (!window.ParticlePresets ||
                typeof window.ParticlePresets.spawn !== 'function') {
            errors.push('ParticlePresets.spawn is unavailable');
        }
        if (errors.length > 0) {
            throw new Error(
                '[BattleDashFX] Required dependencies failed:\n- ' +
                errors.join('\n- ')
            );
        }
    }

    // ================================================================
    // Customization — Dash Distance, Speed, Fade & Afterimage Echoes
    // ================================================================
    var DASH_STOP_DISTANCE       = 70;      // Stop X pixels away from target sprite
    var DASH_STOP_OFFSET_Y       = 0;       // Optional vertical offset at stop point
    var DASH_OUT_FRAMES          = 48;      //36 Smooth, unhurried outbound dash duration (frames)
    var DASH_RETURN_FRAMES       = 36;      //24 Smooth, unhurried return dash duration (frames)

    var DASH_ECHO_MAX_COUNT      = 4;
    var DASH_ECHO_STEP_FRAMES    = 3;
    var DASH_ECHO_BASE_OPACITY   = 200;
    var DASH_ECHO_TINT_COLOR     = '#9fd2fb';

    var _dashEchoTintCache = {};
    function getDashEchoBitmap(srcBmp, frameRect, tintHex) {
        if (!srcBmp || typeof srcBmp.isReady !== 'function' || !srcBmp.isReady() || !frameRect || frameRect.width <= 0 || frameRect.height <= 0) {
            return null;
        }
        var fw = Math.max(1, Math.round(frameRect.width));
        var fh = Math.max(1, Math.round(frameRect.height));
        var sx = Math.max(0, Math.floor(frameRect.x));
        var sy = Math.max(0, Math.floor(frameRect.y));
        var key = (srcBmp._url || (srcBmp._canvas && srcBmp._canvas.toDataURL().slice(0, 48)) || 'bmp') +
            '|' + sx + ',' + sy + ',' + fw + 'x' + fh + '|' + tintHex;
        if (_dashEchoTintCache[key]) return _dashEchoTintCache[key];

        var bmp = new Bitmap(fw, fh);
        var ctx = bmp._context;
        ctx.drawImage(srcBmp._canvas, sx, sy, fw, fh, 0, 0, fw, fh);
        try {
            ctx.globalCompositeOperation = 'source-atop';
            ctx.fillStyle = tintHex || DASH_ECHO_TINT_COLOR;
            ctx.globalAlpha = 0.45;
            ctx.fillRect(0, 0, fw, fh);
            ctx.globalAlpha = 1.0;
            ctx.globalCompositeOperation = 'source-over';
        } catch (e) {
            // Fallback to raw frame copy if canvas operation fails
        }
        bmp._setDirty();
        // m4: bound echo bitmap cache (frame rects are few).
        var echoKeys = Object.keys(_dashEchoTintCache);
        if (echoKeys.length >= 64) {
            delete _dashEchoTintCache[echoKeys[0]];
        }
        _dashEchoTintCache[key] = bmp;
        return bmp;
    }

    function _getActionSkillObject(action, attacker) {
        if (!action || typeof $dataSkills === 'undefined') return null;
        if (action.type === 'item') return null;
        if (action.type === 'skill' && action.skillId) {
            return $dataSkills[action.skillId] || null;
        }
        if (action.type === 'attack') {
            var atkSkillId = (attacker && attacker.attackSkillId) ? attacker.attackSkillId() : 1;
            return $dataSkills[atkSkillId] || null;
        }
        return null;
    }

    function _actionNote(action, attacker) {
        var obj = _getActionSkillObject(action, attacker);
        if (!obj && action && action.type === 'item' &&
                typeof $dataItems !== 'undefined') {
            obj = $dataItems[action.itemId] || null;
        }
        return (obj && obj.note) ? String(obj.note) : '';
    }

    function _spawnDashStartDust(action, attacker, actorSpr, goal) {
        if (!window.ParticlePresets ||
                typeof ParticlePresets.spawn !== 'function') return;
        if (/\$nodust\b/i.test(_actionNote(action, attacker))) return;
        var dx = goal.x - actorSpr._targetX;
        var dy = goal.y - actorSpr._targetY;
        var dist = Math.sqrt(dx * dx + dy * dy);
        if (dist <= 0.001) return;
        var dirX = dx / dist, dirY = dy / dist;
        // Visible body inside the commonly 128x128 frame sets
        // dust width/height/origin; frame size alone overstates it.
        var b = window.DoctrineCore && DoctrineCore.anchor ?
            DoctrineCore.anchor.battlerBounds(actorSpr) : null;
        var bodyW = b ? b.width : 72;
        var bodyH = b ? b.height : 96;
        var bandH = Math.max(28, Math.min(54, bodyH * 0.38));
        var vxA = -dirX * 0.35, vxB = -dirX * 1.25;
        var vyBase = -dirY * 0.22;
        ParticlePresets.spawn('dust_puff',
            b ? b.centerX : actorSpr._targetX,
            (b ? b.feetY : actorSpr._targetY) - bodyH * 0.20, {
                space:'screen', audio:false,
                width:Math.max(34, Math.min(62, bodyW * 0.72)),
                height:bandH,
                vxMin:Math.min(vxA, vxB), vxMax:Math.max(vxA, vxB),
                vyMin:vyBase + 0.04, vyMax:vyBase + 0.30
            });
    }

    // Defaults to ranged ($ranged) when neither tag is present.
    // Items never use BattleDashFX.
    function _isAllyMeleeDashAction(action, attacker) {
        if (!action || !attacker) return false;
        if (!attacker.isActor || !attacker.isActor()) return false;
        if (action.type !== 'attack' && action.type !== 'skill') return false;

        var skill = _getActionSkillObject(action, attacker);
        var note = (skill && skill.note) ? String(skill.note) : '';
        var hasMelee = /\$melee\b/i.test(note);
        var hasRanged = /\$ranged\b/i.test(note);

        if (hasRanged && !hasMelee) return false;
        return hasMelee;
    }

    // Visible attack-row scope is deliberately narrower than
    // BattleDashFX itself: default command (basicAttack, incl.
    // relic-swapped skill), party counter, confusion-forced
    // type:'attack'. Ordinary $melee skills keep legacy fade.
    function _isDefaultMeleeAttackAction(action, attacker) {
        if (!_isAllyMeleeDashAction(action, attacker)) return false;
        return !!(action.basicAttack || action.source === 'counter' ||
            action.type === 'attack');
    }

    function _resolveDashAttacker(scene, action) {
        if (action && action.attacker) return action.attacker;
        if (scene && scene._phase === 'turn_queue' && scene._activeStep && scene._activeStep.battler) {
            return scene._activeStep.battler;
        }
        return scene ? scene._currentBattler : null;
    }

    function _easeInOutSine(t) {
        var c = t < 0 ? 0 : (t > 1 ? 1 : t);
        return -(Math.cos(Math.PI * c) - 1) / 2;
    }

    function _computeStopGoal(actorSpr, targetSpr) {
        var startX = actorSpr._targetX;
        var startY = actorSpr._targetY;
        if (!targetSpr) {
            return { x: startX + 140, y: startY };
        }
        var dx = targetSpr.x - startX;
        var dy = targetSpr.y - startY;
        var dist = Math.sqrt((dx)*(dx)+(dy)*(dy));
        var stopDist = Math.max(0, DASH_STOP_DISTANCE);

        if (dist <= stopDist || dist === 0) {
            return {
                x: startX,
                y: startY + DASH_STOP_OFFSET_Y
            };
        }

        var ratio = (dist - stopDist) / dist;
        return {
            x: startX + dx * ratio,
            y: startY + dy * ratio + DASH_STOP_OFFSET_Y
        };
    }

    // ================================================================
    // Sprite_BattlerSV Dash & Afterimage Methods
    // ================================================================
    var BattlerSV = window.Sprite_BattlerSV;
    if (BattlerSV && BattlerSV.prototype) {
        var _BDF_Sprite_BattlerSV_init = BattlerSV.prototype.initialize;
        BattlerSV.prototype.initialize = function(battler, isEnemy) {
            if (typeof _BDF_Sprite_BattlerSV_init === 'function') {
                _BDF_Sprite_BattlerSV_init.call(this, battler, isEnemy);
            }
            this._dashPhase = null;
            this._dashTimer = 0;
            this._dashDuration = 0;
            this._dashStartX = 0;
            this._dashStartY = 0;
            this._dashGoalX = 0;
            this._dashGoalY = 0;
            this._dashFadeAlpha = 255;
            this._dashFlipActive = false;
            this._dashVisibleAttack = false;
            this._dashEchoSprites = [];
            this._dashHistory = [];
            this._dashEchoFrameTick = 0;
        };

        BattlerSV.prototype._ensureDashEchoSprites = function() {
            if (!this.parent) return;
            if (this._dashEchoSprites.length > 0 && this._dashEchoSprites[0].parent === this.parent) {
                return;
            }
            this._clearDashEchoSprites();
            var myIdx = this.parent.children.indexOf(this);
            for (var i = 0; i < DASH_ECHO_MAX_COUNT; i++) {
                var echo = new Sprite();
                echo.anchor.x = this.anchor.x;
                echo.anchor.y = this.anchor.y;
                echo.visible = false;
                echo.opacity = 0;
                if (myIdx >= 0) {
                    this.parent.addChildAt(echo, myIdx);
                } else {
                    this.parent.addChild(echo);
                }
                this._dashEchoSprites.push(echo);
            }
        };

        BattlerSV.prototype._clearDashEchoSprites = function() {
            for (var i = 0; i < this._dashEchoSprites.length; i++) {
                var e = this._dashEchoSprites[i];
                if (e && e.parent) {
                    e.parent.removeChild(e);
                }
            }
            this._dashEchoSprites = [];
            this._dashHistory = [];
            this._dashEchoFrameTick = 0;
        };

        BattlerSV.prototype.startBasicAttackDashOut = function(goalX, goalY, frames, visibleAttack) {
            this._dashPhase = 'dash_out';
            this._dashTimer = 0;
            this._dashDuration = Math.max(1, frames || DASH_OUT_FRAMES);
            this._dashStartX = this._targetX;
            this._dashStartY = this._targetY;
            this._dashGoalX = (goalX != null) ? goalX : this._targetX;
            this._dashGoalY = (goalY != null) ? goalY : this._targetY;
            this._dashOffsetX = 0;
            this._dashOffsetY = 0;
            this._dashFadeAlpha = 255;
            this._dashFlipActive = false;
            this._dashVisibleAttack = !!visibleAttack;
            this._clearDashEchoSprites();
            if (typeof this.playState === 'function') {
                this.playState('dashing');
            }
        };

        BattlerSV.prototype.setBasicAttackAtGoal = function(goalX, goalY, visibleAttack) {
            this._dashPhase = 'at_goal';
            this._dashTimer = 0;
            this._dashDuration = 0;
            this._dashGoalX = (goalX != null) ? goalX : this._targetX;
            this._dashGoalY = (goalY != null) ? goalY : this._targetY;
            this._dashOffsetX = this._dashGoalX - this._targetX;
            this._dashOffsetY = this._dashGoalY - this._targetY;
            this._dashVisibleAttack = !!visibleAttack;
            this._dashFadeAlpha = this._dashVisibleAttack ? 255 : 0;
            this._dashFlipActive = false;
            if (this._dashVisibleAttack) {
                // Echoes continue through the attack hold; the
                // outbound snapshots fade naturally while new
                // attack-frame snapshots replace them.
                this.opacity = 255;
                this.visible = true;
                if (typeof this.startAttackAnimation === 'function') {
                    this.startAttackAnimation();
                }
            }
        };

        BattlerSV.prototype.startBasicAttackDashReturn = function(frames, returnX, returnY) {
            this._dashPhase = 'dash_return';
            this._dashTimer = 0;
            this._dashDuration = Math.max(1, frames || DASH_RETURN_FRAMES);
            this._dashStartX = this._targetX + (this._dashOffsetX || 0);
            this._dashStartY = this._targetY + (this._dashOffsetY || 0);
            this._dashGoalX = (returnX != null) ? returnX : this._targetX;
            this._dashGoalY = (returnY != null) ? returnY : this._targetY;
            this._dashFadeAlpha = 255;
            this._dashFlipActive = true;
            if (typeof this.stopAttackAnimation === 'function') {
                this.stopAttackAnimation();
            }
            // Keep attack-hold echoes alive into return travel;
            // return snapshots replace them on the same cadence.
            if (typeof this.playState === 'function') {
                this._oneShotPlaying = false;
                this.playState('dashing');
            }
        };

        BattlerSV.prototype.cancelBasicAttackAnim = function() {
            var wasDashActive = !!(this._dashPhase ||
                this._attackAnimActive || this._dashVisibleAttack);
            var deathVisualActive = !!(
                (typeof this._isDeathVisualActive === 'function' &&
                    this._isDeathVisualActive()) ||
                this._pendingShatter || this._allyDeathHold ||
                this._deathRowComplete ||
                (this._battler && this._battler.isDead &&
                    this._battler.isDead()));
            this._dashPhase = null;
            this._dashTimer = 0;
            this._dashDuration = 0;
            this._dashOffsetX = 0;
            this._dashOffsetY = 0;
            this._dashFadeAlpha = 255;
            this._dashFlipActive = false;
            this._dashVisibleAttack = false;
            this._clearDashEchoSprites();

            // _resetActionState calls this for every battler at
            // turn end. It must only cancel an actual dash/attack;
            // resetting every sprite truncated hit/crit rows and
            // restarted/froze the dead row at frame 0.
            if (deathVisualActive) {
                this._attackAnimActive = false;
                this._attackAnimState = null;
                return;
            }
            if (!wasDashActive) return;
            if (typeof this.stopAttackAnimation === 'function') {
                this.stopAttackAnimation();
            }
            if (typeof this.playState === 'function') {
                this._oneShotPlaying = false;
                this._persistentState = typeof this.determinePersistentState ===
                    'function' ? this.determinePersistentState() :
                    (this._persistentState || 'idle');
                this._currentState = this._persistentState;
                this._spritePattern = 0;
                this._spriteTimer = 0;
                this._frozen = false;
                this.playState(this._currentState);
            }
        };

        BattlerSV.prototype._updateDashFx = function() {
            var dashDone = false;
            var goalOffX = this._dashGoalX - this._targetX;
            var goalOffY = this._dashGoalY - this._targetY;
            var totalTravel = Math.sqrt((goalOffX)*(goalOffX)+(goalOffY)*(goalOffY));
            var halfDist = totalTravel * 0.5;

            if (this._dashPhase === 'dash_out') {
                var pOut = Math.min(1, this._dashTimer / Math.max(1, this._dashDuration));
                var easedOut = _easeInOutSine(pOut);

                this._dashOffsetX = goalOffX * easedOut;
                this._dashOffsetY = goalOffY * easedOut;

                var traveled = Math.sqrt((this._dashOffsetX)*(this._dashOffsetX)+(this._dashOffsetY)*(this._dashOffsetY));
                if (totalTravel <= 0.001) {
                    this._dashFadeAlpha = Math.round(255 * (1 - easedOut));
                } else if (traveled <= halfDist) {
                    this._dashFadeAlpha = 255;
                } else {
                    var fadeSpan = Math.max(0.001, totalTravel - halfDist);
                    var fadeRatio = Math.max(0, Math.min(1, (traveled - halfDist) / fadeSpan));
                    this._dashFadeAlpha = Math.round(255 * (1 - fadeRatio));
                }
                this._dashFlipActive = false;
                if (this._dashTimer >= this._dashDuration) {
                    this._dashOffsetX = goalOffX;
                    this._dashOffsetY = goalOffY;
                    this._dashFadeAlpha = 0;
                    this._dashPhase = 'at_goal';
                }
            } else if (this._dashPhase === 'at_goal') {
                this._dashOffsetX = goalOffX;
                this._dashOffsetY = goalOffY;
                this._dashFadeAlpha = 0;
            } else if (this._dashPhase === 'dash_return') {
                var pRet = Math.min(1, this._dashTimer / Math.max(1, this._dashDuration));
                var easedRet = _easeInOutSine(pRet);

                var fromOffX = this._dashStartX - this._dashGoalX;
                var fromOffY = this._dashStartY - this._dashGoalY;
                this._dashOffsetX = fromOffX * (1 - easedRet);
                this._dashOffsetY = fromOffY * (1 - easedRet);
                this._dashFadeAlpha = 255;

                if (this._dashTimer >= this._dashDuration) {
                    this._dashPhase = null;
                    this._dashOffsetX = 0;
                    this._dashOffsetY = 0;
                    this._dashFadeAlpha = 255;
                    this._dashFlipActive = false;
                    this._dashVisibleAttack = false;
                    dashDone = true;
                }
            } else {
                this._dashOffsetX = 0;
                this._dashOffsetY = 0;
                this._dashFadeAlpha = 255;
                this._dashFlipActive = false;
            }

            if (this._dashVisibleAttack) {
                this._dashFadeAlpha = 255;
            }
            return dashDone;
        };

        BattlerSV.prototype._updateDashEchoes = function(curX, curY) {
            var isMovingDash = (this._dashPhase === 'dash_out' || this._dashPhase === 'dash_return');
            var isAttackHold = (this._dashPhase === 'at_goal' &&
                this._dashVisibleAttack);
            var echoesActive = isMovingDash || isAttackHold;
            var actorOpacityFactor = (this.opacity != null) ? (this.opacity / 255) : 1;
            var distFromOrigin = Math.sqrt((curX - this._targetX)*(curX - this._targetX)+(curY - this._targetY)*(curY - this._targetY));
            var farEnough = isAttackHold || distFromOrigin > 8;

            if (!this._dashEchoSprites || this._dashEchoSprites.length === 0) {
                if (echoesActive && actorOpacityFactor > 0.03 && farEnough) {
                    this._ensureDashEchoSprites();
                } else {
                    return;
                }
            }

            this._dashEchoFrameTick++;
            if (echoesActive && actorOpacityFactor > 0.03 && farEnough &&
                this._dashEchoFrameTick % Math.max(1, DASH_ECHO_STEP_FRAMES) === 0) {
                var srcBmp = this._usePlaceholder ? this._placeholderBitmap : this.bitmap;
                var echoBmp = getDashEchoBitmap(srcBmp, this._frame, DASH_ECHO_TINT_COLOR);
                if (echoBmp) {
                    var targetEcho = null;
                    var oldestAge = -1;
                    for (var i = 0; i < this._dashEchoSprites.length; i++) {
                        var cand = this._dashEchoSprites[i];
                        if (!cand._snap) {
                            targetEcho = cand;
                            break;
                        }
                        if (cand._snap.age > oldestAge) {
                            oldestAge = cand._snap.age;
                            targetEcho = cand;
                        }
                    }
                    if (targetEcho) {
                        targetEcho._snap = {
                            x: curX,
                            y: curY,
                            scaleX: this.scale.x,
                            scaleY: this.scale.y,
                            bitmap: echoBmp,
                            age: 0,
                            spawnOpacity: actorOpacityFactor
                        };
                    }
                }
            }

            var maxEchoAge = Math.max(1, DASH_ECHO_MAX_COUNT * Math.max(1, DASH_ECHO_STEP_FRAMES));
            var anyVisible = false;

            for (var eIdx = 0; eIdx < this._dashEchoSprites.length; eIdx++) {
                var eSpr = this._dashEchoSprites[eIdx];
                var snap = eSpr._snap;
                if (!snap || !snap.bitmap) {
                    eSpr.visible = false;
                    eSpr.opacity = 0;
                    continue;
                }

                snap.age++;
                if (snap.age >= maxEchoAge) {
                    eSpr._snap = null;
                    eSpr.visible = false;
                    eSpr.opacity = 0;
                    continue;
                }

                var lifeRatio = 1 - (snap.age / maxEchoAge);
                var fade = lifeRatio * (snap.spawnOpacity != null ? snap.spawnOpacity : 1);
                var outOpacity = Math.round(DASH_ECHO_BASE_OPACITY * fade);

                if (outOpacity <= 2) {
                    eSpr.visible = false;
                    eSpr.opacity = 0;
                } else {
                    eSpr.bitmap = snap.bitmap;
                    eSpr.x = snap.x;
                    eSpr.y = snap.y;
                    eSpr.scale.x = snap.scaleX;
                    eSpr.scale.y = snap.scaleY;
                    eSpr.visible = true;
                    eSpr.opacity = Math.max(0, Math.min(255, outOpacity));
                    anyVisible = true;
                }
            }

            if (!echoesActive && !anyVisible) {
                this._clearDashEchoSprites();
            }
        };
    }

    // ================================================================
    // Scene_Battle Melee Dash Integration
    // ================================================================
    var _BDF_Scene_Battle_create = Scene_Battle.prototype.create;
    Scene_Battle.prototype.create = function() {
        validateRequiredDependencies();
        if (typeof _BDF_Scene_Battle_create === 'function') {
            _BDF_Scene_Battle_create.call(this);
        }
    };

    var _BDF_Scene_Battle_resetActionState = Scene_Battle.prototype._resetActionState;
    Scene_Battle.prototype._resetActionState = function() {
        if (typeof _BDF_Scene_Battle_resetActionState === 'function') {
            _BDF_Scene_Battle_resetActionState.call(this);
        }
        this._basicDashState = null;
        if (this._battlerSprites) {
            for (var i = 0; i < this._battlerSprites.length; i++) {
                if (this._battlerSprites[i] && this._battlerSprites[i].cancelBasicAttackAnim) {
                    this._battlerSprites[i].cancelBasicAttackAnim();
                }
            }
        }
    };

    Scene_Battle.prototype._updateDashResolve = function(completeAction) {
        var action = this._pendingAction ||
            (this._activeStep && this._activeStep.action);
        var attacker = _resolveDashAttacker(this, action);
        var st = this._basicDashState;

        if (st && st.phase === 'dash_return') {
            var actorSpr = st.actorSpr;
            if (!actorSpr) {
                this._basicDashState = null;
                return false;
            }
            st.timer++;
            actorSpr._dashTimer = st.timer;
            if (st.timer >= DASH_RETURN_FRAMES) {
                st.phase = 'done';
                actorSpr.cancelBasicAttackAnim();
            }
            return true;
        }

        if (st && st.phase === 'done') {
            this._resolveTimer = 0;
            this._multiHitElapsedFrames = 0;
            return false;
        }

        if (!_isAllyMeleeDashAction(action, attacker)) {
            return false;
        }

        var actorSpr = this._spriteFor ? this._spriteFor(attacker) : null;
        if (!actorSpr) {
            return false;
        }

        var primaryTarget = null;
        if (action.targets && action.targets.length > 0) {
            // All-target: one dash/attack at one valid primary.
            for (var ti = 0; ti < action.targets.length; ti++) {
                var cand = action.targets[ti];
                if (cand && (!cand.hasFled || !cand.hasFled())) {
                    primaryTarget = cand;
                    break;
                }
            }
            if (!primaryTarget) primaryTarget = action.targets[0];
        } else {
            primaryTarget = action.target ||
                (this._autoPickTarget ? this._autoPickTarget(attacker, action) : null);
        }
        var targetSpr = (primaryTarget && this._spriteFor) ? this._spriteFor(primaryTarget) : null;

        if (!this._basicDashState) {
            var goal = _computeStopGoal(actorSpr, targetSpr);
            this._basicDashState = {
                phase: 'dash_out',
                timer: 0,
                actionTriggered: false,
                actionComplete: false,
                visibleAttack: _isDefaultMeleeAttackAction(action, attacker),
                attackLoopFrames: (typeof actorSpr.attackDurationFrames === 'function')
                    ? actorSpr.attackDurationFrames() : 144,
                goalX: goal.x,
                goalY: goal.y,
                actorSpr: actorSpr
            };
            this._actionStarted = true;
            this._multiHitElapsedFrames = 0;
            this._hitQueue = [];
            _spawnDashStartDust(action, attacker, actorSpr, goal);
            actorSpr.startBasicAttackDashOut(goal.x, goal.y, DASH_OUT_FRAMES, this._basicDashState.visibleAttack);
            return true;
        }

        st.timer++;
        actorSpr._dashTimer = st.timer;
        var goal = { x: st.goalX, y: st.goalY };

        if (st.phase === 'dash_out') {
            if (st.timer >= DASH_OUT_FRAMES) {
                st.phase = 'action_wait';
                st.timer = 0;
                actorSpr.setBasicAttackAtGoal(goal.x, goal.y, st.visibleAttack);
                if (!st.actionTriggered) {
                    st.actionTriggered = true;
                    this._beginAction(action);
                }
            }
            return true;
        }

        if (st.phase === 'action_wait') {
            if (completeAction) st.actionComplete = true;
            if (!st.actionComplete) return false;
            if (st.visibleAttack) {
                var loopFrames = Math.max(1, st.attackLoopFrames || 144);
                var actionFrames = Math.max(0,
                    Number(action && action._presentationDurationFrames) || 0);
                // Play once by default. If database/preset action
                // is shorter, wait for loop end; if longer, loop
                // and finish current loop. Multihit never restarts.
                var requiredFrames = Math.max(loopFrames,
                    Math.ceil(actionFrames / loopFrames) * loopFrames);
                if (st.timer < requiredFrames) return true;
            }
            st.phase = 'dash_return';
            st.timer = 0;
            actorSpr.startBasicAttackDashReturn(
                DASH_RETURN_FRAMES,
                actorSpr._targetX,
                actorSpr._targetY
            );
            return true;
        }

        return false;
    };
})();