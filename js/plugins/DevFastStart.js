/*:
 * @plugindesc DevFastStart — skip title, instant fades, auto-continue. For testing only.
 * @author Your Name
 * @version 1.2
 *
 * @param DevMode
 * @desc RELEASE GATE. Master switch: false disables every DevFastStart behavior regardless of the flags below. Must be explicitly true for dev use; ship with false or remove the plugin.
 * @default false
 *
 * @param SkipTitle
 * @desc Skip Scene_Title and jump straight into the game (new or loaded save). DevMode only.
 * @default false
 *
 * @param AutoContinue
 * @desc When skipping title, load the highest-numbered existing save instead of starting a new game.
 * @default false
 *
 * @param InstantFades
 * @desc Make all scene transitions near-instant (1 frame instead of ~30). DevMode only.
 * @default false
 *
 * @param AutoGameOver
 * @desc Skip the "press key after Game Over" wait. DevMode only.
 * @default false
 *
 * @param AutoNewGameAfterGameOver
 * @desc When SkipTitle is on, Game Over restarts the game immediately; otherwise Game Over returns to title. DevMode only.
 * @default false
 *
 * @help
 * ============================================================================
 * DEV / TESTING PLUGIN — RELEASE GATE
 * ============================================================================
 *
 * DevMode is the master gate. Release-safe posture:
 *   - Every parameter defaults to false, so a fresh registration is
 *     inert: title, fades and game over behave stock.
 *   - DevMode explicitly false disables all behavior below even if
 *     individual flags are true. Shipping build: DevMode false, or
 *     remove/disable the plugin entirely (preferred).
 *   - Dev use requires DevMode explicitly true plus the wanted flags.
 *   - Legacy registration without a DevMode parameter (pre-1.2): the
 *     explicit true flags already registered are honored so the dev
 *     flow does not break, and a console warning asks for DevMode to
 *     be registered explicitly. Register DevMode=true to confirm.
 *
 * Accepts: true / "true" / "TRUE" / "1" / "yes" / "on"  -> enabled
 * Accepts: false / "false" / "FALSE" / "0" / "no" / "" / undefined -> disabled
 *
 * Check the console for [DevFastStart] lines to see what was parsed.
 * Load order: anywhere before Scene_Boot runs (normal plugin list);
 * wrappers capture and guard previous methods.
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

    var params = PluginManager.parameters('DevFastStart') || {};

    var devModeRegistered = params['DevMode'] !== undefined &&
        params['DevMode'] !== null && params['DevMode'] !== '';
    var devMode    = parseBool(params['DevMode'], false);
    var skipTitle    = parseBool(params['SkipTitle'],                false);
    var autoContinue = parseBool(params['AutoContinue'],             false);
    var instantFades = parseBool(params['InstantFades'],             false);
    var autoGameOver = parseBool(params['AutoGameOver'],             false);
    var autoNewGame  = parseBool(params['AutoNewGameAfterGameOver'], false);

    // Release gate (MAJOR-19). Explicit DevMode=false wins over every
    // flag. A legacy registration with no DevMode parameter keeps the
    // already-explicit dev flags working (OP dev flow) with a warning;
    // a fresh registration has all flags false and stays inert.
    var gateOpen;
    if (devModeRegistered) {
        gateOpen = devMode;
    } else {
        gateOpen = skipTitle || autoContinue || instantFades ||
            autoGameOver || autoNewGame;
        if (gateOpen && window.console && console.warn) {
            console.warn('[DevFastStart] Legacy registration without ' +
                'DevMode: honoring explicit dev flags. Register ' +
                'DevMode=true to confirm dev use; ship DevMode=false ' +
                'or remove this plugin.');
        }
    }
    if (!gateOpen) {
        skipTitle = autoContinue = instantFades = false;
        autoGameOver = autoNewGame = false;
    }

    // =========================================================================
    // DIAGNOSTICS — tell you exactly what was in the config
    // =========================================================================

    console.log('[DevFastStart] Raw params:', JSON.stringify(params));
    console.log('[DevFastStart] SkipTitle raw =',
                JSON.stringify(params['SkipTitle']),
                '(type:', typeof params['SkipTitle'], ')');
    console.log('[DevFastStart] Parsed:', {
        DevMode:                 devMode,
        GateOpen:                gateOpen,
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
        // Wrap, never replace: battle/event test and every non-skip
        // path delegate to the captured stock start. Only the title
        // branch diverges (new game / auto-continue instead of
        // Scene_Title); Window_TitleCommand.initCommandPosition is
        // deliberately not called because no title is shown.
        var _Scene_Boot_start = Scene_Boot.prototype.start;
        Scene_Boot.prototype.start = function() {
            if (DataManager.isBattleTest() || DataManager.isEventTest()) {
                if (_Scene_Boot_start) _Scene_Boot_start.call(this);
                return;
            }
            Scene_Base.prototype.start.call(this);
            SoundManager.preloadImportantSounds();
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
            this.updateDocumentTitle();
        };
    }


    // =========================================================================
    // 2. INSTANT FADES
    // =========================================================================

    if (instantFades) {
        // Wrap stock fades, then clamp duration to 1 frame. Stock
        // sprite creation, sign and starting opacity stay authoritative.
        var _Scene_Base_startFadeIn = Scene_Base.prototype.startFadeIn;
        Scene_Base.prototype.startFadeIn = function(duration, white) {
            if (_Scene_Base_startFadeIn) {
                _Scene_Base_startFadeIn.call(this, duration, white);
            } else {
                this.createFadeSprite(white);
                this._fadeSign = 1;
                if (this._fadeSprite) this._fadeSprite.opacity = 255;
            }
            this._fadeDuration = 1;
        };

        var _Scene_Base_startFadeOut = Scene_Base.prototype.startFadeOut;
        Scene_Base.prototype.startFadeOut = function(duration, white) {
            if (_Scene_Base_startFadeOut) {
                _Scene_Base_startFadeOut.call(this, duration, white);
            } else {
                this.createFadeSprite(white);
                this._fadeSign = -1;
                if (this._fadeSprite) this._fadeSprite.opacity = 0;
            }
            this._fadeDuration = 1;
        };
    }


    // =========================================================================
    // 3. AUTO GAME OVER
    // =========================================================================

    if (autoGameOver) {
        var _Scene_Gameover_update = Scene_Gameover.prototype.update;
        Scene_Gameover.prototype.update = function() {
            if (this.isActive() && !this.isBusy()) {
                // Consistent with boot: skip-title + auto-new-game
                // restarts in map; every other combination returns
                // to title (stock gotoTitle; the former goToTitle
                // call named a method that does not exist).
                if (skipTitle && autoNewGame) {
                    DataManager.setupNewGame();
                    SceneManager.goto(Scene_Map);
                } else if (typeof this.gotoTitle === 'function') {
                    this.gotoTitle();
                } else {
                    SceneManager.goto(Scene_Title);
                }
                return;
            }
            if (_Scene_Gameover_update) _Scene_Gameover_update.call(this);
        };
    }

})();