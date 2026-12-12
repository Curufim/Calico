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

    var params = PluginManager.parameters('EightDirectionMovement');
    var fallbackEnabled = String(params['EnableCardinalFallback'] !== undefined ? params['EnableCardinalFallback'] : 'true').toLowerCase() === 'true';
    var facingMode = String(params['DiagonalFacing'] || 'vertical').toLowerCase();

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