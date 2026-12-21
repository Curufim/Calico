/*:
 * @plugindesc Reads 17x8 (64x64) '$' single-character sheets with 8-dir run and one-shot idle transition.
 * @author AI Collaborator
 *
 * @param RunFPS
 * @type number
 * @min 1
 * @max 60
 * @text Run Animation FPS
 * @desc Frames per second for the 8-frame running animation (columns 2-9).
 * @default 12
 *
 * @param IdlingFPS
 * @type number
 * @min 1
 * @max 60
 * @text Idling Animation FPS
 * @desc Frames per second for the one-shot idling animation (columns 10-17).
 * @default 8
 *
 * @param IdleWaitFrames
 * @type number
 * @min 0
 * @max 600
 * @text Idle Wait Frames
 * @desc Frames of inactivity/no movement before playing the idling sequence (60 = 1 sec).
 * @default 60
 *
 * @help
 * ============================================================================
 * Eight-Direction 17x8 Sprite Reader (RPG Maker MV)
 * ============================================================================
 * Load order: place BELOW BetterMovement.js in the Plugin Manager
 * (EightDirectionMovement/AWSDMovement no longer exist; movement and
 * diagonal facing are governed by BetterMovement, this plugin reads
 * the resulting direction/pattern state). Wrapper contract: captured
 * previous methods are called through a typeof guard with a neutral
 * fallback for value-returning pattern methods.
 *
 * Expected '$' single-character sheet layout (17 columns x 8 rows, 64x64 px,
 * 1088x512 px total):
 *   Row 1 (index 0): South      (dir 2)
 *   Row 2 (index 1): West       (dir 4)
 *   Row 3 (index 2): East       (dir 6)
 *   Row 4 (index 3): North      (dir 8)
 *   Row 5 (index 4): South-West (dir 1)
 *   Row 6 (index 5): South-East (dir 3)
 *   Row 7 (index 6): North-West (dir 7)
 *   Row 8 (index 7): North-East (dir 9)
 *
 * Columns per row:
 *   Col 1  (index 0):     Standing still
 *   Cols 2-9  (indices 1-8):  8-frame running animation
 *   Cols 10-17 (indices 9-16): One-shot idling animation (Player & Followers)
 *     -> Holds on Col 17 (index 16) until moving or turning.
 *
 * Events use 17x8 standing and running frames only (no idle sequence).
 * ============================================================================
 */

