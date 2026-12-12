/*:
 * @plugindesc v2.0 Speech bubble message window. Auto-sizes, appears above the speaker, draws a pointer arrow. No face image. Layered two-rectangle background with per-message random offset. Pop in/out animation. Dimmed centered choice/input prompts.
 * @author 
 *
 * @param Max Width
 * @desc Maximum width of the message window in pixels.
 * @default 480
 *
 * @param Padding
 * @desc Default padding inside the window in pixels.
 * @default 14
 *
 * @param Extra Left Padding
 * @desc Extra padding applied only to the left side of the text.
 * @default 6
 *
 * @param Background Color
 * @desc Default bubble background color (any CSS color).
 * @default rgba(0, 0, 0, 0.85)
 *
 * @param Border Color
 * @desc Bubble border color.
 * @default rgba(255, 255, 255, 0.35)
 *
 * @param Text Color
 * @desc Default text color.
 * @default #ffffff
 *
 * @param Font Size
 * @desc Default font size in pixels.
 * @default 24
 *
 * @param Offset Above Speaker
 * @desc Distance in pixels between speaker's center and the nearest window edge.
 * @default 56
 *
 * @param Arrow Width
 * @desc Width of the pointer arrow in pixels.
 * @default 22
 *
 * @param Arrow Height
 * @desc Height of the pointer arrow in pixels.
 * @default 14
 *
 * @param Text Speed
 * @desc Frames per character. 1 = 60cps, 2 = 30cps, 3 = 20cps, 0 = instant.
 * @default 1
 *
 * @param Back Offset Max
 * @desc Maximum magnitude of the random per-message offset (>= 2). Pool is {+/-2..+/-N}.
 * @default 4
 *
 * @param Back Rotation
 * @desc Base rotation of the back rectangle, in degrees. Sign matches offset sign.
 * @default 3
 *
 * @param Pop Speed
 * @desc Openness change per frame during pop-in/out. 16 = ~16 frames. Higher = snappier.
 * @default 16
 *
 * @param Dim Opacity
 * @desc Screen dim strength when choices/input are active. 0-255.
 * @default 170
 *
 * @param Dim Fade Speed
 * @desc Per-frame interpolation for dim fade. 0.15 = smooth, 0.3 = snappy.
 * @default 0.15
 *
 * @help
 * Phase 2 – Speech bubble message window
 * ======================================
 *
 * New in Phase 2:
 *   - Pop-in / pop-out animation for all bubble windows
 *   - Screen dim when choices or number input are active
 *   - Centered, bubble-styled choice list and number input
 *
 * SPEAKER CONTROL CODES
 * ---------------------
 *   \SPK[3]         Attach bubble to map event with ID 3
 *   \SPK[player]    Attach bubble to the player
 *   \SPK[this]      Attach to auto-detected event
 *   \SPK[none]      No speaker (bubble centered on screen)
 *   \SPK            Shorthand for \SPK[this]
 *
 * STYLE CONTROL CODES (per message, auto-reset)
 * ---------------------------------------------
 *   \SPKSIZE[n]         Font size override
 *   \SPKCOLOR[#hex]     Text color
 *   \SPKBG[css-color]   Bubble background (also recolors arrow + back rect)
 *   \SPKPAD[n]          Padding override
 *
 * SPEAKER NAME
 * ------------
 *   \SPKNAME            Inserts speaker's name. Must appear AFTER \SPK[id].
 */
