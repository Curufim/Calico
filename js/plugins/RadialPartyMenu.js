/*:
 * @plugindesc Creates a fancy radial party menu with rotating portraits, animated glow, and smooth fade-in.
 * @author AI Collaborator
 * @help
 * ============================================================================
 * Instructions
 * ============================================================================
 * Simply turn this plugin ON. When opening the main menu, the party status 
 * is replaced with an interactive radial selector where the selected hero 
 * is locked at the top center with an animated glow and large portrait.
 * 
 * Controls: Left/Right (or A/D) to rotate/cycle party members.
 * ============================================================================
 */

(function() {

    //-------------------------------------------------------------------------
    // Scene_Menu Overrides
    //-------------------------------------------------------------------------
    var _Scene_Menu_createCommandWindow = Scene_Menu.prototype.createCommandWindow;
    Scene_Menu.prototype.createCommandWindow = function() {
        _Scene_Menu_createCommandWindow.call(this);
        this._commandWindow.setHandler('escape', this.popScene.bind(this));
    };

    var _Scene_Menu_createStatusWindow = Scene_Menu.prototype.createStatusWindow;
    Scene_Menu.prototype.createStatusWindow = function() {
        // Replace default status window with our custom Radial Party Window
        this._radialStatusWindow = new Window_RadialPartyMenu();
        this._radialStatusWindow.setHandler('ok', this.onPersonalOk.bind(this));
        this._radialStatusWindow.setHandler('cancel', this.onPersonalCancel.bind(this));
        this.addChild(this._radialStatusWindow);
    };

    Scene_Menu.prototype.onPersonalOk = function() {
        // Standard menu command integration when selecting a party member
        this._commandWindow.activate();
        this._radialStatusWindow.deactivate();
    };

    Scene_Menu.prototype.onPersonalCancel = function() {
        this._radialStatusWindow.deactivate();
        this._commandWindow.activate();
    };


    //-------------------------------------------------------------------------
    // Window_RadialPartyMenu
    //-------------------------------------------------------------------------
    function Window_RadialPartyMenu() {
        this.initialize.apply(this, arguments);
    }

    Window_RadialPartyMenu.prototype = Object.create(Window_Selectable.prototype);
    Window_RadialPartyMenu.prototype.constructor = Window_RadialPartyMenu;

    Window_RadialPartyMenu.prototype.initialize = function() {
        var width = Graphics.boxWidth;
        var height = Graphics.boxHeight;
        Window_Selectable.prototype.initialize.call(this, 0, 0, width, height);
        
        // Requirement 1: Animated fade-in for menu opening
        this.opacity = 0;
        this._fadeCounter = 0;

        this._rotationAngle = 0;
        this._targetRotation = 0;
        this.refresh();
        this.select(0);
        this.activate();
    };

    Window_RadialPartyMenu.prototype.maxItems = function() {
        return $gameParty.members().length;
    };

    Window_RadialPartyMenu.prototype.itemWidth = function() {
        return 120;
    };

    Window_RadialPartyMenu.prototype.itemHeight = function() {
        return 120;
    };

    Window_RadialPartyMenu.prototype.update = function() {
        Window_Selectable.prototype.update.call(this);
        
        // Handle fade-in animation
        if (this.opacity < 255) {
            this.opacity += 15;
        }

        // Smooth rotation interpolation towards target angle
        var diff = this._targetRotation - this._rotationAngle;
        if (Math.abs(diff) > 0.001) {
            this._rotationAngle += diff * 0.2;
            this.refresh();
        } else {
            this._rotationAngle = this._targetRotation;
        }
    };

    Window_RadialPartyMenu.prototype.select = function(index) {
        Window_Selectable.prototype.select.call(this, index);
        if (index >= 0) {
            var n = this.maxItems();
            // Calculate target rotation so selected item lands at top (-Math.PI / 2)
            this._targetRotation = - (index * (Math.PI * 2 / n));
        }
    };

    Window_RadialPartyMenu.prototype.cursorDown = function(wrap) { this.cursorRight(wrap); };
    Window_RadialPartyMenu.prototype.cursorUp = function(wrap) { this.cursorLeft(wrap); };
    
    Window_RadialPartyMenu.prototype.cursorRight = function(wrap) {
        var index = this.index();
        var maxItems = this.maxItems();
        if (index < maxItems - 1 || wrap) {
            this.select((index + 1) % maxItems);
            SoundManager.setValue('Cursor');
        }
    };

    Window_RadialPartyMenu.prototype.cursorLeft = function(wrap) {
        var index = this.index();
        var maxItems = this.maxItems();
        if (index > 0 || wrap) {
            this.select((index - 1 + maxItems) % maxItems);
            SoundManager.setValue('Cursor');
        }
    };

    Window_RadialPartyMenu.prototype.refresh = function() {
        if (!this.contents) return;
        this.contents.clear();

        var members = $gameParty.members();
        var n = members.length;
        if (n === 0) return;

        var centerX = this.width / 2;
        var centerY = this.height / 2 - 20;
        var radius = 140; // Distance of portraits from center

        // Draw background darkening helper if needed (Requirement 2)
        // (Scene_Menu automatically dims background, but we can draw subtle radial guidance)
        this.drawRadialBackground(centerX, centerY, radius);

        for (var i = 0; i < n; i++) {
            var actor = members[i];
            var angle = (i * (Math.PI * 2 / n)) + this._rotationAngle - (Math.PI / 2);

            var x = centerX + Math.cos(angle) * radius - (this.itemWidth() / 2);
            var y = centerY + Math.sin(angle) * radius - (this.itemHeight() / 2);

            var isSelected = (i === this.index());

            // Draw Portrait & Glow
            this.drawHeroNode(actor, x, y, isSelected);
        }

        // Draw detailed stats of the selected hero at the fixed top / bottom panel
        var selectedActor = members[this.index()];
        if (selectedActor) {
            this.drawSelectedHeroDetails(selectedActor, centerX, centerY);
        }
    };

    Window_RadialPartyMenu.prototype.drawRadialBackground = function(cx, cy, radius) {
        this.contents.paintOpacity = 60;
        this.contents.strokeStyle = 'rgba(255, 255, 255, 0.3)';
        this.contents.lineWidth = 2;
        this.contents.drawCircle(cx, cy, radius);
        this.contents.paintOpacity = 255;
    };

    Window_RadialPartyMenu.prototype.drawHeroNode = function(actor, x, y, isSelected) {
        var pw = 144;
        var ph = 144;
        var faceName = actor.faceName();
        var faceIndex = actor.faceIndex();
        var bitmap = ImageManager.loadFace(faceName);

        var drawSize = isSelected ? 110 : 75; // Requirement 3: Large hero portraits
        var dx = x + (this.itemWidth() - drawSize) / 2;
        var dy = y + (this.itemHeight() - drawSize) / 2;

        if (bitmap.isReady()) {
            // Requirement 5: Animated glow on the selected option
            if (isSelected) {
                var pulse = Math.sin(Graphics.frameCount * 0.15) * 8 + 12; // Pulsing glow size
                this.contents.fillRect(dx - pulse/2, dy - pulse/2, drawSize + pulse, drawSize + pulse, 'rgba(255, 220, 50, 0.4)');
                this.contents.fillRect(dx - pulse/4, dy - pulse/4, drawSize + pulse/2, drawSize + pulse/2, 'rgba(255, 255, 255, 0.6)');
            }

            // Draw Face Graphic
            var sw = pw / 4;
            var sh = ph / 4;
            var sx = (faceIndex % 4) * sw;
            var sy = Math.floor(faceIndex / 4) * sh;

            this.contents.blt(bitmap, sx, sy, sw, sh, dx, dy, drawSize, drawSize);

            // Draw Name tag below portrait
            this.contents.fontSize = isSelected ? 20 : 14;
            this.contents.fontBold = isSelected;
            this.contents.textColor = isSelected ? '#ffeb3b' : '#ffffff';
            this.contents.drawText(actor.name(), x - 20, dy + drawSize + 2, this.itemWidth() + 40, 24, 'center');
            this.contents.fontBold = false;
        } else {
            bitmap.addLoadListener(this.refresh.bind(this));
        }
    };

    Window_RadialPartyMenu.prototype.drawSelectedHeroDetails = function(actor, cx, cy) {
        // Requirement 4: Selected option info is highlighted at the bottom/middle area
        var boxWidth = 360;
        var boxHeight = 90;
        var bx = cx - boxWidth / 2;
        var by = cy + 130;

        this.contents.paintOpacity = 180;
        this.contents.fillRect(bx, by, boxWidth, boxHeight, 'rgba(0, 0, 0, 0.7)');
        this.contents.paintOpacity = 255;

        this.contents.fontSize = 18;
        this.contents.textColor = '#00e5ff';
        this.contents.drawText(actor.name() + " (Lv. " + actor.level + ")", bx + 15, by + 10, boxWidth - 30, 24, 'left');

        this.contents.fontSize = 14;
        this.contents.textColor = '#ffffff';
        this.contents.drawText("HP: " + actor.hp + " / " + actor.mhp, bx + 15, by + 40, 150, 20, 'left');
        this.contents.drawText("MP: " + actor.mp + " / " + actor.mmp, bx + 180, by + 40, 150, 20, 'left');
    };

    Window_RadialPartyMenu.prototype.isOkEnabled = function() {
        return true;
    };

    Window_RadialPartyMenu.prototype.isCancelEnabled = function() {
        return true;
    };

})();