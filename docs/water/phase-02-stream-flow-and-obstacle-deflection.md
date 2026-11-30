# Phase 02 — Stream 2D Flow, Dynamic Obstacle Deflection & Caustics

> **Depends on:** Phase 01 (`WaterSimulationController` + `tWaterHeight` / `tWaterField` from `src/world/waterSimulation.ts`)
> **Unlocks:** Early end-to-end validation of fluid realism on woodland brooks; Phase 03 (live stream-mouth outflow into lakes); Phase 04 (movable boulders plugging straight into the live obstacle mask)
> **Requirements addressed:** R1, R3 (stream integration), R5 (`sampleWaterFlowAt` read API), R6 (shelter-occluded rain on streams)

---

## 1. Objective

Prioritize woodland streams right after the simulation core so you can immediately evaluate the hardest fluid-realism test in the game. Replace [streamBuilder.ts](../../src/world/streamBuilder.ts)'s 1D UV scrolling noise (`distFlow = vUv.y - uTime * flowSpeed`) and static radial `aRockWake` blur with **real 2D obstacle-aware hydrodynamics**:

1. Populate Phase 01's scrolling GPU bubble with live **stream channel velocity, bank boundaries, and protruding boulder obstacles** (only running the flow deflection pass when a stream overlaps the active bubble).
2. Solve **2D obstacle-deflected flow & standing wakes** on the GPU so water visibly parts around mossy boulders, accelerates through narrow rock gaps and outer bends, piles up with bubbly collars upstream, and trails swirling eddies and capillary V-wakes downstream.
3. Upgrade the stream fragment shader to **dual-phase flow-map advection** (zero 1D UV stretching or pulsing), live GPU wake normals, **shelter-occluded rain ripples**, subtle **animated streambed caustics** over the pebbled floor, and strictly organic bank feathering.
4. Expose the pure CPU flow query **`sampleWaterFlowAt(x, z)`** (ready for future floating/physics consumers per Decision 4-B).

---

## 2. Architecture & Modules to Create / Touch

### New Files
1. **`src/world/waterFlow.ts`** *(pure, renderer-free stream flow & obstacle query module — unit testable in Node)*
   - `sampleWaterFlowAt(x, z)`: authoritative world-space velocity `{ vx, vz, speed, inStream, slope, depth, mouthOutflow }` built on top of `getStreamSampleAt(x, z)` (`terrainMath.ts`) with outer-bend speed bias and lake-mouth outflow tapering.
   - `StreamObstacleRegistry`: lightweight spatial index (reusing `pointSpatialIndex.ts` bucket strategy or 16 m grid cells) storing all protruding stream boulders `{ id, x, z, radius, protrusion, streamIndex, active }`.
   - `fillStreamSimStrip(...)`: incremental CPU rasterizer that updates only the newly scrolled perimeter rows/columns of a `DataTexture` (`tBaseFlow`, encoding `R = bankSolid`, `G = baseVx`, `B = baseVz`, `A = slopeEnergy`) when the Phase 01 bubble shifts by integer texels—keeping per-frame CPU cost near zero.
2. **`src/world/waterFlow.test.ts`** *(colocated Node/tsx tests)*
3. **`tests/water-stream-rendering.html`** + **`scripts/check-water-stream-rendering.mjs`** *(deterministic headless Chrome GPU verification fixture for stream obstacle deflection, dual-phase advection, caustics, and rain occlusion)*

### Touched Existing Files
- **`src/world/waterSimulation.ts`** (Phase 01):
  - Accept an optional `tBaseFlow` scrolling strip texture + static stream obstacle list (merged with dynamic obstacles into the `MAX_DYNAMIC_OBSTACLES` / obstacle stamp pass).
  - Add the **2D Obstacle-Deflected Velocity & Standing-Wake Pass** (active only when `hasStreamInBubble === true`):
    - Computes obstacle-deflected `(vx, vz)` around `solid > 0.5` footprints using a fast local potential-flow / divergence-free projection (3–4 Jacobi passes on a lightweight velocity/pressure ping-pong or combined field pass) + curl-preserving downstream vorticity.
    - Injects continuous upstream **bow-wave height crests** and **collar foam** where `dot(baseV, obstacleNormal) < 0`, which Phase 01's wave solver naturally propagates into standing capillary V-wakes and trailing ripples!
  - Add `'velocity'` view to `WaterDebugMode` in `waterSimulationDebug.ts` & `debugTypes.ts` (rendering deflected 2D flow direction + speed/vorticity in the `F8` PIP overlay).
