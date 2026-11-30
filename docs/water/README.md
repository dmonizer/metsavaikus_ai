# Realistic Water Simulation & Interaction — Requirements & Features Overview

> [!NOTE]
> **Status: Phases 01–07 Implemented.** All 7 phases are implemented and verified by unit tests and WebGL2 GPU fixtures (`npm run test:water`). This directory documents the water architecture alongside established subsystem guides in `AGENTS.md`.

---

## 1. Goals & Target Realism

Upgrade water across the entire Estonian wilderness map to a **consistent, equal level of realism across every water body** (streams, freshwater lakes, and bog pools) while running smoothly in WebGL2:

- **Unified realism across all standing water (lakes, bog pools & future trail puddles):** Freshwater lakes, bog pools, and future rainwater puddles on wider trails share the exact same standing-water core, rain ripples, live wake/ripple heightfield, and reflection support—configured by physical presets (e.g., open wind waves on lakes/bog pools, **zero wind waves** on sheltered trail puddles; clear lake optics vs. dark humic bog optics vs. muddy trail puddles).
- **Strictly organic water boundaries everywhere:** Every water-to-land shoreline (bog pools, lakes, streams, and puddles) must look naturally curved and feathered—**never straight lines, triangle facets, or hard geometric angles**.
- **Streams match the same bar of fluid realism:** Woodland brooks visibly part around mossy boulders, accelerate through outer bends and rocky chutes, swirl in eddies downstream of obstacles, carry advected surface foam/streaks instead of straight 1D scrolling noise, respond to rain and wakes, and pour organically into lake mouths.
- **Everything in the world disturbs the water:** Walking/wading, swimming strokes, heavy rain/eave drips, and thrown stones/logs/crates all generate physically propagating waves that reflect off shorelines, boardwalks, and boulders—accompanied by 3D airborne splash droplets.
- **Smaller boulders are physically interactive:** Smaller stream and shoreline boulders can be picked up, carried, kicked, or dropped back into water, immediately changing both the splash state and the live water flow/wake around them.

---

## 2. Current Baseline & Gaps

| Area | Current Implementation | Key Gaps |
| :--- | :--- | :--- |
| **Streams** ([streamBuilder.ts](../../src/world/streamBuilder.ts)) | 7-column ribbon mesh with `aSlope`, `aCurvature`, `aRockWake`, `aWaterDepth`, `aMouthFade`; 1D UV scrolling noise + `sin()` chevrons; all boulders baked into one static `InstancedMesh`. | Water scrolls straight through rocks rather than bending/parting around them; wakes are static baked masks; no rain ripples, wading wakes, or movable stream rocks. |
| **Freshwater Lakes** ([freshwaterMeshes.ts](../../src/world/freshwaterMeshes.ts)) | 56×56 disc mesh with 3 simple sine waves perturbing surface normals; no reflection pass. | Looks repetitive in wind; no rain ripples, no stream-mouth inflow turbulence, no wading/swimming/splash wakes. |
| **Bog Pools** ([waterSurface.ts](../../src/world/waterSurface.ts)) | Planar-reflective disc with Gaussian-smoothed depth texture, shoreline swash, wind waves, and procedural `rainRippleGrad`. | No live propagating wakes from player wading/swimming, thrown props, or waves reflecting off bog banks/islands. |
| **Water Locomotion & Props** ([waterPhysics.ts](../../src/game/waterPhysics.ts), [dynamicPropsBuilder.ts](../../src/world/props/dynamicPropsBuilder.ts)) | Player wading/swimming depth thresholds & speed curves exist; loose fieldstones and logs are carry/kick/throw `InteractiveEntry` props. | Player/prop water motion does not perturb water shaders or spawn 3D splashes; stream boulders cannot be picked up or kicked. |
| **Rain & Shelter** ([weatherAndSky.ts](../../src/world/weatherAndSky.ts), [shelterGeometry.ts](../../src/world/shelterGeometry.ts)) | Shelter footprint data texture excludes rain under roofs. | Water shaders do not sample shelter cover for rain ripples, and freshwater lakes/streams lack rain-impact ripples altogether. |

