/*:
 * @plugindesc Tall Characters — stretches character sprites to 1.5x height only.
 * @author Your Name
 *
 * @param HeightMultiplier
 * @desc Vertical scale applied to character sprites. 1.5 = 150% height.
 * @default 1.5
 *
 * @param AffectBattleSprites
 * @desc Also scale actor battler sprites in battle. (true / false)
 * @default false
 *
 * @help
 * Stretches character sprites vertically without changing width.
 * Default is 1.5x height (50% taller).
 *
 * Covers on the map:
 *   - Player sprite
 *   - Follower sprites
 *   - Event sprites that use a character sheet
 *
 * Optionally covers:
 *   - Actor battlers in battle (set AffectBattleSprites = true)
 *
 * Tile-based events (chests, doors, switches) are skipped — they'd
 * stretch weirdly and weren't designed for it.
 *
 * No plugin commands. Just enable and set parameters.
 */

(function() {
    'use strict';

    var params       = PluginManager.parameters('TallCharacters');
    var heightMult   = parseFloat(params['HeightMultiplier']) || 1.5;
    var affectBattle = String(params['AffectBattleSprites']).toLowerCase() === 'true';

    // --- Map character sprites (player, followers, events) ---
    var _Sprite_Character_update = Sprite_Character.prototype.update;
    Sprite_Character.prototype.update = function() {
        _Sprite_Character_update.call(this);
        if (!this._character) return;
        // Skip tileset events — those are small object sprites, not characters.
        if (this.isTile && this.isTile()) return;
        this.scale.y = heightMult;
    };

    // --- Battle actor sprites (optional) ---
    if (affectBattle) {
        var _Sprite_Actor_update = Sprite_Actor.prototype.update;
        Sprite_Actor.prototype.update = function() {
            _Sprite_Actor_update.call(this);
            if (this._mainSprite) {
                this._mainSprite.scale.y = heightMult;
            }
        };
    }

})();