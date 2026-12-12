/*:
 * @plugindesc DevFastStart — skip title, instant fades, auto-continue. For testing only.
 * @author Your Name
 * @version 1.1
 *
 * @param SkipTitle
 * @desc Skip Scene_Title and jump straight into the game (new or loaded save).
 * @default true
 *
 * @param AutoContinue
 * @desc When skipping title, load the highest-numbered existing save instead of starting a new game.
 * @default false
 *
 * @param InstantFades
 * @desc Make all scene transitions near-instant (1 frame instead of ~30).
 * @default true
 *
 * @param AutoGameOver
 * @desc Skip the "press key after Game Over" wait, return to title immediately.
 * @default true
 *
 * @param AutoNewGameAfterGameOver
 * @desc When SkipTitle is on, Game Over restarts the game immediately.
 * @default true
 *
 * @help
 * ============================================================================
 * DEV / TESTING PLUGIN — REMOVE BEFORE PUBLISHING
 * ============================================================================
 *
 * Accepts: true / "true" / "TRUE" / "1" / "yes" / "on"  → enabled
 * Accepts: false / "false" / "FALSE" / "0" / "no" / "" / undefined → disabled
 *
 * Check the console for [DevFastStart] lines to see what was parsed.
 *
 * Turn all of these OFF before building for players.
 */

(function() {
    'use strict';

    // =========================================================================
    // ROBUST BOOLEAN PARSER
    // Accepts real booleans, any-case strings, numeric 1/0, and common words.
    // =========================================================================

    function parseBool(v, fallback) {
        if (v === undefined || v === null || v === '') return fallback;
        if (typeof v === 'boolean') return v;
        if (typeof v === 'number')  return v !== 0;
        var s = String(v).toLowerCase().trim();
        if (s === 'true'  || s === '1' || s === 'yes' || s === 'on')  return true;
        if (s === 'false' || s === '0' || s === 'no'  || s === 'off') return false;
        return fallback;
    }

    var params = PluginManager.parameters('DevFastStart');

    var skipTitle    = parseBool(params['SkipTitle'],                false);
    var autoContinue = parseBool(params['AutoContinue'],             false);
    var instantFades = parseBool(params['InstantFades'],             false);
    var autoGameOver = parseBool(params['AutoGameOver'],             false);
    var autoNewGame  = parseBool(params['AutoNewGameAfterGameOver'], false);

    // =========================================================================
    // DIAGNOSTICS — tell you exactly what was in the config
    // =========================================================================

    console.log('[DevFastStart] Raw params:', JSON.stringify(params));
    console.log('[DevFastStart] SkipTitle raw =',
                JSON.stringify(params['SkipTitle']),
                '(type:', typeof params['SkipTitle'], ')');
    console.log('[DevFastStart] Parsed:', {
        SkipTitle:               skipTitle,
        AutoContinue:            autoContinue,
        InstantFades:            instantFades,
        AutoGameOver:            autoGameOver,
        AutoNewGameAfterGameOver: autoNewGame
    });

    if (!params || Object.keys(params).length === 0) {
        console.warn('[DevFastStart] No parameters found. ' +
            'The plugin file must be named exactly "DevFastStart.js" ' +
            'and the @param names must match what\'s in the Plugin Manager.');
    }


    // =========================================================================
    // 1. SKIP TITLE
    // =========================================================================

    if (skipTitle) {
        Scene_Boot.prototype.start = function() {
            Scene_Base.prototype.start.call(this);
            SoundManager.preloadImportantSounds();

            if (DataManager.isBattleTest()) {
                DataManager.setupBattleTest();
                SceneManager.goto(Scene_Battle);
            } else if (DataManager.isEventTest()) {
                DataManager.setupEventTest();
                SceneManager.goto(Scene_Map);
            } else {
                this.checkPlayerLocation();

                var loaded = false;
                var lastId = 0;
                if (autoContinue) {
                    for (var i = 1; i <= DataManager.maxSavefiles(); i++) {
                        if (DataManager.savefileExists(i)) lastId = i;
                    }
                    if (lastId > 0 && DataManager.loadGame(lastId)) {
                        loaded = true;
                    }
                }

                if (loaded) {
                    console.log('[DevFastStart] Auto-continued save', lastId);
                    SceneManager.goto(Scene_Map);
                } else {
                    DataManager.setupNewGame();
                    SceneManager.goto(Scene_Map);
                }
            }
            this.updateDocumentTitle();
        };
    }


    // =========================================================================
    // 2. INSTANT FADES
    // =========================================================================

    if (instantFades) {
        Scene_Base.prototype.startFadeIn = function(duration, white) {
            this.createFadeSprite(white);
            this._fadeSign      = 1;
            this._fadeDuration  = 1;
            this._fadeSprite.opacity = 255;
        };

        Scene_Base.prototype.startFadeOut = function(duration, white) {
            this.createFadeSprite(white);
            this._fadeSign      = -1;
            this._fadeDuration  = 1;
            this._fadeSprite.opacity = 0;
        };
    }


    // =========================================================================
    // 3. AUTO GAME OVER
    // =========================================================================

    if (autoGameOver) {
        var _Scene_Gameover_update = Scene_Gameover.prototype.update;
        Scene_Gameover.prototype.update = function() {
            if (this.isActive() && !this.isBusy()) {
                if (skipTitle && autoNewGame) {
                    DataManager.setupNewGame();
                    SceneManager.goto(Scene_Map);
                } else {
                    this.goToTitle();
                }
                return;
            }
            _Scene_Gameover_update.call(this);
        };
    }

})();