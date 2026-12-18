/*:
 * @plugindesc v1.1.1 Target selection, single/all scope resolution, and floating target cursor controller. Requires BattleEngine.
 * @author
 *
 * @param Cursor Offset Y
 * @desc Vertical offset (px) above target sprite top where the target cursor floats.
 * @default 18
 *
 * @param Cursor Pulse Speed
 * @desc Oscillation speed for the target cursor bobbing animation.
 * @default 0.12
 *
 * @param Cursor Pulse Amplitude
 * @desc Vertical bobbing amplitude (px) for the target cursor.
 * @default 4
 *
 * @help
 * BattleTarget.js (v1.1.1)
 * ========================
 * Owns target selection state, single/all target scoping (enemies & allies),
 * command/submenu target-selection entry points, and the floating target cursor.
 * Place AFTER BattleEngine.js (and BattleUI.js if used) in Plugin Manager.
 */
(function() {
    'use strict';

    var rawParams = PluginManager.parameters('BattleTarget_2');
    var params = (rawParams && Object.keys(rawParams).length > 0)
        ? rawParams
        : PluginManager.parameters('BattleTarget');
    var CURSOR_OFFSET_Y        = Number(params['Cursor Offset Y'] != null ? params['Cursor Offset Y'] : 18);
    var CURSOR_PULSE_SPEED     = Number(params['Cursor Pulse Speed'] || 0.12);
    var CURSOR_PULSE_AMPLITUDE = Number(params['Cursor Pulse Amplitude'] != null ? params['Cursor Pulse Amplitude'] : 4);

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
        if (window.BattleEngine && BattleEngine.getActionScope) {
            return BattleEngine.getActionScope(action, attacker);
        }
        var obj = getActionDatabaseObject(action, attacker);
        return obj ? (obj.scope != null ? obj.scope : 1) : 1;
    }

    function isAllTargetScope(scope) {
        if (window.BattleEngine && BattleEngine.isAllTargetScope) {
            return BattleEngine.isAllTargetScope(scope);
        }
        return scope === 2 || scope === 8 || scope === 10;
    }

    function isAllyTargetScope(scope) {
        if (window.BattleEngine && BattleEngine.isAllyTargetScope) {
            return BattleEngine.isAllyTargetScope(scope);
        }
        return scope === 7 || scope === 8 || scope === 9 || scope === 10 || scope === 11;
    }

    function isDeadAllyScope(scope) {
        return scope === 9 || scope === 10;
    }

    function isSelfScope(scope) {
        return scope === 11;
    }

    function getSkillTpCost(skill) {
        if (window.BattleEngine && BattleEngine.getSkillTpCost) {
            return BattleEngine.getSkillTpCost(skill);
        }
        if (!skill || !skill.note) return 0;
        var m = skill.note.match(/\$lb:([123])/i);
        return m ? Number(m[1]) * 333 : 0;
    }

    function Sprite_TargetCursor() {
        this.initialize.apply(this, arguments);
    }
    Sprite_TargetCursor.prototype = Object.create(Sprite.prototype);
    Sprite_TargetCursor.prototype.constructor = Sprite_TargetCursor;

    Sprite_TargetCursor.prototype.initialize = function() {
        Sprite.prototype.initialize.call(this);
        this.anchor.x = 0.5;
        this.anchor.y = 1.0;
        this.visible = false;
        this._pulseFrame = 0;
        this._subCursors = [];
        this._drawPointerBitmap(this);
    };

    Sprite_TargetCursor.prototype._drawPointerBitmap = function(targetSpr) {
        var w = 24;
        var h = 20;
        var bmp = new Bitmap(w, h);
        var ctx = bmp._context;
        ctx.save();

        ctx.beginPath();
        ctx.moveTo(4, 3);
        ctx.lineTo(20, 3);
        ctx.lineTo(12, 16);
        ctx.closePath();

        ctx.lineWidth = 3;
        ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.9)';
        ctx.stroke();

        var grad = ctx.createLinearGradient(0, 3, 0, 16);
        grad.addColorStop(0, '#fff7b2');
        grad.addColorStop(1, '#ffbe2e');
        ctx.fillStyle = grad;
        ctx.fill();

        ctx.restore();
        bmp._setDirty();
        targetSpr.bitmap = bmp;
    };

    Sprite_TargetCursor.prototype._ensureSubCursorCount = function(needed) {
        while (this._subCursors.length < needed) {
            var sub = new Sprite();
            sub.anchor.x = 0.5;
            sub.anchor.y = 1.0;
            this._drawPointerBitmap(sub);
            this._subCursors.push(sub);
            if (this.parent) {
                this.parent.addChild(sub);
            }
        }
        for (var i = 0; i < this._subCursors.length; i++) {
            var s = this._subCursors[i];
            if (this.parent && s.parent !== this.parent) {
                this.parent.addChild(s);
            }
            s.visible = i < needed;
        }
    };

    Sprite_TargetCursor.prototype.hideAll = function() {
        this.visible = false;
        for (var i = 0; i < this._subCursors.length; i++) {
            this._subCursors[i].visible = false;
        }
    };

    Sprite_TargetCursor.prototype.syncToTargets = function(targets, spriteLookupFn) {
        if (!targets || targets.length === 0 || !spriteLookupFn) {
            this.hideAll();
            return;
        }

        this._pulseFrame++;
        var bobY = Math.sin(this._pulseFrame * CURSOR_PULSE_SPEED) * CURSOR_PULSE_AMPLITUDE;

        var validAnchors = [];
        for (var i = 0; i < targets.length; i++) {
            var sp = spriteLookupFn(targets[i]);
            if (!sp) continue;
            var fh = (sp._frame && sp._frame.height) ? sp._frame.height : 64;
            var scaleY = Math.abs(sp.scale.y || 1);
            var topY = sp.y - fh * scaleY;
            validAnchors.push({
                x: sp.x,
                y: topY - CURSOR_OFFSET_Y + bobY
            });
        }

        if (validAnchors.length === 0) {
            this.hideAll();
            return;
        }

        this.x = validAnchors[0].x;
        this.y = validAnchors[0].y;
        this.visible = true;

        var extraCount = Math.max(0, validAnchors.length - 1);
        this._ensureSubCursorCount(extraCount);
        for (var j = 0; j < extraCount; j++) {
            var sub = this._subCursors[j];
            sub.x = validAnchors[j + 1].x;
            sub.y = validAnchors[j + 1].y;
            sub.visible = true;
        }
    };

    var _BT_Scene_Battle_init = Scene_Battle.prototype.initialize;
    Scene_Battle.prototype.initialize = function() {
        _BT_Scene_Battle_init.call(this);
        this._targetPool = [];
        this._targetIndex = 0;
        this._targetEnemy = null;
        this._targetAllMode = false;
        this._pendingTargetAction = null;
        this._targetReturnSource = 'command';
    };

    var _BT_Scene_Battle_create = Scene_Battle.prototype.create;
    Scene_Battle.prototype.create = function() {
        _BT_Scene_Battle_create.call(this);
        this._targetCursorSprite = new Sprite_TargetCursor();
        this.addChild(this._targetCursorSprite);
    };

    Scene_Battle.prototype._isInTargetSelectionPhase = function() {
        if (this._phase === 'target_select') {
            return true;
        }
        return this._phase === 'turn_queue' &&
            !!(this._activeStep && this._activeStep.kind === 'action_select_target');
    };

    Scene_Battle.prototype._getActiveSelectionBattler = function() {
        if (this._phase === 'turn_queue' && this._activeStep && this._activeStep.battler) {
            return this._activeStep.battler;
        }
        return this._currentBattler;
    };

    var _BT_Scene_Battle_update = Scene_Battle.prototype.update;
    Scene_Battle.prototype.update = function() {
        _BT_Scene_Battle_update.call(this);
        if (this._isInTargetSelectionPhase()) {
            this.updateTargetSelectPhase();
        } else if (this._targetCursorSprite && this._targetCursorSprite.visible) {
            this._targetCursorSprite.hideAll();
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
            SoundManager.playBuzzer();
            if (this._phase === 'turn_queue') {
                this.onTurnQueueTargetCancelled(returnSource || 'command');
            } else if (returnSource === 'submenu' && this._subMenuWindow) {
                this._phase = 'command';
                this._subMenuWindow.open();
                this._subMenuWindow.activate();
            } else if (typeof this.openCommandMenu === 'function') {
                this.openCommandMenu();
            }
            return;
        }
        this._targetInputGuardFrame = (typeof Graphics !== 'undefined') ? Graphics.frameCount : -1;

        var sortedPool = this._sortTargetPoolVisualOrder(rawPool);
        this._pendingTargetAction = actionData;
        this._targetReturnSource = returnSource || 'command';
        this._targetPool = sortedPool;
        this._aliveEnemies = sortedPool;
        this._targetAllMode = isAllTargetScope(scope);
        this._targetIndex = 0;
        this._targetEnemy = sortedPool[0];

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
        this._updateTargetCursor();
    };

    Scene_Battle.prototype._moveTargetCursor = function(delta) {
        if (this._targetAllMode || !this._targetPool || this._targetPool.length <= 1) return;
        var len = this._targetPool.length;
        this._targetIndex = (this._targetIndex + delta + len) % len;
        this._targetEnemy = this._targetPool[this._targetIndex];
        SoundManager.playCursor();
        this._updateTargetCursor();
    };

    Scene_Battle.prototype._updateTargetCursor = function() {
        if (!this._targetCursorSprite) return;
        if (!this._isInTargetSelectionPhase() || !this._targetPool || this._targetPool.length === 0) {
            this._targetCursorSprite.hideAll();
            return;
        }
        var activeTargets = this._targetAllMode
            ? this._targetPool
            : [this._targetPool[this._targetIndex]].filter(Boolean);
        this._targetCursorSprite.syncToTargets(activeTargets, this._spriteFor.bind(this));
    };

    Scene_Battle.prototype.updateTargetSelectPhase = function() {
        this._updateTargetCursor();
        if (typeof Graphics !== 'undefined' && this._targetInputGuardFrame === Graphics.frameCount) {
            return;
        }

        if (Input.isTriggered('cancel') || TouchInput.isCancelled()) {
            this._cancelTargetSelection();
            return;
        }

        if (Input.isRepeated('up') || Input.isRepeated('left')) {
            this._moveTargetCursor(-1);
            return;
        }
        if (Input.isRepeated('down') || Input.isRepeated('right')) {
            this._moveTargetCursor(1);
            return;
        }

        if (TouchInput.isTriggered() && !this._targetAllMode && this._targetPool && this._targetPool.length > 0) {
            var tx = TouchInput.x;
            var ty = TouchInput.y;
            for (var i = 0; i < this._targetPool.length; i++) {
                var sp = this._spriteFor(this._targetPool[i]);
                if (!sp) continue;
                var fw = (sp._frame && sp._frame.width) ? sp._frame.width * Math.abs(sp.scale.x || 1) : 64;
                var fh = (sp._frame && sp._frame.height) ? sp._frame.height * Math.abs(sp.scale.y || 1) : 64;
                var left = sp.x - fw * 0.5 - 12;
                var right = sp.x + fw * 0.5 + 12;
                var top = sp.y - fh - 16;
                var bottom = sp.y + 12;
                if (tx >= left && tx <= right && ty >= top && ty <= bottom) {
                    if (this._targetIndex === i) {
                        this._confirmTargetSelection();
                    } else {
                        this._targetIndex = i;
                        this._targetEnemy = this._targetPool[i];
                        SoundManager.playCursor();
                        this._updateTargetCursor();
                    }
                    return;
                }
            }
        }

        if (Input.isTriggered('ok')) {
            this._confirmTargetSelection();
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
        if (this._activeStep && this._activeStep.kind === 'action_select_target') {
            this._activeStep.menuOpened = false;
        }
        if (returnSource === 'submenu' && this._subMenuWindow && typeof this._openActionSubmenu === 'function') {
            var mode = this._subMenuWindow._mode || 'magic';
            this._openActionSubmenu(mode, this._getActiveSelectionBattler());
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
            : (this._targetAllMode
                ? this._targetPool.slice()
                : [this._targetPool[this._targetIndex]].filter(Boolean));
        this._targetAutoTargets = null;

        if (chosenTargets.length === 0) {
            SoundManager.playBuzzer();
            return;
        }

        if (action.type === 'skill' && action.skillId) {
            var skill = $dataSkills[action.skillId];
            if (!skill) return;
            if (action.tpCost > 0 && $gameParty.groupTp() < action.tpCost) {
                SoundManager.playBuzzer();
                return;
            }
            if (action.mpCost > 0 && actor.mp < action.mpCost) {
                SoundManager.playBuzzer();
                return;
            }
            if (action.tpCost > 0) $gameParty.gainGroupTp(-action.tpCost);
            if (action.mpCost > 0) actor.gainMp(-action.mpCost);
        } else if (action.type === 'item' && action.itemId) {
            var item = $dataItems[action.itemId];
            if (!item || !$gameParty.hasItem(item)) {
                SoundManager.playBuzzer();
                return;
            }
            $gameParty.consumeItem(item);
        }

        SoundManager.playOk();
        action.attacker = actor;
        action.source = action.source || 'action';
        action.targets = chosenTargets;
        action.target = chosenTargets[0];

        if (this._targetCursorSprite) {
            this._targetCursorSprite.hideAll();
        }

        var inTurnQueue = this._phase === 'turn_queue';
        this._pendingTargetAction = null;
        this._targetPool = [];
        this._aliveEnemies = [];
        this._targetEnemy = null;
        this._targetAllMode = false;

        if (inTurnQueue) {
            this.onTurnQueueTargetConfirmed(action);
            return;
        }

        this._pendingAction = action;
        this._actionStarted = false;
        this._hitQueue = [];
        this._phase = 'resolve';
    };

    Scene_Battle.prototype._cancelTargetSelection = function() {
        SoundManager.playCancel();
        if (this._targetCursorSprite) {
            this._targetCursorSprite.hideAll();
        }
        var returnSource = this._targetReturnSource || 'command';
        var inTurnQueue = this._phase === 'turn_queue';
        this._pendingTargetAction = null;
        this._targetPool = [];
        this._aliveEnemies = [];
        this._targetEnemy = null;
        this._targetAllMode = false;

        if (inTurnQueue) {
            this.onTurnQueueTargetCancelled(returnSource);
            return;
        }

        if (returnSource === 'submenu' && this._subMenuWindow) {
            this._phase = 'command';
            this._subMenuWindow.open();
            this._subMenuWindow.activate();
        } else {
            this._phase = 'command';
            if (typeof this.openCommandMenu === 'function') {
                this.openCommandMenu();
            } else if (this._commandWindow) {
                this._commandWindow.open();
                this._commandWindow.activate();
            }
        }
    };

    Scene_Battle.prototype.onCommandAttack = function() {
        var actor = this._getActiveSelectionBattler();
        if (!actor) return;
        this._beginTargetSelection({ type: 'attack' }, 'command');
    };

    Scene_Battle.prototype.onMagicSkillSelected = function(skillId) {
        var skill = $dataSkills[skillId];
        var actor = this._getActiveSelectionBattler();
        if (!skill || !actor) return;
        var mpCost = skill.mpCost || 0;
        var tpCost = getSkillTpCost(skill);
        if (actor.mp < mpCost || $gameParty.groupTp() < tpCost) {
            SoundManager.playBuzzer();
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
            SoundManager.playBuzzer();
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
            SoundManager.playBuzzer();
            return;
        }
        this._beginTargetSelection({
            type: 'item',
            itemId: itemId
        }, 'submenu');
    };

    window.Sprite_TargetCursor = Sprite_TargetCursor;
})();