(function() {
    'use strict';

    var PLUGIN_NAME = 'EightDir17x8SpriteReader';
    var params = PluginManager.parameters(PLUGIN_NAME);

    var RUN_FPS          = Math.max(1, Number(params['RunFPS'] || 12));
    var IDLING_FPS       = Math.max(1, Number(params['IdlingFPS'] || 8));
    var IDLE_WAIT_FRAMES = Math.max(0, Number(params['IdleWaitFrames'] !== undefined ? params['IdleWaitFrames'] : 60));

    var RUN_INTERVAL    = Math.max(1, Math.round(60 / RUN_FPS));
    var IDLING_INTERVAL = Math.max(1, Math.round(60 / IDLING_FPS));

    var STATE_STAND = 'stand'; // Col 1 (index 0)
    var STATE_RUN   = 'run';   // Cols 2-9 (indices 1..8)
    var STATE_IDLIN = 'idling';// Cols 10-17 (indices 9..16), plays once then stays on index 16

    var DIR_TO_ROW = {
        2: 0, // South
        4: 1, // West
        6: 2, // East
        8: 3, // North
        1: 4, // South-West
        3: 5, // South-East
        7: 6, // North-West
        9: 7  // North-East
    };

    function getDiagonalDir(horz, vert) {
        if (horz === 4 && vert === 2) return 1; // SW
        if (horz === 6 && vert === 2) return 3; // SE
        if (horz === 4 && vert === 8) return 7; // NW
        if (horz === 6 && vert === 8) return 9; // NE
        return 0;
    }

    //-------------------------------------------------------------------------
    // Helper: Detect '$' 17x8 Sheet & Idle Eligibility
    //-------------------------------------------------------------------------
    Game_CharacterBase.prototype.isEightDir17x8Sheet = function() {
        if (this.isTile() || !ImageManager.isBigCharacter(this.characterName())) {
            return false;
        }
        // Only sheets actually laid out 17x8 with square cells; stock $
        // sheets (3x4) must keep stock slicing. Unknown until loaded.
        var bmp = ImageManager.loadCharacter(this.characterName());
        if (!bmp || !bmp.isReady() || bmp.width <= 0 || bmp.height <= 0) {
            return false;
        }
        return bmp.width % 17 === 0 && bmp.height % 8 === 0 &&
               (bmp.width / 17) === (bmp.height / 8);
    };

    Game_CharacterBase.prototype.supports17x8Idle = function() {
        return false;
    };

    Game_Player.prototype.supports17x8Idle = function() {
        return true;
    };

    Game_Follower.prototype.supports17x8Idle = function() {
        return true;
    };

    Game_CharacterBase.prototype.hasDirectionalInput17x8 = function() {
        if (this === $gamePlayer && typeof Input !== 'undefined') {
            return Input.dir8 > 0 || (typeof $gameTemp !== 'undefined' && $gameTemp.isDestinationValid());
        }
        return false;
    };

    Game_CharacterBase.prototype.isActivelyRunning17x8 = function() {
        // Only actual motion: holding a direction against a wall, or a
        // move-route Wait, must not play the run cycle in place.
        if (this._waitCount > 0) return false;
        if (this.isMoving()) {
            this._runGrace17x8 = 6;
            return true;
        }
        // N6: at tile boundaries isMoving() drops for a frame before the
        // next step starts; without grace the sprite flickers to the
        // standing frame each tile. Keep the run cycle while directional
        // input is held and motion resumed within the grace window.
        if (this._runGrace17x8 > 0 && this.hasDirectionalInput17x8()) {
            this._runGrace17x8--;
            return true;
        }
        this._runGrace17x8 = 0;
        return false;
    };

    // N6: some 17x8 sheets leave cells blank (e.g. $asha diagonal rows
    // have only the standing column; idle columns exist only on the
    // south row). Drawing a blank cell makes the sprite disappear.
    // Sample cell alpha once per bitmap and cache the blank map.
    var _blankCellCache17x8 = {};
    function cellIsBlank17x8(bmp, col, row) {
        if (!bmp || !bmp.isReady() || bmp.width <= 0) return false;
        var key = bmp.url || bmp._url || '';
        var entry = _blankCellCache17x8[key];
        if (!entry || entry.w !== bmp.width || entry.h !== bmp.height) {
            entry = { w: bmp.width, h: bmp.height, cells: {} };
            _blankCellCache17x8[key] = entry;
        }
        var ck = col + ',' + row;
        if (entry.cells[ck] !== undefined) return entry.cells[ck];
        var blank = false;
        try {
            var cw = bmp.width / 17, ch = bmp.height / 8;
            var ctx = bmp._context;
            var data = ctx.getImageData(col * cw, row * ch, cw, ch).data;
            blank = true;
            for (var i = 3; i < data.length; i += 16) {
                if (data[i] > 16) { blank = false; break; }
            }
        } catch (e) {
            blank = false;
        }
        entry.cells[ck] = blank;
        return blank;
    }

    //-------------------------------------------------------------------------
    // Game_CharacterBase: State Machine & Diagonal Facing Persistence
    //-------------------------------------------------------------------------
    var _GCB_initMembers = Game_CharacterBase.prototype.initMembers;
    Game_CharacterBase.prototype.initMembers = function() {
        if (_GCB_initMembers) _GCB_initMembers.call(this);
        this._state17x8 = STATE_STAND;
        this._col17x8 = 0;
        this._tick17x8 = 0;
        this._idleTimer17x8 = 0;
        this._lockedDiagDir17x8 = 0;
        this._lastDir17x8 = this._direction || 2;
    };

    Game_CharacterBase.prototype._resetToStand17x8 = function() {
        this._state17x8 = STATE_STAND;
        this._col17x8 = 0;
        this._tick17x8 = 0;
        this._idleTimer17x8 = 0;
    };

    var _GCB_setDirection = Game_CharacterBase.prototype.setDirection;
    Game_CharacterBase.prototype.setDirection = function(d) {
        if (this.isEightDir17x8Sheet()) {
            if (typeof this.isDirectionFixed === 'function' && this.isDirectionFixed()) {
                if (_GCB_setDirection) _GCB_setDirection.call(this, d);
                return;
            }
            var prevDir = this._lockedDiagDir17x8 || this._direction;
            if (_GCB_setDirection) _GCB_setDirection.call(this, d);

            if (d === 1 || d === 3 || d === 7 || d === 9) {
                this._lockedDiagDir17x8 = d;
            } else if (d === 2 || d === 4 || d === 6 || d === 8) {
                this._lockedDiagDir17x8 = 0;
            }

            var activeDir = this._lockedDiagDir17x8 || this._direction;
            if (activeDir !== prevDir && !this.isActivelyRunning17x8()) {
                this._resetToStand17x8();
            }
            this._lastDir17x8 = activeDir;
            return;
        }
        if (_GCB_setDirection) _GCB_setDirection.call(this, d);
    };

    var _GCB_moveStraight = Game_CharacterBase.prototype.moveStraight;
    Game_CharacterBase.prototype.moveStraight = function(d) {
        if (this.isEightDir17x8Sheet()) {
            this._lockedDiagDir17x8 = 0;
        }
        if (_GCB_moveStraight) _GCB_moveStraight.call(this, d);
    };

    var _GCB_moveDiagonally = Game_CharacterBase.prototype.moveDiagonally;
    Game_CharacterBase.prototype.moveDiagonally = function(horz, vert) {
        var diagDir = getDiagonalDir(horz, vert);
        var dirFixed = typeof this.isDirectionFixed === 'function' && this.isDirectionFixed();
        if (this.isEightDir17x8Sheet() && diagDir > 0 && !dirFixed) {
            this._lockedDiagDir17x8 = diagDir;
        }
        if (_GCB_moveDiagonally) _GCB_moveDiagonally.call(this, horz, vert);
        if (this.isEightDir17x8Sheet() && diagDir > 0 && !dirFixed) {
            this._lockedDiagDir17x8 = diagDir;
            if (_GCB_setDirection) _GCB_setDirection.call(this, diagDir);
        }
    };

    // Followers diagonal chase support
    var _Game_Follower_chaseCharacter = Game_Follower.prototype.chaseCharacter;
    Game_Follower.prototype.chaseCharacter = function(character) {
        var sx = this.deltaXFrom(character.x);
        var sy = this.deltaYFrom(character.y);
        if (sx !== 0 && sy !== 0) {
            var horz = sx > 0 ? 4 : 6;
            var vert = sy > 0 ? 8 : 2;
            var tx = $gameMap.roundXWithDirection(this._x, horz);
            var ty = $gameMap.roundYWithDirection(this._y, vert);
            var blocked = typeof this.isCollidedWithCharacters === 'function' &&
                          this.isCollidedWithCharacters(tx, ty);
            if (!blocked && this.canPassDiagonally(this._x, this._y, horz, vert)) {
                this.moveDiagonally(horz, vert);
                this.setMoveSpeed($gamePlayer.realMoveSpeed());
                return;
            }
        }
        if (_Game_Follower_chaseCharacter) _Game_Follower_chaseCharacter.call(this, character);
    };

    var _GCB_update = Game_CharacterBase.prototype.update;
    Game_CharacterBase.prototype.update = function() {
        if (_GCB_update) _GCB_update.call(this);
        if (this._state17x8 === undefined) {
            // Character restored from a pre-plugin save: init state fields.
            this._state17x8 = STATE_STAND;
            this._col17x8 = 0;
            this._tick17x8 = 0;
            this._idleTimer17x8 = 0;
            this._lockedDiagDir17x8 = 0;
            this._lastDir17x8 = this._direction || 2;
        }
        if (this.isEightDir17x8Sheet()) {
            this.update17x8State();
        }
    };

    Game_CharacterBase.prototype.update17x8State = function() {
        var running = this.isActivelyRunning17x8();
        var canIdle = this.supports17x8Idle();

        if (running && typeof this.hasWalkAnime === 'function' && !this.hasWalkAnime()) {
            this._state17x8 = STATE_STAND;
            this._col17x8 = 0;
            this._tick17x8 = 0;
            return;
        }

        if (running) {
            this._idleTimer17x8 = 0;
            if (this._state17x8 !== STATE_RUN) {
                this._state17x8 = STATE_RUN;
                if (this._col17x8 < 1 || this._col17x8 > 8) {
                    this._col17x8 = 1;
                    this._tick17x8 = 0;
                }
            }
            this._tick17x8++;
            if (this._tick17x8 >= RUN_INTERVAL) {
                this._tick17x8 = 0;
                this._col17x8++;
                if (this._col17x8 > 8) {
                    this._col17x8 = 1;
                }
            }
            return;
        }

        if (this._state17x8 === STATE_RUN) {
            this._state17x8 = STATE_STAND;
            this._col17x8 = 0;
            this._tick17x8 = 0;
        }

        if (!canIdle) {
            // Stepping-animation events cycle in place (stock behavior).
            if (typeof this.hasStepAnime === 'function' && this.hasStepAnime()) {
                if (this._state17x8 !== STATE_RUN) {
                    this._state17x8 = STATE_RUN;
                    this._col17x8 = 1;
                    this._tick17x8 = 0;
                }
                this._tick17x8++;
                if (this._tick17x8 >= RUN_INTERVAL) {
                    this._tick17x8 = 0;
                    this._col17x8++;
                    if (this._col17x8 > 8) this._col17x8 = 1;
                }
                return;
            }
            this._state17x8 = STATE_STAND;
            this._col17x8 = 0;
            this._tick17x8 = 0;
            this._idleTimer17x8 = 0;
            return;
        }

        if (typeof $gameMessage !== 'undefined' && $gameMessage &&
            typeof $gameMessage.isBusy === 'function' && $gameMessage.isBusy()) {
            this._idleTimer17x8 = 0;
            if (this._state17x8 === STATE_IDLIN) {
                this._state17x8 = STATE_STAND;
                this._col17x8 = 0;
            }
            return;
        }

        if (this._state17x8 === STATE_STAND) {
            this._col17x8 = 0;
            this._idleTimer17x8++;
            if (this._idleTimer17x8 >= IDLE_WAIT_FRAMES) {
                this._state17x8 = STATE_IDLIN;
                this._col17x8 = 9; // Col 10 (index 9..16)
                this._tick17x8 = 0;
            }
        } else if (this._state17x8 === STATE_IDLIN) {
            if (this._col17x8 < 16) {
                this._tick17x8++;
                if (this._tick17x8 >= IDLING_INTERVAL) {
                    this._tick17x8 = 0;
                    this._col17x8++;
                }
            } else {
                // Stay permanently on Col 17 (index 16) until moving or turning
                this._col17x8 = 16;
            }
        }
    };

    var _GCB_resetPattern = Game_CharacterBase.prototype.resetPattern;
    Game_CharacterBase.prototype.resetPattern = function() {
        if (this.isEightDir17x8Sheet()) {
            return;
        }
        if (_GCB_resetPattern) _GCB_resetPattern.call(this);
    };

    //-------------------------------------------------------------------------
    // Sprite_Character: 17x8 Slicing
    //-------------------------------------------------------------------------
    var _Sprite_Character_patternWidth = Sprite_Character.prototype.patternWidth;
    Sprite_Character.prototype.patternWidth = function() {
        if (this._character && this._character.isEightDir17x8Sheet()) {
            return this.bitmap ? this.bitmap.width / 17 : 64;
        }
        return _Sprite_Character_patternWidth ? _Sprite_Character_patternWidth.call(this) : 64;
    };

    var _Sprite_Character_patternHeight = Sprite_Character.prototype.patternHeight;
    Sprite_Character.prototype.patternHeight = function() {
        if (this._character && this._character.isEightDir17x8Sheet()) {
            return this.bitmap ? this.bitmap.height / 8 : 64;
        }
        return _Sprite_Character_patternHeight ? _Sprite_Character_patternHeight.call(this) : 64;
    };

    var _Sprite_Character_characterPatternX = Sprite_Character.prototype.characterPatternX;
    Sprite_Character.prototype.characterPatternX = function() {
        if (this._character && this._character.isEightDir17x8Sheet()) {
            return this._character._col17x8 || 0;
        }
        return _Sprite_Character_characterPatternX ? _Sprite_Character_characterPatternX.call(this) : 0;
    };

    var _Sprite_Character_characterPatternY = Sprite_Character.prototype.characterPatternY;
    Sprite_Character.prototype.characterPatternY = function() {
        if (this._character && this._character.isEightDir17x8Sheet()) {
            var dir = (typeof this._character.isDirectionFixed === 'function' &&
                       this._character.isDirectionFixed())
                ? this._character.direction()
                : (this._character._lockedDiagDir17x8 || this._character.direction());
            var row = DIR_TO_ROW[dir];
            return row !== undefined ? row : 0;
        }
        return _Sprite_Character_characterPatternY ? _Sprite_Character_characterPatternY.call(this) : 0;
    };

    Sprite_Character.prototype._apply17x8Frame = function() {
        var chara = this._character;
        if (!chara || !chara.isEightDir17x8Sheet()) return false;

        if (this.bitmap && this.bitmap.isReady()) {
            var pw = this.patternWidth();
            var ph = this.patternHeight();
            var col = this.characterPatternX();
            var row = this.characterPatternY();
            // N6 blank-cell fallback: diagonal row -> vertical cardinal
            // row (SW/SE -> south, NW/NE -> north); blank idle/run
            // column -> standing column of the resolved row.
            if (cellIsBlank17x8(this.bitmap, col, row)) {
                if (row >= 4) {
                    row = (row <= 5) ? 0 : 3;
                }
                if (cellIsBlank17x8(this.bitmap, col, row)) {
                    col = 0;
                }
                if (cellIsBlank17x8(this.bitmap, col, row)) {
                    row = 0;
                    col = 0;
                }
            }
            var sx = col * pw;
            var sy = row * ph;
            if (typeof this.updateHalfBodySprites === 'function') {
                this.updateHalfBodySprites();
            }
            if (this._bushDepth > 0 && this._upperBody && this._lowerBody) {
                var d = this._bushDepth;
                this._upperBody.setFrame(sx, sy, pw, ph - d);
                this._lowerBody.setFrame(sx, sy + ph - d, pw, d);
                this.setFrame(sx, sy, 0, ph);
            } else {
                this.setFrame(sx, sy, pw, ph);
            }
        }

        return true;
    };

    var _Sprite_Character_updateBitmap = Sprite_Character.prototype.updateBitmap;
    Sprite_Character.prototype.updateBitmap = function() {
        if (_Sprite_Character_updateBitmap) _Sprite_Character_updateBitmap.call(this);
        if (this._character && this._character.isEightDir17x8Sheet()) {
            this._apply17x8Frame();
        }
    };

    var _Sprite_Character_updateFrame = Sprite_Character.prototype.updateFrame;
    Sprite_Character.prototype.updateFrame = function() {
        if (this._apply17x8Frame()) {
            return;
        }
        if (_Sprite_Character_updateFrame) _Sprite_Character_updateFrame.call(this);
    };

})();