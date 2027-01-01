/*:
 * @plugindesc v1.2 LogWindow: minimized item-gain log and maximized item/dialogue history.
 * @author Calico
 *
 * @help
 * Map only. Item gains slide in beside the 32x32 log button at the
 * bottom-right, hold for two seconds, then slide up and fade.
 * Press C or click img/menu/log_button.png to maximize. C, Esc,
 * right-click, or the button closes it. Map input pauses while open.
 * Maximized history keeps the last 20 item/dialogue entries combined
 * and persists in save data. Scroll with wheel, Up/Down, PageUp/Down.
 * The maximized panel border uses img/menu/panel_border_007.png as a
 * 48x48 nine-slice sheet with 16px corners/edges. If that asset is
 * missing, the plain panel border remains as fallback.
 *
 * Plugin commands:
 *   LogWindow open
 *   LogWindow close
 *   LogWindow toggle
 *   LogWindow clear
 *   LogWindow hidePickups
 *   LogWindow showPickups
 *   LogWindow togglePickups
 *   LogWindow suppressNextPickup [count]
 *
 * Script API:
 *   LogWindow.open(); LogWindow.close(); LogWindow.toggle();
 *   LogWindow.addItem(name, quantity);
 *   LogWindow.addDialogue(eventName, text);
 *   LogWindow.entries(); LogWindow.clear(); LogWindow.state();
 *   LogWindow.hidePickups(); LogWindow.showPickups();
 *   LogWindow.togglePickups(); LogWindow.setPickupsHidden(true);
 *   LogWindow.pickupsHidden(); LogWindow.suppressNextPickup(count);
 *   LogWindow.withItemGainsSuppressed(callback);
 *
 * While pickups are hidden, item gains still enter inventory but
 * create neither a minimized pickup entry nor a history entry.
 * Dialogue logging is unaffected. The hidden state and any pending
 * suppressNextPickup count persist in save data until changed.
 * Hiding pickups also clears queued/visible minimized pickup entries;
 * existing history is retained.
 */
