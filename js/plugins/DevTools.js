/*:
 * @plugindesc DevTools — F1 development menu, persistent FPS, skip/fast-start tools. DevMode only.
 * @author Calico
 * @version 2.0.1
 *
 * @param DevMode
 * @desc RELEASE GATE. false disables menu, FPS, skip/fast-start behavior, and plugin overrides.
 * @default false
 * @param SkipTitle
 * @desc Initial setting: skip Scene_Title into new game or auto-continue.
 * @default false
 * @param AutoContinue
 * @desc Initial setting: when skipping title, load highest-numbered save.
 * @default false
 * @param InstantFades
 * @desc Initial setting: scene fades complete in 1 frame.
 * @default false
 * @param AutoGameOver
 * @desc Initial setting: skip Game Over wait.
 * @default false
 * @param AutoNewGameAfterGameOver
 * @desc Initial setting: with SkipTitle, Game Over starts a new game.
 * @default false
 *
 * @help
 * F1 opens/closes the development menu when DevMode is explicitly true.
 * FPS is always visible in DevMode, bright green, number only, top-left,
 * refreshed every 250ms. Menu settings and selections persist in
 * localStorage under calico.devtools.v1. Plugin toggles apply on restart;
 * DoctrineCore and DevTools are locked to preserve recovery.
 * Ship with DevMode=false or remove/disable DevTools.
 */

