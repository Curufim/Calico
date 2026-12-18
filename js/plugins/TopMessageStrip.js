/*:
 * @plugindesc v1.2 Clean full-width top message strip with flicker-free transitions and punctuation-paused typewriter text.
 * @author
 *
 * @param Open SE
 * @desc SE filename (audio/se/) played when the message strip appears. Leave empty for none.
 * @default
 *
 * @param Close SE
 * @desc SE filename (audio/se/) played when the message strip disappears. Leave empty for none.
 * @default
 *
 * @param Strip Position
 * @desc Vertical placement of the strip (top or bottom).
 * @type select
 * @option top
 * @option bottom
 * @default top
 *
 * @help
 * TopMessageStrip.js (v1.2)
 * ==========================
 * Intercepts standard RPG Maker MV "Show Text" event commands and renders them
 * inside a solid, full-width horizontal strip at the top (or bottom) of the screen.
 *
 * Optional Name Tag:
 *   Include \n<Character Name> anywhere in the message text to display a custom
 *   name below the portrait. If omitted, it falls back to a matching Actor's name
 *   from the Database (based on the selected face image), or leaves the name blank.
 */
(function() {
    'use strict';

    var rawParams = PluginManager.parameters('TopMessageStrip');
    var params = (rawParams && Object.keys(rawParams).length > 0)
        ? rawParams
        : PluginManager.parameters('TopStripMessage');

    var OPEN_SE        = String(params['Open SE'] || '');
    var CLOSE_SE       = String(params['Close SE'] || '');
    var STRIP_POSITION = String(params['Strip Position'] || 'top').toLowerCase();

    // ================================================================
    // Customization — Colors, Sizing, Font, Shadow, Typewriter & Pauses
    // ================================================================
    var STRIP_BG_COLOR      = '#000000'; // Solid strip color
    var STRIP_OPACITY       = 255;       // 0-255 (255 = completely opaque)
    var STRIP_HEIGHT        = 136;       // Total strip height in px (fits portrait + name)
    var STRIP_PADDING_X     = 24;        // Left/right outer padding in px
    var HIDE_GRACE_FRAMES   = 6;         // Frames to wait before closing in case next Show Text starts

    var PORTRAIT_SIZE       = 96;        // Drawn face portrait size (square px)
    var PORTRAIT_OFFSET_Y   = 10;        // Top padding inside strip for portrait
    var NAME_GAP_Y          = 4;         // Space between portrait bottom and name
    var NAME_FONT_SIZE      = 15;        // Character name font size below portrait
    var NAME_TEXT_COLOR     = '#e6ecf7'; // Character name color

    var MESSAGE_FONT_SIZE   = 20;        // Main dialogue font size
    var MESSAGE_LINE_HEIGHT = 28;        // Line height for centered text block
    var MESSAGE_TEXT_COLOR  = '#ffffff'; // Main dialogue text color
    var TEXT_SHADOW_COLOR   = 'rgba(28, 34, 48, 0.85)'; // Slightly lifted dark shadow
    var TEXT_SHADOW_OFFSETX = 2;
    var TEXT_SHADOW_OFFSETY = 2;
    var TEXT_SHADOW_BLUR    = 2;

    // Typewriter timing (in frames at ~60 FPS)
    var TYPEWRITER_ENABLED  = true;
    var CHAR_DELAY_FRAMES   = 2;         // Base delay per character
    var COMMA_PAUSE_FRAMES  = 8;         // Short pause after ','
    var PERIOD_PAUSE_FRAMES = 20;        // Longer pause after '.'

    var SE_VOLUME           = 85;
    var SE_PITCH            = 100;

    function playStripSe(name) {
        if (!name) return;
        AudioManager.playSe({ name: name, volume: SE_VOLUME, pitch: SE_PITCH, pan: 0 });
    }

    function hasDialogueLines() {
        return !!(
            typeof $gameMessage !== 'undefined' &&
            $gameMessage &&
            Array.isArray($gameMessage._texts) &&
            $gameMessage._texts.length > 0 &&
            $gameMessage._texts.some(function(line) { return String(line || '').length > 0; })
        );
    }

    function safeAllText() {
        if (!hasDialogueLines()) return '';
        try {
            return String($gameMessage.allText() || '');
        } catch (e) {
            return Array.isArray($gameMessage._texts) ? $gameMessage._texts.join('\n') : '';
        }
    }

    function extractSpeakerName(rawText, faceName, faceIndex) {
        var name = '';
        var cleaned = String(rawText || '');

        var tagMatch = cleaned.match(/\\n<([^>]+)>/i);
        if (tagMatch) {
            name = tagMatch[1].trim();
            cleaned = cleaned.replace(/\\n<[^>]+>/gi, '');
        }

        if (!name && faceName && typeof $dataActors !== 'undefined') {
            for (var i = 1; i < $dataActors.length; i++) {
                var actor = $dataActors[i];
                if (actor && actor.faceName === faceName && actor.faceIndex === faceIndex) {
                    name = actor.name || '';
                    break;
                }
            }
        }

        return { name: name, text: cleaned.replace(/^\r?\n/, '') };
    }

    function hasQueuedShowTextInInterpreter(interp) {
        if (!interp || !Array.isArray(interp._list)) return false;
        if (interp._childInterpreter && interp._childInterpreter.isRunning && interp._childInterpreter.isRunning()) {
            if (hasQueuedShowTextInInterpreter(interp._childInterpreter)) return true;
        }
        var startIdx = (typeof interp._index === 'number') ? interp._index + 1 : 0;
        for (var i = startIdx; i < interp._list.length; i++) {
            var cmd = interp._list[i];
            if (!cmd) continue;
            if (cmd.code === 101) return true;
            if (cmd.code === 401 || cmd.code === 108 || cmd.code === 408 || cmd.code === 0) continue;
            break;
        }
        return false;
    }

    function isAnotherShowTextComingNext() {
        if (typeof $gameMap !== 'undefined' && $gameMap && $gameMap._interpreter && $gameMap._interpreter.isRunning()) {
            if (hasQueuedShowTextInInterpreter($gameMap._interpreter)) return true;
        }
        if (typeof $gameTroop !== 'undefined' && $gameTroop && $gameTroop._interpreter && $gameTroop._interpreter.isRunning()) {
            if (hasQueuedShowTextInInterpreter($gameTroop._interpreter)) return true;
        }
        return false;
    }

    function getPauseAfterChar(ch) {
        if (ch === '.') return PERIOD_PAUSE_FRAMES;
        if (ch === ',') return COMMA_PAUSE_FRAMES;
        return 0;
    }

    // ================================================================
    // Sprite_TopMessageStrip — Standalone Full-Width Message Strip
    // ================================================================
    function Sprite_TopMessageStrip() {
        this.initialize.apply(this, arguments);
    }
    Sprite_TopMessageStrip.prototype = Object.create(Sprite.prototype);
    Sprite_TopMessageStrip.prototype.constructor = Sprite_TopMessageStrip;

    Sprite_TopMessageStrip.prototype.initialize = function() {
        Sprite.prototype.initialize.call(this);
        this.visible = false;
        this._isShowing = false;
        this._hideGraceTimer = 0;
        this._waitFrames = 0;
        this._faceBmp = null;
        this._faceName = '';
        this._faceIndex = 0;
        this._speakerName = '';
        this._lines = [];
        this._fullText = '';
        this._revealedChars = 0;
        this._typeTimer = 0;
        this._typingDone = true;
        this._needsRedraw = false;

        this._width = Graphics.width || 960;
        this._height = STRIP_HEIGHT;
        this.x = 0;
        this.y = (STRIP_POSITION === 'bottom')
            ? Math.max(0, (Graphics.height || 540) - this._height)
            : 0;

        this._bgSprite = new Sprite(new Bitmap(this._width, this._height));
        this._bgSprite.opacity = STRIP_OPACITY;
        this._redrawBackground();
        this.addChild(this._bgSprite);

        this._contentSprite = new Sprite(new Bitmap(this._width, this._height));
        this.addChild(this._contentSprite);
    };

    Sprite_TopMessageStrip.prototype._redrawBackground = function() {
        var bmp = this._bgSprite.bitmap;
        bmp.clear();
        bmp.fillRect(0, 0, this._width, this._height, STRIP_BG_COLOR);
        bmp._setDirty();
    };

    Sprite_TopMessageStrip.prototype.isShowing = function() {
        return this._isShowing;
    };

    Sprite_TopMessageStrip.prototype._getVisibleLines = function() {
        if (!TYPEWRITER_ENABLED || this._typingDone) {
            return this._lines.length > 0 ? this._lines : [''];
        }

        var remaining = Math.max(0, this._revealedChars);
        var out = [];
        for (var i = 0; i < this._lines.length; i++) {
            var line = this._lines[i] || '';
            if (remaining <= 0) {
                out.push('');
            } else if (remaining >= line.length) {
                out.push(line);
                remaining -= line.length;
            } else {
                out.push(line.slice(0, remaining));
                remaining = 0;
            }
            // Account for newline character between lines if present
            if (i < this._lines.length - 1 && remaining > 0) {
                remaining = Math.max(0, remaining - 1);
            }
        }
        return out.length > 0 ? out : [''];
    };

    Sprite_TopMessageStrip.prototype._revealAllText = function() {
        this._revealedChars = this._fullText.length;
        this._typeTimer = 0;
        this._typingDone = true;
        this._redrawContent();
    };

    Sprite_TopMessageStrip.prototype.showCurrentMessage = function() {
        this._hideGraceTimer = 0;

        var rawText = safeAllText();
        var faceName = ($gameMessage && $gameMessage.faceName) ? ($gameMessage.faceName() || '') : '';
        var faceIndex = ($gameMessage && $gameMessage.faceIndex) ? ($gameMessage.faceIndex() || 0) : 0;

        var parsed = extractSpeakerName(rawText, faceName, faceIndex);
        this._speakerName = parsed.name;
        this._lines = parsed.text.split(/\r?\n/);
        this._fullText = this._lines.join('\n');

        this._faceName = faceName;
        this._faceIndex = faceIndex;
        if (faceName) {
            this._faceBmp = ImageManager.loadFace(faceName);
        } else {
            this._faceBmp = null;
        }

        if (!this._isShowing) {
            this._isShowing = true;
            this.visible = true;
            playStripSe(OPEN_SE);
        }

        if (TYPEWRITER_ENABLED && this._fullText.length > 0) {
            this._revealedChars = 1;
            this._typingDone = this._fullText.length <= 1;
            var firstChar = this._fullText.charAt(0);
            this._typeTimer = Math.max(1, CHAR_DELAY_FRAMES + getPauseAfterChar(firstChar));
        } else {
            this._revealedChars = this._fullText.length;
            this._typingDone = true;
            this._typeTimer = 0;
        }

        this._waitFrames = 4;
        this._needsRedraw = true;
        this._redrawContent();
    };

    Sprite_TopMessageStrip.prototype.hideStrip = function() {
        if (!this._isShowing) return;
        this._isShowing = false;
        this._hideGraceTimer = 0;
        this._typingDone = true;
        this.visible = false;
        this._contentSprite.bitmap.clear();
        playStripSe(CLOSE_SE);
    };

    Sprite_TopMessageStrip.prototype._redrawContent = function() {
        var bmp = this._contentSprite.bitmap;
        var ctx = bmp._context;
        bmp.clear();

        var hasFace = !!(this._faceName && this._faceBmp);
        var portraitX = STRIP_PADDING_X;
        var portraitY = PORTRAIT_OFFSET_Y;

        if (hasFace) {
            if (!this._faceBmp.isReady()) {
                this._needsRedraw = true;
            } else {
                var pw = Window_Base._faceWidth || 144;
                var ph = Window_Base._faceHeight || 144;
                var sx = (this._faceIndex % 4) * pw;
                var sy = Math.floor(this._faceIndex / 4) * ph;
                bmp.blt(this._faceBmp, sx, sy, pw, ph, portraitX, portraitY, PORTRAIT_SIZE, PORTRAIT_SIZE);
                this._needsRedraw = false;
            }
        } else {
            this._needsRedraw = false;
        }

        if (this._speakerName) {
            var nameX = hasFace ? portraitX : STRIP_PADDING_X;
            var nameW = hasFace ? PORTRAIT_SIZE : 140;
            var nameY = portraitY + PORTRAIT_SIZE + NAME_GAP_Y;

            ctx.save();
            ctx.font = 'bold ' + NAME_FONT_SIZE + 'px ' + ($gameSystem ? $gameSystem.mainFontFace ? $gameSystem.mainFontFace() : 'GameFont' : 'GameFont');
            ctx.fillStyle = NAME_TEXT_COLOR;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'top';
            ctx.shadowColor = TEXT_SHADOW_COLOR;
            ctx.shadowOffsetX = 1;
            ctx.shadowOffsetY = 1;
            ctx.shadowBlur = 1;
            ctx.fillText(this._speakerName, nameX + nameW * 0.5, nameY, nameW + 16);
            ctx.restore();
        }

        // Left-anchored inside the text area so characters never shift while typing.
        // Vertical centering stays locked to the full line count.
        var textAreaX = hasFace ? (portraitX + PORTRAIT_SIZE + 28) : STRIP_PADDING_X;
        var textAreaW = Math.max(100, this._width - textAreaX - STRIP_PADDING_X);

        var totalLines = this._lines.length > 0 ? this._lines.length : 1;
        var totalTextH = totalLines * MESSAGE_LINE_HEIGHT;
        var startY = (this._height - totalTextH) * 0.5 + MESSAGE_LINE_HEIGHT * 0.5;
        var visibleLines = this._getVisibleLines();

        ctx.save();
        ctx.font = MESSAGE_FONT_SIZE + 'px GameFont, sans-serif';
        ctx.fillStyle = MESSAGE_TEXT_COLOR;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.shadowColor = TEXT_SHADOW_COLOR;
        ctx.shadowOffsetX = TEXT_SHADOW_OFFSETX;
        ctx.shadowOffsetY = TEXT_SHADOW_OFFSETY;
        ctx.shadowBlur = TEXT_SHADOW_BLUR;

        for (var i = 0; i < totalLines; i++) {
            var lineText = visibleLines[i] || '';
            var drawY = startY + i * MESSAGE_LINE_HEIGHT;
            ctx.fillText(lineText, textAreaX, drawY, textAreaW);
        }
        ctx.restore();

        bmp._setDirty();
    };

    Sprite_TopMessageStrip.prototype._updateTypewriter = function() {
        if (!TYPEWRITER_ENABLED || this._typingDone) return;

        if (this._typeTimer > 0) {
            this._typeTimer--;
            return;
        }

        if (this._revealedChars < this._fullText.length) {
            var nextChar = this._fullText.charAt(this._revealedChars);
            this._revealedChars++;
            this._redrawContent();

            if (this._revealedChars >= this._fullText.length) {
                this._typingDone = true;
                this._typeTimer = 0;
            } else {
                this._typeTimer = Math.max(1, CHAR_DELAY_FRAMES + getPauseAfterChar(nextChar));
            }
        } else {
            this._typingDone = true;
        }
    };

    Sprite_TopMessageStrip.prototype.update = function() {
        Sprite.prototype.update.call(this);
        if (!this._isShowing) return;

        if (this._needsRedraw && this._faceBmp && this._faceBmp.isReady()) {
            this._redrawContent();
        }

        this._updateTypewriter();

        if (this._waitFrames > 0) {
            this._waitFrames--;
            return;
        }

        if (Input.isTriggered('ok') || Input.isTriggered('cancel') || TouchInput.isTriggered()) {
            if (!this._typingDone) {
                this._revealAllText();
            } else {
                $gameMessage.clear();
            }
        }
    };

    // ================================================================
    // Hook Scene_Map to drive the strip & suppress default Window_Message
    // ================================================================
    function attachTopMessageStrip(scene) {
        if (!scene) return;
        if (!scene._topMessageStrip) {
            scene._topMessageStrip = new Sprite_TopMessageStrip();
            scene.addChild(scene._topMessageStrip);
        }
    }

    function updateTopMessageStrip(scene) {
        if (!scene || !scene._topMessageStrip) return;
        var strip = scene._topMessageStrip;
        var hasText = hasDialogueLines();
        var allText = hasText ? safeAllText() : '';
        var faceName = ($gameMessage && $gameMessage.faceName) ? ($gameMessage.faceName() || '') : '';
        var faceIndex = ($gameMessage && $gameMessage.faceIndex) ? ($gameMessage.faceIndex() || 0) : 0;
        var sig = allText + '|' + faceName + '|' + faceIndex;

        if (hasText) {
            strip._hideGraceTimer = 0;
            if (!strip.isShowing() || strip._lastSignature !== sig) {
                strip.showCurrentMessage();
            }
            strip._lastSignature = sig;
        } else if (strip.isShowing()) {
            if (isAnotherShowTextComingNext()) {
                strip._hideGraceTimer = HIDE_GRACE_FRAMES;
                return;
            }
            if (strip._hideGraceTimer < HIDE_GRACE_FRAMES) {
                strip._hideGraceTimer++;
                return;
            }
            strip._lastSignature = '';
            strip.hideStrip();
        }
    }

    var _TSM_Scene_Map_createAllWindows = Scene_Map.prototype.createAllWindows;
    Scene_Map.prototype.createAllWindows = function() {
        _TSM_Scene_Map_createAllWindows.call(this);
        attachTopMessageStrip(this);
    };

    var _TSM_Scene_Map_update = Scene_Map.prototype.update;
    Scene_Map.prototype.update = function() {
        _TSM_Scene_Map_update.call(this);
        updateTopMessageStrip(this);
    };

    var _TSM_Window_Message_update = Window_Message.prototype.update;
    Window_Message.prototype.update = function() {
        if (hasDialogueLines() && SceneManager._scene && SceneManager._scene._topMessageStrip) {
            this.visible = false;
            return;
        }
        _TSM_Window_Message_update.call(this);
    };

    window.Sprite_TopMessageStrip = Sprite_TopMessageStrip;
})();