(function() {
    'use strict';

    // ================================================================
    // CONFIG — edit LogWindow presentation and timing here.
    // ================================================================
    var CONFIG = {
        historyLimit: 20,
        fontSize: 14,
        maximizedFontSize: 16,
        nameCharacters: 18,
        entryHeight: 32,
        entryGap: 0,
        maximizedLineHeight: 24,
        maximizedEntryGap: 1,
        scrollbarHoldFrames: 90,
        scrollbarFadeFrames: 18,
        scrollbarHoverDistance: 24,
        entryPaddingX: 12,
        quantityColumnWidth: 48,
        buttonSize: 32,
        buttonGap: 8,
        buttonFile: 'log_button',
        slideFrames: 36,
        pushFrames: 24,
        readingFrames: 120,
        exitFrames: 36,
        spawnStaggerFrames: 6,
        maxVisibleEntries: 6,
        maximizedWidthRatio: 0.70,
        maximizedHeightRatio: 0.70,
        maximizedBorderFile: 'img/menu/panel_border_007.png',
        maximizedBorderSlice: 16,
        desaturation: 0.85,
        transitionFrames: 24,
        buttonPressFrames: 12,
        background: 'rgba(38,43,68,0.72)',
        maximizedBackground: 'rgba(38,43,68,0.92)',
        border: 'rgba(244,244,244,0.28)',
        text: '#f4f4f4',
        mutedText: '#94b0c2',
        scrollbar: '#94b0c2',
        eventName: '#ffcd75',
        beamColors: {
            white: '#f4f4f4', green: '#a7f070', blue: '#41a6f6',
            purple: '#ef7d57', yellow: '#ffcd75'
        }
    };

    if (typeof Input !== 'undefined' && Input.keyMapper &&
            !Input.keyMapper[67]) {
        Input.keyMapper[67] = 'logWindow'; // C
    }

    var _entries = [];
    var _pendingItems = [];
    var _suppressGainDepth = 0;
    var _spawnTimer = 0;
    var _pickupsHidden = false;
    var _suppressNextPickups = 0;

    function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
    function easeOutCubic(t) {
        t = clamp(t, 0, 1);
        return 1 - Math.pow(1 - t, 3);
    }
    function easeInCubic(t) {
        t = clamp(t, 0, 1);
        return t * t * t;
    }
    function screenW() { return Graphics.boxWidth || 960; }
    function screenH() { return Graphics.boxHeight || 540; }
    function beamName(value) {
        var names = ['white', 'green', 'blue', 'purple', 'yellow'];
        if (typeof value === 'number' && value >= 1 && value <= 5) {
            return names[value - 1];
        }
        value = String(value || '').toLowerCase();
        return CONFIG.beamColors[value] ? value : 'white';
    }
    function beamOfItem(item) {
        var note = item && item.note ? String(item.note) : '';
        // C6: cheap reject before the regex on every item gain.
        if (note.indexOf('$beam') < 0) return 'white';
        var match = note.match(
            /\$beam\s*:\s*(white|green|blue|purple|yellow|[1-5])(?![\w])/i);
        if (!match) return 'white';
        return beamName(/^[1-5]$/.test(match[1]) ?
            Number(match[1]) : match[1]);
    }
    function beamColor(entry) {
        return CONFIG.beamColors[beamName(entry && entry.beam)] ||
            CONFIG.text;
    }
    function smootherStep(t) {
        t = clamp(t, 0, 1);
        return t * t * t * (t * (t * 6 - 15) + 10);
    }

    function sanitizeEntry(entry) {
        if (!entry || typeof entry !== 'object') return null;
        if (entry.type === 'item') {
            return {
                type: 'item',
                name: String(entry.name || ''),
                quantity: Math.max(1, Math.floor(Number(entry.quantity) || 1)),
                beam: beamName(entry.beam)
            };
        }
        if (entry.type === 'dialogue') {
            return {
                type: 'dialogue',
                eventName: String(entry.eventName || ''),
                text: String(entry.text || '')
            };
        }
        return null;
    }

    function ensureSaveData() {
        if (!window.$gameSystem) return null;
        if (!$gameSystem._logWindow ||
                !Array.isArray($gameSystem._logWindow.entries)) {
            $gameSystem._logWindow = {
                entries: _entries,
                pickupsHidden: _pickupsHidden,
                suppressNextPickups: _suppressNextPickups
            };
        } else {
            _entries = $gameSystem._logWindow.entries;
            if (typeof $gameSystem._logWindow.pickupsHidden ===
                    'boolean') {
                _pickupsHidden = $gameSystem._logWindow.pickupsHidden;
            } else {
                $gameSystem._logWindow.pickupsHidden = _pickupsHidden;
            }
            if (isFinite(Number(
                    $gameSystem._logWindow.suppressNextPickups))) {
                _suppressNextPickups = Math.max(0, Math.floor(Number(
                    $gameSystem._logWindow.suppressNextPickups)));
            } else {
                $gameSystem._logWindow.suppressNextPickups =
                    _suppressNextPickups;
            }
        }
        return $gameSystem._logWindow;
    }

    function syncPickupSuppression() {
        var data = null;
        if (window.$gameSystem && $gameSystem._logWindow &&
                Array.isArray($gameSystem._logWindow.entries)) {
            data = $gameSystem._logWindow;
        } else {
            data = ensureSaveData();
        }
        if (!data) return;
        data.pickupsHidden = _pickupsHidden;
        data.suppressNextPickups = _suppressNextPickups;
    }

    function trimHistory() {
        while (_entries.length > CONFIG.historyLimit) _entries.shift();
    }

    function currentLogSprite() {
        var scene = SceneManager._scene;
        return scene && scene._logWindow ? scene._logWindow : null;
    }

    function addEntry(entry, showMinimized) {
        entry = sanitizeEntry(entry);
        if (!entry) return null;
        ensureSaveData();
        _entries.push(entry);
        trimHistory();
        ensureSaveData();
        if (showMinimized && entry.type === 'item') {
            _pendingItems.push({
                name: entry.name,
                quantity: entry.quantity,
                beam: entry.beam
            });
        }
        var sprite = currentLogSprite();
        if (sprite) sprite._onEntryAdded();
        return entry;
    }

    function addItem(name, quantity, beam) {
        ensureSaveData();
        if (_pickupsHidden) return null;
        if (_suppressNextPickups > 0) {
            _suppressNextPickups--;
            syncPickupSuppression();
            return null;
        }
        return addEntry({
            type: 'item', name: name, quantity: quantity, beam: beam
        }, true);
    }

    function setPickupsHidden(hidden) {
        ensureSaveData();
        _pickupsHidden = !!hidden;
        syncPickupSuppression();
        if (_pickupsHidden) {
            _pendingItems.length = 0;
            _spawnTimer = 0;
            var sprite = currentLogSprite();
            if (sprite && sprite.clearMinimizedEntries) {
                sprite.clearMinimizedEntries();
            }
        }
        return _pickupsHidden;
    }

    function hidePickups() { return setPickupsHidden(true); }
    function showPickups() { return setPickupsHidden(false); }
    function togglePickups() {
        ensureSaveData();
        return setPickupsHidden(!_pickupsHidden);
    }
    function pickupsHidden() {
        ensureSaveData();
        return _pickupsHidden;
    }
    function suppressNextPickup(count) {
        ensureSaveData();
        var amount = Math.max(1, Math.floor(Number(count) || 1));
        _suppressNextPickups += amount;
        syncPickupSuppression();
        return _suppressNextPickups;
    }
    function withItemGainsSuppressed(callback) {
        if (typeof callback !== 'function') return undefined;
        _suppressGainDepth++;
        try {
            return callback();
        } finally {
            _suppressGainDepth--;
        }
    }

    function addDialogue(eventName, text) {
        if (!String(text || '').trim()) return null;
        return addEntry({
            type: 'dialogue', eventName: eventName, text: text
        }, false);
    }

    function clearHistory() {
        ensureSaveData();
        _entries.length = 0;
        _pendingItems.length = 0;
        var sprite = currentLogSprite();
        if (sprite) sprite._onEntryAdded();
    }

    // ---------------------------------------------------------------
    // Inventory gains: actual positive delta only. Equipment trades
    // and game-object creation/load are internal transfers, not gains.
    // ---------------------------------------------------------------
    var _LogWindow_Game_Party_gainItem = Game_Party.prototype.gainItem;
    Game_Party.prototype.gainItem = function(item, amount, includeEquip) {
        // C6: gate before the inventory lookup for gains that
        // cannot be logged (losses, suppressed transfers).
        var willLog = !!item && _suppressGainDepth <= 0 && amount > 0;
        var before = willLog && this.numItems ? this.numItems(item) : 0;
        _LogWindow_Game_Party_gainItem.call(this, item, amount, includeEquip);
        if (!willLog) return;
        var gained = this.numItems(item) - before;
        if (gained > 0) addItem(item.name || '', gained, beamOfItem(item));
    };

    var _LogWindow_Game_Actor_tradeItemWithParty =
        Game_Actor.prototype.tradeItemWithParty;
    Game_Actor.prototype.tradeItemWithParty = function(newItem, oldItem) {
        _suppressGainDepth++;
        var result = _LogWindow_Game_Actor_tradeItemWithParty.call(
            this, newItem, oldItem);
        _suppressGainDepth--;
        return result;
    };

    if (window.DataManager) {
        var _LogWindow_DataManager_createGameObjects =
            DataManager.createGameObjects;
        DataManager.createGameObjects = function() {
            _suppressGainDepth++;
            _LogWindow_DataManager_createGameObjects.call(this);
            _suppressGainDepth--;
            _entries = [];
            _pendingItems = [];
            _pickupsHidden = false;
            _suppressNextPickups = 0;
            ensureSaveData();
            syncPickupSuppression();
        };
        var _LogWindow_DataManager_makeSaveContents =
            DataManager.makeSaveContents;
        DataManager.makeSaveContents = function() {
            ensureSaveData();
            trimHistory();
            return _LogWindow_DataManager_makeSaveContents.call(this);
        };
        var _LogWindow_DataManager_extractSaveContents =
            DataManager.extractSaveContents;
        DataManager.extractSaveContents = function(contents) {
            _suppressGainDepth++;
            _LogWindow_DataManager_extractSaveContents.call(this, contents);
            _suppressGainDepth--;
            _pendingItems = [];
            if ($gameSystem && $gameSystem._logWindow &&
                    Array.isArray($gameSystem._logWindow.entries)) {
                var restored = [];
                var saved = $gameSystem._logWindow.entries;
                for (var i = 0; i < saved.length; i++) {
                    var entry = sanitizeEntry(saved[i]);
                    if (entry) restored.push(entry);
                }
                _entries = restored;
                $gameSystem._logWindow.entries = _entries;
            } else {
                _entries = [];
            }
            if ($gameSystem && $gameSystem._logWindow) {
                _pickupsHidden =
                    $gameSystem._logWindow.pickupsHidden === true;
                _suppressNextPickups = Math.max(0, Math.floor(Number(
                    $gameSystem._logWindow.suppressNextPickups) || 0));
            } else {
                _pickupsHidden = false;
                _suppressNextPickups = 0;
            }
            trimHistory();
            ensureSaveData();
            syncPickupSuppression();
        };
    }

    // ---------------------------------------------------------------
    // Sprite_LogWindow
    // ---------------------------------------------------------------
    function Sprite_LogWindow(scene) {
        Sprite.prototype.initialize.call(this);
        this._scene = scene;
        this._open = false;
        this._transition = 0; // -1 closing, 0 settled, 1 opening
        this._transitionFrame = 0;
        this._desatAmount = 0;
        this._scrollLines = 0;
        this._scrollbarAlpha = 0;
        this._scrollbarTimer = 0;
        this._lines = [];
        this._linesDirty = true;
        this._panelDirty = true;
        this._buttonHover = false;
        this._buttonPressed = false;
        this._buttonPressFrame = CONFIG.buttonPressFrames;
        this._inputGuardFrames = 0;
        this._activeEntries = [];
        this._entryPool = [];
        this._measureBitmap = new Bitmap(1, 1);
        this._entryWidth = this._computeEntryWidth();
        this._createSprites();
        this._layout();
    }
    Sprite_LogWindow.prototype = Object.create(Sprite.prototype);
    Sprite_LogWindow.prototype.constructor = Sprite_LogWindow;

    Sprite_LogWindow.prototype._computeEntryWidth = function() {
        var bmp = this._measureBitmap;
        bmp.fontSize = CONFIG.fontSize;
        var nameSample = 'ABCDEFGHIJKLMNOPQR'.slice(0, CONFIG.nameCharacters);
        var nameWidth = bmp.measureTextWidth(nameSample);
        var quantityWidth = Math.max(CONFIG.quantityColumnWidth,
            bmp.measureTextWidth('999x') + 8);
        return Math.ceil(CONFIG.entryPaddingX * 2 + nameWidth +
            quantityWidth);
    };

    Sprite_LogWindow.prototype._buttonX = function() {
        return screenW() - CONFIG.buttonGap - CONFIG.buttonSize;
    };
    Sprite_LogWindow.prototype._buttonY = function() {
        return screenH() - CONFIG.buttonGap - CONFIG.buttonSize;
    };
    Sprite_LogWindow.prototype._entryX = function() {
        return this._buttonX() - CONFIG.buttonGap - this._entryWidth;
    };

    Sprite_LogWindow.prototype._fallbackButtonBitmap = function() {
        var bmp = new Bitmap(CONFIG.buttonSize, CONFIG.buttonSize);
        var ctx = bmp._context;
        ctx.save();
        ctx.fillStyle = CONFIG.background;
        ctx.fillRect(0, 0, CONFIG.buttonSize, CONFIG.buttonSize);
        ctx.strokeStyle = CONFIG.border;
        ctx.strokeRect(0.5, 0.5, CONFIG.buttonSize - 1,
            CONFIG.buttonSize - 1);
        ctx.fillStyle = CONFIG.text;
        ctx.fillRect(7, 9, 18, 2);
        ctx.fillRect(7, 15, 13, 2);
        ctx.fillRect(7, 21, 16, 2);
        ctx.restore();
        bmp._setDirty();
        return bmp;
    };

    Sprite_LogWindow.prototype._createSprites = function() {
        this._snapshot = new Sprite(new Bitmap(screenW(), screenH()));
        this._snapshot.visible = false;
        this._snapshot._logWindowOwned = true;
        this.addChild(this._snapshot);
        this._entryLayer = new Sprite();
        this._entryLayer._logWindowOwned = true;
        this.addChild(this._entryLayer);

        var panelW = Math.round(screenW() * CONFIG.maximizedWidthRatio);
        var panelH = Math.round(screenH() * CONFIG.maximizedHeightRatio);
        this._panel = new Sprite(new Bitmap(panelW, panelH));
        this._panel.anchor.x = 0.5;
        this._panel.anchor.y = 0.5;
        this._panel.visible = false;
        this._panel._logWindowOwned = true;
        this.addChild(this._panel);
        // C4: scrollbar is its own 3px-wide overlay sprite so its
        // fade redraws/uploads only the track, not the whole
        // 672x378 panel bitmap every frame. Child of the panel:
        // inherits panel opacity/visibility; positioned relative
        // to the panel center anchor origin.
        this._scrollbar = new Sprite(new Bitmap(3,
            Math.max(1, panelH - 36)));
        this._scrollbar.x = -panelW / 2 + panelW - 14;
        this._scrollbar.y = -panelH / 2 + 18;
        this._scrollbar.visible = false;
        this._scrollbarSig = null;
        this._panel.addChild(this._scrollbar);
        this._panelBorderBitmap = Bitmap.load(
            CONFIG.maximizedBorderFile);
        var self = this;
        this._panelBorderBitmap.addLoadListener(function() {
            self._panelDirty = true;
        });

        this._button = new Sprite(this._fallbackButtonBitmap());
        this._button._logWindowOwned = true;
        this.addChild(this._button);
        this._buttonIcon = new Sprite(
            Bitmap.load('img/menu/' + CONFIG.buttonFile + '.png'));
        this._buttonIcon.visible = false;
        this._button.addChild(this._buttonIcon);
    };

    Sprite_LogWindow.prototype._layout = function() {
        // C3/C4: settled layout writes nothing; sin only while
        // the press animation is actually running.
        var pressOffset = 0;
        if (this._buttonPressFrame < CONFIG.buttonPressFrames) {
            var pressT = clamp(this._buttonPressFrame /
                CONFIG.buttonPressFrames, 0, 1);
            pressOffset = Math.sin(pressT * Math.PI) * 3;
        }
        var bx = this._buttonX();
        var by = this._buttonY() + pressOffset +
            (this._buttonPressed ? 3 :
                (this._buttonHover ? -2 : 0));
        if (this._button.x !== bx) this._button.x = bx;
        if (this._button.y !== by) this._button.y = by;
        var fadeOpacity = this._scene && this._scene._fadeSprite ?
            this._scene._fadeSprite.opacity : 0;
        var buttonOpacity = clamp(255 - fadeOpacity, 0, 255);
        if (this._button.opacity !== buttonOpacity) {
            this._button.opacity = buttonOpacity;
        }
        var panelX = Math.round(screenW() / 2);
        if (this._panel.x !== panelX) this._panel.x = panelX;
        if (this._transition === 0) {
            var panelY = Math.round(screenH() / 2);
            if (this._panel.y !== panelY) this._panel.y = panelY;
        }
    };
    Sprite_LogWindow.prototype._animateButtonPress = function() {
        this._buttonPressFrame = 0;
    };

    Sprite_LogWindow.prototype._refreshButtonIcon = function() {
        var bmp = this._buttonIcon.bitmap;
        if (!bmp || !bmp.isReady() || bmp.width <= 0 || bmp.height <= 0) {
            if (this._buttonIcon.visible) this._buttonIcon.visible = false;
            this._buttonIconReadyW = 0;
            return;
        }
        var w = Math.min(CONFIG.buttonSize, bmp.width);
        var h = Math.min(CONFIG.buttonSize, bmp.height);
        // C3: settled icon (same bitmap size) needs no per-frame
        // setFrame/position writes.
        if (this._buttonIconReadyW === w &&
                this._buttonIconReadyH === h &&
                this._buttonIcon.visible) {
            return;
        }
        this._buttonIconReadyW = w;
        this._buttonIconReadyH = h;
        this._buttonIcon.setFrame(0, 0, w, h);
        this._buttonIcon.x = Math.round((CONFIG.buttonSize - w) / 2);
        this._buttonIcon.y = Math.round((CONFIG.buttonSize - h) / 2);
        this._buttonIcon.visible = true;
    };

    Sprite_LogWindow.prototype._truncateName = function(name) {
        var text = String(name || '');
        if (text.length > CONFIG.nameCharacters) {
            text = text.slice(0, CONFIG.nameCharacters - 1) + '…';
        }
        var bmp = this._measureBitmap;
        bmp.fontSize = CONFIG.fontSize;
        var maxWidth = this._entryWidth - CONFIG.entryPaddingX * 2 -
            CONFIG.quantityColumnWidth;
        while (text.length > 1 && bmp.measureTextWidth(text) > maxWidth) {
            text = text.slice(0, -2) + '…';
        }
        return text;
    };

    Sprite_LogWindow.prototype._drawEntry = function(sprite, entry) {
        var bmp = sprite.bitmap;
        var ctx = bmp._context;
        bmp.clear();
        ctx.save();
        ctx.fillStyle = CONFIG.background;
        ctx.fillRect(0, 0, bmp.width, bmp.height);
        ctx.font = CONFIG.fontSize + 'px GameFont, sans-serif';
        ctx.fillStyle = beamColor(entry);
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'left';
        ctx.fillText(this._truncateName(entry.name),
            CONFIG.entryPaddingX, bmp.height / 2 + 1);
        ctx.textAlign = 'right';
        ctx.fillText(entry.quantity + 'x',
            bmp.width - CONFIG.entryPaddingX, bmp.height / 2 + 1);
        ctx.restore();
        bmp._setDirty();
    };

    Sprite_LogWindow.prototype._obtainEntrySprite = function() {
        for (var i = 0; i < this._entryPool.length; i++) {
            if (!this._entryPool[i].visible) return this._entryPool[i];
        }
        var sprite = new Sprite(new Bitmap(
            this._entryWidth, CONFIG.entryHeight));
        sprite.visible = false;
        this._entryLayer.addChild(sprite);
        this._entryPool.push(sprite);
        return sprite;
    };

    Sprite_LogWindow.prototype._targetY = function(index) {
        var slot = this._activeEntries.length - 1 - index;
        return this._buttonY() -
            slot * (CONFIG.entryHeight + CONFIG.entryGap);
    };

    Sprite_LogWindow.prototype._retargetEntries = function(frames) {
        for (var i = 0; i < this._activeEntries.length; i++) {
            var active = this._activeEntries[i];
            if (active.phase === 'exit') continue;
            active.fromY = active.sprite.y;
            active.toY = this._targetY(i);
            active.moveFrame = 0;
            active.moveFrames = Math.max(1, frames);
        }
    };

    Sprite_LogWindow.prototype._spawnPending = function() {
        if (!_pendingItems.length || this._open) return;
        var live = 0;
        for (var n = 0; n < this._activeEntries.length; n++) {
            if (this._activeEntries[n].phase !== 'exit') live++;
        }
        if (live >= CONFIG.maxVisibleEntries) return;
        if (_spawnTimer > 0) {
            _spawnTimer--;
            return;
        }
        var entry = _pendingItems.shift();
        var sprite = this._obtainEntrySprite();
        this._drawEntry(sprite, entry);
        sprite.x = this._entryX();
        sprite.y = screenH() + CONFIG.entryGap;
        sprite.opacity = 255;
        sprite.visible = true;
        this._activeEntries.push({
            entry: entry,
            sprite: sprite,
            phase: 'enter',
            fromY: sprite.y,
            toY: 0,
            moveFrame: 0,
            moveFrames: CONFIG.slideFrames,
            holdFrame: 0,
            exitFrame: 0
        });
        this._retargetEntries(CONFIG.slideFrames);
        _spawnTimer = CONFIG.spawnStaggerFrames;
    };

    Sprite_LogWindow.prototype._updateEntries = function() {
        this._spawnPending();
        for (var i = this._activeEntries.length - 1; i >= 0; i--) {
            var active = this._activeEntries[i];
            var sprite = active.sprite;
            if (active.phase === 'exit') {
                active.exitFrame++;
                var exitT = easeInCubic(
                    active.exitFrame / CONFIG.exitFrames);
                sprite.y = Math.round(active.fromY -
                    (CONFIG.entryHeight + CONFIG.entryGap) * exitT);
                sprite.opacity = Math.round(255 * (1 - exitT));
                if (active.exitFrame >= CONFIG.exitFrames) {
                    sprite.visible = false;
                    this._activeEntries.splice(i, 1);
                    this._retargetEntries(CONFIG.pushFrames);
                }
                continue;
            }
            if (active.moveFrame < active.moveFrames) {
                active.moveFrame++;
                var t = easeOutCubic(active.moveFrame / active.moveFrames);
                sprite.y = Math.round(active.fromY +
                    (active.toY - active.fromY) * t);
                if (active.moveFrame >= active.moveFrames) {
                    sprite.y = active.toY;
                    active.phase = 'hold';
                }
                continue;
            }
            if (sprite.y !== active.toY) sprite.y = active.toY;
            active.holdFrame++;
            if (active.holdFrame >= CONFIG.readingFrames) {
                active.phase = 'exit';
                active.exitFrame = 0;
                active.fromY = sprite.y;
            }
        }
        var layerVisible = !this._open;
        if (this._entryLayer.visible !== layerVisible) {
            this._entryLayer.visible = layerVisible;
        }
    };

    Sprite_LogWindow.prototype._wrapText = function(text, maxWidth) {
        var bmp = this._measureBitmap;
        bmp.fontSize = CONFIG.maximizedFontSize;
        var words = String(text || '').split(/\s+/);
        var lines = [];
        var line = '';
        for (var i = 0; i < words.length; i++) {
            var word = words[i];
            var candidate = line ? line + ' ' + word : word;
            if (line && bmp.measureTextWidth(candidate) > maxWidth) {
                lines.push(line);
                line = word;
            } else {
                line = candidate;
            }
            while (bmp.measureTextWidth(line) > maxWidth &&
                    line.length > 1) {
                var cut = line.length - 1;
                while (cut > 1 &&
                        bmp.measureTextWidth(line.slice(0, cut)) > maxWidth) {
                    cut--;
                }
                lines.push(line.slice(0, cut));
                line = line.slice(cut);
            }
        }
        if (line || !lines.length) lines.push(line);
        return lines;
    };

    Sprite_LogWindow.prototype._rebuildLines = function() {
        ensureSaveData();
        var panelW = this._panel.bitmap.width;
        var textWidth = panelW - 56;
        var lines = [];
        for (var i = 0; i < _entries.length; i++) {
            var entry = _entries[i];
            if (entry.type === 'item') {
                lines.push({
                    type: 'item',
                    name: entry.name,
                    // C2: truncated label + beam color computed
                    // once per rebuild, not per panel redraw
                    // (scrollbar fade/scroll redraws).
                    displayName: this._truncateName(entry.name),
                    color: beamColor(entry),
                    quantity: entry.quantity,
                    beam: entry.beam,
                    entryEnd: true
                });
            } else {
                var prefix = entry.eventName ? entry.eventName + ': ' : '';
                var bmp = this._measureBitmap;
                bmp.fontSize = CONFIG.maximizedFontSize;
                var prefixWidth = prefix ?
                    bmp.measureTextWidth(prefix) : 0;
                // Exact panel-ctx advance for drawing (font
                // string identical to _drawPanel's).
                var panelCtx = this._panel.bitmap._context;
                panelCtx.font = CONFIG.maximizedFontSize +
                    'px GameFont, sans-serif';
                var prefixDrawWidth = prefix ?
                    panelCtx.measureText(prefix).width : 0;
                var first = this._wrapText(entry.text,
                    Math.max(40, textWidth - prefixWidth));
                var wrapped = [first.shift() || ''];
                if (first.length) {
                    wrapped = wrapped.concat(this._wrapText(
                        first.join(' '), textWidth));
                }
                for (var j = 0; j < wrapped.length; j++) {
                    lines.push({
                        type: 'dialogue',
                        eventName: j === 0 ? entry.eventName : '',
                        prefix: j === 0 && entry.eventName ?
                            entry.eventName + ': ' : '',
                        // Measured at panel font in _drawPanel's
                        // ctx font; cache the advance here with
                        // the same measure bitmap/font size.
                        prefixWidth: j === 0 ? prefixDrawWidth : 0,
                        text: wrapped[j],
                        entryEnd: j === wrapped.length - 1
                    });
                }
            }
        }
        this._lines = lines;
        this._linesDirty = false;
        this._panelDirty = true;
    };

    Sprite_LogWindow.prototype._visibleLineCount = function() {
        return Math.max(1, Math.floor(
            (this._panel.bitmap.height - 36) /
            (CONFIG.maximizedLineHeight + CONFIG.maximizedEntryGap)));
    };

    Sprite_LogWindow.prototype._maxScroll = function() {
        return Math.max(0, this._lines.length - this._visibleLineCount());
    };

    Sprite_LogWindow.prototype._drawPanelBorder = function(bmp) {
        var src = this._panelBorderBitmap;
        if (!src || !src.isReady() || src.width < 32 ||
                src.height < 32) {
            return false;
        }
        var slice = Math.min(CONFIG.maximizedBorderSlice,
            Math.floor(src.width / 2), Math.floor(src.height / 2),
            Math.floor(bmp.width / 2), Math.floor(bmp.height / 2));
        if (slice <= 0) return false;
        var srcMidW = src.width - slice * 2;
        var srcMidH = src.height - slice * 2;
        var dstMidW = bmp.width - slice * 2;
        var dstMidH = bmp.height - slice * 2;
        var row, col, sx, sy, sw, sh, dx, dy, dw, dh;
        for (row = 0; row < 3; row++) {
            sy = row === 0 ? 0 : (row === 1 ? slice :
                src.height - slice);
            sh = row === 1 ? srcMidH : slice;
            dy = row === 0 ? 0 : (row === 1 ? slice :
                bmp.height - slice);
            dh = row === 1 ? dstMidH : slice;
            for (col = 0; col < 3; col++) {
                sx = col === 0 ? 0 : (col === 1 ? slice :
                    src.width - slice);
                sw = col === 1 ? srcMidW : slice;
                dx = col === 0 ? 0 : (col === 1 ? slice :
                    bmp.width - slice);
                dw = col === 1 ? dstMidW : slice;
                bmp.blt(src, sx, sy, sw, sh, dx, dy, dw, dh);
            }
        }
        return true;
    };

    Sprite_LogWindow.prototype._drawPanel = function() {
        if (this._linesDirty) this._rebuildLines();
        var bmp = this._panel.bitmap;
        var ctx = bmp._context;
        bmp.clear();
        ctx.save();
        ctx.fillStyle = CONFIG.maximizedBackground;
        ctx.fillRect(0, 0, bmp.width, bmp.height);
        ctx.restore();
        if (!this._drawPanelBorder(bmp)) {
            ctx.save();
            ctx.strokeStyle = CONFIG.border;
            ctx.strokeRect(0.5, 0.5, bmp.width - 1, bmp.height - 1);
            ctx.restore();
        }
        ctx.save();
        ctx.font = CONFIG.maximizedFontSize + 'px GameFont, sans-serif';
        ctx.textBaseline = 'middle';

        var visible = this._visibleLineCount();
        var maxScroll = this._maxScroll();
        this._scrollLines = clamp(this._scrollLines, 0, maxScroll);
        var start = Math.max(0,
            this._lines.length - visible - this._scrollLines);
        var y = 30;
        for (var i = start; i < Math.min(this._lines.length,
                start + visible); i++) {
            var line = this._lines[i];
            if (line.type === 'item') {
                ctx.fillStyle = line.color || beamColor(line);
                ctx.textAlign = 'left';
                ctx.fillText(line.displayName != null ?
                    line.displayName : this._truncateName(line.name), 24, y);
                ctx.textAlign = 'right';
                ctx.fillText(line.quantity + 'x', bmp.width - 36, y);
            } else {
                ctx.textAlign = 'left';
                var x = 24;
                if (line.eventName) {
                    var prefix = line.prefix || (line.eventName + ': ');
                    ctx.fillStyle = CONFIG.eventName;
                    ctx.fillText(prefix, x, y);
                    x += line.prefixWidth != null ? line.prefixWidth :
                        ctx.measureText(prefix).width;
                }
                ctx.fillStyle = CONFIG.text;
                ctx.fillText(line.text, x, y);
            }
            y += CONFIG.maximizedLineHeight +
                (line.entryEnd ? CONFIG.maximizedEntryGap : 0);
        }
        ctx.restore();
        bmp._setDirty();
        this._panelDirty = false;
        this._drawScrollbar();
    };

    Sprite_LogWindow.prototype._drawScrollbar = function() {
        var visible = this._visibleLineCount();
        var maxScroll = this._maxScroll();
        var alpha = this._scrollbarAlpha;
        if (maxScroll <= 0 || alpha <= 0.01 || !this._open) {
            if (this._scrollbar.visible) this._scrollbar.visible = false;
            this._scrollbarSig = null;
            return;
        }
        var sig = alpha + '|' + this._scrollLines + '|' +
            this._lines.length + '|' + visible;
        if (sig === this._scrollbarSig && this._scrollbar.visible) return;
        this._scrollbarSig = sig;
        var bmp = this._scrollbar.bitmap;
        var ctx = bmp._context;
        var trackH = bmp.height;
        var thumbH = Math.max(24, Math.round(
            trackH * visible / this._lines.length));
        var thumbY = Math.round((trackH - thumbH) *
            (1 - this._scrollLines / maxScroll));
        bmp.clear();
        ctx.fillStyle = 'rgba(148,176,194,' + (0.25 * alpha) + ')';
        ctx.fillRect(0, 0, 3, trackH);
        ctx.fillStyle = 'rgba(148,176,194,' + alpha + ')';
        ctx.fillRect(0, thumbY, 3, thumbH);
        bmp._setDirty();
        this._scrollbar.visible = true;
    };

    Sprite_LogWindow.prototype._onEntryAdded = function() {
        var followBottom = this._scrollLines === 0;
        this._linesDirty = true;
        if (this._open && followBottom) this._scrollLines = 0;
        this._panelDirty = true;
    };

    Sprite_LogWindow.prototype.clearMinimizedEntries = function() {
        for (var i = 0; i < this._activeEntries.length; i++) {
            this._activeEntries[i].sprite.visible = false;
        }
        this._activeEntries.length = 0;
    };

    Sprite_LogWindow.prototype._captureDesaturatedSnapshot = function() {
        if (!window.SceneManager || !SceneManager.snap) return;
        var source = SceneManager.snap();
        if (!source || !source._canvas) return;
        var bmp = this._snapshot.bitmap;
        var ctx = bmp._context;
        bmp.clear();
        ctx.save();
        if ('filter' in ctx) {
            ctx.filter = 'grayscale(' + Math.round(
                CONFIG.desaturation * 100) + '%)';
            ctx.drawImage(source._canvas, 0, 0);
            ctx.filter = 'none';
        } else {
            ctx.drawImage(source._canvas, 0, 0);
            var image = ctx.getImageData(0, 0, bmp.width, bmp.height);
            var data = image.data;
            var amount = CONFIG.desaturation;
            var keep = 1 - amount;
            for (var i = 0; i < data.length; i += 4) {
                var gray = data[i] * 0.299 + data[i + 1] * 0.587 +
                    data[i + 2] * 0.114;
                data[i] = data[i] * keep + gray * amount;
                data[i + 1] = data[i + 1] * keep + gray * amount;
                data[i + 2] = data[i + 2] * keep + gray * amount;
            }
            ctx.putImageData(image, 0, 0);
        }
        ctx.restore();
        bmp._setDirty();
        this._snapshot.visible = true;
        this._snapshot.opacity = 0;
    };

    Sprite_LogWindow.prototype._applyDesaturation = function() {
        // Tilemap's custom renderer bypasses PIXI filters, so the
        // paused map is shown through a one-time desaturated snapshot.
        this._snapshot.opacity = Math.round(255 *
            (this._desatAmount / CONFIG.desaturation));
        this._snapshot.visible = this._desatAmount > 0.001;
    };

    Sprite_LogWindow.prototype.open = function() {
        if (this._open && this._transition >= 0) return;
        this._animateButtonPress();
        this._open = true;
        this._transition = 1;
        this._transitionFrame = 0;
        this._scrollLines = 0;
        this._scrollbarAlpha = 0;
        this._scrollbarTimer = 0;
        this._scrollbar.visible = false;
        this._scrollbarSig = null;
        this._linesDirty = true;
        if (this._desatAmount <= 0.001) {
            this._entryLayer.visible = false;
            this._captureDesaturatedSnapshot();
        }
        this._panel.visible = true;
        this._panel.opacity = 0;
        if (this._scene && this.parent === this._scene) {
            this._scene.removeChild(this);
            this._scene.addChild(this);
        }
        this._entryLayer.visible = false;
        this._inputGuardFrames = CONFIG.transitionFrames;
        if (window.DoctrineCore && DoctrineCore.audio) {
            DoctrineCore.audio.confirm();
        }
    };

    Sprite_LogWindow.prototype.close = function() {
        if (!this._open || this._transition < 0) return;
        this._animateButtonPress();
        this._transition = -1;
        this._transitionFrame = 0;
        this._inputGuardFrames = CONFIG.transitionFrames;
        if (window.DoctrineCore && DoctrineCore.audio) {
            DoctrineCore.audio.cancel();
        }
    };

    Sprite_LogWindow.prototype.toggle = function() {
        if (this._open && this._transition >= 0) this.close();
        else this.open();
    };

    Sprite_LogWindow.prototype.isOpen = function() {
        return this._open;
    };

    Sprite_LogWindow.prototype._pointerOverButton = function() {
        var x = this._buttonX();
        var y = this._buttonY();
        return TouchInput.x >= x && TouchInput.x < x + CONFIG.buttonSize &&
            TouchInput.y >= y && TouchInput.y < y + CONFIG.buttonSize;
    };

    Sprite_LogWindow.prototype._pointerNearScrollbar = function() {
        var panelW = this._panel.bitmap.width;
        var panelH = this._panel.bitmap.height;
        var trackX = this._panel.x - panelW / 2 + panelW - 14;
        var trackY = this._panel.y - panelH / 2 + 18;
        var trackH = panelH - 36;
        return Math.abs(TouchInput.x - (trackX + 1)) <=
                CONFIG.scrollbarHoverDistance &&
            TouchInput.y >= trackY && TouchInput.y < trackY + trackH;
    };

    Sprite_LogWindow.prototype._updateScrollbarVisibility = function() {
        if (this._scrollbarTimer > 0) this._scrollbarTimer--;
        var target = (this._scrollbarTimer > 0 ||
            this._pointerNearScrollbar()) ? 1 : 0;
        if (this._scrollbarAlpha === target) return;
        var step = 1 / Math.max(1, CONFIG.scrollbarFadeFrames);
        this._scrollbarAlpha = target > this._scrollbarAlpha ?
            Math.min(target, this._scrollbarAlpha + step) :
            Math.max(target, this._scrollbarAlpha - step);
        // Overlay sprite only; panel bitmap stays clean (C4).
        this._drawScrollbar();
    };

    Sprite_LogWindow.prototype._scrollBy = function(lines) {
        if (this._linesDirty) this._rebuildLines();
        this._scrollbarTimer = CONFIG.scrollbarHoldFrames;
        var next = clamp(this._scrollLines + lines, 0, this._maxScroll());
        if (next !== this._scrollLines) {
            this._scrollLines = next;
            this._panelDirty = true;
            this._drawScrollbar();
            if (window.DoctrineCore && DoctrineCore.audio) {
                DoctrineCore.audio.hover();
            }
        }
    };

    Sprite_LogWindow.prototype._updateOpenInput = function() {
        if (this._inputGuardFrames > 0) return;
        if (Input.isTriggered('logWindow') ||
                Input.isTriggered('escape') || TouchInput.isCancelled()) {
            this.close();
            return;
        }
        if (this._pointerOverButton() && TouchInput.isTriggered()) {
            this._buttonPressed = true;
            this.close();
            return;
        }
        if (TouchInput.wheelY) {
            this._scrollBy(TouchInput.wheelY > 0 ? -3 : 3);
        }
        if (Input.isRepeated('up')) this._scrollBy(1);
        if (Input.isRepeated('down')) this._scrollBy(-1);
        if (Input.isTriggered('pageup')) {
            this._scrollBy(this._visibleLineCount());
        }
        if (Input.isTriggered('pagedown')) {
            this._scrollBy(-this._visibleLineCount());
        }
    };

    Sprite_LogWindow.prototype._updateClosedInput = function() {
        var hover = this._pointerOverButton();
        if (hover && !this._buttonHover && window.DoctrineCore &&
                DoctrineCore.audio) {
            DoctrineCore.audio.hover();
        }
        this._buttonHover = hover;
        this._buttonPressed = hover && TouchInput.isPressed();
        if (this._inputGuardFrames > 0) return;
        if (Input.isTriggered('logWindow') ||
                (hover && TouchInput.isTriggered())) {
            this.open();
        }
    };

    Sprite_LogWindow.prototype.update = function() {
        // C1/C3: owned children are plain sprites with no update
        // logic; core Sprite.update would forEach-recurse the
        // whole subtree (incl. pooled entries) every frame.
        // Non-owned children (consumer-added) still update.
        var kids = this.children;
        for (var ki = 0; ki < kids.length; ki++) {
            if (!kids[ki]._logWindowOwned && kids[ki].update) {
                kids[ki].update();
            }
        }
        if (this._inputGuardFrames > 0) this._inputGuardFrames--;
        if (this._buttonPressFrame < CONFIG.buttonPressFrames) {
            this._buttonPressFrame++;
        }
        this._refreshButtonIcon();
        if (this._open) {
            this._buttonHover = this._pointerOverButton();
            if (!TouchInput.isPressed()) this._buttonPressed = false;
            this._updateOpenInput();
            if (this._transition !== 0) {
                this._transitionFrame++;
                var t = smootherStep(this._transitionFrame /
                    CONFIG.transitionFrames);
                if (this._transition > 0) {
                    this._desatAmount = CONFIG.desaturation * t;
                    this._panel.opacity = Math.round(255 * t);
                    this._panel.y = Math.round(screenH() / 2 +
                        (1 - t) * 12);
                    if (this._transitionFrame >= CONFIG.transitionFrames) {
                        this._transition = 0;
                        this._desatAmount = CONFIG.desaturation;
                        this._panel.opacity = 255;
                        this._panel.y = Math.round(screenH() / 2);
                    }
                } else {
                    var closeT = smootherStep(this._transitionFrame /
                        CONFIG.transitionFrames);
                    this._desatAmount = CONFIG.desaturation * (1 - closeT);
                    this._panel.opacity = Math.round(255 * (1 - closeT));
                    this._panel.y = Math.round(screenH() / 2 +
                        closeT * 10);
                    if (this._transitionFrame >= CONFIG.transitionFrames) {
                        this._open = false;
                        this._transition = 0;
                        this._desatAmount = 0;
                        this._panel.visible = false;
                        this._scrollbar.visible = false;
                        this._scrollbarSig = null;
                        this._snapshot.visible = false;
                        this._entryLayer.visible = true;
                    }
                }
                this._applyDesaturation();
            }
            this._updateScrollbarVisibility();
            if (this._panel.visible && this._panelDirty) this._drawPanel();
        } else {
            this._updateClosedInput();
            if (!this._open) this._updateEntries();
        }
        this._layout();
    };

    Sprite_LogWindow.prototype.dispose = function() {
        this._desatAmount = 0;
        this._applyDesaturation();
    };

    function attachLogWindow(scene) {
        if (!scene._logWindow) {
            scene._logWindow = new Sprite_LogWindow(scene);
            scene.addChild(scene._logWindow);
        }
        return scene._logWindow;
    }

    var _LogWindow_Scene_Map_createAllWindows =
        Scene_Map.prototype.createAllWindows;
    Scene_Map.prototype.createAllWindows = function() {
        _LogWindow_Scene_Map_createAllWindows.call(this);
        attachLogWindow(this);
    };

    var _LogWindow_Scene_Map_update = Scene_Map.prototype.update;
    Scene_Map.prototype.update = function() {
        var log = attachLogWindow(this);
        if (log.isOpen()) {
            log.update();
            return;
        }
        _LogWindow_Scene_Map_update.call(this);
        // Scene_Base.update inside the original already updated the
        // log sprite as a scene child; update again only if it was
        // attached after that pass (first frame).
        if (!log._updatedThisFrame) log.update();
        log._updatedThisFrame = false;
    };

    var _LogWindow_Sprite_LogWindow_update =
        Sprite_LogWindow.prototype.update;
    Sprite_LogWindow.prototype.update = function() {
        this._updatedThisFrame = true;
        _LogWindow_Sprite_LogWindow_update.call(this);
    };

    var _LogWindow_Scene_Map_isMapTouchOk =
        Scene_Map.prototype.isMapTouchOk;
    Scene_Map.prototype.isMapTouchOk = function() {
        var log = this._logWindow;
        if (log && (log.isOpen() || log._pointerOverButton())) return false;
        return _LogWindow_Scene_Map_isMapTouchOk.call(this);
    };

    var _LogWindow_Scene_Map_isMenuEnabled =
        Scene_Map.prototype.isMenuEnabled;
    Scene_Map.prototype.isMenuEnabled = function() {
        if (this._logWindow && this._logWindow.isOpen()) return false;
        return _LogWindow_Scene_Map_isMenuEnabled.call(this);
    };

    var _LogWindow_Scene_Map_terminate = Scene_Map.prototype.terminate;
    Scene_Map.prototype.terminate = function() {
        if (this._logWindow) this._logWindow.dispose();
        _LogWindow_Scene_Map_terminate.call(this);
    };

    var _LogWindow_Game_Interpreter_pluginCommand =
        Game_Interpreter.prototype.pluginCommand;
    Game_Interpreter.prototype.pluginCommand = function(command, args) {
        _LogWindow_Game_Interpreter_pluginCommand.call(this, command, args);
        if (command !== 'LogWindow') return;
        var action = String(args[0] || 'toggle').toLowerCase()
            .replace(/[-_]/g, '');
        var log = currentLogSprite();
        if (action === 'clear') clearHistory();
        else if (action === 'hidepickups') hidePickups();
        else if (action === 'showpickups') showPickups();
        else if (action === 'togglepickups') togglePickups();
        else if (action === 'suppressnextpickup' ||
                action === 'suppressnextpickups') {
            suppressNextPickup(args[1]);
        }
        else if (log && action === 'open') log.open();
        else if (log && action === 'close') log.close();
        else if (log && action === 'toggle') log.toggle();
    };

    window.LogWindow = {
        CONFIG: CONFIG,
        open: function() {
            var log = currentLogSprite();
            if (log) log.open();
        },
        close: function() {
            var log = currentLogSprite();
            if (log) log.close();
        },
        toggle: function() {
            var log = currentLogSprite();
            if (log) log.toggle();
        },
        addItem: addItem,
        addDialogue: addDialogue,
        hidePickups: hidePickups,
        showPickups: showPickups,
        togglePickups: togglePickups,
        setPickupsHidden: setPickupsHidden,
        pickupsHidden: pickupsHidden,
        suppressNextPickup: suppressNextPickup,
        withItemGainsSuppressed: withItemGainsSuppressed,
        entries: function() {
            ensureSaveData();
            return JSON.parse(JSON.stringify(_entries));
        },
        clear: clearHistory,
        state: function() {
            var log = currentLogSprite();
            return {
                open: !!(log && log.isOpen()),
                entries: _entries.length,
                pendingItems: _pendingItems.length,
                pickupsHidden: pickupsHidden(),
                suppressNextPickups: _suppressNextPickups,
                activeEntries: log ? log._activeEntries.length : 0,
                scrollLines: log ? log._scrollLines : 0,
                scrollbarAlpha: log ? log._scrollbarAlpha : 0
            };
        }
    };
    window.Sprite_LogWindow = Sprite_LogWindow;
})();