- **`src/world/streamBuilder.ts`**:
  - Add per-vertex `aFlowVec` (`vec2`: world-space `(flowX * speed, flowZ * speed)` with outer-bend velocity gradient) to `buildStreamWaterRibbon`.
  - Collect protruding boulders (`protrusion > 0.02`, `radius >= 0.08`) into `StreamObstacleRegistry` (preserving exact deterministic Mulberry32 call order so untouched stream geometry/placement hashes never change!).
  - Upgrade `STREAM_FRAGMENT`:
    - Dual-phase flow-map advection sampling world-space normal/ripple/lace-foam detail along live deflected `flowVel` (inside bubble) smoothly blended with `vFlowVec` (outside bubble).
    - Sample `uWaterSimHeight` (`dh/dx`, `dh/dz`) + `uWaterSimField.a` (advected wake foam) for physically grounded standing V-wakes and boulder collars.
    - Add shelter-occluded `rainRippleGrad` (`shelterShader` / `shelterContains(vWorldPos, 0.0, true)`), so water beneath road culverts, bridges, or overhanging roofs stays calm in rain.
    - Preserve and refine organic multi-octave bank feathering (`edgeJitter` + `edgeMask`) so no straight ribbon edges ever appear along bends or culverts.
  - Upgrade the mottled streambed material (`buildStreambedRibbon`): inject lightweight animated **sunlit caustic shimmer** advected along `aFlowVec`, attenuated by depth, `uSunDir.y`, and `shelterContains` (dark under culverts/roofs).
- **`src/world/freshwaterMeshes.ts` & `src/world/architectureAndProps.ts`**:
  - Pass `shelters.uniforms`, `waterSim.uniforms`, and `uRainIntensity` into `buildAllStreamVisuals` / `sharedUniforms`.
  - Wire `StreamObstacleRegistry` and `sampleWaterFlowAt` into `WaterSimulationController` so nearby stream boulders & base channel flow feed the live bubble every frame.

---

## 3. Technical Specification

### 3.1 Authoritative Base Flow & Incremental Bubble Rasterization

