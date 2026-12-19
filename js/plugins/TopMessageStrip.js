/*:
 * @plugindesc v2.0 Floating dialogue cards anchored to actor/event/battler sprites, with comic style variants, nameplate, pagination, choices, backlog, auto-skip, toasts, and docked fallback.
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
 * @param Fallback Position
 * @desc Docked fallback position when no visible speaker sprite is available (top or bottom).
 * @type select
 * @option top
 * @option bottom
 * @default bottom
 *
 * @help
 * TopMessageStrip.js (v2.0) — Floating Dialogue
 * ==============================================
 * Intercepts MV Show Text and renders a floating dialogue card anchored to
 * the speaking player, follower, event, actor, or battler sprite. The card
 * is placed once and does not move during that message. Speaker changes
 * travel/morph the existing card to the next speaker.
 *
 * No portrait is used. A nameplate is shown when a speaker name is known.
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
 *   \Accent[#ffd83b]         Nameplate/prompt accent color.
 *
 * Plugin commands:
 *   FloatingDialogue Speaker player
 *   FloatingDialogue Style thought
 *   FloatingDialogue Kind action
 *   FloatingDialogue Mode docked
 *   FloatingDialogue AutoSkip toggle
 *   FloatingDialogue Toast Item obtained
 *   FloatingDialogue Cutscene on
 *   FloatingDialogue Backlog
 *
 * Assets (optional, procedural fallback included):
 *   img/battle/dialogue_frame_normal.png
 *   img/battle/dialogue_frame_thought.png
 *   img/battle/dialogue_frame_shout.png
 *   img/battle/dialogue_frame_whisper.png
 *   img/battle/dialogue_frame_narration.png
 *   img/battle/dialogue_frame_action.png
 *   img/battle/dialogue_icon_prompt.png
 *   img/battle/dialogue_icon_auto.png
 *   img/battle/dialogue_icon_skip.png
 *   img/battle/dialogue_paper.png
 */
