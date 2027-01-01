/*:
 * @plugindesc v3.0 Floating dialogue with comic bubbles, rich text, registry, persistent backlog/read flags, skip-read, barks, cutscenes, and docked fallback.
 * @author
 *
 * @param Open SE
 * @desc SE filename (audio/se/) played when dialogue appears. Leave empty for none.
 * @default
 *
 * @param Close SE
 * @desc SE filename (audio/se/) played when dialogue disappears. Leave empty for none.
 * @default
 *
 * @param Voice Blip SE
 * @desc Default typewriter voice SE filename (audio/se/). Leave empty for style defaults.
 * @default
 *
 * @param Voice Blip Volume
 * @desc Default voice blip volume, 0-100.
 * @default 32
 *
 * @param Fallback Position
 * @desc Docked fallback position when no visible speaker sprite is available (top or bottom).
 * @type select
 * @option top
 * @option bottom
 * @default bottom
 *
 * @param Text Speed
 * @desc Default typewriter speed multiplier. No in-game settings UI is provided.
 * @default 1
 *
 * @param Auto Delay
 * @desc Default AUTO wait in frames after a page completes.
 * @default 45
 *
 * @param Voice Volume
 * @desc Voice blip volume multiplier, 0-100.
 * @default 100
 *
 * @param Bubble Opacity
 * @desc Dialogue bubble background opacity, 0-255.
 * @default 255
 *
 * @param Dialogue Mode
 * @desc Default presentation mode. Docked forces docked dialogue.
 * @type select
 * @option floating
 * @option docked
 * @default floating
 *
 * @param Reduce Motion
 * @desc Reduce dialogue transition and prompt motion.
 * @type boolean
 * @default false
 *
 * @param Disable Shake Wave
 * @desc Ignore shake and wave rich-text motion.
 * @type boolean
 * @default false
 *
 * @param Strong Outline
 * @desc Use thicker dialogue outlines.
 * @type boolean
 * @default false
 *
 * @param Force Nameplate
 * @desc Accessibility override: always show the known speaker name.
 * @type boolean
 * @default false
 *
 * @param Appear SE
 * @desc Legacy alias for Open SE (fallback when Open SE empty).
 * @default
 *
 * @param Disappear SE
 * @desc Legacy alias for Close SE (fallback when Close SE empty).
 * @default
 *
 * @param Appear SE Volume
 * @desc Legacy alias for Open SE Volume.
 * @default 85
 *
 * @param Disappear SE Volume
 * @desc Legacy alias for Close SE Volume.
 * @default 85
 *
 * @help
 * TopMessageStrip.js (v3.0) — Floating Dialogue
 * ==============================================
 * Intercepts MV Show Text and renders a floating dialogue card anchored to
 * the speaking player, follower, event, actor, or battler sprite. The card
 * is placed once and does not move during that message. Speaker changes
 * travel/morph the existing card to the next speaker.
 *
 * Load order: DoctrineCore first (hard requirement; this plugin throws
 * at load when window.DoctrineCore is absent), below BetterCamera
 * (cutscene focus is requested through
 * CameraControl.focusCharacter/releaseFocus; BetterCamera is the single
 * camera authority and dialogue never writes display position when it
 * is present), above BattleEndScreen (register BattleEndScreen last).
 * Wrapper contract: captured previous methods are called through a
 * typeof guard; Window_NameEdit layout and the Scene_Battle message
 * gate are deliberate replacements, documented at their definitions.
 *
 * State lifecycle: backlog + read flags persist in save data (only
 * those two fields are saved). Cutscene staging/focus, auto mode,
 * next-message context, toast/bark queues and wheel delta are
 * transient: reset on new game and on load, never saved. Speaker
 * registry and settings are configuration and survive both. Backlog
 * opened with no active message closes with cancel/escape/ok/click.
 * Pointer position comes from DoctrineCore.pointer (single document
 * mousemove tracker); only the backlog wheel listener is scene-scoped,
 * installed with the dialogue scene and removed on terminate.
 *
 * No portrait is used. No nameplate is shown by default; specify one with
 * \n<Name>, \Nameplate[on], \Nameplate[Custom Name], a plugin command,
 * or a registered speaker with nameplate enabled. Full instructions are in
 * FloatingDialogue.txt at the project root.
 *
 * Text tags:
 *   \n<Character Name>       Nameplate text.
 *   \Speaker[player]         Player sprite.
 *   \Speaker[follower:1]     First follower sprite.
 *   \Speaker[event:12]       Map event 12 sprite.
 *   \Speaker[actor:1]        Actor 1 map/battle sprite.
 *   \Speaker[ally:1]         First party battler in battle.
 *   \Speaker[enemy:1]        First troop battler in battle.
 *   \Speaker[none]           Docked narration/system card.
 *   \Style[normal]           normal, thought, shout, whisper, narration,
 *                            system, or action.
 *   \Kind[dialogue]          dialogue (blocking) or action (shout/action).
 *   \Mode[floating]          floating or docked.
 *   \Accent[#262b44]         Nameplate/prompt accent color.
 *   \Nameplate[on]           Show known speaker nameplate.
 *   \Nameplate[Custom Name]  Show custom nameplate.
 *   \Nameplate[off]          Hide nameplate.
 *   \MessageId[intro_01]     Stable read-flag ID.
 *   \Speaker[haroldo]        Registered speaker ID.
 *
 * Rich text:
 *   \C[n] \Color[#rrggbb] \I[n] \{ \} \. \| \! \> \< \^
 *   \Speed[2] \Wait[30] \Auto[45] \SE[Cursor2] \Shake[24]
 *   \Wave[60] \Emphasis[60] \Bold \Italic
 *
 * Plugin commands:
 *   FloatingDialogue Speaker player
 *   FloatingDialogue Style thought
 *   FloatingDialogue Kind action
 *   FloatingDialogue Mode docked
 *   FloatingDialogue Nameplate on
 *   FloatingDialogue AutoSkip toggle
 *   FloatingDialogue SkipRead toggle
 *   FloatingDialogue Toast Item obtained
 *   FloatingDialogue Bark player Hello there.
 *   FloatingDialogue Cutscene on player event:12
 *   FloatingDialogue Cutscene off
 *   FloatingDialogue Backlog
 *   FloatingDialogue RegisterSpeaker id speaker=actor:1 voice=Cursor2 pitch=100
 *
 * Assets (optional, procedural fallback included):
 *   img/dialogue/dialogue_frame_normal.png
 *   img/dialogue/dialogue_frame_thought.png
 *   img/dialogue/dialogue_frame_shout.png
 *   img/dialogue/dialogue_frame_whisper.png
 *   img/dialogue/dialogue_frame_narration.png
 *   img/dialogue/dialogue_frame_action.png
 *   img/dialogue/dialogue_icon_prompt.png
 *   img/dialogue/dialogue_icon_auto.png
 *   img/dialogue/dialogue_icon_skip.png
 *   img/dialogue/dialogue_paper.png
 */
