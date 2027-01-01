/*:
 * @plugindesc v1.0.1 MouseCursor: contextual sprite cursor (map/event/menu/ally/enemy) replacing the OS cursor.
 * @author Calico
 *
 * @param Cursor File
 * @desc Sheet in img/shared/, 8 frames in one row: map, event, menu, menu pressed, ally, ally pressed, enemy, enemy pressed.
 * @default cursors
 *
 * @param Frame Size
 * @type number
 * @min 8
 * @desc Width and height of one cursor frame in pixels.
 * @default 32
 *
 * @param Map Hotspot X
 * @type number
 * @desc Pointer point inside the map/event frames, X.
 * @default 8
 *
 * @param Map Hotspot Y
 * @type number
 * @desc Pointer point inside the map/event frames, Y.
 * @default 8
 *
 * @param Menu Hotspot X
 * @type number
 * @desc Pointer point inside the menu hand frames, X (fingertip).
 * @default 11
 *
 * @param Menu Hotspot Y
 * @type number
 * @desc Pointer point inside the menu hand frames, Y (fingertip).
 * @default 0
 *
 * @param Target Hotspot X
 * @type number
 * @desc Pointer point inside the ally/enemy reticle frames, X (center).
 * @default 16
 *
 * @param Target Hotspot Y
 * @type number
 * @desc Pointer point inside the ally/enemy reticle frames, Y (center).
 * @default 15
 *
 * @help
 * State priority, highest first:
 *   1. Battle target selection: enemy cursor for enemy pools and
 *      all-target mode, ally cursor for ally pools. Hovering a
 *      battler outside target selection also selects its side.
 *   2. Battle otherwise (action selection, execution): menu cursor.
 *   3. Menu scenes (party menu, options, save/load, shop, name,
 *      title, game over) and open map dialogue: menu cursor.
 *   4. Map, pointer over an event tile: event cursor. Events whose
 *      note contains $nocursor are invisible to this feature.
 *   5. Map otherwise: map cursor.
 *
 * Menu, ally and enemy cursors swap to their pressed frame while
 * the left mouse button is held. Map and event frames are static
 * (no animation, no pressed variant in the sheet).
 *
 * The OS cursor is hidden only after the sheet has loaded and the
 * pointer is inside the canvas; it is restored on window blur,
 * pointer leave, and touch input. Right-click (M2) never opens the
 * OS context menu and never hides the sprite or restores the OS
 * cursor: contextmenu is prevented in capture phase, transient
 * blur/leave during M2 is ignored, and the OS-hide style is
 * re-asserted every render. The sprite updates inside
 * Graphics.render, so position and state track at render rate
 * under FramePacing, and the sprite is excluded from transform
 * interpolation. Pointer position is read from DoctrineCore.pointer
 * pos()/inside() only; consumeMoved() is never called.
 *
 * Load after DoctrineCore and BattleTarget.
 */
