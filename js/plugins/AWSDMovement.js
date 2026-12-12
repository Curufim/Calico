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
})();