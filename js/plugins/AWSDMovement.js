/*:
 * @plugindesc Adds W/A/S/D movement (keeps arrow keys working).
 * @author 
 *
 * @help
 * W = Up, A = Left, S = Down, D = Right.
 * No plugin commands. Just enable it.
 */
(function() {
    Input.keyMapper[87] = 'up';    // W
    Input.keyMapper[65] = 'left';  // A
    Input.keyMapper[83] = 'down';  // S
    Input.keyMapper[68] = 'right'; // D

    // M30: stock MV binds W to 'pagedown' (actor swap). On the map W is
    // movement ('up'); in menus/scenes W keeps its stock 'pagedown' role.
    function wIsPagedown() {
        return !(typeof SceneManager !== 'undefined' && SceneManager._scene &&
                 typeof Scene_Map !== 'undefined' &&
                 SceneManager._scene instanceof Scene_Map);
    }
    var _Input_onKeyDown = Input._onKeyDown;
    Input._onKeyDown = function(event) {
        if (event.keyCode === 87) {
            if (this._shouldPreventDefault(event.keyCode)) {
                event.preventDefault();
            }
            if (wIsPagedown()) {
                this._currentState['pagedown'] = true;
                this._currentState['up'] = false;
            } else {
                this._currentState['up'] = true;
                this._currentState['pagedown'] = false;
            }
            return;
        }
        _Input_onKeyDown.call(this, event);
    };
    var _Input_onKeyUp = Input._onKeyUp;
    Input._onKeyUp = function(event) {
        if (event.keyCode === 87) {
            this._currentState['up'] = false;
            this._currentState['pagedown'] = false;
            return;
        }
        _Input_onKeyUp.call(this, event);
    };
})();