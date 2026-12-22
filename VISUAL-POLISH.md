# Calico — Visual Polish Doctrine

Status: BINDING. Hybrid revision approved by OP, 2026-12-18.
Origin: doctrine finalized by OP assessment, 2026-12-18. Principles P1–P4 and directives S1–S21 preserved; P5 added by amendment 2026-12-22. Execution protocol added for prompt use.

## Execution protocol

```text
TRIGGER:    Read this file in full before any Calico code change.
AUTHORITY:  Repository changes occur only on explicit OP order.
SCOPE:      Apply every directive relevant to touched visual behavior.
            Non-visual change: verify no visual side effect, then report N/A.
PRECEDENCE: OP order > function > doctrine > decoration.
            Directive conflict: higher precedence wins; deviation reported.
PROCEDURE:  1. Identify touched surfaces. 2. List applicable IDs.
            3. Implement. 4. Verify. 5. Report by ID.
EXCEPTION:  Silent deviation prohibited. Every exception requires
            directive ID, cause, and visible consequence.
```

### Applicability

| Work type | Minimum directive set |
|---|---|
| Menu / HUD | P1, P3, P4, S1, S2, S4–S7, S9, S10, S16, S18–S21 |
| Battle feedback | P1, P4, S1, S3–S5, S8–S10, S15, S19–S21 |
| Map / camera | P1, P2, S5, S13, S15, S17, S19, S20 |
| Particles / beams | P2, S4, S8, S9, S13–S15, S19, S20 |
| Text / rendering | P2, S11–S14 |
| Non-visual logic | Read doctrine; confirm no visual side effect; report N/A |

Sets are minimums, not ceilings. Add any further directive the touched behavior implicates.

### Verification

- [ ] Timing values drawn from S19 scale, or exception reported.
- [ ] Easing from the shared family (S1, S20); no linear UI motion.
- [ ] Input response within one frame; animation interruptible (S5, S16).
- [ ] States legible without color alone (S10).
- [ ] Visual feedback paired with audio cue (S9).
- [ ] Sharpness preserved: integer scaling, final-resolution text, no shimmer (S11–S13).
- [ ] Frame budget checked under worst expected load (S15).
- [ ] Function verified before feedback, feedback before decoration (S21).

### Report format

```text
DOCTRINE: read
APPLIED:  <directive IDs actually implemented or verified>
N/A:      <directive IDs considered and ruled inapplicable, with reason>
EXCEPTION:<directive ID + cause + visible consequence, or NONE>
VERIFIED: <syntax / runtime / visual check performed, or UNVERIFIED + cause>
```

## Principles

- **P1. Animated transitions.** State and scene changes MUST be animated. Instant cuts prohibited.
- **P2. Sharpness.** Rendered output MUST stay sharp. Blurry scaling prohibited.
- **P3. HUD fluidity.** HUD elements MUST move smoothly. Teleporting interface pieces prohibited.
- **P4. Interaction weight.** Elements MUST convey physicality: press movement, hover highlight.
- **P5. Color palette.** All visual design draws from the guiding palette below. Colors outside the palette require explicit OP order or a reported exception with stated justification.

### Guiding palette (amendment, OP order 2026-12-22)

Sixteen colors total: fifteen supplied 2026-12-22 plus `#262b44` from the 2026-12-21 never-black rule.

| Color | Role |
|---|---|
| `#5d275d` | Dark plum |
| `#b13e53` | Red |
| `#ef7d57` | Orange |
| `#ffcd75` | Yellow |
| `#a7f070` | Light green |
| `#38b764` | Dark green |
| `#257179` | Teal |
| `#29366f` | Navy |
| `#3b5dc9` | Blue |
| `#41a6f6` | Sky blue |
| `#73eff7` | Cyan |
| `#f4f4f4` | White |
| `#94b0c2` | Gray-blue |
| `#566c86` | Slate |
| `#333c57` | Dark slate |
| `#262b44` | Near-black navy; black substitute |

Rules:

- New visual design MUST draw from this palette. Tints, shades, and alpha variants of palette colors are permitted where a state or gradient requires them; the base color remains a palette color.
- Never use black. Where black would be used, use `#262b44`, preserving alpha (S14). Pure shadow/overlay darkness is the only permitted exception and must be reported with rationale.
- Existing semantic colors outside the palette (gauge palettes, snake state colors, element tints, authored assets) migrate only on explicit OP order. No sweep is implied by this amendment.
- Accent colors remain reserved for interactive and important elements (S14); palette membership does not license saturation everywhere.

## Motion

- **S1. Easing discipline.** Linear UI motion prohibited. Entrances ease-out, exits ease-in, overshoot reserved for emphasis.
- **S2. Stagger.** Grouped elements MUST enter in sequence, 30–60ms offsets. Simultaneous group entrance prohibited.
- **S3. Anticipation and follow-through.** Actions MUST telegraph before execution and settle after: dash, cast, menu confirm.
- **S4. Motion hierarchy.** Primary element moves most, supporting elements move less. Whole-screen simultaneous motion prohibited.
- **S5. Interruptibility.** Animations MUST cancel cleanly into player input. Polish MUST NOT lock control longer than the action requires. Test: input during animation takes effect without visual residue.

## Weight and feedback

- **S6. Press depth.** Button MUST depress 2–4px with shadow reduction. Release MUST spring back.
- **S7. Hover lift.** Element MUST raise 1–2px, brightness +5%, cursor response immediate, no delay.
- **S8. Impact weight.** Hit-stop frames and knockback proportional to force. Screen shake MUST be constant, never scaled to damage.
- **S9. Sound-visual pairing.** Every visual feedback event MUST have a matched audio cue at equal intensity. Silent feedback reads as broken. Test: each new visual feedback path names its cue in the report.
- **S10. State legibility.** Disabled, selected, focused, and pressed states MUST be visually distinct at a glance. State communicated by color alone prohibited.

## Sharpness and rendering

- **S11. Integer scaling** where possible. Non-uniform pixel-art sampling prohibited.
- **S12. Text at final resolution.** Scaled bitmap text prohibited.
- **S13. Sub-pixel discipline.** Moving elements MUST snap or interpolate consistently. Shimmering edges during camera movement prohibited.
- **S14. Color discipline.** Limited palette per scene. Accent color reserved for interactive and important elements. New colors require stated justification in the report.
  - **Color palette rule (amendment, OP order 2026-12-21):** Never use black. Where black would be used — fills, outlines, text, tracks, accents, authored color names/codes — use `#262b44` instead, preserving alpha. Pure shadow/overlay darkness is the only permitted exception and must be reported with rationale.

## Fluidity

- **S15. Frame budget.** 60 FPS target under particle stress. Effects MUST degrade before frame rate does. Degradation order and threshold stated in the report when touched.
- **S16. Input latency ceiling.** Hover and press response MUST land within one frame. Animation follows input, never precedes it.
- **S17. Camera smoothing with lookahead.** Camera MUST lead movement direction and settle without oscillation.
- **S18. Transition continuity.** Elements shared between screens MUST travel instead of fading. Prime candidate: `Scene_PartyMenu` and all its sub-menus.

## Consistency

- **S19. One timing scale.** Fast 100ms, standard 200ms, emphasis 400ms. All animation durations MUST draw from this scale.
- **S20. One easing family** across battle, menus, and map. Systems feel authored by one hand.
- **S21. Polish pass order.** Function first, feedback second, decoration last. Decorative animation on a broken interaction prohibited.

## Change control

- Directive IDs are stable. Renumbering prohibited; new directives append.
- Parameter changes require OP approval and a dated amendment note.
- This hybrid revision replaced the prior doctrine text on OP approval, 2026-12-18. Repository copy `VISUAL-POLISH.md` updates only on explicit OP push order.
- Amendment 2026-12-21 (OP order): S14 color palette rule added — never black, use `#262b44`. UI plugins swept same day; pure shadow/overlay exceptions reported per change.
- Amendment 2026-12-22 (OP order): P5 color palette added as a main guiding principle — sixteen colors total (fifteen supplied plus `#262b44`). New visual design draws from the palette; existing semantic colors migrate only on explicit OP order; no sweep performed under this amendment.