---

## 3. Functional Requirements

### R1. Realistic Stream Hydrodynamics
- **2D obstacle-aware flow:** Water bends and parts around boulders and channel banks, forming upstream pressure build-up, capillary V-wakes, and trailing downstream eddies/foam instead of 1D straight-line scrolling.
- **Artifact-free advection:** Surface normal detail and micro-foam advect along the 2D velocity field (e.g., dual-phase flow-map sampling) without visible UV stretching or periodic pulsing.
- **Natural channel variation:** Calm glassy runs on flat straights, faster/livelier flow on outer bends and steep rocky chutes, subtle refraction/caustic shimmer over the pebbled streambed, and continuous outflow velocity into lake mouths.

### R2. Unified Standing-Water Realism (Lakes, Bog Pools & Organic Boundaries)
- **Single shared standing-water wave & shading core:** Bog pools (`waterSurface.ts`), freshwater lakes (`freshwaterMeshes.ts`), and future trail puddles share one authoritative GLSL module for depth-attenuated wind waves (parameterized by `uWindWaveScale`, allowing `0.0` for puddles), shore swash, specular sun glints, shelter-occluded rain ripples, and live GPU heightfield normal perturbation—eliminating any quality gap between water types.
- **Distinct physical optics, equal fidelity:** Material presets configure the shared core per water body type:
  - *Bog pools (laukad):* dark tea-brown humic absorption, tight steep-bank opacity ramp, synchronized terrain wet-bank swash.
  - *Freshwater lakes:* clearer greenish-amber shallows transitioning to slate-teal depths, subtle refracted/visible shallow bed tint, and stream-mouth inflow turbulence.
  - *Future trail rainwater puddles:* shallow muddy/sky-reflective optics, `uWindWaveScale = 0.0` (no wind waves), dynamic fill/drain level, full rain ripples, stepping wakes, and splashes.
- **Strictly organic boundaries (hard invariant across ALL water bodies):** No water boundary may display straight segments, polygon facets, or sharp corners. All standing water (lakes, bog pools, puddles) and stream edges must use smooth signed-depth fields paired with organic multi-octave noise-perturbed shoreline feathering and subtle wet-bank/meniscus blending (upgrading freshwater lakes so their 56×56 mesh never reveals straight triangle edges at the shore).
- **Shared dynamic single-pass planar reflection:** Reuse one planar reflection render pass across *all* standing water by dynamically aligning the reflection plane to the active/nearest visible water elevation (`SWAMP_WATER_Y`, the nearest visible `lake.waterY`, or a nearby puddle plane)—giving freshwater lakes the same crisp forest/sky reflections as bog pools at the same 1-pass GPU cost, while any secondary distant body at a different elevation falls back smoothly to the analytical sky/treeline reflection.
- **Stream-mouth coupling:** Where a stream enters a freshwater lake, inflow velocity and ripples visibly fan out and dissipate into the lake surface with zero seam.

### R3. Live Player-Centered GPU Water Simulation Bubble
- **Single shared world-space sim:** One scrolling 2D GPU simulation (`GPUComputationRenderer`, WebGL2-native) centered on the player (snapped to texel increments to eliminate scrolling blur) drives interactive waves, wakes, and obstacle deflection across **streams, lakes, and bog pools simultaneously**.
- **Boundary-aware physics:** Terrain/bank depth and immovable large boulders act as solid wave-reflecting / flow-blocking boundaries inside the sim grid.
- **Seamless far-field blend:** Near the bubble perimeter, simulated height/velocity perturbations smoothly fade into the analytic baseline water shaders so there is never a visible grid edge.

