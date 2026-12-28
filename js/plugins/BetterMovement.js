/*:
 * @plugindesc v1.3 BetterMovement: 8-direction movement (arrows/WASD/numpad, Q/E page keys), constant walk speed, shift dash with plume charges, red pathfinding line.
 * @author Ozma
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
 * @desc Which sprite row to use when walking diagonally.
 * @default vertical
 *
 * @param Diagonal Speed Factor
 * @type number
 * @decimals 4
 * @text Diagonal Speed Factor
 * @desc Multiplier normalizing diagonal speed (0.7071 = true diagonal).
 * @default 0.7071
 *
 * @param Dash Distance
 * @type number
 * @decimals 1
 * @text Dash Distance (tiles)
 * @desc Tiles covered by one dash.
 * @default 2
 *
 * @param Dash Duration
 * @type number
 * @text Dash Duration (frames)
 * @desc Frames the dash movement takes (24 = 0.4s).
 * @default 24
 *
 * @param Dash Dip Frames
 * @type number
 * @text Speed Dip (frames)
 * @desc Frames of reduced walk speed after a dash; dash locked meanwhile.
 * @default 10
 *
 * @param Dash Dip Factor
 * @type number
 * @decimals 2
 * @text Speed Dip Factor
 * @desc Walk speed multiplier at the start of the dip, recovering to 1.
 * @default 0.7
 *
 * @param Dash Cooldown
 * @type number
 * @text Dash Cooldown (frames)
 * @desc Minimum frames between dashes, regardless of charges (120 = 2s).
 * @default 120
 *
 * @param Dash Charges
 * @type number
 * @text Dash Charges
 * @desc Maximum stored dash charges (plumes).
 * @default 3
 *
 * @param Charge Refill Seconds
 * @type number
 * @text Charge Refill (seconds)
 * @desc Seconds to restore one charge, sequentially.
 * @default 15
 *
 * @param Dash SE
 * @type file
 * @dir audio/se
 * @text Dash SE
 * @desc SE played when a dash starts.
 * @default Jump1
 *
 * @param Charge Gain SE
 * @type file
 * @dir audio/se
 * @text Charge Gain SE
 * @desc SE played when a dash charge is restored.
 * @default Up1
 *
 * @help
 * ============================================================================
 * BetterMovement (RPG Maker MV)
 * ============================================================================
 * Successor to EightDirectionMovment.js and AWSDMovement.js (folded in:
 * W/A/S/D movement and Q/E PageUp/PageDown in every scene; arrow keys
 * keep working). WASD/QE are therefore reserved in every scene; other
 * plugins must not claim those keys. Load order: above
 * EightDir17x8SpriteReader and ParticlePreview (both wrap movement /
 * pattern methods defined or governed here). DoctrineCore is a hard
 * requirement and must load first; this plugin throws at load when
 * window.DoctrineCore is absent. Wrapper contract:
 * captured previous methods are called through a typeof guard;
 * updateDashing/isDashButtonPressed/getInputDirection/moveByInput/
 * checkEventTriggerThere are deliberate single-authority replacements.
 * All prior functions kept:
 * 8-direction movement (arrows/WASD/numpad), diagonal wall-slide fallback,
 * diagonal speed normalization, diagonal front-tile interaction, diagonal
 * sprite rows. Added: input buffering and corner-slide preference.
 *
 * Walk speed is always constant; shift no longer speeds walking and
 * click-to-move no longer dashes. Pressing shift performs a Dash in the
 * held input direction (facing direction when none is held), diagonals
 * allowed. The dash stops at the last passable tile before an obstacle
 * (events included) and still consumes its charge; a dash fully blocked
 * at the first tile consumes no charge and starts no cooldown. Walking
 * continues at reduced speed through the post-dash dip (dash itself stays
 * locked); a cooldown applies between dashes. Dash starts only from a
 * standstill; shift tapped mid-step is buffered and fires on arrival.
 * Random encounter steps count normally during a dash. Dash is disabled
 * during events, messages, menus and forced move routes. Followers
 * teleport-catch-up after a dash.
 *
 * Dash charges are shown top-left as plumes (img/battle/plume.png),
 * shifted right to leave room for a 32x32 circular cooldown gauge at
 * the far left: gray disc (opacity 180) with a blue fill sweep that
 * fills as the dash cooldown elapses. The gauge is visible only while
 * the dash is on cooldown and hides the frame the dash is ready.
 * A consumed plume desaturates, falls and fades; charges refill
 * sequentially and a restored plume pops in above its slot and settles.
 * Charges and refill timer persist in save data.
 *
 * Click-to-move pathfinding visual replaces the stock flashing tile:
 * a brush-stroke red X paints itself in stroke by stroke at the
 * destination, a red dashed line draws itself from the X toward the
 * player along the actual pathfinding route (far destinations included);
 * movement follows that same route. Clicking an event or counter marks it
 * with the red X and routes to the interaction tile beside it. Strips
 * vanish as the player passes, and the X pops on arrival. Genuinely
 * unreachable targets flash a gray X and do not move the player.
 * Directional input cancels; a new click redraws.
 * ============================================================================
 */