(function() {
    var params = PluginManager.parameters('MessageAtl');
    var MAX_WIDTH      = Number(params['Max Width']            || 480);
    var PADDING        = Number(params['Padding']              || 14);
    var LEFT_EXTRA     = Number(params['Extra Left Padding']   || 6);
    var BG_COLOR       = String(params['Background Color']     || 'rgba(0, 0, 0, 0.85)');
    var BORDER_COLOR   = String(params['Border Color']         || 'rgba(255, 255, 255, 0.35)');
    var TEXT_COLOR     = String(params['Text Color']           || '#ffffff');
    var FONT_SIZE      = Number(params['Font Size']            || 24);
    var OFFSET_ABOVE   = Number(params['Offset Above Speaker'] || 56);
    var ARROW_W        = Number(params['Arrow Width']          || 22);
    var ARROW_H        = Number(params['Arrow Height']         || 14);
    var TEXT_SPEED     = Number(params['Text Speed']           || 1);
    var BACK_OFFSET_MAX = Math.max(2, Number(params['Back Offset Max'] || 4));
    var BACK_ROTATION   = Number(params['Back Rotation']    || 3) * Math.PI / 180;
    var POP_SPEED       = Math.max(1, Number(params['Pop Speed']       || 16));
    var DIM_OPACITY     = Math.max(0, Math.min(255, Number(params['Dim Opacity']    || 170)));
    var DIM_FADE_SPEED  = Number(params['Dim Fade Speed']   || 0.15);

    var OFFSET_POOL = (function(max) {
        var pool = [];
        for (var v = 2; v <= max; v++) { pool.push(v); pool.push(-v); }
        return pool;
    })(BACK_OFFSET_MAX);

    // ================================================================
    // Helpers
    // ================================================================
    function easeOutBack(t) {
        var c1 = 1.70158;
        var c3 = c1 + 1;
        return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
    }

    function drawRectBitmap(w, h, fillColor) {
        var bitmap = new Bitmap(w, h);
        bitmap.fillRect(0, 0, w, h, fillColor);
        var ctx = bitmap._context;
        ctx.save();
        ctx.strokeStyle = BORDER_COLOR;
        ctx.lineWidth = 2;
        ctx.strokeRect(1, 1, w - 2, h - 2);
        ctx.restore();
        bitmap._setDirty();
        return bitmap;
    }

    function setupBubble(win) {
        win._margin = 0;
        if (win._windowBackSprite)  { win._windowBackSprite.visible = false;  win._windowBackSprite.alpha = 0; }
        if (win._windowFrameSprite) { win._windowFrameSprite.visible = false; win._windowFrameSprite.alpha = 0; }
        if (!win._bubbleFrontSprite) {
            win._bubbleBackSprite  = new Sprite(new Bitmap(1, 1));
            win._bubbleFrontSprite = new Sprite(new Bitmap(1, 1));
            win.addChildAt(win._bubbleBackSprite, 0);
            win.addChildAt(win._bubbleFrontSprite, 1);
        }
        win._backOffsetCurrent = null;
        win._messageBGColor    = null;
        win._messageTextColor  = null;
        win._messageFontSize   = null;
    }

    function centerContents(win) {
        var sprite = win._windowContentsSprite;
        if (!sprite) return;
        var pad = win.padding;
        var cw = win._width  - pad * 2;
        var ch = win._height - pad * 2;
        var t = win._openness / 255;
        var scale = t >= 1 ? 1 : t;
        sprite.scale.x = scale;
        sprite.scale.y = scale;
        sprite.x = pad + cw * (1 - scale) / 2;
        sprite.y = pad + ch * (1 - scale) / 2;
    }

    // ================================================================
    // Speaker auto-detect
    // ================================================================
    var _GI_command101 = Game_Interpreter.prototype.command101;
    Game_Interpreter.prototype.command101 = function() {
        if (!$gameMessage.isBusy()) {
            $gameMessage._pendingSpeaker = (this._eventId > 0)
                ? $gameMap.event(this._eventId)
                : null;
        }
        return _GI_command101.call(this);
    };

    var _GM_clear = Game_Message.prototype.clear;
    Game_Message.prototype.clear = function() {
        _GM_clear.call(this);
        this._pendingSpeaker = null;
    };

    // ================================================================
    // Window_Message – init
    // ================================================================
    var _WM_initialize = Window_Message.prototype.initialize;
    Window_Message.prototype.initialize = function(x, y, width, height) {
        _WM_initialize.call(this, x, y, width, height);
        setupBubble(this);
        this._bubbleSpeaker = null;
        this._messagePadding = null;
        this._refreshBubbleBack();
        this._refreshFrame();
    };

    Window_Message.prototype.standardPadding = function() {
        return (this._messagePadding != null) ? this._messagePadding : PADDING;
    };
    Window_Message.prototype.lineHeight = function() {
        var size = this._messageFontSize || FONT_SIZE;
        return (size > 0 ? size : 28) + 8;
    };
    Window_Message.prototype.drawMessageFace = function() { /* none */ };
    Window_Message.prototype._hasArrow = function() { return true; };

    var _WM_newPage = Window_Message.prototype.newPage;
    Window_Message.prototype.newPage = function(textState) {
        _WM_newPage.call(this, textState);
        var leftX = this.standardPadding() + LEFT_EXTRA;
        textState.x = leftX;
        textState.startX = leftX;
        if (textState.y == null)      textState.y      = this.standardPadding();
        if (textState.startY == null) textState.startY = textState.y;
    };

    var _WM_resetFontSettings = Window_Message.prototype.resetFontSettings;
    Window_Message.prototype.resetFontSettings = function() {
        _WM_resetFontSettings.call(this);
        this.contents.textColor = this._messageTextColor || TEXT_COLOR;
        var size = this._messageFontSize || FONT_SIZE;
        if (size > 0) this.contents.fontSize = size;
    };

    // ================================================================
    // Pop animation speed
    // ================================================================
        Window_Message.prototype.updateOpen = function() {
        if (this._opening) {
            this._openness = Math.min(255, this._openness + POP_SPEED);
            if (this._openness >= 255) {
                this._opening = false;
            }
        }
    };

    Window_Message.prototype.updateClose = function() {
        if (this._closing) {
            this._openness = Math.max(0, this._openness - POP_SPEED);
            if (this._openness <= 0) {
                this._closing = false;
            }
        }
    };

    // ================================================================
    // Bubble drawing
    // ================================================================
    Window_Message.prototype._refreshBubbleBack = function() {
        if (!this._bubbleFrontSprite || !this._bubbleBackSprite) return;
        var w = this._width, h = this._height;
        if (w <= 0 || h <= 0) return;

        var fill = this._messageBGColor || BG_COLOR;
        var off  = this._backOffsetCurrent != null ? this._backOffsetCurrent : this._pickBackOffset();
        this._backOffsetCurrent = off;
        var rot = BACK_ROTATION * (off > 0 ? 1 : -1);

        this._bubbleFrontSprite.bitmap = drawRectBitmap(w, h, fill);
        this._bubbleFrontSprite.anchor.x = 0.5;
        this._bubbleFrontSprite.anchor.y = 0.5;
        this._bubbleFrontSprite.x = w / 2;
        this._bubbleFrontSprite.y = h / 2;
        this._bubbleFrontSprite.rotation = 0;

        this._bubbleBackSprite.bitmap = drawRectBitmap(w, h, fill);
        this._bubbleBackSprite.anchor.x = 0.5;
        this._bubbleBackSprite.anchor.y = 0.5;
        this._bubbleBackSprite.x = w / 2 + off;
        this._bubbleBackSprite.y = h / 2 + off;
        this._bubbleBackSprite.rotation = rot;

        if (this._hasArrow()) this._drawArrowSprite();
        this._syncBubbleSprites();
    };

    Window_Message.prototype._refreshBack = function() {
        if (this._windowBackSprite) { this._windowBackSprite.visible = false; this._windowBackSprite.alpha = 0; }
        this._refreshBubbleBack();
    };

    Window_Message.prototype._refreshFrame = function() {
        if (this._windowFrameSprite) { this._windowFrameSprite.visible = false; this._windowFrameSprite.alpha = 0; }
    };

    Window_Message.prototype._pickBackOffset = function() {
        return OFFSET_POOL[Math.floor(Math.random() * OFFSET_POOL.length)];
    };
    Window_Message.prototype._getBackOffset = function() {
        if (this._backOffsetCurrent == null) this._backOffsetCurrent = this._pickBackOffset();
        return this._backOffsetCurrent;
    };

    Window_Message.prototype._syncBubbleSprites = function() {
        if (!this._bubbleFrontSprite || !this._bubbleBackSprite) return;
        var t = this._openness / 255;
        var scale = t >= 1 ? 1 : (this._opening ? Math.max(0.001, easeOutBack(t)) : t);
        var alpha = Math.min(1, t * 2);
        this._bubbleFrontSprite.scale.x = scale;
        this._bubbleFrontSprite.scale.y = scale;
        this._bubbleFrontSprite.visible = scale > 0.02;
        this._bubbleFrontSprite.alpha = alpha;
        this._bubbleBackSprite.scale.x = scale;
        this._bubbleBackSprite.scale.y = scale;
        this._bubbleBackSprite.visible = scale > 0.02;
        this._bubbleBackSprite.alpha = alpha;
    };

    Window_Message.prototype.updateBackground = function() {
        this._background = 0;
        if (this._windowBackSprite) { this._windowBackSprite.visible = false; this._windowBackSprite.alpha = 0; }
        this._syncBubbleSprites();
    };

    Window_Message.prototype.updatePauseSign = function() {
        if (this._windowPauseSignSprite) { this._windowPauseSignSprite.visible = false; this._windowPauseSignSprite.alpha = 0; }
    };
    Window_Message.prototype._refreshPauseSign = function() {
        if (this._windowPauseSignSprite) { this._windowPauseSignSprite.visible = false; this._windowPauseSignSprite.alpha = 0; }
    };

    // ================================================================
    // Control codes
    // ================================================================
    Window_Message.prototype._resolveSpeakerTarget = function(target) {
        var t = String(target).toLowerCase();
        if (t === 'none' || t === 'null' || t === '0') return null;
        if (t === 'player') return $gamePlayer;
        if (t === 'this')   return $gameMessage._pendingSpeaker || null;
        var id = Number(target);
        if (!isNaN(id) && id > 0) return $gameMap.event(id);
        return null;
    };

    Window_Message.prototype._speakerName = function() {
        var s = this._bubbleSpeaker;
        if (!s) return '';
        if (s.isPlayer && s.isPlayer()) return $gameParty.leader() ? $gameParty.leader().name() : '';
        var id = s._eventId || 0;
        if (id > 0 && $dataMap && $dataMap.events[id]) return $dataMap.events[id].name || '';
        return '';
    };

    var _WM_convertEscapeCharacters = Window_Message.prototype.convertEscapeCharacters;
    Window_Message.prototype.convertEscapeCharacters = function(text) {
        text = _WM_convertEscapeCharacters.call(this, text);
        var self = this;

        this._messageBGColor   = null;
        this._messageTextColor = null;
        this._messageFontSize  = null;
        this._messagePadding   = null;
        this._bubbleSpeaker    = $gameMessage._pendingSpeaker || null;

        var found = false;
        text = text.replace(/\x1bSPK\[([^\]]+)\]/gi, function(m, target) {
            if (!found) { self._bubbleSpeaker = self._resolveSpeakerTarget(target); found = true; }
            return '';
        });
        text = text.replace(/\x1bSPK(?![\[\w])/gi, function() {
            if (!found) { self._bubbleSpeaker = self._resolveSpeakerTarget('this'); found = true; }
            return '';
        });
        text = text.replace(/\x1bSPKNAME/gi, function() { return self._speakerName(); });
        text = text.replace(/\x1bSPKSIZE\[(\d+)\]/gi, function(m, n) { self._messageFontSize = Number(n); return ''; });
        text = text.replace(/\x1bSPKCOLOR\[([^\]]+)\]/gi, function(m, c) { self._messageTextColor = c; return ''; });
        text = text.replace(/\x1bSPKBG\[([^\]]+)\]/gi, function(m, c) { self._messageBGColor = c; return ''; });
        text = text.replace(/\x1bSPKPAD\[(\d+)\]/gi, function(m, n) { self._messagePadding = Number(n); return ''; });
        return text;
    };

    // ================================================================
    // Auto-size
    // ================================================================
    Window_Message._measureBitmap = null;
    Window_Message.prototype._getMeasureBitmap = function() {
        if (!Window_Message._measureBitmap) Window_Message._measureBitmap = new Bitmap(1, 1);
        var mb = Window_Message._measureBitmap;
        mb.fontFace = this.contents.fontFace || 'GameFont';
        mb.fontSize = this._messageFontSize || FONT_SIZE || 28;
        return mb;
    };

    Window_Message.prototype._wrapLine = function(line, maxWidth, mb) {
        if (mb.measureTextWidth(line) <= maxWidth) return [line];
        var lines = [], current = '';
        for (var i = 0; i < line.length; i++) {
            var test = current + line[i];
            if (mb.measureTextWidth(test) > maxWidth && current.length > 0) {
                lines.push(current);
                current = line[i];
            } else {
                current = test;
            }
        }
        if (current.length > 0) lines.push(current);
        return lines;
    };

    Window_Message.prototype.computeSize = function() {
        if (!this._textState) return;
        var mb = this._getMeasureBitmap();
        var rawLines = this._textState.text.split('\n');
        var lines = [];
        for (var i = 0; i < rawLines.length; i++) {
            var wrapped = this._wrapLine(rawLines[i], MAX_WIDTH, mb);
            for (var j = 0; j < wrapped.length; j++) lines.push(wrapped[j]);
        }
        var maxW = 0;
        for (var k = 0; k < lines.length; k++) {
            var w = mb.measureTextWidth(lines[k]);
            if (w > maxW) maxW = w;
        }
        var pad = this.standardPadding();
        var width  = Math.ceil(maxW) + pad * 2 + 4 + LEFT_EXTRA;
        var height = lines.length * this.lineHeight() + pad * 2;
        width  = Math.max(width,  140);
        height = Math.max(height, this.lineHeight() + pad * 2);
        width  = Math.min(width,  MAX_WIDTH + pad * 2 + 4 + LEFT_EXTRA);
        this.width  = width;
        this.height = height;
        this._refreshBubbleBack();
        this._refreshFrame();
        this.createContents();
        this.resetFontSettings();
    };

    // ================================================================
    // Placement
    // ================================================================
    Window_Message.prototype.getSpeakerScreenPosition = function(speaker) {
        if (!speaker) return null;
        var tileW = $gameMap.tileWidth();
        var tileH = $gameMap.tileHeight();
        var cx = $gameMap.adjustX(speaker._realX) - $gameMap.displayX();
        var cy = $gameMap.adjustY(speaker._realY) - $gameMap.displayY();
        var sx = cx * tileW + tileW / 2;
        var sy = cy * tileH + tileH / 2;
        var cam = window.$gameCamera;
        if (cam && cam.zoom && cam.zoom !== 1) {
            var ccx = Graphics.width / 2;
            var ccy = Graphics.height / 2;
            sx = ccx + (sx - ccx) * cam.zoom;
            sy = ccy + (sy - ccy) * cam.zoom;
        }
        return { x: sx, y: sy };
    };

    Window_Message.prototype.updatePlacement = function() {
        if (!this._textState) return;
        if (this._needsResize) { this.computeSize(); this._needsResize = false; }
        this._positionType = $gameMessage.positionType();

        var speaker = this._bubbleSpeaker;
        var placed = false;
        this._arrowAbove = true;

        if (speaker && !this.isClosed()) {
            var pos = this.getSpeakerScreenPosition(speaker);
            if (pos) {
                var aboveY = pos.y - OFFSET_ABOVE - this.height;
                var belowY = pos.y + OFFSET_ABOVE;
                if (aboveY >= 0) {
                    this.x = Math.round(pos.x - this.width / 2);
                    this.y = Math.round(aboveY);
                    this._arrowAbove = true;
                } else {
                    this.x = Math.round(pos.x - this.width / 2);
                    this.y = Math.round(belowY);
                    this._arrowAbove = false;
                }
                placed = true;
            }
        }
        if (!placed) {
            this.x = Math.round((Graphics.boxWidth  - this.width)  / 2);
            this.y = Math.round((Graphics.boxHeight - this.height) / 2);
        }
        this.x = Math.max(0, Math.min(this.x, Graphics.boxWidth  - this.width));
        this.y = Math.max(0, Math.min(this.y, Graphics.boxHeight - this.height));
        this.updateArrow();
    };

    // ================================================================
    // Arrow
    // ================================================================
    Window_Message.prototype._drawArrowSprite = function() {
        if (!this._arrowSprite) {
            this._arrowSprite = new Sprite(new Bitmap(ARROW_W, ARROW_H));
            this._arrowSprite.anchor.x = 0.5;
            this._arrowSprite.anchor.y = 0;
            this.addChild(this._arrowSprite);
        }
        var bitmap = this._arrowSprite.bitmap;
        var cx = ARROW_W / 2;
        bitmap.clear();
        var ctx = bitmap._context;
        ctx.save();
        ctx.fillStyle   = this._messageBGColor || BG_COLOR;
        ctx.strokeStyle = BORDER_COLOR;
        ctx.lineWidth   = 2;
        ctx.beginPath();
        ctx.moveTo(cx - ARROW_W / 2, 1);
        ctx.lineTo(cx + ARROW_W / 2, 1);
        ctx.lineTo(cx,               ARROW_H - 1);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        bitmap._setDirty();
    };

    Window_Message.prototype.updateArrow = function() {
        if (!this._arrowSprite) this._drawArrowSprite();
        if (!this._hasArrow() || !this._bubbleSpeaker || this._openness < 240) {
            this._arrowSprite.visible = false;
            return;
        }
        var pos = this.getSpeakerScreenPosition(this._bubbleSpeaker);
        if (!pos) { this._arrowSprite.visible = false; return; }
        this._arrowSprite.x = pos.x - this.x;
        this._arrowSprite.y = this._arrowAbove ? this.height : 0;
        this._arrowSprite.scale.y = this._arrowAbove ? 1 : -1;
        this._arrowSprite.opacity = this.openness;
        this._arrowSprite.visible = this.openness > 0;
    };

    // ================================================================
    // Text speed
    // ================================================================
    var _WM_processNormalCharacter = Window_Message.prototype.processNormalCharacter;
    Window_Message.prototype.processNormalCharacter = function(textState) {
        _WM_processNormalCharacter.call(this, textState);
        if (!this._showFast && !this._lineShowFast) this._waitCount = Math.max(0, TEXT_SPEED);
    };

    // ================================================================
    // Lifecycle
    // ================================================================
    var _WM_startMessage = Window_Message.prototype.startMessage;
    Window_Message.prototype.startMessage = function() {
        this._needsResize = true;
        this._backOffsetCurrent = this._pickBackOffset();
        _WM_startMessage.call(this);
    };

    var _WM_update = Window_Message.prototype.update;
    Window_Message.prototype.update = function() {
        _WM_update.call(this);
        centerContents(this);
        this._syncBubbleSprites();
        this.updatePlacement();
    };

    // ================================================================
    // Scene_Map dim overlay
    // ================================================================
    var _Scene_Map_createDisplayObjects = Scene_Map.prototype.createDisplayObjects;
    Scene_Map.prototype.createDisplayObjects = function() {
        _Scene_Map_createDisplayObjects.call(this);
        var bitmap = new Bitmap(Graphics.width, Graphics.height);
        bitmap.fillRect(0, 0, Graphics.width, Graphics.height, 'rgba(0,0,0,1)');
        var dim = new Sprite(bitmap);
        dim.opacity = 0;
        var idx = this.getChildIndex(this._windowLayer);
        if (idx < 0) idx = 1;
        this.addChildAt(dim, idx);
        this._dimOverlay = dim;
    };

    var _Scene_Map_update = Scene_Map.prototype.update;
    Scene_Map.prototype.update = function() {
        _Scene_Map_update.call(this);
        this._updateDimOverlay();
    };

    Scene_Map.prototype._updateDimOverlay = function() {
        if (!this._dimOverlay) return;
        var target = 0;
        var mw = this._messageWindow;
        if (mw) {
            var cw = mw._choiceListWindow;
            var nw = mw._numberInputWindow;
            if (cw && (cw.isOpen() || cw.isOpening())) target = DIM_OPACITY;
            if (nw && (nw.isOpen() || nw.isOpening())) target = DIM_OPACITY;
        }
        var cur = this._dimOverlay.opacity;
        this._dimOverlay.opacity = cur + (target - cur) * DIM_FADE_SPEED;
    };

    // ================================================================
    // Choice list & number input – bubble style
    // ================================================================
    function applyBubbleAliases(proto) {
        proto._refreshBack         = Window_Message.prototype._refreshBack;
        proto._refreshFrame        = Window_Message.prototype._refreshFrame;
        proto._refreshBubbleBack   = Window_Message.prototype._refreshBubbleBack;
        proto._syncBubbleSprites   = Window_Message.prototype._syncBubbleSprites;
        proto._drawArrowSprite     = Window_Message.prototype._drawArrowSprite;
        proto._pickBackOffset      = Window_Message.prototype._pickBackOffset;
        proto._getBackOffset       = Window_Message.prototype._getBackOffset;
        proto.updateBackground     = Window_Message.prototype.updateBackground;
        proto.updatePauseSign      = Window_Message.prototype.updatePauseSign;
        proto._refreshPauseSign    = Window_Message.prototype._refreshPauseSign;
        proto.updateOpen           = Window_Message.prototype.updateOpen;
        proto.updateClose          = Window_Message.prototype.updateClose;
        proto._hasArrow = function() { return false; };
    }
    applyBubbleAliases(Window_ChoiceList.prototype);
    applyBubbleAliases(Window_NumberInput.prototype);

        // ---- Choice list ----
    var _WCL_initialize = Window_ChoiceList.prototype.initialize;
    Window_ChoiceList.prototype.initialize = function(messageWindow) {
        _WCL_initialize.call(this, messageWindow);
        setupBubble(this);
        this._refreshBack();
    };

    Window_ChoiceList.prototype.standardPadding = function() { return PADDING; };
    Window_ChoiceList.prototype.lineHeight = function() {
        return (FONT_SIZE > 0 ? FONT_SIZE : 28) + 8;
    };
    Window_ChoiceList.prototype.itemHeight = function() { return this.lineHeight(); };
    Window_ChoiceList.prototype.textPadding = function() { return PADDING + LEFT_EXTRA; };

    Window_ChoiceList.prototype.windowWidth = function() {
        var width = this.maxChoiceWidth() + this.padding * 2 + 16;
        return Math.min(width, MAX_WIDTH + PADDING * 2);
    };

    Window_ChoiceList.prototype.updatePlacement = function() {
        this.width  = this.windowWidth();
        this.height = this.windowHeight();
        this.x = Math.round((Graphics.boxWidth  - this.width)  / 2);
        this.y = Math.round((Graphics.boxHeight - this.height) / 2);
    };

    Window_ChoiceList.prototype.resetFontSettings = function() {
        Window_Base.prototype.resetFontSettings.call(this);
        this.contents.fontSize  = FONT_SIZE;
        this.contents.textColor = TEXT_COLOR;
    };

    // Hide MV's windowskin cursor and redraw with our own highlight
    Window_ChoiceList.prototype._refreshCursor = function() {
        if (this._windowCursorSprite) this._windowCursorSprite.visible = false;
        this.refresh();
    };

    // Hide the windowskin-based cancel button and scroll arrows
    Window_ChoiceList.prototype._refreshCancelButton = function() {
        if (this._cancelButton) this._cancelButton.visible = false;
    };
    Window_ChoiceList.prototype.updateArrows = function() {
        if (this._upArrowSprite)   this._upArrowSprite.visible   = false;
        if (this._downArrowSprite) this._downArrowSprite.visible = false;
    };

    Window_ChoiceList.prototype.drawItem = function(index) {
        var bg = this.itemRect(index);
        if (index === this._index && this.active) {
            this.contents.fillRect(bg.x, bg.y, bg.width, bg.height, 'rgba(255,255,255,0.18)');
        }
        var rect = this.itemRectForText(index);
        this.contents.textColor = TEXT_COLOR;
        this.contents.fontSize  = FONT_SIZE;
        this.drawText(this.commandName(index), rect.x, rect.y, rect.width, 'left');
    };

    var _WCL_start = Window_ChoiceList.prototype.start;
    Window_ChoiceList.prototype.start = function() {
        this._backOffsetCurrent = null;
        _WCL_start.call(this);
    };

    var _WCL_update = Window_ChoiceList.prototype.update;
    Window_ChoiceList.prototype.update = function() {
        _WCL_update.call(this);
        centerContents(this);
        this._syncBubbleSprites();
    };

        // ---- Number input ----
    var _WNI_initialize = Window_NumberInput.prototype.initialize;
    Window_NumberInput.prototype.initialize = function(messageWindow) {
        _WNI_initialize.call(this, messageWindow);
        setupBubble(this);
        this._refreshBack();
    };

    Window_NumberInput.prototype.standardPadding = function() { return PADDING; };
    Window_NumberInput.prototype.lineHeight = function() {
        return (FONT_SIZE > 0 ? FONT_SIZE : 28) + 8;
    };
    Window_NumberInput.prototype.itemHeight = function() { return this.lineHeight(); };

    Window_NumberInput.prototype.resetFontSettings = function() {
        Window_Base.prototype.resetFontSettings.call(this);
        this.contents.fontSize  = FONT_SIZE;
        this.contents.textColor = TEXT_COLOR;
    };

    Window_NumberInput.prototype.updatePlacement = function() {
        this.width  = this.windowWidth();
        this.height = this.windowHeight();
        this.x = Math.round((Graphics.boxWidth  - this.width)  / 2);
        this.y = Math.round((Graphics.boxHeight - this.height) / 2);
    };

    Window_NumberInput.prototype._refreshCursor = function() {
        if (this._windowCursorSprite) this._windowCursorSprite.visible = false;
        this.refresh();
    };

    Window_NumberInput.prototype.updateArrows = function() {
        if (this._upArrowSprite)   this._upArrowSprite.visible   = false;
        if (this._downArrowSprite) this._downArrowSprite.visible = false;
    };

    Window_NumberInput.prototype.drawItem = function(index) {
        var rect = this.itemRect(index);
        if (index === this._index && this.active) {
            this.contents.fillRect(rect.x, rect.y, rect.width, rect.height, 'rgba(255,255,255,0.18)');
        }
        var text = this._number.padZero(this.numDigits());
        this.contents.textColor = TEXT_COLOR;
        this.contents.fontSize  = FONT_SIZE;
        this.drawText(text, rect.x, rect.y, rect.width, 'center');
    };

    var _WNI_start = Window_NumberInput.prototype.start;
    Window_NumberInput.prototype.start = function() {
        this._backOffsetCurrent = null;
        _WNI_start.call(this);
    };

    var _WNI_update = Window_NumberInput.prototype.update;
    Window_NumberInput.prototype.update = function() {
        _WNI_update.call(this);
        centerContents(this);
        this._syncBubbleSprites();
    };
})();