(function() {
    'use strict';

    var STORAGE_KEY = 'calico.devtools.v1';
    var FPS_INTERVAL_MS = 250;

    function parseBool(v, fallback) {
        if (v === undefined || v === null || v === '') return fallback;
        if (typeof v === 'boolean') return v;
        if (typeof v === 'number') return v !== 0;
        var s = String(v).toLowerCase().trim();
        if (s === 'true' || s === '1' || s === 'yes' || s === 'on') return true;
        if (s === 'false' || s === '0' || s === 'no' || s === 'off') return false;
        return fallback;
    }
    function clampInt(v, min, max, fallback) {
        v = Math.floor(Number(v));
        if (!isFinite(v)) v = fallback;
        return Math.max(min, Math.min(max, v));
    }
    function clone(obj) {
        var out = {}, key;
        for (key in obj) {
            if (Object.prototype.hasOwnProperty.call(obj, key)) out[key] = obj[key];
        }
        return out;
    }

    var params = PluginManager.parameters('DevTools') || {};
    if (!Object.keys(params).length) {
        params = PluginManager.parameters('DevFastStart') || {};
    }
    var devModeRegistered = params.DevMode !== undefined &&
        params.DevMode !== null && params.DevMode !== '';
    var devMode = parseBool(params.DevMode, false);
    var initial = {
        skipTitle: parseBool(params.SkipTitle, false),
        autoContinue: parseBool(params.AutoContinue, false),
        instantFades: parseBool(params.InstantFades, false),
        autoGameOver: parseBool(params.AutoGameOver, false),
        autoNewGame: parseBool(params.AutoNewGameAfterGameOver, false)
    };
    var gateOpen = devModeRegistered ? devMode :
        (initial.skipTitle || initial.autoContinue || initial.instantFades ||
         initial.autoGameOver || initial.autoNewGame);
    if (!gateOpen) return;
    if (!devModeRegistered && window.console && console.warn) {
        console.warn('[DevTools] Legacy registration without DevMode; ' +
            'register DevMode=true for development, false for release.');
    }

    var defaults = {
        skipTitle: initial.skipTitle,
        autoContinue: initial.autoContinue,
        instantFades: initial.instantFades,
        autoGameOver: initial.autoGameOver,
        autoNewGame: initial.autoNewGame,
        pauseOnOpen: true,
        category: 'Battle',
        troopId: 1,
        actorId: 1,
        itemKind: 'Items',
        itemId: 1,
        mapId: 1,
        mapX: 0,
        mapY: 0,
        commonEventId: 1,
        switchId: 1,
        variableId: 1,
        variableStep: 1,
        saveSlot: 1,
        particlePreset: '',
        bookmark: null,
        pluginOverrides: {}
    };
    var settings = clone(defaults);
    function loadSettings() {
        try {
            var raw = window.localStorage &&
                window.localStorage.getItem(STORAGE_KEY);
            if (!raw) return;
            var saved = JSON.parse(raw), key;
            if (!saved || typeof saved !== 'object') return;
            for (key in defaults) {
                if (Object.prototype.hasOwnProperty.call(saved, key)) {
                    settings[key] = saved[key];
                }
            }
            if (!settings.pluginOverrides ||
                    typeof settings.pluginOverrides !== 'object') {
                settings.pluginOverrides = {};
            }
        } catch (e) {}
    }
    function saveSettings() {
        try {
            if (window.localStorage) {
                window.localStorage.setItem(STORAGE_KEY,
                    JSON.stringify(settings));
            }
        } catch (e) {}
    }
    loadSettings();

    function scene() { return SceneManager._scene || null; }
    function inBattle() {
        return !!(window.Scene_Battle && scene() instanceof Scene_Battle);
    }
    function inMap() {
        return !!(window.Scene_Map && scene() instanceof Scene_Map);
    }
    function hasGame() {
        return !!($gameParty && $gamePlayer && $gameSystem);
    }
    function validIds(data) {
        var ids = [], i;
        if (!data) return ids;
        for (i = 1; i < data.length; i++) {
            if (data[i]) ids.push(i);
        }
        return ids;
    }
    function cycleId(current, data, delta) {
        var ids = validIds(data), i;
        if (!ids.length) return current;
        i = ids.indexOf(current);
        if (i < 0) i = delta < 0 ? 0 : -1;
        i = (i + delta) % ids.length;
        if (i < 0) i += ids.length;
        return ids[i];
    }
    function dataName(data, id) {
        return data && data[id] && data[id].name ?
            data[id].name : '(none)';
    }
    function onOff(v) { return v ? 'ON' : 'OFF'; }
    function partyMembers() {
        return $gameParty ? $gameParty.members() : [];
    }
    function battleMembers() {
        return $gameParty ? $gameParty.battleMembers() : [];
    }
    function enemies() {
        return $gameTroop ? $gameTroop.members() : [];
    }
    function healBattler(b, hp, mp, tp, revive) {
        if (!b) return;
        if (revive && b.isDead && b.isDead()) b.revive();
        if (hp) b.setHp(b.mhp);
        if (mp && b.setMp) b.setMp(b.mmp);
        if (tp && b.setTp) b.setTp(b.maxTp());
        if (b.refresh) b.refresh();
    }
    function clearStates(b) {
        if (b && b.clearStates) b.clearStates();
        if (b && b.refresh) b.refresh();
    }

    // ---------------------------------------------------------------------
    // Skip / fast-start behavior. Wrappers check persistent settings at
    // runtime, so F1 toggles affect fades/game-over immediately and title
    // behavior on the next boot.
    // ---------------------------------------------------------------------
    var _Scene_Boot_start = Scene_Boot.prototype.start;
    Scene_Boot.prototype.start = function() {
        if (!settings.skipTitle || DataManager.isBattleTest() ||
                DataManager.isEventTest()) {
            if (_Scene_Boot_start) _Scene_Boot_start.call(this);
            return;
        }
        Scene_Base.prototype.start.call(this);
        SoundManager.preloadImportantSounds();
        this.checkPlayerLocation();
        var loaded = false, lastId = 0, i;
        if (settings.autoContinue) {
            // Stock MV per-slot validity is isThisGameFile
            // (the same check loadGame uses).
            for (i = DataManager.maxSavefiles(); i >= 1; i--) {
                if (DataManager.isThisGameFile(i)) { lastId = i; break; }
            }
            if (lastId > 0 && DataManager.loadGame(lastId)) loaded = true;
        }
        if (!loaded) DataManager.setupNewGame();
        SceneManager.goto(Scene_Map);
        this.updateDocumentTitle();
    };

    var _startFadeIn = Scene_Base.prototype.startFadeIn;
    Scene_Base.prototype.startFadeIn = function(duration, white) {
        _startFadeIn.call(this, duration, white);
        if (settings.instantFades) this._fadeDuration = 1;
    };
    var _startFadeOut = Scene_Base.prototype.startFadeOut;
    Scene_Base.prototype.startFadeOut = function(duration, white) {
        _startFadeOut.call(this, duration, white);
        if (settings.instantFades) this._fadeDuration = 1;
    };

    var _gameoverUpdate = Scene_Gameover.prototype.update;
    Scene_Gameover.prototype.update = function() {
        if (settings.autoGameOver && this.isActive() && !this.isBusy()) {
            if (settings.skipTitle && settings.autoNewGame) {
                DataManager.setupNewGame();
                SceneManager.goto(Scene_Map);
            } else if (typeof this.gotoTitle === 'function') {
                this.gotoTitle();
            } else {
                SceneManager.goto(Scene_Title);
            }
            return;
        }
        _gameoverUpdate.call(this);
    };

    // ---------------------------------------------------------------------
    // Menu model. Rows are rebuilt only on open/category/action, never per
    // frame (S24).
    // ---------------------------------------------------------------------
    var CATEGORIES = ['Battle', 'Party', 'Map', 'Switches', 'Variables',
        'Save', 'Plugins', 'Particles', 'Pixie', 'Settings'];
    var menuOpen = false;
    var selectedIndex = 0;
    var currentRows = [];
    var statusText = 'F1 close · Arrows navigate · Left/Right adjust · Enter activate';

    function row(label, value, action, adjust, disabled) {
        return { label: label, value: value || '', action: action || null,
            adjust: adjust || null, disabled: !!disabled };
    }
    function setStatus(text) { statusText = text; }
    function done(text) { setStatus(text); saveSettings(); }

    function battleRows() {
        var rows = [], battle = inBattle(), map = inMap();
        rows.push(row('Troop',
            settings.troopId + ' · ' + dataName($dataTroops, settings.troopId),
            null, function(d) {
                settings.troopId = cycleId(settings.troopId, $dataTroops, d);
                done('Troop ' + settings.troopId);
            }));
        rows.push(row('Start battle', '', function() {
            BattleManager.setup(settings.troopId, true, true);
            BattleManager.setEventCallback(function() {});
            closeMenu();
            SceneManager.push(Scene_Battle);
        }, null, !map || !hasGame()));
        rows.push(row('Win battle', '', function() {
            closeMenu(); scene().endBattle('victory');
        }, null, !battle));
        rows.push(row('Escape battle', '', function() {
            closeMenu(); scene().endBattle('escape');
        }, null, !battle));
        rows.push(row('Lose battle', '', function() {
            closeMenu(); scene().endBattle('defeat');
        }, null, !battle));
        rows.push(row('Kill all enemies', '', function() {
            enemies().forEach(function(e) {
                if (e.isAlive()) e.gainHp(-e.hp);
            });
            done('Enemies killed');
        }, null, !battle));
        rows.push(row('Damage enemies 10% max HP', '', function() {
            enemies().forEach(function(e) {
                if (e.isAlive()) {
                    e.gainHp(-Math.max(1, Math.floor(e.mhp * 0.1)));
                }
            });
            done('Enemies damaged');
        }, null, !battle));
        rows.push(row('Heal enemies full', '', function() {
            enemies().forEach(function(e) { healBattler(e, true, true, false, true); });
            done('Enemies healed');
        }, null, !battle));
        rows.push(row('Clear enemy states', '', function() {
            enemies().forEach(clearStates); done('Enemy states cleared');
        }, null, !battle));
        rows.push(row('Party full HP/MP/TP', '', function() {
            battleMembers().forEach(function(a) {
                healBattler(a, true, true, true, true);
            });
            if ($gameParty) $gameParty._groupTp = 300;
            done('Party restored');
        }, null, !hasGame()));
        rows.push(row('Party charge full', '', function() {
            battleMembers().forEach(function(a) { a._charge = 1; });
            done('Party charge full');
        }, null, !battle));
        rows.push(row('Enemy charge full', '', function() {
            enemies().forEach(function(e) { e._charge = 1; });
            done('Enemy charge full');
        }, null, !battle));
        rows.push(row('Clear party states', '', function() {
            partyMembers().forEach(clearStates); done('Party states cleared');
        }, null, !hasGame()));
        return rows;
    }

    function itemData() {
        if (settings.itemKind === 'Weapons') return $dataWeapons;
        if (settings.itemKind === 'Armors') return $dataArmors;
        return $dataItems;
    }
    function partyRows() {
        var rows = [], kinds = ['Items', 'Weapons', 'Armors'];
        rows.push(row('Heal party HP', '', function() {
            partyMembers().forEach(function(a) { healBattler(a, true, false, false, true); });
            done('Party HP restored');
        }, null, !hasGame()));
        rows.push(row('Restore party MP/TP', '', function() {
            partyMembers().forEach(function(a) { healBattler(a, false, true, true, false); });
            if ($gameParty) $gameParty._groupTp = 300;
            done('Party MP/TP restored');
        }, null, !hasGame()));
        rows.push(row('Revive party', '', function() {
            partyMembers().forEach(function(a) { healBattler(a, true, true, true, true); });
            done('Party revived');
        }, null, !hasGame()));
        rows.push(row('Clear party states', '', function() {
            partyMembers().forEach(clearStates); done('States cleared');
        }, null, !hasGame()));
        rows.push(row('Party level', partyMembers().length ?
            String(partyMembers()[0].level) : '-', null, function(d) {
                partyMembers().forEach(function(a) {
                    a.changeLevel(Math.max(1, a.level + d), false);
                });
                done('Party level adjusted');
            }, !hasGame()));
        rows.push(row('Party EXP +100', '', function() {
            partyMembers().forEach(function(a) { a.gainExp(100); });
            done('EXP granted');
        }, null, !hasGame()));
        rows.push(row('Gold', hasGame() ? String($gameParty.gold()) : '-',
            function() { $gameParty.gainGold(1000); done('Gold +1000'); },
            function(d) {
                $gameParty.gainGold(d * 1000); done('Gold adjusted');
            }, !hasGame()));
        rows.push(row('Item kind', settings.itemKind, null, function(d) {
            var i = kinds.indexOf(settings.itemKind);
            i = (i + d + kinds.length) % kinds.length;
            settings.itemKind = kinds[i];
            settings.itemId = cycleId(0, itemData(), 1);
            done(settings.itemKind);
        }));
        rows.push(row('Item', settings.itemId + ' · ' +
            dataName(itemData(), settings.itemId), null, function(d) {
                settings.itemId = cycleId(settings.itemId, itemData(), d);
                done('Item selected');
            }));
        rows.push(row('Give selected item', 'x1 / x10', function() {
            var item = itemData()[settings.itemId];
            if (item) $gameParty.gainItem(item, 1);
            done('Item granted');
        }, function(d) {
            var item = itemData()[settings.itemId];
            if (item) $gameParty.gainItem(item, d > 0 ? 10 : -1);
            done('Item count adjusted');
        }, !hasGame()));
        rows.push(row('Give all items/weapons/armors', 'x1', function() {
            [$dataItems, $dataWeapons, $dataArmors].forEach(function(data) {
                validIds(data).forEach(function(id) {
                    $gameParty.gainItem(data[id], 1);
                });
            });
            done('All equipment/items granted');
        }, null, !hasGame()));
        rows.push(row('Actor', settings.actorId + ' · ' +
            dataName($dataActors, settings.actorId), null, function(d) {
                settings.actorId = cycleId(settings.actorId, $dataActors, d);
                done('Actor selected');
            }));
        rows.push(row('Add selected actor', '', function() {
            $gameParty.addActor(settings.actorId); done('Actor added');
        }, null, !hasGame()));
        rows.push(row('Remove selected actor', '', function() {
            $gameParty.removeActor(settings.actorId); done('Actor removed');
        }, null, !hasGame()));
        return rows;
    }

    function mapRows() {
        var rows = [], map = inMap();
        rows.push(row('Map', settings.mapId + ' · ' +
            dataName($dataMapInfos, settings.mapId), null, function(d) {
                settings.mapId = cycleId(settings.mapId, $dataMapInfos, d);
                done('Map selected');
            }));
        rows.push(row('Teleport X', String(settings.mapX), null, function(d) {
            settings.mapX = clampInt(settings.mapX + d, 0, 999, 0);
            done('Teleport X ' + settings.mapX);
        }));
        rows.push(row('Teleport Y', String(settings.mapY), null, function(d) {
            settings.mapY = clampInt(settings.mapY + d, 0, 999, 0);
            done('Teleport Y ' + settings.mapY);
        }));
        rows.push(row('Teleport', '', function() {
            closeMenu();
            $gamePlayer.reserveTransfer(settings.mapId, settings.mapX,
                settings.mapY, $gamePlayer.direction(), 0);
        }, null, !map || !hasGame()));
        rows.push(row('Bookmark current position',
            settings.bookmark ? settings.bookmark.mapId + ':' +
                settings.bookmark.x + ',' + settings.bookmark.y : '(none)',
            function() {
                settings.bookmark = { mapId: $gameMap.mapId(),
                    x: $gamePlayer.x, y: $gamePlayer.y };
                done('Position bookmarked');
            }, null, !map || !hasGame()));
        rows.push(row('Return to bookmark', '', function() {
            var b = settings.bookmark;
            closeMenu();
            $gamePlayer.reserveTransfer(b.mapId, b.x, b.y,
                $gamePlayer.direction(), 0);
        }, null, !map || !settings.bookmark));
        rows.push(row('No clip', hasGame() ? onOff($gamePlayer.isThrough()) : '-',
            function() {
                $gamePlayer.setThrough(!$gamePlayer.isThrough());
                done('No clip ' + onOff($gamePlayer.isThrough()));
            }, null, !hasGame()));
        rows.push(row('Move speed', hasGame() ?
            String($gamePlayer.moveSpeed()) : '-', null, function(d) {
                $gamePlayer.setMoveSpeed(clampInt(
                    $gamePlayer.moveSpeed() + d, 1, 6, 4));
                done('Move speed ' + $gamePlayer.moveSpeed());
            }, !hasGame()));
        rows.push(row('Encounters', hasGame() ?
            onOff($gameSystem.isEncounterEnabled()) : '-', function() {
                if ($gameSystem.isEncounterEnabled()) {
                    $gameSystem.disableEncounter();
                } else {
                    $gameSystem.enableEncounter();
                }
                done('Encounters ' + onOff($gameSystem.isEncounterEnabled()));
            }, null, !hasGame()));
        rows.push(row('Common event', settings.commonEventId + ' · ' +
            dataName($dataCommonEvents, settings.commonEventId), null,
            function(d) {
                settings.commonEventId = cycleId(settings.commonEventId,
                    $dataCommonEvents, d);
                done('Common event selected');
            }));
        rows.push(row('Run common event', '', function() {
            closeMenu();
            $gameTemp.reserveCommonEvent(settings.commonEventId);
        }, null, !map || !hasGame()));
        return rows;
    }

    function switchRows() {
        var names = $dataSystem ? $dataSystem.switches : [];
        var max = Math.max(1, names.length - 1);
        return [
            row('Switch', settings.switchId + ' · ' +
                (names[settings.switchId] || '(unnamed)'), null, function(d) {
                    settings.switchId = clampInt(settings.switchId + d, 1, max, 1);
                    done('Switch selected');
                }),
            row('Toggle switch', hasGame() ?
                onOff($gameSwitches.value(settings.switchId)) : '-',
                function() {
                    $gameSwitches.setValue(settings.switchId,
                        !$gameSwitches.value(settings.switchId));
                    done('Switch ' + onOff($gameSwitches.value(settings.switchId)));
                }, null, !hasGame()),
            row('Set switch ON', '', function() {
                $gameSwitches.setValue(settings.switchId, true); done('Switch ON');
            }, null, !hasGame()),
            row('Set switch OFF', '', function() {
                $gameSwitches.setValue(settings.switchId, false); done('Switch OFF');
            }, null, !hasGame())
        ];
    }

    function variableRows() {
        var names = $dataSystem ? $dataSystem.variables : [];
        var max = Math.max(1, names.length - 1);
        var steps = [1, 10, 100, 1000];
        return [
            row('Variable', settings.variableId + ' · ' +
                (names[settings.variableId] || '(unnamed)'), null, function(d) {
                    settings.variableId = clampInt(
                        settings.variableId + d, 1, max, 1);
                    done('Variable selected');
                }),
            row('Step', String(settings.variableStep), null, function(d) {
                var i = steps.indexOf(settings.variableStep);
                i = (i + d + steps.length) % steps.length;
                settings.variableStep = steps[i];
                done('Step ' + settings.variableStep);
            }),
            row('Value', hasGame() ?
                String($gameVariables.value(settings.variableId)) : '-',
                null, function(d) {
                    $gameVariables.setValue(settings.variableId,
                        $gameVariables.value(settings.variableId) +
                        d * settings.variableStep);
                    done('Variable adjusted');
                }, !hasGame()),
            row('Set value 0', '', function() {
                $gameVariables.setValue(settings.variableId, 0);
                done('Variable set to 0');
            }, null, !hasGame())
        ];
    }

    function saveRows() {
        var max = DataManager.maxSavefiles();
        var exists = DataManager.isThisGameFile(settings.saveSlot);
        return [
            row('Save slot', settings.saveSlot + (exists ? ' · exists' : ' · empty'),
                null, function(d) {
                    settings.saveSlot = clampInt(settings.saveSlot + d, 1, max, 1);
                    done('Save slot ' + settings.saveSlot);
                }),
            row('Save game', '', function() {
                if ($gameSystem && $gameSystem.onBeforeSave) {
                    $gameSystem.onBeforeSave();
                }
                done(DataManager.saveGame(settings.saveSlot) ?
                    'Saved slot ' + settings.saveSlot : 'Save failed');
            }, null, !hasGame()),
            row('Load game', '', function() {
                if (DataManager.loadGame(settings.saveSlot)) {
                    closeMenu(); SceneManager.goto(Scene_Map);
                } else {
                    done('Load failed');
                }
            }, null, !exists),
            row('Delete save', '', function() {
                StorageManager.remove(settings.saveSlot);
                done('Save deleted');
            }, null, !exists),
            row('New game', '', function() {
                closeMenu(); DataManager.setupNewGame();
                SceneManager.goto(Scene_Map);
            }),
            row('Title screen', '', function() {
                closeMenu(); SceneManager.goto(Scene_Title);
            }),
            row('Reload game', '', function() { location.reload(); })
        ];
    }

    function pluginRows() {
        var rows = [row('Reset plugin overrides', 'restart applies', function() {
            settings.pluginOverrides = {}; done('Plugin overrides reset');
        })];
        ($plugins || []).forEach(function(plugin) {
            var locked = plugin.name === 'DevTools' ||
                plugin.name === 'DoctrineCore';
            var override = settings.pluginOverrides[plugin.name];
            var enabled = override === undefined ? !!plugin.status : !!override;
            rows.push(row(plugin.name,
                (enabled ? 'ON' : 'OFF') + (locked ? ' · locked' :
                    override === undefined ? '' : ' · restart'),
                function() {
                    settings.pluginOverrides[plugin.name] = !enabled;
                    done(plugin.name + ' ' + onOff(!enabled) +
                        ' on restart');
                }, null, locked));
        });
        rows.push(row('Reload game', 'apply plugin toggles', function() {
            location.reload();
        }));
        return rows;
    }

    function particleList() {
        if (window.ParticlePresets && ParticlePresets.list) {
            return ParticlePresets.list();
        }
        if (window.ParticleCore && ParticleCore.listPresets) {
            return ParticleCore.listPresets();
        }
        return [];
    }
    function particleRows() {
        var list = particleList();
        if (list.length && list.indexOf(settings.particlePreset) < 0) {
            settings.particlePreset = list[0];
        }
        return [
            row('Preset', settings.particlePreset || '(none)', null, function(d) {
                if (!list.length) return;
                var i = list.indexOf(settings.particlePreset);
                i = (i + d + list.length) % list.length;
                settings.particlePreset = list[i];
                done('Preset selected');
            }, !list.length),
            row('Spawn preset', inBattle() ? 'screen center' : 'player',
                function() {
                    var x = Graphics.width / 2, y = Graphics.height / 2;
                    if (inMap() && $gamePlayer) {
                        x = $gamePlayer.screenX();
                        y = $gamePlayer.screenY();
                    }
                    var handle = ParticlePresets.spawn(
                        settings.particlePreset, x, y,
                        { space: inMap() ? 'world' : 'screen' });
                    done(handle ? 'Preset spawned' : 'Preset spawn failed');
                }, null, !list.length || !window.ParticlePresets),
            row('Clear particles', '', function() {
                if (window.ParticleCore &&
                        ParticleCore.clearSceneParticles) {
                    ParticleCore.clearSceneParticles();
                }
                done('Particles cleared');
            }, null, !window.ParticleCore),
            row('Particle quality', 'auto / 0-3', function() {
                if (window.ParticleCore && ParticleCore.setQuality) {
                    ParticleCore.setQuality('auto');
                }
                done('Particle quality auto');
            }, function(d) {
                if (window.ParticleCore && ParticleCore.setQuality) {
                    ParticleCore.setQuality(d > 0 ? 0 : 3);
                }
                done('Particle quality manual');
            }, !window.ParticleCore)
        ];
    }

    function pixieRows() {
        var core = window.PixieCore, map = window.PixieMap;
        var rows = [];
        rows.push(row('Unlocked', core ? onOff(core.isUnlocked()) : '-',
            function() {
                if (core.isUnlocked()) core.lock(); else core.unlock();
                done('Pixie ' + onOff(core.isUnlocked()));
            }, null, !core));
        rows.push(row('Points earned', core ? String(core.pointsEarned()) : '-',
            null, function(d) {
                core.grantPoints(d); done('Pixie points adjusted');
            }, !core));
        rows.push(row('Reset allocation', core ?
            'spent ' + core.pointsSpent() : '-', function() {
                done(core.resetAllocation() ?
                    'Pixie allocation reset' : 'Reset unavailable in battle');
            }, null, !core));
        rows.push(row('Reset battle charge/cooldown', '', function() {
            core.resetBattleState(); done('Pixie battle state reset');
        }, null, !core));
        rows.push(row('Show', '', function() {
            closeMenu(); map.show();
        }, null, !map || !inMap()));
        rows.push(row('Hide', '', function() {
            closeMenu(); map.hide();
        }, null, !map || !inMap()));
        rows.push(row('Loop', '', function() {
            closeMenu(); map.loop();
        }, null, !map || !inMap()));
        rows.push(row('Roam empty tile', '', function() {
            closeMenu(); map.roamNow('empty');
        }, null, !map || !inMap()));
        rows.push(row('Roam event', '', function() {
            closeMenu(); map.roamNow('event');
        }, null, !map || !inMap()));
        return rows;
    }

    function settingRow(label, key, note) {
        return row(label, onOff(settings[key]) + (note ? ' · ' + note : ''),
            function() {
                settings[key] = !settings[key];
                done(label + ' ' + onOff(settings[key]));
            });
    }
    function settingsRows() {
        return [
            settingRow('Skip title', 'skipTitle', 'next boot'),
            settingRow('Auto continue', 'autoContinue', 'next boot'),
            settingRow('Instant fades', 'instantFades'),
            settingRow('Auto game over', 'autoGameOver'),
            settingRow('Auto new game after game over', 'autoNewGame'),
            settingRow('Pause game while menu open', 'pauseOnOpen'),
            row('Reset DevTools settings', '', function() {
                var overrides = settings.pluginOverrides;
                settings = clone(defaults);
                settings.pluginOverrides = overrides;
                done('DevTools settings reset');
            }),
            row('Reload game', '', function() { location.reload(); })
        ];
    }

    function buildRows() {
        switch (settings.category) {
        case 'Party': return partyRows();
        case 'Map': return mapRows();
        case 'Switches': return switchRows();
        case 'Variables': return variableRows();
        case 'Save': return saveRows();
        case 'Plugins': return pluginRows();
        case 'Particles': return particleRows();
        case 'Pixie': return pixieRows();
        case 'Settings': return settingsRows();
        default: settings.category = 'Battle'; return battleRows();
        }
    }

    // ---------------------------------------------------------------------
    // Minimal DOM overlay. DOM avoids per-frame bitmap redraw/texture
    // upload; FPS text changes at most four times per second (S24).
    // ---------------------------------------------------------------------
    var fpsElement = null;
    var overlayElement = null;
    var tabsElement = null;
    var rowsElement = null;
    var statusElement = null;
    var runtimeInstalled = false;
    var fpsFrames = 0;
    var fpsStart = 0;
    var fpsValue = '';

    function el(tag, className, text) {
        var node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    }
    function installStyles() {
        if (document.getElementById('calico-devtools-style')) return;
        var style = el('style');
        style.id = 'calico-devtools-style';
        style.textContent =
            '#calico-devtools-fps{position:fixed;left:6px;top:4px;z-index:99999;' +
            'color:#00ff00;font:700 18px monospace;line-height:1;' +
            'pointer-events:none;text-shadow:1px 1px 0 #262b44}' +
            '#calico-devtools-overlay{position:fixed;inset:0;z-index:99998;' +
            'display:none;background:rgba(38,43,68,.28);' +
            'font:14px monospace;color:#f4f4f4}' +
            '#calico-devtools-panel{position:absolute;left:50%;top:50%;' +
            'width:min(680px,92vw);height:min(560px,90vh);' +
            'transform:translate(-50%,-50%);display:flex;flex-direction:column;' +
            'background:rgba(38,43,68,.96);border:2px solid #41a6f6;' +
            'box-shadow:0 8px 32px rgba(38,43,68,.65)}' +
            '#calico-devtools-title{padding:10px 12px 6px;font-weight:700;' +
            'color:#73eff7;letter-spacing:1px}' +
            '#calico-devtools-tabs{display:flex;flex-wrap:wrap;gap:4px;' +
            'padding:4px 12px 8px;border-bottom:1px solid #566c86}' +
            '.calico-devtools-tab,.calico-devtools-row button{' +
            'font:13px monospace;color:#f4f4f4;background:#333c57;' +
            'border:1px solid #566c86;padding:4px 7px;cursor:pointer}' +
            '.calico-devtools-tab.active{background:#257179;border-color:#73eff7}' +
            '.calico-devtools-tab:hover,.calico-devtools-row button:hover{' +
            'background:#3b5dc9}' +
            '#calico-devtools-rows{flex:1;overflow-y:auto;padding:6px}' +
            '.calico-devtools-row{display:flex;align-items:center;gap:8px;' +
            'min-height:30px;padding:2px 6px;cursor:pointer;' +
            'border:1px solid transparent}' +
            '.calico-devtools-row.selected{background:#29366f;' +
            'border-color:#41a6f6}' +
            '.calico-devtools-row.disabled{opacity:.42;cursor:default}' +
            '.calico-devtools-label{flex:1;white-space:nowrap;overflow:hidden;' +
            'text-overflow:ellipsis}' +
            '.calico-devtools-value{color:#ffcd75;max-width:46%;' +
            'white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
            '#calico-devtools-status{padding:8px 12px;border-top:1px solid #566c86;' +
            'color:#94b0c2;white-space:nowrap;overflow:hidden;' +
            'text-overflow:ellipsis}';
        document.head.appendChild(style);
    }
    function playSe(name) {
        if (window.SoundManager && SoundManager[name]) SoundManager[name]();
    }
    function refreshMenu(keepScroll) {
        if (!overlayElement) return;
        var scroll = keepScroll && rowsElement ? rowsElement.scrollTop : 0;
        currentRows = buildRows();
        if (selectedIndex >= currentRows.length) {
            selectedIndex = Math.max(0, currentRows.length - 1);
        }
        tabsElement.innerHTML = '';
        CATEGORIES.forEach(function(category) {
            var tab = el('button', 'calico-devtools-tab' +
                (category === settings.category ? ' active' : ''), category);
            tab.type = 'button';
            tab.addEventListener('click', function(event) {
                event.stopPropagation();
                settings.category = category;
                selectedIndex = 0;
                saveSettings();
                playSe('playCursor');
                refreshMenu(false);
            });
            tabsElement.appendChild(tab);
        });
        rowsElement.innerHTML = '';
        currentRows.forEach(function(item, index) {
            var line = el('div', 'calico-devtools-row' +
                (index === selectedIndex ? ' selected' : '') +
                (item.disabled ? ' disabled' : ''));
            line.appendChild(el('span', 'calico-devtools-label', item.label));
            if (item.value) {
                line.appendChild(el('span', 'calico-devtools-value', item.value));
            }
            if (item.adjust) {
                [-1, 1].forEach(function(delta) {
                    var button = el('button', '', delta < 0 ? '-' : '+');
                    button.type = 'button';
                    button.disabled = item.disabled;
                    button.addEventListener('click', function(event) {
                        event.stopPropagation();
                        selectedIndex = index;
                        adjustSelected(delta);
                    });
                    line.appendChild(button);
                });
            }
            line.addEventListener('click', function(event) {
                event.stopPropagation();
                selectedIndex = index;
                if (item.action && !item.disabled) activateSelected();
                else refreshMenu(true);
            });
            rowsElement.appendChild(line);
        });
        statusElement.textContent = statusText;
        rowsElement.scrollTop = scroll;
        var selected = rowsElement.children[selectedIndex];
        if (selected && selected.scrollIntoView) {
            selected.scrollIntoView({ block: 'nearest' });
        }
    }
    function openMenu() {
        if (!overlayElement) installRuntime();
        menuOpen = true;
        overlayElement.style.display = 'block';
        statusText = 'F1 close · Arrows navigate · Left/Right adjust · Enter activate';
        refreshMenu(false);
        playSe('playCursor');
    }
    function closeMenu() {
        menuOpen = false;
        if (overlayElement) overlayElement.style.display = 'none';
        saveSettings();
    }
    function toggleMenu() {
        if (menuOpen) { closeMenu(); playSe('playCancel'); }
        else openMenu();
    }
    function activateSelected() {
        var item = currentRows[selectedIndex];
        if (!item || item.disabled || !item.action) {
            playSe('playBuzzer'); return;
        }
        try {
            item.action();
            playSe('playOk');
        } catch (e) {
            setStatus('Error: ' + (e && e.message ? e.message : e));
            playSe('playBuzzer');
            if (window.console && console.error) console.error('[DevTools]', e);
        }
        if (menuOpen) refreshMenu(true);
    }
    function adjustSelected(delta) {
        var item = currentRows[selectedIndex];
        if (!item || item.disabled || !item.adjust) {
            playSe('playBuzzer'); return;
        }
        try {
            item.adjust(delta);
            playSe('playCursor');
        } catch (e) {
            setStatus('Error: ' + (e && e.message ? e.message : e));
            playSe('playBuzzer');
            if (window.console && console.error) console.error('[DevTools]', e);
        }
        if (menuOpen) refreshMenu(true);
    }
    function moveSelection(delta) {
        if (!currentRows.length) return;
        selectedIndex = (selectedIndex + delta + currentRows.length) %
            currentRows.length;
        playSe('playCursor');
        refreshMenu(true);
    }
    function moveCategory(delta) {
        var i = CATEGORIES.indexOf(settings.category);
        i = (i + delta + CATEGORIES.length) % CATEGORIES.length;
        settings.category = CATEGORIES[i];
        selectedIndex = 0;
        saveSettings();
        playSe('playCursor');
        refreshMenu(false);
    }
    function onKeyDown(event) {
        var code = event.keyCode || event.which;
        if (code === 112) {
            event.preventDefault();
            event.stopPropagation();
            if (!event.repeat) toggleMenu();
            return;
        }
        if (!menuOpen) return;
        event.preventDefault();
        event.stopPropagation();
        if (code === 27) { closeMenu(); playSe('playCancel'); }
        else if (code === 38 || code === 87) moveSelection(-1);
        else if (code === 40 || code === 83) moveSelection(1);
        else if (code === 37 || code === 65) adjustSelected(-1);
        else if (code === 39 || code === 68) adjustSelected(1);
        else if (code === 13 || code === 32) {
            if (!event.repeat) activateSelected();
        } else if (code === 9) moveCategory(event.shiftKey ? -1 : 1);
        else if (code === 33) moveSelection(-10);
        else if (code === 34) moveSelection(10);
        else if (code === 36) { selectedIndex = 0; refreshMenu(false); }
        else if (code === 35) {
            selectedIndex = Math.max(0, currentRows.length - 1);
            refreshMenu(true);
        }
    }
    function installDom() {
        installStyles();
        if (!fpsElement) {
            fpsElement = el('div');
            fpsElement.id = 'calico-devtools-fps';
            fpsElement.textContent = '0';
            document.body.appendChild(fpsElement);
        }
        if (!overlayElement) {
            overlayElement = el('div');
            overlayElement.id = 'calico-devtools-overlay';
            var panel = el('div');
            panel.id = 'calico-devtools-panel';
            panel.appendChild(el('div', '', 'DEVTOOLS')).id =
                'calico-devtools-title';
            tabsElement = el('div'); tabsElement.id = 'calico-devtools-tabs';
            rowsElement = el('div'); rowsElement.id = 'calico-devtools-rows';
            statusElement = el('div'); statusElement.id = 'calico-devtools-status';
            panel.appendChild(tabsElement);
            panel.appendChild(rowsElement);
            panel.appendChild(statusElement);
            overlayElement.appendChild(panel);
            overlayElement.addEventListener('mousedown', function(event) {
                event.stopPropagation();
                if (event.target === overlayElement) closeMenu();
            });
            overlayElement.addEventListener('touchstart', function(event) {
                event.stopPropagation();
            }, { passive: true });
            document.body.appendChild(overlayElement);
        }
    }
    function installRuntime() {
        if (runtimeInstalled) { installDom(); return; }
        runtimeInstalled = true;
        installDom();
        window.addEventListener('keydown', onKeyDown, true);

        var _render = Graphics.render;
        Graphics.render = function(stage) {
            _render.call(this, stage);
            var now = window.performance && performance.now ?
                performance.now() : Date.now();
            if (!fpsStart) fpsStart = now;
            fpsFrames++;
            var elapsed = now - fpsStart;
            if (elapsed >= FPS_INTERVAL_MS) {
                var value = String(Math.round(fpsFrames * 1000 / elapsed));
                if (value !== fpsValue && fpsElement) {
                    fpsValue = value;
                    fpsElement.textContent = value;
                }
                fpsFrames = 0;
                fpsStart = now;
            }
        };

        var _updateScene = SceneManager.updateScene;
        SceneManager.updateScene = function() {
            if (menuOpen && settings.pauseOnOpen) return;
            _updateScene.call(this);
        };
    }

    var _bootCreate = Scene_Boot.prototype.create;
    Scene_Boot.prototype.create = function() {
        installRuntime();
        _bootCreate.call(this);
    };

    window.DevTools = {
        isEnabled: function() { return true; },
        isOpen: function() { return menuOpen; },
        open: openMenu,
        close: closeMenu,
        toggle: toggleMenu,
        settings: function() { return clone(settings); },
        fps: function() { return Number(fpsValue) || 0; }
    };
    console.log('[DevTools] F1 menu + FPS enabled (250ms refresh).');
})();
