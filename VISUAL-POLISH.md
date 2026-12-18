# Calico — Visual Polish Doctrine

Testament of development direction. Finalized by OP assessment, 2026-12-18.
Applies to all Calico work. **All code changes that include any visual element must be made with this doctrine in mind.** Repository changes occur only on explicit OP order.

## Principles

- **P1. Animated transitions.** State and scene changes are animated, never instant cuts.
- **P2. Sharpness.** Rendered output stays sharp; no blurry scaling.
- **P3. HUD fluidity.** HUD elements move smoothly; no teleporting interface pieces.
- **P4. Interaction weight.** Elements convey physicality: buttons move when pressed, hover slightly highlights HUD elements.

## Motion

- **S1. Easing discipline.** No linear motion on UI. Ease-out for entrances, ease-in for exits, overshoot reserved for emphasis.
- **S2. Stagger.** Grouped elements enter in sequence, 30–60ms offsets, never simultaneously.
- **S3. Anticipation and follow-through.** Actions telegraph before execution and settle after: dash, cast, menu confirm.
- **S4. Motion hierarchy.** Primary element moves most, supporting elements move less. The screen never moves everything at once.
- **S5. Interruptibility.** Animations cancel cleanly into player input. Polish never locks control longer than the action requires.

## Weight and Feedback

- **S6. Press depth.** Button depresses 2–4px with shadow reduction; release springs back.
- **S7. Hover lift.** Element raises 1–2px, brightness +5%, cursor response immediate, no delay.
- **S8. Impact weight.** Hit-stop frames and knockback proportional to force. Screen shake is **constant**, not scaled to damage.
- **S9. Sound-visual pairing.** Every visual feedback event has a matched audio cue at equal intensity. Silent feedback reads as broken.
- **S10. State legibility.** Disabled, selected, focused, and pressed states are visually distinct at a glance. No state communicated by color alone.

## Sharpness and Rendering

- **S11. Integer scaling** where possible. Pixel art never sampled non-uniformly.
- **S12. Text at final resolution,** never scaled bitmaps.
- **S13. Sub-pixel discipline.** Moving elements snap or interpolate consistently; no shimmering edges during camera movement.
- **S14. Color discipline.** Limited palette per scene; accent color reserved for interactive and important elements.

## Fluidity

- **S15. Frame budget.** 60 FPS target under particle stress. Effects degrade gracefully before frame rate does.
- **S16. Input latency ceiling.** Hover and press response within one frame. Animation follows input, never precedes it.
- **S17. Camera smoothing with lookahead.** Camera leads movement direction, settles without oscillation.
- **S18. Transition continuity.** Elements shared between screens travel instead of fading. Prime candidate: `Scene_PartyMenu` and all its sub-menus.

## Consistency

- **S19. One timing scale.** Fast 100ms, standard 200ms, emphasis 400ms. All animations draw from the scale.
- **S20. One easing family** across battle, menus, and map. Systems feel authored by one hand.
- **S21. Polish pass order.** Function first, feedback second, decoration last. No decorative animation on a broken interaction.