(function() {
    'use strict';

    if (typeof window === 'undefined' || !window.DoctrineCore) {
        throw new Error('BetterMovement requires DoctrineCore: ' +
            'load DoctrineCore.js before BetterMovement.js.');
    }
    var DC = window.DoctrineCore;
    var easeOutCubic = DC.motion.easeOutCubic;

    // AWSDMovement (folded in): W/A/S/D movement, Q/E page cycling.
    // Deliberate authoritative remap (overwrites core Q/W page keys).
    if (typeof Input !== 'undefined' && Input && Input.keyMapper) {
    Input.keyMapper[87] = 'up';       // W
    Input.keyMapper[65] = 'left';     // A
    Input.keyMapper[83] = 'down';     // S
    Input.keyMapper[68] = 'right';    // D
    Input.keyMapper[81] = 'pageup';   // Q
    Input.keyMapper[69] = 'pagedown'; // E
    }

    var params = PluginManager.parameters('BetterMovement') || {};
    function paramBool(name, def) {
        var v = params[name];
        return v === undefined ? def : String(v).toLowerCase() === 'true';
    }
    function paramNum(name, def) {
        var v = Number(params[name]);
        return (params[name] === undefined || isNaN(v)) ? def : v;
    }
    function paramStr(name, def) {
        var v = params[name];
        return (v === undefined || v === '') ? def : String(v);
    }

    var fallbackEnabled = paramBool('EnableCardinalFallback', true);
    var facingMode = paramStr('DiagonalFacing', 'vertical').toLowerCase();
    var diagonalFactor = paramNum('Diagonal Speed Factor', 0.7071);
    if (diagonalFactor <= 0 || diagonalFactor > 1) diagonalFactor = 0.7071;
    var DASH_DISTANCE = Math.max(1, Math.round(paramNum('Dash Distance', 2)));
    var DASH_DURATION = Math.max(1, Math.round(paramNum('Dash Duration', 24)));
    var DIP_FRAMES = Math.max(0, Math.round(paramNum('Dash Dip Frames', 10)));
    var DIP_FACTOR = DC.motion.clamp01(paramNum('Dash Dip Factor', 0.7));
    var DASH_COOLDOWN = Math.max(0, Math.round(paramNum('Dash Cooldown', 120)));
    var MAX_CHARGES = Math.max(1, Math.round(paramNum('Dash Charges', 3)));
    var REFILL_FRAMES = Math.max(1, Math.round(paramNum('Charge Refill Seconds', 15) * 60));
    var DASH_SE = paramStr('Dash SE', 'Jump1');
    var CHARGE_SE = paramStr('Charge Gain SE', 'Up1');
    var BUFFER_FRAMES = 6;

    var DIAGONAL_PARTS = { 1: [4, 2], 3: [6, 2], 7: [4, 8], 9: [6, 8] };
    var DIR_VECTOR = {
        1: [-1, 1], 2: [0, 1], 3: [1, 1], 4: [-1, 0],
        6: [1, 0], 7: [-1, -1], 8: [0, -1], 9: [1, -1]
    };
    function isDiagonal(d) { return !!DIAGONAL_PARTS[d]; }
    // easeOutCubic is the DoctrineCore.motion alias (top of file).
    // Named dash/charge SEs keep this helper: DoctrineCore.audio
    // covers system cursor/ok/cancel/buzzer only.
    function playSe(name) {
        if (!name) return;
        try {
            AudioManager.playSe({ name: name, volume: 90, pitch: 100, pan: 0 });
        } catch (e) { /* missing SE fails silently */ }
    }

    //=========================================================================
    // Player state (persisted on $gamePlayer, therefore saved)
    //=========================================================================
    var _Game_Player_initMembers = Game_Player.prototype.initMembers;
    Game_Player.prototype.initMembers = function() {
        if (_Game_Player_initMembers) _Game_Player_initMembers.call(this);
        this._bmCharges = MAX_CHARGES;
        this._bmRefill = 0;       // frames until next charge; 0 = not refilling
        this._bmCooldown = 0;
        this._bmDip = 0;
        this._bmDash = null;      // transient dash state
        this._bmBufferDir = 0;
        this._bmBufferFrames = 0;
        this._bmDashBuffer = 0;
    };
    function ensureState(player) {
        if (player._bmCharges === undefined) {
            player._bmCharges = MAX_CHARGES;
            player._bmRefill = 0;
            player._bmCooldown = 0;
            player._bmDip = 0;
            player._bmDash = null;
            player._bmBufferDir = 0;
            player._bmBufferFrames = 0;
            player._bmDashBuffer = 0;
        }
        if (player._bmDashBuffer === undefined) player._bmDashBuffer = 0;
        // Partial-save migration: never let refill/cooldown become NaN.
        if (!(player._bmRefill >= 0)) player._bmRefill = 0;
        if (!(player._bmCooldown >= 0)) player._bmCooldown = 0;
        if (!(player._bmCharges >= 0)) player._bmCharges = MAX_CHARGES;
        if (player._bmDashArrived === undefined) player._bmDashArrived = false;
        if (player._bmCharges > MAX_CHARGES) player._bmCharges = MAX_CHARGES;
    }
    // Transient dash state never survives a load.
    var _DataManager_extractSaveContents = DataManager.extractSaveContents;
    DataManager.extractSaveContents = function(contents) {
        if (_DataManager_extractSaveContents) _DataManager_extractSaveContents.call(this, contents);
        if ($gamePlayer) {
            ensureState($gamePlayer);
            $gamePlayer._bmDash = null;
            $gamePlayer._bmDip = 0;
            $gamePlayer._bmBufferDir = 0;
            $gamePlayer._bmBufferFrames = 0;
            $gamePlayer._bmDashBuffer = 0;
        }
        PathVisual.clear(true);
    };

    //=========================================================================
    // Constant walk speed: stock dash speed bonus removed entirely.
    // _dashing is true only during a BetterMovement dash (animation pace).
    //=========================================================================
    Game_Player.prototype.updateDashing = function() {
        this._dashing = !!(this._bmDash && this._bmDash.active);
    };
    Game_Player.prototype.isDashButtonPressed = function() { return false; };

    //=========================================================================
    // 8-way input, wall-slide fallback, input buffering
    //=========================================================================
    Game_Player.prototype.getInputDirection = function() {
        return Input.dir8;
    };

    var _Game_Player_canMove = Game_Player.prototype.canMove;
    Game_Player.prototype.canMove = function() {
        if (this._bmDash && this._bmDash.active) return false;
        // Dip does not lock walking: steps may start during the dip and
        // distancePerFrame shapes their speed (70% recovering to 100%).
        // Only dashing is locked through the dip (see canDash).
        return _Game_Player_canMove ? _Game_Player_canMove.call(this) : true;
    };

    Game_Player.prototype.moveByInput = function() {
        ensureState(this);
        if (this._bmDash && this._bmDash.active) return;
        if (!this.isMoving() && this.canMove()) {
            var direction = this.getInputDirection();
            if (direction > 0) {
                this._bmBufferDir = direction;
                this._bmBufferFrames = BUFFER_FRAMES;
            } else if (this._bmBufferFrames > 0) {
                direction = this._bmBufferDir;
            }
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
                        // Corner-slide preference: axis matching current
                        // facing first, then the other axis.
                        var first = (this.direction() === vert ||
                                     this.direction() === this.reverseDir(vert))
                            ? vert : horz;
                        var second = (first === vert) ? horz : vert;
                        if (this.canPass(this._x, this._y, first)) {
                            this.moveStraight(first);
                            return;
                        }
                        if (this.canPass(this._x, this._y, second)) {
                            this.moveStraight(second);
                            return;
                        }
                    }
                    this.setDirection(direction);
                    return;
                }
                this.moveStraight(direction);
                return;
            }
        }
        if ($gameTemp.isDestinationValid() && !this.isMoving() && this.canMove()) {
            // Movement follows the drawn route: one route authority for
            // line and walking, recomputed when the next tile is blocked
            // or the route no longer starts beside the player.
            var x = $gameTemp.destinationX();
            var y = $gameTemp.destinationY();
            for (var attempt = 0; attempt < 2; attempt++) {
                var s = PathVisual.state();
                if (s && s.x === x && s.y === y && s.mode === 'unreachable') {
                    // Touch re-asserting an unreachable destination:
                    // clear it without resetting the gray X animation.
                    _Game_Temp_clearDestination.call($gameTemp);
                    return;
                }
                if (!s || s.x !== x || s.y !== y || !s.route) {
                    var resolved = resolveRoute(this, x, y);
                    if (!resolved) {
                        PathVisual.markUnreachable(x, y);
                        _Game_Temp_clearDestination.call($gameTemp);
                        return;
                    }
                    PathVisual.adoptRoute(x, y, resolved);
                    s = PathVisual.state();
                }
                while (s.route.length > 0 &&
                       s.route[0].x === this.x && s.route[0].y === this.y) {
                    s.route.shift();
                }
                if (s.route.length === 0) {
                    // At the walk goal. Beside an event/counter target,
                    // face it so stock triggerTouchAction interacts.
                    var fdx = $gameMap.deltaX(x, this.x);
                    var fdy = $gameMap.deltaY(y, this.y);
                    var fdist = Math.abs(fdx) + Math.abs(fdy);
                    if (fdist === 1 || (fdist === 2 &&
                        (fdx === 0 || fdy === 0))) {
                        // Adjacent event, or event behind a counter.
                        this.setDirection(fdx > 0 ? 6 : fdx < 0 ? 4 :
                                          fdy > 0 ? 2 : 8);
                    }
                    return;
                }
                var next = s.route[0];
                var dx = $gameMap.deltaX(next.x, this.x);
                var dy = $gameMap.deltaY(next.y, this.y);
                var dir = (Math.abs(dx) + Math.abs(dy) === 1)
                    ? (dx > 0 ? 6 : dx < 0 ? 4 : dy > 0 ? 2 : 8) : 0;
                if (dir > 0 && this.canPass(this.x, this.y, dir)) {
                    this.executeMove(dir);
                    return;
                }
                // Blocked or stale route: recompute once, then step.
                var again = resolveRoute(this, x, y);
                if (!again) {
                    PathVisual.markUnreachable(x, y);
                    _Game_Temp_clearDestination.call($gameTemp);
                    return;
                }
                PathVisual.adoptRoute(x, y, again);
            }
        }
    };

    // Diagonal normalization + dash/dip speed shaping.
    var _GCB_distancePerFrame = Game_CharacterBase.prototype.distancePerFrame;
    function normalizedDistancePerFrame() {
        var base = _GCB_distancePerFrame ? _GCB_distancePerFrame.call(this) : 0;
        if (this === $gamePlayer && this._bmDash && this._bmDash.active) {
            return 0; // dash interpolation drives _realX/_realY directly
        }
        if (this._realX !== this._x && this._realY !== this._y) {
            base *= diagonalFactor;
        }
        if (this === $gamePlayer && this._bmDip > 0 && DIP_FRAMES > 0) {
            var t = 1 - (this._bmDip / DIP_FRAMES);
            base *= DC.motion.lerp(DIP_FACTOR, 1, easeOutCubic(t));
        }
        return base;
    }
    Game_Player.prototype.distancePerFrame = normalizedDistancePerFrame;
    if (typeof Game_Follower !== 'undefined') {
        Game_Follower.prototype.distancePerFrame = normalizedDistancePerFrame;
    }

    // Diagonal front-tile interaction (kept from EightDirectionMovment).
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

    // Diagonal sprite row selection (kept).
    var _GCB_characterPatternY = Game_CharacterBase.prototype.characterPatternY;
    Game_CharacterBase.prototype.characterPatternY = function() {
        var d = this.direction();
        if (d === 1 || d === 3) {
            if (facingMode === 'horizontal') return d === 1 ? 1 : 2;
            return 0;
        }
        if (d === 7 || d === 9) {
            if (facingMode === 'horizontal') return d === 7 ? 1 : 2;
            return 3;
        }
        return _GCB_characterPatternY ? _GCB_characterPatternY.call(this) : 0;
    };

    //=========================================================================
    // Dash
    //=========================================================================
    function dashDestination(player, direction) {
        var v = DIR_VECTOR[direction];
        var x = player.x;
        var y = player.y;
        var steps = 0;
        for (var i = 0; i < DASH_DISTANCE; i++) {
            var ok;
            if (isDiagonal(direction)) {
                var parts = DIAGONAL_PARTS[direction];
                ok = player.canPassDiagonally(x, y, parts[0], parts[1]);
            } else {
                ok = player.canPass(x, y, direction);
            }
            if (!ok) break;
            x = $gameMap.roundX(x + v[0]);
            y = $gameMap.roundY(y + v[1]);
            steps++;
        }
        return { x: x, y: y, steps: steps };
    }

    function canDash(player) {
        if (player._bmDash && player._bmDash.active) return false;
        // Stationary gate: dashing mid-step would anchor two tiles from
        // the stepped-onto tile (~3 tiles travel) and skip that tile's
        // onPlayerWalk/encounter accounting. Shift tapped mid-step is
        // buffered instead and fires on arrival (see update).
        if (player.isMoving()) return false;
        if (player._bmDip > 0) return false;
        if (player._bmCooldown > 0) return false;
        if (player._bmCharges <= 0) return false;
        if (player.isInVehicle()) return false;
        if ($gameMap.isDashDisabled()) return false;
        // canMove covers events, messages, forced routes, gathering.
        if (!_Game_Player_canMove.call(player)) return false;
        return true;
    }
    // Mid-step shift buffer eligibility: everything except the
    // stationary gate already satisfied, so the dash can fire cleanly
    // the frame the current step lands.
    function dashBufferEligible(player) {
        if (player._bmDash && player._bmDash.active) return false;
        if (player._bmDip > 0) return false;
        if (player._bmCooldown > 0) return false;
        if (player._bmCharges <= 0) return false;
        if (player.isInVehicle()) return false;
        if ($gameMap.isDashDisabled()) return false;
        if (!_Game_Player_canMove.call(player)) return false;
        return true;
    }

    function startDash(player) {
        var direction = Input.dir8 || player.direction();
        if (!DIR_VECTOR[direction]) direction = 2;
        var dest = dashDestination(player, direction);
        player.setDirection(direction);
        if (dest.steps === 0) {
            // Fully blocked: no charge, no cooldown, no dip. Denied cue only.
            try { DC.audio.buzzer(); } catch (e) { /* silent */ }
            return;
        }
        player._bmCharges--;
        if (player._bmRefill <= 0 && player._bmCharges < MAX_CHARGES) {
            player._bmRefill = REFILL_FRAMES;
        }
        player._bmCooldown = DASH_COOLDOWN;
        $gameTemp.clearDestination();
        PathVisual.clear(false);
        playSe(DASH_SE);
        player._bmDash = {
            active: true,
            frame: 0,
            duration: DASH_DURATION,
            fromX: player._realX,
            fromY: player._realY,
            toX: dest.x,
            toY: dest.y,
            steps: dest.steps,
            stepsCounted: 0,
            startTileX: player.x,
            startTileY: player.y,
            direction: direction
        };
        player._x = dest.x;
        player._y = dest.y;
    }

    // One crossed dash tile counts exactly like one walked tile:
    // party steps, onPlayerWalk (state steps, floor effect) and the
    // encounter decrement all evaluate the crossed tile.
    function countDashTile(player, dash, index) {
        var v = DIR_VECTOR[dash.direction];
        var saveX = player._x;
        var saveY = player._y;
        player._x = $gameMap.roundX(dash.startTileX + v[0] * index);
        player._y = $gameMap.roundY(dash.startTileY + v[1] * index);
        player.increaseSteps();
        $gameParty.onPlayerWalk();
        player.updateEncounterCount();
        player._x = saveX;
        player._y = saveY;
    }

    function updateDash(player) {
        var dash = player._bmDash;
        if (!dash || !dash.active) return;
        dash.frame++;
        var t = DC.motion.clamp01(dash.frame / dash.duration);
        var e = easeOutCubic(t);
        player._realX = DC.motion.lerp(dash.fromX, dash.toX, e);
        player._realY = DC.motion.lerp(dash.fromY, dash.toY, e);
        // Encounter/party steps count per tile crossed, as stock movement.
        var crossed = Math.floor(e * dash.steps);
        while (dash.stepsCounted < crossed) {
            dash.stepsCounted++;
            countDashTile(player, dash, dash.stepsCounted);
        }
        if (t >= 1) {
            player._realX = dash.toX;
            player._realY = dash.toY;
            while (dash.stepsCounted < dash.steps) {
                dash.stepsCounted++;
                countDashTile(player, dash, dash.stepsCounted);
            }
            player._bmDash = null;
            player._bmDashArrived = true;
            player._dashing = false;
            player._bmDip = DIP_FRAMES;
            player.refreshBushDepth();
            // Followers teleport-catch-up.
            if (player._followers) {
                player._followers.synchronize(player.x, player.y,
                                              player.direction());
            }
        }
    }

    function updateTimers(player) {
        if (player._bmCooldown > 0) player._bmCooldown--;
        if (player._bmDip > 0 && !(player._bmDash && player._bmDash.active)) {
            player._bmDip--;
        }
        if (player._bmBufferFrames > 0) player._bmBufferFrames--;
        if (player._bmDashBuffer > 0) player._bmDashBuffer--;
        if (player._bmCharges < MAX_CHARGES) {
            if (player._bmRefill <= 0) player._bmRefill = REFILL_FRAMES;
            player._bmRefill--;
            if (player._bmRefill <= 0) {
                player._bmCharges++;
                playSe(CHARGE_SE);
                if (player._bmCharges < MAX_CHARGES) {
                    player._bmRefill = REFILL_FRAMES;
                }
            }
        }
    }

    // Dash arrival: stock updateNonmoving sees wasMoving=false (the dash
    // interpolation already landed), so destination player-touch triggers
    // would never fire. Fire them here; onPlayerWalk and the encounter
    // decrement already ran per crossed tile and must not repeat.
    // Intermediate-tile triggers remain skipped by design.
    var _Game_Player_updateNonmoving = Game_Player.prototype.updateNonmoving;
    Game_Player.prototype.updateNonmoving = function(wasMoving) {
        if (this._bmDashArrived) {
            this._bmDashArrived = false;
            if (!$gameMap.isEventRunning()) {
                this.checkEventTriggerHere([1, 2]);
                if ($gameMap.setupStartingEvent()) return;
                if (this.triggerAction()) return;
            }
            return;
        }
        if (_Game_Player_updateNonmoving) _Game_Player_updateNonmoving.call(this, wasMoving);
    };

    // A random encounter whose count reaches zero mid-dash waits until
    // the dash lands instead of interrupting the interpolation.
    var _Game_Player_executeEncounter = Game_Player.prototype.executeEncounter;
    Game_Player.prototype.executeEncounter = function() {
        if (this._bmDash && this._bmDash.active) return false;
        return _Game_Player_executeEncounter ? _Game_Player_executeEncounter.call(this) : false;
    };

    var _Game_Player_update = Game_Player.prototype.update;
    Game_Player.prototype.update = function(sceneActive) {
        ensureState(this);
        updateTimers(this);
        // Buffer directions tapped mid-step so a turn pressed just before
        // tile arrival executes on arrival. Locked states (dash,
        // message, event) report canMove()=false and never buffer.
        // Walking during the dip buffers normally; speed is shaped.
        if (sceneActive && this.canMove() && Input.dir8 > 0) {
            this._bmBufferDir = Input.dir8;
            this._bmBufferFrames = BUFFER_FRAMES;
        }
        if (sceneActive && Input.isTriggered('shift')) {
            if (canDash(this)) {
                this._bmDashBuffer = 0;
                startDash(this);
            } else if (this.isMoving() && dashBufferEligible(this)) {
                this._bmDashBuffer = BUFFER_FRAMES;
            }
        } else if (sceneActive && this._bmDashBuffer > 0 && canDash(this)) {
            this._bmDashBuffer = 0;
            startDash(this);
        }
        updateDash(this);
        if (_Game_Player_update) _Game_Player_update.call(this, sceneActive);
    };

    // Public API for events/scripts and verification.
    window.BetterMovement = {
        charges: function() { ensureState($gamePlayer); return $gamePlayer._bmCharges; },
        maxCharges: function() { return MAX_CHARGES; },
        refillFrames: function() { ensureState($gamePlayer); return $gamePlayer._bmRefill; },
        cooldown: function() { ensureState($gamePlayer); return $gamePlayer._bmCooldown; },
        isDashing: function() {
            return !!($gamePlayer._bmDash && $gamePlayer._bmDash.active);
        },
        dashState: function() { return $gamePlayer._bmDash; },
        dipFrames: function() { return $gamePlayer._bmDip; },
        pathState: function() { return PathVisual.state(); }
    };

    //=========================================================================
    // Pathfinding route: single authority for drawn line and walking.
    // A* over cardinal steps with stock canPass semantics. The search
    // bound is the map tile count: every tile closes at most once, so
    // the search always either reaches a goal or fully exhausts the
    // reachable region. No truncation, therefore no partial routes and
    // no misclassified enclosed targets: null means genuinely
    // unreachable (gray X), a route means reachable however far.
    // Cost: best-node scan is O(tiles^2) worst case (980 tiles on the
    // largest current map), run once per click / tile change, never
    // per frame.
    //=========================================================================
    function findRoute(player, goals) {
        var mapWidth = $gameMap.width();
        var searchLimit = mapWidth * $gameMap.height();
        var goalSet = {};
        var i;
        for (i = 0; i < goals.length; i++) {
            goalSet[goals[i].y * mapWidth + goals[i].x] = goals[i];
            if (player.x === goals[i].x && player.y === goals[i].y) {
                return { route: [], goalX: goals[i].x, goalY: goals[i].y };
            }
        }
        function heuristic(x, y) {
            var best = Infinity;
            for (var k = 0; k < goals.length; k++) {
                var d = $gameMap.distance(x, y, goals[k].x, goals[k].y);
                if (d < best) best = d;
            }
            return best;
        }
        var nodeList = [];
        var openNodes = {};
        var closed = {};
        var start = { parent: null, x: player.x, y: player.y, g: 0,
                      f: heuristic(player.x, player.y) };
        nodeList.push(start);
        openNodes[start.y * mapWidth + start.x] = start;
        var best = null;
        while (nodeList.length > 0) {
            var bestIndex = 0;
            for (i = 0; i < nodeList.length; i++) {
                if (nodeList[i].f < nodeList[bestIndex].f) bestIndex = i;
            }
            var current = nodeList[bestIndex];
            var x1 = current.x;
            var y1 = current.y;
            var pos1 = y1 * mapWidth + x1;
            nodeList.splice(bestIndex, 1);
            delete openNodes[pos1];
            closed[pos1] = true;
            if (goalSet[pos1]) { best = current; break; }
            if (current.g >= searchLimit) continue;
            for (var j = 0; j < 4; j++) {
                var direction = 2 + j * 2;
                var x2 = $gameMap.roundXWithDirection(x1, direction);
                var y2 = $gameMap.roundYWithDirection(y1, direction);
                var pos2 = y2 * mapWidth + x2;
                if (closed[pos2]) continue;
                if (!player.canPass(x1, y1, direction)) continue;
                var g2 = current.g + 1;
                var node = openNodes[pos2];
                if (!node) {
                    node = { parent: current, x: x2, y: y2, g: g2,
                             f: g2 + heuristic(x2, y2) };
                    nodeList.push(node);
                    openNodes[pos2] = node;
                } else if (g2 < node.g) {
                    node.parent = current;
                    node.g = g2;
                    node.f = g2 + heuristic(x2, y2);
                }
            }
        }
        if (!best) return null; // reachable region exhausted: unreachable
        var route = [];
        var node2 = best;
        while (node2 && node2.parent) {
            route.unshift({ x: node2.x, y: node2.y });
            node2 = node2.parent;
        }
        return { route: route, goalX: best.x, goalY: best.y };
    }

    // Resolve a click destination to a walk route. Direct route onto
    // the clicked tile first (open ground, below/above-priority
    // events). If the tile itself cannot be entered but holds an event
    // or is a counter, route to the nearest interaction tile beside it
    // in one multi-goal search; the X stays on the clicked tile and
    // stock triggerTouchAction interacts on arrival (D2 event, D3
    // counter with event behind). Null only when neither the tile nor
    // any interaction tile is reachable.
    function resolveRoute(player, x, y) {
        var direct = findRoute(player, [{ x: x, y: y }]);
        if (direct) return direct;
        var interactive = $gameMap.eventsXy(x, y).length > 0 ||
                          $gameMap.isCounter(x, y);
        if (!interactive) return null;
        var goals = [];
        var seen = {};
        for (var j = 0; j < 4; j++) {
            var direction = 2 + j * 2;
            var gx = $gameMap.roundXWithDirection(x, direction);
            var gy = $gameMap.roundYWithDirection(y, direction);
            var key = gy * $gameMap.width() + gx;
            if (!seen[key]) {
                seen[key] = true;
                goals.push({ x: gx, y: gy });
            }
            // Event behind a counter: interaction tile is beyond the
            // counter, two tiles from the click (stock D3 reach).
            if ($gameMap.isCounter(gx, gy)) {
                var cx = $gameMap.roundXWithDirection(gx, direction);
                var cy = $gameMap.roundYWithDirection(gy, direction);
                var ckey = cy * $gameMap.width() + cx;
                if (!seen[ckey]) {
                    seen[ckey] = true;
                    goals.push({ x: cx, y: cy });
                }
            }
        }
        return findRoute(player, goals);
    }
    //=========================================================================
    // Path visual state
    //=========================================================================
    var PathVisual = {
        _state: null,
        state: function() { return this._state; },
        clear: function(instant) {
            if (!this._state) return;
            if (instant) { this._state = null; return; }
            if (this._state.mode === 'active' || this._state.mode === 'drawing') {
                this._state.mode = 'fading';
                this._state.fadeFrame = 0;
            }
        },
        // Route recomputed mid-walk (tile change / dynamic obstacle):
        // adopt it without restarting the X spawn or strip reveal.
        adoptRoute: function(x, y, resolved) {
            var s = this._state;
            if (s && s.x === x && s.y === y &&
                (s.mode === 'active' || s.mode === 'drawing')) {
                s.route = resolved.route;
                s.goalX = resolved.goalX;
                s.goalY = resolved.goalY;
                s.lastPlayerX = $gamePlayer.x;
                s.lastPlayerY = $gamePlayer.y;
            } else {
                this._state = { x: x, y: y, route: resolved.route,
                                goalX: resolved.goalX, goalY: resolved.goalY,
                                mode: 'drawing', frame: 0, fadeFrame: 0,
                                lastPlayerX: $gamePlayer.x,
                                lastPlayerY: $gamePlayer.y };
            }
        },
        markUnreachable: function(x, y) {
            this._state = { x: x, y: y, route: null, goalX: x, goalY: y,
                            mode: 'unreachable', frame: 0, fadeFrame: 0 };
        },
        setTarget: function(x, y) {
            var s = this._state;
            if (s && s.x === x && s.y === y &&
                (s.mode === 'active' || s.mode === 'drawing' ||
                 s.mode === 'unreachable' || s.mode === 'arrival')) {
                // Touch held on the same tile: keep current state. In
                // particular an unreachable result is cached for its
                // 48f life instead of rerunning the search every frame
                // and freezing the gray X spawn/flash.
                return;
            }
            var resolved = resolveRoute($gamePlayer, x, y);
            if (!resolved) {
                this.markUnreachable(x, y);
                // Genuinely unreachable: gray X, no walking. Event and
                // counter clicks resolve to an interaction tile above,
                // so they never land here while reachable.
                _Game_Temp_clearDestination.call($gameTemp);
            } else {
                this._state = { x: x, y: y, route: resolved.route,
                                goalX: resolved.goalX, goalY: resolved.goalY,
                                mode: 'drawing', frame: 0, fadeFrame: 0,
                                lastPlayerX: $gamePlayer.x,
                                lastPlayerY: $gamePlayer.y };
            }
        },
        update: function() {
            var s = this._state;
            if (!s) return;
            s.frame++;
            if (s.mode === 'unreachable') {
                if (s.frame >= 48) this._state = null;
                return;
            }
            if (s.mode === 'fading' || s.mode === 'arrival') {
                s.fadeFrame++;
                if (s.fadeFrame >= 14) this._state = null;
                return;
            }
            // Arrival at the walk goal (clicked tile, or interaction
            // tile beside an event/counter). Frame gate lets the brush
            // X finish painting on short or already-there clicks.
            if (s.frame >= 20 && $gamePlayer.x === s.goalX &&
                $gamePlayer.y === s.goalY && !$gamePlayer.isMoving()) {
                s.mode = 'arrival';
                s.fadeFrame = 0;
                return;
            }
            // No directional cancel here: cancellation happens in
            // moveByInput when a direction actually executes (held or
            // buffered), clearing destination and visual together. A
            // brief tap mid-step that expires cancels neither.
            // Recalculate remaining route when the player changes tile,
            // unless the remaining route is still valid: keeping it
            // prevents equal-length tie routes from swapping the drawn
            // line mid-walk, so walked path equals drawn path. A blocked
            // or non-adjacent next tile (dynamic obstacle) recomputes.
            if ($gamePlayer.x !== s.lastPlayerX ||
                $gamePlayer.y !== s.lastPlayerY) {
                s.lastPlayerX = $gamePlayer.x;
                s.lastPlayerY = $gamePlayer.y;
                while (s.route.length > 0 &&
                       s.route[0].x === $gamePlayer.x &&
                       s.route[0].y === $gamePlayer.y) {
                    s.route.shift();
                }
                var routeValid = false;
                if (s.route.length === 0) {
                    routeValid = ($gamePlayer.x === s.goalX &&
                                  $gamePlayer.y === s.goalY);
                } else {
                    var ndx = $gameMap.deltaX(s.route[0].x, $gamePlayer.x);
                    var ndy = $gameMap.deltaY(s.route[0].y, $gamePlayer.y);
                    if (Math.abs(ndx) + Math.abs(ndy) === 1) {
                        var ndir = ndx > 0 ? 6 : ndx < 0 ? 4 :
                                   ndy > 0 ? 2 : 8;
                        routeValid = $gamePlayer.canPass(
                            $gamePlayer.x, $gamePlayer.y, ndir);
                    }
                }
                if (routeValid) {
                    if (s.mode === 'drawing' &&
                        s.frame >= stripCount(s.route, s.x, s.y) * 2 + 4) {
                        s.mode = 'active';
                    }
                    return;
                }
                var resolved = resolveRoute($gamePlayer, s.x, s.y);
                if (resolved) {
                    s.route = resolved.route;
                    s.goalX = resolved.goalX;
                    s.goalY = resolved.goalY;
                } else if (!$gameMap.isEventRunning()) {
                    // Route sealed by a dynamic obstacle: gray X and
                    // destination cleared together, no lineless walking.
                    this.markUnreachable(s.x, s.y);
                    _Game_Temp_clearDestination.call($gameTemp);
                    return;
                }
            }
            if (s.mode === 'drawing' &&
                s.frame >= stripCount(s.route, s.x, s.y) * 2 + 4) {
                s.mode = 'active';
            }
        }
    };
    function tileCenterPx(tx, ty) {
        var tw = $gameMap.tileWidth();
        var th = $gameMap.tileHeight();
        return {
            x: ($gameMap.adjustX(tx) + 0.5) * tw,
            y: ($gameMap.adjustY(ty) + 0.5) * th
        };
    }
    // Dash strips along route segments, ordered from goal toward player.
    function buildStrips(route, endX, endY) {
        if (!route) return [];
        var points = [{ x: $gamePlayer._realX, y: $gamePlayer._realY }];
        for (var i = 0; i < route.length; i++) {
            points.push({ x: route[i].x, y: route[i].y });
        }
        // Event/counter click: walk goal is the interaction tile beside
        // the target, but the line runs to the X on the clicked tile.
        var last = points[points.length - 1];
        if (endX !== undefined &&
            (Math.round(last.x) !== endX || Math.round(last.y) !== endY)) {
            points.push({ x: endX, y: endY });
        }
        if (points.length < 2) return [];
        var strips = [];
        var tw = $gameMap.tileWidth();
        for (var s = 0; s < points.length - 1; s++) {
            var a = points[s];
            var b = points[s + 1];
            var dx = $gameMap.deltaX(b.x, a.x);
            var dy = $gameMap.deltaY(b.y, a.y);
            var len = Math.sqrt(dx * dx + dy * dy) * tw;
            var count = Math.max(1, Math.round(len / 20));
            for (var k = 0; k < count; k++) {
                var t = (k + 0.5) / count;
                strips.push({
                    x: a.x + dx * t,
                    y: a.y + dy * t,
                    angle: Math.atan2(dy, dx)
                });
            }
        }
        strips.reverse(); // reveal from X toward player
        return strips;
    }
    function stripCount(route, endX, endY) {
        return buildStrips(route, endX, endY).length;
    }

    //=========================================================================
    // Sprites: path visual + plume HUD, attached to Scene_Map
    //=========================================================================
    function Sprite_BetterMovementPath() {
        this.initialize.apply(this, arguments);
    }
    Sprite_BetterMovementPath.prototype = Object.create(Sprite.prototype);
    Sprite_BetterMovementPath.prototype.constructor = Sprite_BetterMovementPath;
    Sprite_BetterMovementPath.prototype.initialize = function() {
        Sprite.prototype.initialize.call(this);
        this.bitmap = new Bitmap(Graphics.width, Graphics.height);
        this.z = 50;
    };
    Sprite_BetterMovementPath.prototype.update = function() {
        Sprite.prototype.update.call(this);
        PathVisual.update();
        this.redraw();
    };
    Sprite_BetterMovementPath.prototype.redraw = function() {
        var bmp = this.bitmap;
        bmp.clear();
        var s = PathVisual.state();
        if (!s) return;
        var ctx = bmp.context;
        var tw = $gameMap.tileWidth();
        var center = tileCenterPx(s.x, s.y);
        var alpha = 1;
        if (s.mode === 'fading') alpha = 1 - s.fadeFrame / 14;
        if (s.mode === 'arrival') alpha = 1 - s.fadeFrame / 14;
        if (s.mode === 'unreachable') {
            alpha = (s.frame < 20 || s.frame % 12 < 6) ? 0.9 : 0.25;
            if (s.frame > 36) alpha *= 1 - (s.frame - 36) / 12;
        }
        ctx.save();
        // Strips.
        if (s.route) {
            var strips = buildStrips(s.route, s.x, s.y);
            var reveal = (s.mode === 'drawing')
                ? Math.floor(s.frame / 2) : strips.length;
            for (var i = 0; i < strips.length && i < reveal; i++) {
                var st = strips[i];
                var px = ($gameMap.adjustX(st.x) + 0.5) * tw;
                var py = ($gameMap.adjustY(st.y) + 0.5) * $gameMap.tileHeight();
                var dist = Math.sqrt(
                    Math.pow($gameMap.deltaX(st.x, $gamePlayer._realX), 2) +
                    Math.pow($gameMap.deltaY(st.y, $gamePlayer._realY), 2));
                if (dist < 1.0) continue; // vanished near the player
                var fade = DC.motion.clamp01((dist - 1.0) / 0.5);
                ctx.save();
                ctx.translate(px, py);
                ctx.rotate(st.angle);
                ctx.globalAlpha = (200 / 255) * alpha * fade;
                ctx.fillStyle = '#d0304d';
                roundRect(ctx, -7, -2.5, 14, 5, 2.5);
                ctx.fill();
                ctx.restore();
            }
        }
        // X mark: two tapered brush strokes painted in sequence, first
        // stroke brushes down-right, second brushes down-left, then the
        // completed X pulses gently. Unreachable gray uses the same
        // spawn, then flashes.
        var spawn1 = DC.motion.clamp01(s.frame / 10);
        var spawn2 = DC.motion.clamp01((s.frame - 9) / 10);
        var scale = 1;
        if (s.frame >= 20) {
            scale = 1 + Math.sin(s.frame * 0.18) * 0.08;
        }
        if (s.mode === 'arrival') {
            spawn1 = 1;
            spawn2 = 1;
            scale = 1 + (s.fadeFrame / 14) * 0.9;
        }
        if (s.mode === 'fading') { spawn1 = 1; spawn2 = 1; }
        ctx.translate(center.x, center.y - 6);
        ctx.scale(scale, scale);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = (s.mode === 'unreachable') ? '#738ca2' : '#d0304d';
        brushStroke(ctx, -12, -10, 11, 12, spawn1, 4.2, 1.6);
        brushStroke(ctx, 12, -11, -10, 11, spawn2, 4.2, -1.6);
        ctx.restore();
        bmp._setDirty();
    };
    // Tapered brush stroke from (x1,y1) to (x2,y2), drawn up to
    // `progress` of its length as if brushed into place: thin entry,
    // swelling belly, pointed flick at the tail. `bow` curves the
    // stroke sideways for a hand-painted feel.
    function brushStroke(ctx, x1, y1, x2, y2, progress, maxHalf, bow) {
        if (progress <= 0) return;
        var dx = x2 - x1;
        var dy = y2 - y1;
        var len = Math.sqrt(dx * dx + dy * dy);
        var nx = -dy / len;
        var ny = dx / len;
        var segments = 16;
        var left = [];
        var right = [];
        for (var i = 0; i <= segments; i++) {
            var t = (i / segments) * progress;
            var curve = Math.sin(t * Math.PI) * bow;
            var px = x1 + dx * t + nx * curve;
            var py = y1 + dy * t + ny * curve;
            // Width profile over the full stroke, so a partial stroke
            // keeps the entry taper and ends in a pointed brush tip.
            var profile = Math.pow(Math.sin(Math.PI * Math.pow(t, 0.75)), 0.8);
            var half = maxHalf * (0.18 + 0.82 * profile);
            if (i === segments && progress < 1) half *= 0.35;
            left.push([px + nx * half, py + ny * half]);
            right.push([px - nx * half, py - ny * half]);
        }
        ctx.beginPath();
        ctx.moveTo(left[0][0], left[0][1]);
        for (var a = 1; a < left.length; a++) ctx.lineTo(left[a][0], left[a][1]);
        // Brush tip flick beyond the leading point while painting.
        var tipT = progress;
        var tipCurve = Math.sin(tipT * Math.PI) * bow;
        var flick = (progress < 1) ? 3 : 1.5;
        ctx.lineTo(x1 + dx * tipT + nx * tipCurve + (dx / len) * flick,
                   y1 + dy * tipT + ny * tipCurve + (dy / len) * flick);
        for (var b = right.length - 1; b >= 0; b--) {
            ctx.lineTo(right[b][0], right[b][1]);
        }
        ctx.closePath();
        ctx.fill();
    }
    function roundRect(ctx, x, y, w, h, r) {
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + w - r, y);
        ctx.arcTo(x + w, y, x + w, y + r, r);
        ctx.lineTo(x + w, y + h - r);
        ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
        ctx.lineTo(x + r, y + h);
        ctx.arcTo(x, y + h, x, y + h - r, r);
        ctx.lineTo(x, y + r);
        ctx.arcTo(x, y, x + r, y, r);
        ctx.closePath();
    }

    function Sprite_DashPlumes() {
        this.initialize.apply(this, arguments);
    }
    Sprite_DashPlumes.prototype = Object.create(Sprite.prototype);
    Sprite_DashPlumes.prototype.constructor = Sprite_DashPlumes;
    // HUD geometry: cooldown gauge 32x32 at (12,12), center (28,28).
    // Plume row shifted right by gauge width + 6px gap (38px, one plume
    // pitch): centers 66/104/142 at y 28, first plume left edge x 50.
    var GAUGE_X = 12;
    var GAUGE_Y = 12;
    var GAUGE_SIZE = 32;
    Sprite_DashPlumes.prototype.initialize = function() {
        Sprite.prototype.initialize.call(this);
        this.z = 60;
        this._slots = [];
        this._gauge = new Sprite(new Bitmap(GAUGE_SIZE, GAUGE_SIZE));
        this._gauge.x = GAUGE_X;
        this._gauge.y = GAUGE_Y;
        this._gauge.visible = false;
        this._gaugeFrame = 0;      // entrance fade frames elapsed
        this._gaugeCooldown = -1;  // last drawn cooldown; -1 forces draw
        this.addChild(this._gauge);
        var bitmap = ImageManager.loadBitmap('img/battle/', 'plume');
        for (var i = 0; i < MAX_CHARGES; i++) {
            var spr = new Sprite(bitmap);
            spr.anchor.x = 0.5;
            spr.anchor.y = 0.5;
            spr.x = 12 + GAUGE_SIZE + 6 + 16 + i * 38;
            spr.y = 12 + 16;
            this.addChild(spr);
            this._slots.push({ sprite: spr, mode: 'full', frame: 0,
                               baseX: spr.x, baseY: spr.y });
        }
        ensureState($gamePlayer);
        this._lastCharges = $gamePlayer._bmCharges;
        this.syncInitial();
    };
    Sprite_DashPlumes.prototype.syncInitial = function() {
        for (var i = 0; i < this._slots.length; i++) {
            var slot = this._slots[i];
            if (i < $gamePlayer._bmCharges) {
                slot.mode = 'full';
                slot.sprite.visible = true;
                slot.sprite.opacity = 255;
            } else {
                slot.mode = 'empty';
                slot.sprite.visible = false;
            }
            slot.sprite.x = slot.baseX;
            slot.sprite.y = slot.baseY;
            slot.sprite.rotation = 0;
            DC.state.clearDesaturation(slot.sprite);
        }
    };
    Sprite_DashPlumes.prototype.update = function() {
        Sprite.prototype.update.call(this);
        var scene = this.parent;
        var fadeOpacity = scene && scene._fadeSprite ?
            scene._fadeSprite.opacity : 0;
        this.opacity = Math.max(0, Math.min(255,
            255 - fadeOpacity));
        ensureState($gamePlayer);
        var charges = $gamePlayer._bmCharges;
        if (charges < this._lastCharges) {
            // Consumed: highest previously-full slot desaturates and falls.
            var idx = charges;
            if (this._slots[idx]) {
                this._slots[idx].mode = 'consumed';
                this._slots[idx].frame = 0;
            }
        } else if (charges > this._lastCharges) {
            var idx2 = charges - 1;
            if (this._slots[idx2]) {
                this._slots[idx2].mode = 'pop';
                this._slots[idx2].frame = 0;
            }
        }
        this._lastCharges = charges;
        for (var i = 0; i < this._slots.length; i++) {
            this.updateSlot(this._slots[i]);
        }
        this.updateGauge();
    };
    // Circular cooldown gauge: visible only while the dash cooldown
    // runs; hides the frame the dash is ready. Blue pie sweep from
    // 12 o'clock, clockwise, filling as the cooldown elapses over a
    // gray disc at opacity 180. The sweep itself is a truthful timer
    // readout (linear in elapsed frames, redrawn every frame at
    // 3 degrees per frame on the 120f default); the entrance fades in
    // ease-out over 6f (S19 fast). Redraw only when the cooldown value
    // changes, so an idle HUD costs nothing (S15).
    Sprite_DashPlumes.prototype.updateGauge = function() {
        var cooldown = $gamePlayer._bmCooldown;
        if (cooldown <= 0 || DASH_COOLDOWN <= 0) {
            this._gauge.visible = false;
            this._gaugeFrame = 0;
            this._gaugeCooldown = -1;
            return;
        }
        if (!this._gauge.visible) {
            this._gauge.visible = true;
            this._gaugeFrame = 0;
        }
        if (this._gaugeFrame < 6) {
            this._gaugeFrame++;
            this._gauge.opacity = Math.round(
                255 * easeOutCubic(this._gaugeFrame / 6));
        } else {
            this._gauge.opacity = 255;
        }
        if (cooldown === this._gaugeCooldown) return;
        this._gaugeCooldown = cooldown;
        var bmp = this._gauge.bitmap;
        var ctx = bmp.context;
        var r = GAUGE_SIZE / 2;
        var progress = DC.motion.clamp01(1 - cooldown / DASH_COOLDOWN);
        bmp.clear();
        ctx.save();
        ctx.beginPath();
        ctx.arc(r, r, r, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(106,129,153,' + (180 / 255) + ')';
        ctx.fill();
        if (progress > 0) {
            ctx.beginPath();
            ctx.moveTo(r, r);
            ctx.arc(r, r, r, -Math.PI / 2,
                    -Math.PI / 2 + progress * Math.PI * 2);
            ctx.closePath();
            ctx.fillStyle = '#3a61dc';
            ctx.fill();
        }
        ctx.restore();
        bmp._setDirty();
    };
    Sprite_DashPlumes.prototype.updateSlot = function(slot) {
        var spr = slot.sprite;
        slot.frame++;
        if (slot.mode === 'full') {
            spr.visible = true;
            spr.opacity = 255;
            spr.x = slot.baseX;
            spr.y = slot.baseY;
            spr.rotation = 0;
            spr.scale.x = spr.scale.y = 1;
            DC.state.clearDesaturation(spr);
        } else if (slot.mode === 'empty') {
            spr.visible = false;
        } else if (slot.mode === 'consumed') {
            var t = DC.motion.clamp01(slot.frame / 36);
            spr.visible = true;
            DC.state.setDesaturation(spr, 1);
            spr.y = slot.baseY + easeOutCubic(t) * 26;
            spr.rotation = t * 0.6;
            spr.opacity = Math.round(255 * (1 - t));
            if (t >= 1) {
                slot.mode = 'empty';
                spr.visible = false;
                spr.y = slot.baseY;
                spr.rotation = 0;
            }
        } else if (slot.mode === 'pop') {
            var t2 = DC.motion.clamp01(slot.frame / 24);
            spr.visible = true;
            DC.state.clearDesaturation(spr);
            spr.opacity = Math.round(255 * DC.motion.clamp01(t2 * 2));
            // Pop in above the slot, fall gently, settle with small bounce.
            var fall = easeOutCubic(t2);
            var bounce = (t2 > 0.75)
                ? Math.sin((t2 - 0.75) / 0.25 * Math.PI) * -2 : 0;
            spr.y = slot.baseY - 20 * (1 - fall) + bounce;
            spr.rotation = (1 - fall) * -0.25;
            var sc = DC.motion.lerp(0.7, 1, fall);
            spr.scale.x = spr.scale.y = sc;
            if (t2 >= 1) slot.mode = 'full';
        }
    };

    // Stock destination flashing tile replaced by the path visual.
    var _Spriteset_Map_createDestination =
        Spriteset_Map.prototype.createDestination;
    Spriteset_Map.prototype.createDestination = function() {
        if (_Spriteset_Map_createDestination) _Spriteset_Map_createDestination.call(this);
        if (this._destinationSprite) {
            this._destinationSprite.visible = false;
            this._destinationSprite.update = function() {
                this.visible = false;
            };
        }
    };

    var _Scene_Map_createSpriteset = Scene_Map.prototype.createSpriteset;
    Scene_Map.prototype.createSpriteset = function() {
        if (_Scene_Map_createSpriteset) _Scene_Map_createSpriteset.call(this);
        this._bmPathSprite = new Sprite_BetterMovementPath();
        this.addChild(this._bmPathSprite);
        this._bmPlumeSprite = new Sprite_DashPlumes();
        this.addChild(this._bmPlumeSprite);
    };
    var _Scene_Map_terminate = Scene_Map.prototype.terminate;
    Scene_Map.prototype.terminate = function() {
        PathVisual.clear(true);
        if (_Scene_Map_terminate) _Scene_Map_terminate.call(this);
    };

    // Destination hooks drive the visual.
    var _Game_Temp_setDestination = Game_Temp.prototype.setDestination;
    Game_Temp.prototype.setDestination = function(x, y) {
        if (_Game_Temp_setDestination) _Game_Temp_setDestination.call(this, x, y);
        if ($gamePlayer && $gameMap) PathVisual.setTarget(x, y);
    };
    var _Game_Temp_clearDestination = Game_Temp.prototype.clearDestination;
    Game_Temp.prototype.clearDestination = function() {
        var wasValid = this.isDestinationValid();
        if (_Game_Temp_clearDestination) _Game_Temp_clearDestination.call(this);
        if (wasValid) PathVisual.clear(false);
    };
})();