(function() {
    'use strict';

    if (typeof window === 'undefined' || !window.DoctrineCore) {
        throw new Error('TopMessageStrip requires DoctrineCore: ' +
            'load DoctrineCore.js before TopMessageStrip.js.');
    }
    var DC = window.DoctrineCore;
    var clamp = DC.motion.clamp;
    var easeOutCubic = DC.motion.easeOutCubic;
    var easeInCubic = DC.motion.easeInCubic;

    var rawParams = PluginManager.parameters('TopMessageStrip');
    var params = (rawParams && Object.keys(rawParams).length > 0)
        ? rawParams
        : PluginManager.parameters('TopStripMessage');

    var OPEN_SE = String(params['Open SE'] || params['Appear SE'] || '');
    var CLOSE_SE = String(params['Close SE'] || params['Disappear SE'] || '');
    var OPEN_SE_VOLUME = Number(params['Open SE Volume'] || params['Appear SE Volume'] || 85);
    var CLOSE_SE_VOLUME = Number(params['Close SE Volume'] || params['Disappear SE Volume'] || 85);
    var FALLBACK_POSITION = String(params['Fallback Position'] || params['Strip Position'] || 'bottom').toLowerCase();
    var VOICE_BLIP_SE = String(params['Voice Blip SE'] || '');
    var VOICE_BLIP_VOLUME = Number(params['Voice Blip Volume'] || 32);

    function paramBool(name, fallback) {
        var value = params[name];
        if (value == null || value === '') return !!fallback;
        return String(value).toLowerCase() === 'true' || String(value) === '1';
    }
    function paramNumber(name, fallback) {
        var value = Number(params[name]);
        return isNaN(value) ? fallback : value;
    }
    var DEFAULT_SETTINGS = {
        textSpeed: paramNumber('Text Speed', 1),
        autoDelay: paramNumber('Auto Delay', 45),
        voiceVolume: paramNumber('Voice Volume', 100),
        bubbleOpacity: paramNumber('Bubble Opacity', 255),
        dialogueMode: String(params['Dialogue Mode'] || 'floating').toLowerCase(),
        reduceMotion: paramBool('Reduce Motion', false),
        disableShakeWave: paramBool('Disable Shake Wave', false),
        strongOutline: paramBool('Strong Outline', false),
        forceNameplate: paramBool('Force Nameplate', false)
    };

    var SCREEN_W = Graphics.width || 960;
    var SCREEN_H = Graphics.height || 540;
    var CARD_MIN_W = 240;
    var CARD_MAX_W = 440;
    var CARD_PAD_X = 16;
    var CARD_PAD_Y = 14;
    var NAMEPLATE_H = 24;
    var FONT_SIZE = 18;
    var WHISPER_FONT_SIZE = 16;
    var SHOUT_FONT_SIZE = 20;
    var LINE_HEIGHT = 26;
    var MAX_LINES = 3;
    var OPEN_FRAMES = DC.motion.STANDARD;
    var CLOSE_FRAMES = DC.motion.STANDARD;
    var TRAVEL_FRAMES = DC.motion.STANDARD;
    var OPEN_SCALE_FROM = 0.72;
    var CHAR_DELAY_FRAMES = 2;
    var COMMA_PAUSE_FRAMES = 8;
    var PERIOD_PAUSE_FRAMES = 20;
    var AUTO_WAIT_FRAMES = 45;
    var HIDE_GRACE_FRAMES = DC.motion.FAST;
    var SCREEN_MARGIN = 16;
    var ANCHOR_GAP = 12;
    var INPUT_PANEL_BUTTONS = [
        { label: '-', action: 'down', y: 30 },
        { label: '+', action: 'up', y: 58 },
        { label: 'OK', action: 'ok', y: 30 }
    ];

    var FD = {
        autoSkip: false,
        autoMode: 'off',
        backlog: [],
        readFlags: {},
        settings: {},
        next: {},
        pendingContext: null,
        messageGen: 0,
        toastQueue: [],
        barkQueue: [],
        cutscene: false,
        cutsceneStage: [],
        cutsceneFocus: '',
        wheelDelta: 0,
        warnings: [],
        speakers: {
            haroldo: { speaker: 'actor:1', name: 'Haroldo', style: 'normal', kind: 'dialogue', mode: 'floating', accent: '#262b44', voice: 'Cursor2', pitch: 92, volume: 32 },
            teresa: { speaker: 'actor:2', name: 'Teresa', style: 'normal', kind: 'dialogue', mode: 'floating', accent: '#262b44', voice: 'Cursor2', pitch: 112, volume: 30 },
            max: { speaker: 'actor:3', name: 'Max', style: 'normal', kind: 'dialogue', mode: 'floating', accent: '#262b44', voice: 'Cursor2', pitch: 82, volume: 34 }
        }
    };

    var STYLE_VOICES = {
        normal: { voice: 'Cursor2', pitch: 100, volume: 32 },
        thought: { voice: 'Cursor1', pitch: 86, volume: 22 },
        shout: { voice: 'Cursor2', pitch: 126, volume: 42 },
        whisper: { voice: 'Cursor1', pitch: 72, volume: 16 },
        narration: { voice: '', pitch: 100, volume: 0 },
        action: { voice: 'Decision2', pitch: 92, volume: 38 }
    };

    var TEXT_COLORS = [
        '#262b44', '#2b4fc1', '#bd2f49', '#1c7a3d', '#075ea3', '#61339d',
        '#946106', '#475772', '#718aa0', '#5e81ee', '#eb6981', '#36b763',
        '#2891e5', '#9b69ce', '#e69912', '#2b314b', '#262b44', '#bd2f49',
        '#711929', '#313a54', '#1c7a3d', '#2b4fc1', '#2b4fc1', '#2b4fc1',
        '#1c7a3d', '#bd2f49', '#475772', '#475772', '#2b4fc1', '#bd2f49',
        '#262b44', '#262b44'
    ];

    function normalizeSettings(source) {
        var input = source || {};
        function num(key, fallback, min, max) {
            var value = Number(input[key]);
            return isNaN(value) ? fallback : clamp(value, min, max);
        }
        function bool(key, fallback) {
            return input[key] == null ? !!fallback : !!input[key];
        }
        var mode = String(input.dialogueMode || DEFAULT_SETTINGS.dialogueMode).toLowerCase();
        return {
            textSpeed: num('textSpeed', DEFAULT_SETTINGS.textSpeed, 0.1, 10),
            autoDelay: Math.round(num('autoDelay', DEFAULT_SETTINGS.autoDelay, 0, 3600)),
            voiceVolume: num('voiceVolume', DEFAULT_SETTINGS.voiceVolume, 0, 100),
            bubbleOpacity: Math.round(num('bubbleOpacity', DEFAULT_SETTINGS.bubbleOpacity, 0, 255)),
            dialogueMode: mode === 'docked' ? 'docked' : 'floating',
            reduceMotion: bool('reduceMotion', DEFAULT_SETTINGS.reduceMotion),
            disableShakeWave: bool('disableShakeWave', DEFAULT_SETTINGS.disableShakeWave),
            strongOutline: bool('strongOutline', DEFAULT_SETTINGS.strongOutline),
            forceNameplate: bool('forceNameplate', DEFAULT_SETTINGS.forceNameplate)
        };
    }
    FD.settings = normalizeSettings(DEFAULT_SETTINGS);
    function setting(key) {
        return FD.settings[key];
    }
    function setSettings(values, save) {
        var merged = {};
        Object.keys(FD.settings).forEach(function(key) { merged[key] = FD.settings[key]; });
        Object.keys(values || {}).forEach(function(key) { merged[key] = values[key]; });
        FD.settings = normalizeSettings(merged);
        if (save !== false && window.ConfigManager && ConfigManager.save) {
            ConfigManager.floatingDialogue = JSON.parse(JSON.stringify(FD.settings));
            ConfigManager.save();
        }
        return JSON.parse(JSON.stringify(FD.settings));
    }
    if (window.ConfigManager) {
        ConfigManager.floatingDialogue = JSON.parse(JSON.stringify(FD.settings));
        var _FD_ConfigManager_makeData = ConfigManager.makeData;
        ConfigManager.makeData = function() {
            var config = _FD_ConfigManager_makeData ? _FD_ConfigManager_makeData.call(this) : {};
            config.floatingDialogue = JSON.parse(JSON.stringify(FD.settings));
            return config;
        };
        var _FD_ConfigManager_applyData = ConfigManager.applyData;
        ConfigManager.applyData = function(config) {
            if (_FD_ConfigManager_applyData) _FD_ConfigManager_applyData.call(this, config || {});
            if (config && config.floatingDialogue) {
                FD.settings = normalizeSettings(config.floatingDialogue);
                ConfigManager.floatingDialogue = JSON.parse(JSON.stringify(FD.settings));
            }
        };
    }

    // Pointer tracking is DoctrineCore.pointer's single document
    // mousemove listener. The backlog wheel listener stays named and
    // scene-scoped: installed when a dialogue scene attaches, removed
    // on scene terminate, never left registered across scenes (MAJOR-13).
    var dialogueListenersInstalled = false;
    function onDialogueWheel(event) {
        // Only accumulate while a backlog is actually open, so wheel
        // use in menus cannot scroll a later backlog.
        var scene = window.SceneManager ? SceneManager._scene : null;
        var dialogue = scene ? scene._floatingDialogue : null;
        if (dialogue && dialogue._backlogOpen) {
            FD.wheelDelta += event.deltaY || 0;
        }
    }
    function installDialogueListeners() {
        if (dialogueListenersInstalled) return;
        if (!document || !document.addEventListener) return;
        document.addEventListener('wheel', onDialogueWheel);
        dialogueListenersInstalled = true;
    }
    function removeDialogueListeners() {
        if (!dialogueListenersInstalled) return;
        if (document && document.removeEventListener) {
            document.removeEventListener('wheel', onDialogueWheel);
        }
        dialogueListenersInstalled = false;
        FD.wheelDelta = 0;
    }

    function warnDialogue(message) {
        var text = '[FloatingDialogue] ' + message;
        FD.warnings.push(text);
        if (FD.warnings.length > 80) FD.warnings.shift();
        if (window.console && console.warn) console.warn(text);
        return text;
    }

    function isValidColor(value) {
        var named = ['black', 'white', 'red', 'green', 'blue', 'yellow', 'cyan',
            'magenta', 'gray', 'grey', 'orange', 'purple', 'pink', 'brown'];
        return /^#[0-9a-f]{6}$/i.test(String(value || '')) ||
            named.indexOf(String(value || '').toLowerCase()) >= 0;
    }

    // Doctrine P5/S14 palette: never black; authored named colors
    // map to palette colors. Authored hex passes through (data).
    var NAMED_PALETTE = {
        black: '#262b44', white: '#f4f4f4', red: '#b13e53',
        green: '#38b764', blue: '#3b5dc9', yellow: '#ffcd75',
        cyan: '#73eff7', magenta: '#5d275d', gray: '#566c86',
        grey: '#566c86', orange: '#ef7d57', purple: '#5d275d',
        pink: '#ee7c91', brown: '#ef7d57'
    };
    function normalizeColor(value) {
        var v = String(value || '').toLowerCase();
        if (NAMED_PALETTE[v]) return NAMED_PALETTE[v];
        return (v === '#000' || v === '#000000') ? '#262b44' : value;
    }

    function normalizeSpeakerId(id) {
        return String(id || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
    }

    function registerSpeaker(id, config) {
        var key = normalizeSpeakerId(id);
        if (!key) {
            warnDialogue('Speaker registration ignored: empty speaker ID.');
            return null;
        }
        var source = config || {};
        var entry = {};
        Object.keys(source).forEach(function(name) { entry[name] = source[name]; });
        if (entry.style) entry.style = String(entry.style).toLowerCase();
        if (entry.kind) entry.kind = String(entry.kind).toLowerCase();
        if (entry.mode) entry.mode = String(entry.mode).toLowerCase();
        if (typeof entry.nameplate === 'string') {
            var plate = entry.nameplate.trim().toLowerCase();
            if (['true', 'on', 'yes', 'show'].indexOf(plate) >= 0) entry.nameplate = true;
            else if (['false', 'off', 'no', 'hide', ''].indexOf(plate) >= 0) entry.nameplate = false;
        }
        if (entry.accent && !isValidColor(entry.accent)) {
            warnDialogue('Speaker "' + key + '" has invalid accent "' + entry.accent + '"; #262b44 fallback used.');
            entry.accent = '#262b44';
        }
        if (entry.accent) entry.accent = normalizeColor(entry.accent);
        if (entry.voice && !/^[A-Za-z0-9_ -]+$/.test(String(entry.voice))) {
            warnDialogue('Speaker "' + key + '" has invalid voice SE "' + entry.voice + '"; voice disabled.');
            entry.voice = '';
        }
        FD.speakers[key] = entry;
        return entry;
    }

    // clamp/easeOutCubic/easeInCubic are DoctrineCore.motion aliases
    // (top of file); text width/truncate are DoctrineCore.text.
    // Named dialogue SEs (open/close/voice/\SE) keep this helper:
    // DoctrineCore.audio covers system cursor/ok/cancel/buzzer only.
    function playSe(name, volume, pitch) {
        if (!name) return;
        AudioManager.playSe({
            name: name,
            volume: (typeof volume === 'number' && !isNaN(volume)) ? volume : 85,
            pitch: (typeof pitch === 'number' && !isNaN(pitch)) ? pitch : 100,
            pan: 0
        });
    }

    function hasDialogueLines() {
        // Called every scene update (and from Window_Message):
        // no closure allocation (C1).
        if (!$gameMessage || $gameMessage.scrollMode()) return false;
        var texts = $gameMessage._texts;
        if (!texts) return false;
        for (var i = 0; i < texts.length; i++) {
            if (String(texts[i] || '').length > 0) return true;
        }
        return false;
    }

    function safeAllText() {
        if (!hasDialogueLines()) return '';
        try {
            return String($gameMessage.allText() || '');
        } catch (e) {
            return $gameMessage._texts.join('\n');
        }
    }

    function convertEscapeCodes(text) {
        var s = String(text || '');
        if (s.indexOf('\\') < 0) return s;
        s = s.replace(/\\\\/g, '\uE000');
        s = s.replace(/\\V\[(\d+)\]/gi, function(m, n) {
            return $gameVariables ? String($gameVariables.value(Number(n))) : '0';
        });
        s = s.replace(/\\N\[(\d+)\]/gi, function(m, n) {
            var actor = $gameActors ? $gameActors.actor(Number(n)) : null;
            return actor ? actor.name() : '';
        });
        s = s.replace(/\\P\[(\d+)\]/gi, function(m, n) {
            var member = $gameParty ? $gameParty.members()[Number(n) - 1] : null;
            return member ? member.name() : '';
        });
        s = s.replace(/\\G(?![A-Za-z])/gi, function() {
            return $dataSystem ? String($dataSystem.currencyUnit || '') : '';
        });
        return s;
    }

    function plainTextFromRich(text) {
        var raw = String(text || '');
        if (raw.indexOf('\\') < 0 && raw.indexOf('\uE000') < 0) {
            return raw;
        }
        var s = convertEscapeCodes(text);
        s = s.replace(/\uE000/g, '\\');
        s = s.replace(/\\(?:Speaker|Style|Kind|Mode|Accent|Nameplate|MessageId|Color|Speed|Wait|Auto|SE|Shake|Wave|Emphasis)\[[^\]]*\]/gi, '');
        s = s.replace(/\\[CI]\[\d+\]/gi, '');
        s = s.replace(/\\(?:Bold|Italic)(?![A-Za-z])/gi, '');
        s = s.replace(/\\[{}.|!^><$]/g, '');
        s = s.replace(/\\[A-Za-z]+(?:\[[^\]]*\])?/g, '');
        return s;
    }

    var TAG_REGEXES = {};
    var MALFORMED_TAG_REGEXES = {};
    ['Speaker', 'Style', 'Kind', 'Mode', 'Accent', 'Nameplate',
     'MessageId'].forEach(function(tag) {
        TAG_REGEXES[tag] = new RegExp(
            '\\\\' + tag + '\\[([^\\]]+)\\]', 'i');
        MALFORMED_TAG_REGEXES[tag] = new RegExp(
            '\\\\' + tag + '(?!\\[)', 'i');
    });
    function extractTag(text, tagName) {
        var re = TAG_REGEXES[tagName] ||
            new RegExp('\\\\' + tagName + '\\[([^\\]]+)\\]', 'i');
        var match = String(text || '').match(re);
        return match ? match[1].trim() : '';
    }

    function parseMessage(rawText) {
        var text = String(rawText || '');
        var parsed = {
            name: '',
            speaker: extractTag(text, 'Speaker'),
            style: extractTag(text, 'Style').toLowerCase(),
            kind: extractTag(text, 'Kind').toLowerCase(),
            mode: extractTag(text, 'Mode').toLowerCase(),
            accent: extractTag(text, 'Accent'),
            nameplate: null,
            nameplateText: '',
            messageId: extractTag(text, 'MessageId'),
            warnings: []
        };
        var nameMatch = text.match(/\\n<([^>]+)>/i);
        if (nameMatch) {
            parsed.name = nameMatch[1].trim();
            parsed.nameplate = true;
            parsed.nameplateText = parsed.name;
        }
        var plateValue = extractTag(text, 'Nameplate');
        if (plateValue) {
            var plateKey = plateValue.toLowerCase();
            if (['on', 'true', 'yes', 'show'].indexOf(plateKey) >= 0) {
                parsed.nameplate = true;
            } else if (['off', 'false', 'no', 'hide'].indexOf(plateKey) >= 0) {
                parsed.nameplate = false;
                parsed.nameplateText = '';
            } else {
                parsed.nameplate = true;
                parsed.nameplateText = plateValue;
                if (!parsed.name) parsed.name = plateValue;
            }
        }
        var malformedTags = ['Speaker', 'Style', 'Kind', 'Mode',
            'Accent', 'Nameplate', 'MessageId'];
        for (var mt = 0; mt < malformedTags.length; mt++) {
            var tag = malformedTags[mt];
            if (MALFORMED_TAG_REGEXES[tag].test(text)) {
                parsed.warnings.push('Malformed \\' + tag + ' tag; expected \\' + tag + '[value].');
            }
        }
        text = text.replace(/\\n<[^>]+>/gi, '');
        text = text.replace(/\\(?:Speaker|Style|Kind|Mode|Accent|Nameplate|MessageId)\[[^\]]+\]/gi, '');
        parsed.richText = convertEscapeCodes(text).replace(/^\r?\n/, '');
        parsed.text = plainTextFromRich(parsed.richText);
        return parsed;
    }

    function normalizeStyle(style, kind) {
        var s = String(style || '').toLowerCase();
        if (kind === 'action' && !s) s = 'action';
        if (s === 'system') s = 'narration';
        if (['normal', 'thought', 'shout', 'whisper', 'narration', 'action'].indexOf(s) < 0) {
            s = 'normal';
        }
        return s;
    }

    function fontSizeForStyle(style) {
        if (style === 'whisper') return WHISPER_FONT_SIZE;
        if (style === 'shout' || style === 'action') return SHOUT_FONT_SIZE;
        return FONT_SIZE;
    }

    function wrapLine(line, maxChars) {
        var words = String(line || '').split(' ');
        var out = [];
        var cur = '';
        for (var i = 0; i < words.length; i++) {
            var word = words[i];
            while (word.length > maxChars) {
                if (cur) {
                    out.push(cur);
                    cur = '';
                }
                out.push(word.slice(0, maxChars));
                word = word.slice(maxChars);
            }
            if (!cur) cur = word;
            else if (cur.length + 1 + word.length <= maxChars) cur += ' ' + word;
            else {
                out.push(cur);
                cur = word;
            }
        }
        out.push(cur);
        return out;
    }

    function tokenizeRichText(text, baseFontSize) {
        var units = [];
        var state = {
            color: '#262b44',
            fontSize: baseFontSize,
            speed: 1,
            instant: false,
            bold: false,
            italic: false,
            emphasis: false,
            emphasisChars: 0,
            shake: false,
            wave: false
        };
        var s = String(text || '');
        var i = 0;

        function pushControl(action, value) {
            units.push({ type: 'control', action: action, value: value, width: 0 });
        }
        function pushChar(ch) {
            units.push({
                type: 'char',
                text: ch,
                color: state.color,
                fontSize: state.fontSize,
                speed: state.speed,
                instant: state.instant,
                bold: state.bold || state.emphasis,
                italic: state.italic,
                emphasis: state.emphasis,
                shake: state.shake,
                wave: state.wave,
                width: state.fontSize
            });
            if (state.emphasisChars > 0) {
                state.emphasisChars--;
                if (state.emphasisChars === 0) state.emphasis = false;
            }
        }
        function parseNumber(value, fallback) {
            var n = Number(value);
            return isNaN(n) ? fallback : n;
        }

        while (i < s.length) {
            var ch = s.charAt(i);
            if (ch === '\uE000') {
                pushChar('\\');
                i++;
                continue;
            }
            if (ch === '\f') {
                pushControl('pagebreak', 0);
                i++;
                continue;
            }
            if (ch === '\n' || ch === '\r') {
                if (ch === '\r' && s.charAt(i + 1) === '\n') i++;
                pushControl('newline', 0);
                i++;
                continue;
            }
            if (ch !== '\\') {
                pushChar(ch);
                i++;
                continue;
            }

            // Manual bracket scan: same grammar as
            // /^([A-Za-z]+)\[([^\]]*)\]/ on s.slice(i+1) but
            // without slicing/match allocation per escape (C1).
            var bracket = null;
            var scan = i + 1;
            while (scan < s.length) {
                var sc = s.charCodeAt(scan);
                if ((sc >= 65 && sc <= 90) || (sc >= 97 && sc <= 122)) {
                    scan++;
                } else break;
            }
            if (scan > i + 1 && s.charAt(scan) === '[') {
                var close = s.indexOf(']', scan + 1);
                if (close >= 0) {
                    bracket = [null, s.slice(i + 1, scan),
                        s.slice(scan + 1, close)];
                    bracket[0] = s.slice(i + 1, close + 1);
                }
            }
            if (bracket) {
                var code = bracket[1].toLowerCase();
                var value = bracket[2].trim();
                i += bracket[0].length + 1;
                if (code === 'c') {
                    var colorIndex = clamp(Math.floor(parseNumber(value, 0)), 0, TEXT_COLORS.length - 1);
                    state.color = TEXT_COLORS[colorIndex];
                } else if (code === 'color') {
                    if (isValidColor(value)) state.color = normalizeColor(value);
                    else warnDialogue('Invalid rich-text color "' + value + '"; previous color retained.');
                } else if (code === 'i') {
                    units.push({
                        type: 'icon',
                        iconIndex: Math.max(0, Math.floor(parseNumber(value, 0))),
                        color: state.color,
                        fontSize: state.fontSize,
                        speed: state.speed,
                        instant: state.instant,
                        shake: state.shake,
                        wave: state.wave,
                        width: baseFontSize * 2
                    });
                } else if (code === 'speed') {
                    var speedWords = { slow: 0.5, normal: 1, fast: 2, instant: 99 };
                    state.speed = speedWords[value.toLowerCase()] || clamp(parseNumber(value, 1), 0.1, 99);
                    state.instant = state.speed >= 99;
                } else if (code === 'wait') {
                    pushControl('wait', clamp(Math.floor(parseNumber(value, 30)), 0, 600));
                } else if (code === 'auto') {
                    pushControl('auto', clamp(Math.floor(parseNumber(value, AUTO_WAIT_FRAMES)), 0, 3600));
                } else if (code === 'se') {
                    var seParts = value.split(',');
                    var seName = String(seParts[0] || '').trim();
                    if (/^[A-Za-z0-9_ -]+$/.test(seName)) {
                        pushControl('se', {
                            name: seName,
                            volume: clamp(parseNumber(seParts[1], 85), 0, 100),
                            pitch: clamp(parseNumber(seParts[2], 100), 50, 150)
                        });
                    } else {
                        warnDialogue('Invalid SE cue "' + value + '"; cue ignored.');
                    }
                } else if (code === 'shake') {
                    var shakeFrames = clamp(Math.floor(parseNumber(value, 24)), 0, 600);
                    state.shake = shakeFrames > 0;
                    pushControl('shake', shakeFrames);
                } else if (code === 'wave') {
                    var waveFrames = clamp(Math.floor(parseNumber(value, 60)), 0, 3600);
                    state.wave = waveFrames > 0;
                    pushControl('wave', waveFrames);
                } else if (code === 'emphasis') {
                    var emphasisFrames = clamp(Math.floor(parseNumber(value, 60)), 0, 3600);
                    state.emphasis = emphasisFrames > 0;
                    state.emphasisChars = emphasisFrames > 0 ? Math.max(1, Math.ceil(emphasisFrames / 2)) : 0;
                } else if (code === 'speaker' || code === 'style' || code === 'kind' ||
                        code === 'mode' || code === 'accent' || code === 'nameplate' || code === 'messageid') {
                    // Message-level tags are removed before tokenization.
                } else {
                    warnDialogue('Unknown rich-text code \\' + bracket[1] + '[...]; code ignored.');
                }
                continue;
            }

            var word = null;
            var wordText = s.slice(i + 1, i + 7).toLowerCase();
            if (wordText.indexOf('bold') === 0 &&
                    !/[A-Za-z]/.test(s.charAt(i + 5))) {
                word = ['bold', 'bold'];
            } else if (wordText.indexOf('italic') === 0 &&
                    !/[A-Za-z]/.test(s.charAt(i + 7))) {
                word = ['italic', 'italic'];
            }
            if (word) {
                if (word[1] === 'bold') state.bold = !state.bold;
                else state.italic = !state.italic;
                i += word[0].length + 1;
                continue;
            }

            var symbol = s.charAt(i + 1);
            i += 2;
            if (symbol === '{') {
                state.fontSize = clamp(state.fontSize + 2, 12, 24);
            } else if (symbol === '}') {
                state.fontSize = clamp(state.fontSize - 2, 12, 24);
            } else if (symbol === '.') {
                pushControl('wait', 15);
            } else if (symbol === '|') {
                pushControl('wait', 60);
            } else if (symbol === '!') {
                pushControl('pause', 0);
            } else if (symbol === '>') {
                state.instant = true;
            } else if (symbol === '<') {
                state.instant = false;
            } else if (symbol === '^') {
                pushControl('auto', 0);
            } else if (symbol === '$') {
                pushControl('gold', 0);
            } else if (symbol) {
                warnDialogue('Unknown rich-text code \\' + symbol + '; code ignored.');
            }
        }
        return units;
    }

    function richLine(items) {
        var width = 0;
        var plain = '';
        var visible = 0;
        items.forEach(function(item) {
            width += item.width || 0;
            if (item.type === 'char') {
                plain += item.text;
                visible++;
            } else if (item.type === 'icon') {
                visible++;
            }
        });
        return { items: items, width: width, text: plain, visibleCount: visible };
    }

    function layoutPages(text, style) {
        var fontSize = fontSizeForStyle(style);
        var extraPad = (style === 'thought' || style === 'shout') ? 128 : 0;
        var maxTextW = CARD_MAX_W - CARD_PAD_X * 2 - extraPad;
        var units = tokenizeRichText(text, fontSize);
        var lines = [];
        var current = [];
        var currentWidth = 0;
        var pendingControls = [];

        function flushLine() {
            while (current.length > 0 && current[current.length - 1].type === 'char' &&
                    current[current.length - 1].text === ' ') {
                currentWidth -= current[current.length - 1].width;
                current.pop();
            }
            lines.push(richLine(current.concat(pendingControls)));
            current = [];
            currentWidth = 0;
            pendingControls = [];
        }
        function addItem(item) {
            if (item.type === 'control') {
                if (item.action === 'newline') flushLine();
                else if (item.action === 'pagebreak') {
                    flushLine();
                    while (lines.length % MAX_LINES !== 0) lines.push(richLine([]));
                } else pendingControls.push(item);
                return;
            }
            if (item.type === 'char' && item.text === ' ' && current.length === 0) return;
            if (currentWidth + item.width > maxTextW && current.length > 0) {
                flushLine();
                if (item.type === 'char' && item.text === ' ') return;
            }
            current = current.concat(pendingControls);
            pendingControls = [];
            current.push(item);
            currentWidth += item.width;
        }

        // Wrap by words where possible, while retaining control order.
        var word = [];
        var wordWidth = 0;
        function flushWord() {
            if (word.length === 0) return;
            if (wordWidth > maxTextW) {
                word.forEach(addItem);
            } else {
                if (currentWidth > 0 && currentWidth + fontSize + wordWidth > maxTextW) flushLine();
                if (currentWidth > 0) {
                    addItem({
                        type: 'char', text: ' ', color: '#262b44', fontSize: fontSize,
                        speed: 1, instant: false, bold: false, italic: false,
                        emphasis: false, shake: false, wave: false, width: fontSize
                    });
                }
                word.forEach(addItem);
            }
            word = [];
            wordWidth = 0;
        }
        units.forEach(function(unit) {
            if (unit.type === 'char' && unit.text === ' ') {
                flushWord();
            } else if (unit.type === 'control' &&
                    (unit.action === 'newline' || unit.action === 'pagebreak')) {
                flushWord();
                addItem(unit);
            } else {
                word.push(unit);
                wordWidth += unit.width || 0;
            }
        });
        flushWord();
        if (current.length > 0 || pendingControls.length > 0 || lines.length === 0) flushLine();

        var pages = [];
        for (var k = 0; k < lines.length; k += MAX_LINES) {
            var pageLines = lines.slice(k, k + MAX_LINES);
            var visible = 0;
            var plainLines = [];
            pageLines.forEach(function(line) {
                visible += line.visibleCount;
                plainLines.push(line.text);
            });
            var flatItems = [];
            for (var fi = 0; fi < pageLines.length; fi++) {
                var lineItems = pageLines[fi].items;
                for (var fj = 0; fj < lineItems.length; fj++) {
                    flatItems.push(lineItems[fj]);
                }
            }
            pages.push({
                lines: pageLines,
                items: flatItems,
                visibleCount: visible,
                text: plainLines.join('\n')
            });
        }
        var longest = 0;
        lines.forEach(function(line) { longest = Math.max(longest, line.width); });
        var width = clamp(longest + CARD_PAD_X * 2 + extraPad, CARD_MIN_W, CARD_MAX_W);
        return { pages: pages, width: Math.round(width), fontSize: fontSize };
    }

    function loadDialogueBitmap(name) {
        return ImageManager.loadBitmap('img/dialogue/', name, 0, true);
    }

    function bitmapReady(bmp) {
        return !!(bmp && bmp.isReady() && bmp.width > 0 && bmp.height > 0);
    }

    function spriteGlobal(sprite) {
        if (!sprite) return { x: 0, y: 0 };
        if (sprite.worldTransform) {
            return { x: sprite.worldTransform.tx, y: sprite.worldTransform.ty };
        }
        if (sprite.getGlobalPosition) {
            var p = sprite.getGlobalPosition();
            return { x: p.x, y: p.y };
        }
        return { x: sprite.x || 0, y: sprite.y || 0 };
    }

    function spriteFrameSize(sprite) {
        var w = 48;
        var h = 48;
        if (sprite._frame && sprite._frame.width > 0) w = sprite._frame.width;
        else if (sprite.width > 0) w = sprite.width;
        if (sprite._frame && sprite._frame.height > 0) h = sprite._frame.height;
        else if (sprite.height > 0) h = sprite.height;
        return { w: w, h: h };
    }

    function anchorForSprite(sprite) {
        if (!sprite || sprite.visible === false) return null;
        var pos = spriteGlobal(sprite);
        var frame = spriteFrameSize(sprite);
        var scaleX = Math.abs(sprite.scale ? sprite.scale.x : 1) || 1;
        var scaleY = Math.abs(sprite.scale ? sprite.scale.y : 1) || 1;
        var anchorX = sprite.anchor ? sprite.anchor.x : 0.5;
        var anchorY = sprite.anchor ? sprite.anchor.y : 1;
        var w = frame.w * scaleX;
        var h = Math.min(frame.h * scaleY, 96);
        var left = pos.x - w * anchorX;
        var top = pos.y - h * anchorY;
        return {
            x: left + w * 0.5,
            headY: top,
            centerY: top + h * 0.5,
            feetY: top + h,
            left: left,
            right: left + w,
            top: top,
            bottom: top + h,
            width: w,
            height: h
        };
    }

    function characterSprite(scene, character) {
        if (!scene || !character || !scene._spriteset) return null;
        var sprites = scene._spriteset._characterSprites || [];
        for (var i = 0; i < sprites.length; i++) {
            if (sprites[i]._character === character) return sprites[i];
        }
        return null;
    }

    function actorMapCharacter(actor) {
        if (!actor || !$gameParty) return null;
        var members = $gameParty.battleMembers();
        var index = members.indexOf(actor);
        if (index === 0) return $gamePlayer;
        if (index > 0 && $gamePlayer.followers) {
            return $gamePlayer.followers().follower(index - 1);
        }
        return null;
    }

    function faceActorName(faceName, faceIndex) {
        if (!faceName || !$dataActors) return '';
        for (var i = 1; i < $dataActors.length; i++) {
            var actor = $dataActors[i];
            if (actor && actor.faceName === faceName && actor.faceIndex === faceIndex) {
                return actor.name || '';
            }
        }
        return '';
    }

    function resolveSpeaker(scene, parsed, context) {
        var spec = String(parsed.speaker || FD.next.speaker || '').trim().toLowerCase();
        var result = {
            key: spec || 'event',
            name: parsed.name || '',
            character: null,
            battler: null,
            sprite: null,
            anchor: null
        };
        var match;
        if (spec === 'none' || spec === 'narration' || spec === 'system') {
            result.key = 'none';
            return result;
        }
        if (spec === 'player' || spec === 'leader') {
            result.character = $gamePlayer;
            result.key = 'player';
            if (!result.name && $gameParty.leader()) result.name = $gameParty.leader().name();
        } else if ((match = spec.match(/^follower[: ]?(\d+)$/))) {
            var followerIndex = Math.max(0, Number(match[1]) - 1);
            result.character = $gamePlayer.followers().follower(followerIndex);
            result.key = 'follower:' + (followerIndex + 1);
            var followerActor = $gameParty.battleMembers()[followerIndex + 1];
            if (!result.name && followerActor) result.name = followerActor.name();
        } else if ((match = spec.match(/^event[: ]?(\d+)$/))) {
            result.character = $gameMap.event(Number(match[1]));
            result.key = 'event:' + match[1];
            if (!result.name && $dataMap && $dataMap.events[Number(match[1])]) {
                result.name = $dataMap.events[Number(match[1])].name || '';
            }
        } else if ((match = spec.match(/^actor[: ]?(\d+)$/))) {
            var actor = $gameActors.actor(Number(match[1]));
            result.battler = actor;
            result.character = actorMapCharacter(actor);
            result.key = 'actor:' + match[1];
            if (!result.name && actor) result.name = actor.name();
        } else if ((match = spec.match(/^ally[: ]?(\d+)$/))) {
            result.battler = $gameParty.battleMembers()[Number(match[1]) - 1] || null;
            result.character = actorMapCharacter(result.battler);
            result.key = 'ally:' + match[1];
            if (!result.name && result.battler) result.name = result.battler.name();
        } else if ((match = spec.match(/^enemy[: ]?(\d+)$/))) {
            result.battler = $gameTroop.members()[Number(match[1]) - 1] || null;
            result.key = 'enemy:' + match[1];
            if (!result.name && result.battler) result.name = result.battler.name();
        } else if (context && context.eventId > 0 && $gameMap) {
            result.character = $gameMap.event(context.eventId);
            result.key = 'event:' + context.eventId;
            if (!result.name && $dataMap && $dataMap.events[context.eventId]) {
                result.name = $dataMap.events[context.eventId].name || '';
            }
        } else if (scene && scene._battlerSprites && $gameTroop.members().length > 0) {
            result.battler = $gameTroop.members()[0];
            result.key = 'enemy:1';
            if (!result.name) result.name = result.battler.name();
        }
        if (!result.name) {
            result.name = faceActorName($gameMessage.faceName(), $gameMessage.faceIndex());
        }
        if (result.battler && scene && scene._spriteFor) {
            result.sprite = scene._spriteFor(result.battler);
        }
        if (!result.sprite && result.character) {
            result.sprite = characterSprite(scene, result.character);
        }
        result.anchor = anchorForSprite(result.sprite);
        if (result.anchor && (result.anchor.x < -80 || result.anchor.x > SCREEN_W + 80 ||
                result.anchor.centerY < -80 || result.anchor.centerY > SCREEN_H + 80)) {
            result.anchor = null;
        }
        return result;
    }

    function rectOverlapArea(a, b) {
        var x = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
        var y = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
        return x * y;
    }

    function placementObstacles(scene, excludeSprite) {
        var obstacles = [{ x: SCREEN_W - 92, y: 42, w: 86, h: 48 }];
        if (scene && scene._spriteset && scene._spriteset._characterSprites) {
            var sprites = scene._spriteset._characterSprites;
            for (var i = 0; i < sprites.length; i++) {
                if (sprites[i] === excludeSprite) continue;
                var a = anchorForSprite(sprites[i]);
                if (a) obstacles.push({ x: a.left, y: a.top, w: a.width, h: a.height });
            }
        }
        if (scene && scene._battlerSprites) {
            obstacles.push({ x: 0, y: 0, w: SCREEN_W, h: 54 });
            obstacles.push({ x: 0, y: SCREEN_H - 92, w: SCREEN_W, h: 92 });
            for (var j = 0; j < scene._battlerSprites.length; j++) {
                if (scene._battlerSprites[j] === excludeSprite) continue;
                var ba = anchorForSprite(scene._battlerSprites[j]);
                if (ba) obstacles.push({ x: ba.left, y: ba.top, w: ba.width, h: ba.height });
            }
        }
        return obstacles;
    }

    function scorePlacement(rect, obstacles, preference) {
        var score = preference;
        var overflow = 0;
        overflow += Math.max(0, SCREEN_MARGIN - rect.x);
        overflow += Math.max(0, SCREEN_MARGIN - rect.y);
        overflow += Math.max(0, rect.x + rect.w - (SCREEN_W - SCREEN_MARGIN));
        overflow += Math.max(0, rect.y + rect.h - (SCREEN_H - SCREEN_MARGIN));
        score += overflow * 100;
        for (var i = 0; i < obstacles.length; i++) {
            score += rectOverlapArea(rect, obstacles[i]) / 120;
        }
        return score;
    }

    function choosePlacement(scene, width, height, anchor, mode, style, speakerSprite) {
        var candidates = [];
        function add(side, x, y, preference) {
            var rect = {
                side: side,
                x: Math.round(clamp(x, SCREEN_MARGIN, SCREEN_W - SCREEN_MARGIN - width)),
                y: Math.round(clamp(y, SCREEN_MARGIN, SCREEN_H - SCREEN_MARGIN - height)),
                w: width,
                h: height,
                preference: preference
            };
            candidates.push(rect);
        }
        if (anchor && mode !== 'docked' && style !== 'narration') {
            add('above', anchor.x - width / 2, anchor.headY - height - ANCHOR_GAP, 0);
            add('below', anchor.x - width / 2, anchor.feetY + ANCHOR_GAP, 180);
            add('left', anchor.left - width - ANCHOR_GAP, anchor.centerY - height / 2, 260);
            add('right', anchor.right + ANCHOR_GAP, anchor.centerY - height / 2, 260);
        }
        var dockY = FALLBACK_POSITION === 'top' ? 28 : SCREEN_H - height - 28;
        add('docked', (SCREEN_W - width) / 2, dockY, anchor ? 620 : 0);
        add('docked-top', (SCREEN_W - width) / 2, 28, anchor ? 460 : 80);
        add('docked-bottom', (SCREEN_W - width) / 2, SCREEN_H - height - 28, anchor ? 460 : 80);
        var obstacles = placementObstacles(scene, speakerSprite);
        var best = candidates[0];
        var bestScore = Infinity;
        for (var i = 0; i < candidates.length; i++) {
            var score = scorePlacement(candidates[i], obstacles, candidates[i].preference);
            if (score < bestScore) {
                bestScore = score;
                best = candidates[i];
            }
        }
        best.tailX = anchor ? clamp(anchor.x, best.x + 24, best.x + best.w - 24) : best.x + best.w / 2;
        best.tailY = anchor ? clamp(anchor.centerY, best.y + 20, best.y + best.h - 20) : best.y + best.h;
        best.anchorX = anchor ? anchor.x : best.x + best.w / 2;
        best.anchorY = anchor ? anchor.headY : best.y + best.h;
        return best;
    }

    function hasQueuedShowText(interp) {
        if (!interp || !interp._list) return false;
        if (interp._childInterpreter && interp._childInterpreter.isRunning()) {
            if (hasQueuedShowText(interp._childInterpreter)) return true;
        }
        var start = (typeof interp._index === 'number') ? interp._index + 1 : 0;
        for (var i = start; i < interp._list.length && i < start + 24; i++) {
            var cmd = interp._list[i];
            if (!cmd) continue;
            if (cmd.code === 101 || cmd.code === 102 || cmd.code === 103 || cmd.code === 104) return true;
            var code = cmd.code;
            if (code === 115 || code === 117 || code === 201 ||
                    code === 230 || code === 301 || code === 302 ||
                    code === 303 || code === 351 || code === 352 ||
                    code === 353 || code === 354) break;
        }
        return false;
    }

    function anotherMessageComing() {
        // C1: runs per frame while a message is ending; no
        // interpreter array and no $gameMap.events() filters.
        if ($gameMap && $gameMap._interpreter &&
                $gameMap._interpreter.isRunning() &&
                hasQueuedShowText($gameMap._interpreter)) return true;
        if ($gameTroop && $gameTroop._interpreter &&
                $gameTroop._interpreter.isRunning() &&
                hasQueuedShowText($gameTroop._interpreter)) return true;
        if ($gameMap) {
            var events = Array.isArray($gameMap._events) ?
                $gameMap._events :
                ($gameMap.events ? $gameMap.events() : []);
            for (var i = 0; i < events.length; i++) {
                var interp = events[i] && events[i]._interpreter;
                if (interp && interp.isRunning() &&
                        hasQueuedShowText(interp)) return true;
            }
        }
        return false;
    }

    function ensureDialogueSaveData() {
        if (!window.$gameSystem) return null;
        if (!$gameSystem._floatingDialogue) {
            $gameSystem._floatingDialogue = {
                backlog: FD.backlog,
                readFlags: FD.readFlags
            };
        } else {
            if (!Array.isArray($gameSystem._floatingDialogue.backlog)) {
                $gameSystem._floatingDialogue.backlog = [];
            }
            if (!$gameSystem._floatingDialogue.readFlags ||
                    typeof $gameSystem._floatingDialogue.readFlags !== 'object' ||
                    Array.isArray($gameSystem._floatingDialogue.readFlags)) {
                $gameSystem._floatingDialogue.readFlags = {};
            }
            // Save symmetry (MAJOR-24): backlog + read flags are the
            // only persisted dialogue fields. Prune anything else a
            // stale save or another writer left on the saved object
            // so transient state cannot leak into save data.
            for (var key in $gameSystem._floatingDialogue) {
                if (key !== 'backlog' && key !== 'readFlags') {
                    delete $gameSystem._floatingDialogue[key];
                }
            }
            FD.backlog = $gameSystem._floatingDialogue.backlog;
            FD.readFlags = $gameSystem._floatingDialogue.readFlags;
        }
        return $gameSystem._floatingDialogue;
    }

    // Transient dialogue state: reset identically on new game and on
    // load so nothing leaks across either boundary (MAJOR-13/24).
    // Backlog/read flags are handled by the caller (empty on new
    // game, restored from save on load). Speaker registry, settings
    // and warnings are configuration/diagnostics and are preserved.
    function resetDialogueTransientState() {
        FD.cutscene = false;
        FD.cutsceneStage = [];
        FD.cutsceneFocus = '';
        FD.next = {};
        FD.pendingContext = null;
        FD.toastQueue = [];
        FD.barkQueue = [];
        FD.wheelDelta = 0;
        FD.messageGen++;
        setAutoMode('off');
        releaseCutsceneFocus();
    }
    function addBacklog(entry) {
        ensureDialogueSaveData();
        FD.backlog.push(entry);
        while (FD.backlog.length > 200) FD.backlog.shift();
        if (window.LogWindow && LogWindow.addDialogue) {
            LogWindow.addDialogue(entry.eventName || entry.name || '',
                entry.text || '');
        }
    }
    function hashMessageId(text) {
        var hash = 0x811c9dc5;
        var value = String(text || '');
        for (var i = 0; i < value.length; i++) {
            hash ^= value.charCodeAt(i);
            hash = ((hash & 0xffff) * 0x01000193 + ((hash >>> 16) * 0x01000193 & 0xffff) * 65536) >>> 0;
        }
        return 'msg_' + ('00000000' + hash.toString(16)).slice(-8);
    }
    function isMessageRead(id) {
        ensureDialogueSaveData();
        return !!(id && FD.readFlags[id]);
    }
    function markMessageRead(id) {
        if (!id) return;
        ensureDialogueSaveData();
        FD.readFlags[id] = true;
    }
    function setAutoMode(mode) {
        var value = String(mode || 'off').toLowerCase();
        if (['off', 'auto', 'skip-read', 'skipread', 'read'].indexOf(value) < 0) value = 'off';
        if (value === 'skipread' || value === 'read') value = 'skip-read';
        FD.autoMode = value;
        FD.autoSkip = value === 'auto';
        return FD.autoMode;
    }
    if (window.DataManager) {
        var _FD_DataManager_createGameObjects = DataManager.createGameObjects;
        DataManager.createGameObjects = function() {
            if (_FD_DataManager_createGameObjects) {
                _FD_DataManager_createGameObjects.call(this);
            }
            FD.backlog = [];
            FD.readFlags = {};
            resetDialogueTransientState();
            ensureDialogueSaveData();
        };
        var _FD_DataManager_makeSaveContents = DataManager.makeSaveContents;
        DataManager.makeSaveContents = function() {
            ensureDialogueSaveData();
            return _FD_DataManager_makeSaveContents
                ? _FD_DataManager_makeSaveContents.call(this) : {};
        };
        var _FD_DataManager_extractSaveContents = DataManager.extractSaveContents;
        DataManager.extractSaveContents = function(contents) {
            if (_FD_DataManager_extractSaveContents) {
                _FD_DataManager_extractSaveContents.call(this, contents);
            }
            if ($gameSystem && $gameSystem._floatingDialogue) {
                FD.backlog = Array.isArray($gameSystem._floatingDialogue.backlog)
                    ? $gameSystem._floatingDialogue.backlog : [];
                FD.readFlags = ($gameSystem._floatingDialogue.readFlags &&
                    typeof $gameSystem._floatingDialogue.readFlags === 'object' &&
                    !Array.isArray($gameSystem._floatingDialogue.readFlags))
                    ? $gameSystem._floatingDialogue.readFlags : {};
            } else {
                FD.backlog = [];
                FD.readFlags = {};
            }
            // Same transient reset as new game: a loaded save never
            // inherits the previous session's cutscene/auto/queues.
            resetDialogueTransientState();
            ensureDialogueSaveData();
        };
    }

    FD.barkSeq = 0;
    function queueBark(text, options) {
        var source = options || {};
        var item = {
            text: plainTextFromRich(String(text || '')).replace(/\s+/g, ' ').trim(),
            speaker: String(source.speaker || 'player'),
            style: normalizeStyle(source.style || 'normal', source.kind || 'dialogue'),
            kind: source.kind || 'dialogue',
            accent: isValidColor(source.accent) ? normalizeColor(source.accent) : '#262b44',
            nameplate: source.nameplate == null ? null : source.nameplate,
            nameplateText: source.nameplateText || '',
            priority: Number(source.priority || 0),
            duration: clamp(Math.round(Number(source.duration || 180)), 30, 3600),
            seq: ++FD.barkSeq
        };
        if (!item.text) return null;
        FD.barkQueue.push(item);
        FD.barkQueue.sort(function(a, b) {
            return b.priority - a.priority || a.seq - b.seq;
        });
        while (FD.barkQueue.length > 20) FD.barkQueue.pop();
        return item;
    }
    // BetterCamera is the single camera authority. Dialogue requests
    // focus/release through its API and never writes display position
    // while that API exists. The display-position path below remains
    // only as a fallback for running without BetterCamera.
    function cameraApi() {
        var api = window.CameraControl;
        return (api && typeof api.focusCharacter === 'function' &&
            typeof api.releaseFocus === 'function') ? api : null;
    }
    function requestCutsceneFocus(character) {
        var api = cameraApi();
        if (!api || !character) return false;
        return !!api.focusCharacter(character,
            setting('reduceMotion') ? 1 : 0.08);
    }
    function releaseCutsceneFocus() {
        var api = cameraApi();
        if (api) api.releaseFocus();
    }

    function applyCutsceneState(value, stage, focus) {
        FD.cutscene = !!value;
        if (Array.isArray(stage)) FD.cutsceneStage = stage.slice();
        if (focus != null) FD.cutsceneFocus = String(focus || '');
        var scene = window.SceneManager ? SceneManager._scene : null;
        var dialogue = scene ? scene._floatingDialogue : null;
        if (dialogue) {
            if (FD.cutscene) dialogue._stageCutscene(null);
            else dialogue._clearCutsceneStaging(true);
        }
        return FD.cutscene;
    }

    function Sprite_FloatingDialogue() {
        this.initialize.apply(this, arguments);
    }
    Sprite_FloatingDialogue.prototype = Object.create(Sprite.prototype);
    Sprite_FloatingDialogue.prototype.constructor = Sprite_FloatingDialogue;

    Sprite_FloatingDialogue.prototype.initialize = function(scene) {
        Sprite.prototype.initialize.call(this);
        this._scene = scene;
        this.visible = true;
        this._state = 'hidden';
        this._signature = '';
        this._hideGraceTimer = 0;
        this._waitFrames = 0;
        this._autoTimer = 0;
        this._inputConsumed = false;
        this._choiceIndex = 0;
        this._choiceRects = [];
        this._choiceHoverIndex = -1;
        this._choicePressedIndex = -1;
        this._pendingChoice = null;
        this._inputRects = [];
        this._inputHoverIndex = -1;
        this._inputPressedIndex = -1;
        this._inputAnimFrame = 0;
        this._effectFrame = 0;
        this._waitTimer = 0;
        this._pauseForInput = false;
        this._autoAdvanceFrames = null;
        this._shakeUntilFrame = 0;
        this._waveUntilFrame = 0;
        this._voiceCounter = 0;
        this._backlogOpen = false;
        this._backlogScroll = 0;
        this._barks = [];
        this._barkSprites = [];
        this._cutsceneCameraTarget = null;
        this._stagedSprites = [];
        this._toastTimer = 0;
        this._letterboxProgress = FD.cutscene ? 1 : 0;

        this._frameBitmaps = {
            normal: loadDialogueBitmap('dialogue_frame_normal'),
            thought: loadDialogueBitmap('dialogue_frame_thought'),
            shout: loadDialogueBitmap('dialogue_frame_shout'),
            whisper: loadDialogueBitmap('dialogue_frame_whisper'),
            narration: loadDialogueBitmap('dialogue_frame_narration'),
            action: loadDialogueBitmap('dialogue_frame_action')
        };
        this._paperBitmap = loadDialogueBitmap('dialogue_paper');
        this._promptBitmap = loadDialogueBitmap('dialogue_icon_prompt');
        this._autoBitmap = loadDialogueBitmap('dialogue_icon_auto');
        this._skipBitmap = loadDialogueBitmap('dialogue_icon_skip');

        this._letterboxTop = new Sprite(new Bitmap(SCREEN_W, 54));
        this._letterboxTop.bitmap.fillRect(0, 0, SCREEN_W, 54, '#262b44');
        this._letterboxBottom = new Sprite(new Bitmap(SCREEN_W, 54));
        this._letterboxBottom.bitmap.fillRect(0, 0, SCREEN_W, 54, '#262b44');
        this.addChild(this._letterboxTop);
        this.addChild(this._letterboxBottom);

        this._toastSprite = new Sprite(new Bitmap(440, 48));
        this._toastSprite.anchor.x = 0.5;
        this._toastSprite.anchor.y = 0;
        this._toastSprite.x = SCREEN_W / 2;
        this._toastSprite.y = 56;
        this._toastSprite.visible = false;
        this.addChild(this._toastSprite);

        this._card = new Sprite();
        this._card.visible = false;
        this.addChild(this._card);
        this._cardBg = new Sprite();
        this._cardBg.anchor.x = 0.5;
        this._cardBg.anchor.y = 0.5;
        this._card.addChild(this._cardBg);
        this._cardOverlay = new Sprite();
        this._cardOverlay.anchor.x = 0.5;
        this._cardOverlay.anchor.y = 0.5;
        this._card.addChild(this._cardOverlay);
        this._promptSprite = new Sprite(this._promptBitmap);
        this._promptSprite.anchor.x = 0.5;
        this._promptSprite.anchor.y = 0.5;
        this._promptSprite.visible = false;
        this._card.addChild(this._promptSprite);

        this._choiceSprite = new Sprite();
        this._choiceSprite.visible = false;
        this.addChild(this._choiceSprite);

        this._inputSprite = new Sprite();
        this._inputSprite.visible = false;
        this.addChild(this._inputSprite);

        this._autoButton = new Sprite(new Bitmap(76, 38));
        this._autoButton.x = SCREEN_W - 88;
        this._autoButton.y = 48;
        this._autoButton.visible = false;
        this.addChild(this._autoButton);

        this._backlogSprite = new Sprite(new Bitmap(760, 440));
        this._backlogSprite.anchor.x = 0.5;
        this._backlogSprite.anchor.y = 0.5;
        this._backlogSprite.x = SCREEN_W / 2;
        this._backlogSprite.y = SCREEN_H / 2;
        this._backlogSprite.visible = false;
        this.addChild(this._backlogSprite);

        // Owned plain sprites: update() skips their recursion.
        var owned = [this._letterboxTop, this._letterboxBottom,
            this._toastSprite, this._card, this._choiceSprite,
            this._inputSprite, this._autoButton, this._backlogSprite];
        for (var oi = 0; oi < owned.length; oi++) {
            owned[oi]._fdOwned = true;
        }

        var self = this;
        var redraw = function() { self._redrawAll(); };
        Object.keys(this._frameBitmaps).forEach(function(key) {
            if (self._frameBitmaps[key].addLoadListener) self._frameBitmaps[key].addLoadListener(redraw);
        });
        if (this._paperBitmap.addLoadListener) this._paperBitmap.addLoadListener(redraw);
        [this._promptBitmap, this._autoBitmap, this._skipBitmap].forEach(function(bitmap) {
            if (bitmap.addLoadListener) bitmap.addLoadListener(function() {
                self._autoButtonCacheKey = null;
                redraw();
            });
        });
        if (this._promptBitmap.addLoadListener) this._promptBitmap.addLoadListener(redraw);
        this._redrawAutoButton(false, false);
    };

    Sprite_FloatingDialogue.prototype.isShowing = function() {
        return this._state !== 'hidden' && this._state !== 'closing';
    };

    Sprite_FloatingDialogue.prototype._cardHeight = function(lineCount, showNameplate) {
        return Math.round(CARD_PAD_Y * 2 + (showNameplate ? NAMEPLATE_H : 0) +
            lineCount * LINE_HEIGHT);
    };

    Sprite_FloatingDialogue.prototype.startMessage = function() {
        var rawText = safeAllText();
        var parsed = parseMessage(rawText);
        parsed.warnings.forEach(function(message) { warnDialogue(message); });
        var requestedSpeaker = String(parsed.speaker || FD.next.speaker || '').trim();
        var registryId = normalizeSpeakerId(requestedSpeaker);
        var registry = FD.speakers[registryId] || null;
        if (registry) {
            parsed.registryId = registryId;
            parsed.speaker = registry.speaker || requestedSpeaker;
            if (!parsed.name && registry.name) parsed.name = registry.name;
            if (!parsed.style && !FD.next.style && registry.style) parsed.style = registry.style;
            if (!parsed.kind && !FD.next.kind && registry.kind) parsed.kind = registry.kind;
            if (!parsed.mode && !FD.next.mode && registry.mode) parsed.mode = registry.mode;
            if (!parsed.accent && !FD.next.accent && registry.accent) parsed.accent = registry.accent;
        } else if (requestedSpeaker &&
                !/^(player|leader|none|narration|system|follower[: ]?\d+|event[: ]?\d+|actor[: ]?\d+|ally[: ]?\d+|enemy[: ]?\d+)$/i.test(requestedSpeaker)) {
            warnDialogue('Unknown speaker "' + requestedSpeaker + '"; event/default speaker fallback used.');
        }
        var kind = parsed.kind || FD.next.kind || 'dialogue';
        if (['dialogue', 'action'].indexOf(kind) < 0) {
            warnDialogue('Unknown dialogue kind "' + kind + '"; dialogue fallback used.');
            kind = 'dialogue';
        }
        var rawStyle = parsed.style || FD.next.style || '';
        var style = normalizeStyle(rawStyle, kind);
        if (rawStyle && ['normal', 'thought', 'shout', 'whisper', 'narration', 'system', 'action'].indexOf(rawStyle) < 0) {
            warnDialogue('Unknown dialogue style "' + rawStyle + '"; normal fallback used.');
        }
        var mode = parsed.mode || FD.next.mode || 'floating';
        if (['floating', 'docked'].indexOf(mode) < 0) {
            warnDialogue('Unknown dialogue mode "' + mode + '"; floating fallback used.');
            mode = 'floating';
        }
        var speaker = resolveSpeaker(this._scene, parsed, FD.pendingContext);
        speaker.registryId = registryId;
        speaker.registry = registry;
        var nameplateSpec = parsed.nameplate != null ? parsed.nameplate : FD.next.nameplate;
        if (nameplateSpec == null && registry && registry.nameplate != null) {
            nameplateSpec = registry.nameplate;
        }
        speaker.showNameplate = !!setting('forceNameplate') || nameplateSpec === true ||
            (typeof nameplateSpec === 'string' && nameplateSpec.trim().length > 0);
        speaker.nameplateText = parsed.nameplateText || FD.next.nameplateText ||
            (typeof nameplateSpec === 'string' ? nameplateSpec : '') || speaker.name || '';
        if (nameplateSpec === false && !setting('forceNameplate')) speaker.showNameplate = false;
        if (style === 'narration' || setting('dialogueMode') === 'docked') mode = 'docked';
        var layout = layoutPages(parsed.richText, style);
        if (layout.pages.length > 6) {
            warnDialogue('Dialogue has ' + layout.pages.length + ' pages; consider splitting the event text.');
        }
        var maxLines = 1;
        for (var i = 0; i < layout.pages.length; i++) {
            maxLines = Math.max(maxLines, layout.pages[i].lines.length);
        }
        var width = layout.width;
        var height = this._cardHeight(maxLines, speaker.showNameplate) + ((style === 'thought' || style === 'shout') ? 24 : 0);
        var placement = choosePlacement(this._scene, width, height, speaker.anchor, mode, style, speaker.sprite);
        var previous = this._placement;
        var sameSpeaker = previous && this._speaker && this._speaker.key === speaker.key;
        var travel = !!(previous && this._card.visible && !sameSpeaker);

        this._parsed = parsed;
        this._kind = kind;
        this._style = style;
        this._mode = mode;
        this._speaker = speaker;
        this._accent = normalizeColor(parsed.accent || FD.next.accent || '#262b44');
        if (!isValidColor(this._accent)) {
            warnDialogue('Invalid dialogue accent "' + this._accent + '"; #262b44 fallback used.');
            this._accent = '#262b44';
        }
        this._pages = layout.pages;
        this._fontSize = layout.fontSize;
        this._pageIndex = 0;
        this._revealedChars = 0;
        this._processedControls = {};
        this._waitTimer = 0;
        this._pauseForInput = false;
        this._autoAdvanceFrames = null;
        this._shakeUntilFrame = 0;
        this._waveUntilFrame = 0;
        this._voiceCounter = 0;
        this._typeTimer = 0;
        this._autoTimer = 0;
        this._choiceIndex = 0;
        this._inputStarted = false;
        this._placement = placement;
        this._cardW = width;
        this._cardH = height;
        this._showNameplate = !!speaker.showNameplate;
        var context = FD.pendingContext || {};
        this._messageId = parsed.messageId || FD.next.messageId || hashMessageId([
            context.mapId || ($gameMap ? $gameMap.mapId() : 0),
            context.eventId || 0,
            speaker.key || '',
            style,
            parsed.text
        ].join('|'));
        this._messageWasRead = isMessageRead(this._messageId);
        this._hideGraceTimer = 0;
        this._waitFrames = 4;

        this._eventName = context.eventId > 0 && $dataMap &&
            $dataMap.events[context.eventId]
            ? ($dataMap.events[context.eventId].name || '') : '';
        addBacklog({
            name: speaker.name || '',
            eventName: this._eventName,
            text: parsed.text.replace(/\s+/g, ' ').trim(),
            style: style,
            speaker: speaker.key || '',
            messageId: this._messageId,
            choice: false
        });
        this._backlogScroll = 0;

        if (FD.cutscene) this._applyCutsceneFacing(speaker);

        if (travel) {
            var dx = placement.x - previous.x;
            var dy = placement.y - previous.y;
            var distance = Math.sqrt(dx * dx + dy * dy);
            this._transition = {
                type: distance > 520 ? 'fade' : 'travel',
                frame: 0,
                frames: setting('reduceMotion') ? 1 : TRAVEL_FRAMES,
                fromX: previous.x + previous.w / 2,
                fromY: previous.y + previous.h / 2,
                fromW: previous.w,
                fromH: previous.h,
                toX: placement.x + placement.w / 2,
                toY: placement.y + placement.h / 2,
                toW: placement.w,
                toH: placement.h
            };
            this._state = 'opening';
        } else if (!this._card.visible || this._state === 'hidden' || this._state === 'closing') {
            this._transition = {
                type: 'open',
                frame: 0,
                frames: setting('reduceMotion') ? 1 : OPEN_FRAMES,
                fromX: placement.x + placement.w / 2,
                fromY: placement.y + placement.h / 2 + 8,
                fromW: placement.w,
                fromH: placement.h,
                toX: placement.x + placement.w / 2,
                toY: placement.y + placement.h / 2,
                toW: placement.w,
                toH: placement.h
            };
            this._state = 'opening';
            playSe(OPEN_SE, OPEN_SE_VOLUME);
        } else {
            this._transition = null;
            this._state = this._typingDone() ? 'waiting' : 'typing';
            this._card.x = placement.x + placement.w / 2;
            this._card.y = placement.y + placement.h / 2;
            this._card.scale.x = 1;
            this._card.scale.y = 1;
            this._card.opacity = 255;
        }
        this._card.visible = true;
        this._autoButton.visible = true;
        this._choiceSprite.visible = false;
        this._inputSprite.visible = false;
        FD.next = {};
        FD.pendingContext = null;
        this._redrawAll();
    };

    Sprite_FloatingDialogue.prototype._clearCutsceneStaging = function(returnCamera) {
        (this._stagedSprites || []).forEach(function(entry) {
            if (entry.sprite) {
                entry.sprite.opacity = entry.opacity;
                if (entry.tint != null) entry.sprite.tint = entry.tint;
            }
        });
        this._stagedSprites = [];
        if (returnCamera) {
            if (cameraApi()) {
                releaseCutsceneFocus();
                this._cutsceneCameraTarget = null;
            } else if ($gamePlayer && $gameMap) {
                this._cutsceneCameraTarget = {
                    x: $gamePlayer.x - SCREEN_W / ($gameMap.tileWidth ? $gameMap.tileWidth() : 48) / 2 + 0.5,
                    y: $gamePlayer.y - SCREEN_H / ($gameMap.tileHeight ? $gameMap.tileHeight() : 48) / 2 + 0.5
                };
            }
        }
    };

    Sprite_FloatingDialogue.prototype._stageCutscene = function(activeSpeaker) {
        this._clearCutsceneStaging(false);
        if (!FD.cutscene) return;
        var specs = FD.cutsceneStage.slice();
        if (activeSpeaker && activeSpeaker.key && specs.indexOf(activeSpeaker.key) < 0) {
            specs.push(activeSpeaker.key);
        }
        var activeKey = activeSpeaker ? activeSpeaker.key : FD.cutsceneFocus;
        var self = this;
        var focused = false;
        specs.forEach(function(spec) {
            var resolved = resolveSpeaker(self._scene, { speaker: spec, name: '' }, null);
            var sprite = resolved.sprite;
            if (!sprite) return;
            var active = !activeKey || spec === activeKey || resolved.key === activeKey;
            self._stagedSprites.push({
                sprite: sprite,
                opacity: sprite.opacity,
                tint: sprite.tint,
                active: active
            });
            sprite.opacity = active ? 255 : 165;
            if (sprite.tint != null) sprite.tint = active ? 0xffffff : 0x999999;
            if (active && resolved.character && resolved.character.x != null) {
                if (requestCutsceneFocus(resolved.character)) {
                    focused = true;
                    self._cutsceneCameraTarget = null;
                } else if ($gameMap) {
                    var tileW = $gameMap.tileWidth ? $gameMap.tileWidth() : 48;
                    var tileH = $gameMap.tileHeight ? $gameMap.tileHeight() : 48;
                    self._cutsceneCameraTarget = {
                        x: resolved.character.x - SCREEN_W / tileW / 2 + 0.5,
                        y: resolved.character.y - SCREEN_H / tileH / 2 + 0.5
                    };
                    focused = true;
                }
            }
        });
        // No staged character resolved: do not leave a stale focus
        // from an earlier stage holding the camera.
        if (!focused && cameraApi()) releaseCutsceneFocus();
    };

    Sprite_FloatingDialogue.prototype._updateCutsceneStaging = function() {
        if (!FD.cutscene) return;
        var staged = this._stagedSprites || [];
        for (var i = 0; i < staged.length; i++) {
            var entry = staged[i];
            if (!entry.sprite) continue;
            var opacity = entry.active ? 255 : 165;
            if (entry.sprite.opacity !== opacity) {
                entry.sprite.opacity = opacity;
            }
            if (entry.sprite.tint != null) {
                var tint = entry.active ? 0xffffff : 0x999999;
                if (entry.sprite.tint !== tint) {
                    entry.sprite.tint = tint;
                }
            }
        }
    };

    Sprite_FloatingDialogue.prototype._applyCutsceneFacing = function(speaker) {
        if (!speaker) return;
        this._stageCutscene(speaker);
        if (!speaker.character || !$gamePlayer) return;
        if (speaker.character !== $gamePlayer && speaker.character.turnTowardCharacter) {
            speaker.character.turnTowardCharacter($gamePlayer);
        }
        if ($gamePlayer.turnTowardCharacter && speaker.character !== $gamePlayer) {
            $gamePlayer.turnTowardCharacter(speaker.character);
        }
        if (speaker.character.x != null) {
            if (requestCutsceneFocus(speaker.character)) {
                this._cutsceneCameraTarget = null;
            } else if ($gameMap) {
                var tileW = $gameMap.tileWidth ? $gameMap.tileWidth() : 48;
                var tileH = $gameMap.tileHeight ? $gameMap.tileHeight() : 48;
                this._cutsceneCameraTarget = {
                    x: speaker.character.x - SCREEN_W / tileW / 2 + 0.5,
                    y: speaker.character.y - SCREEN_H / tileH / 2 + 0.5
                };
                if (setting('reduceMotion') && $gameMap.setDisplayPos) {
                    $gameMap.setDisplayPos(this._cutsceneCameraTarget.x,
                        this._cutsceneCameraTarget.y);
                }
            }
        }
    };

    Sprite_FloatingDialogue.prototype._updateCutsceneCamera = function() {
        // Fallback only: with BetterCamera present the camera owns
        // movement and this never writes display position.
        var target = this._cutsceneCameraTarget;
        if (!target || !$gameMap || !$gameMap.setDisplayPos) return;
        if (cameraApi()) return;
        var currentX = $gameMap.displayX ? $gameMap.displayX() : target.x;
        var currentY = $gameMap.displayY ? $gameMap.displayY() : target.y;
        var rate = setting('reduceMotion') ? 1 : 0.08;
        var nextX = currentX + (target.x - currentX) * rate;
        var nextY = currentY + (target.y - currentY) * rate;
        if (Math.abs(target.x - nextX) < 0.01) nextX = target.x;
        if (Math.abs(target.y - nextY) < 0.01) nextY = target.y;
        $gameMap.setDisplayPos(nextX, nextY);
        if (nextX === target.x && nextY === target.y && !FD.cutscene) {
            this._cutsceneCameraTarget = null;
        }
    };

    Sprite_FloatingDialogue.prototype._currentPage = function() {
        return this._pages ? (this._pages[this._pageIndex] || { lines: [], visibleCount: 0, text: '' }) :
            { lines: [], visibleCount: 0, text: '' };
    };

    Sprite_FloatingDialogue.prototype._currentPageText = function() {
        return this._currentPage().text || '';
    };

    Sprite_FloatingDialogue.prototype._currentPageVisibleCount = function() {
        return this._currentPage().visibleCount || 0;
    };

    Sprite_FloatingDialogue.prototype._typingDone = function() {
        return this._revealedChars >= this._currentPageVisibleCount();
    };

    Sprite_FloatingDialogue.prototype._pageItems = function() {
        // Flat item list is built once in layoutPages (C2);
        // typewriter calls this several times per reveal.
        var page = this._currentPage();
        if (page.items) return page.items;
        var items = [];
        for (var i = 0; i < page.lines.length; i++) {
            var lineItems = page.lines[i].items;
            for (var j = 0; j < lineItems.length; j++) {
                items.push(lineItems[j]);
            }
        }
        page.items = items;
        return items;
    };

    Sprite_FloatingDialogue.prototype._processControl = function(item, suppressSound) {
        var frame = Graphics.frameCount || 0;
        if (item.action === 'wait') {
            this._waitTimer = Math.max(this._waitTimer || 0, item.value || 0);
        } else if (item.action === 'pause') {
            this._pauseForInput = true;
        } else if (item.action === 'auto') {
            this._autoAdvanceFrames = item.value;
            this._autoTimer = 0;
        } else if (item.action === 'se') {
            if (!suppressSound && item.value) {
                playSe(item.value.name, item.value.volume, item.value.pitch);
            }
        } else if (item.action === 'shake') {
            this._shakeUntilFrame = setting('disableShakeWave') || setting('reduceMotion') ?
                0 : frame + (item.value || 0);
        } else if (item.action === 'wave') {
            this._waveUntilFrame = setting('disableShakeWave') || setting('reduceMotion') ?
                0 : frame + (item.value || 0);
        } else if (item.action === 'gold') {
            var scene = this._scene;
            if (scene && scene._messageWindow && scene._messageWindow._goldWindow) {
                scene._messageWindow._goldWindow.open();
            }
        }
    };

    Sprite_FloatingDialogue.prototype._processControlsAtReveal = function(suppressSound) {
        var items = this._pageItems();
        var visible = 0;
        for (var i = 0; i < items.length; i++) {
            var item = items[i];
            if (item.type === 'control') {
                if (visible <= this._revealedChars && !this._processedControls[i]) {
                    this._processedControls[i] = true;
                    this._processControl(item, suppressSound);
                    if (this._waitTimer > 0 || this._pauseForInput) break;
                }
            } else {
                visible++;
                if (visible > this._revealedChars) break;
            }
        }
    };

    Sprite_FloatingDialogue.prototype._completePage = function() {
        this._revealedChars = this._currentPageVisibleCount();
        this._waitTimer = 0;
        this._pauseForInput = false;
        this._processControlsAtReveal(true);
        this._waitTimer = 0;
        this._pauseForInput = false;
        this._state = 'waiting';
        this._autoTimer = 0;
    };

    Sprite_FloatingDialogue.prototype._isFastForwarding = function() {
        if (FD.autoMode === 'auto') return true;
        var skipReadHeld = FD.autoMode === 'skip-read' ||
            (window.Input && Input.isPressed && Input.isPressed('shift'));
        return !!(skipReadHeld && this._messageWasRead);
    };

    Sprite_FloatingDialogue.prototype._playVoiceBlip = function(item) {
        if (this._isFastForwarding() || !item || item.type !== 'char') return;
        var voiceCode = item.text.charCodeAt(0);
        if (!((voiceCode >= 65 && voiceCode <= 90) ||
                (voiceCode >= 97 && voiceCode <= 122) ||
                (voiceCode >= 48 && voiceCode <= 57))) return;
        this._voiceCounter = (this._voiceCounter || 0) + 1;
        if (this._voiceCounter % 2 !== 0) return;
        var registry = this._speaker && this._speaker.registry ? this._speaker.registry : {};
        var styleVoice = STYLE_VOICES[this._style] || STYLE_VOICES.normal;
        var voice = registry.voice != null ? registry.voice : (VOICE_BLIP_SE || styleVoice.voice);
        if (!voice) return;
        var volume = registry.volume != null ? Number(registry.volume) :
            (VOICE_BLIP_SE ? VOICE_BLIP_VOLUME : styleVoice.volume);
        var pitch = registry.pitch != null ? Number(registry.pitch) : styleVoice.pitch;
        pitch += (item.text.charCodeAt(0) % 13) - 6;
        playSe(voice, clamp(volume * setting('voiceVolume') / 100, 0, 100), clamp(pitch, 50, 150));
    };

    Sprite_FloatingDialogue.prototype._drawPaper = function(ctx, x, y, w, h, dark) {
        if (!dark && bitmapReady(this._paperBitmap)) {
            // C2: pattern object cached per source canvas.
            if (this._paperPatternSource !== this._paperBitmap._canvas) {
                this._paperPatternSource = this._paperBitmap._canvas;
                this._paperPattern = ctx.createPattern(
                    this._paperBitmap._canvas, 'repeat');
            }
            ctx.fillStyle = this._paperPattern;
        } else {
            ctx.fillStyle = '#f4f4f4';
        }
        ctx.fillRect(x, y, w, h);
    };


    Sprite_FloatingDialogue.prototype._usesUnifiedCard = function() {
        return this._style === 'normal' || this._style === 'whisper' ||
            this._style === 'action';
    };

    Sprite_FloatingDialogue.prototype._tailGeometry = function() {
        var placement = this._placement;
        var w = this._cardW;
        var h = this._cardH;
        return {
            side: placement.side,
            centerX: clamp(placement.tailX - placement.x, 24, w - 24),
            centerY: clamp(placement.tailY - placement.y, 20, h - 20),
            tipX: placement.anchorX - placement.x,
            tipY: placement.anchorY - placement.y,
            half: 13
        };
    };

    // Normal, whisper, and action cards are drawn as one silhouette.
    // The tail is a detour in the card outline, so fill and border remain
    // continuous at the join instead of layering a separate triangle over
    // a scaled frame asset.
    Sprite_FloatingDialogue.prototype._drawUnifiedCard = function(bmp) {
        var ctx = bmp._context;
        var w = this._cardW;
        var h = this._cardH;
        var placement = this._placement;
        var hasTail = placement && placement.side !== 'docked' &&
            placement.side !== 'docked-top' && placement.side !== 'docked-bottom';
        var border = (this._style === 'whisper' ? 3 : 4) + (setting('strongOutline') ? 2 : 0);
        var radius = this._style === 'whisper' ? 22 : 18;
        var chamfer = 14;
        var corner = this._style === 'action' ? chamfer : radius;
        var x0 = border / 2;
        var y0 = border / 2;
        var x1 = w - border / 2;
        var y1 = h - border / 2;
        var tail = hasTail ? this._tailGeometry() : null;
        if (tail) {
            var reserve = corner + tail.half + 2;
            tail.centerX = clamp(tail.centerX, reserve, w - reserve);
            tail.centerY = clamp(tail.centerY, reserve, h - reserve);
        }

        ctx.save();
        ctx.translate(40, 40);
        ctx.beginPath();
        if (this._style === 'action') {
            ctx.moveTo(x0 + chamfer, y0);
            if (tail && tail.side === 'below') {
                ctx.lineTo(tail.centerX - tail.half, y0);
                ctx.lineTo(tail.tipX, tail.tipY);
                ctx.lineTo(tail.centerX + tail.half, y0);
            }
            ctx.lineTo(x1 - chamfer, y0);
            ctx.lineTo(x1, y0 + chamfer);
            if (tail && tail.side === 'left') {
                ctx.lineTo(x1, tail.centerY - tail.half);
                ctx.lineTo(tail.tipX, tail.tipY);
                ctx.lineTo(x1, tail.centerY + tail.half);
            }
            ctx.lineTo(x1, y1 - chamfer);
            ctx.lineTo(x1 - chamfer, y1);
            if (tail && tail.side === 'above') {
                ctx.lineTo(tail.centerX + tail.half, y1);
                ctx.lineTo(tail.tipX, tail.tipY);
                ctx.lineTo(tail.centerX - tail.half, y1);
            }
            ctx.lineTo(x0 + chamfer, y1);
            ctx.lineTo(x0, y1 - chamfer);
            if (tail && tail.side === 'right') {
                ctx.lineTo(x0, tail.centerY + tail.half);
                ctx.lineTo(tail.tipX, tail.tipY);
                ctx.lineTo(x0, tail.centerY - tail.half);
            }
            ctx.lineTo(x0, y0 + chamfer);
        } else {
            ctx.moveTo(x0 + radius, y0);
            if (tail && tail.side === 'below') {
                ctx.lineTo(tail.centerX - tail.half, y0);
                ctx.lineTo(tail.tipX, tail.tipY);
                ctx.lineTo(tail.centerX + tail.half, y0);
            }
            ctx.lineTo(x1 - radius, y0);
            ctx.quadraticCurveTo(x1, y0, x1, y0 + radius);
            if (tail && tail.side === 'left') {
                ctx.lineTo(x1, tail.centerY - tail.half);
                ctx.lineTo(tail.tipX, tail.tipY);
                ctx.lineTo(x1, tail.centerY + tail.half);
            }
            ctx.lineTo(x1, y1 - radius);
            ctx.quadraticCurveTo(x1, y1, x1 - radius, y1);
            if (tail && tail.side === 'above') {
                ctx.lineTo(tail.centerX + tail.half, y1);
                ctx.lineTo(tail.tipX, tail.tipY);
                ctx.lineTo(tail.centerX - tail.half, y1);
            }
            ctx.lineTo(x0 + radius, y1);
            ctx.quadraticCurveTo(x0, y1, x0, y1 - radius);
            if (tail && tail.side === 'right') {
                ctx.lineTo(x0, tail.centerY + tail.half);
                ctx.lineTo(tail.tipX, tail.tipY);
                ctx.lineTo(x0, tail.centerY - tail.half);
            }
            ctx.lineTo(x0, y0 + radius);
            ctx.quadraticCurveTo(x0, y0, x0 + radius, y0);
        }
        ctx.closePath();
        ctx.fillStyle = '#f4f4f4';
        ctx.fill();
        ctx.strokeStyle = this._accent || '#262b44';
        ctx.lineWidth = border;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.stroke();
        ctx.restore();
    };

    Sprite_FloatingDialogue.prototype._drawProceduralCard = function(bmp) {
        var ctx = bmp._context;
        var w = this._cardW;
        var h = this._cardH;
        var dark = this._style === 'narration';
        ctx.save();
        ctx.translate(40, 40);
        ctx.shadowColor = 'rgba(0,0,0,0.18)'; /* doctrine exception: pure shadow */
        ctx.shadowBlur = 0;
        ctx.shadowOffsetX = 3;
        ctx.shadowOffsetY = 4;
        this._drawPaper(ctx, 0, 0, w, h, dark);
        ctx.shadowColor = 'transparent';
        ctx.strokeStyle = this._accent || '#262b44';
        ctx.lineWidth = this._style === 'shout' || this._style === 'action' ? 4 : 2;
        if (this._style === 'thought') {
            ctx.setLineDash([2, 6]);
            ctx.strokeRect(3, 3, w - 6, h - 6);
            ctx.setLineDash([]);
        } else if (this._style === 'shout') {
            ctx.beginPath();
            var step = 24;
            ctx.moveTo(0, 8);
            for (var x = step; x < w; x += step) {
                ctx.lineTo(x - step / 2, 0);
                ctx.lineTo(x, 8);
            }
            ctx.lineTo(w, h - 8);
            for (var x2 = w - step; x2 > 0; x2 -= step) {
                ctx.lineTo(x2 + step / 2, h);
                ctx.lineTo(x2, h - 8);
            }
            ctx.closePath();
            ctx.stroke();
        } else {
            ctx.strokeRect(1, 1, w - 2, h - 2);
        }
        ctx.restore();
    };

    Sprite_FloatingDialogue.prototype._redrawCard = function() {
        if (!this._placement) return;
        this._cardRedrawnThisUpdate = true;
        var w = this._cardW;
        var h = this._cardH;
        var frameBmp = this._frameBitmaps[this._style];
        // C4: card background is static for a given placement/
        // style/accent/settings/asset-readiness. Typewriter and
        // shake/wave/thought redraws only need the text overlay;
        // skip bg clear+path+texture upload when unchanged.
        var unified = this._usesUnifiedCard();
        var frameReady = !unified && bitmapReady(frameBmp);
        var paperReady = !unified && !frameReady &&
            this._style !== 'narration' &&
            bitmapReady(this._paperBitmap);
        var pl = this._placement;
        var bgDirty = !this._cardBg.bitmap ||
            this._bgW !== w || this._bgH !== h ||
            this._bgStyle !== this._style ||
            this._bgAccent !== this._accent ||
            this._bgSide !== pl.side ||
            this._bgTailX !== pl.tailX || this._bgTailY !== pl.tailY ||
            this._bgAnchorX !== pl.anchorX ||
            this._bgAnchorY !== pl.anchorY ||
            this._bgUnified !== unified ||
            this._bgFrameReady !== frameReady ||
            this._bgPaperReady !== paperReady ||
            this._bgBubbleOpacity !== setting('bubbleOpacity') ||
            this._bgStrongOutline !== setting('strongOutline');
        if (bgDirty) {
            this._bgW = w; this._bgH = h;
            this._bgStyle = this._style;
            this._bgAccent = this._accent;
            this._bgSide = pl.side;
            this._bgTailX = pl.tailX; this._bgTailY = pl.tailY;
            this._bgAnchorX = pl.anchorX;
            this._bgAnchorY = pl.anchorY;
            this._bgUnified = unified;
            this._bgFrameReady = frameReady;
            this._bgPaperReady = paperReady;
            this._bgBubbleOpacity = setting('bubbleOpacity');
            this._bgStrongOutline = setting('strongOutline');
        }
        if (!bgDirty) {
            // fall through to overlay only
        } else if (unified) {
            var unifiedBg = this._unifiedCardBitmap;
            if (!unifiedBg || unifiedBg.width !== w + 80 || unifiedBg.height !== h + 80) {
                unifiedBg = new Bitmap(w + 80, h + 80);
                this._unifiedCardBitmap = unifiedBg;
            } else {
                unifiedBg.clear();
            }
            this._drawUnifiedCard(unifiedBg);
            unifiedBg._setDirty();
            this._cardBg.bitmap = unifiedBg;
            this._cardBg.setFrame(0, 0, unifiedBg.width, unifiedBg.height);
            this._cardBg.scale.x = 1;
            this._cardBg.scale.y = 1;
            this._cardBg.opacity = Math.round(setting('bubbleOpacity') * (this._style === 'whisper' ? 225 : 255) / 255);
        } else if (frameReady) {
            this._cardBg.bitmap = frameBmp;
            this._cardBg.setFrame(0, 0, frameBmp.width, frameBmp.height);
            this._cardBg.scale.x = w / frameBmp.width;
            this._cardBg.scale.y = h / frameBmp.height;
            this._cardBg.opacity = Math.round(setting('bubbleOpacity') * (this._style === 'whisper' ? 225 : 255) / 255);
        } else {
            // Reuse procedural bitmap across redraws (C4).
            var bg = this._proceduralCardBitmap;
            if (!bg || bg.width !== w + 80 || bg.height !== h + 80) {
                bg = new Bitmap(w + 80, h + 80);
                this._proceduralCardBitmap = bg;
            } else {
                bg.clear();
            }
            this._drawProceduralCard(bg);
            bg._setDirty();
            this._cardBg.bitmap = bg;
            this._cardBg.setFrame(0, 0, bg.width, bg.height);
            this._cardBg.scale.x = 1;
            this._cardBg.scale.y = 1;
            this._cardBg.opacity = Math.round(setting('bubbleOpacity') * (this._style === 'whisper' ? 225 : 255) / 255);
        }

        var bmp = this._cardOverlay.bitmap;
        if (!bmp || bmp.width !== w + 80 || bmp.height !== h + 80) {
            bmp = new Bitmap(w + 80, h + 80);
        } else {
            bmp.clear();
        }
        var ctx = bmp._context;
        var placement = this._placement;
        ctx.save();
        ctx.translate(40, 40);

        if (!this._usesUnifiedCard() && placement.side !== 'docked' &&
                placement.side !== 'docked-top' &&
                placement.side !== 'docked-bottom' && this._style !== 'narration') {
            var tail = this._tailGeometry();
            var tailLocalX = tail.centerX;
            var tailLocalY = tail.centerY;
            var anchorLocalX = tail.tipX;
            var anchorLocalY = tail.tipY;
            var edgeScale = placement.side === 'above' || placement.side === 'below' ?
                h / 160 : w / 440;
            ctx.fillStyle = '#f4f4f4';
            ctx.strokeStyle = this._accent || '#262b44';
            ctx.lineWidth = clamp(6 * edgeScale, 3, 6) + (setting('strongOutline') ? 2 : 0);
            ctx.lineJoin = 'round';
            ctx.lineCap = 'round';
            if (this._style === 'thought') {
                var startX = tailLocalX;
                var startY = tailLocalY;
                if (placement.side === 'above') startY = h * 0.94;
                else if (placement.side === 'below') startY = h * 0.06;
                else if (placement.side === 'left') startX = w * 0.94;
                else if (placement.side === 'right') startX = w * 0.06;
                for (var d = 1; d <= 2; d++) {
                    var t = d === 1 ? 0.22 : 0.55;
                    var cx = startX + (anchorLocalX - startX) * t;
                    var cy = startY + (anchorLocalY - startY) * t;
                    ctx.beginPath();
                    ctx.arc(cx, cy, d === 1 ? 9 : 6, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.stroke();
                }
            } else {
                // Shout keeps its burst frame. The tail fill extends well
                // inside the burst and its outline uses the frame border
                // width, so no erase stroke crosses the finished join.
                var half = 14;
                var outerA;
                var outerB;
                var innerA;
                var innerB;
                if (placement.side === 'above') {
                    outerA = { x: tailLocalX - half, y: h * 0.94 };
                    outerB = { x: tailLocalX + half, y: h * 0.94 };
                    innerA = { x: tailLocalX - half, y: h * 0.78 };
                    innerB = { x: tailLocalX + half, y: h * 0.78 };
                } else if (placement.side === 'below') {
                    outerA = { x: tailLocalX - half, y: h * 0.06 };
                    outerB = { x: tailLocalX + half, y: h * 0.06 };
                    innerA = { x: tailLocalX - half, y: h * 0.22 };
                    innerB = { x: tailLocalX + half, y: h * 0.22 };
                } else if (placement.side === 'left') {
                    outerA = { x: w * 0.94, y: tailLocalY - half };
                    outerB = { x: w * 0.94, y: tailLocalY + half };
                    innerA = { x: w * 0.86, y: tailLocalY - half };
                    innerB = { x: w * 0.86, y: tailLocalY + half };
                } else {
                    outerA = { x: w * 0.06, y: tailLocalY - half };
                    outerB = { x: w * 0.06, y: tailLocalY + half };
                    innerA = { x: w * 0.14, y: tailLocalY - half };
                    innerB = { x: w * 0.14, y: tailLocalY + half };
                }
                ctx.beginPath();
                ctx.moveTo(innerA.x, innerA.y);
                ctx.lineTo(outerA.x, outerA.y);
                ctx.lineTo(anchorLocalX, anchorLocalY);
                ctx.lineTo(outerB.x, outerB.y);
                ctx.lineTo(innerB.x, innerB.y);
                ctx.closePath();
                ctx.fill();
                ctx.beginPath();
                ctx.moveTo(outerA.x, outerA.y);
                ctx.lineTo(anchorLocalX, anchorLocalY);
                ctx.lineTo(outerB.x, outerB.y);
                ctx.stroke();
            }
        }

        if (this._showNameplate && this._speaker && this._speaker.nameplateText) {
            var name = this._speaker.nameplateText;
            if (this._nameplateWidthName !== name) {
                this._nameplateWidthName = name;
                this._nameplateWidthValue = DC.text.width(name, 15);
            }
            var nameW = Math.min(w - 24,
                this._nameplateWidthValue + 34);
            var plateX = 12;
            var plateY = -12;
            var radius = 6;
            ctx.beginPath();
            ctx.moveTo(plateX + radius, plateY);
            ctx.lineTo(plateX + nameW - radius, plateY);
            ctx.quadraticCurveTo(plateX + nameW, plateY, plateX + nameW, plateY + radius);
            ctx.lineTo(plateX + nameW, plateY + NAMEPLATE_H - radius);
            ctx.quadraticCurveTo(plateX + nameW, plateY + NAMEPLATE_H,
                plateX + nameW - radius, plateY + NAMEPLATE_H);
            ctx.lineTo(plateX + radius, plateY + NAMEPLATE_H);
            ctx.quadraticCurveTo(plateX, plateY + NAMEPLATE_H, plateX, plateY + NAMEPLATE_H - radius);
            ctx.lineTo(plateX, plateY + radius);
            ctx.quadraticCurveTo(plateX, plateY, plateX + radius, plateY);
            ctx.closePath();
            ctx.fillStyle = '#f4f4f4';
            ctx.fill();
            ctx.strokeStyle = this._accent || '#262b44';
            ctx.lineWidth = setting('strongOutline') ? 3 : 2;
            ctx.stroke();
            ctx.fillStyle = this._accent || '#262b44';
            ctx.beginPath();
            ctx.moveTo(plateX + 10, plateY + NAMEPLATE_H / 2 - 4);
            ctx.lineTo(plateX + 14, plateY + NAMEPLATE_H / 2);
            ctx.lineTo(plateX + 10, plateY + NAMEPLATE_H / 2 + 4);
            ctx.lineTo(plateX + 6, plateY + NAMEPLATE_H / 2);
            ctx.closePath();
            ctx.fill();
            ctx.font = '15px GameFont, sans-serif';
            ctx.fillStyle = '#262b44';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(name, plateX + 10 + (nameW - 10) / 2, plateY + NAMEPLATE_H / 2);
        }

        var centered = this._style === 'thought' || this._style === 'shout';
        var textY = CARD_PAD_Y + (this._showNameplate ? NAMEPLATE_H : 0);
        var frame = Graphics.frameCount || 0;
        // C1: settings hoisted out of the per-char loop; plain
        // loops instead of forEach closures; font/fill state
        // only rewritten on change; IconSet loaded lazily only
        // when a revealed icon exists.
        var motionOff = setting('disableShakeWave') ||
            setting('reduceMotion');
        var shakeActive = !motionOff &&
            frame < (this._shakeUntilFrame || 0);
        var waveActive = !motionOff &&
            frame < (this._waveUntilFrame || 0);
        var styleOffsetY = this._style === 'thought' &&
            !setting('reduceMotion') ?
            Math.round(Math.sin(frame * 0.08)) : 0;
        var visibleIndex = 0;
        var iconSet = null;
        var lastFont = null;
        var lastFill = null;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        var pageLines = this._currentPage().lines;
        for (var lineIndex = 0; lineIndex < pageLines.length;
                lineIndex++) {
            var line = pageLines[lineIndex];
            var x = centered ? (w - line.width) / 2 :
                CARD_PAD_X + (centered ? 38 : 0);
            var y = textY + lineIndex * LINE_HEIGHT + styleOffsetY;
            var lineItems = line.items;
            for (var ii = 0; ii < lineItems.length; ii++) {
                var item = lineItems[ii];
                if (item.type === 'control') continue;
                if (visibleIndex < this._revealedChars) {
                    var offsetX = 0;
                    var offsetY = 0;
                    if (!motionOff && (item.wave || waveActive)) {
                        offsetY += Math.round(Math.sin(
                            frame * 0.25 + visibleIndex * 0.7) * 2);
                    }
                    if (!motionOff && (item.shake || shakeActive)) {
                        offsetX += ((frame * 7 + visibleIndex * 11) % 5) - 2;
                        offsetY += ((frame * 5 + visibleIndex * 7) % 3) - 1;
                    }
                    if (item.type === 'icon') {
                        if (!iconSet) {
                            iconSet = ImageManager.loadSystem('IconSet');
                        }
                        if (bitmapReady(iconSet)) {
                            var sx = (item.iconIndex % 16) * 32;
                            var sy = Math.floor(item.iconIndex / 16) * 32;
                            bmp.blt(iconSet, sx, sy, 32, 32,
                                x + offsetX + (item.width - 24) / 2,
                                y + offsetY, 24, 24);
                        }
                    } else {
                        var font = (item.italic ? 'italic ' : '') +
                            (item.bold ? 'bold ' : '') +
                            item.fontSize + 'px GameFont, sans-serif';
                        if (font !== lastFont) {
                            ctx.font = font;
                            lastFont = font;
                        }
                        var fill = item.color || '#262b44';
                        if (fill !== lastFill) {
                            ctx.fillStyle = fill;
                            lastFill = fill;
                        }
                        ctx.fillText(item.text, x + offsetX, y + offsetY);
                        if (item.emphasis) {
                            ctx.strokeStyle = fill;
                            ctx.lineWidth = 2;
                            ctx.beginPath();
                            ctx.moveTo(x + offsetX,
                                y + offsetY + item.fontSize + 2);
                            ctx.lineTo(x + offsetX + item.width,
                                y + offsetY + item.fontSize + 2);
                            ctx.stroke();
                        }
                    }
                }
                x += item.width;
                visibleIndex++;
            }
        }
        ctx.restore();
        bmp._setDirty();
        this._cardOverlay.bitmap = bmp;
        this._cardOverlay.setFrame(0, 0, bmp.width, bmp.height);

        var promptVisible = (this._state === 'waiting' && this._typingDone() && !this._backlogOpen) ||
            this._pauseForInput;
        this._promptSprite.visible = promptVisible;
        if (promptVisible) {
            var pulse = setting('reduceMotion') ? 1 : 0.5 + 0.5 * Math.sin(frame * 0.16);
            var bob = setting('reduceMotion') ? 0 : Math.round(Math.sin(frame * 0.16) * 2);
            this._promptSprite.x = w / 2 - 14;
            this._promptSprite.y = h / 2 - 12 + bob;
            this._promptSprite.opacity = Math.round(190 + pulse * 65);
            var promptBmp = bitmapReady(this._promptBitmap) ? this._promptBitmap : null;
            if (promptBmp) {
                var promptSize = 16 + pulse * 3;
                this._promptSprite.bitmap = promptBmp;
                this._promptSprite.setFrame(0, 0, promptBmp.width, promptBmp.height);
                this._promptSprite.scale.x = promptSize / promptBmp.width;
                this._promptSprite.scale.y = promptSize / promptBmp.height;
            }
        }
    };

    Sprite_FloatingDialogue.prototype._choiceData = function() {
        // C2: parsed choices cached by raw contents; hover
        // update + redraws previously re-ran plainText regexes
        // several times per frame.
        var choices = $gameMessage.choices ? $gameMessage.choices() : [];
        var cached = this._choiceDataCache;
        if (cached && cached.raw.length === choices.length) {
            var same = true;
            for (var ci = 0; ci < choices.length; ci++) {
                if (cached.raw[ci] !== choices[ci]) {
                    same = false; break;
                }
            }
            if (same) return cached.data;
        }
        var data = [];
        for (var i = 0; i < choices.length; i++) {
            var choice = choices[i];
            var text = plainTextFromRich(String(choice || ''));
            var disabled = /^\[disabled\]/i.test(text);
            text = text.replace(/^\[disabled\]\s*/i, '');
            var iconMatch = String(choice || '').match(/\\I\[(\d+)\]/i);
            data.push({
                text: text,
                disabled: disabled,
                iconIndex: iconMatch ? Number(iconMatch[1]) : 0,
                textWidth: DC.text.width(text, 17)
            });
        }
        this._choiceDataCache = { raw: choices.slice(), data: data };
        return data;
    };

    Sprite_FloatingDialogue.prototype._redrawChoices = function() {
        if (this._state !== 'choice') {
            this._choiceSprite.visible = false;
            return;
        }
        var choices = this._choiceData();
        if (!this._choiceWarned) {
            this._choiceWarned = true;
            if (choices.length > 6) warnDialogue('Choice list has ' + choices.length + ' entries; panel may overflow the screen.');
            for (var wi = 0; wi < choices.length; wi++) {
                if (choices[wi].textWidth > 376) {
                    warnDialogue('Choice text may overflow the panel: "' + choices[wi].text + '".');
                }
            }
        }
        var rowH = 34;
        var width = 280;
        for (var i = 0; i < choices.length; i++) {
            width = Math.max(width, choices[i].textWidth + 64);
        }
        width = Math.min(width, 440);
        var height = choices.length * rowH + 20;
        var x = clamp(this._placement.x + this._placement.w - width,
            SCREEN_MARGIN, SCREEN_W - SCREEN_MARGIN - width);
        var y = this._placement.y + this._placement.h + 10;
        if (y + height > SCREEN_H - SCREEN_MARGIN) {
            y = this._placement.y - height - 10;
        }
        y = clamp(y, SCREEN_MARGIN, SCREEN_H - SCREEN_MARGIN - height);
        var bmp = this._choiceSprite.bitmap;
        if (!bmp || bmp.width !== width || bmp.height !== height) {
            bmp = new Bitmap(width, height);
        } else {
            bmp.clear();
        }
        var ctx = bmp._context;
        ctx.save();
        this._drawPaper(ctx, 0, 0, width, height, false);
        ctx.strokeStyle = this._accent || '#262b44';
        ctx.lineWidth = 2;
        ctx.strokeRect(1, 1, width - 2, height - 2);
        ctx.font = '17px GameFont, sans-serif';
        ctx.textBaseline = 'middle';
        var iconSet = null;
        for (var j = 0; j < choices.length; j++) {
            var rowY = 10 + j * rowH;
            var selected = j === this._choiceIndex;
            var hover = j === this._choiceHoverIndex;
            var pressed = j === this._choicePressedIndex;
            var drawY = rowY + (pressed ? 2 : (hover && !choices[j].disabled ? -1 : 0));
            if (selected || hover) {
                ctx.fillStyle = selected ? 'rgba(38,43,68,0.10)' : 'rgba(38,43,68,0.05)';
                ctx.fillRect(6, drawY, width - 12, rowH - 4);
                ctx.strokeStyle = this._accent || '#262b44';
                ctx.lineWidth = selected ? 2 : 1;
                ctx.strokeRect(6, drawY, width - 12, rowH - 4);
                if (selected) {
                    ctx.fillStyle = this._accent || '#262b44';
                    ctx.beginPath();
                    ctx.moveTo(16, drawY + rowH / 2 - 7);
                    ctx.lineTo(23, drawY + rowH / 2);
                    ctx.lineTo(16, drawY + rowH / 2 + 7);
                    ctx.lineTo(9, drawY + rowH / 2);
                    ctx.closePath();
                    ctx.fill();
                }
            }
            if (choices[j].iconIndex > 0) {
                if (!iconSet) iconSet = ImageManager.loadSystem('IconSet');
            }
            if (choices[j].iconIndex > 0 && bitmapReady(iconSet)) {
                var sx = (choices[j].iconIndex % 16) * 32;
                var sy = Math.floor(choices[j].iconIndex / 16) * 32;
                bmp.blt(iconSet, sx, sy, 32, 32, 28, drawY + 1, 28, 28);
            }
            ctx.fillStyle = choices[j].disabled ? 'rgba(38,43,68,0.45)' : '#262b44';
            ctx.fillText(choices[j].text, choices[j].iconIndex > 0 ? 62 : 32, drawY + rowH / 2 - 2);
            var rect = this._choiceRects[j];
            if (!rect) {
                rect = { x: 0, y: 0, w: 0, h: 0, index: 0 };
                this._choiceRects[j] = rect;
            }
            rect.x = x; rect.y = y + rowY;
            rect.w = width; rect.h = rowH; rect.index = j;
        }
        this._choiceRects.length = choices.length;
        ctx.restore();
        bmp._setDirty();
        this._choiceSprite.bitmap = bmp;
        this._choiceSprite.setFrame(0, 0, width, height);
        this._choiceSprite.x = x;
        this._choiceSprite.y = y;
        this._choiceSprite.visible = true;
    };

    Sprite_FloatingDialogue.prototype._redrawAutoButton = function(hover, pressed) {
        // Scalar cache compare (no key string per frame, C1).
        // Load listeners clear _autoButtonCacheKey to force a
        // redraw when icon/paper assets arrive.
        if (this._autoButtonCacheKey != null &&
                this._autoHover === hover &&
                this._autoPressed === pressed &&
                this._autoModeCache === FD.autoMode &&
                this._autoStrongCache === setting('strongOutline')) {
            return;
        }
        this._autoButtonCacheKey = 'set';
        this._autoHover = hover;
        this._autoPressed = pressed;
        this._autoModeCache = FD.autoMode;
        this._autoStrongCache = setting('strongOutline');
        var bmp = this._autoButton.bitmap;
        var ctx = bmp._context;
        bmp.clear();
        ctx.save();
        ctx.translate(0, pressed ? 3 : (hover ? -2 : 0));
        this._drawPaper(ctx, 0, 0, 76, 34, false);
        ctx.strokeStyle = '#262b44';
        ctx.lineWidth = (FD.autoMode !== 'off' ? 3 : 2) + (setting('strongOutline') ? 1 : 0);
        ctx.strokeRect(1, 1, 74, 32);
        var icon = FD.autoMode === 'off' ? this._autoBitmap : this._skipBitmap;
        if (bitmapReady(icon)) {
            bmp.blt(icon, 0, 0, icon.width, icon.height, 3, 8, 18, 18);
        }
        ctx.font = '12px GameFont, sans-serif';
        ctx.fillStyle = '#262b44';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(FD.autoMode === 'auto' ? 'SKIP' : (FD.autoMode === 'skip-read' ? 'READ' : 'AUTO'), 50, 17);
        ctx.restore();
        bmp._setDirty();
        this._autoButton.opacity = hover || FD.autoMode !== 'off' ? 255 : 225;
    };

    Sprite_FloatingDialogue.prototype._backlogLines = function() {
        // C2: wrapped lines cached; backlog only appends/shifts
        // (or clears), so length + first/last entry identity is
        // a sound signature. Scroll redraws reuse the wrap of
        // up to 200 entries instead of re-wrapping all.
        var backlog = FD.backlog;
        var cached = this._backlogLinesCache;
        if (cached && cached.length === backlog.length &&
                cached.first === backlog[0] &&
                cached.last === backlog[backlog.length - 1]) {
            return cached.lines;
        }
        var lines = [];
        for (var e = 0; e < backlog.length; e++) {
            var entry = backlog[e];
            var prefix = entry.choice ? '◆ ' : '';
            var label = entry.name ? entry.name + ': ' : '';
            var wrapped = wrapLine(prefix + label + entry.text, 42);
            for (var wi = 0; wi < wrapped.length; wi++) {
                lines.push({ text: wrapped[wi],
                    choice: !!entry.choice, first: wi === 0 });
            }
            lines.push({ text: '', choice: false, first: false });
        }
        if (lines.length > 0 && lines[lines.length - 1].text === '') lines.pop();
        this._backlogLinesCache = {
            length: backlog.length,
            first: backlog[0],
            last: backlog[backlog.length - 1],
            lines: lines
        };
        return lines;
    };

    Sprite_FloatingDialogue.prototype._redrawBacklog = function() {
        ensureDialogueSaveData();
        var bmp = this._backlogSprite.bitmap;
        var ctx = bmp._context;
        bmp.clear();
        ctx.save();
        this._drawPaper(ctx, 0, 0, bmp.width, bmp.height, false);
        ctx.strokeStyle = '#262b44';
        ctx.lineWidth = setting('strongOutline') ? 5 : 3;
        ctx.strokeRect(2, 2, bmp.width - 4, bmp.height - 4);
        ctx.font = '20px GameFont, sans-serif';
        ctx.fillStyle = '#262b44';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText('Backlog', bmp.width / 2, 16);
        ctx.font = '13px GameFont, sans-serif';
        ctx.fillText('Up/Down or wheel: scroll    Esc: close', bmp.width / 2, 42);
        ctx.textAlign = 'left';
        ctx.font = '16px GameFont, sans-serif';
        var lines = this._backlogLines();
        var visibleCount = 15;
        var maxScroll = Math.max(0, lines.length - visibleCount);
        this._backlogScroll = clamp(this._backlogScroll || 0, 0, maxScroll);
        var start = Math.max(0, lines.length - visibleCount - this._backlogScroll);
        var y = 70;
        for (var i = start; i < Math.min(lines.length, start + visibleCount); i++) {
            ctx.fillStyle = lines[i].choice ? '#262b44' : 'rgba(38,43,68,0.88)';
            ctx.fillText(lines[i].text, 28, y);
            y += 22;
        }
        if (maxScroll > 0) {
            var trackX = bmp.width - 22;
            var trackY = 70;
            var trackH = visibleCount * 22;
            var thumbH = Math.max(28, Math.round(trackH * visibleCount / lines.length));
            var thumbY = trackY + Math.round((trackH - thumbH) *
                (1 - this._backlogScroll / maxScroll));
            ctx.strokeStyle = '#262b44';
            ctx.lineWidth = 2;
            ctx.strokeRect(trackX, trackY, 8, trackH);
            ctx.fillStyle = '#262b44';
            ctx.fillRect(trackX + 2, thumbY, 4, thumbH);
        }
        ctx.restore();
        bmp._setDirty();
        this._backlogSprite.visible = this._backlogOpen;
    };

    Sprite_FloatingDialogue.prototype._redrawToast = function(text) {
        var bmp = this._toastSprite.bitmap;
        var ctx = bmp._context;
        bmp.clear();
        ctx.save();
        ctx.fillStyle = '#f4f4f4';
        ctx.fillRect(0, 0, bmp.width, bmp.height);
        ctx.strokeStyle = '#262b44';
        ctx.lineWidth = 2;
        ctx.strokeRect(1, 1, bmp.width - 2, bmp.height - 2);
        ctx.font = '17px GameFont, sans-serif';
        ctx.fillStyle = '#262b44';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(text || ''), bmp.width / 2, bmp.height / 2);
        ctx.restore();
        bmp._setDirty();
    };

    Sprite_FloatingDialogue.prototype._redrawAll = function() {
        if (this._placement) {
            this._redrawCard();
            this._redrawChoices();
            this._redrawInputPanel();
        }
        this._redrawAutoButton(false, false);
        if (this._backlogOpen) this._redrawBacklog();
    };

    Sprite_FloatingDialogue.prototype._terminateMessage = function() {
        if (this._scene && this._scene._messageWindow &&
                this._scene._messageWindow.terminateMessage) {
            this._scene._messageWindow.terminateMessage();
        } else if ($gameMessage) {
            $gameMessage.clear();
        }
    };

    Sprite_FloatingDialogue.prototype._advance = function() {
        if (this._pageIndex < this._pages.length - 1) {
            this._pageIndex++;
            this._revealedChars = 0;
            this._processedControls = {};
            this._waitTimer = 0;
            this._pauseForInput = false;
            this._autoAdvanceFrames = null;
            this._typeTimer = 0;
            this._autoTimer = 0;
            this._state = this._typingDone() ? 'waiting' : 'typing';
            DC.audio.cursor();
            this._redrawAll();
            return;
        }
        if ($gameMessage.isChoice()) {
            markMessageRead(this._messageId);
            this._state = 'choice';
            this._choiceWarned = false;
            this._choiceHoverIndex = -1;
            this._choicePressedIndex = -1;
            this._choiceIndex = clamp($gameMessage.choiceDefaultType(), 0,
                Math.max(0, $gameMessage.choices().length - 1));
            var choices = this._choiceData();
            var guard = 0;
            while (choices[this._choiceIndex] && choices[this._choiceIndex].disabled &&
                    guard < choices.length) {
                this._choiceIndex = (this._choiceIndex + 1) % choices.length;
                guard++;
            }
            DC.audio.cursor();
            this._redrawAll();
            return;
        }
        if ($gameMessage.isNumberInput() || $gameMessage.isItemChoice()) {
            markMessageRead(this._messageId);
            this._state = 'input';
            this._startStockInput();
            return;
        }
        markMessageRead(this._messageId);
        DC.audio.confirm();
        this._terminateMessage();
    };

    Sprite_FloatingDialogue.prototype._inputPanelRect = function(width, height) {
        var x = clamp(this._placement.x + this._placement.w - width,
            SCREEN_MARGIN, SCREEN_W - SCREEN_MARGIN - width);
        var y = this._placement.y + this._placement.h + 10;
        if (y + height > SCREEN_H - SCREEN_MARGIN) y = this._placement.y - height - 10;
        y = clamp(y, SCREEN_MARGIN, SCREEN_H - SCREEN_MARGIN - height);
        return { x: Math.round(x), y: Math.round(y), w: width, h: height };
    };

    Sprite_FloatingDialogue.prototype._redrawInputPanel = function() {
        if (this._state !== 'input' || !this._scene || !this._scene._messageWindow) {
            this._inputSprite.visible = false;
            return;
        }
        var messageWindow = this._scene._messageWindow;
        var isNumber = $gameMessage.isNumberInput();
        var numberWindow = messageWindow._numberWindow;
        var itemWindow = messageWindow._itemWindow;
        var width;
        var height;
        var rect;
        var bmp;
        var ctx;
        // C3/C4: _updateInput calls this every frame while the
        // panel is open. Signature-check first (scalar fields);
        // settled panel = no redraw, no new Bitmap, no upload.
        var paperReady = bitmapReady(this._paperBitmap);
        var sigCommon = !!this._placement &&
            this._inputSprite.visible &&
            this._inHover === this._inputHoverIndex &&
            this._inPressed === this._inputPressedIndex &&
            this._inAnim === this._inputAnimFrame &&
            this._inPaperReady === paperReady &&
            this._inPlaceX === this._placement.x &&
            this._inPlaceY === this._placement.y &&
            this._inPlaceW === this._placement.w &&
            this._inPlaceH === this._placement.h;
        this._inputRectCount = 0;

        if (isNumber && numberWindow) {
            var digits = numberWindow._maxDigits || 1;
            width = Math.max(220, digits * 44 + 116);
            height = 92;
            rect = this._inputPanelRect(width, height);
            if (sigCommon && this._inKind === 'number' &&
                    this._inDigits === digits &&
                    this._inNumber === (numberWindow._number || 0) &&
                    this._inIndex === numberWindow.index() &&
                    this._inputSprite.bitmap &&
                    this._inputSprite.bitmap.width === width &&
                    this._inputSprite.bitmap.height === height) {
                return;
            }
            this._inKind = 'number';
            this._inDigits = digits;
            this._inNumber = numberWindow._number || 0;
            this._inIndex = numberWindow.index();
            bmp = this._inputSprite.bitmap;
            if (!bmp || bmp.width !== width || bmp.height !== height) {
                bmp = new Bitmap(width, height);
            } else {
                bmp.clear();
            }
            ctx = bmp._context;
            ctx.save();
            var lift = Math.round(Math.sin(DC.motion.clamp01(this._inputAnimFrame / DC.motion.STANDARD) * Math.PI / 2) * 2);
            ctx.translate(0, -lift);
            this._drawPaper(ctx, 0, 0, width, height, false);
            ctx.strokeStyle = '#262b44';
            ctx.lineWidth = 2;
            ctx.strokeRect(1, 1, width - 2, height - 2);
            ctx.font = '15px GameFont, sans-serif';
            ctx.fillStyle = '#262b44';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.fillText('Number', 14, 18);
            var value = String(numberWindow._number || 0);
            while (value.length < digits) value = '0' + value;
            for (var i = 0; i < digits; i++) {
                var dx = 14 + i * 44;
                var selected = numberWindow.index() === i;
                var hover = this._inputHoverIndex === i;
                var pressed = this._inputPressedIndex === i;
                var dy = 34 + (pressed ? 2 : (hover ? -1 : 0));
                ctx.fillStyle = selected ? 'rgba(38,43,68,0.10)' : '#f4f4f4';
                ctx.fillRect(dx, dy, 38, 42);
                ctx.strokeStyle = '#262b44';
                ctx.lineWidth = selected ? 3 : 2;
                ctx.strokeRect(dx, dy, 38, 42);
                ctx.font = '24px GameFont, sans-serif';
                ctx.fillStyle = '#262b44';
                ctx.textAlign = 'center';
                ctx.fillText(value.charAt(i), dx + 19, dy + 22);
                if (selected) {
                    ctx.beginPath();
                    ctx.moveTo(dx + 13, dy - 7);
                    ctx.lineTo(dx + 25, dy - 7);
                    ctx.lineTo(dx + 19, dy - 1);
                    ctx.closePath();
                    ctx.fill();
                    ctx.beginPath();
                    ctx.moveTo(dx + 13, dy + 49);
                    ctx.lineTo(dx + 25, dy + 49);
                    ctx.lineTo(dx + 19, dy + 43);
                    ctx.closePath();
                    ctx.fill();
                }
                this._pushInputRect(rect.x + dx, rect.y + dy,
                    38, 42, i, 'digit');
            }
            var buttons = INPUT_PANEL_BUTTONS;
            // Minus/plus stack at left of OK; OK occupies the right column.
            for (var b = 0; b < buttons.length; b++) {
                var bx = b === 2 ? width - 54 : width - 92;
                var by = buttons[b].y;
                var bw = b === 2 ? 40 : 32;
                var bh = b === 2 ? 56 : 26;
                var bIndex = 100 + b;
                var bHover = this._inputHoverIndex === bIndex;
                var bPressed = this._inputPressedIndex === bIndex;
                by += bPressed ? 2 : (bHover ? -1 : 0);
                ctx.fillStyle = bHover ? 'rgba(38,43,68,0.08)' : '#f4f4f4';
                ctx.fillRect(bx, by, bw, bh);
                ctx.strokeStyle = '#262b44';
                ctx.lineWidth = 2;
                ctx.strokeRect(bx, by, bw, bh);
                ctx.font = b === 2 ? '16px GameFont, sans-serif' : '20px GameFont, sans-serif';
                ctx.fillStyle = '#262b44';
                ctx.textAlign = 'center';
                ctx.fillText(buttons[b].label, bx + bw / 2, by + bh / 2);
                this._pushInputRect(rect.x + bx, rect.y + by,
                    bw, bh, bIndex, buttons[b].action);
            }
            ctx.restore();
        } else if (itemWindow) {
            var data = itemWindow._data || [];
            var rows = Math.max(1, Math.min(6, data.length || 1));
            width = 380;
            height = rows * 38 + 44;
            rect = this._inputPanelRect(width, height);
            if (!this._inputIconSet) {
                this._inputIconSet = ImageManager.loadSystem('IconSet');
            }
            var iconReady = bitmapReady(this._inputIconSet);
            var topIndex0 = itemWindow.topRow ?
                itemWindow.topRow() *
                    (itemWindow.maxCols ? itemWindow.maxCols() : 1) : 0;
            if (!this._inItems) {
                this._inItems = [];
                this._inCounts = [];
            }
            var itemsSame = sigCommon && this._inKind === 'item' &&
                this._inRows === rows &&
                this._inTopIndex === topIndex0 &&
                this._inIndex === itemWindow.index() &&
                this._inIconReady === iconReady &&
                this._inputSprite.bitmap &&
                this._inputSprite.bitmap.width === width &&
                this._inputSprite.bitmap.height === height;
            for (var ri = 0; ri < rows; ri++) {
                var rowItem = data[topIndex0 + ri] || null;
                var rowCount = rowItem && $gameParty &&
                    $gameParty.numItems ?
                    $gameParty.numItems(rowItem) : '';
                if (this._inItems[ri] !== rowItem ||
                        this._inCounts[ri] !== rowCount) {
                    itemsSame = false;
                }
                this._inItems[ri] = rowItem;
                this._inCounts[ri] = rowCount;
            }
            if (itemsSame) return;
            this._inKind = 'item';
            this._inRows = rows;
            this._inTopIndex = topIndex0;
            this._inIndex = itemWindow.index();
            this._inIconReady = iconReady;
            bmp = this._inputSprite.bitmap;
            if (!bmp || bmp.width !== width || bmp.height !== height) {
                bmp = new Bitmap(width, height);
            } else {
                bmp.clear();
            }
            ctx = bmp._context;
            ctx.save();
            this._drawPaper(ctx, 0, 0, width, height, false);
            ctx.strokeStyle = '#262b44';
            ctx.lineWidth = 2;
            ctx.strokeRect(1, 1, width - 2, height - 2);
            ctx.font = '15px GameFont, sans-serif';
            ctx.fillStyle = '#262b44';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.fillText('Select item', 14, 18);
            ctx.textAlign = 'right';
            ctx.fillText('Esc: none', width - 14, 18);
            var iconSet = this._inputIconSet;
            var topIndex = topIndex0;
            for (var r = 0; r < rows; r++) {
                var dataIndex = topIndex + r;
                var item = data[dataIndex];
                var rowY = 34 + r * 38;
                var isSelected = itemWindow.index() === dataIndex;
                var isHover = this._inputHoverIndex === dataIndex;
                var isPressed = this._inputPressedIndex === dataIndex;
                var drawY = rowY + (isPressed ? 2 : (isHover ? -1 : 0));
                if (isSelected || isHover) {
                    ctx.fillStyle = isSelected ? 'rgba(38,43,68,0.10)' : 'rgba(38,43,68,0.05)';
                    ctx.fillRect(8, drawY, width - 16, 34);
                    ctx.strokeStyle = '#262b44';
                    ctx.lineWidth = isSelected ? 2 : 1;
                    ctx.strokeRect(8, drawY, width - 16, 34);
                }
                if (item) {
                    if (item.iconIndex > 0 && bitmapReady(iconSet)) {
                        var sx = (item.iconIndex % 16) * 32;
                        var sy = Math.floor(item.iconIndex / 16) * 32;
                        bmp.blt(iconSet, sx, sy, 32, 32, 16, drawY + 3, 28, 28);
                    }
                    ctx.font = '17px GameFont, sans-serif';
                    ctx.fillStyle = '#262b44';
                    ctx.textAlign = 'left';
                    var itemName = DC.text.truncate(item.name || '', 17, width - 110);
                    ctx.fillText(itemName, 54, drawY + 18);
                    ctx.textAlign = 'right';
                    ctx.fillText(String(this._inCounts[r]),
                        width - 18, drawY + 18);
                } else if (r === 0) {
                    ctx.font = '17px GameFont, sans-serif';
                    ctx.fillStyle = 'rgba(38,43,68,0.45)';
                    ctx.textAlign = 'left';
                    ctx.fillText('No items', 16, drawY + 18);
                }
                this._pushInputRect(rect.x + 8, rect.y + rowY,
                    width - 16, 34, dataIndex, 'item');
            }
            ctx.restore();
        } else {
            this._inputSprite.visible = false;
            return;
        }

        bmp._setDirty();
        this._inputSprite.bitmap = bmp;
        this._inputSprite.setFrame(0, 0, width, height);
        this._inputSprite.x = rect.x;
        this._inputSprite.y = rect.y;
        this._inputSprite.visible = true;
        this._inputRects.length = this._inputRectCount;
        this._inHover = this._inputHoverIndex;
        this._inPressed = this._inputPressedIndex;
        this._inAnim = this._inputAnimFrame;
        this._inPaperReady = paperReady;
        this._inPlaceX = this._placement.x;
        this._inPlaceY = this._placement.y;
        this._inPlaceW = this._placement.w;
        this._inPlaceH = this._placement.h;
    };

    Sprite_FloatingDialogue.prototype._pushInputRect =
            function(x, y, w, h, index, action) {
        var rect = this._inputRects[this._inputRectCount];
        if (!rect) {
            rect = { x: 0, y: 0, w: 0, h: 0, index: 0, action: '' };
            this._inputRects[this._inputRectCount] = rect;
        }
        rect.x = x; rect.y = y; rect.w = w; rect.h = h;
        rect.index = index; rect.action = action;
        this._inputRectCount++;
    };

    Sprite_FloatingDialogue.prototype._updateInputPanelMouse = function(mouseX, mouseY) {
        var hover = -1;
        for (var i = 0; i < this._inputRects.length; i++) {
            if (this._rectHovered(this._inputRects[i], mouseX, mouseY)) {
                hover = this._inputRects[i].index;
                break;
            }
        }
        if (hover !== this._inputHoverIndex) {
            this._inputHoverIndex = hover;
            this._redrawInputPanel();
        }
        if (!TouchInput.isTriggered() || hover < 0) return;
        var rect = null;
        for (var j = 0; j < this._inputRects.length; j++) {
            if (this._inputRects[j].index === hover) rect = this._inputRects[j];
        }
        if (!rect || !this._scene._messageWindow) return;
        this._inputPressedIndex = hover;
        this._redrawInputPanel();
        var self = this;
        setTimeout(function() {
            self._inputPressedIndex = -1;
            if (self._state === 'input') self._redrawInputPanel();
        }, 90);
        var numberWindow = this._scene._messageWindow._numberWindow;
        var itemWindow = this._scene._messageWindow._itemWindow;
        if (rect.action === 'digit' && numberWindow) {
            numberWindow.select(rect.index);
            DC.audio.cursor();
        } else if (rect.action === 'up' && numberWindow) {
            numberWindow.changeDigit(true);
        } else if (rect.action === 'down' && numberWindow) {
            numberWindow.changeDigit(false);
        } else if (rect.action === 'ok' && numberWindow) {
            numberWindow.processOk();
            this._inputSprite.visible = false;
        } else if (rect.action === 'item' && itemWindow) {
            if (itemWindow.index() === rect.index) {
                itemWindow.processOk();
                this._inputSprite.visible = false;
            } else {
                itemWindow.select(rect.index);
                DC.audio.cursor();
            }
        }
        if (this._state === 'input') this._redrawInputPanel();
    };

    Sprite_FloatingDialogue.prototype._startStockInput = function() {
        if (this._inputStarted) return;
        this._inputStarted = true;
        var scene = this._scene;
        if (!scene._messageWindow) {
            scene._messageWindow = new Window_Message();
            scene.addChild(scene._messageWindow);
            scene._messageWindow.subWindows().forEach(function(window) {
                scene.addChild(window);
            });
        }
        scene._messageWindow.x = this._placement.x;
        scene._messageWindow.y = this._placement.y;
        scene._messageWindow.width = this._placement.w;
        scene._messageWindow.height = this._placement.h;
        scene._messageWindow.visible = false;
        scene._messageWindow.openness = 255;
        scene._messageWindow.startInput();
        if (scene._messageWindow._numberWindow) {
            scene._messageWindow._numberWindow.visible = false;
            if (scene._messageWindow._numberWindow._buttons) {
                scene._messageWindow._numberWindow._buttons.forEach(function(button) {
                    button.visible = false;
                });
            }
        }
        if (scene._messageWindow._itemWindow) {
            scene._messageWindow._itemWindow.visible = false;
        }
        this._inputAnimFrame = 0;
        this._inputHoverIndex = -1;
        this._inputPressedIndex = -1;
        this._redrawInputPanel();
    };

    Sprite_FloatingDialogue.prototype._selectChoice = function(index) {
        var choices = this._choiceData();
        if (!choices[index] || choices[index].disabled) {
            DC.audio.buzzer();
            return;
        }
        addBacklog({ name: 'Choice', eventName: this._eventName || '', text: choices[index].text, style: 'choice', speaker: '', messageId: this._messageId, choice: true });
        DC.audio.confirm();
        $gameMessage.onChoice(index);
        this._choiceSprite.visible = false;
        this._terminateMessage();
    };

    Sprite_FloatingDialogue.prototype._cancelChoice = function() {
        var cancelType = $gameMessage.choiceCancelType();
        if (cancelType === -1) {
            DC.audio.buzzer();
            return;
        }
        DC.audio.cancel();
        $gameMessage.onChoice(cancelType);
        this._choiceSprite.visible = false;
        this._terminateMessage();
    };

    Sprite_FloatingDialogue.prototype._moveChoice = function(delta) {
        var choices = this._choiceData();
        if (choices.length === 0) return;
        var next = this._choiceIndex;
        for (var i = 0; i < choices.length; i++) {
            next = (next + delta + choices.length) % choices.length;
            if (!choices[next].disabled) break;
        }
        if (next !== this._choiceIndex) {
            this._choiceIndex = next;
            DC.audio.cursor();
            this._redrawChoices();
        }
    };

    Sprite_FloatingDialogue.prototype._updateTransition = function() {
        var tr = this._transition;
        if (!tr) return false;
        tr.frame++;
        var t = DC.motion.clamp01(tr.frame / tr.frames);
        var eased = this._state === 'closing' ? easeInCubic(t) : easeOutCubic(t);
        this._card.x = Math.round(DC.motion.lerp(tr.fromX, tr.toX, eased));
        this._card.y = Math.round(DC.motion.lerp(tr.fromY, tr.toY, eased));
        if (tr.type === 'open') {
            var scale = DC.motion.lerp(OPEN_SCALE_FROM, 1, eased) + Math.sin(t * Math.PI) * 0.025 * eased;
            this._card.scale.x = scale;
            this._card.scale.y = scale;
            this._card.opacity = Math.round(255 * eased);
        } else if (tr.type === 'travel') {
            var pulse = 1 - Math.sin(t * Math.PI) * 0.08;
            this._card.scale.x = pulse;
            this._card.scale.y = pulse;
            this._card.opacity = 255;
        } else if (tr.type === 'fade') {
            var fadeScale = t < 0.5
                ? DC.motion.lerp(1, OPEN_SCALE_FROM, easeInCubic(t * 2))
                : DC.motion.lerp(OPEN_SCALE_FROM, 1, easeOutCubic((t - 0.5) * 2));
            this._card.scale.x = fadeScale;
            this._card.scale.y = fadeScale;
            this._card.opacity = Math.round(255 * (t < 0.5 ? 1 - t * 2 : (t - 0.5) * 2));
        } else if (tr.type === 'close') {
            var closeScale = DC.motion.lerp(1, OPEN_SCALE_FROM, eased);
            this._card.scale.x = closeScale;
            this._card.scale.y = closeScale;
            this._card.opacity = Math.round(255 * (1 - eased));
        }
        if (t >= 1) {
            var wasClosing = this._state === 'closing';
            this._transition = null;
            if (wasClosing) {
                this._state = 'hidden';
                this._card.visible = false;
                this._autoButton.visible = false;
                this._choiceSprite.visible = false;
                this._inputSprite.visible = false;
                this._placement = null;
                this._signature = '';
            } else {
                this._card.x = tr.toX;
                this._card.y = tr.toY;
                this._card.scale.x = 1;
                this._card.scale.y = 1;
                this._card.opacity = 255;
                this._state = this._typingDone() ? 'waiting' : 'typing';
            }
            this._redrawAll();
        }
        return true;
    };

    Sprite_FloatingDialogue.prototype.close = function() {
        if (this._state === 'hidden' || this._state === 'closing') return;
        var placement = this._placement;
        this._state = 'closing';
        this._choiceSprite.visible = false;
        this._inputSprite.visible = false;
        this._transition = {
            type: 'close',
            frame: 0,
            frames: setting('reduceMotion') ? 1 : CLOSE_FRAMES,
            fromX: this._card.x,
            fromY: this._card.y,
            fromW: placement ? placement.w : this._cardW,
            fromH: placement ? placement.h : this._cardH,
            toX: this._card.x,
            toY: this._card.y + 8,
            toW: placement ? placement.w : this._cardW,
            toH: placement ? placement.h : this._cardH
        };
        playSe(CLOSE_SE, CLOSE_SE_VOLUME);
    };

    Sprite_FloatingDialogue.prototype._nextVisibleItem = function() {
        var items = this._pageItems();
        var visible = 0;
        for (var i = 0; i < items.length; i++) {
            if (items[i].type === 'control') continue;
            if (visible === this._revealedChars) return items[i];
            visible++;
        }
        return null;
    };

    Sprite_FloatingDialogue.prototype._updateTypewriter = function() {
        if (this._state !== 'typing') return;
        var revealedBefore = this._revealedChars;
        var pauseBefore = this._pauseForInput;
        this._processControlsAtReveal(false);
        if (this._pauseForInput) {
            this._redrawCard();
            return;
        }
        if (this._waitTimer > 0 && !this._isFastForwarding()) {
            this._waitTimer--;
            return;
        }
        if (this._isFastForwarding()) {
            this._revealedChars = Math.min(this._currentPageVisibleCount(),
                this._revealedChars + 10);
            this._processControlsAtReveal(true);
            this._waitTimer = 0;
            this._pauseForInput = false;
        } else {
            if (this._typeTimer > 0) {
                this._typeTimer--;
                return;
            }
            var item = this._nextVisibleItem();
            if (item) {
                this._revealedChars++;
                this._playVoiceBlip(item);
                this._processControlsAtReveal(false);
                var delay = item.instant ? 0 :
                    Math.max(1, Math.round(CHAR_DELAY_FRAMES / ((item.speed || 1) * setting('textSpeed'))));
                if (item.type === 'char') {
                    if (item.text === '.') delay += PERIOD_PAUSE_FRAMES;
                    else if (item.text === ',') delay += COMMA_PAUSE_FRAMES;
                }
                this._typeTimer = delay;
                if (item.instant) {
                    var next = this._nextVisibleItem();
                    while (next && next.instant && !this._pauseForInput && this._waitTimer <= 0) {
                        this._revealedChars++;
                        this._processControlsAtReveal(false);
                        next = this._nextVisibleItem();
                    }
                }
            }
        }
        var doneNow = this._typingDone() && !this._pauseForInput;
        if (doneNow) {
            this._state = 'waiting';
            this._autoTimer = 0;
        }
        // C4: redraw only when reveal/pause/state changed.
        // Animated styles (thought/shake/wave/pause prompt) are
        // redrawn by update()'s effect pass, which now skips
        // frames already redrawn here.
        if (this._revealedChars !== revealedBefore ||
                this._pauseForInput !== pauseBefore || doneNow) {
            this._redrawCard();
        }
    };

    // Hover test: DoctrineCore.pointer.inRect when the pointer is the
    // position source; inclusive TouchInput fallback before any
    // mousemove (touch tap selection must keep working).
    Sprite_FloatingDialogue.prototype._rectHovered = function(rect, mouseX, mouseY) {
        if (this._pointerActive) {
            return DC.pointer.inRect(rect.x, rect.y, rect.w, rect.h);
        }
        return mouseX >= rect.x && mouseX <= rect.x + rect.w &&
            mouseY >= rect.y && mouseY <= rect.y + rect.h;
    };

    Sprite_FloatingDialogue.prototype._updateInput = function() {
        this._inputConsumed = false;
        var pointerX = DC.pointer.x();
        var pointerY = DC.pointer.y();
        this._pointerActive = pointerX >= 0 && pointerY >= 0;
        var mouseX = pointerX >= 0 ? pointerX : (TouchInput.x || 0);
        var mouseY = pointerY >= 0 ? pointerY : (TouchInput.y || 0);
        var autoHover = this._autoButton.visible &&
            (this._pointerActive ?
                DC.pointer.inRect(this._autoButton.x,
                    this._autoButton.y, 76, 38) :
                mouseX >= this._autoButton.x &&
                    mouseX <= this._autoButton.x + 76 &&
                    mouseY >= this._autoButton.y &&
                    mouseY <= this._autoButton.y + 38);
        this._redrawAutoButton(autoHover, autoHover && TouchInput.isPressed());
        if (autoHover && TouchInput.isTriggered()) {
            setAutoMode(FD.autoMode === 'off' ? 'auto' :
                (FD.autoMode === 'auto' ? 'skip-read' : 'off'));
            this._autoTimer = 0;
            DC.audio.cursor();
            this._redrawAutoButton(true, true);
            this._inputConsumed = true;
            return;
        }

        if (this._backlogOpen) {
            var scrollDelta = 0;
            if (Input.isRepeated('up')) scrollDelta += 1;
            if (Input.isRepeated('down')) scrollDelta -= 1;
            if (Input.isTriggered('pageup')) scrollDelta += 10;
            if (Input.isTriggered('pagedown')) scrollDelta -= 10;
            if (FD.wheelDelta) {
                scrollDelta += FD.wheelDelta < 0 ? 3 : -3;
                FD.wheelDelta = 0;
            }
            if (scrollDelta !== 0) {
                this._backlogScroll = Math.max(0, (this._backlogScroll || 0) + scrollDelta);
                DC.audio.cursor();
                this._redrawBacklog();
                return;
            }
            if (Input.isTriggered('cancel') || Input.isTriggered('escape') || Input.isTriggered('ok') || TouchInput.isTriggered()) {
                this._backlogOpen = false;
                this._backlogSprite.visible = false;
                DC.audio.cancel();
                this._redrawAll();
            }
            return;
        }

        if (this._pendingChoice) {
            this._pendingChoice.frames--;
            if (this._pendingChoice.frames <= 0) {
                var pendingIndex = this._pendingChoice.index;
                this._pendingChoice = null;
                this._choicePressedIndex = -1;
                this._selectChoice(pendingIndex);
            }
            return;
        }

        if (this._state === 'choice') {
            if (Input.isRepeated('up')) this._moveChoice(-1);
            else if (Input.isRepeated('down')) this._moveChoice(1);
            var hoverIndex = -1;
            for (var i = 0; i < this._choiceRects.length; i++) {
                if (this._rectHovered(this._choiceRects[i], mouseX, mouseY)) hoverIndex = i;
            }
            if (hoverIndex !== this._choiceHoverIndex) {
                this._choiceHoverIndex = hoverIndex;
                this._redrawChoices();
            }
            if (hoverIndex >= 0) {
                if (this._choiceIndex !== hoverIndex && !this._choiceData()[hoverIndex].disabled) {
                    this._choiceIndex = hoverIndex;
                    DC.audio.cursor();
                    this._redrawChoices();
                }
                if (TouchInput.isTriggered()) {
                    if (this._choiceData()[hoverIndex].disabled) {
                        DC.audio.buzzer();
                    } else {
                        this._choicePressedIndex = hoverIndex;
                        this._pendingChoice = { index: hoverIndex, frames: 5 };
                        this._redrawChoices();
                    }
                    return;
                }
            }
            if (Input.isTriggered('ok')) this._selectChoice(this._choiceIndex);
            else if (Input.isTriggered('cancel') || Input.isTriggered('escape') || TouchInput.isCancelled()) this._cancelChoice();
            return;
        }

        if (this._state === 'input') {
            this._inputAnimFrame = Math.min(DC.motion.STANDARD, (this._inputAnimFrame || 0) + 1);
            this._updateInputPanelMouse(mouseX, mouseY);
            if (this._state === 'input') this._redrawInputPanel();
            return;
        }

        if (this._state !== 'typing' && this._state !== 'waiting') return;
        if (this._waitFrames > 0) {
            this._waitFrames--;
            return;
        }
        if (Input.isTriggered('cancel') || Input.isTriggered('escape') || TouchInput.isCancelled()) {
            this._backlogOpen = true;
            this._backlogScroll = 0;
            DC.audio.cursor();
            this._redrawBacklog();
            this._redrawCard();
            return;
        }
        if (Input.isTriggered('ok') || TouchInput.isTriggered()) {
            if (this._pauseForInput) {
                this._pauseForInput = false;
                this._typeTimer = 0;
                DC.audio.cursor();
                this._redrawCard();
            } else if (this._state === 'typing') {
                this._completePage();
                this._redrawCard();
            } else {
                this._advance();
            }
            return;
        }
        var autoFrames = this._autoAdvanceFrames != null ? this._autoAdvanceFrames :
            (FD.autoMode === 'auto' ? setting('autoDelay') :
            (this._isFastForwarding() ? 6 : null));
        if (autoFrames != null && this._state === 'waiting') {
            this._autoTimer++;
            if (this._autoTimer > autoFrames) {
                this._autoTimer = 0;
                this._advance();
            }
        }
    };

    Sprite_FloatingDialogue.prototype._drawBark = function(item, lines, width, height, side, tailX) {
        var bmp = new Bitmap(width + 40, height + 40);
        var ctx = bmp._context;
        var border = (item.style === 'whisper' ? 3 : 4) +
            (setting('strongOutline') ? 2 : 0);
        var radius = item.style === 'action' ? 4 : 14;
        var x0 = border / 2;
        var y0 = border / 2;
        var x1 = width - border / 2;
        var y1 = height - border / 2;
        var half = 9;
        var tipX = clamp(tailX, radius + half + 2, width - radius - half - 2);
        var tipY = side === 'above' ? height + 16 : -16;
        ctx.save();
        ctx.translate(20, 20);
        ctx.beginPath();
        ctx.moveTo(x0 + radius, y0);
        if (side === 'below') {
            ctx.lineTo(tipX - half, y0);
            ctx.lineTo(tipX, tipY);
            ctx.lineTo(tipX + half, y0);
        }
        ctx.lineTo(x1 - radius, y0);
        ctx.quadraticCurveTo(x1, y0, x1, y0 + radius);
        ctx.lineTo(x1, y1 - radius);
        ctx.quadraticCurveTo(x1, y1, x1 - radius, y1);
        if (side === 'above') {
            ctx.lineTo(tipX + half, y1);
            ctx.lineTo(tipX, tipY);
            ctx.lineTo(tipX - half, y1);
        }
        ctx.lineTo(x0 + radius, y1);
        ctx.quadraticCurveTo(x0, y1, x0, y1 - radius);
        ctx.lineTo(x0, y0 + radius);
        ctx.quadraticCurveTo(x0, y0, x0 + radius, y0);
        ctx.closePath();
        ctx.fillStyle = '#f4f4f4';
        ctx.fill();
        ctx.strokeStyle = item.accent || '#262b44';
        ctx.lineWidth = border;
        ctx.lineJoin = 'round';
        ctx.stroke();
        var textY = 8;
        if (item.showNameplate && item.nameplateText) {
            ctx.font = '13px GameFont, sans-serif';
            ctx.fillStyle = '#262b44';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'top';
            ctx.fillText(item.nameplateText, 12, textY);
            textY += 18;
        }
        ctx.font = '15px GameFont, sans-serif';
        ctx.fillStyle = '#262b44';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        lines.forEach(function(line, index) {
            ctx.fillText(line, 12, textY + index * 20);
        });
        ctx.restore();
        bmp._setDirty();
        return bmp;
    };

    Sprite_FloatingDialogue.prototype._spawnBark = function(item) {
        var resolved = resolveSpeaker(this._scene, { speaker: item.speaker, name: '' }, null);
        if (!resolved.anchor) return false;
        item.showNameplate = !!setting('forceNameplate') || item.nameplate === true ||
            (typeof item.nameplate === 'string' && item.nameplate.trim().length > 0);
        item.nameplateText = item.nameplateText ||
            (typeof item.nameplate === 'string' ? item.nameplate : '') || resolved.name || '';
        if (item.nameplate === false && !setting('forceNameplate')) item.showNameplate = false;
        var lines = wrapLine(item.text, 24).slice(0, 3);
        var longest = 0;
        lines.forEach(function(line) {
            longest = Math.max(longest, DC.text.width(line, 15));
        });
        if (item.showNameplate) {
            longest = Math.max(longest, DC.text.width(item.nameplateText, 15));
        }
        var width = Math.round(clamp(longest + 28, 150, 330));
        var height = lines.length * 20 + 18 + (item.showNameplate ? 18 : 0);
        var anchor = resolved.anchor;
        var candidates = [
            { side: 'above', x: anchor.x - width / 2, y: anchor.headY - height - 22 },
            { side: 'below', x: anchor.x - width / 2, y: anchor.feetY + 22 },
            { side: 'above', x: anchor.x - width / 2, y: anchor.headY - height - 82 },
            { side: 'below', x: anchor.x - width / 2, y: anchor.feetY + 82 }
        ];
        var obstacles = [{ x: SCREEN_W - 92, y: 42, w: 86, h: 48 }];
        if (this._placement && this._card.visible) obstacles.push(this._placement);
        this._barks.forEach(function(bark) { obstacles.push(bark.rect); });
        var best = null;
        var bestScore = Infinity;
        candidates.forEach(function(candidate, index) {
            var rect = {
                x: Math.round(clamp(candidate.x, SCREEN_MARGIN, SCREEN_W - SCREEN_MARGIN - width)),
                y: Math.round(clamp(candidate.y, SCREEN_MARGIN, SCREEN_H - SCREEN_MARGIN - height)),
                w: width,
                h: height,
                side: candidate.side
            };
            var score = index * 100;
            obstacles.forEach(function(obstacle) {
                score += rectOverlapArea(rect, obstacle) / 20;
            });
            if (score < bestScore) {
                bestScore = score;
                best = rect;
            }
        });
        var tailX = clamp(anchor.x - best.x, 24, width - 24);
        var sprite = new Sprite(this._drawBark(item, lines, width, height, best.side, tailX));
        sprite.x = best.x - 20;
        sprite.y = best.y - 20;
        sprite._fdOwned = true;
        sprite.opacity = setting('reduceMotion') ? 255 : 0;
        this.addChild(sprite);
        this._barks.push({
            item: item,
            sprite: sprite,
            rect: best,
            timer: item.duration,
            age: 0
        });
        return true;
    };

    Sprite_FloatingDialogue.prototype._updateBarks = function() {
        while (this._barks.length < 3 && FD.barkQueue.length > 0) {
            var item = FD.barkQueue.shift();
            if (!this._spawnBark(item)) continue;
        }
        var reduceMotion = setting('reduceMotion');
        for (var i = this._barks.length - 1; i >= 0; i--) {
            var bark = this._barks[i];
            bark.age++;
            bark.timer--;
            if (reduceMotion) {
                bark.sprite.opacity = 255;
            } else if (bark.age < 12) {
                bark.sprite.opacity = Math.round(255 * bark.age / 12);
            } else if (bark.timer < 12) {
                bark.sprite.opacity = Math.round(255 * Math.max(0, bark.timer) / 12);
            } else {
                bark.sprite.opacity = 255;
            }
            if (bark.timer <= 0) {
                this.removeChild(bark.sprite);
                this._barks.splice(i, 1);
            }
        }
    };

    Sprite_FloatingDialogue.prototype._updateToast = function() {
        if (this._toastTimer > 0) {
            this._toastTimer--;
            this._toastSprite.opacity = this._toastTimer < 20
                ? Math.round(255 * this._toastTimer / 20) : 255;
            if (this._toastTimer === 0) this._toastSprite.visible = false;
            return;
        }
        if (FD.toastQueue.length > 0) {
            var text = FD.toastQueue.shift();
            this._redrawToast(text);
            this._toastSprite.visible = true;
            this._toastSprite.opacity = 255;
            this._toastTimer = 180;
        }
    };

    Sprite_FloatingDialogue.prototype._updateLetterbox = function() {
        var target = FD.cutscene ? 1 : 0;
        // C3: settled letterbox writes nothing.
        if (this._letterboxProgress === target) {
            var settledTopY = target ? 0 : -54;
            var settledBottomY = target ? SCREEN_H - 54 : SCREEN_H;
            var settledVisible = target > 0;
            if (this._letterboxTop.y === settledTopY &&
                    this._letterboxBottom.y === settledBottomY &&
                    this._letterboxTop.visible === settledVisible &&
                    this._letterboxBottom.visible === settledVisible) {
                return;
            }
        }
        if (this._letterboxProgress < target) {
            this._letterboxProgress = setting('reduceMotion') ? target : Math.min(target, this._letterboxProgress + 1 / DC.motion.STANDARD);
        } else if (this._letterboxProgress > target) {
            this._letterboxProgress = setting('reduceMotion') ? target : Math.max(target, this._letterboxProgress - 1 / DC.motion.STANDARD);
        }
        var eased = easeOutCubic(this._letterboxProgress);
        this._letterboxTop.y = Math.round(DC.motion.lerp(-54, 0, eased));
        this._letterboxBottom.y = Math.round(DC.motion.lerp(SCREEN_H, SCREEN_H - 54, eased));
        this._letterboxTop.visible = this._letterboxProgress > 0;
        this._letterboxBottom.visible = this._letterboxProgress > 0;
    };

    Sprite_FloatingDialogue.prototype.update = function() {
        // C1: owned children are plain sprites; skip core
        // forEach recursion over the whole subtree per frame.
        var kids = this.children;
        for (var ki = 0; ki < kids.length; ki++) {
            if (!kids[ki]._fdOwned && kids[ki].update) {
                kids[ki].update();
            }
        }
        this._cardRedrawnThisUpdate = false;
        this._updateLetterbox();
        this._updateToast();
        this._updateBarks();
        this._updateCutsceneStaging();
        this._updateCutsceneCamera();
        if (this._state === 'hidden') {
            // Backlog opened with no active message must still close.
            if (this._backlogOpen) this._updateInput();
            return;
        }
        this._updateTransition();
        if (this._state === 'opening' || this._state === 'closing') {
            if (this._backlogOpen) this._updateInput();
            return;
        }
        this._effectFrame = (this._effectFrame || 0) + 1;
        this._updateTypewriter();
        this._updateInput();
        if (!this._cardRedrawnThisUpdate &&
                (this._state === 'typing' || this._state === 'waiting') &&
                ((this._style === 'thought' && !setting('reduceMotion')) || (Graphics.frameCount || 0) < (this._shakeUntilFrame || 0) ||
                (Graphics.frameCount || 0) < (this._waveUntilFrame || 0) || this._pauseForInput)) {
            this._redrawCard();
        }
        if (this._state === 'input' && !$gameMessage.isNumberInput() && !$gameMessage.isItemChoice()) {
            this._inputSprite.visible = false;
        }
    };

    var dialogueWindowskin = null;
    function makeDialogueWindowskin() {
        if (dialogueWindowskin) return dialogueWindowskin;
        var bmp = new Bitmap(192, 192);
        var ctx = bmp._context;
        ctx.clearRect(0, 0, 192, 192);
        ctx.fillStyle = '#f4f4f4';
        ctx.fillRect(0, 0, 96, 192);
        // Frame region.
        ctx.strokeStyle = '#262b44';
        ctx.lineWidth = 3;
        ctx.strokeRect(97.5, 1.5, 93, 93);
        // Cursor region.
        ctx.fillStyle = 'rgba(38,43,68,0.10)';
        ctx.fillRect(96, 96, 48, 48);
        ctx.strokeStyle = '#262b44';
        ctx.lineWidth = 2;
        ctx.strokeRect(97, 97, 46, 46);
        ctx.fillStyle = '#f4f4f4';
        ctx.fillRect(99, 3, 90, 90);
        ctx.strokeStyle = '#262b44';
        ctx.lineWidth = 3;
        ctx.strokeRect(97.5, 1.5, 93, 93);
        // Text palette: normal/system colors black, semantic colors retained.
        for (var i = 0; i < 32; i++) {
            ctx.fillStyle = TEXT_COLORS[i] || '#262b44';
            ctx.fillRect(96 + (i % 8) * 12, 144 + Math.floor(i / 8) * 12, 12, 12);
        }
        bmp._setDirty();
        dialogueWindowskin = bmp;
        return bmp;
    }

    function applyDialogueWindowStyle(window) {
        if (!window) return;
        window.windowskin = makeDialogueWindowskin();
        window.opacity = 255;
        window.backOpacity = 255;
        window.contentsOpacity = 255;
        if (window._downArrowSprite) window._downArrowSprite.visible = false;
        if (window._upArrowSprite) window._upArrowSprite.visible = false;
        if (window._windowPauseSignSprite) window._windowPauseSignSprite.visible = false;
        if (window.refresh) window.refresh();
    }

    if (window.Scene_Name) {
        var _FD_Scene_Name_create = Scene_Name.prototype.create;
        Scene_Name.prototype.create = function() {
            if (_FD_Scene_Name_create) _FD_Scene_Name_create.call(this);
            applyDialogueWindowStyle(this._editWindow);
            applyDialogueWindowStyle(this._inputWindow);
        };
    }
    if (window.Window_NameEdit) {
        // Deliberate layout replacement (not wrappers): name entry is
        // centered at dialogue font sizes; stock layout is not called.
        Window_NameEdit.prototype.left = function() {
            var nameWidth = (this._maxLength + 1) * this.charWidth();
            return Math.max(0, (this.contentsWidth() - nameWidth) / 2);
        };
        Window_NameEdit.prototype.refresh = function() {
            this.contents.clear();
            this.resetTextColor();
            this.contents.fontSize = 20;
            this.drawText('Name', 0, 0, this.contentsWidth(), 'center');
            this.contents.fontSize = 28;
            for (var i = 0; i < this._maxLength; i++) {
                this.drawUnderline(i);
            }
            for (var j = 0; j < this._name.length; j++) {
                this.drawChar(j);
            }
            var rect = this.itemRect(this._index);
            this.setCursorRect(rect.x, rect.y, rect.width, rect.height);
        };
    }

    function attachFloatingDialogue(scene) {
        if (!scene) return null;
        installDialogueListeners();
        if (!scene._floatingDialogue) {
            scene._floatingDialogue = new Sprite_FloatingDialogue(scene);
            scene.addChild(scene._floatingDialogue);
        }
        return scene._floatingDialogue;
    }

    function hideMessageSubWindow(sub) {
        if (sub && (sub.visible || sub.openness > 0 ||
                sub._opening || sub.active)) {
            sub.deactivate();
            sub.close();
            sub.visible = false;
        }
    }

    function updateFloatingDialogue(scene) {
        var dialogue = attachFloatingDialogue(scene);
        if (!dialogue) return;
        if ($gameMessage.scrollMode()) {
            if (dialogue.isShowing()) dialogue.close();
            return;
        }
        var hasText = hasDialogueLines();
        var inputPending = $gameMessage.isChoice() ||
            $gameMessage.isNumberInput() || $gameMessage.isItemChoice();
        if (hasText) {
            dialogue._hideGraceTimer = 0;
            // C1/C2: change detection without joining the whole
            // message into a signature string every frame.
            // Compare generation, face, and each text line
            // (strings are immutable; <=4 lines). startMessage
            // still reads the full text itself, once.
            var texts = $gameMessage._texts || [];
            var changed = dialogue._sigGen !== FD.messageGen ||
                dialogue._sigFaceName !== $gameMessage.faceName() ||
                dialogue._sigFaceIndex !== $gameMessage.faceIndex() ||
                !dialogue._sigTexts ||
                dialogue._sigTexts.length !== texts.length;
            if (!changed) {
                for (var ti = 0; ti < texts.length; ti++) {
                    if (dialogue._sigTexts[ti] !== texts[ti]) {
                        changed = true;
                        break;
                    }
                }
            }
            if (!dialogue.isShowing() || changed) {
                dialogue._sigGen = FD.messageGen;
                dialogue._sigFaceName = $gameMessage.faceName();
                dialogue._sigFaceIndex = $gameMessage.faceIndex();
                dialogue._sigTexts = texts.slice();
                dialogue._signature = FD.messageGen + '|' +
                    texts.join('\n') + '|' + dialogue._sigFaceName +
                    '|' + dialogue._sigFaceIndex;
                dialogue.startMessage();
            }
            return;
        }
        if (inputPending && dialogue.isShowing() &&
                dialogue._state !== 'choice' && dialogue._state !== 'input') {
            dialogue._advance();
            return;
        }
        if (!inputPending && dialogue._inputSprite) dialogue._inputSprite.visible = false;
        if (!inputPending && scene._messageWindow) {
            // Direct fields instead of subWindows() array alloc
            // per frame; only windows actually up are touched
            // (deactivate/close/hide on a settled hidden window
            // is a visual no-op, C3).
            var mw = scene._messageWindow;
            hideMessageSubWindow(mw._choiceWindow);
            hideMessageSubWindow(mw._numberWindow);
            hideMessageSubWindow(mw._itemWindow);
        }
        if (!inputPending && dialogue.isShowing()) {
            if (anotherMessageComing()) {
                dialogue._hideGraceTimer = HIDE_GRACE_FRAMES;
                return;
            }
            if (dialogue._hideGraceTimer < HIDE_GRACE_FRAMES) {
                dialogue._hideGraceTimer++;
                return;
            }
            dialogue.close();
        }
    }

    function detachFloatingDialogue(scene) {
        var dialogue = scene ? scene._floatingDialogue : null;
        if (dialogue) {
            dialogue._clearCutsceneStaging(true);
            dialogue._backlogOpen = false;
            if (dialogue._backlogSprite) dialogue._backlogSprite.visible = false;
        }
        removeDialogueListeners();
    }

    var _FD_Scene_Map_createAllWindows = Scene_Map.prototype.createAllWindows;
    Scene_Map.prototype.createAllWindows = function() {
        if (_FD_Scene_Map_createAllWindows) {
            _FD_Scene_Map_createAllWindows.call(this);
        }
        attachFloatingDialogue(this);
    };

    var _FD_Scene_Map_update = Scene_Map.prototype.update;
    Scene_Map.prototype.update = function() {
        if (_FD_Scene_Map_update) _FD_Scene_Map_update.call(this);
        updateFloatingDialogue(this);
    };

    // Backlog owns cancel/escape while open: without this, the same
    // Escape that closes an empty backlog also calls the menu
    // (core treats escape as menu/cancel). Event-running dialogue
    // already disables the menu; this covers backlog with no message.
    var _FD_Scene_Map_isMenuEnabled = Scene_Map.prototype.isMenuEnabled;
    Scene_Map.prototype.isMenuEnabled = function() {
        if (this._floatingDialogue && this._floatingDialogue._backlogOpen) {
            return false;
        }
        return _FD_Scene_Map_isMenuEnabled
            ? _FD_Scene_Map_isMenuEnabled.call(this) : false;
    };

    var _FD_Scene_Map_terminate = Scene_Map.prototype.terminate;
    Scene_Map.prototype.terminate = function() {
        detachFloatingDialogue(this);
        if (_FD_Scene_Map_terminate) _FD_Scene_Map_terminate.call(this);
    };

    var _FD_Scene_Battle_create = Scene_Battle.prototype.create;
    Scene_Battle.prototype.create = function() {
        if (_FD_Scene_Battle_create) _FD_Scene_Battle_create.call(this);
        if (!this._messageWindow) {
            this._messageWindow = new Window_Message();
            this.addChild(this._messageWindow);
            this._messageWindow.subWindows().forEach(function(window) {
                this.addChild(window);
            }, this);
        }
        attachFloatingDialogue(this);
    };

    var _FD_Scene_Battle_terminate = Scene_Battle.prototype.terminate;
    Scene_Battle.prototype.terminate = function() {
        detachFloatingDialogue(this);
        if (_FD_Scene_Battle_terminate) _FD_Scene_Battle_terminate.call(this);
    };

    // Deliberate gate, not a plain wrapper: while a non-scroll message
    // is busy in battle, dialogue consumes the frame and the battle
    // update does not run (floating dialogue design). Otherwise the
    // captured update runs first, guarded like every wrapper here.
    var _FD_Scene_Battle_update = Scene_Battle.prototype.update;
    Scene_Battle.prototype.update = function() {
        if ($gameMessage.isBusy() && !$gameMessage.scrollMode()) {
            updateFloatingDialogue(this);
            if (this._floatingDialogue) this._floatingDialogue.update();
            return;
        }
        if (_FD_Scene_Battle_update) _FD_Scene_Battle_update.call(this);
        updateFloatingDialogue(this);
    };

    function captureInterpreter(interpreter) {
        if (!$gameMessage.isBusy()) {
            FD.pendingContext = {
                eventId: interpreter._eventId || 0,
                mapId: interpreter._mapId || 0
            };
        }
    }

    [101, 102, 103, 104].forEach(function(code) {
        var original = Game_Interpreter.prototype['command' + code];
        Game_Interpreter.prototype['command' + code] = function() {
            captureInterpreter(this);
            return original ? original.call(this) : true;
        };
    });

    var _FD_Game_Message_add = Game_Message.prototype.add;
    Game_Message.prototype.add = function(text) {
        if (this._texts.length === 0) FD.messageGen++;
        if (_FD_Game_Message_add) _FD_Game_Message_add.call(this, text);
    };

    var _FD_Window_Message_update = Window_Message.prototype.update;
    Window_Message.prototype.update = function() {
        var scene = SceneManager._scene;
        var dialogue = scene ? scene._floatingDialogue : null;
        if (dialogue && !$gameMessage.scrollMode()) {
            if (hasDialogueLines() || $gameMessage.isChoice()) {
                this.visible = false;
                if (this._choiceWindow) {
                    this._choiceWindow.visible = false;
                    this._choiceWindow.deactivate();
                }
                return;
            }
            if ($gameMessage.isNumberInput() || $gameMessage.isItemChoice()) {
                this.visible = false;
                if (_FD_Window_Message_update) _FD_Window_Message_update.call(this);
                return;
            }
        }
        if (_FD_Window_Message_update) _FD_Window_Message_update.call(this);
    };

    var _FD_Game_Interpreter_pluginCommand = Game_Interpreter.prototype.pluginCommand;
    Game_Interpreter.prototype.pluginCommand = function(command, args) {
        if (_FD_Game_Interpreter_pluginCommand) _FD_Game_Interpreter_pluginCommand.call(this, command, args);
        if (command !== 'FloatingDialogue' && command !== 'TopMessageStrip') return;
        var action = String(args[0] || '').toLowerCase();
        var value = args.slice(1).join(' ');
        if (action === 'speaker') FD.next.speaker = value;
        else if (action === 'style') FD.next.style = value.toLowerCase();
        else if (action === 'kind') FD.next.kind = value.toLowerCase();
        else if (action === 'mode') FD.next.mode = value.toLowerCase();
        else if (action === 'accent') FD.next.accent = value;
        else if (action === 'nameplate') {
            var plateKey = value.trim().toLowerCase();
            if (['on', 'true', 'yes', 'show'].indexOf(plateKey) >= 0) {
                FD.next.nameplate = true;
                FD.next.nameplateText = '';
            } else if (['off', 'false', 'no', 'hide'].indexOf(plateKey) >= 0) {
                FD.next.nameplate = false;
                FD.next.nameplateText = '';
            } else {
                FD.next.nameplate = true;
                FD.next.nameplateText = value.trim();
            }
        } else if (action === 'messageid') {
            FD.next.messageId = value.trim();
        } else if (action === 'autoskip') {
            var v = value.toLowerCase();
            if (v === 'toggle') {
                setAutoMode(FD.autoMode === 'off' ? 'auto' :
                    (FD.autoMode === 'auto' ? 'skip-read' : 'off'));
            } else {
                setAutoMode((v === 'on' || v === 'true') ? 'auto' : 'off');
            }
        } else if (action === 'skipread') {
            var sv = value.toLowerCase();
            if (sv === 'toggle') setAutoMode(FD.autoMode === 'skip-read' ? 'off' : 'skip-read');
            else setAutoMode((sv === 'on' || sv === 'true') ? 'skip-read' : 'off');
        } else if (action === 'toast') {
            FD.toastQueue.push(value);
        } else if (action === 'bark' || action === 'barkenemy' || action === 'barkally' ||
                action === 'barkevent' || action === 'barkfollower') {
            var barkParts = value.split(/\s+/);
            var barkSpeaker = 'player';
            if (action === 'bark') barkSpeaker = barkParts.shift() || 'player';
            else if (action === 'barkenemy') barkSpeaker = 'enemy:' + (barkParts.shift() || '1');
            else if (action === 'barkally') barkSpeaker = 'ally:' + (barkParts.shift() || '1');
            else if (action === 'barkevent') barkSpeaker = 'event:' + (barkParts.shift() || '1');
            else if (action === 'barkfollower') barkSpeaker = 'follower:' + (barkParts.shift() || '1');
            queueBark(barkParts.join(' '), { speaker: barkSpeaker });
        } else if (action === 'cutscene') {
            var cutParts = value.split(/\s+/).filter(function(part) { return !!part; });
            var cv = String(cutParts.shift() || 'toggle').toLowerCase();
            if (cv === 'focus') {
                FD.cutsceneFocus = cutParts[0] || '';
                applyCutsceneState(true, FD.cutsceneStage, FD.cutsceneFocus);
            } else if (cv === 'stage') {
                applyCutsceneState(true, cutParts, cutParts[0] || '');
            } else if (cv === 'toggle') {
                applyCutsceneState(!FD.cutscene, cutParts.length ? cutParts : FD.cutsceneStage,
                    cutParts[0] || FD.cutsceneFocus);
            } else {
                var enabled = cv === 'on' || cv === 'true';
                applyCutsceneState(enabled, cutParts.length ? cutParts : FD.cutsceneStage,
                    cutParts[0] || FD.cutsceneFocus);
            }
        } else if (action === 'registerspeaker') {
            var parts = value.split(/\s+/);
            var speakerId = parts.shift();
            var config = {};
            parts.forEach(function(part) {
                var pair = part.split('=');
                if (pair.length >= 2) config[pair[0]] = pair.slice(1).join('=');
            });
            ['pitch', 'volume'].forEach(function(key) {
                if (config[key] != null) config[key] = Number(config[key]);
            });
            registerSpeaker(speakerId, config);
        } else if (action === 'backlog') {
            var scene = SceneManager._scene;
            if (scene && scene._floatingDialogue) {
                scene._floatingDialogue._backlogOpen = true;
                scene._floatingDialogue._backlogScroll = 0;
                scene._floatingDialogue._redrawBacklog();
            }
        }
    };

    window.FloatingDialogue = {
        setNextSpeaker: function(spec) { FD.next.speaker = String(spec || ''); },
        setNextStyle: function(style) { FD.next.style = String(style || '').toLowerCase(); },
        setNextKind: function(kind) { FD.next.kind = String(kind || '').toLowerCase(); },
        setNextMode: function(mode) { FD.next.mode = String(mode || '').toLowerCase(); },
        setNextNameplate: function(value) {
            if (value === true || value === false) {
                FD.next.nameplate = value;
                FD.next.nameplateText = '';
            } else {
                FD.next.nameplate = true;
                FD.next.nameplateText = String(value || '');
            }
        },
        setNextMessageId: function(id) { FD.next.messageId = String(id || ''); },
        toggleAutoSkip: function() {
            setAutoMode(FD.autoMode === 'off' ? 'auto' :
                (FD.autoMode === 'auto' ? 'skip-read' : 'off'));
            return FD.autoMode;
        },
        isAutoSkip: function() { return FD.autoMode === 'auto'; },
        setAutoSkip: function(value) { setAutoMode(value ? 'auto' : 'off'); },
        setAutoMode: setAutoMode,
        autoMode: function() { return FD.autoMode; },
        setSkipRead: function(value) { setAutoMode(value ? 'skip-read' : 'off'); },
        toast: function(text) { FD.toastQueue.push(String(text || '')); },
        bark: function(text, options) { return queueBark(text, options || {}); },
        clearBarks: function() {
            FD.barkQueue = [];
            var scene = SceneManager._scene;
            var dialogue = scene ? scene._floatingDialogue : null;
            if (dialogue) {
                dialogue._barks.forEach(function(bark) { dialogue.removeChild(bark.sprite); });
                dialogue._barks = [];
            }
        },
        setCutscene: function(value, stage, focus) {
            return applyCutsceneState(value, stage, focus);
        },
        stageCutscene: function(stage, focus) {
            return applyCutsceneState(true, stage || [], focus || (stage && stage[0]) || '');
        },
        settings: function() { return JSON.parse(JSON.stringify(FD.settings)); },
        setSettings: function(values) { return setSettings(values || {}, true); },
        resetSettings: function() { return setSettings(DEFAULT_SETTINGS, true); },
        backlog: function() { ensureDialogueSaveData(); return FD.backlog.slice(); },
        clearBacklog: function() { ensureDialogueSaveData(); FD.backlog.length = 0; },
        readFlags: function() {
            ensureDialogueSaveData();
            return JSON.parse(JSON.stringify(FD.readFlags));
        },
        isRead: isMessageRead,
        markRead: markMessageRead,
        clearReadFlags: function() {
            ensureDialogueSaveData();
            Object.keys(FD.readFlags).forEach(function(key) { delete FD.readFlags[key]; });
        },
        registerSpeaker: registerSpeaker,
        speaker: function(id) {
            var entry = FD.speakers[normalizeSpeakerId(id)];
            return entry ? JSON.parse(JSON.stringify(entry)) : null;
        },
        speakers: function() { return JSON.parse(JSON.stringify(FD.speakers)); },
        warnings: function() { return FD.warnings.slice(); },
        state: function() {
            return {
                cutscene: FD.cutscene,
                cutsceneStage: FD.cutsceneStage.slice(),
                cutsceneFocus: FD.cutsceneFocus,
                autoMode: FD.autoMode,
                toastQueue: FD.toastQueue.length,
                barkQueue: FD.barkQueue.length,
                listenersInstalled: dialogueListenersInstalled
            };
        },
        resetTransientState: resetDialogueTransientState,
        validate: function(text) {
            var before = FD.warnings.length;
            var parsed = parseMessage(text);
            parsed.warnings.forEach(function(message) { warnDialogue(message); });
            var requested = String(parsed.speaker || '').trim();
            if (requested && !FD.speakers[normalizeSpeakerId(requested)] &&
                    !/^(player|leader|none|narration|system|follower[: ]?\d+|event[: ]?\d+|actor[: ]?\d+|ally[: ]?\d+|enemy[: ]?\d+)$/i.test(requested)) {
                warnDialogue('Unknown speaker "' + requested + '".');
            }
            if (parsed.style && ['normal', 'thought', 'shout', 'whisper', 'narration', 'system', 'action'].indexOf(parsed.style) < 0) {
                warnDialogue('Unknown dialogue style "' + parsed.style + '".');
            }
            if (parsed.kind && ['dialogue', 'action'].indexOf(parsed.kind) < 0) {
                warnDialogue('Unknown dialogue kind "' + parsed.kind + '".');
            }
            if (parsed.mode && ['floating', 'docked'].indexOf(parsed.mode) < 0) {
                warnDialogue('Unknown dialogue mode "' + parsed.mode + '".');
            }
            if (parsed.accent && !isValidColor(parsed.accent)) {
                warnDialogue('Invalid dialogue accent "' + parsed.accent + '".');
            }
            var layout = layoutPages(parsed.richText, normalizeStyle(parsed.style, parsed.kind));
            if (layout.pages.length > 6) {
                warnDialogue('Dialogue has ' + layout.pages.length + ' pages; consider splitting the event text.');
            }
            return FD.warnings.slice(before);
        }
    };
    window.Sprite_FloatingDialogue = Sprite_FloatingDialogue;
    window.Sprite_TopMessageStrip = Sprite_FloatingDialogue;
})();