### R4. Movable, Kickable & Pickable Smaller Boulders
- **Interactive size tier:** Smaller and medium stream/shoreline boulders (below a defined radius/mass threshold) can be targeted, picked up, carried, kicked, and thrown/dropped just like existing fieldstones. Larger bank/headwall framing boulders remain immovable static scenery.
- **Zero idle draw-call overhead:** Untouched stream boulders remain batched in `InstancedMesh` until interacted with ("lazy promotion" to a dynamic `InteractiveEntry` mesh on pickup/kick, hiding the original instance), preserving world build performance and determinism.
- **Live flow reactivity:**
  - Picking up or kicking a boulder out of a stream immediately removes its obstacle footprint so the water closes smoothly over the spot.
  - Dropping, kicking, or throwing a boulder (or firewood log/crate) into a stream or lake creates an immediate splash impulse and stamps it as a live obstacle that splits/deflects water flow and reflects ripples.

### R5. Walking, Swimming & Thrown-Object Water Interaction
- **Wading & walking:** Moving through shallow water injects speed- and depth-scaled footstep/leg impulses (driven by `evaluatePlayerWaterState`), producing trailing wakes and step rings.
- **Swimming:** Swimming injects continuous torso wakes plus rhythmic alternating stroke impulses that expand and bounce off banks, boulders, and boardwalk pilings.
- **Thrown & moving objects:** Any dynamic prop crossing `waterY` injects a splash impulse scaled by prop radius and impact velocity. Moving submerged or floating props continue stamping wakes/obstacles each frame.
- **Authoritative flow query:** Expose a clean CPU helper `sampleWaterFlowAt(x, z)` returning local stream/inflow velocity `(vx, vz)` so floating sticks, logs, or future rigid-body props (see [natural-object-physics-plan.md](../natural-object-physics-plan.md)) can drift downstream consistently with the visual current.

### R6. Rain Droplets & Shelter Occlusion
- **Consistent rain ripples everywhere:** Extend crisp procedural multi-layer raindrop ripples to freshwater lakes and streams (matching and refining `waterSurface.ts`), scaled by rain/storm intensity.
- **Shelter-aware calm water:** Sample the existing `shelterGeometry` data texture so water sheltered beneath roofs, overhangs, or culverts stays calm during rain.
- **Heavy storm drips:** In heavy rain/storms (and optionally near shelter roof eaves), inject occasional larger discrete impulses into the live GPU heightfield so select drops create real propagating rings.

### R7. 3D Airborne Splashes, Spray & Audio Hooks
- **3D splash particles:** Pair the 2D surface simulation with a lightweight batched 3D droplet/mist particle emitter for effects a heightfield cannot render:
  - Footstep wading splashes and swim stroke spray
  - Thrown-object impact plumes (height/count scaled by impact energy)
  - Steep stream cascade / boulder-impact spray mist
  - Subtle rain-impact micro-splashes near the camera
- **Audio integration:** Emit normalized water disturbance events (impact energy, wading speed, cascade proximity) to the existing soundscape system ([src/soundscape/](../../src/soundscape/AGENTS.md)) without coupling rendering directly to Web Audio.

### R8. Future-Ready Support for Dynamic Trail Rainwater Puddles
- **Small "micro-lake" contract:** Bigger trails will eventually feature occasional small-to-medium terrain depressions that fill with rainwater during rain and drain slowly afterward. The water architecture must support registering dynamic standing-water patches without shader forks:
  - Participates automatically in the **live GPU ripple/wake bubble** (stepping in or tossing a pebble ripples the puddle and reflects off its organic edges).
  - Receives **shelter-occluded raindrop ripples** and triggers **3D footstep/impact splashes** and water footstep audio.
  - **No wind waves:** Exposes an explicit `windWaveScale` parameter (set to `0` for puddles) and supports a live `fillLevel` / dynamic `waterY` offset so puddles expand organically outward as rain fills the depression and shrink cleanly as they drain—always with smooth organic edges (zero straight lines or hard angles).
  - Clean integration hook in `getWaterSurfaceAt` / `surfaceMaterial.ts` so shallow puddles register as splashable shallow water only when their current fill depth exceeds a minimum threshold.