(function() {
    'use strict';

    var rawParams = PluginManager.parameters('TopMessageStrip');
    var params = (rawParams && Object.keys(rawParams).length > 0)
        ? rawParams
        : PluginManager.parameters('TopStripMessage');

    var OPEN_SE = String(params['Open SE'] || params['Appear SE'] || '');
    var CLOSE_SE = String(params['Close SE'] || params['Disappear SE'] || '');
    var OPEN_SE_VOLUME = Number(params['Open SE Volume'] || params['Appear SE Volume'] || 85);
    var CLOSE_SE_VOLUME = Number(params['Close SE Volume'] || params['Disappear SE Volume'] || 85);
    var FALLBACK_POSITION = String(params['Fallback Position'] || params['Strip Position'] || 'bottom').toLowerCase();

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
    var OPEN_FRAMES = 12;
    var CLOSE_FRAMES = 12;
    var TRAVEL_FRAMES = 12;
    var OPEN_SCALE_FROM = 0.72;
    var CHAR_DELAY_FRAMES = 2;
    var COMMA_PAUSE_FRAMES = 8;
    var PERIOD_PAUSE_FRAMES = 20;
    var AUTO_WAIT_FRAMES = 45;
    var HIDE_GRACE_FRAMES = 6;
    var SCREEN_MARGIN = 16;
    var ANCHOR_GAP = 12;

    var FD = {
        autoSkip: false,
        backlog: [],
        next: {},
        pendingContext: null,
        messageGen: 0,
        toastQueue: [],
        cutscene: false
    };

    function clamp(value, min, max) {
        return Math.max(min, Math.min(max, value));
    }

    function easeOutCubic(t) {
        t = clamp(t, 0, 1);
        return 1 - Math.pow(1 - t, 3);
    }

    function easeInCubic(t) {
        t = clamp(t, 0, 1);
        return t * t * t;
    }

    function playSe(name, volume) {
        if (!name) return;
        AudioManager.playSe({
            name: name,
            volume: (typeof volume === 'number' && !isNaN(volume)) ? volume : 85,
            pitch: 100,
            pan: 0
        });
    }

    function dogicaTextWidth(text, fontSize) {
        var s = String(text == null ? '' : text);
        s = s.replace(/\\[A-Za-z](\[[^\]]*\])?/g, '');
        s = s.replace(/[\u0300-\u036f]/g, '');
        var count = 0;
        for (var i = 0; i < s.length; i++) {
            var code = s.charCodeAt(i);
            if (code >= 0xD800 && code <= 0xDBFF) i++;
            count++;
        }
        return count * fontSize;
    }

    function hasDialogueLines() {
        if (!$gameMessage || $gameMessage.scrollMode()) return false;
        return !!($gameMessage._texts && $gameMessage._texts.length > 0 &&
            $gameMessage._texts.some(function(line) {
                return String(line || '').length > 0;
            }));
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
        s = s.replace(/\\G/gi, function() {
            return $dataSystem ? String($dataSystem.currencyUnit || '') : '';
        });
        s = s.replace(/\\[CI]\[\d+\]/gi, '');
        s = s.replace(/\\[{}.|!^><$]/g, '');
        s = s.replace(/\\\\/g, '\\');
        return s;
    }

    function extractTag(text, tagName) {
        var re = new RegExp('\\\\' + tagName + '\\[([^\\]]+)\\]', 'i');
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
            accent: extractTag(text, 'Accent')
        };
        var nameMatch = text.match(/\\n<([^>]+)>/i);
        if (nameMatch) parsed.name = nameMatch[1].trim();
        text = text.replace(/\\n<[^>]+>/gi, '');
        text = text.replace(/\\(?:Speaker|Style|Kind|Mode|Accent)\[[^\]]+\]/gi, '');
        parsed.text = convertEscapeCodes(text).replace(/^\r?\n/, '');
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

    function layoutPages(text, style) {
        var fontSize = fontSizeForStyle(style);
        var extraPad = (style === 'thought' || style === 'shout') ? 96 : 0;
        var maxTextW = CARD_MAX_W - CARD_PAD_X * 2 - extraPad;
        var maxChars = Math.max(8, Math.floor(maxTextW / fontSize));
        var lines = [];
        var rawPages = String(text || '').split('\f');
        for (var p = 0; p < rawPages.length; p++) {
            var rawLines = rawPages[p].split(/\r?\n/);
            for (var i = 0; i < rawLines.length; i++) {
                var wrapped = wrapLine(rawLines[i], maxChars);
                for (var j = 0; j < wrapped.length; j++) lines.push(wrapped[j]);
            }
            if (p < rawPages.length - 1) {
                while (lines.length % MAX_LINES !== 0) lines.push('');
            }
        }
        if (lines.length === 0) lines.push('');
        var pages = [];
        for (var k = 0; k < lines.length; k += MAX_LINES) {
            pages.push(lines.slice(k, k + MAX_LINES));
        }
        var longest = 0;
        for (var m = 0; m < lines.length; m++) {
            longest = Math.max(longest, dogicaTextWidth(lines[m], fontSize));
        }
        var width = clamp(longest + CARD_PAD_X * 2 + extraPad, CARD_MIN_W, CARD_MAX_W);
        return { pages: pages, width: Math.round(width), fontSize: fontSize };
    }

    function loadDialogueBitmap(name) {
        return ImageManager.loadBitmap('img/battle/', name, 0, true);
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
            if ([115, 117, 201, 230, 301, 302, 303, 351, 352, 353, 354].indexOf(cmd.code) >= 0) break;
        }
        return false;
    }

    function anotherMessageComing() {
        var interpreters = [];
        if ($gameMap && $gameMap._interpreter) interpreters.push($gameMap._interpreter);
        if ($gameTroop && $gameTroop._interpreter) interpreters.push($gameTroop._interpreter);
        if ($gameMap && $gameMap.events) {
            var events = $gameMap.events();
            for (var i = 0; i < events.length; i++) {
                if (events[i] && events[i]._interpreter) interpreters.push(events[i]._interpreter);
            }
        }
        for (var j = 0; j < interpreters.length; j++) {
            if (interpreters[j].isRunning() && hasQueuedShowText(interpreters[j])) return true;
        }
        return false;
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
        this._backlogOpen = false;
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
        this._letterboxTop.bitmap.fillRect(0, 0, SCREEN_W, 54, '#050505');
        this._letterboxBottom = new Sprite(new Bitmap(SCREEN_W, 54));
        this._letterboxBottom.bitmap.fillRect(0, 0, SCREEN_W, 54, '#050505');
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

        var self = this;
        var redraw = function() { self._redrawAll(); };
        Object.keys(this._frameBitmaps).forEach(function(key) {
            if (self._frameBitmaps[key].addLoadListener) self._frameBitmaps[key].addLoadListener(redraw);
        });
        if (this._paperBitmap.addLoadListener) this._paperBitmap.addLoadListener(redraw);
        if (this._promptBitmap.addLoadListener) this._promptBitmap.addLoadListener(redraw);
        this._redrawAutoButton(false, false);
    };

    Sprite_FloatingDialogue.prototype.isShowing = function() {
        return this._state !== 'hidden' && this._state !== 'closing';
    };

    Sprite_FloatingDialogue.prototype._cardHeight = function(lineCount) {
        return Math.round(CARD_PAD_Y * 2 + NAMEPLATE_H + lineCount * LINE_HEIGHT);
    };

    Sprite_FloatingDialogue.prototype.startMessage = function() {
        var rawText = safeAllText();
        var parsed = parseMessage(rawText);
        var kind = parsed.kind || FD.next.kind || 'dialogue';
        var style = normalizeStyle(parsed.style || FD.next.style, kind);
        var mode = parsed.mode || FD.next.mode || 'floating';
        var speaker = resolveSpeaker(this._scene, parsed, FD.pendingContext);
        if (style === 'narration') mode = 'docked';
        var layout = layoutPages(parsed.text, style);
        var maxLines = 1;
        for (var i = 0; i < layout.pages.length; i++) {
            maxLines = Math.max(maxLines, layout.pages[i].length);
        }
        var width = layout.width;
        var height = this._cardHeight(maxLines) + ((style === 'thought' || style === 'shout') ? 24 : 0);
        var placement = choosePlacement(this._scene, width, height, speaker.anchor, mode, style, speaker.sprite);
        var previous = this._placement;
        var sameSpeaker = previous && this._speaker && this._speaker.key === speaker.key;
        var travel = !!(previous && this._card.visible && !sameSpeaker);

        this._parsed = parsed;
        this._kind = kind;
        this._style = style;
        this._mode = mode;
        this._speaker = speaker;
        this._accent = parsed.accent || FD.next.accent || '#b07c20';
        this._pages = layout.pages;
        this._fontSize = layout.fontSize;
        this._pageIndex = 0;
        this._revealedChars = FD.autoSkip ? this._currentPageText().length : 1;
        this._typeTimer = CHAR_DELAY_FRAMES;
        this._autoTimer = 0;
        this._choiceIndex = 0;
        this._inputStarted = false;
        this._placement = placement;
        this._cardW = width;
        this._cardH = height;
        this._hideGraceTimer = 0;
        this._waitFrames = 4;

        FD.backlog.push({
            name: speaker.name || '',
            text: parsed.text.replace(/\s+/g, ' ').trim(),
            style: style
        });
        if (FD.backlog.length > 80) FD.backlog.shift();

        if (FD.cutscene) this._applyCutsceneFacing(speaker);

        if (travel) {
            var dx = placement.x - previous.x;
            var dy = placement.y - previous.y;
            var distance = Math.sqrt(dx * dx + dy * dy);
            this._transition = {
                type: distance > 520 ? 'fade' : 'travel',
                frame: 0,
                frames: TRAVEL_FRAMES,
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
                frames: OPEN_FRAMES,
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
        FD.next = {};
        FD.pendingContext = null;
        this._redrawAll();
    };

    Sprite_FloatingDialogue.prototype._applyCutsceneFacing = function(speaker) {
        if (!speaker || !speaker.character || !$gamePlayer) return;
        if (speaker.character !== $gamePlayer && speaker.character.turnTowardCharacter) {
            speaker.character.turnTowardCharacter($gamePlayer);
        }
        if ($gamePlayer.turnTowardCharacter && speaker.character !== $gamePlayer) {
            $gamePlayer.turnTowardCharacter(speaker.character);
        }
        if ($gameMap && $gameMap.setDisplayPos && speaker.character.x != null) {
            var tileW = $gameMap.tileWidth ? $gameMap.tileWidth() : 48;
            var tileH = $gameMap.tileHeight ? $gameMap.tileHeight() : 48;
            $gameMap.setDisplayPos(
                speaker.character.x - SCREEN_W / tileW / 2 + 0.5,
                speaker.character.y - SCREEN_H / tileH / 2 + 0.5
            );
        }
    };

    Sprite_FloatingDialogue.prototype._currentPage = function() {
        return this._pages ? (this._pages[this._pageIndex] || ['']) : [''];
    };

    Sprite_FloatingDialogue.prototype._currentPageText = function() {
        return this._currentPage().join('\n');
    };

    Sprite_FloatingDialogue.prototype._typingDone = function() {
        return this._revealedChars >= this._currentPageText().length;
    };

    Sprite_FloatingDialogue.prototype._visiblePageLines = function() {
        var lines = this._currentPage();
        var remaining = this._revealedChars;
        var out = [];
        for (var i = 0; i < lines.length; i++) {
            if (remaining <= 0) out.push('');
            else if (remaining >= lines[i].length) {
                out.push(lines[i]);
                remaining -= lines[i].length;
            } else {
                out.push(lines[i].slice(0, remaining));
                remaining = 0;
            }
            if (i < lines.length - 1 && remaining > 0) remaining--;
        }
        return out;
    };

    Sprite_FloatingDialogue.prototype._drawPaper = function(ctx, x, y, w, h, dark) {
        if (!dark && bitmapReady(this._paperBitmap)) {
            var pattern = ctx.createPattern(this._paperBitmap._canvas, 'repeat');
            ctx.fillStyle = pattern;
        } else {
            ctx.fillStyle = dark ? 'rgba(18,20,28,0.92)' : '#f3e2bd';
        }
        ctx.fillRect(x, y, w, h);
    };

    Sprite_FloatingDialogue.prototype._drawProceduralCard = function(bmp) {
        var ctx = bmp._context;
        var w = this._cardW;
        var h = this._cardH;
        var dark = this._style === 'narration';
        ctx.save();
        ctx.translate(40, 40);
        ctx.shadowColor = 'rgba(0,0,0,0.35)';
        ctx.shadowBlur = 0;
        ctx.shadowOffsetX = 3;
        ctx.shadowOffsetY = 4;
        this._drawPaper(ctx, 0, 0, w, h, dark);
        ctx.shadowColor = 'transparent';
        ctx.strokeStyle = this._accent || '#b07c20';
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
            ctx.strokeStyle = 'rgba(176,124,32,0.55)';
            ctx.lineWidth = 1;
            ctx.strokeRect(5, 5, w - 10, h - 10);
        }
        ctx.restore();
    };

    Sprite_FloatingDialogue.prototype._redrawCard = function() {
        if (!this._placement) return;
        var w = this._cardW;
        var h = this._cardH;
        var frameBmp = this._frameBitmaps[this._style];
        if (bitmapReady(frameBmp)) {
            this._cardBg.bitmap = frameBmp;
            this._cardBg.setFrame(0, 0, frameBmp.width, frameBmp.height);
            this._cardBg.scale.x = w / frameBmp.width;
            this._cardBg.scale.y = h / frameBmp.height;
            this._cardBg.opacity = this._style === 'whisper' ? 225 : 255;
        } else {
            var bg = new Bitmap(w + 80, h + 80);
            this._drawProceduralCard(bg);
            bg._setDirty();
            this._cardBg.bitmap = bg;
            this._cardBg.setFrame(0, 0, bg.width, bg.height);
            this._cardBg.scale.x = 1;
            this._cardBg.scale.y = 1;
            this._cardBg.opacity = this._style === 'whisper' ? 225 : 255;
        }

        var bmp = new Bitmap(w + 80, h + 80);
        var ctx = bmp._context;
        var ox = 40;
        var oy = 40;
        var placement = this._placement;
        var dark = this._style === 'narration';
        ctx.save();
        ctx.translate(ox, oy);

        if (placement.side !== 'docked' && placement.side !== 'docked-top' &&
                placement.side !== 'docked-bottom' && this._style !== 'narration') {
            var tailLocalX = clamp(placement.tailX - placement.x, 24, w - 24);
            var tailLocalY = clamp(placement.tailY - placement.y, 20, h - 20);
            var anchorLocalX = placement.anchorX - placement.x;
            var anchorLocalY = placement.anchorY - placement.y;
            ctx.fillStyle = this._accent || '#b07c20';
            ctx.strokeStyle = '#6d4a12';
            ctx.lineWidth = 2;
            if (this._style === 'thought') {
                for (var d = 1; d <= 3; d++) {
                    var t = d / 4;
                    var cx = tailLocalX + (anchorLocalX - tailLocalX) * t;
                    var cy = (placement.side === 'above' ? h : 0) +
                        (anchorLocalY - (placement.side === 'above' ? h : 0)) * t;
                    ctx.beginPath();
                    ctx.arc(cx, cy, 7 - d, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.stroke();
                }
            } else {
                ctx.beginPath();
                if (placement.side === 'above') {
                    ctx.moveTo(tailLocalX - 10, h - 2);
                    ctx.lineTo(tailLocalX + 10, h - 2);
                    ctx.lineTo(anchorLocalX, anchorLocalY);
                } else if (placement.side === 'below') {
                    ctx.moveTo(tailLocalX - 10, 2);
                    ctx.lineTo(tailLocalX + 10, 2);
                    ctx.lineTo(anchorLocalX, anchorLocalY);
                } else if (placement.side === 'left') {
                    ctx.moveTo(w - 2, tailLocalY - 10);
                    ctx.lineTo(w - 2, tailLocalY + 10);
                    ctx.lineTo(anchorLocalX, anchorLocalY);
                } else if (placement.side === 'right') {
                    ctx.moveTo(2, tailLocalY - 10);
                    ctx.lineTo(2, tailLocalY + 10);
                    ctx.lineTo(anchorLocalX, anchorLocalY);
                }
                ctx.closePath();
                ctx.fill();
                ctx.stroke();
            }
        }

        if (this._speaker && this._speaker.name) {
            var name = this._speaker.name;
            var nameW = Math.min(w - 24, dogicaTextWidth(name, 15) + 24);
            ctx.fillStyle = dark ? 'rgba(28,30,40,0.96)' : '#fff0c8';
            ctx.strokeStyle = this._accent || '#b07c20';
            ctx.lineWidth = 2;
            ctx.fillRect(12, -12, nameW, NAMEPLATE_H);
            ctx.strokeRect(12, -12, nameW, NAMEPLATE_H);
            ctx.font = '15px GameFont, sans-serif';
            ctx.fillStyle = dark ? '#ffd83b' : '#4a2f10';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(name, 12 + nameW / 2, 0);
        }

        var extraPad = (this._style === 'thought' || this._style === 'shout') ? 38 : 0;
        var textX = CARD_PAD_X + extraPad;
        var textY = CARD_PAD_Y + NAMEPLATE_H;
        var lines = this._visiblePageLines();
        ctx.font = this._fontSize + 'px GameFont, sans-serif';
        ctx.fillStyle = dark ? '#f5f0df' : '#3d2812';
        var centered = this._style === 'thought' || this._style === 'shout';
        ctx.textAlign = centered ? 'center' : 'left';
        ctx.textBaseline = 'top';
        for (var i = 0; i < lines.length; i++) {
            ctx.fillText(lines[i], centered ? w / 2 : textX, textY + i * LINE_HEIGHT);
        }
        ctx.restore();
        bmp._setDirty();
        this._cardOverlay.bitmap = bmp;
        this._cardOverlay.setFrame(0, 0, bmp.width, bmp.height);

        var promptVisible = this._state === 'waiting' && this._typingDone() && !this._backlogOpen;
        this._promptSprite.visible = promptVisible;
        if (promptVisible) {
            var bob = Math.sin((Graphics.frameCount || 0) * 0.12) * 2;
            this._promptSprite.x = w / 2 - 24;
            this._promptSprite.y = h / 2 - 16 + bob;
            var promptBmp = bitmapReady(this._promptBitmap) ? this._promptBitmap : null;
            if (promptBmp) {
                this._promptSprite.bitmap = promptBmp;
                this._promptSprite.setFrame(0, 0, promptBmp.width, promptBmp.height);
                this._promptSprite.scale.x = 18 / promptBmp.width;
                this._promptSprite.scale.y = 18 / promptBmp.height;
            }
        }
    };

    Sprite_FloatingDialogue.prototype._choiceData = function() {
        var choices = $gameMessage.choices ? $gameMessage.choices() : [];
        return choices.map(function(choice) {
            var text = convertEscapeCodes(String(choice || ''));
            var disabled = /^\[disabled\]/i.test(text);
            text = text.replace(/^\[disabled\]\s*/i, '');
            var iconMatch = String(choice || '').match(/\\I\[(\d+)\]/i);
            return {
                text: text,
                disabled: disabled,
                iconIndex: iconMatch ? Number(iconMatch[1]) : 0
            };
        });
    };

    Sprite_FloatingDialogue.prototype._redrawChoices = function() {
        if (this._state !== 'choice') {
            this._choiceSprite.visible = false;
            return;
        }
        var choices = this._choiceData();
        var rowH = 34;
        var width = 280;
        for (var i = 0; i < choices.length; i++) {
            width = Math.max(width, dogicaTextWidth(choices[i].text, 17) + 64);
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
        var bmp = new Bitmap(width, height);
        var ctx = bmp._context;
        ctx.save();
        this._drawPaper(ctx, 0, 0, width, height, false);
        ctx.strokeStyle = this._accent || '#b07c20';
        ctx.lineWidth = 2;
        ctx.strokeRect(1, 1, width - 2, height - 2);
        ctx.font = '17px GameFont, sans-serif';
        ctx.textBaseline = 'middle';
        this._choiceRects = [];
        var iconSet = ImageManager.loadSystem('IconSet');
        for (var j = 0; j < choices.length; j++) {
            var rowY = 10 + j * rowH;
            var selected = j === this._choiceIndex;
            if (selected) {
                ctx.fillStyle = 'rgba(255,216,59,0.28)';
                ctx.fillRect(6, rowY, width - 12, rowH - 4);
                ctx.strokeStyle = this._accent || '#b07c20';
                ctx.strokeRect(6, rowY, width - 12, rowH - 4);
                ctx.fillStyle = this._accent || '#b07c20';
                ctx.beginPath();
                ctx.moveTo(16, rowY + rowH / 2 - 7);
                ctx.lineTo(23, rowY + rowH / 2);
                ctx.lineTo(16, rowY + rowH / 2 + 7);
                ctx.lineTo(9, rowY + rowH / 2);
                ctx.closePath();
                ctx.fill();
            }
            if (choices[j].iconIndex > 0 && bitmapReady(iconSet)) {
                var sx = (choices[j].iconIndex % 16) * 32;
                var sy = Math.floor(choices[j].iconIndex / 16) * 32;
                bmp.blt(iconSet, sx, sy, 32, 32, 28, rowY + 1, 28, 28);
            }
            ctx.fillStyle = choices[j].disabled ? 'rgba(80,70,55,0.55)' : '#3d2812';
            ctx.fillText(choices[j].text, choices[j].iconIndex > 0 ? 62 : 32, rowY + rowH / 2 - 2);
            this._choiceRects.push({ x: x, y: y + rowY, w: width, h: rowH, index: j });
        }
        ctx.restore();
        bmp._setDirty();
        this._choiceSprite.bitmap = bmp;
        this._choiceSprite.setFrame(0, 0, width, height);
        this._choiceSprite.x = x;
        this._choiceSprite.y = y;
        this._choiceSprite.visible = true;
    };

    Sprite_FloatingDialogue.prototype._redrawAutoButton = function(hover, pressed) {
        var cacheKey = (hover ? '1' : '0') + (pressed ? '1' : '0') + (FD.autoSkip ? '1' : '0');
        if (this._autoButtonCacheKey === cacheKey) return;
        this._autoButtonCacheKey = cacheKey;
        var bmp = this._autoButton.bitmap;
        var ctx = bmp._context;
        bmp.clear();
        ctx.save();
        ctx.translate(0, pressed ? 3 : (hover ? -2 : 0));
        this._drawPaper(ctx, 0, 0, 76, 34, false);
        ctx.strokeStyle = FD.autoSkip ? '#ffd83b' : '#b07c20';
        ctx.lineWidth = FD.autoSkip ? 3 : 2;
        ctx.strokeRect(1, 1, 74, 32);
        var icon = FD.autoSkip ? this._skipBitmap : this._autoBitmap;
        if (bitmapReady(icon)) {
            bmp.blt(icon, 0, 0, icon.width, icon.height, 4, 7, 20, 20);
        }
        ctx.font = '13px GameFont, sans-serif';
        ctx.fillStyle = '#3d2812';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(FD.autoSkip ? 'SKIP' : 'AUTO', 52, 17);
        ctx.restore();
        bmp._setDirty();
        this._autoButton.opacity = hover || FD.autoSkip ? 255 : 225;
    };

    Sprite_FloatingDialogue.prototype._redrawBacklog = function() {
        var bmp = this._backlogSprite.bitmap;
        var ctx = bmp._context;
        bmp.clear();
        ctx.save();
        this._drawPaper(ctx, 0, 0, bmp.width, bmp.height, false);
        ctx.strokeStyle = '#b07c20';
        ctx.lineWidth = 3;
        ctx.strokeRect(2, 2, bmp.width - 4, bmp.height - 4);
        ctx.font = '20px GameFont, sans-serif';
        ctx.fillStyle = '#4a2f10';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText('Backlog', bmp.width / 2, 18);
        ctx.textAlign = 'left';
        ctx.font = '16px GameFont, sans-serif';
        var entries = FD.backlog.slice(-11);
        var y = 58;
        for (var i = 0; i < entries.length; i++) {
            var label = entries[i].name ? entries[i].name + ': ' : '';
            var lines = wrapLine(label + entries[i].text, 42).slice(0, 2);
            for (var j = 0; j < lines.length; j++) {
                ctx.fillText(lines[j], 28, y);
                y += 22;
            }
            y += 8;
            if (y > bmp.height - 36) break;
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
        ctx.fillStyle = 'rgba(18,20,28,0.92)';
        ctx.fillRect(0, 0, bmp.width, bmp.height);
        ctx.strokeStyle = '#b07c20';
        ctx.lineWidth = 2;
        ctx.strokeRect(1, 1, bmp.width - 2, bmp.height - 2);
        ctx.font = '17px GameFont, sans-serif';
        ctx.fillStyle = '#f5f0df';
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
            this._revealedChars = FD.autoSkip ? this._currentPageText().length : 1;
            this._typeTimer = CHAR_DELAY_FRAMES;
            this._autoTimer = 0;
            this._state = this._typingDone() ? 'waiting' : 'typing';
            SoundManager.playCursor();
            this._redrawAll();
            return;
        }
        if ($gameMessage.isChoice()) {
            this._state = 'choice';
            this._choiceIndex = clamp($gameMessage.choiceDefaultType(), 0,
                Math.max(0, $gameMessage.choices().length - 1));
            var choices = this._choiceData();
            var guard = 0;
            while (choices[this._choiceIndex] && choices[this._choiceIndex].disabled &&
                    guard < choices.length) {
                this._choiceIndex = (this._choiceIndex + 1) % choices.length;
                guard++;
            }
            SoundManager.playCursor();
            this._redrawAll();
            return;
        }
        if ($gameMessage.isNumberInput() || $gameMessage.isItemChoice()) {
            this._state = 'input';
            this._startStockInput();
            return;
        }
        SoundManager.playOk();
        this._terminateMessage();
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
    };

    Sprite_FloatingDialogue.prototype._selectChoice = function(index) {
        var choices = this._choiceData();
        if (!choices[index] || choices[index].disabled) {
            SoundManager.playBuzzer();
            return;
        }
        FD.backlog.push({ name: 'Choice', text: choices[index].text, style: 'choice' });
        SoundManager.playOk();
        $gameMessage.onChoice(index);
        this._choiceSprite.visible = false;
        this._terminateMessage();
    };

    Sprite_FloatingDialogue.prototype._cancelChoice = function() {
        var cancelType = $gameMessage.choiceCancelType();
        if (cancelType === -1) {
            SoundManager.playBuzzer();
            return;
        }
        SoundManager.playCancel();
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
            SoundManager.playCursor();
            this._redrawChoices();
        }
    };

    Sprite_FloatingDialogue.prototype._updateTransition = function() {
        var tr = this._transition;
        if (!tr) return false;
        tr.frame++;
        var t = clamp(tr.frame / tr.frames, 0, 1);
        var eased = this._state === 'closing' ? easeInCubic(t) : easeOutCubic(t);
        this._card.x = Math.round(tr.fromX + (tr.toX - tr.fromX) * eased);
        this._card.y = Math.round(tr.fromY + (tr.toY - tr.fromY) * eased);
        if (tr.type === 'open') {
            var scale = OPEN_SCALE_FROM + (1 - OPEN_SCALE_FROM) * eased;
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
                ? 1 - (1 - OPEN_SCALE_FROM) * easeInCubic(t * 2)
                : OPEN_SCALE_FROM + (1 - OPEN_SCALE_FROM) * easeOutCubic((t - 0.5) * 2);
            this._card.scale.x = fadeScale;
            this._card.scale.y = fadeScale;
            this._card.opacity = Math.round(255 * (t < 0.5 ? 1 - t * 2 : (t - 0.5) * 2));
        } else if (tr.type === 'close') {
            var closeScale = 1 - (1 - OPEN_SCALE_FROM) * eased;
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
        this._transition = {
            type: 'close',
            frame: 0,
            frames: CLOSE_FRAMES,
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

    Sprite_FloatingDialogue.prototype._updateTypewriter = function() {
        if (this._state !== 'typing') return;
        if (FD.autoSkip) {
            this._revealedChars = Math.min(this._currentPageText().length,
                this._revealedChars + 10);
        } else {
            if (this._typeTimer > 0) {
                this._typeTimer--;
                return;
            }
            var text = this._currentPageText();
            if (this._revealedChars < text.length) {
                var ch = text.charAt(this._revealedChars);
                this._revealedChars++;
                this._typeTimer = CHAR_DELAY_FRAMES +
                    (ch === '.' ? PERIOD_PAUSE_FRAMES : (ch === ',' ? COMMA_PAUSE_FRAMES : 0));
            }
        }
        if (this._typingDone()) {
            this._state = 'waiting';
            this._autoTimer = 0;
        }
        this._redrawCard();
    };

    Sprite_FloatingDialogue.prototype._pointInRect = function(x, y, rect) {
        return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
    };

    Sprite_FloatingDialogue.prototype._updateInput = function() {
        this._inputConsumed = false;
        var mouseX = TouchInput.x || 0;
        var mouseY = TouchInput.y || 0;
        var autoRect = { x: this._autoButton.x, y: this._autoButton.y, w: 76, h: 38 };
        var autoHover = this._autoButton.visible && this._pointInRect(mouseX, mouseY, autoRect);
        this._redrawAutoButton(autoHover, autoHover && TouchInput.isPressed());
        if (autoHover && TouchInput.isTriggered()) {
            FD.autoSkip = !FD.autoSkip;
            this._autoTimer = 0;
            SoundManager.playCursor();
            this._redrawAutoButton(true, true);
            this._inputConsumed = true;
            return;
        }

        if (this._backlogOpen) {
            if (Input.isTriggered('cancel') || Input.isTriggered('escape') || Input.isTriggered('ok') || TouchInput.isTriggered()) {
                this._backlogOpen = false;
                this._backlogSprite.visible = false;
                SoundManager.playCancel();
                this._redrawAll();
            }
            return;
        }

        if (this._state === 'choice') {
            if (Input.isRepeated('up')) this._moveChoice(-1);
            else if (Input.isRepeated('down')) this._moveChoice(1);
            for (var i = 0; i < this._choiceRects.length; i++) {
                if (this._pointInRect(mouseX, mouseY, this._choiceRects[i])) {
                    if (this._choiceIndex !== i && !this._choiceData()[i].disabled) {
                        this._choiceIndex = i;
                        SoundManager.playCursor();
                        this._redrawChoices();
                    }
                    if (TouchInput.isTriggered()) {
                        this._selectChoice(i);
                        return;
                    }
                }
            }
            if (Input.isTriggered('ok')) this._selectChoice(this._choiceIndex);
            else if (Input.isTriggered('cancel') || Input.isTriggered('escape') || TouchInput.isCancelled()) this._cancelChoice();
            return;
        }

        if (this._state !== 'typing' && this._state !== 'waiting') return;
        if (this._waitFrames > 0) {
            this._waitFrames--;
            return;
        }
        if (Input.isTriggered('cancel') || Input.isTriggered('escape') || TouchInput.isCancelled()) {
            this._backlogOpen = true;
            SoundManager.playCursor();
            this._redrawBacklog();
            this._redrawCard();
            return;
        }
        if (Input.isTriggered('ok') || TouchInput.isTriggered()) {
            if (this._state === 'typing') {
                this._revealedChars = this._currentPageText().length;
                this._state = 'waiting';
                this._autoTimer = 0;
                this._redrawCard();
            } else {
                this._advance();
            }
            return;
        }
        if (FD.autoSkip && this._state === 'waiting') {
            this._autoTimer++;
            if (this._autoTimer >= AUTO_WAIT_FRAMES) {
                this._autoTimer = 0;
                this._advance();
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
        if (this._letterboxProgress < target) {
            this._letterboxProgress = Math.min(target, this._letterboxProgress + 1 / 12);
        } else if (this._letterboxProgress > target) {
            this._letterboxProgress = Math.max(target, this._letterboxProgress - 1 / 12);
        }
        var eased = easeOutCubic(this._letterboxProgress);
        this._letterboxTop.y = Math.round(-54 + 54 * eased);
        this._letterboxBottom.y = Math.round(SCREEN_H - 54 * eased);
        this._letterboxTop.visible = this._letterboxProgress > 0;
        this._letterboxBottom.visible = this._letterboxProgress > 0;
    };

    Sprite_FloatingDialogue.prototype.update = function() {
        Sprite.prototype.update.call(this);
        this._updateLetterbox();
        this._updateToast();
        if (this._state === 'hidden') return;
        this._updateTransition();
        if (this._state === 'opening' || this._state === 'closing') return;
        this._updateTypewriter();
        this._updateInput();
        if (this._state === 'waiting' && this._promptSprite.visible) {
            this._promptSprite.y = this._cardH / 2 - 16 + Math.sin((Graphics.frameCount || 0) * 0.12) * 2;
        }
    };

    function attachFloatingDialogue(scene) {
        if (!scene) return null;
        if (!scene._floatingDialogue) {
            scene._floatingDialogue = new Sprite_FloatingDialogue(scene);
            scene.addChild(scene._floatingDialogue);
        }
        return scene._floatingDialogue;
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
        var signature = FD.messageGen + '|' + safeAllText() + '|' +
            $gameMessage.faceName() + '|' + $gameMessage.faceIndex();
        if (hasText) {
            dialogue._hideGraceTimer = 0;
            if (!dialogue.isShowing() || dialogue._signature !== signature) {
                dialogue._signature = signature;
                dialogue.startMessage();
            }
            return;
        }
        if (inputPending && dialogue.isShowing() &&
                dialogue._state !== 'choice' && dialogue._state !== 'input') {
            dialogue._advance();
            return;
        }
        if (!inputPending && scene._messageWindow) {
            var subWindows = scene._messageWindow.subWindows ? scene._messageWindow.subWindows() : [];
            for (var sw = 0; sw < subWindows.length; sw++) {
                if (subWindows[sw] && subWindows[sw] !== scene._messageWindow._goldWindow) {
                    subWindows[sw].deactivate();
                    subWindows[sw].close();
                    subWindows[sw].visible = false;
                }
            }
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

    var _FD_Scene_Map_createAllWindows = Scene_Map.prototype.createAllWindows;
    Scene_Map.prototype.createAllWindows = function() {
        _FD_Scene_Map_createAllWindows.call(this);
        attachFloatingDialogue(this);
    };

    var _FD_Scene_Map_update = Scene_Map.prototype.update;
    Scene_Map.prototype.update = function() {
        _FD_Scene_Map_update.call(this);
        updateFloatingDialogue(this);
    };

    var _FD_Scene_Battle_create = Scene_Battle.prototype.create;
    Scene_Battle.prototype.create = function() {
        _FD_Scene_Battle_create.call(this);
        if (!this._messageWindow) {
            this._messageWindow = new Window_Message();
            this.addChild(this._messageWindow);
            this._messageWindow.subWindows().forEach(function(window) {
                this.addChild(window);
            }, this);
        }
        attachFloatingDialogue(this);
    };

    var _FD_Scene_Battle_update = Scene_Battle.prototype.update;
    Scene_Battle.prototype.update = function() {
        if ($gameMessage.isBusy() && !$gameMessage.scrollMode()) {
            updateFloatingDialogue(this);
            if (this._floatingDialogue) this._floatingDialogue.update();
            return;
        }
        _FD_Scene_Battle_update.call(this);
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
            return original.call(this);
        };
    });

    var _FD_Game_Message_add = Game_Message.prototype.add;
    Game_Message.prototype.add = function(text) {
        if (this._texts.length === 0) FD.messageGen++;
        _FD_Game_Message_add.call(this, text);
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
                _FD_Window_Message_update.call(this);
                return;
            }
        }
        _FD_Window_Message_update.call(this);
    };

    var _FD_Game_Interpreter_pluginCommand = Game_Interpreter.prototype.pluginCommand;
    Game_Interpreter.prototype.pluginCommand = function(command, args) {
        _FD_Game_Interpreter_pluginCommand.call(this, command, args);
        if (command !== 'FloatingDialogue' && command !== 'TopMessageStrip') return;
        var action = String(args[0] || '').toLowerCase();
        var value = args.slice(1).join(' ');
        if (action === 'speaker') FD.next.speaker = value;
        else if (action === 'style') FD.next.style = value.toLowerCase();
        else if (action === 'kind') FD.next.kind = value.toLowerCase();
        else if (action === 'mode') FD.next.mode = value.toLowerCase();
        else if (action === 'accent') FD.next.accent = value;
        else if (action === 'autoskip') {
            var v = value.toLowerCase();
            FD.autoSkip = v === 'toggle' ? !FD.autoSkip : (v === 'on' || v === 'true');
        } else if (action === 'toast') {
            FD.toastQueue.push(value);
        } else if (action === 'cutscene') {
            var cv = value.toLowerCase();
            FD.cutscene = cv === 'toggle' ? !FD.cutscene : (cv === 'on' || cv === 'true');
        } else if (action === 'backlog') {
            var scene = SceneManager._scene;
            if (scene && scene._floatingDialogue) {
                scene._floatingDialogue._backlogOpen = true;
                scene._floatingDialogue._redrawBacklog();
            }
        }
    };

    window.FloatingDialogue = {
        setNextSpeaker: function(spec) { FD.next.speaker = String(spec || ''); },
        setNextStyle: function(style) { FD.next.style = String(style || '').toLowerCase(); },
        setNextKind: function(kind) { FD.next.kind = String(kind || '').toLowerCase(); },
        setNextMode: function(mode) { FD.next.mode = String(mode || '').toLowerCase(); },
        toggleAutoSkip: function() { FD.autoSkip = !FD.autoSkip; return FD.autoSkip; },
        isAutoSkip: function() { return FD.autoSkip; },
        setAutoSkip: function(value) { FD.autoSkip = !!value; },
        toast: function(text) { FD.toastQueue.push(String(text || '')); },
        setCutscene: function(value) { FD.cutscene = !!value; },
        backlog: function() { return FD.backlog.slice(); }
    };
    window.Sprite_FloatingDialogue = Sprite_FloatingDialogue;
    window.Sprite_TopMessageStrip = Sprite_FloatingDialogue;
})();
