/*:
 * @plugindesc Adds W/A/S/D movement and Q/E page cycling (keeps arrow keys working).
 * @author 
 *
 * @help
 * W = Up, A = Left, S = Down, D = Right in every scene.
 * Q = PageUp, E = PageDown.
 * No plugin commands. Just enable it.
 */
(function() {
    Input.keyMapper[87] = 'up';       // W
    Input.keyMapper[65] = 'left';     // A
    Input.keyMapper[83] = 'down';     // S
    Input.keyMapper[68] = 'right';    // D
    Input.keyMapper[81] = 'pageup';   // Q
    Input.keyMapper[69] = 'pagedown'; // E
})();
