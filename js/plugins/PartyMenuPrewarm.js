/*:
 * @plugindesc v1.0 PartyMenuPrewarm: idle-frame prewarm + persistent prebuilt Scene_PartyMenu (assets, display tree, subviews, GPU upload). Load AFTER PartyMenu_RelicGridSubView.
 * @author
 *
 * @param Enabled
 * @desc Master switch. False = stock construct-on-open behavior.
 * @default true
 *
 * @param Slice Budget Ms
 * @desc Soft per-frame budget for one idle prewarm slice on Scene_Map.
 * @default 2.5
 *
 * @param Start Delay Frames
 * @desc Idle Scene_Map frames to wait after map start before prewarming.
 * @default 24
 *
 * @param Signature Poll Frames
 * @desc Frames between dynamic-state signature polls while parked.
 * @default 20
 *
 * @param Warm Render
 * @desc Render the parked menu/subviews to an offscreen target during idle slices (shader/filter/texture warm).
 * @default true
 *
 * @param Asset Batch
 * @desc Assets probed/loaded per idle slice.
 * @default 3
 *
 * @help
 * PartyMenuPrewarm.js
 * ===================
 * Load AFTER PartyMenu_RelicGridSubView.js (last PartyMenu plugin).
 *
 * Goal: opening Scene_PartyMenu never pays construction, asset
 * decode, canvas redraw, or first-render GPU upload cost.
 *
 * Architecture:
 *  1. Asset phase (idle Scene_Map slices): every menu bitmap is
 *     probed with a plain Image first. A missing asset aborts
 *     prebuild WITHOUT touching ImageManager, so stock failure
 *     behavior is preserved exactly (an error bitmap in the
 *     ImageManager cache would poison Scene_Base.isReady for
 *     every later scene). Probed assets then load through
 *     DoctrineCore.skin (the shared cache construction uses).
 *  2. Build phase: one persistent Scene_PartyMenu instance is
 *     constructed incrementally. Scene_PartyMenu.create and each
 *     subview create wrapper defer their exact construction
 *     steps to the scheduler queue, in stock order, so child
 *     z-order is identical to a stock create. Wheel listeners
 *     are detached immediately after each construction step;
 *     the parked menu owns no live listeners.
 *  3. Refresh phase: dynamic content (status/formation/grid/
 *     item previews, Pixie block) is drawn parked, then every
 *     bitmap in the tree is GPU-uploaded in pixel-budgeted
 *     batches and the main page, grayscale filter path, and
 *     each subview (opened, rendered, closed parked) are
 *     rendered once to an offscreen RenderTexture. Controller
 *     update() is never called parked (it reads live input).
 *  4. Open: SceneManager.goto(Scene_PartyMenu) is intercepted
 *     (push/pop funnel through goto in MV, including return
 *     from Config/Save). The persistent instance is reset to
 *     stock-open state (formation-leader tab, status focus,
 *     open animation at 0, subviews closed, transient input
 *     cleared), signature-refreshed, and supplied as
 *     SceneManager._nextScene. Create on reuse attaches wheel
 *     listeners only; no display-tree construction runs.
 *  5. Close: terminate runs the stock chain (relic session
 *     restore, listener detach, grayscale clear), then the
 *     instance is parked instead of discarded.
 *  6. Invalidation: DataManager.createGameObjects /
 *     extractSaveContents bump an epoch (new game / load);
 *     a cheap dynamic signature (party, HP/MP/level, gold,
 *     inventory, relic epochs, Pixie points) is polled on idle
 *     map frames. Changes queue a parked refresh + re-warm
 *     (battle return, loot, party join) before the next open.
 *     Resolution change discards and rebuilds the parked tree.
 *  7. Fallbacks: opening before prebuild finishes either
 *     finishes the remaining build steps synchronously (never
 *     worse than stock) or, if no instance exists yet, stock-
 *     constructs and adopts that instance on close, so
 *     persistence holds from the first open onward. Build or
 *     refresh failure discards the instance and stock path
 *     resumes; repeated failure disables prewarm for the
 *     session. Diagnostics: PartyMenuPrewarm.state().
 *
 * ES5 only. Doctrine Part I (S15/S16/S24) + Part III (C1-C7):
 * scheduler work is idle-gated, slice-budgeted, signature/
 * dirty-checked, and settled-parked state does no per-frame
 * work beyond the bounded signature poll.
 */