(function() {
    'use strict';
    if (typeof DoctrineCore === 'undefined') {
        throw new Error('MouseCursor requires DoctrineCore (load DoctrineCore.js first)');
    }
    var params = PluginManager.parameters('MouseCursor');
    function num(name, def) {
        var v = Number(params[name]);
        return isFinite(v) ? v : def;
    }
    var FILE = String(params['Cursor File'] || 'cursors');
    var FRAME = Math.max(8, Math.round(num('Frame Size', 32)));
    var HOTSPOT = {
        map:    { x: num('Map Hotspot X', 8),    y: num('Map Hotspot Y', 8) },
        event:  { x: num('Map Hotspot X', 8),    y: num('Map Hotspot Y', 8) },
        menu:   { x: num('Menu Hotspot X', 11),  y: num('Menu Hotspot Y', 0) },
        ally:   { x: num('Target Hotspot X', 16), y: num('Target Hotspot Y', 15) },
        enemy:  { x: num('Target Hotspot X', 16), y: num('Target Hotspot Y', 15) }
    };
    var FRAME_INDEX = { map: 0, event: 1, menu: 2, ally: 4, enemy: 6 };
    var PRESSED_INDEX = { menu: 3, ally: 5, enemy: 7 };

    var bitmap = ImageManager.loadBitmap('img/shared/', FILE, 0, true);
    var sprite = new Sprite(bitmap);
    sprite._noInterpolate = true;
    sprite._mouseCursor = true;
    sprite.visible = false;
    sprite.z = 9999;

    var pressed = false;
    var rightHeld = false;
    var rightGraceUntil = 0;
    var touchMode = false;
    var blurred = false;
    var osHidden = false;
    var currentState = 'map';
    var currentFrame = -1;
    var cachedCanvas = null;

    function setOsCursorHidden(hidden) {
        if (typeof document === 'undefined') return;
        var value = hidden ? 'none' : '';
        // S24/C1: this runs every render; cache the canvas node
        // instead of a DOM id lookup per frame. Re-resolve only if
        // the cached node left the document (canvas replaced).
        if (!cachedCanvas || cachedCanvas.isConnected === false) {
            cachedCanvas = document.getElementById('GameCanvas');
        }
        var canvas = cachedCanvas;
        // Re-assert every call: an OS context menu or another writer
        // can reset the style without changing osHidden, and the
        // early return then left the OS cursor visible (M2 flicker).
        if (document.body && document.body.style.cursor !== value) {
            document.body.style.cursor = value;
        }
        if (canvas && canvas.style.cursor !== value) {
            canvas.style.cursor = value;
        }
        osHidden = hidden;
    }

    function rightActive() {
        return rightHeld || Date.now() < rightGraceUntil;
    }

    if (typeof document !== 'undefined') {
        // M2 must never open the OS context menu: MV core only sets
        // oncontextmenu on elements present at init, and the menu
        // opening fires transient blur/leave that hid the sprite and
        // restored the OS cursor for a split second.
        document.addEventListener('contextmenu', function(e) {
            e.preventDefault();
            e.stopPropagation();
            rightGraceUntil = Date.now() + 250;
        }, true);
        document.addEventListener('mousedown', function(e) {
            if (e.button === 0) pressed = true;
            if (e.button === 2) {
                rightHeld = true;
                rightGraceUntil = Date.now() + 250;
                e.preventDefault();
            }
            touchMode = false;
        });
        document.addEventListener('mouseup', function(e) {
            if (e.button === 0) pressed = false;
            if (e.button === 2) {
                rightHeld = false;
                rightGraceUntil = Date.now() + 250;
                e.preventDefault();
            }
        });
        document.addEventListener('mousemove', function(e) {
            touchMode = false;
            if (typeof e.buttons === 'number') {
                rightHeld = (e.buttons & 2) !== 0;
                // Resync pressed: release outside the window never
                // delivers mouseup, pressed frame would stick.
                pressed = (e.buttons & 1) !== 0;
            }
        });
        document.addEventListener('touchstart', function() {
            touchMode = true;
            pressed = false;
            rightHeld = false;
        }, { passive: true });
    }
    if (typeof window !== 'undefined') {
        window.addEventListener('blur', function() {
            // Transient blur from an M2 context menu is not a real
            // focus loss; ignoring it keeps sprite + OS-hide stable.
            if (rightActive()) return;
            blurred = true;
            pressed = false;
        });
        window.addEventListener('focus', function() { blurred = false; });
    }

    function isScene(scene, ctorName) {
        var ctor = window[ctorName];
        return !!ctor && scene instanceof ctor;
    }

    function hoveringBattler(list, pos) {
        if (!list) return false;
        for (var i = 0; i < list.length; i++) {
            var sp = list[i];
            if (!sp || !sp.visible || !sp.bitmap || !sp._battler) continue;
            if (sp._battler.isDead && sp._battler.isDead()) continue;
            var w = sp.width * Math.abs(sp.scale.x);
            var h = sp.height * Math.abs(sp.scale.y);
            var left = sp.x - w * sp.anchor.x;
            var top = sp.y - h * sp.anchor.y;
            if (pos.x >= left && pos.x < left + w &&
                    pos.y >= top && pos.y < top + h) {
                return true;
            }
        }
        return false;
    }

    function battleState(scene, pos) {
        if (typeof scene._isInTargetSelectionPhase === 'function' &&
                scene._isInTargetSelectionPhase() &&
                scene._targetPool && scene._targetPool.length > 0) {
            // Phase 04: all-mode derived by selector from the
            // pending action scope; no duplicate scene latch.
            // Render-time read: lightweight selector only, so the
            // cursor never forces a second full presentation build
            // after the battle phase mutation.
            var targetSelection = (window.BattlePresentationSelector &&
                typeof BattlePresentationSelector.dimming === 'function' &&
                BattlePresentationSelector.dimming(scene)
                    .targetSelection) || null;
            if (targetSelection && targetSelection.allMode) {
                return 'enemy';
            }
            var first = scene._targetPool[0];
            return (first && first.isActor && first.isActor()) ? 'ally' : 'enemy';
        }
        // Hovering a battler outside target selection selects its side.
        var spriteset = scene._spriteset;
        if (spriteset) {
            // C1: no per-render groups/list wrapper allocation.
            if (hoveringBattler(spriteset._enemySprites, pos)) {
                return 'enemy';
            }
            if (hoveringBattler(spriteset._actorSprites, pos)) {
                return 'ally';
            }
        }
        return 'menu';
    }

    function mapState(pos) {
        if (typeof $gameMessage !== 'undefined' && $gameMessage &&
                $gameMessage.isBusy && $gameMessage.isBusy()) {
            return 'menu';
        }
        if (typeof $gameMap === 'undefined' || !$gameMap) return 'map';
        var zoom = 1;
        if (window.CameraControl && typeof CameraControl.zoom === 'function') {
            zoom = CameraControl.zoom() || 1;
        }
        // BetterCamera zoom pivots at screen center, not origin:
        // worldPx = center + (pos - center) / zoom.
        var cx = Graphics.width / 2, cy = Graphics.height / 2;
        var worldX = cx + (pos.x - cx) / zoom;
        var worldY = cy + (pos.y - cy) / zoom;
        var tileX = Math.floor($gameMap.displayX() + worldX / $gameMap.tileWidth());
        var tileY = Math.floor($gameMap.displayY() + worldY / $gameMap.tileHeight());
        // C1: eventsXy() double-filters (two array allocations)
        // every render. Scan the event list directly with the
        // same pos() test; fall back to eventsXy if the private
        // list is unavailable. $nocursor is static per event
        // data, so cache the verdict on the event keyed by the
        // data object identity.
        var events = Array.isArray($gameMap._events) ?
            $gameMap._events : $gameMap.eventsXy(tileX, tileY);
        for (var i = 0; i < events.length; i++) {
            var ev = events[i];
            if (!ev || ev._erased) continue;
            if (events === $gameMap._events &&
                    !(ev.pos && ev.pos(tileX, tileY))) continue;
            var data = ev.event ? ev.event() : null;
            if (ev._mouseCursorNoteData !== data) {
                ev._mouseCursorNoteData = data;
                ev._mouseCursorNoCursor = !!(data && data.note &&
                    String(data.note).indexOf('$nocursor') >= 0);
            }
            if (ev._mouseCursorNoCursor) continue;
            return 'event';
        }
        return 'map';
    }

    function resolveState(scene, pos) {
        if (!scene) return 'menu';
        if (isScene(scene, 'Scene_Battle')) return battleState(scene, pos);
        if (isScene(scene, 'Scene_Map')) return mapState(pos);
        // Party menu, options, save/load, shop, name, title, game
        // over and any other scene: menu cursor.
        return 'menu';
    }

    // Reused scratch: resolveState only reads x/y (C1).
    var cursorPos = { x: 0, y: 0 };
    function updateCursor(stage) {
        var pointer = DoctrineCore.pointer;
        var ready = bitmap && bitmap.isReady && bitmap.isReady();
        cursorPos.x = pointer.x();
        cursorPos.y = pointer.y();
        var posKnown = cursorPos.x > -9000;
        var show = ready && !touchMode &&
            ((!blurred && pointer.inside()) || (rightActive() && posKnown));
        if (!show) {
            if (sprite.visible) sprite.visible = false;
            setOsCursorHidden(false);
            return;
        }
        var pos = cursorPos;
        currentState = resolveState(stage, pos);
        var frame = FRAME_INDEX[currentState];
        if (pressed && PRESSED_INDEX[currentState] != null) {
            frame = PRESSED_INDEX[currentState];
        }
        if (frame !== currentFrame) {
            currentFrame = frame;
            sprite.setFrame(frame * FRAME, 0, FRAME, FRAME);
        }
        var hot = HOTSPOT[currentState];
        var nextX = Math.round(pos.x - hot.x);
        var nextY = Math.round(pos.y - hot.y);
        if (sprite.x !== nextX) sprite.x = nextX;
        if (sprite.y !== nextY) sprite.y = nextY;
        // BattleEndScreen.applyFade fades every scene child to
        // opacity 0, cursor included, and never restores it:
        // sprite stayed invisible through end screen and map.
        // Render runs after scene update, so re-assert here wins.
        if (sprite.opacity !== 255) sprite.opacity = 255;
        if (!sprite.visible) sprite.visible = true;
        if (sprite.parent !== stage) {
            if (sprite.parent) sprite.parent.removeChild(sprite);
            stage.addChild(sprite);
        } else if (stage.children[stage.children.length - 1] !== sprite) {
            stage.addChild(sprite); // raise to top
        }
        setOsCursorHidden(true);
    }

    var _Graphics_render = Graphics.render;
    Graphics.render = function(stage) {
        if (stage) updateCursor(stage);
        _Graphics_render.call(this, stage);
    };

    window.MouseCursor = {
        state: function() { return currentState; },
        frame: function() { return currentFrame; },
        sprite: sprite,
        refresh: function() {
            if (SceneManager._scene) updateCursor(SceneManager._scene);
        }
    };
})();
