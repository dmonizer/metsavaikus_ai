# Phase 05 — Player Wading, Swimming & Thrown-Object Water Coupling

> **Depends on:** Phases 01–04 (`WaterSimulationController`, unified standing water, 2D streams, movable stream boulders)
> **Unlocks:** Phase 06 (3D airborne splash events driven by the exact same disturbance impulses)
> **Requirements addressed:** R5, R6 (heavy storm drips into heightfield), Decision 4-B (impulses & obstacles only; `sampleWaterFlowAt` read API ready, buoyancy deferred to `natural-object-physics-plan.md`)

---

## 1. Objective

Connect **all live gameplay motion** directly to `WaterSimulationController` so walking, wading, swimming, falling into water, throwing/kicking objects into water, and heavy storm rain all produce physically accurate propagating wakes, ripples, and splashes across lakes, bog pools, streams, and future puddles:

1. **Player wading & walking wakes:** Driven by `evaluatePlayerWaterState` (`waterPhysics.ts`):
   - Continuous subtle leg wake obstacle `(x, z, radius=0.22, vx, vz)` while moving in water (`waterDepth > 0.02 m`).
   - Gait-synced alternating left/right footstep ripple impulses scaled by depth & speed.
   - Entry plunge impulse when dropping/jumping into water (`player.fall` on water).
2. **Player swimming wakes & stroke ripples:**
   - Continuous torso wake obstacle (`radius=0.34, vx, vz`) plus rhythmic alternating left/right arm-stroke impulses along swim heading, reflecting off banks, boardwalk pilings, and boulders.
3. **Thrown / kicked / falling dynamic props:**
   - Track each dynamic prop's previous submerged state (`wasInWater`) inside `InteractionController.updateDynamicObjects(dt)`.
   - On **water entry crossing** (`!wasInWater && inWater`), inject a velocity- and radius-scaled splash impulse `(x, z, radius, strength, foam)` into `WaterSimulationController`, emit a normalized `WaterDisturbanceEvent` (consumed by Phase 06 3D splashes & soundscape `water.splash`), and damp downward plunge velocity naturally.
   - While moving inside water, stamp the prop as a live moving `WaterObstacle` so rolling boulders and sliding logs leave wakes and deflect stream flow.
4. **Heavy storm drips:** During `'storm'` weather (outside shelter cover), inject sparse randomized larger raindrop impulses around the player inside open water so select heavy drops create real propagating rings alongside the crisp procedural rain shader.

---

## 2. Modules to Create / Touch

### New Files
1. **`src/world/waterInteraction.ts`** *(pure disturbance & coupling math — unit testable in Node)*
   - `WaterDisturbanceEvent` type (`kind: 'footstep' | 'swim_stroke' | 'player_plunge' | 'prop_impact' | 'storm_drip'`, `x, y, z, radius, energy, waterKind`).
   - `computePlayerWaterImpulses(...)`: deterministic stride/stroke accumulator producing alternating foot/hand world positions & impulse strengths.
   - `computePropSplashImpulse(radius, mass, impactSpeedY, horizontalSpeed)`: maps prop geometry & velocity to bounded `WaterImpulse` + normalized splash energy `[0..1]`.
   - `WaterDisturbanceQueue`: pre-allocated bounded event ring buffer read by Phase 06 (`three.quarks` 3D splashes & audio).
2. **`src/world/waterInteraction.test.ts`** — unit tests for wading stride cadence, swim stroke alternation, plunge scaling, prop impact impulse bounds, and zero impulse when dry or on boardwalk.

### Touched Files
- **`src/components/runtime/playerController.ts`**: Emit wading footsteps, swim strokes, plunge impulses, and live player `WaterObstacle` state via an optional `onWaterDisturbance` / `waterSim` callback (preserving boardwalk dry-walk invariants).
- **`src/components/runtime/interactionController.ts`**: Track per-prop `wasInWater` state in `updateDynamicObjects`, inject entry splash impulses + `water.splash` soundscape event on water entry, and expose active submerged dynamic props as `WaterObstacle`s.
- **`src/components/MetsavaikusWorld.tsx`**: Connect player/prop impulses + sparse sheltered-checked storm drips into `waterSim` each frame.

---

## 3. Verification & Acceptance Criteria
- [ ] Unit tests (`waterInteraction.test.ts`, `waterPhysics.test.ts`) pass with zero impulses on dry land or boardwalks.
- [ ] Live visual check: walk into a lake/bog/brook → alternating footstep rings & V-wake appear and bend reflections; swim → steady wake + stroke rings bouncing off banks; throw a firewood log or stream stone into a lake/brook → dramatic expanding splash ring + wake foam.