To avoid recomputing `512 × 512 = 262,144` `getStreamSampleAt` queries on the CPU every frame:
- **Dirty-strip updates only:** When `WaterSimulationController` shifts by `(shiftX, shiftZ)` texels (typically `0–2` texels/frame while walking), update **only** the newly entered border rows/columns of a `Uint8Array` / `Float32Array` backing `tBaseFlow` (e.g., `2 × 512 = 1,024` samples—under `0.15 ms` using `terrainMath.ts`'s O(1) 16 m stream cell grid!).
- **Early-out when far from streams:** Check bounding boxes of streams against the bubble's `[originX, originX + span] × [originZ, originZ + span]`. If no stream intersects the bubble (e.g., deep in the forest or out on a calm bog lake), skip both the CPU strip update and the GPU flow-deflection pass completely (**0.0 ms cost**).
- **Outer-bend hydrodynamics:** In `sampleWaterFlowAt(x, z)`, modulate speed across the channel cross-section using local signed curvature (`bendBias = clamp(1.0 + signedCrossFrac * curvature * 6.0, 0.65, 1.45)`) and bank drag (`bankDrag = smoothstep(0.0, 0.25, 1.0 - abs(crossFrac))`), so water flows fastest along the outer curve and slowest in inner-bend pools.
- **Lake-mouth outflow plume:** For `progress > 0.88` near a lake mouth, extrapolate a gently widening, decaying outflow jet `2.5–4.0 m` into the lake basin so ripples and velocity plumes visibly fan out into the lake (automatically picked up by Phase 03!).

### 3.2 GPU 2D Obstacle Deflection & Standing Wakes

Inside the live bubble when `hasStreamInBubble === true`:

1. **Obstacle & Bank Solid Mask (`solid`):**
   - `tBaseFlow.r` supplies static stream banks (`dist > halfWidth * 1.05` → `solid = 1.0` for dry bank walls).
   - Nearby protruding boulders (up to `MAX_DYNAMIC_OBSTACLES = 32` nearest to the player, combining static stream boulders now + movable boulders/props in Phases 04–05) are stamped smoothly into `solid` using soft circular SDFs (`smoothstep(radius + 0.04, radius - 0.02, dist)`).
2. **2D Deflected Velocity Pass (Incompressible Obstacle Split + Curl Eddies):**
   - Initialize/relax velocity toward `baseV` in open water (`solid < 0.5`), enforce no-penetration (`v = 0` inside `solid > 0.5`, tangential slip along obstacle rim), and apply 3–4 lightweight divergence-free pressure projection iterations + subtle vorticity confinement behind obstacles.
   - Result: streamlines curve smoothly around every mossy boulder, pinch and accelerate through gaps between neighboring rocks, and spin into counter-rotating micro-eddies in the rock's lee!
3. **Standing Bow-Wave & V-Wake Injection into `tWaterHeight`:**
   - Wherever flow impinges head-on against a boulder (`impinge = max(0.0, -dot(baseV, solidGrad))`), inject a continuous small upward crest into `tWaterHeight` (`+impinge * kBow`) and aerated collar foam into `tWaterField.a`.
   - Phase 01's shallow-water wave equation + semi-Lagrangian advection (`sampleUv = prevUv - deflectedV * dt / span`) automatically turns that bow pressure into **authentic standing diagonal V-wakes and trailing bubbly ribbons**—which immediately disappear when the rock is removed or shift live when you toggle **"Place Test Obstacle"** in `F8`!

### 3.3 Dual-Phase Flow-Map Advection in `STREAM_FRAGMENT`

Replaces `distFlow = vUv.y - uTime * flowSpeed` with artifact-free 2D flow-map sampling:

```glsl
// Blend live GPU deflected velocity (inside bubble) with vertex baseline (outside bubble)
vec2 flowVel = mix(vFlowVec, simF.gb, simFade * uHasStreamFlow);
float flowMag = length(flowVel);

// Two half-cycle offset phases prevent infinite UV stretching while hiding periodic resets
float cycleRate = 0.55;
float p0 = fract(uTime * cycleRate);
float p1 = fract(uTime * cycleRate + 0.5);
float flowBlend = abs(2.0 * p0 - 1.0); // triangle wave: 0 at p0=0.5, 1 at p0=0/1

vec2 uv0 = vWorldPos.xz * 2.4 - flowVel * (p0 / cycleRate) * 0.45;
vec2 uv1 = vWorldPos.xz * 2.4 - flowVel * (p1 / cycleRate) * 0.45;

// Sample multi-octave organic ripple + lacy foam noise at both advected coordinates
vec3 flowSample0 = sampleStreamDetail(uv0, flowMag);
vec3 flowSample1 = sampleStreamDetail(uv1, flowMag);
vec3 detail = mix(flowSample0, flowSample1, flowBlend); // (nx, nz, laceFoam)
```

- **Normals:** Combine `detail.xy` (advected capillary ripples) + `simH.ba * simFade` (live standing V-wakes & boulder bow waves) + shelter-occluded `rainRippleGrad(vWorldPos.xz, uTime)`.
- **Foam:** Blend advected `simF.a` (live boulder collar + eddy wake foam) with `detail.z` (lacy cascade/chute whitewater), keeping dark clear water pools visible between frothy veins—never a solid white stripe.
- **Organic bank edge invariant:** Keep and refine world-space multi-octave `edgeJitter` so water dissolves organically into the mossy streambanks with zero straight lines or polygon corners.

### 3.4 Streambed Caustics Shimmer

In the streambed ribbon material (`streamBuilder.ts`), patch/extend the fragment shader (preserving shadows and fog) with a lightweight 2-layer Voronoi/sine-interference caustic pattern advected by `vFlowVec`:
- Intensity scales with `max(uSunDir.y, 0.0) * smoothstep(0.02, 0.14, vWaterDepth) * (1.0 - vFoamCover)`.
- Masked by `!shelterContains(vWorldPos, 0.0, true)` so culverts and shaded overhangs stay naturally dark.

---

## 4. Test Plan & Acceptance Criteria

### Automated Unit Tests (`npm test`)
- [ ] **`src/world/waterFlow.test.ts`**:
  - `sampleWaterFlowAt(x, z)` returns `{ inStream: false, vx: 0, vz: 0 }` on dry land and points strictly downhill along the stream centerline inside a brook.
  - Outer bend of a curved stream segment reports higher speed than the inner bend; bank edges report lower speed than mid-channel.
  - Lake mouth (`progress > 0.90`) tapers smoothly into an outflow plume with zero discontinuity.
  - `StreamObstacleRegistry` spatial lookup returns exact protruding boulders within a bubble window and ignores hidden/inactive entries (`active = false`, preparing for Phase 04 pickup).
  - Dirty-strip scroll updater writes **only** newly exposed border cells (verifies cell count scales as $O(N)$ per step, not $O(N^2)$).
- [ ] **Determinism preservation:** Existing `streamBuilder.test.ts`, `terrainMath.test.ts`, and `node --import tsx scripts/bench-stream-sampling.mjs` pass with identical deterministic stream geometry/placement outputs.

### Automated GPU Fixture (`scripts/check-water-stream-rendering.mjs` + `tests/water-stream-rendering.html`)
- [ ] **Obstacle deflection check:** Steps a straight test stream segment with a circular boulder (`radius = 0.25 m`) centered in the channel:
  - Asserts lateral velocity `|vz|` flares symmetrically around both flanks of the boulder (water physically splits left and right, not straight through).
  - Asserts upstream height crest (`h > 0`) forms on the upstream face and trailing wake/foam extends downstream.
- [ ] **Obstacle removal check:** Deactivates the test boulder and steps 30 frames; asserts the wake and velocity split dissolve cleanly back to uniform laminar flow.
- [ ] **Shelter rain occlusion check:** Places a culvert/roof footprint over half a stream segment in `'storm'` weather; asserts covered stream pixels show no rain-ripple disturbance while exposed pixels ripple.
- [ ] **Caustics & zero NaN check:** Asserts rendered stream + streambed pixels are finite and sunlit streambed brightness increases smoothly when `uSunDir.y > 0.4` vs. night (`uSunDir.y <= 0`).

### Visual Verification Checklist (Live Game)
- [ ] **Inspect a rocky woodland brook bend:** Teleport to a stream via `F8` and look closely at protruding mossy boulders:
  - Water streaks and micro-foam visibly **curve and part around both sides of each rock** instead of sliding straight through it.
  - Small bubbly white collars hug the upstream face of steep-chute rocks, trailing delicate V-wakes and dark swirling eddies downstream.
  - Outer bends flow noticeably faster and choppier than calm inner-bend pools; flat straight stretches remain glassy and translucent over the pebbled bed.
- [ ] **Inspect `F8` Debug PIP (`Velocity` + `Height` + `Foam` views):**
  - While standing next to a brook, open `F8` → `Velocity` view: clearly see streamlines wrapping around every mossy boulder and accelerating through narrow gaps.
  - Toggle **"Place Test Obstacle"** right in the middle of the stream: watch the brook immediately pile up, split around the invisible test rock, form a V-wake and trailing foam, and smoothly heal when toggled off! *(Direct visual proof before Phase 04 movable boulders!)*
- [ ] **Sunlit caustics & rain:**
  - In sunny midday weather, shallow gravel/pebble streambeds shimmer softly with moving light nets; inside a concrete road culvert, caustics and rain ripples disappear cleanly.
  - In `Rain` / `Storm` weather, raindrops dimple open stream runs while staying calm beneath culverts or an overhanging pitched tent.
- [ ] **Organic edges & lake mouth:**
  - Follow a stream down into a freshwater lake: bank edges remain softly feathered and organic with zero straight lines, and flow transitions seamlessly into the lake mouth.
- [ ] **Zero cost away from streams:** Walk deep into dry forest or bog away from streams and verify `F8` Perf shows the stream flow-deflection pass is skipped.

---

## 5. Exit Criteria

- `npm test`, `npm run lint`, `npm run build`, `npm run test:rendering`, `node scripts/check-water-sim-core.mjs`, and `node scripts/check-water-stream-rendering.mjs` all pass.
- Manual visual checklist verified on `cascade`, `woodland`, and `flat` stream stretches (including a rocky bend, a culvert, and a lake mouth).
- Changes committed cleanly in a small batch before starting Phase 03.
