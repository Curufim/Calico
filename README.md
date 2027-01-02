# Calico

A custom battle engine, particle system, and relic-grid progression system — original systems built from scratch in JavaScript.

Calico is a systems-engineering project: a charge-time battle engine with its own UI, a pooled particle engine with scriptable magic beams, a polyomino relic-progression grid, a sprite-driven party menu, and rule-based enemy AI defined in plain-text JSON.

> **Status: under active development.** Everything in this repository is experimental and prone to change or complete discard. Systems are functional and integrated in-game, but none of them are final — expect rough edges, known bugs (see [Known Issues](#known-issues)), and designs that may be reworked or removed without notice.

---

## Highlights

- **Custom CTB battle engine** — charge-time turn flow with its own turn queue
- **Original particle engine** — pooled emitters, physics, beams, decals, atmosphere, and flocking effects
- **Relic grid progression** — place polyomino-shaped relics on a per-actor grid to grant stats and skills
- **Rule-based enemy AI** — enemy behavior written as readable rules in external JSON files
- **Fully custom menus** — sprite-driven party menu with item, skill, status, and relic sub-views
- **8-direction movement** with matching 8-direction character animation

---

## Relic Grid

![Relic Grid](relic-grid.svg)

The centerpiece progression system. Character growth is spatial: power comes from fitting shaped relics into a personal grid, not from flat level-up numbers alone.

- **Shapes are the build.** Relics are polyominoes up to 6×6, defined by note tags on ordinary database items: `<RelicShape>…</RelicShape>` for the footprint, `<RelicParam: …>` for flat and percent stat changes (negatives reduce: `agi-3, hp-50%`), `<RelicSkill: …>` for granted skills, `<RelicState: regen>` for a permanent state while equipped, `<RelicHpDrain: 10%>` for HP drain on all damage dealt, `<RelicRot: false>` to lock rotation, `<RelicIcon: …>` and `<RelicColor: …>` for appearance.
- **The grid grows with the actor.** Each actor owns a 20×20 grid (configurable) starting from a small unlocked center patch. Level-ups award unlock points; unlocking cells expands where relics can be placed, so progression is partly about claiming territory.
- **Placement is a puzzle.** Pivot-anchored placement (pivot = filled cell nearest the shape centroid), rotation with **R**, edge nudging, and swap checks. A stronger relic with an awkward shape competes against a weaker one that fits.
- **Fixed relics** can be pre-placed via plugin parameters: immovable, and unlocking any cell of their footprint activates their bonuses — long-term targets embedded in the grid.
- Managed in-game through the party menu relic sub-view, with snapshot/restore on cancel.

Full note-tag documentation lives in [`Relic System.txt`](Relic%20System.txt).

---

## Systems

### Battle Engine

A from-scratch battle system, split across focused plugins:

- **BattleEngine** — CTB (charge-time battle) turn flow with action/turn-queue mini-phases, damage/heal/multi-hit execution, counter stance, non-turn-consuming items, hit-stop, cast-hold for magical skills, flee/escape handling, and a bridge to database animations.
- **BattleUI** — TP gauge, party status HUD, announcement banner, combo counter, and a diamond-shaped action menu with ally highlight/dimming.
- **BattleSubMenu** — sprite-based 9-slice Magic / Special / Item submenus with element frames and icons, dynamic grid sizing, and an animated selection border.
- **BattleSprite / BattleDashFX / BattleDeathAnim** — 8-column state-based side-view animation (cast, death, status, victory, escape, item, guard poses), dash-to-target melee with afterimage echoes, and pixel-authentic death animations (including a shatter effect).
- **BattleDamage** — flying damage/heal/status popups with style rolls and combo damage tracking.
- **BattleTarget** — single/all scope resolution with a floating, pulsing target cursor.
- **BattleEnemyHealth** — enemy HP displayed as hearts with a status icon strip.
- **BattleStatus** — custom status effects: `$poison`, `$blind`, `$silence`, `$regen`, `$sleep`, `$fury`, `$immune`, `$haste`, `$slow`, `$counter`.
- **[legacy]BattleCamera** *(archived, not enabled; MAJOR-16)* — CRT power-on/off battle transitions, zoom/pan tracking, and action-camera focus.

### Enemy AI

Enemy behavior is data-driven. **BattleEnemyRule** parses human-readable rules from JSON presets in [`enemyai/`](enemyai/), and **BattleEnemyAI** executes them in priority order each turn:

```json
{
  "name": "vulture",
  "rules": [
    "IF 1 ally present USE flee",
    "IF self hp <= 50 USE skill 4 ON self",
    "IF turn = 3 USE skill 2 ON random",
    "IF foe: undead USE skill 4 ON target",
    "IF 1 foe present USE skill 1 ON lowest hp",
    "IF 2 foe present USE skill 9 ON target",
    "IF self hp > 50 USE skill 1 ON random"
  ],
  "fallback": "USE attack ON random"
}
```

Conditions cover HP thresholds, turn numbers, status checks, party/enemy counts, and target selectors such as `lowest hp`, `random`, and `target`. A [`template.json`](enemyai/template.json) documents the full rule vocabulary.

### Particle System

A pooled particle engine built in phases, designed for zero leaks across scene transitions and a stable frame rate under stress:

- **ParticleCore** — the foundation: shared particle pool, rich emitters, spawn shapes/distributions, physics and easing curves, travel trajectories, hit-stop synchronization, world-space vs. screen-space layers, and clean teardown for map and battle scenes.
- **ParticleBeams** — continuous magic beams and writhing energy ribbons between battler anchors (`$anchor` note tags), plus scriptable beam sequences (`$beamFile`) loaded from [`js/beams/`](js/beams/) — see `star_heal_volley.js` for a multi-hit projectile volley synced to the battle engine's multi-hit timing.
- **ParticleDecals** — distance-spaced footprints for the player and events, driven by Region IDs, correctly grounded under character sprites at any movement speed.
- **ParticleAtmosphere** — layered rolling mist/clouds in 8 directions and subtle water ripples on Region 254.
- **ParticleEffects** — god rays and spotlights, swaying foliage with wind drift, pulse vignettes (e.g. low-HP tension), and swarm/flock steering physics.

### Party Menu & UI

- **Scene_PartyMenu** — a dedicated sprite-driven party scene with 9-slice windows, animated tab arrows, directional focus navigation, a coin HUD, and full mouse support. Tabs switch with **Q/E** or arrow keys.
- **Item sub-view** — projected HP/MP delta gauges before using an item, note-tag portraits.
- **Skills sub-view** — matches the battle submenu layout, greys out combat-only skills, and casts out-of-battle skills with target-card preview.
- **Status sub-view** — all party members on one panel: name, level, ATK/AGI/DEF/LCK, portraits, and HP/MP gauges.
- **TopMessageStrip** — full-width top message strip for Show Text events, with portrait, speaker name, typewriter text with punctuation pauses, and flicker-free transitions.

### Movement, Camera & Presentation

- **EightDirectionMovment + AWSDMovement** — 8-direction movement with normalized diagonal speed; **W/A/S/D** work alongside arrow keys.
- **EightDir17x8SpriteReader** — reads 17×8 single-character sheets with 8-direction run cycles, idle transitions, and breathing bob.
- **CameraControl / BetterCamera** — smooth eased camera follow with pan, offset, and zoom (0.5×–2.5×).
- **CustomResolution** — 960×540 default, optional fullscreen, window resizing.
- **DynamicLightning** *(present, not currently enabled)* — dynamic lighting, character shadows, and region-based occlusion (`$sun`, `$night`, `$dark`, `$light`).
- **DevTools** — F1 development menu, persistent FPS, skip/fast-start tools. DevMode only.

The repository also carries a few stock/third-party plugins flagged with a `[legacy]` filename prefix ([legacy]AltMenuScreen, [legacy]AltSaveScreen, [legacy]EnemyBook, [legacy]ItemBook, [legacy]TitleCommandPosition, [legacy]WeaponSkill, [legacy]SimpleMsgSideView, [legacy]TDDP_PixelPerfect, [legacy]TallCharacters, [legacy]BattleCamera) that are not part of the active plugin list; DynamicLightning is registered disabled and flagged [legacy] in its description; CalicoPixelGrid is the active pixel-grid plugin.

---

## Controls

| Input | Action |
|---|---|
| Arrow keys / **W A S D** | Move (8 directions) |
| **Q** / **E** | Switch party-menu tabs |
| **R** | Rotate relic (relic grid) |
| Mouse | Party menu navigation |
| Enter / Esc | Confirm / cancel / menu |

---

## Tech Stack

- **Platform:** HTML5/JavaScript
- **Rendering:** PIXI.js, custom sprite/particle layers on top
- **Language:** Vanilla JavaScript (ES5/ES6 mix), JSON data
- **Architecture:** ~45 plugin files in `js/plugins/`, each a self-contained system with `@plugindesc` metadata and plugin parameters; load order managed in `js/plugins.js`

---

## Getting Started

> **Note:** This repository contains the project's **custom code and data** — plugins, beam scripts, enemy AI presets, database JSON, and design docs. It does **not** include the engine runtime files (`js/libs/`, `js/rpg_*.js`, `js/main.js`) or the project's image/audio/font assets, so it will not run standalone from a fresh clone.

To run or develop Calico:

1. Start from a fresh engine project (the game title in `data/System.json` is still the default `Project1`).
2. Copy this repository's `data/`, `js/plugins/`, `js/plugins.js`, `js/beams/`, and `enemyai/` into the project folder, overwriting the defaults.
3. Supply the referenced assets (battle UI images in `img/battleui/`, menu images in `img/menu/`, shared UI images in `img/shared/`, dialogue images in `img/dialogue/`, particle images in `img/particles/`, character sheets, audio) — plugin parameters document the expected folders.
4. Playtest from the editor, or serve the project folder over HTTP and open `index.html` in a browser.

Plugin enable/disable state and parameters live in `js/plugins.js` (editor-generated — edit through the plugin manager, not by hand).

---

## Project Structure

```
Calico/
├── index.html              # Web entry point
├── data/                   # Database JSON (actors, skills, enemies, maps, …)
├── enemyai/                # Enemy AI rule presets (JSON)
│   ├── template.json       #   rule vocabulary reference
│   └── vulture.json        #   example enemy profile
├── js/
│   ├── plugins.js          # Plugin load order + parameters (editor-generated)
│   ├── plugins/            # ~45 custom/third-party plugins
│   └── beams/              # Scriptable beam/projectile sequences
├── Particle - Plan.txt     # Particle system phased design plan
├── Relic System.txt        # Relic note-tag documentation
├── Bugs.txt                # Known issues log
├── doto.txt                # Current development focus
└── references.txt          # Asset/inspiration references
```

Current database content is small and test-oriented: 3 actors (Haroldo, Teresa, Max), a handful of skills/enemies/items, and 5 maps — the focus of the project is the systems, not content volume.

---

## Roadmap / In Design

From the design docs, the current direction is **tighter integration between the particle system and the battle engine**: attack sequences should account for particle effect duration instead of playing animations independently of them (`doto.txt`).

Particle system phases (`Particle - Plan.txt`) — core, beams, decals, atmosphere, and effects are implemented; remaining design goals include:

- Animated water/caustic layering and full-map foliage zones
- Swarm cohesion tuning (attraction vs. turbulence balance)
- Fill-rate performance passes for god rays/spotlights on lower-end targets
- Per-actor fixed relics via actor note tags (currently fixed relics are shared across actors)

## Known Issues

Tracked honestly in [`Bugs.txt`](Bugs.txt), including:

- Enemy AoE abilities may target only one ally (suspected AI/targeting flaw)
- New attacks can be prompted before the previous animation finishes
- An undefined flee action path can crash the battle engine
- A particle-beam teardown error (`destroyAnchorOverlay`) can fire when leaving battle

---

## References

Asset and UI inspiration: see [`references.txt`](references.txt).