---

## 4. Non-Functional Requirements & Architectural Constraints

- **WebGL2 first (no WebGPU requirement):** Must run on the existing `THREE.WebGLRenderer` (`three@0.187.0`) across desktop Chrome/Firefox, with graceful fallback on software GL or low-power GPUs (matching `waterSurface.ts`'s `isSoftwareGl` / `isLowPowerGpu` detection).
- **Adaptive quality tiers:** Integrate with `qualityGovernor.ts` so simulation grid resolution and update cadence scale cleanly:
  - *High:* e.g. `512×512` over `32 m` (~6.25 cm/cell) or `256×256` over `16 m`, full 3D splash pool.
  - *Medium:* `256×256` over `24 m` (~9.4 cm/cell), reduced splash particle budget.
  - *Low / Software GL:* `128×128` heightfield or procedural-only fallback with zero broken shaders.
- **Strict performance & memory discipline:**
  - Constant O(1) GPU cost regardless of total stream length or lake count.
  - Bounded pre-allocated uniform/buffer pools (zero per-frame JS heap allocations in the hot update loop).
  - Clean disposal via `worldResources.ts` (`addComposite` / `ownComposite`) so world reset/seed switch leaks zero render targets or geometries.
  - Measurable in `perfLogger.ts` and verified with `npm run perf:run` / `perf:compare` (with debug toggle support in the `F8` Perf panel).
- **Determinism & clean module boundaries:**
  - World-generation seed outputs for untouched terrain, streams, and boulders remain deterministic (`npm test` golden/blueprint tests pass).
  - Simulation core lives in `src/world/` (imperative Three.js); player/prop event feeding lives in `src/components/runtime/`; React UI only receives optional debug stats/toggles.
  - Uses a small renderer-agnostic `WaterObstacle` / `WaterImpulse` interface so it works with today's `updateDynamicObjects` loop and drops cleanly into the proposed rigid-body engine in [natural-object-physics-plan.md](../natural-object-physics-plan.md).
- **Testability & visual verification:**
  - Pure math/grid/obstacle-indexing/flow-sampling logic covered by colocated Node/tsx unit tests (`npm test`).
  - GPU shaders, obstacle wake deflection, and shelter rain occlusion verified via deterministic browser rendering checks (`npm run test:rendering` or dedicated water visual fixtures) plus an interactive debug view (e.g., overlay to inspect the live heightfield/velocity/obstacle texture).

---

## 5. Proposed High-Level Architecture

```text
┌─────────────────────────────────────────────────────────────────────────┐
│ 1. Baseline Water Layer (whole 1200×1200 m map, O(1) per visible mesh)  │
│    • Shared standing-water GLSL core (lakes, bog pools, future puddles):│
│      parameterized wind waves (0 for puddles), organic edge feathering, │
│      rain ripples, dynamic single-pass planar reflection, optical preset│
│    • Streams: 2D flow + streambed depth/caustics + organic bank feather │
├─────────────────────────────────────────────────────────────────────────┤
│ 2. Live Interactive GPU Bubble (player-centered GPUComputationRenderer) │
│    • Scrolling 2D Shallow-Water + 2D Flow/Obstacle passes (WebGL2)      │
│    • Inputs/frame: terrain bank mask, static + movable boulders,        │
│      player feet/swim strokes, thrown-prop impulses, heavy rain drips   │
│    • Output texture(s) sampled by ALL 3 water shaders seamlessly        │
├─────────────────────────────────────────────────────────────────────────┤
│ 3. 3D Airborne Splash & Spray Layer (batched instanced droplets/mist)   │
│    • Triggered by prop impacts, wading/swimming, cascades, heavy rain   │
│    • Emits matching physical disturbance hooks to soundscape adapter    │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## 6. Confirmed Design Decisions

1. **Interactive bubble size & resolution (1-A):** `256×256` over **`16 m × 16 m`** (~6.25 cm/cell) on Balanced/Medium, scaling up to `512×512` over **`32 m × 32 m`** (~6.25 cm/cell) on High/Ultra (`128×128` over `16 m` on Low; neutral fallback on Minimal / Software GL).
2. **Movable boulder scope (2-B):** Lazy-promote stream & shoreline boulders with `radius <= 0.22 m` for full pickup/carry/kick/throw, **and** allow larger medium boulders (`0.22 m < radius <= 0.32 m`) to be **heavy-kicked / rolled** in place even though they are too heavy to pick up; boulders `> 0.32 m` remain immovable framing rocks.
3. **3D splash particle engine (3-B):** Adopt **`three.quarks`** (`v0.18.x`, compatible with `three@0.187.0`) for batched 3D splash droplets/mist so the same VFX runtime can later upgrade campfire sparks, smoke, and rain mist.
4. **Floating/drifting props scope (4-B):** Limit this plan to water visuals, impulses, obstacle deflection, and movable boulders; expose `sampleWaterFlowAt(x, z)` as a clean read API while deferring buoyancy/floating physics to [natural-object-physics-plan.md](../natural-object-physics-plan.md).
5. **Visual debug inspector (5-Yes):** Include a toggleable live GPU texture overlay (heightfield, normals, velocity/obstacles, foam) and synthetic impulse trigger in the `F8` debug panel.

---

## 7. Implementation Phase Index

| Phase | Document | Status | Scope |
| :--- | :--- | :--- | :--- |
| 01 | [`phase-01-water-sim-core-and-debug.md`](./phase-01-water-sim-core-and-debug.md) | **Implemented** | Scrolling `GPUComputationRenderer` shallow-water/field core, texel-snapped origin math, quality tiers, `F8` debug visualizer + test ripple/obstacle triggers, unit & GPU tests |
| 02 | [`phase-02-stream-flow-and-obstacle-deflection.md`](./phase-02-stream-flow-and-obstacle-deflection.md) | **Implemented** | Upgrade `streamBuilder.ts` to 2D obstacle-aware flow + dual-phase advection, live boulder wakes/eddies, shelter-occluded rain ripples, streambed caustics, lake-mouth outflow, and `sampleWaterFlowAt(x, z)` API |
| 03 | [`phase-03-unified-standing-water-and-reflections.md`](./phase-03-unified-standing-water-and-reflections.md) | **Implemented** | Shared standing-water GLSL core (bog pools, lakes, `trailPuddle` preset with `windWaveScale = 0`), strictly organic shorelines, dynamic single-pass planar reflections, shelter-occluded rain ripples, live heightfield + stream-mouth inflow |
| 04 | [`phase-04-movable-stream-boulders.md`](./phase-04-movable-stream-boulders.md) | **Implemented** | Lazy promotion of stream/shoreline boulders (`<= 0.22 m` carry+kick, `0.22–0.32 m` heavy-kick/roll), live obstacle stamping, immediate wake updates |
| 05 | [`phase-05-player-and-prop-water-coupling.md`](./phase-05-player-and-prop-water-coupling.md) | **Implemented** | Wire `waterPhysics.ts`, wading footsteps, swim strokes, and thrown-prop splash impulses into the live sim bubble |
| 06 | [`phase-06-3d-splashes-and-audio-hooks.md`](./phase-06-3d-splashes-and-audio-hooks.md) | **Implemented** | `three.quarks` batched 3D droplets/mist for footsteps, swimming, thrown impacts, cascades, and rain, wired to soundscape events |
| 07 | [`phase-07-quality-fixtures-and-perf.md`](./phase-07-quality-fixtures-and-perf.md) | **Implemented** | `qualityGovernor.ts` integration, consolidated `npm run test:water` GPU suite, and F8 water sim/splash perf telemetry |