(function() {
    'use strict';

    if (!window.DoctrineCore) {
        throw new Error('PartyMenuPrewarm requires DoctrineCore');
    }
    if (typeof Scene_PartyMenu === 'undefined' ||
            typeof Scene_Map === 'undefined' ||
            typeof SceneManager === 'undefined') {
        throw new Error('PartyMenuPrewarm requires Scene_PartyMenu ' +
            '(load after PartyMenu_RelicGridSubView)');
    }
    var DC = window.DoctrineCore;

    var params = (typeof PluginManager !== 'undefined' &&
        PluginManager.parameters) ?
        PluginManager.parameters('PartyMenuPrewarm') : {};
    function paramBool(name, def) {
        var v = params[name];
        if (v == null || v === '') return def;
        return String(v).toLowerCase() === 'true';
    }
    function paramNum(name, def, lo, hi) {
        var v = Number(params[name]);
        if (!isFinite(v)) v = def;
        return Math.max(lo, Math.min(hi, v));
    }
    var CFG = {
        enabled: paramBool('Enabled', true),
        budgetMs: paramNum('Slice Budget Ms', 2.5, 0.5, 8),
        startDelay: Math.round(paramNum('Start Delay Frames', 24, 0, 600)),
        pollFrames: Math.round(paramNum('Signature Poll Frames', 20, 5, 240)),
        warmRender: paramBool('Warm Render', true),
        assetBatch: Math.round(paramNum('Asset Batch', 3, 1, 16))
    };
    var menuParams = (typeof PluginManager !== 'undefined' &&
        PluginManager.parameters) ?
        PluginManager.parameters('Scene_PartyMenu') : {};
    var IMG_DIR = String(menuParams['Image Directory'] || 'img/menu/');
    var SHARED_DIR = 'img/shared/';
    var FACE_DIR = 'img/faces/';

    // ---------------------------------------------------------------
    // State
    // ---------------------------------------------------------------
    var _instance = null;        // persistent Scene_PartyMenu
    var _candidate = null;       // stock instance awaiting adoption
    var _building = false;
    var _built = false;
    var _active = false;         // menu is current/next scene
    var _pendingOpen = false;    // goto supplied instance, create pending
    var _listenersAttached = false;
    var _mainDeferred = false;
    var _pendingBuild = null;    // steps collected during create()
    var _queue = [];             // scheduler jobs {key,label,fn,wait}
    var _queuedKeys = {};
    var _epoch = 0;
    var _builtEpoch = -1;
    var _dimsW = 0;
    var _dimsH = 0;
    var _signature = null;
    var _warmedSignature = null;
    var _mapFrames = 0;
    var _mapStartFrame = 0;
    var _nextEligibleFrame = 0;
    var _lastPollFrame = -100000;
    var _cooldownUntilFrame = 0;
    var _failures = 0;
    var _disabledSession = false;
    var _assetMissing = [];
    var _assetBlockedEpoch = -1;
    var _probeState = {};        // path -> 'pending'|'ok'|'error'
    var _loadedSpecs = {};       // path -> bitmap (shared cache)
    var _renderTexture = null;
    var _contextHooked = false;
    var _collectStamp = 0;
    var _syncFinish = false;
    var _renderDisabled = false;
    var _uploadDisabled = false;
    var _diag = {
        jobsRun: 0, slices: 0, maxSliceMs: 0, maxSliceLabel: '',
        lastSliceMs: 0, uploads: 0, renders: 0, opensReused: 0,
        opensStock: 0, syncFinishes: 0, lastError: ''
    };

    function nowMs() {
        if (typeof performance !== 'undefined' && performance.now) {
            return performance.now();
        }
        return Date.now();
    }
    function phase() {
        if (!CFG.enabled || _disabledSession) return 'disabled';
        if (_active) return 'active';
        if (_building) return 'building';
        if (_queue.length) return 'warming';
        if (_built) return 'ready';
        if (_assetMissing.length) return 'asset-blocked';
        return 'idle';
    }

    // ---------------------------------------------------------------
    // Dynamic signature (C2: cheap, bounded, no string building)
    // ---------------------------------------------------------------
    function partyMembers() {
        if (typeof $gameParty === 'undefined' || !$gameParty) return [];
        if ($gameParty.allMembers) {
            var all = $gameParty.allMembers();
            if (all && all.length) return all;
        }
        return $gameParty.battleMembers ? $gameParty.battleMembers() : [];
    }
    function portraitBase(actor) {
        var data = actor && actor.actor ? actor.actor() : null;
        var note = data && data.note ? String(data.note) : '';
        var m = note.match(/\$portrait\s*:\s*([^\s\r\n<>,]+)/i);
        if (m && m[1]) return m[1].replace(/\.png$/i, '').trim();
        var id = actor && actor.actorId ? actor.actorId() : 1;
        return 'actor' + id;
    }
    function computeSignature() {
        var h = 2166136261 | 0;
        function mix(n) {
            h = ((h << 5) - h + (n | 0)) | 0;
            h = (h ^ (h >>> 13)) | 0;
        }
        function mixStr(s) {
            if (!s) { mix(0); return; }
            var len = Math.min(s.length, 48);
            mix(s.length);
            for (var i = 0; i < len; i++) mix(s.charCodeAt(i));
        }
        mix(_epoch);
        if (typeof $gameParty === 'undefined' || !$gameParty) return h;
        mix($gameParty.gold ? $gameParty.gold() : 0);
        var members = partyMembers();
        mix(members.length);
        for (var i = 0; i < members.length; i++) {
            var a = members[i];
            if (!a) { mix(-1); continue; }
            mix(a.actorId ? a.actorId() : 0);
            mix(a.hp || 0); mix(a.mhp || 0);
            mix(a.mp || 0); mix(a.mmp || 0);
            mix(a.level || 0);
            mix(a.currentExp ? a.currentExp() : 0);
            mix(a._classId || 0);
            mixStr(a.name ? a.name() : '');
            mixStr(portraitBase(a));
            if (window.RelicGridCore &&
                    window.RelicGridCore.stateEpoch) {
                mix(window.RelicGridCore.stateEpoch(a));
            }
        }
        var formation = $gameParty.formationMembers ?
            $gameParty.formationMembers() : members;
        mix(formation ? formation.length : 0);
        if (formation) {
            for (var f = 0; f < formation.length; f++) {
                mix(formation[f] && formation[f].actorId ?
                    formation[f].actorId() : 0);
            }
        }
        var containers = [$gameParty._items, $gameParty._weapons,
            $gameParty._armors];
        for (var c = 0; c < containers.length; c++) {
            var box = containers[c];
            if (!box) { mix(0); continue; }
            for (var key in box) {
                if (!box.hasOwnProperty(key)) continue;
                mix(Number(key) * 131 + c);
                mix(box[key] || 0);
            }
        }
        if (window.PixieCore) {
            var pc = window.PixieCore;
            mix(pc.isUnlocked && pc.isUnlocked() ? 1 : 0);
            mix(pc.pointsAvailable ? pc.pointsAvailable() : 0);
            if (pc.allocatedPoints) {
                mix(pc.allocatedPoints('water'));
                mix(pc.allocatedPoints('earth'));
                mix(pc.allocatedPoints('fire'));
            }
            mixStr(pc.lastAllocatedElement ?
                pc.lastAllocatedElement() : '');
        }
        return h;
    }

    // ---------------------------------------------------------------
    // Assets: probe (no ImageManager) -> shared load -> wait
    // ---------------------------------------------------------------
    function assetSpecs() {
        var specs = [];
        var seen = {};
        function add(dir, name) {
            var path = dir + encodeURIComponent(name) + '.png';
            if (seen[path]) return;
            seen[path] = true;
            specs.push({ dir: dir, name: name, path: path });
        }
        var menuNames = ['party_menu_paper_bg', 'status_window',
            'grid_window', 'grid_window_in', 'item_window',
            'pixie_window', 'panel_border_001', 'formation_banner',
            'formation_segment', 'formation_bottom', 'arrow',
            'grid_0', 'grid_1', 'grid_2', 'rotate', 'item_frame'];
        var i;
        for (i = 0; i < menuNames.length; i++) add(IMG_DIR, menuNames[i]);
        var sharedNames = ['button', 'coin', 'empty_icon_frame_mini',
            'gauge_mini_empty', 'hp_mini_full', 'mana_star_mini',
            'mp_mini_full', 'exp_mini_empty', 'exp_mini_full',
            'window_description', 'window_main', 'element_frame',
            'element_fire', 'element_water', 'element_air',
            'element_earth', 'element_physical', 'element_special'];
        for (i = 0; i < sharedNames.length; i++) {
            add(SHARED_DIR, sharedNames[i]);
        }
        add('img/battleui/', 'numerals');
        add('img/system/', 'IconSet');
        var members = partyMembers();
        var cap = Math.min(members.length, 8);
        for (i = 0; i < cap; i++) {
            var base = portraitBase(members[i]);
            add(FACE_DIR, base + '_mini');
            add(FACE_DIR, base + '_full');
        }
        // Relic icon/singular sprites for owned/equipped/fixed
        // relics (mirrors loadGridBitmap dir rules), bounded.
        if (window.RelicGridCore &&
                window.RelicGridCore.getRelics) {
            var relicSpecs = 0;
            for (i = 0; i < cap && relicSpecs < 64; i++) {
                var relics = window.RelicGridCore.getRelics(
                    members[i]) || [];
                for (var r = 0; r < relics.length &&
                        relicSpecs < 64; r++) {
                    var names = [relics[r].icon,
                        relics[r].singularSprite];
                    for (var n = 0; n < names.length; n++) {
                        if (!names[n]) continue;
                        var clean = String(names[n])
                            .replace(/\.png$/i, '').trim();
                        if (!clean) continue;
                        add(clean === 'empty_icon_frame_mini' ?
                            SHARED_DIR : IMG_DIR, clean);
                        relicSpecs++;
                    }
                }
            }
        }
        return specs;
    }
    function probeSpec(spec) {
        if (_probeState[spec.path]) return;
        if (typeof Image === 'undefined') {
            _probeState[spec.path] = 'ok';
            return;
        }
        _probeState[spec.path] = 'pending';
        var img = new Image();
        img.onload = function() {
            _probeState[spec.path] = 'ok';
            img.onload = null; img.onerror = null;
        };
        img.onerror = function() {
            _probeState[spec.path] = 'error';
            img.onload = null; img.onerror = null;
        };
        img.src = spec.path;
    }
    // Jobs ensuring specs are probed + shared-loaded. onMissing
    // runs (and remaining asset jobs are dropped) if any probe
    // fails, before ImageManager ever sees the missing file.
    function queueEnsureAssets(specs, onMissing) {
        var fresh = [];
        for (var i = 0; i < specs.length; i++) {
            if (!_loadedSpecs[specs[i].path]) fresh.push(specs[i]);
        }
        if (!fresh.length) return;
        var idx = 0;
        pushJob('asset-probe', 'asset-probe', function() {
            var n = 0;
            while (idx < fresh.length && n < CFG.assetBatch) {
                probeSpec(fresh[idx]);
                idx++; n++;
            }
            return idx >= fresh.length;
        }, 1);
        var waitFrames = 0;
        pushJob('asset-probe-wait', 'asset-probe-wait', function() {
            if (_syncFinish) return true;
            var pending = 0;
            var missing = [];
            for (var j = 0; j < fresh.length; j++) {
                var st = _probeState[fresh[j].path];
                if (st === 'error') missing.push(fresh[j].path);
                else if (st !== 'ok') pending++;
            }
            if (missing.length) {
                _assetMissing = missing;
                dropJobsByPrefix('asset-');
                if (onMissing) onMissing(missing);
                return true;
            }
            if (!pending) return true;
            waitFrames += 4;
            return waitFrames > 1200; // proceed; load listeners settle
        }, 4);
        var loadIdx = 0;
        pushJob('asset-load', 'asset-load', function() {
            var n = 0;
            while (loadIdx < fresh.length && n < CFG.assetBatch) {
                var spec = fresh[loadIdx];
                if (_probeState[spec.path] !== 'error') {
                    _loadedSpecs[spec.path] =
                        DC.skin.load(spec.dir, spec.name);
                }
                loadIdx++; n++;
            }
            // Pixie optional art lives in PixiePartyMenu's own
            // Bitmap.load cache; trigger its exported loaders.
            if (window.PixiePartyMenu) {
                if (window.PixiePartyMenu.pointBitmap) {
                    window.PixiePartyMenu.pointBitmap();
                }
                if (window.PixiePartyMenu.gemReady) {
                    window.PixiePartyMenu.gemReady();
                }
            }
            return loadIdx >= fresh.length;
        }, 1);
        var loadWait = 0;
        pushJob('asset-load-wait', 'asset-load-wait', function() {
            if (_syncFinish) return true;
            for (var j = 0; j < fresh.length; j++) {
                var bmp = _loadedSpecs[fresh[j].path];
                if (bmp && bmp.isReady && !bmp.isReady() &&
                        !(bmp.isError && bmp.isError())) {
                    loadWait += 4;
                    return loadWait > 1200;
                }
            }
            return true;
        }, 4);
    }

    // ---------------------------------------------------------------
    // Listeners: parked menu owns none; open attaches exactly once
    // ---------------------------------------------------------------
    function wheelOwners(scene) {
        return [scene, scene._itemSubView, scene._skillsSubView,
            scene._statusSubView, scene._relicGridSubView];
    }
    function detachListeners(scene) {
        if (typeof document === 'undefined' ||
                !document.removeEventListener) {
            _listenersAttached = false;
            return;
        }
        var owners = wheelOwners(scene);
        for (var i = 0; i < owners.length; i++) {
            if (owners[i] && owners[i]._onWheel) {
                document.removeEventListener('wheel',
                    owners[i]._onWheel);
            }
        }
        _listenersAttached = false;
    }
    function attachListeners(scene) {
        if (_listenersAttached) return;
        if (typeof document === 'undefined' ||
                !document.addEventListener) return;
        var owners = wheelOwners(scene);
        for (var i = 0; i < owners.length; i++) {
            if (owners[i] && owners[i]._onWheel) {
                document.addEventListener('wheel',
                    owners[i]._onWheel, { passive: true });
            }
        }
        _listenersAttached = true;
    }

    // ---------------------------------------------------------------
    // Park / reset: stock-open state without reconstruction
    // ---------------------------------------------------------------
    function hideTooltip(spr) {
        if (spr && spr.hide) spr.hide();
        else if (spr) spr.visible = false;
    }
    function closeSubViewsParked(scene) {
        var pixie = scene._pixieSubMenu;
        if (pixie) {
            pixie._visible = false;
            pixie._closing = false;
            pixie.hoverTarget = null;
            pixie.pressTarget = null;
            pixie._placement = null;
            if (pixie._placementSprite) {
                pixie._placementSprite.visible = false;
            }
            if (pixie._placementGlow) {
                pixie._placementGlow.visible = false;
            }
            if (pixie.pie && pixie.pie.setGlyphGlowActive) {
                pixie.pie.setGlyphGlowActive(false, 0);
            }
            if (pixie._rootLayer) pixie._rootLayer.visible = false;
            hideTooltip(pixie._tooltipSpr);
        }
        var closers = [scene._itemSubView, scene._skillsSubView,
            scene._statusSubView];
        for (var i = 0; i < closers.length; i++) {
            var ctl = closers[i];
            if (!ctl) continue;
            if (ctl.close) ctl.close();
            ctl._visible = false;
            ctl._wheelDeltaAccum = 0;
            if (ctl._dimSprite && ctl._dimSprite.setTarget) {
                ctl._dimSprite.setTarget(0, true);
            }
            hideTooltip(ctl._tooltipSpr);
        }
        var relic = scene._relicGridSubView;
        if (relic) {
            // Terminate chain already restored uncommitted edits
            // when closing live; parked warm close sets committed
            // before close. Never restore here (no edits parked).
            relic._visible = false;
            relic._heldRelic = null;
            relic._sessionSnapshot = null;
            relic._sessionSnapshots = {};
            relic._sessionCommitted = true;
            relic._wheelDeltaAccum = 0;
            if (relic._dragRelicSpr) relic._dragRelicSpr.visible = false;
            if (relic._rootLayer) relic._rootLayer.visible = false;
            hideTooltip(relic._tooltipSpr);
        }
    }
    function resetTransient(scene) {
        closeSubViewsParked(scene);
        if (scene._activeSubPanel) scene._activeSubPanel = null;
        scene._popoutPanel = null;
        var keys = ['status', 'formation', 'grid', 'pixie', 'item',
            'btn_skills', 'btn_config', 'btn_save'];
        if (!scene._popoutProgress) scene._popoutProgress = {};
        if (!scene._popoutOffsetY) scene._popoutOffsetY = {};
        if (!scene._popoutOpacity) scene._popoutOpacity = {};
        if (!scene._popoutHidden) scene._popoutHidden = {};
        for (var i = 0; i < keys.length; i++) {
            scene._popoutProgress[keys[i]] = 0;
            scene._popoutOffsetY[keys[i]] = 0;
            scene._popoutOpacity[keys[i]] = 255;
            scene._popoutHidden[keys[i]] = false;
        }
        scene._popoutDirty = true;
        scene._popoutVersion = (scene._popoutVersion || 0) + 1;
        scene._openProgress = 0;
        scene._returnFrame = 999; // >= RETURN_TOTAL_FRAMES (settled)
        scene._bannerProgress = 0;
        scene._openApplied = false;
        scene._appliedOpenProgress = null;
        scene._hoverKey = '';
        scene._tooltipOpacity = 0;
        scene._tooltipShownKey = null;
        scene._tooltipShownText = null;
        scene._tooltipDwellReset = false;
        hideTooltip(scene._tooltipSpr);
        scene._formationDrag = null;
        scene._formationCarry = null;
        scene._formationPreview = null;
        scene._formationCursor = 0;
        scene._previewGoldHoverIndex = -1;
        scene._previewGoldHoverCellCache = null;
        scene._wheelDeltaAccum = 0;
        scene._prevLeftTabHeld = false;
        scene._prevRightTabHeld = false;
        scene._pendingLeftFromConfig = false;
        scene._lastMouseX = (typeof TouchInput !== 'undefined' &&
            TouchInput) ? TouchInput.x : -1;
        scene._lastMouseY = (typeof TouchInput !== 'undefined' &&
            TouchInput) ? TouchInput.y : -1;
        if (scene._snakeRect) scene._snakeRect.init = false;
        if (scene._contentRoot) scene._contentRoot.visible = true;
        if (scene._snakeSprite) scene._snakeSprite.visible = true;
        if (scene._subPanelBanner) scene._subPanelBanner.visible = false;
        if (scene._removeSubViewGrayFilters) {
            scene._removeSubViewGrayFilters();
        }
        scene._subViewGrayProgress = 0;
        scene._subViewGrayAmount = 0;
        scene._subViewGrayAttached = false;
        scene._subViewGrayAppliedAmount = null;
        if (scene._buttons) {
            for (var b = 0; b < scene._buttons.length; b++) {
                var btn = scene._buttons[b];
                btn._focused = false;
                btn._wiggleFrames = 0;
                btn._consumerPressFrames = 0;
                btn._pressDepthY = 0;
                btn._focusLift = 0;
                btn._hovered = false;
                btn._pressed = false;
                btn._pressFrames = 0;
                btn.visible = true;
            }
        }
        if (scene._leftArrow) scene._leftArrow._vibrateFrames = 0;
        if (scene._rightArrow) scene._rightArrow._vibrateFrames = 0;
        if (scene._pixieBlock) {
            scene._pixieBlock.hovered = false;
            scene._pixieBlock._flowOpacity = 0;
            var flows = scene._pixieBlock.flowSprites || [];
            for (var f = 0; f < flows.length; f++) {
                flows[f].visible = false;
                flows[f].opacity = 0;
            }
        }
        if (scene._coinAnimator && DC.coin.resetAnimator) {
            DC.coin.resetAnimator(scene._coinAnimator);
        }
        // Clear hover tones before parked/open refresh redraws:
        // a tint-canvas snapshot taken last session must not
        // survive a bitmap redraw (stock sprites start toneless).
        scene._formationHoverTone = 0;
        scene._formationLabelHover = false;
        var toneTargets = [scene._statusPanel,
            scene._statusContentSpr, scene._statusInfoSpr,
            scene._formationPanel, scene._formationContent,
            scene._gridPanel, scene._gridPreviewSpr,
            scene._pixiePanel, scene._pixieContent,
            scene._itemPanel, scene._itemPreviewSpr,
            scene._leftArrow, scene._rightArrow];
        for (var t = 0; t < toneTargets.length; t++) {
            var target = toneTargets[t];
            if (!target) continue;
            target._lastDoctrineTone = null;
            if (DC.state.setTone) DC.state.setTone(target, 0);
            var parts = target._allParts || target._parts;
            if (parts) {
                for (var p = 0; p < parts.length; p++) {
                    if (DC.state.setTone) {
                        DC.state.setTone(parts[p], 0);
                    }
                }
            }
        }
        if (scene._setItemPreviewCoinTone) {
            scene._itemPreviewCoinTone = null;
            scene._setItemPreviewCoinTone(0, true);
        }
        if (scene._buttons) {
            for (var bb = 0; bb < scene._buttons.length; bb++) {
                scene._buttons[bb]._lastTone = null;
            }
        }
        scene._active = false;
        scene._fadeSign = 0;
        scene._fadeDuration = 0;
        if (scene._fadeSprite) scene._fadeSprite.opacity = 0;
    }
    function snapFormation(scene) {
        var rows = scene._formationRows || [];
        for (var i = 0; i < rows.length; i++) {
            rows[i]._anim = null;
            if (rows[i]._targetX != null) rows[i].x = rows[i]._targetX;
            if (rows[i]._targetY != null) rows[i].y = rows[i]._targetY;
        }
    }
    // Epoch change (new game / load): actor objects are replaced.
    // Force every dynamic signature that could compare equal by
    // value while holding stale object refs to redraw/rebuild.
    function forceInvalidate(scene) {
        scene._statusInfoKey = '';
        scene._statusInfoCache = null;
        scene._gridPreviewDrawn = false;
        scene._itemPreviewDrawn = false;
        scene._bannerDrawnKey = null;
        scene._formationAppliedOrder = null;
        var slots = scene._statusPortraitSlots || [];
        for (var i = 0; i < slots.length; i++) {
            slots[i]._sourceKey = '';
            slots[i]._sourceActorId = null;
        }
        var item = scene._itemSubView;
        if (item) {
            item._entriesFrame = null;
            item._entriesCache = null;
            item._usableMemoItem = null;
            item._descCache = {};
            item._descCacheOrder = [];
        }
        var skills = scene._skillsSubView;
        if (skills) {
            skills._actor = null;
            skills._entries = [];
            skills._descCache = {};
            skills._descCacheOrder = [];
        }
        var relic = scene._relicGridSubView;
        if (relic) {
            relic._groupedCacheList = null;
            relic._groupedCache = null;
            relic._findMapList = null;
            relic._findMap = null;
            relic._metricsKey = '';
            relic._fixedCacheSig = '';
            relic._gridTilesSig = '';
            relic._infoPanelSig = '';
            relic._relicsGhostSig = '';
            relic._topBarSig = '';
        }
        _signature = null;
        _warmedSignature = null;
    }
    function parkReset(scene) {
        resetTransient(scene);
        if (scene._applyOpenAnimation) scene._applyOpenAnimation(0);
        if (scene._snakeRect) scene._snakeRect.init = false;
    }
    // Reset to exact stock-open state + dynamic refresh. Runs in
    // acquire (before SceneManager commits to the instance) so a
    // failure can still fall back to stock construction.
    function resetForOpen(scene) {
        resetTransient(scene);
        scene._focusIndex = 0;
        scene._lastFocusBySubPanel = {
            status: 'status', grid: 'grid', pixie: 'pixie',
            item: 'item', skills: 'btn_skills',
            formation: 'formation', config: 'btn_config',
            save: 'btn_save'
        };
        if (scene._selectFormationLeaderTab) {
            scene._selectFormationLeaderTab();
        }
        if (_builtEpoch !== _epoch) {
            forceInvalidate(scene);
            _builtEpoch = _epoch;
        }
        if (scene._refreshAll) scene._refreshAll();
        snapFormation(scene);
        scene._lastGold = (typeof $gameParty !== 'undefined' &&
            $gameParty && $gameParty.gold) ? $gameParty.gold() : 0;
        scene._lastCoinReady = !!(scene._coinBmp &&
            scene._coinBmp.isReady && scene._coinBmp.isReady() &&
            scene._coinBmp.width > 0);
        if (scene._applyOpenAnimation) scene._applyOpenAnimation(0);
        if (scene._snakeRect) scene._snakeRect.init = false;
        _signature = computeSignature();
    }

    // ---------------------------------------------------------------
    // GPU upload + offscreen warm render
    // ---------------------------------------------------------------
    function collectBitmaps(scene) {
        var list = [];
        var stamp = ++_collectStamp;
        function addBmp(bmp) {
            if (bmp && bmp._partyPrewarmStamp !== stamp) {
                bmp._partyPrewarmStamp = stamp;
                list.push(bmp);
            }
        }
        function walk(node, depth) {
            if (!node || depth > 28) return;
            addBmp(node.bitmap);
            addBmp(node._srcBmp);
            addBmp(node._innerBmp);
            addBmp(node._sheet);
            var kids = node.children;
            if (kids) {
                for (var i = 0; i < kids.length; i++) {
                    walk(kids[i], depth + 1);
                }
            }
        }
        walk(scene, 0);
        addBmp(scene._coinBmp);
        addBmp(scene._arrowSheetBmp);
        addBmp(scene._arrowFallbackBmp);
        addBmp(scene._starBgBmp);
        addBmp(scene._formationNumeralsBmp);
        if (scene._statusAssets) {
            for (var k in scene._statusAssets) {
                if (scene._statusAssets.hasOwnProperty(k)) {
                    addBmp(scene._statusAssets[k]);
                }
            }
        }
        if (scene._pixieBlock) addBmp(scene._pixieBlock._miniPieBitmap);
        var item = scene._itemSubView;
        if (item) addBmp(item._coinBmp);
        var skills = scene._skillsSubView;
        if (skills) addBmp(skills._elementFrameBmp);
        var relic = scene._relicGridSubView;
        if (relic) {
            addBmp(relic._frameBmp);
            addBmp(relic._rotateBmp);
            addBmp(relic._rotateFallbackBmp);
            addBmp(relic._invBorderBmp);
        }
        var pixie = scene._pixieSubMenu;
        if (pixie && pixie.visual) {
            addBmp(pixie.visual._socketBitmap);
            addBmp(pixie.visual._gemBitmap);
        }
        for (var path in _loadedSpecs) {
            if (_loadedSpecs.hasOwnProperty(path)) {
                addBmp(_loadedSpecs[path]);
            }
        }
        return list;
    }
    function uploadBitmap(bmp) {
        if (typeof Graphics === 'undefined' || !Graphics._renderer ||
                !Graphics.isWebGL || !Graphics.isWebGL()) return false;
        var renderer = Graphics._renderer;
        if (!renderer.updateTexture || !renderer.gl) return false;
        if (!bmp || !bmp._baseTexture) return false;
        if (bmp.isReady && !bmp.isReady()) return false;
        if (!(bmp.width > 0 && bmp.height > 0)) return false;
        var tex = bmp._baseTexture;
        if (!tex.hasLoaded) return false;
        var glId = renderer.gl.id;
        var needs = !(tex._glTextures && tex._glTextures[glId]) ||
            (tex._dirty && tex._dirty[glId]);
        if (!needs) return false;
        renderer.updateTexture(tex);
        _diag.uploads++;
        return true;
    }
    function queueUploadJobs() {
        if (_uploadDisabled) return;
        pushJob('upload-collect', 'upload-collect', function() {
            var list = _instance ? collectBitmaps(_instance) : [];
            var idx = 0;
            // One cursor job: each scheduler slice uploads a
            // pixel-budgeted batch, then yields to the next idle
            // frame (wait=1). Cursor state survives bitmaps
            // finishing load (width changes) between slices.
            var job = {
                key: 'upload',
                label: 'upload',
                wait: 1,
                fn: function() {
                    var pixels = 0;
                    var startIdx = idx;
                    while (idx < list.length) {
                        var bmp = list[idx];
                        var px = (bmp.width || 0) *
                            (bmp.height || 0);
                        if (idx > startIdx &&
                                pixels + px > 360000) break;
                        uploadBitmap(bmp);
                        pixels += px;
                        idx++;
                        if (idx - startIdx >= 32) break;
                    }
                    return idx >= list.length;
                }
            };
            _queue.unshift(job);
            _queuedKeys[job.key] = true;
            return true;
        });
    }
    function warmRender(scene) {
        if (!CFG.warmRender || _renderDisabled) return;
        if (typeof PIXI === 'undefined' || !PIXI.RenderTexture) return;
        if (typeof Graphics === 'undefined' || !Graphics._renderer) {
            return;
        }
        var w = Graphics.width || 960;
        var h = Graphics.height || 540;
        if (!_renderTexture) {
            _renderTexture = new PIXI.RenderTexture(w, h,
                Graphics._renderer);
        } else if (_renderTexture.width !== w ||
                _renderTexture.height !== h) {
            if (_renderTexture.resize) _renderTexture.resize(w, h, true);
        }
        _renderTexture.render(scene, null, true);
        // Bitmap.snap precedent: render() flips worldTransform.
        if (scene.worldTransform && scene.worldTransform.identity) {
            scene.worldTransform.identity();
        }
        scene.worldAlpha = 1;
        _diag.renders++;
    }

    // ---------------------------------------------------------------
    // Job queue + scheduler (idle Scene_Map slices only)
    // ---------------------------------------------------------------
    function pushJob(key, label, fn, wait) {
        if (key && _queuedKeys[key]) return false;
        if (key) _queuedKeys[key] = true;
        _queue.push({ key: key, label: label || key, fn: fn,
            wait: wait || 0 });
        return true;
    }
    function dropJobsByPrefix(prefix) {
        var kept = [];
        for (var i = 0; i < _queue.length; i++) {
            var job = _queue[i];
            if (job.key && job.key.indexOf(prefix) === 0) {
                delete _queuedKeys[job.key];
            } else {
                kept.push(job);
            }
        }
        _queue = kept;
    }
    function clearQueue() {
        _queue = [];
        _queuedKeys = {};
    }
    function discardInstance(reason) {
        if (_instance) {
            try { detachListeners(_instance); } catch (e) {}
        }
        _instance = null;
        _candidate = null;
        _building = false;
        _built = false;
        _active = false;
        _pendingOpen = false;
        _pendingBuild = null;
        clearQueue();
        if (reason) _diag.lastError = String(reason);
    }
    function handleJobError(job, err) {
        _failures++;
        _diag.lastError = String(err && err.stack || err);
        var label = job ? job.label : '';
        if (label === 'warm-render' || label === 'upload' ||
                label === 'upload-collect') {
            // Render/upload warm is best-effort; persistence and
            // parked refresh remain valid without it. Disable
            // only the failing half for the session so rewarms
            // do not repeat the error.
            if (label === 'warm-render') _renderDisabled = true;
            else _uploadDisabled = true;
            dropJobsByPrefix('warm-');
            dropJobsByPrefix('upload');
            return;
        }
        discardInstance(_diag.lastError);
        _cooldownUntilFrame = _mapFrames + 900;
        if (_failures >= 3) _disabledSession = true;
    }
    function runJobs(budgetMs, sync) {
        var start = nowMs();
        var ran = 0;
        while (_queue.length) {
            // Shift before running: jobs may unshift follow-up
            // steps (build steps, upload cursor) at the head.
            var job = _queue.shift();
            if (job.key) delete _queuedKeys[job.key];
            var t0 = nowMs();
            var done;
            try {
                done = job.fn();
            } catch (err) {
                handleJobError(job, err);
                if (!_instance && !_building) break;
                continue;
            }
            var dt = nowMs() - t0;
            _diag.jobsRun++;
            _diag.lastSliceMs = dt;
            if (dt > _diag.maxSliceMs) {
                _diag.maxSliceMs = dt;
                _diag.maxSliceLabel = job.label;
            }
            ran++;
            if (!done) {
                _queue.unshift(job);
                if (job.key) _queuedKeys[job.key] = true;
                if (!sync) {
                    _nextEligibleFrame = _mapFrames +
                        Math.max(1, job.wait || 4);
                }
                break;
            }
            if (!sync && nowMs() - start >= budgetMs) break;
            if (sync && _built && job.key === 'refresh') break;
        }
        if (ran) _diag.slices++;
        var total = nowMs() - start;
        if (!sync && total > CFG.budgetMs * 2.5) {
            // One coarse slice (controller construction) overran:
            // spread following slices over extra idle frames.
            var cool = Math.min(12,
                Math.ceil(total / CFG.budgetMs));
            if (_mapFrames + cool > _nextEligibleFrame) {
                _nextEligibleFrame = _mapFrames + cool;
            }
        }
        return ran;
    }
    function idleGate(mapScene, mapUpdateMs) {
        if (!CFG.enabled || _disabledSession) return false;
        if (_active || _pendingOpen) return false;
        if (SceneManager._scene !== mapScene) return false;
        if (!SceneManager.isCurrentSceneStarted ||
                !SceneManager.isCurrentSceneStarted()) return false;
        if (SceneManager.isSceneChanging &&
                SceneManager.isSceneChanging()) return false;
        if (SceneManager._nextScene) return false;
        if (mapScene.menuCalling) return false;
        if (mapScene.isBusy && mapScene.isBusy()) return false;
        if (mapScene._encounterEffectDuration > 0) return false;
        if (typeof Graphics !== 'undefined' && Graphics._skipCount > 0) {
            return false;
        }
        if (mapUpdateMs > 9) return false;
        if (typeof $gameMessage !== 'undefined' && $gameMessage &&
                $gameMessage.isBusy && $gameMessage.isBusy()) {
            return false;
        }
        if (typeof $gameMap !== 'undefined' && $gameMap &&
                $gameMap.isEventRunning &&
                $gameMap.isEventRunning()) return false;
        if (typeof $gamePlayer !== 'undefined' && $gamePlayer &&
                $gamePlayer.isTransferring &&
                $gamePlayer.isTransferring()) return false;
        if (typeof $gameParty !== 'undefined' && $gameParty &&
                $gameParty.inBattle && $gameParty.inBattle()) {
            return false;
        }
        return true;
    }
    function hookContextRestored() {
        if (_contextHooked) return;
        if (typeof Graphics === 'undefined' || !Graphics._renderer ||
                !Graphics._renderer.view ||
                !Graphics._renderer.view.addEventListener) return;
        _contextHooked = true;
        Graphics._renderer.view.addEventListener(
            'webglcontextrestored', function() {
                // GL textures are invalid; re-upload parked tree
                // on idle map frames. Tree/state remain valid.
                _warmedSignature = null;
                if (_built && !_active) queueRewarm('context');
            });
    }
    function schedulerTick(mapScene, mapUpdateMs) {
        _mapFrames++;
        hookContextRestored();
        if (!idleGate(mapScene, mapUpdateMs)) return;
        if (_mapFrames < _nextEligibleFrame) return;
        if (_mapFrames < _cooldownUntilFrame) return;
        // Resolution change: parked tree geometry/dim/filter
        // areas were built for old dims. Discard + rebuild.
        if (_built && !_active && typeof Graphics !== 'undefined' &&
                Graphics.width && Graphics.height &&
                (Graphics.width !== _dimsW ||
                 Graphics.height !== _dimsH)) {
            discardInstance('resolution-change');
        }
        if (!_queue.length) {
            if (!_instance && !_building) {
                if (_assetBlockedEpoch === _epoch) return;
                if (_mapFrames - _mapStartFrame < CFG.startDelay) {
                    return;
                }
                if (!partyMembers().length) return;
                queueBuild();
            } else if (_built && !_active) {
                if (_mapFrames - _lastPollFrame < CFG.pollFrames) {
                    return;
                }
                _lastPollFrame = _mapFrames;
                var sig = computeSignature();
                if (sig !== _warmedSignature) {
                    queueRewarm('signature');
                } else {
                    return;
                }
            } else {
                return;
            }
        }
        runJobs(CFG.budgetMs, false);
    }

    // ---------------------------------------------------------------
    // Build + warm job sequences
    // ---------------------------------------------------------------
    function queueRefreshJob() {
        pushJob('refresh', 'refresh', function() {
            var scene = _instance;
            if (!scene) return true;
            resetTransient(scene);
            scene._focusIndex = 0;
            if (scene._selectFormationLeaderTab) {
                scene._selectFormationLeaderTab();
            }
            if (_builtEpoch !== _epoch) {
                forceInvalidate(scene);
                _builtEpoch = _epoch;
            }
            if (scene._refreshAll) scene._refreshAll();
            snapFormation(scene);
            if (scene._applyOpenAnimation) {
                scene._applyOpenAnimation(1);
            }
            if (scene._updateSnakeCursor) {
                scene._updateSnakeCursor();
            }
            _signature = computeSignature();
            return true;
        });
    }
    function queueWarmJobs() {
        // Snake contour extraction per focus target (DoctrineCore
        // cache) is first-hover cost; extract parked, one slice
        // per target, then restore status focus.
        for (var ci = 0; ci < 11; ci++) {
            (function(index) {
                pushJob('warm-contour-' + index, 'warm-contour',
                    function() {
                        var scene = _instance;
                        if (!scene) return true;
                        scene._focusIndex = index;
                        if (scene._snakeRect) {
                            scene._snakeRect.init = false;
                        }
                        if (scene._applyOpenAnimation) {
                            scene._applyOpenAnimation(1);
                        }
                        if (scene._updateSnakeCursor) {
                            scene._updateSnakeCursor();
                        }
                        return true;
                    });
            })(ci);
        }
        pushJob('warm-contour-reset', 'warm-contour', function() {
            var scene = _instance;
            if (!scene) return true;
            scene._focusIndex = 0;
            if (scene._snakeRect) scene._snakeRect.init = false;
            if (scene._applyOpenAnimation) {
                scene._applyOpenAnimation(1);
            }
            if (scene._updateSnakeCursor) scene._updateSnakeCursor();
            return true;
        });
        queueUploadJobs();
        pushJob('warm-main', 'warm-render', function() {
            if (_instance) warmRender(_instance);
            return true;
        });
        pushJob('warm-gray', 'warm-render', function() {
            var scene = _instance;
            if (!scene) return true;
            // Compile/allocate the subview grayscale filter path
            // exactly as _updateSubViewGrayscale attaches it.
            for (var i = 0; i < scene.children.length; i++) {
                var child = scene.children[i];
                if (!child) continue;
                child._partySubViewGrayFilter =
                    DC.state.setDesaturation(child, 0.5,
                        child._partySubViewGrayFilter);
                if (window.PIXI && PIXI.Rectangle &&
                        !child.filterArea) {
                    child.filterArea = new PIXI.Rectangle(0, 0,
                        Graphics.width, Graphics.height);
                }
            }
            warmRender(scene);
            if (scene._removeSubViewGrayFilters) {
                scene._removeSubViewGrayFilters();
            }
            return true;
        });
        // Skills/relic content is per-actor: warm each battle
        // member tab so tab-switch + subview open is also warm.
        var memberCount = 1;
        if (typeof $gameParty !== 'undefined' && $gameParty &&
                $gameParty.battleMembers) {
            memberCount = Math.max(1, Math.min(3,
                $gameParty.battleMembers().length));
        }
        var views = [
            ['pixie', '_pixieSubMenu', 1],
            ['item', '_itemSubView', 1],
            ['skills', '_skillsSubView', memberCount],
            ['status', '_statusSubView', 1],
            ['relic', '_relicGridSubView', memberCount]
        ];
        for (var v = 0; v < views.length; v++) {
          for (var member = 0; member < views[v][2]; member++) {
            (function(name, field, tabIndex) {
                pushJob('warm-' + name + tabIndex + '-open',
                    'warm-open', function() {
                        if (_instance) {
                            _instance._tabIndex = tabIndex;
                        }
                        var ctl = _instance && _instance[field];
                        if (ctl && ctl.open) {
                            ctl.open();
                            if (name === 'relic') {
                                // No edits parked: close must not
                                // restore the session snapshot.
                                ctl._sessionCommitted = true;
                            }
                        }
                        return true;
                    });
                pushJob('warm-' + name + tabIndex + '-render',
                    'warm-render',
                    function() {
                        var ctl = _instance && _instance[field];
                        if (ctl && ctl.isVisible && ctl.isVisible()) {
                            warmRender(_instance);
                        }
                        return true;
                    });
                pushJob('warm-' + name + tabIndex + '-close',
                    'warm-close',
                    function() {
                        var scene = _instance;
                        if (!scene) return true;
                        var ctl = scene[field];
                        if (ctl && name === 'pixie') {
                            closeSubViewsParked(scene);
                        } else if (ctl && ctl.close) {
                            ctl.close();
                        }
                        resetTransient(scene);
                        if (scene._applyOpenAnimation) {
                            scene._applyOpenAnimation(1);
                        }
                        return true;
                    });
            })(views[v][0], views[v][1], member);
          }
        }
        pushJob('warm-final', 'warm-final', function() {
            var scene = _instance;
            if (!scene) return true;
            parkReset(scene);
            scene._tabIndex = 0;
            scene._focusIndex = 0;
            _signature = computeSignature();
            _warmedSignature = _signature;
            _lastPollFrame = _mapFrames;
            return true;
        });
    }
    function queueRewarm(reason) {
        if (!_built || _active || !_instance) return;
        if (_queuedKeys['refresh'] || _queuedKeys['warm-final']) {
            return;
        }
        queueEnsureAssets(assetSpecs(), function() {
            // New portrait/asset missing: keep parked tree; open
            // refresh follows stock load behavior. Do not loop.
            dropJobsByPrefix('warm-');
            dropJobsByPrefix('upload');
            dropJobsByPrefix('refresh');
            _warmedSignature = computeSignature();
        });
        queueRefreshJob();
        queueWarmJobs();
    }
    function queueBuild() {
        if (_instance || _building || _queue.length) return;
        _assetMissing = [];
        queueEnsureAssets(assetSpecs(), function() {
            _assetBlockedEpoch = _epoch;
            clearQueue();
        });
        pushJob('construct', 'construct', function() {
            _building = true;
            _mainDeferred = false;
            _instance = new Scene_PartyMenu();
            _dimsW = (typeof Graphics !== 'undefined' &&
                Graphics.width) || 960;
            _dimsH = (typeof Graphics !== 'undefined' &&
                Graphics.height) || 540;
            _builtEpoch = _epoch;
            // Constructor attached the scene wheel listener;
            // parked menu must not consume map wheel input.
            detachListeners(_instance);
            return true;
        });
        pushJob('create-chain', 'create-chain', function() {
            _pendingBuild = [];
            _instance.create();
            var steps = _pendingBuild;
            _pendingBuild = null;
            // Build steps run next, in stock construction order,
            // ahead of refresh/warm jobs already queued.
            for (var i = steps.length - 1; i >= 0; i--) {
                _queue.unshift(steps[i]);
                if (steps[i].key) _queuedKeys[steps[i].key] = true;
            }
            return true;
        });
        pushJob('mark-built', 'mark-built', function() {
            detachListeners(_instance);
            parkReset(_instance);
            _building = false;
            _built = true;
            return true;
        });
        queueRefreshJob();
        queueWarmJobs();
    }
    // Deferred construction hooks called from Scene_PartyMenu and
    // subview create wrappers. Return true only while prebuilding
    // the persistent instance; stock path otherwise.
    function deferMainCreate(scene) {
        if (!_building || scene !== _instance || _mainDeferred ||
                !_pendingBuild) return false;
        _mainDeferred = true;
        var steps = [
            ['build-base', function() {
                Scene_Base.prototype.create.call(scene);
                scene._clampTabIndex();
            }],
            ['build-background', function() {
                scene._createBackground();
            }],
            ['build-content-root', function() {
                scene._createContentRoot();
            }],
            ['build-main-panels', function() {
                scene._createMainPanels();
            }],
            ['build-tab-arrows', function() {
                scene._createTabArrows();
            }],
            ['build-bottom-buttons', function() {
                scene._createBottomButtons();
            }],
            ['build-coin', function() { scene._loadCoinBitmap(); }],
            ['build-snake', function() {
                scene._createSnakeCursor();
            }],
            ['build-banner', function() {
                scene._createSubPanelBanner();
            }],
            ['build-tooltip', function() { scene._createTooltip(); }]
        ];
        for (var i = 0; i < steps.length; i++) {
            _pendingBuild.push({ key: steps[i][0],
                label: steps[i][0], fn: (function(fn) {
                    return function() { fn(); return true; };
                })(steps[i][1]) });
        }
        return true;
    }
    function defer(scene, key, factory) {
        if (!_building || scene !== _instance || !_pendingBuild) {
            return false;
        }
        _pendingBuild.push({
            key: 'build-' + key,
            label: 'build-' + key,
            fn: function() {
                factory(scene);
                // Controller constructors attach wheel listeners;
                // detach before the slice ends (parked = silent).
                detachListeners(scene);
                return true;
            }
        });
        return true;
    }

    // ---------------------------------------------------------------
    // Open acquisition + lifecycle hooks
    // ---------------------------------------------------------------
    function acquireForOpen() {
        if (!CFG.enabled || _disabledSession || _active) return null;
        if (typeof $gameParty !== 'undefined' && $gameParty &&
                $gameParty.inBattle && $gameParty.inBattle()) {
            return null;
        }
        if (_built && _instance && typeof Graphics !== 'undefined' &&
                Graphics.width && Graphics.height &&
                (Graphics.width !== _dimsW ||
                 Graphics.height !== _dimsH)) {
            discardInstance('resolution-change');
            return null;
        }
        if (_building && _instance) {
            // Open during prebuild: finish build+refresh now.
            // Remaining warm jobs stay queued for idle map time;
            // cost is never worse than stock construction.
            _diag.syncFinishes++;
            _syncFinish = true;
            try {
                runJobs(0, true);
            } finally {
                _syncFinish = false;
            }
            if (!_built || !_instance) return null;
        }
        if (!_built || !_instance) {
            // No persistent instance yet: cancel pending prebuild
            // so it cannot construct a second menu later; the
            // stock instance is adopted on terminate.
            if (_queue.length && !_instance) clearQueue();
            return null;
        }
        // Warm may have been interrupted mid-subview;
        // resetForOpen closes subviews and clears transient state.
        resetForOpen(_instance);
        _active = true;
        _pendingOpen = true;
        _diag.opensReused++;
        return _instance;
    }

    var _origGoto = SceneManager.goto;
    SceneManager.goto = function(sceneClass) {
        if (sceneClass === Scene_PartyMenu) {
            var inst = null;
            try {
                inst = acquireForOpen();
            } catch (err) {
                _diag.lastError = String(err && err.stack || err);
                discardInstance(_diag.lastError);
                inst = null;
            }
            if (inst) {
                this._nextScene = inst;
                if (this._scene) this._scene.stop();
                return;
            }
            _diag.opensStock++;
        } else if (_pendingOpen) {
            // Goto elsewhere before create: menu never opened.
            _pendingOpen = false;
            _active = false;
            if (_instance) parkReset(_instance);
        }
        _origGoto.call(this, sceneClass);
        if (sceneClass === Scene_PartyMenu && this._nextScene &&
                this._nextScene !== _instance) {
            _candidate = this._nextScene;
        } else if (sceneClass !== Scene_PartyMenu) {
            _candidate = null;
        }
    };

    var _origCreate = Scene_PartyMenu.prototype.create;
    Scene_PartyMenu.prototype.create = function() {
        if (this === _instance && _built) {
            // Reuse: tree/subviews already built. Attach wheel
            // listeners only; reset+refresh ran in acquire.
            _pendingOpen = false;
            attachListeners(this);
            return;
        }
        _origCreate.call(this);
        if (!_instance && CFG.enabled && !_disabledSession) {
            // Adopt stock-constructed menu as persistent.
            _instance = this;
            _candidate = null;
            _built = true;
            _building = false;
            _builtEpoch = _epoch;
            _dimsW = (typeof Graphics !== 'undefined' &&
                Graphics.width) || 960;
            _dimsH = (typeof Graphics !== 'undefined' &&
                Graphics.height) || 540;
            _listenersAttached = true;
            _active = true;
            _pendingOpen = false;
        }
    };

    var _origTerminate = Scene_PartyMenu.prototype.terminate;
    Scene_PartyMenu.prototype.terminate = function() {
        var persistent = (this === _instance && _built);
        try {
            _origTerminate.call(this);
        } finally {
            if (persistent) {
                _listenersAttached = false;
                _active = false;
                _pendingOpen = false;
                parkReset(this);
                _signature = computeSignature();
                if (_signature !== _warmedSignature) {
                    queueRewarm('park');
                }
            } else if (this === _candidate) {
                _candidate = null;
            }
        }
    };

    var _origMapUpdate = Scene_Map.prototype.update;
    Scene_Map.prototype.update = function() {
        var t0 = nowMs();
        _origMapUpdate.call(this);
        schedulerTick(this, nowMs() - t0);
    };
    var _origMapStart = Scene_Map.prototype.start;
    Scene_Map.prototype.start = function() {
        _origMapStart.call(this);
        _mapStartFrame = _mapFrames;
        _lastPollFrame = _mapFrames;
    };

    if (typeof DataManager !== 'undefined') {
        var _origCreateGameObjects = DataManager.createGameObjects;
        DataManager.createGameObjects = function() {
            _origCreateGameObjects.call(this);
            _epoch++;
            _signature = null;
            _warmedSignature = null;
            _assetBlockedEpoch = -1;
        };
        var _origExtract = DataManager.extractSaveContents;
        DataManager.extractSaveContents = function(contents) {
            _origExtract.call(this, contents);
            _epoch++;
            _signature = null;
            _warmedSignature = null;
            _assetBlockedEpoch = -1;
            if (_built && !_active) queueRewarm('load');
        };
    }

    window.PartyMenuPrewarm = {
        defer: defer,
        deferMainCreate: deferMainCreate,
        state: function() {
            return {
                phase: phase(),
                enabled: CFG.enabled && !_disabledSession,
                built: _built,
                building: _building,
                active: _active,
                listenersAttached: _listenersAttached,
                queueLength: _queue.length,
                queue: _queue.map(function(j) { return j.label; }),
                epoch: _epoch,
                builtEpoch: _builtEpoch,
                dims: [_dimsW, _dimsH],
                signature: _signature,
                warmedSignature: _warmedSignature,
                assetMissing: _assetMissing.slice(),
                failures: _failures,
                mapFrames: _mapFrames,
                nextEligibleFrame: _nextEligibleFrame,
                cooldownUntilFrame: _cooldownUntilFrame,
                lastPollFrame: _lastPollFrame,
                budgetMs: CFG.budgetMs,
                jobsRun: _diag.jobsRun,
                slices: _diag.slices,
                maxSliceMs: Math.round(_diag.maxSliceMs * 100) / 100,
                maxSliceLabel: _diag.maxSliceLabel,
                uploads: _diag.uploads,
                renders: _diag.renders,
                opensReused: _diag.opensReused,
                opensStock: _diag.opensStock,
                syncFinishes: _diag.syncFinishes,
                lastError: _diag.lastError
            };
        },
        // Manual controls (event script / console). Invalidate
        // forces parked refresh+re-warm on next idle map frames;
        // discard drops the persistent tree entirely.
        invalidate: function() {
            _warmedSignature = null;
            if (_built && !_active) queueRewarm('manual');
        },
        discard: function() {
            if (!_active) discardInstance('manual');
        },
        requestPrewarm: function() {
            _assetBlockedEpoch = -1;
            _cooldownUntilFrame = 0;
            if (!_instance && !_queue.length) queueBuild();
            else if (_built && !_active) queueRewarm('manual');
        }
    };
})();
