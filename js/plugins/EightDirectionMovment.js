/*:
 * @plugindesc Enables smooth 8-direction (diagonal) movement for the player.
 * @author AI Collaborator
 *
 * @param EnableCardinalFallback
 * @type boolean
 * @text Cardinal Fallback
 * @desc When a diagonal is blocked, slide along an open cardinal direction if possible.
 * @default true
 *
 * @param DiagonalFacing
 * @type select
 * @option vertical
 * @option horizontal
 * @text Diagonal Facing Row
 * @desc Which sprite row to use when walking diagonally: "vertical" (down/up) or "horizontal" (left/right).
 * @default vertical
 *
 * @help
 * ============================================================================
 * Eight Direction Movement (RPG Maker MV)
 * ============================================================================
 * Allows the player to move diagonally using combined arrow/WASD keys or
 * numpad diagonals (1, 3, 7, 9).
 *
 * Parameters:
 * - EnableCardinalFallback: If true and a diagonal tile is blocked, the player
 *   will try sliding along a single open cardinal direction instead of stalling.
 * - DiagonalFacing: Choose "vertical" (row 0 = down, row 3 = up) or
 *   "horizontal" (row 1 = left, row 2 = right) for diagonal sprites.
 *
 * Note:
 * - Keep the plugin filename as EightDirectionMovement.js.
 * - Event conditional branches that check exact 4-way facing (2/4/6/8) may
 *   not match while the player is facing a diagonal (1/3/7/9).
 * ============================================================================
 */

(function() {
    'use strict';

    // File is EightDirectionMovment.js; accept both parameter names.
    var params = PluginManager.parameters('EightDirectionMovment');
    if (!params || Object.keys(params).length === 0) {
        params = PluginManager.parameters('EightDirectionMovement');
    }
    var fallbackEnabled = String(params['EnableCardinalFallback'] !== undefined ? params['EnableCardinalFallback'] : 'true').toLowerCase() === 'true';
    var facingMode = String(params['DiagonalFacing'] || 'vertical').toLowerCase();
    var diagonalFactor = Number(params['Diagonal Speed Factor']);
    if (isNaN(diagonalFactor) || diagonalFactor <= 0 || diagonalFactor > 1) {
        diagonalFactor = 0.7071;
    }

    // Map numpad diagonal codes to [horizontalDir, verticalDir]
    var DIAGONAL_PARTS = {
        1: [4, 2], // Down-Left
        3: [6, 2], // Down-Right
        7: [4, 8], // Up-Left
        9: [6, 8]  // Up-Right
    };

    function isDiagonal(d) {
        return !!DIAGONAL_PARTS[d];
    }

    //-------------------------------------------------------------------------
    // Game_Player: 8-way input & optional wall-sliding fallback
    //-------------------------------------------------------------------------
    Game_Player.prototype.getInputDirection = function() {
        return Input.dir8;
    };

    var _Game_Player_moveByInput = Game_Player.prototype.moveByInput;
    Game_Player.prototype.moveByInput = function() {
        if (!this.isMoving() && this.canMove()) {
            var direction = this.getInputDirection();
            if (direction > 0) {
                $gameTemp.clearDestination();

                if (isDiagonal(direction)) {
                    var parts = DIAGONAL_PARTS[direction];
                    var horz = parts[0];
                    var vert = parts[1];

                    if (this.canPassDiagonally(this._x, this._y, horz, vert)) {
                        this.moveDiagonally(horz, vert);
                        return;
                    }

                    if (fallbackEnabled) {
                        // Prefer vertical slide first, then horizontal, matching top-down feel
                        if (this.canPass(this._x, this._y, vert)) {
                            this.moveStraight(vert);
                            return;
                        }
                        if (this.canPass(this._x, this._y, horz)) {
                            this.moveStraight(horz);
                            return;
                        }
                    }

                    // Turn toward the attempted diagonal even when blocked
                    this.setDirection(direction);
                    return;
                }

                this.moveStraight(direction);
                return;
            }
        }

        // Preserve touch/mouse click-to-move when no directional key is held
        if ($gameTemp.isDestinationValid() && !this.isMoving() && this.canMove()) {
            _Game_Player_moveByInput.call(this);
        }
    };

    // Diagonal speed normalization: stock updateMove advances both axes
    // at full distancePerFrame (~41% faster diagonally).
    var _GCB_distancePerFrame = Game_CharacterBase.prototype.distancePerFrame;
    function normalizedDistancePerFrame() {
        var base = _GCB_distancePerFrame.call(this);
        if (this._realX !== this._x && this._realY !== this._y) {
            return base * diagonalFactor;
        }
        return base;
    }
    Game_Player.prototype.distancePerFrame = normalizedDistancePerFrame;
    if (typeof Game_Follower !== 'undefined') {
        Game_Follower.prototype.distancePerFrame = normalizedDistancePerFrame;
    }

    // C9: front-tile interaction while facing diagonally. Stock
    // roundX/YWithDirection ignore diagonal dirs (front tile = own tile).
    // Try the diagonal tile, then vertical, then horizontal component,
    // with counter pass-through on each.
    Game_Player.prototype.checkEventTriggerThere = function(triggers) {
        if (!this.canStartLocalEvents()) return;
        var direction = this.direction();
        if (!isDiagonal(direction)) {
            var x2 = $gameMap.roundXWithDirection(this.x, direction);
            var y2 = $gameMap.roundYWithDirection(this.y, direction);
            this.startMapEvent(x2, y2, triggers, true);
            if (!$gameMap.isAnyEventStarting() && $gameMap.isCounter(x2, y2)) {
                var x3 = $gameMap.roundXWithDirection(x2, direction);
                var y3 = $gameMap.roundYWithDirection(y2, direction);
                this.startMapEvent(x3, y3, triggers, true);
            }
            return;
        }
        var parts = DIAGONAL_PARTS[direction];
        var horz = parts[0];
        var vert = parts[1];
        var dx = horz === 6 ? 1 : -1;
        var dy = vert === 2 ? 1 : -1;
        var candidates = [
            [$gameMap.roundX(this.x + dx), $gameMap.roundY(this.y + dy)],
            [this.x, $gameMap.roundY(this.y + dy)],
            [$gameMap.roundX(this.x + dx), this.y]
        ];
        for (var i = 0; i < candidates.length; i++) {
            var cx = candidates[i][0];
            var cy = candidates[i][1];
            this.startMapEvent(cx, cy, triggers, true);
            if ($gameMap.isAnyEventStarting()) return;
            if ($gameMap.isCounter(cx, cy)) {
                this.startMapEvent($gameMap.roundX(cx + dx),
                                   $gameMap.roundY(cy + dy), triggers, true);
                if ($gameMap.isAnyEventStarting()) return;
            }
        }
    };

    //-------------------------------------------------------------------------
    // Game_CharacterBase: Diagonal sprite row selection
    //-------------------------------------------------------------------------
    var _GCB_characterPatternY = Game_CharacterBase.prototype.characterPatternY;
    Game_CharacterBase.prototype.characterPatternY = function() {
        var d = this.direction();

        if (d === 1 || d === 3) {
            if (facingMode === 'horizontal') {
                return d === 1 ? 1 : 2; // Left (1) / Right (2)
            }
            return 0; // Down (0)
        }

        if (d === 7 || d === 9) {
            if (facingMode === 'horizontal') {
                return d === 7 ? 1 : 2; // Left (1) / Right (2)
            }
            return 3; // Up (3)
        }

        return _GCB_characterPatternY.call(this);
    };

})();